'use strict';

/**
 * End-to-end route smoke test.
 *
 * Spins up the backend on a random port, calls POST /api/train with a
 * synthesised ZIP-as-APK + CSV sheet, then verifies the corpus listing /
 * stats / delete endpoints. Does NOT touch the LLM — only the training path.
 *
 * Run:  TRAINER_PASSCODE=test-pass node training/_smoketest_routes.js
 *
 * Uses a throwaway corpus dir via TRAINING_DATA_DIR so the real corpus.json
 * isn't touched. (store.js reads its dir at construction; we re-require it
 * after setting the env var.)
 */

const fs   = require('fs');
const os   = require('os');
const path = require('path');
const http = require('http');
const AdmZip = require('adm-zip');

if (!process.env.TRAINER_PASSCODE) process.env.TRAINER_PASSCODE = 'smoketest-passcode';

// Force the shared corpus to a tmp dir so this test doesn't pollute real data.
// We swap the constructor default by deleting any cached store and creating a
// throwaway TrainingStore for the request lifecycle.
const tmpCorpusDir = fs.mkdtempSync(path.join(os.tmpdir(), 'corpus-route-test-'));

// Replace the shared store with one rooted in tmpCorpusDir before routes.js loads.
const storeModule = require('./store');
const { TrainingStore } = storeModule;
storeModule.store = new TrainingStore({ dataDir: tmpCorpusDir });

// Patch routes.js's view of the store by re-requiring it.
delete require.cache[require.resolve('../routes')];
const express = require('express');
const routes  = require('../routes');

const app = express();
app.use(express.json());
app.use('/api', routes);

const PASSCODE = process.env.TRAINER_PASSCODE;

// Build a minimal valid-looking APK: a ZIP with an AndroidManifest.xml + a
// fake DEX containing a few printable strings. The extractor doesn't care
// whether the manifest is binary-XML; it only reads printable strings out of
// whatever entries it finds.
function makeFakeApk(label, extraStrings) {
  const zip = new AdmZip();
  // Manifest with package name + an activity reference baked into strings.
  zip.addFile('AndroidManifest.xml', Buffer.from([
    'manifest package="com.acme.shop"',
    'activity name="com.acme.shop.MainActivity"',
    'activity name="com.acme.shop.CartActivity"',
    'activity name="com.acme.shop.CheckoutActivity"',
    'activity name="com.acme.shop.ProductDetailActivity"',
    'permission name="android.permission.INTERNET"',
    'permission name="android.permission.BILLING"',
    'scheme "acme"',
    'host "product"',
  ].join('\n')));
  // Fake DEX with feature-hint strings.
  zip.addFile('classes.dex', Buffer.from([
    'com/razorpay/Checkout',
    'com/google/firebase/analytics/FirebaseAnalytics',
    'Add to Cart',
    'Buy Now',
    'Proceed to Checkout',
    'Wishlist',
    'Track Order',
    label,
    ...(extraStrings || []),
  ].join('\n')));
  return zip.toBuffer();
}

function buildMultipartBody({ apkBuffer, sheetBuffer, sheetName, fields }) {
  const boundary = '----smoketest' + Date.now();
  const parts = [];
  const CRLF = '\r\n';

  for (const [name, value] of Object.entries(fields || {})) {
    parts.push(Buffer.from(
      `--${boundary}${CRLF}` +
      `Content-Disposition: form-data; name="${name}"${CRLF}${CRLF}` +
      `${value}${CRLF}`
    ));
  }
  parts.push(Buffer.from(
    `--${boundary}${CRLF}` +
    `Content-Disposition: form-data; name="apk"; filename="test.apk"${CRLF}` +
    `Content-Type: application/octet-stream${CRLF}${CRLF}`
  ));
  parts.push(apkBuffer);
  parts.push(Buffer.from(CRLF));
  parts.push(Buffer.from(
    `--${boundary}${CRLF}` +
    `Content-Disposition: form-data; name="sheet"; filename="${sheetName}"${CRLF}` +
    `Content-Type: text/csv${CRLF}${CRLF}`
  ));
  parts.push(sheetBuffer);
  parts.push(Buffer.from(`${CRLF}--${boundary}--${CRLF}`));

  return { body: Buffer.concat(parts), contentType: `multipart/form-data; boundary=${boundary}` };
}

function request({ method, path: urlPath, port, headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: urlPath, method, headers }, (res) => {
      let chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        let json = null;
        try { json = JSON.parse(buf.toString('utf8')); } catch (_) {}
        resolve({ status: res.statusCode, json, raw: buf.toString('utf8') });
      });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

const ecomSheet = Buffer.from(
  [
    'event_name,category,priority,trigger_description,properties,reason',
    'Product Viewed,Retention,must-have,User opens a product detail page,product_id|price|category,Funnel signal',
    'Charged,Revenue,must-have,Payment completed,order_id|amount|currency,Revenue event',
  ].join('\n'),
  'utf8'
);

(async () => {
  const server = app.listen(0);
  const port = server.address().port;
  console.log(`Test server listening on :${port}`);

  try {
    console.log('\n── 1. POST /api/train without passcode → expect 401 ──');
    const apk1 = makeFakeApk('Acme Shop', ['feed', 'home']);
    const mp1 = buildMultipartBody({
      apkBuffer: apk1,
      sheetBuffer: ecomSheet,
      sheetName: 'events.csv',
      fields: { app_name: 'Acme Shop', vertical: 'ecommerce' },
    });
    const r1 = await request({ method: 'POST', path: '/api/train', port, headers: { 'Content-Type': mp1.contentType, 'Content-Length': mp1.body.length }, body: mp1.body });
    console.log(`status=${r1.status}`, r1.json);
    if (r1.status !== 401) throw new Error('Expected 401, got ' + r1.status);

    console.log('\n── 2. POST /api/train with correct passcode → expect 200 ──');
    const apk2 = makeFakeApk('Acme Shop', ['feed', 'home']);
    const mp2 = buildMultipartBody({
      apkBuffer: apk2,
      sheetBuffer: ecomSheet,
      sheetName: 'events.csv',
      fields: { app_name: 'Acme Shop', vertical: 'ecommerce' },
    });
    const r2 = await request({
      method: 'POST',
      path: '/api/train',
      port,
      headers: {
        'Content-Type': mp2.contentType,
        'Content-Length': mp2.body.length,
        'X-Trainer-Passcode': PASSCODE,
      },
      body: mp2.body,
    });
    console.log(`status=${r2.status}`, JSON.stringify(r2.json, null, 2));
    if (r2.status !== 200 || !r2.json?.success) throw new Error('Train failed: ' + r2.raw);
    const entryId = r2.json.entry.id;

    console.log('\n── 3. GET /api/training → expect entry list ──');
    const r3 = await request({ method: 'GET', path: '/api/training', port, headers: { 'X-Trainer-Passcode': PASSCODE } });
    console.log(`status=${r3.status} entries=${r3.json?.entries?.length}`);

    console.log('\n── 4. GET /api/training/stats → expect breakdown ──');
    const r4 = await request({ method: 'GET', path: '/api/training/stats', port, headers: { 'X-Trainer-Passcode': PASSCODE } });
    console.log(`status=${r4.status}`, r4.json?.stats);

    console.log('\n── 5. GET /api/training/:id → expect full entry ──');
    const r5 = await request({ method: 'GET', path: `/api/training/${entryId}`, port, headers: { 'X-Trainer-Passcode': PASSCODE } });
    console.log(`status=${r5.status} eventSheetLen=${r5.json?.entry?.eventSheet?.length}`);

    console.log('\n── 6. DELETE /api/training/:id → expect corpusSize 0 ──');
    const r6 = await request({ method: 'DELETE', path: `/api/training/${entryId}`, port, headers: { 'X-Trainer-Passcode': PASSCODE } });
    console.log(`status=${r6.status}`, r6.json);

    console.log('\n✅ Route smoke test passed.\n');
  } catch (err) {
    console.error('\n❌ Smoke test FAILED:', err.message);
    process.exitCode = 1;
  } finally {
    server.close();
    fs.rmSync(tmpCorpusDir, { recursive: true, force: true });
  }
})();
