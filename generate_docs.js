/**
 * One-shot script to render the engineering doc HTML to a PDF.
 * Uses the backend's puppeteer install; no extra deps.
 *
 *   node generate_docs.js  →  CleverTap_Tool_Documentation.pdf
 */
const path = require('path');
const fs   = require('fs');
const puppeteer = require(path.join(__dirname, 'backend', 'node_modules', 'puppeteer'));

const OUTPUT_PDF = path.join(__dirname, 'CleverTap_Tool_Documentation.pdf');

const HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>CleverTap Integration Tool — Engineering Documentation</title>
<style>
  @page { size: A4; margin: 18mm 16mm; }
  :root {
    --brand:#ff5a1f; --brand-dark:#cc4717; --ink:#1d2433; --ink-2:#4a5161;
    --ink-3:#7b8294; --bg:#ffffff; --bg-2:#f6f7fb; --bg-3:#eef0f6;
    --line:#dde1eb; --ok:#27ae60; --warn:#e67e22; --fail:#c0392b; --info:#2c7be5;
  }
  * { box-sizing: border-box; }
  html, body { background:#fff; color:var(--ink); }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
         font-size: 11pt; line-height: 1.55; margin:0; padding:0; }
  main { max-width: 820px; margin: 0 auto; padding: 0 4mm; }
  h1, h2, h3, h4 { line-height: 1.25; margin-top: 1.5em; margin-bottom: .4em; color:var(--ink); }
  h1 { font-size: 24pt; border-bottom: 3px solid var(--brand); padding-bottom: 8px; }
  h2 { font-size: 16pt; color:var(--brand-dark); border-bottom: 1px solid var(--line); padding-bottom: 4px; page-break-after: avoid; }
  h3 { font-size: 12.5pt; color:var(--ink); page-break-after: avoid; }
  h4 { font-size: 11.5pt; color:var(--ink-2); }
  p { margin: 0 0 .6em 0; }
  ul, ol { margin: .3em 0 .7em 1.25em; padding-left: .25em; }
  li { margin-bottom: .15em; }
  code { font-family: "SF Mono", Menlo, Consolas, "Liberation Mono", monospace;
         font-size: .9em; background: var(--bg-3); padding: 1px 5px; border-radius: 3px;
         color: var(--brand-dark); }
  pre  { font-family: "SF Mono", Menlo, Consolas, "Liberation Mono", monospace;
         font-size: 9.5pt; background: var(--bg-2); border: 1px solid var(--line);
         border-radius: 6px; padding: 10px 14px; overflow-x: auto; line-height: 1.45; }
  pre code { background: transparent; padding: 0; color: var(--ink); }
  blockquote { margin: .5em 0; padding: .5em .9em; background: var(--bg-2);
               border-left: 4px solid var(--brand); color: var(--ink-2); border-radius: 0 4px 4px 0; }
  table { width: 100%; border-collapse: collapse; margin: .5em 0 1em; font-size: 10pt; }
  th, td { text-align: left; padding: 7px 9px; border-bottom: 1px solid var(--line); vertical-align: top; }
  th { background: var(--bg-2); color: var(--ink); font-weight: 600; }
  tr:nth-child(even) td { background: #fafbfd; }
  .muted { color: var(--ink-3); }
  .pill { display: inline-block; font-size: 9pt; padding: 1px 8px; border-radius: 10px;
          background: var(--bg-3); color: var(--ink-2); margin-right: 4px; font-weight: 500; }
  .pill.brand { background: var(--brand); color: #fff; }
  .pill.ok    { background: #e0f3e6; color: var(--ok); }
  .pill.warn  { background: #fdebd9; color: var(--warn); }
  .pill.fail  { background: #fbe1de; color: var(--fail); }
  .pill.info  { background: #dfeaff; color: var(--info); }
  .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
  .card { border: 1px solid var(--line); border-radius: 8px; padding: 12px 14px;
          background: #fff; box-shadow: 0 1px 2px rgba(20,30,50,.04); }
  .callout { border-left: 4px solid var(--info); background: #f0f6ff;
             padding: 10px 14px; border-radius: 0 6px 6px 0; margin: .6em 0; color: var(--ink-2); }
  .callout.warn { border-left-color: var(--warn); background: #fff6ec; }
  .callout.ok   { border-left-color: var(--ok);  background: #f0faf3; }
  .cover { display: flex; align-items: center; justify-content: center; height: 230mm;
           text-align: center; page-break-after: always; }
  .cover-card { padding: 40px 50px; }
  .cover-title { font-size: 32pt; font-weight: 800; color: var(--ink); margin: 0 0 10px; }
  .cover-sub   { font-size: 13pt; color: var(--ink-2); margin: 0 0 30px; }
  .cover-meta  { font-size: 10.5pt; color: var(--ink-3); }
  .badge-row { margin: 24px 0; }
  .toc { background: var(--bg-2); border: 1px solid var(--line); border-radius: 8px;
         padding: 16px 22px; margin: 14px 0 22px; }
  .toc ol { margin: 0 0 0 1em; }
  .toc li { margin-bottom: 3px; }
  .toc a { color: var(--ink); text-decoration: none; }
  .toc .num { color: var(--brand-dark); font-weight: 600; margin-right: 6px; }
  .figure { margin: 12px 0 18px; text-align: center; }
  .figure svg { max-width: 100%; height: auto; }
  .figure-caption { font-size: 9pt; color: var(--ink-3); margin-top: 6px; font-style: italic; }
  h1, h2 { page-break-after: avoid; }
  pre, table, .figure, .card { page-break-inside: avoid; }
  section.page { page-break-before: always; }
  .section-marker { color: var(--brand); font-weight: 700; letter-spacing: .8px;
                    text-transform: uppercase; font-size: 9pt; }
</style>
</head>
<body>

<section class="cover">
  <div class="cover-card">
    <div style="font-size:9pt;letter-spacing:6px;color:var(--brand);font-weight:600;margin-bottom:14px;">
      ENGINEERING DOCUMENTATION
    </div>
    <h1 class="cover-title" style="border:0;margin-bottom:6px;">CleverTap Integration Tool</h1>
    <p class="cover-sub">AI-powered event tracking plan generator<br>for websites and Android apps</p>
    <div class="badge-row">
      <span class="pill brand">Node.js</span>
      <span class="pill brand">React</span>
      <span class="pill brand">Puppeteer</span>
      <span class="pill brand">Multi-LLM</span>
    </div>
    <p class="cover-meta">
      Internal engineering reference<br>
      Onboarding documentation for the codebase
    </p>
  </div>
</section>

<main>

<section>
  <h1 style="margin-top:6mm;">Contents</h1>
  <div class="toc">
    <ol>
      <li><span class="num">1.</span>Executive overview</li>
      <li><span class="num">2.</span>Tech stack &amp; project layout</li>
      <li><span class="num">3.</span>System architecture</li>
      <li><span class="num">4.</span>Core workflows
        <ol>
          <li>Website scan</li>
          <li>APK scan (with RAG retrieval)</li>
          <li>Campaign generation</li>
          <li>Event sending to CleverTap</li>
          <li>Training upload &mdash; growing the corpus</li>
        </ol>
      </li>
      <li><span class="num">5.</span>Vertical classification (the core idea)</li>
      <li><span class="num">6.</span>Key engineering decisions</li>
      <li><span class="num">7.</span>Training &amp; retrieval (RAG corpus)</li>
      <li><span class="num">8.</span>File-by-file map</li>
      <li><span class="num">9.</span>API reference</li>
      <li><span class="num">10.</span>Configuration &amp; environment variables</li>
      <li><span class="num">11.</span>Resilience &amp; failure modes</li>
      <li><span class="num">12.</span>Known limitations</li>
      <li><span class="num">13.</span>Glossary</li>
    </ol>
  </div>
</section>

<section class="page">
  <span class="section-marker">Section 1</span>
  <h1>Executive overview</h1>
  <p>
    The <strong>CleverTap Integration Tool</strong> is an internal product that helps client teams
    bootstrap a CleverTap event tracking plan in minutes instead of weeks. It accepts either a
    <strong>website URL</strong> or an <strong>Android APK</strong>, crawls/parses it, infers the
    business vertical, and asks an LLM to produce a tailored set of 45&ndash;55 events with categories,
    priorities, properties, and trigger descriptions &mdash; ready to be implemented and dispatched
    to CleverTap via the included tracker script.
  </p>
  <p>The app is a thin React frontend wrapping a Node.js backend that orchestrates four kinds of work:</p>
  <ul>
    <li><strong>Web crawling</strong> &mdash; Puppeteer visits a homepage, follows sitemap or anchors, and merges signals from up to 8 pages.</li>
    <li><strong>APK parsing</strong> &mdash; ZIP-based string extraction from <code>AndroidManifest.xml</code>, <code>resources.arsc</code>, and DEX files (no Java/apktool required).</li>
    <li><strong>AI generation</strong> &mdash; A multi-provider router (Groq / Gemini / Anthropic) with prompt caching, JSON mode, retry, and result caching.</li>
    <li><strong>CleverTap dispatch</strong> &mdash; A small wrapper around the CleverTap HTTP API for sending single or batched events with credential validation.</li>
  </ul>
  <div class="callout ok">
    <strong>Why the tool exists.</strong> A new client onboarding to CleverTap typically spends days
    discussing &ldquo;what should we track?&rdquo; This tool generates a defensible first draft in under a
    minute by reading the actual site/app rather than asking the team to design from scratch.
  </div>
</section>

<section class="page">
  <span class="section-marker">Section 2</span>
  <h1>Tech stack &amp; project layout</h1>

  <h2>Stack at a glance</h2>
  <table>
    <thead><tr><th style="width:30%;">Layer</th><th>Technology</th><th>Why this choice</th></tr></thead>
    <tbody>
      <tr><td>Frontend</td><td>React (CRA)</td><td>Single-page wizard with no routing complexity; familiar to all engineers.</td></tr>
      <tr><td>Backend</td><td>Node.js 18+ &amp; Express 4</td><td>Async-first, same language as frontend, native HTTPS for AI calls.</td></tr>
      <tr><td>Web crawler</td><td>Puppeteer 21 (headless Chrome)</td><td>Handles SPAs and JS-rendered content; bundled Chromium fallback.</td></tr>
      <tr><td>APK parser</td><td><code>adm-zip</code></td><td>Pure-JS ZIP reader &mdash; APKs are ZIPs; no Java/apktool dependency.</td></tr>
      <tr><td>File uploads</td><td><code>multer</code></td><td>Streams APK to <code>os.tmpdir()</code> &mdash; no RAM blow-up on large files.</td></tr>
      <tr><td>AI providers</td><td>Groq &middot; Google Gemini &middot; Anthropic</td><td>One environment variable picks which to use; failover-friendly.</td></tr>
      <tr><td>Outbound API</td><td>CleverTap HTTP API v2</td><td>Direct REST; no SDK lock-in.</td></tr>
    </tbody>
  </table>

  <h2>Repository layout</h2>
  <pre><code>clevertap-tool/
+-- backend/
|   +-- server.js              Express entry point
|   +-- routes.js              /api endpoints + Multer upload configs + trainer gate
|   +-- scanner.js             Website scanning pipeline (1,693 LoC)
|   +-- apkscanner.js          APK parsing pipeline + RAG retrieval (~810 LoC)
|   +-- campaignGenerator.js   Post-scan campaign generation (324 LoC)
|   +-- clevertap.js           CleverTap HTTP API wrapper (139 LoC)
|   +-- training/
|   |   +-- store.js           JSON corpus + atomic writes + in-memory index
|   |   +-- retriever.js       BM25 (pluggable factory)
|   |   +-- signalsSummary.js  Canonical text builder + shared tokeniser
|   |   +-- sheetValidator.js  Tolerant CSV/JSON parser
|   |   +-- data/corpus.json   The corpus itself (auto-created on first add)
|   +-- package.json
+-- frontend/
    +-- src/
        +-- pages/
        |   +-- Wizard.jsx              Main 5-step UI (1,691 LoC)
        |   +-- CampaignSuggestions.jsx Campaign cards
        |   +-- TrainingAdmin.jsx       Trainer-only corpus UI
        |   +-- EventLog.jsx            Live event-send log
        +-- App.js, App.css, index.js   CRA shell + routing</code></pre>
</section>

<section class="page">
  <span class="section-marker">Section 3</span>
  <h1>System architecture</h1>
  <p>Three concentric layers: <strong>browser</strong>, <strong>API service</strong>, and <strong>external dependencies</strong>. The browser never talks to any third-party except through our backend.</p>

  <div class="figure">
    <svg viewBox="0 0 760 460" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto">
          <path d="M0,0 L10,5 L0,10 z" fill="#7b8294"/>
        </marker>
      </defs>
      <rect x="20" y="20" width="200" height="420" rx="10" fill="#fef4ee" stroke="#ff5a1f" stroke-width="1.5"/>
      <text x="120" y="46" text-anchor="middle" font-weight="700" font-size="14" fill="#cc4717">Browser (React)</text>
      <rect x="40" y="68" width="160" height="44" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="120" y="86" text-anchor="middle" font-size="12" font-weight="600">Wizard.jsx</text>
      <text x="120" y="102" text-anchor="middle" font-size="10" fill="#7b8294">5-step flow UI</text>
      <rect x="40" y="124" width="160" height="40" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="120" y="148" text-anchor="middle" font-size="11">CampaignSuggestions</text>
      <rect x="40" y="176" width="160" height="40" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="120" y="200" text-anchor="middle" font-size="11">EventLog</text>

      <rect x="270" y="20" width="240" height="420" rx="10" fill="#f0f6ff" stroke="#2c7be5" stroke-width="1.5"/>
      <text x="390" y="46" text-anchor="middle" font-weight="700" font-size="14" fill="#1b5fb8">Backend (Express)</text>
      <rect x="290" y="68" width="200" height="34" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="390" y="89" text-anchor="middle" font-size="11" font-weight="600">server.js / routes.js</text>
      <rect x="290" y="114" width="200" height="42" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="390" y="132" text-anchor="middle" font-size="11" font-weight="600">scanner.js</text>
      <text x="390" y="146" text-anchor="middle" font-size="9.5" fill="#7b8294">Puppeteer crawl + AI</text>
      <rect x="290" y="168" width="200" height="42" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="390" y="186" text-anchor="middle" font-size="11" font-weight="600">apkscanner.js</text>
      <text x="390" y="200" text-anchor="middle" font-size="9.5" fill="#7b8294">ZIP string extraction + AI</text>
      <rect x="290" y="222" width="200" height="42" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="390" y="240" text-anchor="middle" font-size="11" font-weight="600">campaignGenerator.js</text>
      <text x="390" y="254" text-anchor="middle" font-size="9.5" fill="#7b8294">Post-scan AI campaigns</text>
      <rect x="290" y="276" width="200" height="42" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="390" y="294" text-anchor="middle" font-size="11" font-weight="600">clevertap.js</text>
      <text x="390" y="308" text-anchor="middle" font-size="9.5" fill="#7b8294">REST wrapper, batch + single</text>
      <rect x="290" y="330" width="200" height="36" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="390" y="352" text-anchor="middle" font-size="10.5" fill="#7b8294">In-memory caches &middot; timeouts &middot; retries</text>

      <rect x="560" y="20" width="180" height="420" rx="10" fill="#fff6ec" stroke="#e67e22" stroke-width="1.5"/>
      <text x="650" y="46" text-anchor="middle" font-weight="700" font-size="14" fill="#a85a14">External</text>
      <rect x="580" y="68" width="140" height="38" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="650" y="91" text-anchor="middle" font-size="11">Puppeteer / Chrome</text>
      <rect x="580" y="118" width="140" height="38" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="650" y="141" text-anchor="middle" font-size="11">Groq API</text>
      <rect x="580" y="168" width="140" height="38" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="650" y="191" text-anchor="middle" font-size="11">Gemini API</text>
      <rect x="580" y="218" width="140" height="38" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="650" y="241" text-anchor="middle" font-size="11">Anthropic API</text>
      <rect x="580" y="268" width="140" height="38" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="650" y="291" text-anchor="middle" font-size="11">CleverTap API</text>
      <rect x="580" y="318" width="140" height="38" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="650" y="341" text-anchor="middle" font-size="11">Sitemap fetch (HTTP)</text>

      <line x1="220" y1="120" x2="270" y2="120" stroke="#7b8294" stroke-width="1.6" marker-end="url(#arrow)"/>
      <text x="245" y="113" text-anchor="middle" font-size="9" fill="#7b8294">REST</text>
      <line x1="490" y1="135" x2="580" y2="87"  stroke="#7b8294" stroke-width="1.4" marker-end="url(#arrow)"/>
      <line x1="490" y1="190" x2="580" y2="137" stroke="#7b8294" stroke-width="1.4" marker-end="url(#arrow)"/>
      <line x1="490" y1="245" x2="580" y2="187" stroke="#7b8294" stroke-width="1.4" marker-end="url(#arrow)"/>
      <line x1="490" y1="245" x2="580" y2="237" stroke="#7b8294" stroke-width="1.4" marker-end="url(#arrow)"/>
      <line x1="490" y1="300" x2="580" y2="287" stroke="#7b8294" stroke-width="1.4" marker-end="url(#arrow)"/>
      <line x1="490" y1="135" x2="580" y2="337" stroke="#7b8294" stroke-width="1.4" marker-end="url(#arrow)"/>
    </svg>
    <div class="figure-caption">Fig. 1 &mdash; Three-tier architecture. Frontend talks only to the backend; backend fans out to providers.</div>
  </div>
</section>

<section class="page">
  <span class="section-marker">Section 4</span>
  <h1>Core workflows</h1>
  <p>Four sequenced flows cover everything the tool does. Numbers in the diagrams correspond to file/line references explained inline.</p>

  <h2>4.1 &nbsp; Website scan</h2>
  <p>
    Entry point: <code>POST /api/scan</code> with <code>{ url }</code>. The pipeline returns a JSON
    object containing 45&ndash;50 events plus the inferred vertical, business description, and analytics
    insight. End-to-end latency on a warm cache hit is &lt; 50 ms; cold runs are 30&ndash;90 seconds.
  </p>

  <div class="figure">
    <svg viewBox="0 0 760 520" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <marker id="ar2" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto">
          <path d="M0,0 L10,5 L0,10 z" fill="#7b8294"/>
        </marker>
      </defs>
      <rect x="30" y="20" width="170" height="50" rx="8" fill="#fef4ee" stroke="#ff5a1f"/>
      <text x="115" y="42" text-anchor="middle" font-size="11.5" font-weight="600">1. URL received</text>
      <text x="115" y="58" text-anchor="middle" font-size="9.5" fill="#7b8294">routes.js / scanWebsite()</text>

      <rect x="240" y="20" width="170" height="50" rx="8" fill="#f0f6ff" stroke="#2c7be5"/>
      <text x="325" y="42" text-anchor="middle" font-size="11.5" font-weight="600">2. Cache check</text>
      <text x="325" y="58" text-anchor="middle" font-size="9.5" fill="#7b8294">Map keyed on URL, 24h TTL</text>

      <rect x="450" y="20" width="170" height="50" rx="8" fill="#e0f3e6" stroke="#27ae60"/>
      <text x="535" y="42" text-anchor="middle" font-size="11.5" font-weight="600">2a. HIT then return</text>
      <text x="535" y="58" text-anchor="middle" font-size="9.5" fill="#7b8294">~0 ms, $0 cost</text>

      <rect x="30" y="110" width="170" height="50" rx="8" fill="#fff" stroke="#ddd"/>
      <text x="115" y="132" text-anchor="middle" font-size="11.5" font-weight="600">3. Puppeteer launch</text>
      <text x="115" y="148" text-anchor="middle" font-size="9.5" fill="#7b8294">stealth headers, 18s/page</text>

      <rect x="240" y="110" width="170" height="50" rx="8" fill="#fff" stroke="#ddd"/>
      <text x="325" y="132" text-anchor="middle" font-size="11.5" font-weight="600">4. Homepage load</text>
      <text x="325" y="148" text-anchor="middle" font-size="9.5" fill="#7b8294">extract signals (H1, CTA, ...)</text>

      <rect x="450" y="110" width="170" height="50" rx="8" fill="#fff" stroke="#ddd"/>
      <text x="535" y="132" text-anchor="middle" font-size="11.5" font-weight="600">5. Sitemap fetch</text>
      <text x="535" y="148" text-anchor="middle" font-size="9.5" fill="#7b8294">/sitemap.xml first</text>

      <rect x="240" y="200" width="170" height="50" rx="8" fill="#fff" stroke="#ddd"/>
      <text x="325" y="222" text-anchor="middle" font-size="11.5" font-weight="600">6. Anchor fallback</text>
      <text x="325" y="238" text-anchor="middle" font-size="9.5" fill="#7b8294">only if sitemap empty</text>

      <rect x="450" y="200" width="170" height="50" rx="8" fill="#fff" stroke="#ddd"/>
      <text x="535" y="222" text-anchor="middle" font-size="11.5" font-weight="600">7. selectPages()</text>
      <text x="535" y="238" text-anchor="middle" font-size="9.5" fill="#7b8294">3 products + 2 cats quota</text>

      <rect x="30" y="290" width="170" height="50" rx="8" fill="#fff" stroke="#ddd"/>
      <text x="115" y="312" text-anchor="middle" font-size="11.5" font-weight="600">8. Batch crawl</text>
      <text x="115" y="328" text-anchor="middle" font-size="9.5" fill="#7b8294">3 parallel pages / batch</text>

      <rect x="240" y="290" width="170" height="50" rx="8" fill="#fff" stroke="#ddd"/>
      <text x="325" y="312" text-anchor="middle" font-size="11.5" font-weight="600">9. mergeSignals()</text>
      <text x="325" y="328" text-anchor="middle" font-size="9.5" fill="#7b8294">dedupe + JSON-LD summarise</text>

      <rect x="450" y="290" width="170" height="50" rx="8" fill="#fef4ee" stroke="#ff5a1f"/>
      <text x="535" y="312" text-anchor="middle" font-size="11.5" font-weight="600">10. buildPrompt()</text>
      <text x="535" y="328" text-anchor="middle" font-size="9.5" fill="#7b8294">{full, cacheable, dynamic}</text>

      <rect x="30" y="380" width="170" height="60" rx="8" fill="#fef4ee" stroke="#ff5a1f"/>
      <text x="115" y="404" text-anchor="middle" font-size="11.5" font-weight="600">11. callAIWithRetry()</text>
      <text x="115" y="420" text-anchor="middle" font-size="9.5" fill="#7b8294">JSON mode + repair retry</text>

      <rect x="240" y="380" width="170" height="60" rx="8" fill="#fff" stroke="#ddd"/>
      <text x="325" y="404" text-anchor="middle" font-size="11.5" font-weight="600">12. parseAIResponse()</text>
      <text x="325" y="420" text-anchor="middle" font-size="9.5" fill="#7b8294">validate + 3-event fallback</text>

      <rect x="450" y="380" width="170" height="60" rx="8" fill="#e0f3e6" stroke="#27ae60"/>
      <text x="535" y="404" text-anchor="middle" font-size="11.5" font-weight="600">13. Cache + return</text>
      <text x="535" y="420" text-anchor="middle" font-size="9.5" fill="#7b8294">store result for 24h</text>

      <line x1="200" y1="45" x2="240" y2="45" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar2)"/>
      <line x1="410" y1="45" x2="450" y2="45" stroke="#27ae60" stroke-width="1.4" stroke-dasharray="3 3" marker-end="url(#ar2)"/>
      <line x1="325" y1="70" x2="115" y2="110" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar2)"/>
      <text x="200" y="92" text-anchor="middle" font-size="9" fill="#7b8294">MISS</text>
      <line x1="200" y1="135" x2="240" y2="135" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar2)"/>
      <line x1="410" y1="135" x2="450" y2="135" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar2)"/>
      <line x1="535" y1="160" x2="325" y2="200" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar2)"/>
      <line x1="410" y1="225" x2="450" y2="225" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar2)"/>
      <line x1="535" y1="250" x2="115" y2="290" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar2)"/>
      <line x1="200" y1="315" x2="240" y2="315" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar2)"/>
      <line x1="410" y1="315" x2="450" y2="315" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar2)"/>
      <line x1="535" y1="340" x2="115" y2="380" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar2)"/>
      <line x1="200" y1="410" x2="240" y2="410" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar2)"/>
      <line x1="410" y1="410" x2="450" y2="410" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar2)"/>

      <text x="380" y="495" text-anchor="middle" font-size="10" fill="#7b8294" font-style="italic">
        Steps 1&ndash;13: full pipeline wrapped in a 180s scan-level timeout (scanner.js, SCAN_TIMEOUT_MS).
      </text>
    </svg>
    <div class="figure-caption">Fig. 2 &mdash; Website scan pipeline. Cache hit short-circuits the 12-step path.</div>
  </div>

  <h3>Important details</h3>
  <ul>
    <li><strong>Sitemap-first discovery</strong> &mdash; one cheap HTTP GET often returns 50&ndash;500 URLs without needing JS rendering. Falls back to anchor scraping if missing.</li>
    <li><strong>Page-type quotas</strong> &mdash; <code>selectPages</code> samples up to 3 product pages and 2 category pages so the model sees variation, not just one detail page.</li>
    <li><strong>Result cache</strong> &mdash; module-level <code>Map</code> with 24h TTL, LRU eviction at 50 entries. Repeat scans return instantly.</li>
    <li><strong>Anthropic prompt caching</strong> &mdash; the stable preamble (intro + 50+ library examples + rules) is sent in a <code>system</code> block with <code>cache_control: ephemeral</code>. ~70% input-token cost reduction within a 5-minute window.</li>
  </ul>

  <h2>4.2 &nbsp; APK scan</h2>
  <p>
    Entry point: <code>POST /api/scan-apk</code> with multipart upload (field name <code>apk</code>).
    Max size <code>APK_MAX_SIZE_MB</code> env var (default <strong>500 MB</strong>). No Java, no apktool.
  </p>

  <div class="figure">
    <svg viewBox="0 0 760 450" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <marker id="ar3" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto">
          <path d="M0,0 L10,5 L0,10 z" fill="#7b8294"/>
        </marker>
      </defs>
      <rect x="30"  y="20"  width="170" height="50" rx="8" fill="#fef4ee" stroke="#ff5a1f"/>
      <text x="115" y="42"  text-anchor="middle" font-size="11.5" font-weight="600">1. Multer accepts</text>
      <text x="115" y="58"  text-anchor="middle" font-size="9.5" fill="#7b8294">streams to os.tmpdir()</text>

      <rect x="240" y="20"  width="170" height="50" rx="8" fill="#fff" stroke="#ddd"/>
      <text x="325" y="42"  text-anchor="middle" font-size="11.5" font-weight="600">2. AdmZip open</text>
      <text x="325" y="58"  text-anchor="middle" font-size="9.5" fill="#7b8294">APK is just a ZIP</text>

      <rect x="450" y="20"  width="290" height="50" rx="8" fill="#fff" stroke="#ddd"/>
      <text x="595" y="42"  text-anchor="middle" font-size="11.5" font-weight="600">3. Filter target entries</text>
      <text x="595" y="58"  text-anchor="middle" font-size="9.5" fill="#7b8294">Manifest, resources.arsc, assets, 3 DEX</text>

      <rect x="30"  y="110" width="290" height="50" rx="8" fill="#fff" stroke="#ddd"/>
      <text x="175" y="132" text-anchor="middle" font-size="11.5" font-weight="600">4. Extract strings (ASCII + UTF-16)</text>
      <text x="175" y="148" text-anchor="middle" font-size="9.5" fill="#7b8294">Android binary XML is UTF-16 LE</text>

      <rect x="360" y="110" width="380" height="50" rx="8" fill="#fff" stroke="#ddd"/>
      <text x="550" y="132" text-anchor="middle" font-size="11.5" font-weight="600">5. classifyApkStrings()</text>
      <text x="550" y="148" text-anchor="middle" font-size="9.5" fill="#7b8294">Regex bucketing: perms, activities, SDKs, schemes, UI</text>

      <rect x="30"  y="200" width="290" height="50" rx="8" fill="#fef4ee" stroke="#ff5a1f"/>
      <text x="175" y="222" text-anchor="middle" font-size="11.5" font-weight="600">6. inferFeaturesFromPermissions()</text>
      <text x="175" y="238" text-anchor="middle" font-size="9.5" fill="#7b8294">CAMERA then Photo, BIOMETRIC then Auth, etc.</text>

      <rect x="360" y="200" width="380" height="50" rx="8" fill="#fef4ee" stroke="#ff5a1f"/>
      <text x="550" y="222" text-anchor="middle" font-size="11.5" font-weight="600">7. deriveVerticalHints()</text>
      <text x="550" y="238" text-anchor="middle" font-size="9.5" fill="#7b8294">SDK + perm + string scan, candidate verticals</text>

      <rect x="30"  y="290" width="290" height="50" rx="8" fill="#dfeaff" stroke="#2c7be5"/>
      <text x="175" y="312" text-anchor="middle" font-size="11.5" font-weight="600">8. trainingStore.retrieve()</text>
      <text x="175" y="328" text-anchor="middle" font-size="9.5" fill="#7b8294">BM25 over corpus, top-K neighbours</text>

      <rect x="360" y="290" width="380" height="50" rx="8" fill="#fef4ee" stroke="#ff5a1f"/>
      <text x="550" y="312" text-anchor="middle" font-size="11.5" font-weight="600">9. buildApkPrompt(signals, neighbours)</text>
      <text x="550" y="328" text-anchor="middle" font-size="9.5" fill="#7b8294">Vertical discipline + curated examples</text>

      <rect x="30"  y="380" width="710" height="50" rx="8" fill="#e0f3e6" stroke="#27ae60"/>
      <text x="385" y="402" text-anchor="middle" font-size="11.5" font-weight="600">10. callAI() then parseAIResponse() then return</text>
      <text x="385" y="418" text-anchor="middle" font-size="9.5" fill="#7b8294">detectedVertical, 45&ndash;55 events, apkMeta, basedOn[]</text>

      <line x1="200" y1="45"  x2="240" y2="45"  stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar3)"/>
      <line x1="410" y1="45"  x2="450" y2="45"  stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar3)"/>
      <line x1="595" y1="70"  x2="175" y2="110" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar3)"/>
      <line x1="320" y1="135" x2="360" y2="135" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar3)"/>
      <line x1="550" y1="160" x2="175" y2="200" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar3)"/>
      <line x1="320" y1="225" x2="360" y2="225" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar3)"/>
      <line x1="550" y1="250" x2="175" y2="290" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar3)"/>
      <line x1="320" y1="315" x2="360" y2="315" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar3)"/>
      <line x1="550" y1="340" x2="385" y2="380" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar3)"/>
    </svg>
    <div class="figure-caption">Fig. 3 &mdash; APK scan pipeline. Step 8 retrieves the most similar entries from the training corpus (RAG); step 9&apos;s prompt is therefore a curated hybrid of generic library patterns and the organisation&apos;s own conventions.</div>
  </div>

  <h3>What gets reliably extracted from an APK</h3>
  <div class="grid-2">
    <div class="card">
      <strong style="color:var(--ok);">Robust signals</strong>
      <ul>
        <li>Permissions (<code>android.permission.*</code>)</li>
        <li>Deep-link schemes (<code>myapp://</code>)</li>
        <li>Third-party SDKs (Firebase, Razorpay, AppsFlyer, etc.)</li>
        <li>Package name pattern <code>a.b.c</code></li>
      </ul>
    </div>
    <div class="card">
      <strong style="color:var(--warn);">Fragile signals</strong>
      <ul>
        <li>Activity / Fragment class names &mdash; R8 obfuscates these</li>
        <li>UI strings &mdash; Compose moves text into DEX constants</li>
        <li>App label &mdash; lives in binary AXML, not the string pool</li>
        <li>Locale-specific strings &mdash; only default <code>res/values/</code> is scanned</li>
      </ul>
    </div>
  </div>

  <h2>4.3 &nbsp; Campaign generation</h2>
  <p>
    After the user selects which events to track, <code>POST /api/campaigns</code> generates 4&ndash;6
    end-to-end campaign strategies (trigger, channels, steps, message copy, KPIs).
    <code>campaignGenerator.js</code> mirrors the scanner&apos;s AI router but uses a simpler one-shot prompt.
  </p>

  <div class="figure">
    <svg viewBox="0 0 760 220" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <marker id="ar4" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto">
          <path d="M0,0 L10,5 L0,10 z" fill="#7b8294"/>
        </marker>
      </defs>
      <rect x="30"  y="30" width="170" height="60" rx="8" fill="#fef4ee" stroke="#ff5a1f"/>
      <text x="115" y="56" text-anchor="middle" font-size="11.5" font-weight="600">Selected events</text>
      <text x="115" y="72" text-anchor="middle" font-size="9.5" fill="#7b8294">+ scan result context</text>

      <rect x="240" y="30" width="170" height="60" rx="8" fill="#fff" stroke="#ddd"/>
      <text x="325" y="50" text-anchor="middle" font-size="11.5" font-weight="600">detectPlatform()</text>
      <text x="325" y="66" text-anchor="middle" font-size="9.5" fill="#7b8294">web-only vs has-mobile-app</text>
      <text x="325" y="80" text-anchor="middle" font-size="9.5" fill="#7b8294">filters channel list</text>

      <rect x="450" y="30" width="170" height="60" rx="8" fill="#fff" stroke="#ddd"/>
      <text x="535" y="56" text-anchor="middle" font-size="11.5" font-weight="600">buildPrompt()</text>
      <text x="535" y="72" text-anchor="middle" font-size="9.5" fill="#7b8294">strict channel constraints</text>

      <rect x="240" y="130" width="170" height="60" rx="8" fill="#fef4ee" stroke="#ff5a1f"/>
      <text x="325" y="156" text-anchor="middle" font-size="11.5" font-weight="600">callAI()</text>
      <text x="325" y="172" text-anchor="middle" font-size="9.5" fill="#7b8294">Groq, Gemini, Anthropic</text>

      <rect x="450" y="130" width="170" height="60" rx="8" fill="#e0f3e6" stroke="#27ae60"/>
      <text x="535" y="156" text-anchor="middle" font-size="11.5" font-weight="600">Return 4&ndash;6 campaigns</text>
      <text x="535" y="172" text-anchor="middle" font-size="9.5" fill="#7b8294">trigger, steps, KPIs, color</text>

      <line x1="200" y1="60" x2="240" y2="60" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar4)"/>
      <line x1="410" y1="60" x2="450" y2="60" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar4)"/>
      <line x1="535" y1="90" x2="325" y2="130" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar4)"/>
      <line x1="410" y1="160" x2="450" y2="160" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar4)"/>
    </svg>
    <div class="figure-caption">Fig. 4 &mdash; Campaign generation. Platform detection prevents recommending mobile-only channels for a web-only product.</div>
  </div>

  <h2>4.4 &nbsp; Event sending to CleverTap</h2>
  <p>
    <code>POST /api/send-event</code> dispatches a single event. <code>POST /api/send-batch</code>
    sends many in one call (CleverTap&apos;s batch endpoint accepts up to 1,000 events per request).
    Both go through <code>clevertap.js</code> which wraps <code>https://&#123;region&#125;.api.clevertap.com/1/upload</code>.
  </p>
  <pre><code>// Flow:
// 1. Frontend collects accountId + passcode + events
// 2. POST /api/send-event { accountId, passcode, identity, eventName, eventData }
// 3. clevertap.js buildEventRecord() shapes the payload
// 4. callCleverTapApi() POSTs with X-CleverTap-Account-Id / X-CleverTap-Passcode headers
// 5. Response status returned to frontend then EventLog renders</code></pre>

  <h2>4.5 &nbsp; Training upload &mdash; growing the corpus</h2>
  <p>
    A trainer (org member with the shared passcode) uploads <code>(APK + event sheet)</code> pairs from
    the <strong>/training</strong> admin page. Each upload is absorbed instantly &mdash; no batch
    retraining job, no model fine-tune. The "training" is just &ldquo;run the same APK parser on the
    uploaded APK and store its signal-summary text plus the validated event sheet in the corpus.&rdquo;
  </p>

  <div class="figure">
    <svg viewBox="0 0 760 240" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <marker id="ar5" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto">
          <path d="M0,0 L10,5 L0,10 z" fill="#7b8294"/>
        </marker>
      </defs>
      <rect x="20"  y="30"  width="170" height="60" rx="8" fill="#fef4ee" stroke="#ff5a1f"/>
      <text x="105" y="55"  text-anchor="middle" font-size="11.5" font-weight="600">1. Multipart POST</text>
      <text x="105" y="71"  text-anchor="middle" font-size="9.5" fill="#7b8294">apk + sheet (.csv / .json)</text>
      <text x="105" y="84"  text-anchor="middle" font-size="9.5" fill="#7b8294">X-Trainer-Passcode header</text>

      <rect x="220" y="30"  width="170" height="60" rx="8" fill="#fff" stroke="#ddd"/>
      <text x="305" y="55"  text-anchor="middle" font-size="11.5" font-weight="600">2. parseSheet()</text>
      <text x="305" y="71"  text-anchor="middle" font-size="9.5" fill="#7b8294">tolerant CSV / JSON parse</text>
      <text x="305" y="84"  text-anchor="middle" font-size="9.5" fill="#7b8294">column-aliases, row warnings</text>

      <rect x="420" y="30"  width="170" height="60" rx="8" fill="#fff" stroke="#ddd"/>
      <text x="505" y="55"  text-anchor="middle" font-size="11.5" font-weight="600">3. extractApkSignals()</text>
      <text x="505" y="71"  text-anchor="middle" font-size="9.5" fill="#7b8294">same parser the live scan uses</text>
      <text x="505" y="84"  text-anchor="middle" font-size="9.5" fill="#7b8294">permissions, SDKs, screens, UI</text>

      <rect x="620" y="30"  width="120" height="60" rx="8" fill="#dfeaff" stroke="#2c7be5"/>
      <text x="680" y="55"  text-anchor="middle" font-size="11.5" font-weight="600">4. summarise</text>
      <text x="680" y="71"  text-anchor="middle" font-size="9.5" fill="#7b8294">canonical</text>
      <text x="680" y="84"  text-anchor="middle" font-size="9.5" fill="#7b8294">signal text blob</text>

      <rect x="120" y="150" width="240" height="60" rx="8" fill="#e0f3e6" stroke="#27ae60"/>
      <text x="240" y="175" text-anchor="middle" font-size="11.5" font-weight="600">5. trainingStore.add()</text>
      <text x="240" y="191" text-anchor="middle" font-size="9.5" fill="#7b8294">JSON file on disk (atomic write)</text>
      <text x="240" y="204" text-anchor="middle" font-size="9.5" fill="#7b8294">+ in-memory BM25 index</text>

      <rect x="400" y="150" width="340" height="60" rx="8" fill="#fff" stroke="#ddd"/>
      <text x="570" y="175" text-anchor="middle" font-size="11.5" font-weight="600">6. Immediately retrievable</text>
      <text x="570" y="191" text-anchor="middle" font-size="9.5" fill="#7b8294">Next client APK scan can pull this entry</text>
      <text x="570" y="204" text-anchor="middle" font-size="9.5" fill="#7b8294">as a few-shot exemplar in the prompt</text>

      <line x1="190" y1="60" x2="220" y2="60" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar5)"/>
      <line x1="390" y1="60" x2="420" y2="60" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar5)"/>
      <line x1="590" y1="60" x2="620" y2="60" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar5)"/>
      <line x1="680" y1="90" x2="240" y2="150" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar5)"/>
      <line x1="360" y1="180" x2="400" y2="180" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar5)"/>
    </svg>
    <div class="figure-caption">Fig. 5 &mdash; Training upload pipeline. The corpus grows incrementally; every new entry is queryable on the very next scan.</div>
  </div>

  <h3>Canonical event-sheet schema</h3>
  <p>
    The validator accepts CSV (header row required) or JSON (array of event objects). Column
    aliases &amp; camelCase are normalised; tolerant CSV mode survives rows with unquoted commas
    or extra columns &mdash; bad rows become row-level warnings rather than fatal errors.
  </p>
  <pre><code>event_name, category, priority, trigger_description, properties, reason
Product Viewed, Retention, must-have, User opens a product detail page, product_id|price|category, Funnel signal
"Mid-cart Abandon", Retention, recommended, "User leaves with items in cart, no checkout started", cart_total|hours_idle, Recovery hook</code></pre>
  <ul>
    <li><code>category</code> &isin; <code>{Acquisition, Activation, Retention, Revenue, Referral}</code>.</li>
    <li><code>priority</code> &isin; <code>{must-have, recommended, nice-to-have}</code>.</li>
    <li><code>properties</code> uses the pipe <code>|</code> separator (commas would split the row).</li>
    <li>Any cell containing a comma, quote, or newline must be double-quoted.</li>
  </ul>

</section>

<section class="page">
  <span class="section-marker">Section 5</span>
  <h1>Vertical classification &mdash; the core idea</h1>
  <p>
    The single most important engineering decision in this codebase. Before this was in place, the
    tool generated e-commerce events for every input (because the example library was 80% commerce).
    Scanning Instagram produced &ldquo;Charged&rdquo;, &ldquo;Order Tracked&rdquo;, and
    &ldquo;Wallet Viewed&rdquo;. Now it produces &ldquo;Post Liked&rdquo;, &ldquo;Story Viewed&rdquo;,
    and &ldquo;Camera Opened&rdquo;.
  </p>

  <h3>Three-part fix</h3>
  <ol>
    <li><strong>Multi-vertical example library</strong> &mdash; ~50 events tagged with a <code>vert</code>
    field covering 15&ndash;16 verticals plus universal.</li>
    <li><strong>Local hint derivation</strong> (<code>deriveVerticalHints</code>) &mdash; regex over
    extracted text to suggest candidate verticals and a <code>hasDirectMonetization</code> flag.</li>
    <li><strong>Vertical-discipline prompt</strong> &mdash; the model must classify first, then generate
    events only for that vertical&apos;s vocabulary. Explicit forbidden lists per vertical class.</li>
  </ol>

  <div class="figure">
    <svg viewBox="0 0 760 360" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <marker id="ar5" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto">
          <path d="M0,0 L10,5 L0,10 z" fill="#7b8294"/>
        </marker>
      </defs>
      <rect x="30"  y="20" width="200" height="320" rx="10" fill="#f6f7fb" stroke="#dde1eb"/>
      <text x="130" y="45" text-anchor="middle" font-weight="700" font-size="13">Inputs</text>
      <rect x="50"  y="62"  width="160" height="30" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="130" y="82" text-anchor="middle" font-size="10.5">URL / package name</text>
      <rect x="50"  y="98"  width="160" height="30" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="130" y="118" text-anchor="middle" font-size="10.5">Nav, CTAs, body text</text>
      <rect x="50"  y="134" width="160" height="30" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="130" y="154" text-anchor="middle" font-size="10.5">JSON-LD / forms</text>
      <rect x="50"  y="170" width="160" height="30" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="130" y="190" text-anchor="middle" font-size="10.5">Permissions (APK)</text>
      <rect x="50"  y="206" width="160" height="30" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="130" y="226" text-anchor="middle" font-size="10.5">SDK fingerprints</text>
      <rect x="50"  y="242" width="160" height="30" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="130" y="262" text-anchor="middle" font-size="10.5">Deep-link schemes</text>
      <rect x="50"  y="278" width="160" height="30" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="130" y="298" text-anchor="middle" font-size="10.5">Screen/activity names</text>

      <rect x="270" y="50" width="220" height="260" rx="10" fill="#fef4ee" stroke="#ff5a1f"/>
      <text x="380" y="75" text-anchor="middle" font-weight="700" font-size="13" fill="#cc4717">Prompt assembly</text>
      <rect x="290" y="92" width="180" height="44" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="380" y="112" text-anchor="middle" font-size="10.5" font-weight="600">deriveVerticalHints()</text>
      <text x="380" y="126" text-anchor="middle" font-size="9.5" fill="#7b8294">heuristic candidate verticals</text>
      <rect x="290" y="144" width="180" height="44" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="380" y="164" text-anchor="middle" font-size="10.5" font-weight="600">Multi-vertical library</text>
      <text x="380" y="178" text-anchor="middle" font-size="9.5" fill="#7b8294">~50 examples tagged with vert</text>
      <rect x="290" y="196" width="180" height="44" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="380" y="216" text-anchor="middle" font-size="10.5" font-weight="600">Two-step instructions</text>
      <text x="380" y="230" text-anchor="middle" font-size="9.5" fill="#7b8294">classify then generate</text>
      <rect x="290" y="248" width="180" height="44" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="380" y="268" text-anchor="middle" font-size="10.5" font-weight="600">Monetization rule</text>
      <text x="380" y="282" text-anchor="middle" font-size="9.5" fill="#7b8294">Charged required IFF flag true</text>

      <rect x="530" y="50" width="200" height="260" rx="10" fill="#e0f3e6" stroke="#27ae60"/>
      <text x="630" y="75" text-anchor="middle" font-weight="700" font-size="13" fill="#1e7a44">AI output</text>
      <rect x="550" y="92" width="160" height="34" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="630" y="113" text-anchor="middle" font-size="10.5" font-weight="600">detectedVertical</text>
      <rect x="550" y="134" width="160" height="34" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="630" y="155" text-anchor="middle" font-size="10.5" font-weight="600">verticalReasoning</text>
      <rect x="550" y="176" width="160" height="34" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="630" y="197" text-anchor="middle" font-size="10.5" font-weight="600">businessVertical</text>
      <rect x="550" y="218" width="160" height="34" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="630" y="239" text-anchor="middle" font-size="10.5" font-weight="600">analyticsInsight</text>
      <rect x="550" y="260" width="160" height="40" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="630" y="280" text-anchor="middle" font-size="10.5" font-weight="600">recommendedEvents</text>
      <text x="630" y="294" text-anchor="middle" font-size="9.5" fill="#7b8294">45&ndash;55, vertical-appropriate</text>

      <line x1="230" y1="180" x2="270" y2="180" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar5)"/>
      <line x1="490" y1="180" x2="530" y2="180" stroke="#7b8294" stroke-width="1.4" marker-end="url(#ar5)"/>
    </svg>
    <div class="figure-caption">Fig. 5 &mdash; Vertical classification flow. The local helper gives the model a starting point; the prompt rules force vocabulary discipline.</div>
  </div>

  <h3>Supported verticals</h3>
  <p>The model picks exactly one. Lists differ slightly between web and APK scanners.</p>
  <table>
    <thead><tr><th style="width:30%;">Vertical</th><th>Example apps / sites</th><th>Charged required?</th></tr></thead>
    <tbody>
      <tr><td><code>social</code></td><td>Instagram, X, Reddit, Pinterest</td><td>No</td></tr>
      <tr><td><code>content</code></td><td>Netflix, YouTube, Spotify, news</td><td>Sometimes (subscriptions)</td></tr>
      <tr><td><code>messaging</code></td><td>WhatsApp, Slack, Discord</td><td>No</td></tr>
      <tr><td><code>ecommerce</code></td><td>Amazon, Myntra, D2C brands</td><td><strong>Yes</strong></td></tr>
      <tr><td><code>food</code></td><td>Swiggy, Zomato, UberEats</td><td><strong>Yes</strong></td></tr>
      <tr><td><code>fintech</code></td><td>PhonePe, banking, investment</td><td><strong>Yes</strong></td></tr>
      <tr><td><code>fitness</code></td><td>Strava, MyFitnessPal</td><td>No</td></tr>
      <tr><td><code>edu</code></td><td>Duolingo, Coursera</td><td>Sometimes</td></tr>
      <tr><td><code>travel</code></td><td>MakeMyTrip, Airbnb</td><td><strong>Yes</strong></td></tr>
      <tr><td><code>rideshare</code> (APK only)</td><td>Uber, Ola</td><td><strong>Yes</strong></td></tr>
      <tr><td><code>gaming</code></td><td>Mobile games with IAP</td><td>Sometimes (IAP)</td></tr>
      <tr><td><code>saas</code> (web only)</td><td>Notion, Slack, Linear</td><td>Sometimes</td></tr>
      <tr><td><code>productivity</code></td><td>Trello, Todoist</td><td>No</td></tr>
      <tr><td><code>dating</code></td><td>Tinder, Hinge, Bumble</td><td>Sometimes</td></tr>
      <tr><td><code>health</code></td><td>1mg, Practo, Pharmeasy</td><td><strong>Yes</strong></td></tr>
      <tr><td><code>utility</code></td><td>Weather, calculators, tools</td><td>No</td></tr>
    </tbody>
  </table>
</section>

<section class="page">
  <span class="section-marker">Section 6</span>
  <h1>Key engineering decisions</h1>

  <h3>1. Multi-LLM provider router with graceful failover</h3>
  <p>
    Every AI-calling file (<code>scanner.js</code>, <code>apkscanner.js</code>, <code>campaignGenerator.js</code>)
    has the same <code>callAI()</code> function that checks env vars in priority order:
    <code>GROQ_API_KEY</code> &rarr; <code>GEMINI_API_KEY</code> &rarr; <code>ANTHROPIC_API_KEY</code>.
    Switching providers is a one-line env-var change &mdash; no code edits needed.
  </p>

  <h3>2. Native JSON mode per provider</h3>
  <p>Each provider offers a way to force pure-JSON output, eliminating the regex-fence-stripping hack:</p>
  <ul>
    <li>Groq: <code>response_format: { type: 'json_object' }</code></li>
    <li>Gemini: <code>generationConfig.responseMimeType: 'application/json'</code></li>
    <li>Anthropic: keeps text mode + relies on prompt + parser fallback</li>
  </ul>

  <h3>3. Anthropic prompt caching</h3>
  <p>
    The ~6 kB stable preamble (intro + example library + rules) is split out into a
    <code>system</code> block tagged with <code>cache_control: ephemeral</code>. Within 5 minutes,
    repeat scans pay ~10% of normal input-token rate for the cached prefix &mdash; roughly a 70% cost
    reduction on Anthropic.
  </p>

  <h3>4. Repair retry on parse failure</h3>
  <p>
    <code>callAIWithRetry()</code> wraps <code>callAI()</code>. If the first reply is unparseable or
    contains fewer than 15 events, it re-issues the call with a short repair instruction appended.
    Failures become invisible to the user; if both attempts fail, the <code>parseAIResponse()</code>
    safety net returns a 3-event stub instead of throwing.
  </p>

  <h3>5. Sitemap-first discovery</h3>
  <p>
    Anchor-link discovery on a JS-heavy SPA can find only 2&ndash;3 internal pages. A single GET to
    <code>/sitemap.xml</code> typically returns 50&ndash;500 URLs. <code>fetchSitemapUrls()</code> tries
    that first (plus <code>/sitemap_index.xml</code> as a fallback) and only crawls anchors if both fail.
  </p>

  <h3>6. Result caching with TTL + LRU</h3>
  <p>
    <code>scanner.js</code> has a module-level <code>Map</code> keyed by normalised URL with a 24h TTL
    and 50-entry cap. Subsequent scans of the same URL return instantly and cost nothing. APK scans
    are not cached (each upload has a unique temp path).
  </p>

  <h3>7. Overall scan timeout</h3>
  <p>
    A 180-second <code>Promise.race</code> wraps the entire scan. If Puppeteer hangs, an AI call
    stalls, or anything else goes wrong, the user gets a clean error instead of an indefinite spinner.
  </p>

  <h3>8. APK string extraction without Java</h3>
  <p>
    Traditional APK analysis needs <code>apktool</code>, which needs the JVM. We bypass this by
    treating the APK as a raw ZIP and string-scraping the binary entries with two passes:
    ASCII (<code>extractPrintableStrings</code>) and UTF-16 LE (<code>extractUtf16Strings</code>) &mdash;
    UTF-16 is essential because Android binary XML is UTF-16 LE encoded.
  </p>

  <h3>9. Platform detection for campaigns</h3>
  <p>
    <code>detectPlatform()</code> reads scan output (website type, business description, page types) to
    decide whether the product has a mobile app. If web-only, the campaign generator is forbidden
    from suggesting Push Notification or In-App Message channels &mdash; a real bug we hit early when
    a SaaS landing page got recommended mobile push campaigns.
  </p>

  <h3>10. Configurable APK upload ceiling</h3>
  <p>
    The Multer file-size limit reads <code>APK_MAX_SIZE_MB</code> at startup (default 500). Sites
    deploying behind a small container can drop it; teams analysing game APKs (1+ GB) can crank it
    up &mdash; no code changes required.
  </p>
</section>

<section class="page">
  <span class="section-marker">Section 7</span>
  <h1>Training &amp; retrieval (RAG corpus)</h1>
  <p>
    The training subsystem is what lets a client APK scan be informed by sheets your organisation
    has already written for similar apps. It is <strong>retrieval-augmented few-shot</strong>, not
    fine-tuning &mdash; every upload becomes a retrievable exemplar, instantly. With as few as
    10&ndash;20 entries you get a noticeable lift; with 30+ across multiple verticals you can spot
    the model adopting your vocabulary.
  </p>

  <div class="figure">
    <svg viewBox="0 0 760 400" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <marker id="ar7" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto">
          <path d="M0,0 L10,5 L0,10 z" fill="#7b8294"/>
        </marker>
      </defs>

      <!-- TRAINING column -->
      <rect x="20" y="20" width="340" height="370" rx="10" fill="#fff6ec" stroke="#e67e22" stroke-width="1.5"/>
      <text x="190" y="46" text-anchor="middle" font-weight="700" font-size="14" fill="#a85a14">Trainer flow (write path)</text>

      <rect x="40" y="68" width="300" height="42" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="190" y="86" text-anchor="middle" font-size="11" font-weight="600">POST /api/train (apk + sheet)</text>
      <text x="190" y="100" text-anchor="middle" font-size="9.5" fill="#7b8294">gated by X-Trainer-Passcode</text>

      <rect x="40" y="124" width="300" height="42" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="190" y="142" text-anchor="middle" font-size="11" font-weight="600">parseSheet() &middot; extractApkSignals()</text>
      <text x="190" y="156" text-anchor="middle" font-size="9.5" fill="#7b8294">validate + signal extract</text>

      <rect x="40" y="180" width="300" height="42" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="190" y="198" text-anchor="middle" font-size="11" font-weight="600">summariseApkSignals()</text>
      <text x="190" y="212" text-anchor="middle" font-size="9.5" fill="#7b8294">canonical text blob (permissions, SDKs, UI...)</text>

      <rect x="40" y="236" width="300" height="58" rx="6" fill="#e0f3e6" stroke="#27ae60"/>
      <text x="190" y="256" text-anchor="middle" font-size="11" font-weight="600">trainingStore.add()</text>
      <text x="190" y="270" text-anchor="middle" font-size="9.5" fill="#7b8294">corpus.json (atomic write)</text>
      <text x="190" y="282" text-anchor="middle" font-size="9.5" fill="#7b8294">+ rebuild in-memory BM25 index</text>

      <rect x="40" y="308" width="300" height="62" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="190" y="328" text-anchor="middle" font-size="10.5" font-weight="600">Persisted entry</text>
      <text x="190" y="343" text-anchor="middle" font-size="9.5" fill="#7b8294">id, signalsSummary, eventSheet</text>
      <text x="190" y="357" text-anchor="middle" font-size="9.5" fill="#7b8294">vertical, appName, createdAt</text>

      <!-- CLIENT column -->
      <rect x="400" y="20" width="340" height="370" rx="10" fill="#f0f6ff" stroke="#2c7be5" stroke-width="1.5"/>
      <text x="570" y="46" text-anchor="middle" font-weight="700" font-size="14" fill="#1b5fb8">Client scan flow (read path)</text>

      <rect x="420" y="68" width="300" height="42" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="570" y="86" text-anchor="middle" font-size="11" font-weight="600">POST /api/scan-apk (client apk)</text>
      <text x="570" y="100" text-anchor="middle" font-size="9.5" fill="#7b8294">no passcode required</text>

      <rect x="420" y="124" width="300" height="42" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="570" y="142" text-anchor="middle" font-size="11" font-weight="600">extractApkSignals()</text>
      <text x="570" y="156" text-anchor="middle" font-size="9.5" fill="#7b8294">same extractor as trainer flow</text>

      <rect x="420" y="180" width="300" height="42" rx="6" fill="#dfeaff" stroke="#2c7be5"/>
      <text x="570" y="198" text-anchor="middle" font-size="11" font-weight="600">trainingStore.retrieve()</text>
      <text x="570" y="212" text-anchor="middle" font-size="9.5" fill="#7b8294">BM25 score &middot; topK=2 &middot; minScore=0.4</text>

      <rect x="420" y="236" width="300" height="42" rx="6" fill="#fef4ee" stroke="#ff5a1f"/>
      <text x="570" y="254" text-anchor="middle" font-size="11" font-weight="600">buildApkPrompt(signals, neighbours)</text>
      <text x="570" y="268" text-anchor="middle" font-size="9.5" fill="#7b8294">neighbours spliced as &ldquo;highest-authority&rdquo; examples</text>

      <rect x="420" y="292" width="300" height="42" rx="6" fill="#fff" stroke="#ddd"/>
      <text x="570" y="310" text-anchor="middle" font-size="11" font-weight="600">callAI() &mdash; Groq / Gemini / Anthropic</text>
      <text x="570" y="324" text-anchor="middle" font-size="9.5" fill="#7b8294">max_tokens=4500 (Groq free tier)</text>

      <rect x="420" y="348" width="300" height="36" rx="6" fill="#e0f3e6" stroke="#27ae60"/>
      <text x="570" y="368" text-anchor="middle" font-size="11" font-weight="600">events[] + basedOn[] (provenance)</text>

      <!-- cross-link arrow -->
      <line x1="340" y1="265" x2="420" y2="201" stroke="#1b5fb8" stroke-width="1.5" stroke-dasharray="4 3" marker-end="url(#ar7)"/>
      <text x="380" y="223" text-anchor="middle" font-size="9" fill="#1b5fb8" font-style="italic">retrieve()</text>
    </svg>
    <div class="figure-caption">Fig. 6 &mdash; The corpus is the bridge between trainer flow and client flow. Every trainer upload becomes immediately retrievable; every client scan grounds its prompt in the closest trained exemplars.</div>
  </div>

  <h3>Why BM25 and not sentence embeddings</h3>
  <p>
    The text being indexed is keyword-heavy &mdash; permissions, SDK names, screen names, UI strings.
    BM25 is strong on this kind of text, requires zero model downloads, and runs in pure JS in a
    few milliseconds. The retriever is intentionally pluggable: the factory in
    <code>retriever.js</code> picks a backend by <code>RETRIEVAL_PROVIDER</code> env var, so
    sentence-transformers or OpenAI embeddings can be slotted in later without changing the store
    or the callers.
  </p>

  <h3>Score normalisation &mdash; what the 0&ndash;1 number means</h3>
  <p>
    Raw BM25 scores swing wildly with corpus size, so the retriever divides each doc&apos;s score by
    the top score in the result set. Scores become comparable, but with <em>only one</em> match it
    will always be 1.00. The number says &ldquo;this is the best match&rdquo; &mdash; not necessarily
    &ldquo;a great match&rdquo;. Treat scores as ordinal until the corpus has &gt;5 entries.
  </p>

  <h3>Cold-start safety</h3>
  <p>
    With zero corpus entries the retrieval call returns <code>[]</code> and the prompt collapses to
    today&apos;s library-only behaviour. There is no regression risk in deploying this code before
    any training has happened.
  </p>

  <table>
    <thead><tr><th style="width:32%;">Module</th><th>Role</th></tr></thead>
    <tbody>
      <tr><td><code>backend/training/store.js</code></td><td>JSON-file corpus, atomic writes, in-memory index, <code>add/list/get/delete/retrieve/stats</code>.</td></tr>
      <tr><td><code>backend/training/retriever.js</code></td><td>BM25 scoring with normalised similarity. Pluggable via <code>createRetriever()</code>.</td></tr>
      <tr><td><code>backend/training/signalsSummary.js</code></td><td>Builds the canonical signal text blob and shares one tokeniser between indexer and query.</td></tr>
      <tr><td><code>backend/training/sheetValidator.js</code></td><td>Tolerant CSV/JSON parser with column-aliases, camelCase normalisation, enum validation, row-level warnings.</td></tr>
      <tr><td><code>frontend/src/pages/TrainingAdmin.jsx</code></td><td>Trainer UI: passcode gate, drag-drop upload, corpus list, per-vertical stats, delete.</td></tr>
    </tbody>
  </table>
</section>

<section class="page">
  <span class="section-marker">Section 8</span>
  <h1>File-by-file map</h1>
  <table>
    <thead><tr><th style="width:35%;">File</th><th style="width:13%;">LoC</th><th>Responsibility</th></tr></thead>
    <tbody>
      <tr><td><code>backend/server.js</code></td><td>66</td><td>Express init, CORS, JSON body parser, route mounting, health check, error handler.</td></tr>
      <tr><td><code>backend/routes.js</code></td><td>~600</td><td>All <code>/api</code> endpoints, Multer config (separate ones for scan and training), trainer passcode gate, tracker-script generator.</td></tr>
      <tr><td><code>backend/scanner.js</code></td><td>1,693</td><td>Website scan pipeline. Puppeteer crawl, sitemap discovery, signal merge, prompt build, AI call, cache, timeout.</td></tr>
      <tr><td><code>backend/apkscanner.js</code></td><td>~810</td><td>APK parse pipeline. ZIP open, string extraction, regex classification, vertical hints, RAG retrieval, AI call. Exports <code>scanApk</code> and <code>extractApkSignals</code>.</td></tr>
      <tr><td><code>backend/campaignGenerator.js</code></td><td>324</td><td>Post-scan AI: takes selected events then 4&ndash;6 campaigns with channels/steps/KPIs.</td></tr>
      <tr><td><code>backend/clevertap.js</code></td><td>139</td><td>CleverTap HTTP API wrapper. <code>sendEvent</code>, <code>sendBatchEvents</code>, <code>validateCredentials</code>.</td></tr>
      <tr><td><code>backend/training/store.js</code></td><td>~180</td><td>JSON-file corpus + in-memory BM25 index. CRUD + <code>retrieve()</code> with vertical filter and score threshold.</td></tr>
      <tr><td><code>backend/training/retriever.js</code></td><td>~95</td><td>Pluggable retriever factory; BM25 implementation with normalised similarity.</td></tr>
      <tr><td><code>backend/training/signalsSummary.js</code></td><td>~75</td><td>Canonical signal-text builder and shared tokeniser (used by both indexer and query).</td></tr>
      <tr><td><code>backend/training/sheetValidator.js</code></td><td>~200</td><td>Tolerant CSV/JSON parser with column aliases, camelCase normalisation, enum validation, row warnings.</td></tr>
      <tr><td><code>frontend/src/pages/Wizard.jsx</code></td><td>1,691</td><td>The 5-step user flow: input then scan then select events then preview then push to CleverTap.</td></tr>
      <tr><td><code>frontend/src/pages/CampaignSuggestions.jsx</code></td><td>&mdash;</td><td>Renders campaign cards returned by <code>/api/campaigns</code>.</td></tr>
      <tr><td><code>frontend/src/pages/TrainingAdmin.jsx</code></td><td>~430</td><td>Trainer-only admin page: passcode gate, drag-drop upload (APK + sheet), corpus list, per-vertical stats, delete, CSV template download, inline format help.</td></tr>
      <tr><td><code>frontend/src/pages/EventLog.jsx</code></td><td>&mdash;</td><td>Live log of <code>/api/send-event</code> responses.</td></tr>
    </tbody>
  </table>
</section>

<section class="page">
  <span class="section-marker">Section 9</span>
  <h1>API reference</h1>
  <table>
    <thead><tr><th style="width:25%;">Endpoint</th><th style="width:25%;">Body / params</th><th>Response</th></tr></thead>
    <tbody>
      <tr>
        <td><code>POST /api/scan</code></td>
        <td><code>{ url: string }</code></td>
        <td>Scan result: <code>detectedVertical</code>, <code>businessVertical</code>, <code>recommendedEvents[]</code>, <code>scanSummary</code>.</td>
      </tr>
      <tr>
        <td><code>POST /api/scan-apk</code></td>
        <td>multipart, field <code>apk</code></td>
        <td>Same shape as <code>/scan</code> plus <code>apkMeta</code> (permissions, SDKs, deep links).</td>
      </tr>
      <tr>
        <td><code>POST /api/campaigns</code></td>
        <td><code>{ scanResult, selectedEvents[] }</code></td>
        <td><code>{ campaigns: [...] }</code> &mdash; 4&ndash;6 strategies.</td>
      </tr>
      <tr>
        <td><code>POST /api/send-event</code></td>
        <td><code>{ accountId, passcode, identity, eventName, eventData }</code></td>
        <td>CleverTap upload result.</td>
      </tr>
      <tr>
        <td><code>POST /api/send-batch</code></td>
        <td><code>{ accountId, passcode, events[] }</code></td>
        <td>Bulk upload result.</td>
      </tr>
      <tr>
        <td><code>POST /api/generate-script</code></td>
        <td><code>{ accountId, passcode, backendUrl, selectedEvents }</code></td>
        <td>JavaScript tracker snippet client teams can drop into their site.</td>
      </tr>
      <tr>
        <td><code>POST /api/train</code> <span class="pill warn">trainer</span></td>
        <td>multipart: <code>apk</code> + <code>sheet</code> (CSV/JSON); optional <code>app_name</code>, <code>vertical</code></td>
        <td>Adds one corpus entry. Returns the stored entry, sheet warnings, and new corpus size.</td>
      </tr>
      <tr>
        <td><code>GET /api/training</code> <span class="pill warn">trainer</span></td>
        <td>&mdash;</td>
        <td>List of corpus entries (public view: no raw signal blobs).</td>
      </tr>
      <tr>
        <td><code>GET /api/training/stats</code> <span class="pill warn">trainer</span></td>
        <td>&mdash;</td>
        <td><code>{ totalEntries, byVertical, schemaVersion }</code> &mdash; lets trainers spot coverage gaps.</td>
      </tr>
      <tr>
        <td><code>GET /api/training/:id</code> <span class="pill warn">trainer</span></td>
        <td>path param: entry id</td>
        <td>Full entry including the stored event sheet.</td>
      </tr>
      <tr>
        <td><code>DELETE /api/training/:id</code> <span class="pill warn">trainer</span></td>
        <td>path param: entry id</td>
        <td>Removes the entry and rebuilds the BM25 index.</td>
      </tr>
      <tr>
        <td><code>GET /health</code></td>
        <td>&mdash;</td>
        <td><code>{ status:'ok', timestamp }</code></td>
      </tr>
    </tbody>
  </table>
</section>

<section class="page">
  <span class="section-marker">Section 10</span>
  <h1>Configuration &amp; environment variables</h1>
  <table>
    <thead><tr><th style="width:25%;">Variable</th><th style="width:15%;">Default</th><th>Purpose</th></tr></thead>
    <tbody>
      <tr><td><code>PORT</code></td><td>4000</td><td>Backend HTTP port.</td></tr>
      <tr><td><code>GROQ_API_KEY</code></td><td>&mdash;</td><td>Preferred LLM provider (llama-3.3-70b-versatile). Cheapest, fastest.</td></tr>
      <tr><td><code>GEMINI_API_KEY</code></td><td>&mdash;</td><td>Second-choice provider (Gemini 2.0 Flash). Higher TPM than Groq free tier.</td></tr>
      <tr><td><code>ANTHROPIC_API_KEY</code></td><td>&mdash;</td><td>Third-choice provider (Claude Sonnet 4). Best quality, supports prompt caching.</td></tr>
      <tr><td><code>APK_MAX_SIZE_MB</code></td><td>500</td><td>Upload ceiling for APK files. Raise for games (1500+), lower for tight containers.</td></tr>
      <tr><td><code>CHROME_PATH</code></td><td>auto-detect</td><td>Override path to system Chrome for Puppeteer.</td></tr>
      <tr><td><code>TRAINER_PASSCODE</code></td><td>&mdash;</td><td><strong>Required to enable training endpoints.</strong> If unset, every <code>/api/train</code> and <code>/api/training/*</code> call returns 503. Sent by clients as <code>X-Trainer-Passcode</code>.</td></tr>
      <tr><td><code>RETRIEVAL_PROVIDER</code></td><td><code>bm25</code></td><td>Retriever backend. Only <code>bm25</code> ships today; the factory in <code>retriever.js</code> can be extended with MiniLM/OpenAI embeddings without changing the store.</td></tr>
      <tr><td><code>RETRIEVAL_TOPK</code></td><td>2</td><td>Max neighbours pulled into the APK prompt. Bumping to 3 doubles the few-shot signal but typically blows Groq&apos;s free-tier TPM ceiling.</td></tr>
      <tr><td><code>RETRIEVAL_MAX_EVENTS_PER_NEIGHBOR</code></td><td>25</td><td>Per-neighbour event cap before splicing into the prompt. Events are sorted must-have &rarr; recommended &rarr; nice-to-have, then sliced.</td></tr>
      <tr><td><code>GROQ_MAX_TOKENS</code></td><td>4500</td><td>Output ceiling on Groq calls. Leaves ~7.5k input headroom against the 12k TPM limit on the free tier.</td></tr>
    </tbody>
  </table>
  <div class="callout warn">
    <strong>One key is enough.</strong> The router uses the first provider whose key is present. To
    switch providers, swap which env var is set &mdash; no restart logic needed beyond the standard
    Node process restart to reload <code>process.env</code>.
  </div>
</section>

<section class="page">
  <span class="section-marker">Section 11</span>
  <h1>Resilience &amp; failure modes</h1>
  <table>
    <thead><tr><th style="width:35%;">Failure</th><th>Mitigation</th></tr></thead>
    <tbody>
      <tr><td>AI returns invalid JSON</td><td>Repair retry then 3-event safety stub if both attempts fail.</td></tr>
      <tr><td>AI returns &lt; 15 events</td><td>Same repair retry path triggers.</td></tr>
      <tr><td>Groq hits TPM rate limit (429)</td><td>Currently surfaces the &ldquo;try again in Xs&rdquo; message to the user. Future fix: parse the wait and auto-retry.</td></tr>
      <tr><td>Puppeteer fails to load homepage</td><td>Three fallback strategies (<code>networkidle2</code> then <code>domcontentloaded</code> then <code>load</code>) before throwing.</td></tr>
      <tr><td>Sitemap missing or empty</td><td>Falls back to anchor-link discovery from the rendered DOM.</td></tr>
      <tr><td>One sub-page crawl errors</td><td>Logged, other pages in the batch continue, merged signals still produced.</td></tr>
      <tr><td>Whole scan hangs</td><td>180 s <code>Promise.race</code> timeout kills it cleanly.</td></tr>
      <tr><td>APK upload exceeds limit</td><td>Multer rejects with 400 + clear error message including the configured ceiling.</td></tr>
      <tr><td>Invalid APK file</td><td><code>adm-zip</code> throws then caught in route handler then 400 to client.</td></tr>
      <tr><td>CleverTap credentials wrong</td><td><code>validateCredentials</code> hits a no-op endpoint; failures surface as 401/403.</td></tr>
    </tbody>
  </table>
</section>

<section class="page">
  <span class="section-marker">Section 12</span>
  <h1>Known limitations</h1>
  <ol>
    <li>
      <strong>R8-obfuscated APKs.</strong> Class names become <code>a.b.c</code>; screen/activity
      extraction returns nothing useful. Permissions, SDKs and deep-link schemes still work. Mitigated
      by the vertical classifier still receiving SDK + permission signal.
    </li>
    <li>
      <strong>Compose-based apps.</strong> No XML, UI strings move into DEX as constants. Screen-name
      regex misses most of them.
    </li>
    <li>
      <strong>Binary AndroidManifest.xml.</strong> We string-scrape it but cannot parse structure.
      The real <code>android:label</code>, intent-filters with scheme/host, and launcher activity are
      lost. Fix path: add <code>app-info-parser</code> (pure-JS AXML decoder).
    </li>
    <li>
      <strong>Native libraries.</strong> <code>.so</code> files in <code>lib/</code> are skipped &mdash;
      anything in native code is invisible.
    </li>
    <li>
      <strong>Anchor crawl on Cloudflare-protected sites.</strong> Bot-shield can block bare Puppeteer.
      Fix path: <code>puppeteer-extra-plugin-stealth</code>.
    </li>
    <li>
      <strong>Sitemap not used for SPAs that don&apos;t publish one.</strong> Falls back to anchor scrape
      which may find few links for client-rendered nav.
    </li>
    <li>
      <strong>Groq TPM cap is shared across all features.</strong> A scan immediately followed by a
      campaign generation can hit the rate limit. Workaround: wait ~60 seconds or use Gemini/Anthropic.
    </li>
    <li>
      <strong>Result cache is in-process.</strong> Restarting the backend clears it. Fine for single-instance
      deployments; multi-instance would need Redis.
    </li>
  </ol>
</section>

<section class="page">
  <span class="section-marker">Section 13</span>
  <h1>Glossary</h1>
  <table>
    <tbody>
      <tr><td><strong>AAB</strong></td><td>Android App Bundle &mdash; the new distribution format. Split APKs are generated from it per device.</td></tr>
      <tr><td><strong>AXML</strong></td><td>Android Binary XML &mdash; the compiled form of <code>AndroidManifest.xml</code> and layout XML.</td></tr>
      <tr><td><strong>Charged</strong></td><td>CleverTap reserved event for transactions. Unlocks built-in revenue analytics, LTV, repeat-purchase metrics.</td></tr>
      <tr><td><strong>DEX</strong></td><td>Dalvik EXecutable. The compiled Android bytecode format. Can contain string constants we extract.</td></tr>
      <tr><td><strong>JSON-LD</strong></td><td>Schema.org structured data embedded in HTML <code>&lt;script type=&quot;application/ld+json&quot;&gt;</code>. Great signal for product, organisation, breadcrumb data.</td></tr>
      <tr><td><strong>R8 / ProGuard</strong></td><td>Android code shrinker/obfuscator. Renames classes to short names, breaking our activity-name regex.</td></tr>
      <tr><td><strong>TPM</strong></td><td>Tokens-per-minute &mdash; Groq&apos;s free-tier rate limit unit (12,000 default).</td></tr>
      <tr><td><strong>Vertical</strong></td><td>One of 15&ndash;16 high-level app categories (social, ecommerce, fintech, ...). Drives which events the model generates.</td></tr>
      <tr><td><strong>Universal events</strong></td><td>Events that apply to almost every app regardless of vertical (App Opened, Account Created, Session Started).</td></tr>
      <tr><td><strong>Cache_control: ephemeral</strong></td><td>Anthropic prompt-caching marker. Cached prefix expires after ~5 min of inactivity.</td></tr>
    </tbody>
  </table>

  <hr style="margin:32px 0 22px;border:0;border-top:1px solid var(--line);">
  <p style="text-align:center;color:var(--ink-3);font-size:10pt;">
    End of document &mdash; CleverTap Integration Tool engineering documentation
  </p>
</section>

</main>
</body>
</html>`;

function findChrome() {
  const candidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    process.env.CHROME_PATH,
  ].filter(Boolean);
  for (const p of candidates) {
    try { if (fs.existsSync(p)) return p; } catch (_) {}
  }
  return null;
}

(async () => {
  const chromePath = findChrome();
  console.log('Launching headless Chrome' + (chromePath ? ` (${chromePath})` : ' (bundled)'));
  const launchOpts = {
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'],
  };
  if (chromePath) launchOpts.executablePath = chromePath;
  const browser = await puppeteer.launch(launchOpts);
  try {
    const page = await browser.newPage();
    console.log('Rendering HTML...');
    await page.setContent(HTML, { waitUntil: 'load', timeout: 60000 });
    console.log('Writing PDF to', OUTPUT_PDF);
    await page.pdf({
      path: OUTPUT_PDF,
      format: 'A4',
      printBackground: true,
      margin: { top: '0', right: '0', bottom: '0', left: '0' },
    });
    const stat = fs.statSync(OUTPUT_PDF);
    console.log(`Done — ${(stat.size / 1024).toFixed(1)} KB`);
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error('PDF generation failed:', err);
  process.exit(1);
});
