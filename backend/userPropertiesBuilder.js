/**
 * userPropertiesBuilder.js — suggest CleverTap user-profile properties for an
 * app, grounded in the events the user has selected.
 *
 * Why this exists: GPT can dump a generic list of profile attributes for any
 * vertical from its priors. Our edge is that we suggest properties that are
 * actually derivable from the events extracted from THIS specific app —
 * every suggestion cites the event(s) that populate it. That makes the
 * output implementable rather than aspirational.
 *
 * Output shape:
 *   {
 *     vertical,
 *     properties: [
 *       { name, key, dataType, category, description, derivedFrom, example,
 *         evidence }
 *     ],
 *     categories: ["Identity", "Behavioural", "Revenue", "Preferences",
 *                  "Lifecycle", "Subscription / Status"]
 *   }
 */

'use strict';

const https = require('https');

function httpsPost({ hostname, path: urlPath, headers, body, timeout = 90000 }) {
  return new Promise((resolve, reject) => {
    const req = https.request({ hostname, path: urlPath, method: 'POST', headers }, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => resolve(data));
    });
    req.on('error', reject);
    req.setTimeout(timeout, () => { req.destroy(); reject(new Error('User-properties AI request timed out')); });
    req.write(body);
    req.end();
  });
}

async function callAI(prompt, maxTokens = 3500) {
  if (process.env.GEMINI_API_KEY) {
    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash-preview-04-17';
    const raw = await httpsPost({
      hostname: 'generativelanguage.googleapis.com',
      path:     `/v1beta/models/${model}:generateContent?key=${process.env.GEMINI_API_KEY}`,
      headers:  { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents:         [{ parts: [{ text: prompt }] }],
        generationConfig: { maxOutputTokens: maxTokens, temperature: 0.4 },
      }),
    });
    const parsed = JSON.parse(raw);
    if (parsed.error) throw new Error(`Gemini error: ${parsed.error.message}`);
    return parsed.candidates?.[0]?.content?.parts?.[0]?.text || '';
  }
  if (process.env.GROQ_API_KEY) {
    const model = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';
    const safeCeiling = parseInt(process.env.GROQ_MAX_TOKENS || '5000', 10);
    const raw = await httpsPost({
      hostname: 'api.groq.com',
      path:     '/openai/v1/chat/completions',
      headers:  { 'Content-Type': 'application/json', 'Authorization': `Bearer ${process.env.GROQ_API_KEY}` },
      body: JSON.stringify({
        model,
        max_tokens:  Math.min(safeCeiling, maxTokens),
        temperature: 0.4,
        messages:    [{ role: 'user', content: prompt }],
      }),
    });
    const parsed = JSON.parse(raw);
    if (parsed.error) throw new Error(`Groq error: ${parsed.error.message}`);
    return parsed.choices?.[0]?.message?.content || '';
  }
  if (process.env.OPENAI_API_KEY) {
    const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
    const raw = await httpsPost({
      hostname: 'api.openai.com',
      path:     '/v1/chat/completions',
      headers:  { 'Content-Type': 'application/json', 'Authorization': `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({
        model,
        max_tokens:  maxTokens,
        temperature: 0.4,
        messages:    [{ role: 'user', content: prompt }],
      }),
    });
    const parsed = JSON.parse(raw);
    if (parsed.error) throw new Error(`OpenAI error: ${parsed.error.message}`);
    return parsed.choices?.[0]?.message?.content || '';
  }
  throw new Error('No AI provider configured. Set GROQ_API_KEY, GEMINI_API_KEY, or OPENAI_API_KEY.');
}

const CATEGORIES = ['Identity', 'Behavioural', 'Revenue', 'Preferences', 'Lifecycle', 'Subscription / Status'];

function buildPrompt({ selectedEvents, vertical, businessDescription }) {
  const compactEvents = (selectedEvents || []).slice(0, 40).map((e) => ({
    name:       e.eventName,
    category:   e.category,
    priority:   e.priority,
    trigger:    e.triggerDescription,
    properties: (e.suggestedProperties || []).slice(0, 8),
  }));

  return `You are a senior CleverTap solutions architect. Generate a CleverTap USER PROFILE PROPERTIES sheet for this app — the profile attributes that should be set/updated as events fire and that drive segmentation, personalisation, and journeys.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
APP CONTEXT
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Vertical:     ${vertical || 'unknown'}
Description:  ${businessDescription || 'not provided'}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
EVENTS THE USER HAS SELECTED (every property you propose must be derivable from one or more of these — or be a standard identity field)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
${JSON.stringify(compactEvents, null, 2)}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
INSTRUCTIONS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Produce 18-30 user profile properties grouped across these categories:
   ${CATEGORIES.map((c) => `"${c}"`).join(', ')}

For each property include:
   • name         — human-readable label (e.g. "Lifetime Value")
   • key          — snake_case key as it would be stored in CleverTap (e.g. "ltv")
   • dataType     — one of: String | Integer | Float | Date | Boolean
   • category     — one from the list above
   • description  — one sentence: what this attribute represents
   • derivedFrom  — short note explaining how to populate it (e.g. "Sum of order_total across 'Order Placed' firings", "Set on 'Login'", "Updated when 'Push Notification Opted In' fires")
   • example      — a realistic example value as a string (e.g. "12500.50", "Gurugram", "2026-06-09", "true")
   • evidence     — the event(s) from the selected list this property ties to (event name or "—" for pure identity fields)

HARD RULES:
1. Every property's "evidence" should reference at least one event from the selected list, except for pure identity fields (Name, Email, Phone, User ID) which can use "—".
2. Cover ALL six categories — every category should have at least 2 properties. Lifecycle properties should include First Seen, Last Active, Days Since Last Order (or analogue) where applicable.
3. Include vertical-specific properties — for food: Preferred Cuisine, Avg Order Value; for fintech: KYC Status, Risk Bucket; for rideshare: Preferred Pickup Area, Total Rides; etc.
4. Boolean opt-ins (Push Opt-in, Email Opt-in, WhatsApp Opt-in) belong in "Subscription / Status".
5. Return ONLY valid JSON in the EXACT shape below — no markdown, no surrounding prose, no code fences.

OUTPUT SHAPE (return this and only this):
{
  "vertical": "${(vertical || 'unknown').replace(/"/g, '\\"')}",
  "categories": ${JSON.stringify(CATEGORIES)},
  "properties": [
    {
      "name": "Lifetime Value",
      "key": "ltv",
      "dataType": "Float",
      "category": "Revenue",
      "description": "Total revenue from this user across all completed orders",
      "derivedFrom": "Sum of order_total across 'Order Placed' firings",
      "example": "12500.50",
      "evidence": "Order Placed"
    }
  ]
}
`;
}

function parseResponse(raw) {
  let s = String(raw || '').trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  const first = s.indexOf('{');
  const last  = s.lastIndexOf('}');
  if (first === -1 || last === -1 || last <= first) {
    throw new Error('User-properties AI response did not contain a JSON object');
  }
  let parsed;
  try { parsed = JSON.parse(s.slice(first, last + 1)); }
  catch (err) { throw new Error(`User-properties AI returned invalid JSON: ${err.message}`); }
  if (!parsed || !Array.isArray(parsed.properties) || parsed.properties.length === 0) {
    throw new Error('User-properties AI response missing "properties" array');
  }
  // Light shape validation
  parsed.properties = parsed.properties.map((p, i) => ({
    name:        p.name        || `Property ${i + 1}`,
    key:         p.key         || (p.name || `prop_${i + 1}`).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, ''),
    dataType:    p.dataType    || 'String',
    category:    p.category    || 'Behavioural',
    description: p.description || '',
    derivedFrom: p.derivedFrom || '',
    example:     p.example     || '',
    evidence:    p.evidence    || '—',
  }));
  parsed.categories = Array.isArray(parsed.categories) && parsed.categories.length ? parsed.categories : CATEGORIES;
  return parsed;
}

async function generateUserProperties({ selectedEvents, vertical, businessDescription }) {
  if (!Array.isArray(selectedEvents) || selectedEvents.length === 0) {
    throw new Error('At least one selected event is required');
  }
  console.log(`[UserProps] generating for vertical="${vertical || 'unknown'}" events=${selectedEvents.length}`);
  const prompt = buildPrompt({ selectedEvents, vertical, businessDescription });
  const raw = await callAI(prompt, 4000);
  const parsed = parseResponse(raw);
  console.log(`[UserProps] ✓ ${parsed.properties.length} properties`);
  return parsed;
}

module.exports = { generateUserProperties, CATEGORIES };
