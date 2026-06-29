/**
 * funnelsBuilder.js — suggest CleverTap-shaped funnels for an app, built from
 * the events the user has selected.
 *
 * Funnels in CleverTap have an ordered sequence of events; the platform
 * reports drop-off between each step. We propose 3–5 funnels per app so the
 * implementer has a starting set covering acquisition, activation, revenue,
 * and retention paths.
 *
 * Output shape:
 *   {
 *     vertical,
 *     funnels: [
 *       { id, name, type, description, goalEvent, steps: [{ eventName, role,
 *         description, evidence }], expectedDropoffs: [{ stage, typicalRange,
 *         note }], successMetric }
 *     ]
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
    req.setTimeout(timeout, () => { req.destroy(); reject(new Error('Funnels AI request timed out')); });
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

function buildPrompt({ selectedEvents, vertical, businessDescription }) {
  const compactEvents = (selectedEvents || []).slice(0, 40).map((e) => ({
    name:       e.eventName,
    category:   e.category,
    priority:   e.priority,
    trigger:    e.triggerDescription,
  }));

  return `You are a senior CleverTap analytics architect. Design 3-5 CleverTap FUNNELS for this app, using ONLY the events the user has selected. Funnels are ordered event sequences — CleverTap reports drop-off between each step.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
APP CONTEXT
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Vertical:     ${vertical || 'unknown'}
Description:  ${businessDescription || 'not provided'}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
EVENTS THE USER HAS SELECTED (every step's "eventName" must match one of these EXACTLY)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
${JSON.stringify(compactEvents, null, 2)}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
INSTRUCTIONS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Produce 3-5 funnels covering DIFFERENT user journeys:
   • At least one acquisition→activation funnel (App Opened → first key conversion)
   • At least one revenue funnel (browse/search → cart-equivalent → purchase/booking)
   • At least one retention funnel (re-engagement / repeat-action)
   • One vertical-specific funnel where applicable (e.g. for food: search → restaurant view → checkout)

For each funnel include:
   • id              — slug ("acquisition_first_purchase", "cart_to_purchase")
   • name            — short title ("Acquisition → First Purchase")
   • type            — one of: "acquisition" | "activation" | "revenue" | "retention" | "engagement"
   • description     — one sentence explaining what this funnel measures
   • goalEvent       — the final event name that represents success (must match the selected list)
   • steps           — 3-6 ordered steps. Each step:
        { "eventName":   "<exact name from selected list>",
          "role":        "entry|browse|intent|conversion|goal",
          "description": "one line on what user does here",
          "evidence":    "why this step makes sense for this app (cite a feature/screen/property)" }
   • expectedDropoffs — array of 1-3 entries highlighting where attrition is typical:
        { "stage":         "Product Viewed → Added to Cart",
          "typicalRange":  "60-75%",
          "note":          "Industry benchmark for this transition" }
   • successMetric   — one sentence describing what completion looks like ("≥3% of App Opened sessions complete Order Placed within 7 days")

HARD RULES:
1. Every step's "eventName" must EXACTLY match an event name from the selected events above. If a typical step doesn't exist in the selection, find a close substitute or skip it. DO NOT invent events.
2. The funnels must be visibly different — don't return five variants of the same path.
3. Vertical-appropriate copy: a food app's revenue funnel is "Restaurant Viewed → Added to Cart → Order Placed", not "Product Viewed → …".
4. Return ONLY valid JSON in the EXACT shape below — no markdown, no surrounding prose, no code fences.

OUTPUT SHAPE (return this and only this):
{
  "vertical": "${(vertical || 'unknown').replace(/"/g, '\\"')}",
  "funnels": [
    {
      "id": "acquisition_first_purchase",
      "name": "Acquisition → First Purchase",
      "type": "acquisition",
      "description": "Conversion from app open to first completed order",
      "goalEvent": "Order Placed",
      "steps": [
        { "eventName": "App Opened", "role": "entry",
          "description": "User launches the app",
          "evidence": "Baseline session event present in selection" },
        { "eventName": "Restaurant Viewed", "role": "browse",
          "description": "User opens a restaurant detail screen",
          "evidence": "App has restaurant browse flow" }
      ],
      "expectedDropoffs": [
        { "stage": "Restaurant Viewed → Added to Cart",
          "typicalRange": "55-70%",
          "note": "Drop-off here usually signals weak menu UI or pricing surprise" }
      ],
      "successMetric": "≥3% of App Opened sessions complete Order Placed within 7 days"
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
    throw new Error('Funnels AI response did not contain a JSON object');
  }
  let parsed;
  try { parsed = JSON.parse(s.slice(first, last + 1)); }
  catch (err) { throw new Error(`Funnels AI returned invalid JSON: ${err.message}`); }
  if (!parsed || !Array.isArray(parsed.funnels) || parsed.funnels.length === 0) {
    throw new Error('Funnels AI response missing "funnels" array');
  }
  parsed.funnels = parsed.funnels.map((f, i) => ({
    id:               f.id   || `funnel_${i + 1}`,
    name:             f.name || `Funnel ${i + 1}`,
    type:             f.type || 'acquisition',
    description:      f.description || '',
    goalEvent:        f.goalEvent || '',
    steps:            Array.isArray(f.steps) ? f.steps : [],
    expectedDropoffs: Array.isArray(f.expectedDropoffs) ? f.expectedDropoffs : [],
    successMetric:    f.successMetric || '',
  }));
  return parsed;
}

async function generateFunnels({ selectedEvents, vertical, businessDescription }) {
  if (!Array.isArray(selectedEvents) || selectedEvents.length === 0) {
    throw new Error('At least one selected event is required');
  }
  console.log(`[Funnels] generating for vertical="${vertical || 'unknown'}" events=${selectedEvents.length}`);
  const prompt = buildPrompt({ selectedEvents, vertical, businessDescription });
  const raw = await callAI(prompt, 4000);
  const parsed = parseResponse(raw);
  console.log(`[Funnels] ✓ ${parsed.funnels.length} funnels`);
  return parsed;
}

module.exports = { generateFunnels };
