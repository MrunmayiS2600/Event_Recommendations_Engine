'use strict';

/**
 * One-shot smoke test for the training subsystem.
 * Run: node training/_smoketest.js
 *
 * Writes to a throwaway tmp dir so it doesn't pollute training/data/corpus.json.
 */

const fs   = require('fs');
const os   = require('os');
const path = require('path');

const { TrainingStore } = require('./store');
const { parseSheet }    = require('./sheetValidator');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'corpus-smoketest-'));
const store  = new TrainingStore({ dataDir: tmpDir });

function fakeEcommerceApk(label) {
  return {
    appLabel:        label,
    packageName:     `com.acme.${label.toLowerCase().replace(/\s+/g, '')}`,
    apkFileName:     `${label}.apk`,
    activities:      ['MainActivity', 'CartActivity', 'CheckoutActivity', 'ProductDetailActivity', 'OrdersActivity'],
    services:        ['SyncService'],
    permissions:     ['INTERNET', 'ACCESS_NETWORK_STATE', 'BILLING'],
    deepLinkSchemes: ['acme://product', 'acme://cart'],
    featureHints:    ['cart', 'checkout', 'product', 'price', 'order', 'razorpay', 'address'],
    uiStrings:       ['Add to Cart', 'Buy Now', 'Proceed to Checkout', 'Wishlist', 'Track Order'],
    sdks:            ['Razorpay', 'Firebase Analytics', 'Adjust'],
    screenNames:     ['HomeScreen', 'ProductScreen', 'CartScreen', 'CheckoutScreen', 'OrdersScreen', 'AddressScreen'],
    inferredFeatures:['payments', 'in_app_purchase'],
  };
}

function fakeFintechApk(label) {
  return {
    appLabel:        label,
    packageName:     `com.acme.${label.toLowerCase().replace(/\s+/g, '')}`,
    apkFileName:     `${label}.apk`,
    activities:      ['MainActivity', 'KycActivity', 'TransferActivity', 'AccountActivity'],
    services:        ['NotificationService'],
    permissions:     ['INTERNET', 'CAMERA', 'READ_SMS', 'USE_BIOMETRIC'],
    deepLinkSchemes: ['acme://transfer', 'acme://kyc'],
    featureHints:    ['kyc', 'upi', 'wallet', 'transfer', 'beneficiary', 'mandate'],
    uiStrings:       ['Send Money', 'Add Beneficiary', 'Complete KYC', 'Set UPI PIN', 'Statement'],
    sdks:            ['Razorpay', 'Firebase Auth', 'Jocata KYC'],
    screenNames:     ['HomeScreen', 'KycScreen', 'TransferScreen', 'BeneficiaryScreen', 'StatementScreen'],
    inferredFeatures:['payments', 'biometric_auth'],
  };
}

const ecomSheetCsv = Buffer.from(
  [
    'event_name,category,priority,trigger_description,properties,reason',
    'Product Viewed,Retention,must-have,User opens a product detail page,product_id|price|category,Core funnel signal',
    'Added to Cart,Activation,must-have,User taps Add to Cart on a product,product_id|quantity|price,Top-of-funnel intent',
    'Checkout Started,Revenue,must-have,User begins the checkout flow,cart_total|item_count,Pre-purchase intent',
    'Charged,Revenue,must-have,Payment successfully completed,order_id|amount|currency|payment_method,Revenue event',
    'Order Tracked,Retention,recommended,User views order tracking screen,order_id|status,Post-purchase engagement',
  ].join('\n'),
  'utf8'
);

const fintechSheetJson = Buffer.from(
  JSON.stringify([
    { eventName: 'KYC Started',         category: 'Activation', priority: 'must-have',   triggerDescription: 'User starts KYC flow',        suggestedProperties: ['kyc_method'],          reason: 'Critical activation step' },
    { eventName: 'KYC Completed',       category: 'Activation', priority: 'must-have',   triggerDescription: 'User completes KYC',          suggestedProperties: ['kyc_status'],          reason: 'Unlocks core product' },
    { eventName: 'Money Transferred',   category: 'Revenue',    priority: 'must-have',   triggerDescription: 'User completes a transfer',   suggestedProperties: ['amount','currency','method'], reason: 'Core revenue event' },
    { eventName: 'UPI PIN Set',         category: 'Activation', priority: 'recommended', triggerDescription: 'User sets UPI PIN',           suggestedProperties: [],                       reason: 'Activation milestone' },
  ], null, 2),
  'utf8'
);

(async () => {
  console.log('\n── 1. Parse the CSV sheet ──────────────────────────────');
  const { events: ecomEvents, errors: ecomErrors } = parseSheet({
    buffer: ecomSheetCsv,
    originalname: 'acme-shop-events.csv',
  });
  console.log(`Parsed ${ecomEvents.length} ecommerce events, ${ecomErrors.length} errors.`);
  if (ecomErrors.length) console.log('  errors:', ecomErrors);

  console.log('\n── 2. Parse the JSON sheet ─────────────────────────────');
  const { events: fintechEvents } = parseSheet({
    buffer: fintechSheetJson,
    originalname: 'acme-pay-events.json',
  });
  console.log(`Parsed ${fintechEvents.length} fintech events.`);

  console.log('\n── 3. Train: add 2 ecommerce + 1 fintech apps ──────────');
  store.add({ signals: fakeEcommerceApk('Acme Shop'),   events: ecomEvents,    vertical: 'ecommerce', appName: 'Acme Shop' });
  store.add({ signals: fakeEcommerceApk('Beta Bazaar'), events: ecomEvents,    vertical: 'ecommerce', appName: 'Beta Bazaar' });
  store.add({ signals: fakeFintechApk('Acme Pay'),      events: fintechEvents, vertical: 'fintech',   appName: 'Acme Pay' });

  console.log('\n── 4. Corpus stats ─────────────────────────────────────');
  console.log(store.stats());

  console.log('\n── 5. Retrieve for a NEW ecommerce-like APK ────────────');
  const queryEcom = {
    appLabel:        'Zeta Mart',
    packageName:     'com.zeta.mart',
    activities:      ['MainActivity', 'CartActivity', 'CheckoutActivity'],
    permissions:     ['INTERNET', 'BILLING'],
    featureHints:    ['cart', 'product', 'checkout', 'price'],
    uiStrings:       ['Add to Cart', 'Buy Now', 'Checkout'],
    sdks:            ['Razorpay'],
    screenNames:     ['ProductScreen', 'CartScreen', 'CheckoutScreen'],
    deepLinkSchemes: [],
    inferredFeatures:['payments'],
  };
  const ecomMatches = store.retrieve(queryEcom, { topK: 3, minScore: 0.2 });
  console.log(`Got ${ecomMatches.length} neighbours:`);
  ecomMatches.forEach((m) => console.log(`  - ${m.appName.padEnd(15)} vertical=${m.vertical}  score=${m.score.toFixed(3)}  events=${m.eventSheet.length}`));

  console.log('\n── 6. Retrieve for a NEW fintech-like APK ──────────────');
  const queryFintech = {
    appLabel:        'Zeta Wallet',
    packageName:     'com.zeta.wallet',
    activities:      ['MainActivity', 'KycActivity', 'TransferActivity'],
    permissions:     ['INTERNET', 'CAMERA', 'USE_BIOMETRIC'],
    featureHints:    ['kyc', 'wallet', 'transfer', 'upi'],
    uiStrings:       ['Send Money', 'Complete KYC', 'Set UPI PIN'],
    sdks:            ['Razorpay', 'Firebase Auth'],
    screenNames:     ['KycScreen', 'TransferScreen', 'BeneficiaryScreen'],
    deepLinkSchemes: [],
    inferredFeatures:['payments', 'biometric_auth'],
  };
  const fintechMatches = store.retrieve(queryFintech, { topK: 3, minScore: 0.2 });
  console.log(`Got ${fintechMatches.length} neighbours:`);
  fintechMatches.forEach((m) => console.log(`  - ${m.appName.padEnd(15)} vertical=${m.vertical}  score=${m.score.toFixed(3)}  events=${m.eventSheet.length}`));

  console.log('\n── 7. Vertical filter test ─────────────────────────────');
  const filtered = store.retrieve(queryEcom, { topK: 3, verticalFilter: 'ecommerce', minScore: 0.2 });
  console.log(`With verticalFilter=ecommerce: ${filtered.length} entries, all should be ecommerce:`);
  filtered.forEach((m) => console.log(`  - ${m.appName} (${m.vertical})`));

  console.log('\n── 8. Delete one entry ─────────────────────────────────');
  const firstId = store.list()[0].id;
  console.log(`Deleting ${firstId}...`);
  store.delete(firstId);
  console.log('Stats after delete:', store.stats());

  console.log('\n✅ All checks ran.\n');

  fs.rmSync(tmpDir, { recursive: true, force: true });
})().catch((err) => {
  console.error('Smoke test failed:', err);
  fs.rmSync(tmpDir, { recursive: true, force: true });
  process.exit(1);
});
