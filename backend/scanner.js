/**
 * scanner.js  –  Multi-page intelligent website analyser
 *
 * Flow:
 *  1. Load the homepage with Puppeteer
 *  2. Discover all internal links and classify them by page type
 *     (product, cart, checkout, login, signup, search, category, contact, etc.)
 *  3. Pick up to MAX_PAGES representative pages covering as many page types as possible
 *  4. Crawl all chosen pages IN PARALLEL using a shared browser
 *  5. Merge signals from all pages into a single rich context object
 *  6. Send merged context to AI — which now understands the FULL site, not just one page
 */

const puppeteer = require('puppeteer');
const https     = require('https');
const fs        = require('fs');

const MAX_PAGES      = 8;   // max pages to crawl per scan
const PAGE_TIMEOUT   = 18000;
const JS_SETTLE_MS   = 1800;

// ─── Chrome path detection ────────────────────────────────────────────────────
function findChromePath() {
  const candidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium-browser', '/usr/bin/chromium',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ];
  for (const p of candidates) {
    try { if (fs.existsSync(p)) { console.log(`[Scanner] Chrome: ${p}`); return p; } }
    catch (_) {}
  }
  console.warn('[Scanner] No system Chrome — using bundled Chromium.');
  return null;
}

function getLaunchOptions() {
  const args = [
    '--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage',
    '--disable-gpu', '--window-size=1280,900', '--disable-extensions',
    '--disable-background-networking', '--mute-audio', '--no-first-run',
  ];
  const opts = { headless: 'new', args, ignoreHTTPSErrors: true };
  const chrome = process.env.CHROME_PATH || findChromePath();
  if (chrome) opts.executablePath = chrome;
  return opts;
}

// ─── Page goto with fallback ──────────────────────────────────────────────────
async function gotoSafe(page, url) {
  const strategies = [
    { waitUntil: 'networkidle2',     timeout: PAGE_TIMEOUT },
    { waitUntil: 'domcontentloaded', timeout: PAGE_TIMEOUT },
    { waitUntil: 'load',             timeout: PAGE_TIMEOUT },
  ];
  for (const s of strategies) {
    try {
      const resp   = await page.goto(url, s);
      const status = resp ? resp.status() : 0;
      if (status < 500) return true;
    } catch (_) {}
  }
  return false;
}

// ─── Apply stealth headers ────────────────────────────────────────────────────
async function applyStealth(page) {
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false });
    window.chrome = { runtime: {} };
  });
  await page.setUserAgent(
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 ' +
    '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
  );
  await page.setViewport({ width: 1280, height: 900 });
  await page.setExtraHTTPHeaders({ 'Accept-Language': 'en-US,en;q=0.9' });
  await page.setRequestInterception(true);
  page.on('request', req => {
    if (['image', 'media', 'font'].includes(req.resourceType())) req.abort();
    else req.continue();
  });
  page.on('console', () => {});
  page.on('pageerror', () => {});
}

// ─── Page type classifier ─────────────────────────────────────────────────────
// Given a URL, returns a page type label used for deduplication and reporting
function classifyUrl(url) {
  const u = url.toLowerCase();
  if (/\/cart|\/basket|\/bag/.test(u))                          return 'cart';
  if (/\/checkout|\/payment|\/order\/new/.test(u))              return 'checkout';
  if (/\/login|\/signin|\/sign-in/.test(u))                     return 'login';
  if (/\/signup|\/register|\/join|\/create-account/.test(u))    return 'signup';
  if (/\/search|\?q=|\?query=|\?s=/.test(u))                    return 'search';
  if (/\/product\/|\/item\/|\/p\/|\/dp\/|\/pd\/|productid=/.test(u)) return 'product';
  if (/\/category\/|\/collection\/|\/catalog\/|\/browse\/|\/dept\//.test(u)) return 'category';
  if (/\/contact|\/support|\/help|\/faq/.test(u))               return 'support';
  if (/\/about|\/team|\/company/.test(u))                       return 'about';
  if (/\/pricing|\/plans|\/subscription/.test(u))               return 'pricing';
  if (/\/blog|\/news|\/article|\/post/.test(u))                 return 'blog';
  if (/\/account|\/profile|\/dashboard|\/my-/.test(u))         return 'account';
  //if (/\/wishlist|\/favorites|\/saved/.test(u))                 return 'wishlist';
  if (/\/order|\/track/.test(u))                                return 'orders';
  return 'other';
}

// ─── Discover internal links from a page ─────────────────────────────────────
async function discoverLinks(page, baseHostname) {
  return page.evaluate((hostname) => {
    return Array.from(document.querySelectorAll('a[href]'))
      .map(a => {
        try {
          const u = new URL(a.href);
          // Only same-domain links, no anchors, no files
          if (u.hostname !== hostname) return null;
          if (u.pathname === '/') return null;
          if (/\.(pdf|jpg|png|gif|zip|exe|js|css|xml|json)$/i.test(u.pathname)) return null;
          return u.href.split('#')[0]; // strip fragment
        } catch { return null; }
      })
      .filter(Boolean);
  }, baseHostname);
}

// ─── Extract signals from a single page (already loaded) ─────────────────────
async function extractSignals(page, pageType) {
  await new Promise(r => setTimeout(r, JS_SETTLE_MS));
  const data = await page.evaluate((ptype) => {
    const getText = (sel, n) =>
      Array.from(document.querySelectorAll(sel))
        .map(el => (el.innerText || el.textContent || '').trim())
        .filter(Boolean).slice(0, n);

    const navLinks = Array.from(document.querySelectorAll('nav a, header a, [role="navigation"] a'))
      .map(a => ({ text: a.innerText.trim().slice(0, 60), href: a.href }))
      .filter(l => l.text).slice(0, 30);

    const ctaTexts = Array.from(document.querySelectorAll(
      'button, a.btn, [class*="button"], [class*="cta"], input[type="submit"], [role="button"]'
    )).map(el => (el.innerText || el.textContent || el.value || '').trim())
      .filter(t => t && t.length < 80).slice(0, 40);

    const forms = Array.from(document.querySelectorAll('form')).map(f => ({
      action: f.action || '',
      id: f.id || '',
      fields: Array.from(f.querySelectorAll('input,textarea,select'))
        .map(i => i.name || i.placeholder || i.type || '').filter(Boolean).slice(0, 6),
    })).slice(0, 8);

    const jsonLd = Array.from(document.querySelectorAll('script[type="application/ld+json"]'))
      .map(s => { try { return JSON.parse(s.textContent); } catch { return null; } })
      .filter(Boolean).slice(0, 2);

    return {
      pageType:     ptype,
      url:          window.location.href,
      pageTitle:    document.title,
      metaDesc:     document.querySelector('meta[name="description"]')?.getAttribute('content') || '',
      ogType:       document.querySelector('meta[property="og:type"]')?.getAttribute('content') || '',
      ogSiteName:   document.querySelector('meta[property="og:site_name"]')?.getAttribute('content') || '',
      h1s:          getText('h1', 4),
      h2s:          getText('h2', 8),
      navLinks,
      ctaTexts,
      forms,
      jsonLd,
      bodyText:     (document.body?.innerText || '').slice(0, 1500),
    };
  }, pageType);
  return data;
}

// ─── Select best pages to crawl ───────────────────────────────────────────────
// Prioritise high-value page types; deduplicate by type; cap at MAX_PAGES
function selectPages(links, baseUrl) {
  const PRIORITY = [
    'product', 'cart', 'checkout', 'login', 'signup',
    'search', 'category', 'pricing', 'orders',
    'support', 'account', 'blog', 'about', 'other',
  ];

  // Build map: type → first URL of that type
  const byType = {};
  for (const link of links) {
    const type = classifyUrl(link);
    if (!byType[type]) byType[type] = link;
  }

  // Sort by priority
  const selected = [];
  for (const type of PRIORITY) {
    if (byType[type]) selected.push({ url: byType[type], type });
    if (selected.length >= MAX_PAGES - 1) break; // -1 to reserve slot for homepage
  }

  return selected;
}

// ─── Merge signals from multiple pages ───────────────────────────────────────
function mergeSignals(allPageData) {
  const merged = {
    pagesScanned:   allPageData.length,
    pagesSummary:   allPageData.map(p => `[${p.pageType}] ${p.pageTitle} — ${p.url}`),
    siteName:       allPageData[0]?.ogSiteName || '',
    homeTitle:      allPageData[0]?.pageTitle  || '',
    homeMetaDesc:   allPageData[0]?.metaDesc   || '',
    allH1s:         [],
    allH2s:         [],
    allNavLinks:    [],
    allCtaTexts:    [],
    allForms:       [],
    allJsonLd:      [],
    bodyTextByPage: [],
    pageTypes:      [],
  };

  for (const p of allPageData) {
    merged.allH1s.push(...(p.h1s || []));
    merged.allH2s.push(...(p.h2s || []));
    merged.allNavLinks.push(...(p.navLinks || []).map(l => l.text));
    merged.allCtaTexts.push(...(p.ctaTexts || []));
    merged.allForms.push(...(p.forms || []));
    merged.allJsonLd.push(...(p.jsonLd || []));
    merged.bodyTextByPage.push(`[${p.pageType} page] ${p.bodyText?.slice(0, 600) || ''}`);
    merged.pageTypes.push(p.pageType);
  }

  // Deduplicate
  merged.allH1s      = [...new Set(merged.allH1s)].slice(0, 15);
  merged.allH2s      = [...new Set(merged.allH2s)].slice(0, 20);
  merged.allNavLinks = [...new Set(merged.allNavLinks)].slice(0, 30);
  merged.allCtaTexts = [...new Set(merged.allCtaTexts)].slice(0, 50);
  merged.pageTypes   = [...new Set(merged.pageTypes)];

  return merged;
}

// ─── Comprehensive event library by vertical ─────────────────────────────────
// Each vertical has a full set of events covering the complete user lifecycle.
// AI is used to (a) pick the right vertical and (b) customise names/properties.
const EVENT_LIBRARY = {
  ecommerce: [
    { s: 'Acquisition',  p: 'must-have',    n: 'Page Viewed',              t: 'Every page load', props: ['page_url','page_title','referrer','utm_source','utm_medium'] },
    { s: 'Acquisition',  p: 'must-have',    n: 'Search Performed',         t: 'User submits search query', props: ['search_query','results_count','search_source','category'] },
    { s: 'Acquisition',  p: 'recommended',  n: 'Banner Clicked',           t: 'User clicks hero/promo banner', props: ['banner_id','banner_name','destination_url','position'] },
    { s: 'Activation',   p: 'must-have',    n: 'Account Created',          t: 'User completes registration', props: ['signup_method','referral_source','email','phone'] },
    { s: 'Activation',   p: 'recommended',  n: 'Login Completed',          t: 'User logs into account', props: ['login_method','device_type','is_returning_user'] },
    { s: 'Activation',   p: 'recommended',  n: 'Profile Updated',          t: 'User updates account info', props: ['fields_updated','profile_completeness_pct'] },
    { s: 'Retention',    p: 'must-have',    n: 'Product Viewed',           t: 'User views a product detail page', props: ['product_id','product_name','category','price','brand','in_stock'] },
    { s: 'Retention',    p: 'must-have',    n: 'Category Browsed',         t: 'User visits a category listing', props: ['category_name','subcategory','products_shown','page_number'] },
    { s: 'Retention',    p: 'recommended',  n: 'Filter Applied',           t: 'User applies a filter on listing', props: ['filter_type','filter_value','category','results_count'] },
    { s: 'Retention',    p: 'recommended',  n: 'Sort Applied',             t: 'User changes sort order', props: ['sort_type','category','products_count'] },
    { s: 'Retention',    p: 'recommended',  n: 'Product Image Viewed',     t: 'User zooms or scrolls product images', props: ['product_id','product_name','image_index'] },
    { s: 'Retention',    p: 'nice-to-have', n: 'Product Reviewed',         t: 'User reads or writes a review', props: ['product_id','rating','review_count','verified_purchase'] },
    //{ s: 'Revenue',      p: 'must-have',    n: 'Added to Cart',            t: 'User adds item to cart', props: ['product_id','product_name','category','price','quantity','cart_total'] },
    { s: 'Revenue',      p: 'must-have',    n: 'Cart Viewed',              t: 'User opens cart', props: ['cart_items_count','cart_total','has_coupon'] },
    //{ s: 'Revenue',      p: 'recommended',  n: 'Added to Wishlist',        t: 'User saves product to wishlist', props: ['product_id','product_name','price','category'] },
    { s: 'Revenue',      p: 'recommended',  n: 'Coupon Applied',           t: 'User applies promo/coupon code', props: ['coupon_code','discount_amount','discount_pct','cart_total'] },
    { s: 'Revenue',      p: 'recommended',  n: 'Notify Me Clicked',        t: 'User requests back-in-stock alert', props: ['product_id','product_name','category'] },
    { s: 'Revenue',      p: 'must-have',    n: 'Checkout Started',         t: 'User proceeds from cart to checkout', props: ['cart_total','items_count','has_coupon','payment_method'] },
    { s: 'Revenue',      p: 'must-have',    n: 'Payment Method Selected',  t: 'User selects payment method', props: ['payment_method','order_total','is_saved_method'] },
    { s: 'Revenue',      p: 'must-have',    n: 'Charged',                  t: 'User completes purchase — use CleverTap Charged event', props: ['Amount','Payment Mode','Charged ID','Items','coupon_used','is_first_purchase'] },
    { s: 'Revenue',      p: 'recommended',  n: 'Subscription Started',     t: 'User subscribes to membership/plan', props: ['plan_name','plan_price','billing_cycle','trial_used'] },
    { s: 'Retention',    p: 'must-have',    n: 'Order Tracked',            t: 'User checks order status', props: ['order_id','order_status','estimated_delivery','items_count'] },
    { s: 'Retention',    p: 'recommended',  n: 'Review Submitted',         t: 'User submits product review', props: ['product_id','rating','review_length','verified_buyer'] },
    { s: 'Retention',    p: 'recommended',  n: 'Return Initiated',         t: 'User starts return/refund request', props: ['order_id','product_id','return_reason','refund_amount'] },
    { s: 'Retention',    p: 'recommended',  n: 'Reorder Clicked',          t: 'User reorders a past purchase', props: ['order_id','product_count','total_value'] },
    { s: 'Retention',    p: 'must-have',    n: 'Cart Abandoned',           t: 'User leaves with items in cart (server-side)', props: ['cart_total','items_count','last_product_added','time_in_cart_mins'] },
    { s: 'Retention',    p: 'recommended',  n: 'Checkout Abandoned',       t: 'User drops off during checkout', props: ['checkout_step','cart_total','payment_method_selected'] },
    { s: 'Retention',    p: 'recommended',  n: 'Payment Failed',           t: 'Payment transaction fails', props: ['failure_reason','payment_method','order_total','retry_count'] },
    { s: 'Retention',    p: 'recommended',  n: 'Search No Results',        t: 'Search returns zero results', props: ['search_query','category','suggestions_shown'] },
    { s: 'Referral',     p: 'recommended',  n: 'Product Shared',           t: 'User shares product link', props: ['product_id','product_name','share_channel','price'] },
    { s: 'Referral',     p: 'recommended',  n: 'Referral Link Shared',     t: 'User shares referral/invite link', props: ['referral_code','share_channel','referral_bonus'] },
    { s: 'Activation',   p: 'nice-to-have', n: 'Push Notification Opted In', t: 'User enables push notifications', props: ['device_type','opt_in_source','prompt_shown'] },
    { s: 'Activation',   p: 'nice-to-have', n: 'Email Subscribed',         t: 'User subscribes to newsletter', props: ['subscription_source','email','preferences'] },
    { s: 'Retention',    p: 'nice-to-have', n: 'Offer Viewed',             t: 'User views a promotional offer', props: ['offer_id','offer_name','discount_value','expiry_date'] },
  ],

  saas: [
    { s: 'Acquisition',  p: 'must-have',    n: 'Page Viewed',              t: 'Every page load', props: ['page_url','page_title','referrer','utm_source','utm_medium'] },
    { s: 'Acquisition',  p: 'recommended',  n: 'Demo Requested',           t: 'User fills demo/contact form', props: ['company_name','team_size','use_case','source'] },
    { s: 'Acquisition',  p: 'recommended',  n: 'Pricing Page Viewed',      t: 'User visits pricing page', props: ['plan_highlighted','referrer','time_on_page_secs'] },
    { s: 'Acquisition',  p: 'recommended',  n: 'CTA Clicked',              t: 'User clicks a call-to-action button', props: ['cta_text','cta_location','page_url'] },
    { s: 'Activation',   p: 'must-have',    n: 'Account Created',          t: 'User registers for an account', props: ['signup_method','plan_selected','referral_source','company_size'] },
    { s: 'Activation',   p: 'must-have',    n: 'Email Verified',           t: 'User verifies email address', props: ['time_to_verify_mins','signup_source'] },
    { s: 'Activation',   p: 'must-have',    n: 'Onboarding Started',       t: 'User begins onboarding flow', props: ['onboarding_step','total_steps','source'] },
    { s: 'Activation',   p: 'must-have',    n: 'Onboarding Completed',     t: 'User finishes all onboarding steps', props: ['steps_completed','time_to_complete_mins','plan'] },
    { s: 'Activation',   p: 'must-have',    n: 'First Key Action',         t: 'User completes core product action first time', props: ['action_name','time_since_signup_hrs','feature_used'] },
    { s: 'Activation',   p: 'recommended',  n: 'Team Member Invited',      t: 'User invites colleague to workspace', props: ['invitee_email','role_assigned','inviter_plan'] },
    { s: 'Retention',    p: 'must-have',    n: 'Feature Used',             t: 'User engages with a core feature', props: ['feature_name','feature_category','session_number','plan'] },
    { s: 'Retention',    p: 'recommended',  n: 'Dashboard Viewed',         t: 'User opens main dashboard', props: ['widgets_count','last_login_days_ago','plan'] },
    { s: 'Retention',    p: 'recommended',  n: 'Report Generated',         t: 'User creates or exports a report', props: ['report_type','date_range','export_format'] },
    { s: 'Retention',    p: 'recommended',  n: 'Integration Connected',    t: 'User connects third-party integration', props: ['integration_name','integration_category','plan'] },
    { s: 'Retention',    p: 'recommended',  n: 'Search Performed',         t: 'User searches within app', props: ['search_query','results_count','feature_context'] },
    { s: 'Retention',    p: 'nice-to-have', n: 'Help Article Viewed',      t: 'User reads support documentation', props: ['article_title','article_category','source'] },
    { s: 'Retention',    p: 'nice-to-have', n: 'In-App Notification Clicked', t: 'User clicks notification/announcement', props: ['notification_type','cta_text','feature_promoted'] },
    { s: 'Revenue',      p: 'must-have',    n: 'Plan Upgrade Initiated',   t: 'User starts upgrade flow', props: ['current_plan','target_plan','trigger_source','upgrade_reason'] },
    { s: 'Revenue',      p: 'must-have',    n: 'Charged',                  t: 'Subscription payment completed', props: ['Amount','Payment Mode','Charged ID','plan_name','billing_cycle','is_upgrade'] },
    { s: 'Revenue',      p: 'must-have',    n: 'Trial Started',            t: 'User begins free trial', props: ['plan_name','trial_days','source','company_size'] },
    { s: 'Revenue',      p: 'must-have',    n: 'Trial Converted',          t: 'Trial user becomes paying customer', props: ['plan_selected','trial_duration_used','features_used_count'] },
    { s: 'Revenue',      p: 'recommended',  n: 'Subscription Cancelled',   t: 'User cancels subscription', props: ['plan_name','cancellation_reason','tenure_months','mrr_lost'] },
    { s: 'Revenue',      p: 'recommended',  n: 'Payment Failed',           t: 'Subscription renewal payment fails', props: ['plan_name','failure_reason','retry_attempt','amount'] },
    { s: 'Retention',    p: 'must-have',    n: 'Session Started',          t: 'User begins an app session', props: ['days_since_last_session','plan','device_type','feature_last_used'] },
    { s: 'Retention',    p: 'recommended',  n: 'Feedback Submitted',       t: 'User submits NPS or feature feedback', props: ['nps_score','feedback_type','feature_context','plan'] },
    { s: 'Referral',     p: 'recommended',  n: 'Referral Link Shared',     t: 'User shares referral link', props: ['share_channel','referral_code','plan'] },
    { s: 'Retention',    p: 'nice-to-have', n: 'Feature Tour Completed',   t: 'User finishes product tour', props: ['tour_name','steps_completed','time_taken_secs'] },
    { s: 'Retention',    p: 'nice-to-have', n: 'Export Downloaded',        t: 'User downloads data export', props: ['export_type','file_format','records_count'] },
  ],

  fintech: [
    { s: 'Acquisition',  p: 'must-have',    n: 'Page Viewed',              t: 'Every page load', props: ['page_url','page_title','referrer','utm_source'] },
    { s: 'Activation',   p: 'must-have',    n: 'Account Created',          t: 'User registers account', props: ['signup_method','referral_code','account_type'] },
    { s: 'Activation',   p: 'must-have',    n: 'KYC Started',              t: 'User begins KYC verification', props: ['kyc_step','document_type','user_type'] },
    { s: 'Activation',   p: 'must-have',    n: 'KYC Completed',            t: 'User passes KYC verification', props: ['time_to_complete_mins','document_type','verification_method'] },
    { s: 'Activation',   p: 'must-have',    n: 'Bank Account Linked',      t: 'User links bank account', props: ['bank_name','link_method','account_type'] },
    { s: 'Revenue',      p: 'must-have',    n: 'Deposit Initiated',        t: 'User starts deposit/funding', props: ['amount','payment_method','currency','source_account'] },
    { s: 'Revenue',      p: 'must-have',    n: 'Deposit Completed',        t: 'Deposit transaction succeeds', props: ['amount','payment_method','processing_time_secs','balance_after'] },
    { s: 'Revenue',      p: 'must-have',    n: 'Withdrawal Initiated',     t: 'User requests withdrawal', props: ['amount','destination','currency','reason'] },
    { s: 'Revenue',      p: 'must-have',    n: 'Charged',                  t: 'Successful financial transaction', props: ['Amount','Payment Mode','Charged ID','transaction_type','currency'] },
    { s: 'Revenue',      p: 'must-have',    n: 'Transaction Failed',       t: 'A financial transaction fails', props: ['transaction_type','failure_reason','amount','retry_count'] },
    { s: 'Retention',    p: 'must-have',    n: 'Portfolio Viewed',         t: 'User views their portfolio/holdings', props: ['total_value','holdings_count','pnl_pct','view_type'] },
    { s: 'Retention',    p: 'must-have',    n: 'Investment Made',          t: 'User invests/buys an asset', props: ['asset_name','asset_type','amount','quantity','order_type'] },
    { s: 'Retention',    p: 'must-have',    n: 'Investment Sold',          t: 'User sells/exits a position', props: ['asset_name','sell_amount','pnl_amount','hold_duration_days'] },
    { s: 'Retention',    p: 'recommended',  n: 'Price Alert Set',          t: 'User sets price alert on asset', props: ['asset_name','alert_price','current_price','direction'] },
    { s: 'Retention',    p: 'recommended',  n: 'Market Data Viewed',       t: 'User explores market charts/data', props: ['asset_name','chart_timeframe','data_type'] },
    { s: 'Retention',    p: 'recommended',  n: 'Search Performed',         t: 'User searches for asset/product', props: ['search_query','results_count','asset_type'] },
    { s: 'Retention',    p: 'recommended',  n: 'Watchlist Updated',        t: 'User adds/removes item from watchlist', props: ['asset_name','action','watchlist_size'] },
    { s: 'Retention',    p: 'recommended',  n: 'Report Viewed',            t: 'User views statement/report', props: ['report_type','date_range','download_triggered'] },
    { s: 'Activation',   p: 'recommended',  n: 'Login Completed',          t: 'User logs in', props: ['login_method','device_type','mfa_used','is_returning'] },
    { s: 'Retention',    p: 'recommended',  n: 'SIP Created',              t: 'User sets up recurring investment', props: ['asset_name','sip_amount','frequency','start_date'] },
    { s: 'Retention',    p: 'nice-to-have', n: 'Notification Preferences Set', t: 'User configures alerts', props: ['alert_types_enabled','channel_preferences'] },
    { s: 'Retention',    p: 'must-have',    n: 'Payment Failed',           t: 'Payment transaction fails', props: ['failure_reason','payment_method','amount','retry_count'] },
    { s: 'Referral',     p: 'recommended',  n: 'Referral Link Shared',     t: 'User shares referral with others', props: ['share_channel','referral_code','bonus_amount'] },
    { s: 'Retention',    p: 'nice-to-have', n: 'Educational Content Viewed', t: 'User reads investment guide/article', props: ['content_title','content_type','completion_pct'] },
    { s: 'Activation',   p: 'nice-to-have', n: 'Push Notification Opted In', t: 'User enables push/price alerts', props: ['opt_in_source','alert_types_selected'] },
  ],

  media: [
    { s: 'Acquisition',  p: 'must-have',    n: 'Page Viewed',              t: 'Every page/article load', props: ['page_url','page_title','referrer','utm_source','content_type'] },
    { s: 'Acquisition',  p: 'recommended',  n: 'Search Performed',         t: 'User searches for content', props: ['search_query','results_count','content_category'] },
    { s: 'Activation',   p: 'must-have',    n: 'Account Created',          t: 'User registers', props: ['signup_method','subscription_tier','referral_source'] },
    { s: 'Activation',   p: 'recommended',  n: 'Login Completed',          t: 'User logs in', props: ['login_method','is_subscriber','device_type'] },
    { s: 'Retention',    p: 'must-have',    n: 'Content Viewed',           t: 'User opens article/video/podcast', props: ['content_id','content_title','content_type','category','author'] },
    { s: 'Retention',    p: 'must-have',    n: 'Video Played',             t: 'User starts video playback', props: ['video_id','video_title','category','duration_secs','autoplay'] },
    { s: 'Retention',    p: 'must-have',    n: 'Content Completed',        t: 'User finishes reading/watching content', props: ['content_id','content_type','time_spent_secs','completion_pct'] },
    { s: 'Retention',    p: 'recommended',  n: 'Content Bookmarked',       t: 'User saves content to read later', props: ['content_id','content_title','category','content_type'] },
    { s: 'Retention',    p: 'recommended',  n: 'Content Shared',           t: 'User shares article/video', props: ['content_id','content_title','share_channel','content_type'] },
    { s: 'Retention',    p: 'recommended',  n: 'Comment Posted',           t: 'User submits a comment', props: ['content_id','content_type','comment_length','is_reply'] },
    { s: 'Retention',    p: 'recommended',  n: 'Category Followed',        t: 'User follows a topic/category', props: ['category_name','total_followed','source'] },
    { s: 'Retention',    p: 'recommended',  n: 'Newsletter Subscribed',    t: 'User subscribes to newsletter', props: ['newsletter_type','frequency','source_page'] },
    { s: 'Revenue',      p: 'must-have',    n: 'Paywall Encountered',      t: 'User hits subscription paywall', props: ['content_id','content_type','articles_read_this_month','plan_shown'] },
    { s: 'Revenue',      p: 'must-have',    n: 'Charged',                  t: 'Subscription payment completed', props: ['Amount','Payment Mode','Charged ID','plan_name','billing_cycle'] },
    { s: 'Revenue',      p: 'must-have',    n: 'Subscription Started',     t: 'User subscribes to paid plan', props: ['plan_name','plan_price','billing_cycle','trial_used'] },
    { s: 'Revenue',      p: 'recommended',  n: 'Subscription Cancelled',   t: 'User cancels subscription', props: ['plan_name','cancellation_reason','tenure_months'] },
    { s: 'Retention',    p: 'must-have',    n: 'Video Abandoned',          t: 'User exits video before completion', props: ['video_id','watch_duration_pct','drop_off_point_secs'] },
    { s: 'Referral',     p: 'recommended',  n: 'Content Shared',           t: 'User shares content externally', props: ['content_id','share_channel','content_type'] },
    { s: 'Retention',    p: 'recommended',  n: 'Push Notification Opted In', t: 'User enables breaking news push', props: ['opt_in_source','topic_preferences'] },
    { s: 'Retention',    p: 'nice-to-have', n: 'Ad Clicked',               t: 'User clicks an advertisement', props: ['ad_id','ad_type','ad_position','destination'] },
    { s: 'Retention',    p: 'nice-to-have', n: 'Poll Participated',        t: 'User votes in a poll', props: ['poll_id','option_selected','content_id'] },
    { s: 'Retention',    p: 'nice-to-have', n: 'Live Stream Joined',       t: 'User joins live broadcast', props: ['stream_id','stream_title','viewer_count'] },
  ],

  travel: [
    { s: 'Acquisition',  p: 'must-have',    n: 'Page Viewed',              t: 'Every page load', props: ['page_url','page_title','referrer','utm_source'] },
    { s: 'Retention',    p: 'must-have',    n: 'Search Performed',         t: 'User searches for flights/hotels/trips', props: ['search_type','origin','destination','travel_dates','pax_count'] },
    { s: 'Retention',    p: 'must-have',    n: 'Listing Viewed',           t: 'User views a specific listing', props: ['listing_id','listing_name','listing_type','price','rating','destination'] },
    { s: 'Retention',    p: 'must-have',    n: 'Date Selected',            t: 'User picks travel dates', props: ['check_in','check_out','nights','listing_type'] },
    { s: 'Retention',    p: 'recommended',  n: 'Filter Applied',           t: 'User filters search results', props: ['filter_type','filter_value','results_count'] },
    { s: 'Retention',    p: 'recommended',  n: 'Listing Compared',         t: 'User compares multiple options', props: ['listing_ids','listing_type','destination'] },
    { s: 'Revenue',      p: 'must-have',    n: 'Booking Initiated',        t: 'User starts booking flow', props: ['listing_id','listing_name','price_per_night','total_price','travel_dates'] },
    { s: 'Revenue',      p: 'must-have',    n: 'Guest Details Entered',    t: 'User fills traveller info', props: ['pax_count','booking_type','listing_type'] },
    { s: 'Revenue',      p: 'must-have',    n: 'Payment Method Selected',  t: 'User picks payment method', props: ['payment_method','total_amount','has_coupon'] },
    { s: 'Revenue',      p: 'must-have',    n: 'Charged',                  t: 'Booking payment completed', props: ['Amount','Payment Mode','Charged ID','destination','travel_dates','listing_type'] },
    { s: 'Revenue',      p: 'recommended',  n: 'Coupon Applied',           t: 'User applies promo code', props: ['coupon_code','discount_amount','booking_total'] },
    { s: 'Revenue',      p: 'must-have',    n: 'Booking Abandoned',        t: 'User drops off mid-booking', props: ['listing_id','abandonment_step','total_price','destination'] },
    //{ s: 'Retention',    p: 'must-have',    n: 'Wishlist Updated',         t: 'User saves a listing', props: ['listing_id','listing_name','destination','price'] },
    { s: 'Retention',    p: 'recommended',  n: 'Review Submitted',         t: 'User posts trip review', props: ['listing_id','rating','trip_type','review_length'] },
    { s: 'Retention',    p: 'recommended',  n: 'Itinerary Viewed',         t: 'User views their upcoming booking', props: ['booking_id','days_to_travel','listing_type'] },
    { s: 'Activation',   p: 'must-have',    n: 'Account Created',          t: 'User registers', props: ['signup_method','referral_source'] },
    { s: 'Activation',   p: 'recommended',  n: 'Login Completed',          t: 'User signs in', props: ['login_method','is_returning','device_type'] },
    { s: 'Referral',     p: 'recommended',  n: 'Listing Shared',           t: 'User shares a listing', props: ['listing_id','share_channel','destination'] },
    { s: 'Retention',    p: 'recommended',  n: 'Price Alert Set',          t: 'User sets fare/price alert', props: ['route','alert_price','travel_dates'] },
    { s: 'Retention',    p: 'nice-to-have', n: 'Push Notification Opted In', t: 'User enables travel alerts', props: ['opt_in_source','alert_types'] },
    { s: 'Retention',    p: 'nice-to-have', n: 'Currency Changed',         t: 'User switches display currency', props: ['from_currency','to_currency'] },
    { s: 'Revenue',      p: 'recommended',  n: 'Upsell Accepted',          t: 'User adds travel insurance/upgrade', props: ['upsell_type','upsell_price','base_booking_value'] },
  ],

  education: [
    { s: 'Acquisition',  p: 'must-have',    n: 'Page Viewed',              t: 'Every page load', props: ['page_url','page_title','referrer','utm_source'] },
    { s: 'Retention',    p: 'must-have',    n: 'Course Viewed',            t: 'User views course details', props: ['course_id','course_name','category','price','rating','instructor'] },
    { s: 'Retention',    p: 'must-have',    n: 'Search Performed',         t: 'User searches for courses', props: ['search_query','results_count','category_filter'] },
    { s: 'Activation',   p: 'must-have',    n: 'Account Created',          t: 'User registers', props: ['signup_method','referral_source','user_goal'] },
    { s: 'Activation',   p: 'must-have',    n: 'Enrolled in Course',       t: 'User enrolls in a course', props: ['course_id','course_name','price','is_free','category','instructor'] },
    { s: 'Revenue',      p: 'must-have',    n: 'Charged',                  t: 'Course/subscription payment done', props: ['Amount','Payment Mode','Charged ID','course_name','plan_type'] },
    { s: 'Retention',    p: 'must-have',    n: 'Lesson Started',           t: 'User begins a lesson', props: ['course_id','lesson_id','lesson_title','lesson_number','lesson_type'] },
    { s: 'Retention',    p: 'must-have',    n: 'Lesson Completed',         t: 'User finishes a lesson', props: ['course_id','lesson_id','completion_time_mins','next_lesson_id'] },
    { s: 'Retention',    p: 'must-have',    n: 'Course Completed',         t: 'User finishes all lessons', props: ['course_id','course_name','total_time_hrs','certificate_issued'] },
    { s: 'Retention',    p: 'recommended',  n: 'Quiz Attempted',           t: 'User takes a quiz/test', props: ['quiz_id','course_id','score_pct','passed','attempt_number'] },
    { s: 'Retention',    p: 'recommended',  n: 'Assignment Submitted',     t: 'User submits assignment', props: ['assignment_id','course_id','submission_type','days_before_deadline'] },
    { s: 'Retention',    p: 'recommended',  n: 'Certificate Downloaded',   t: 'User downloads completion cert', props: ['course_id','course_name','share_triggered'] },
    { s: 'Retention',    p: 'recommended',  n: 'Progress Milestone Reached', t: 'User hits 25/50/75/100% progress', props: ['course_id','milestone_pct','days_since_enrollment'] },
    { s: 'Retention',    p: 'recommended',  n: 'Lesson Abandoned',         t: 'User exits lesson before completion', props: ['lesson_id','completion_pct','time_spent_mins'] },
    { s: 'Revenue',      p: 'must-have',    n: 'Cart Abandoned',           t: 'User leaves without buying course', props: ['course_id','course_price','time_in_cart_mins'] },
    { s: 'Revenue',      p: 'recommended',  n: 'Trial Started',            t: 'User begins free trial', props: ['plan_name','trial_days','source'] },
    { s: 'Referral',     p: 'recommended',  n: 'Course Shared',            t: 'User shares a course', props: ['course_id','share_channel','course_name'] },
    { s: 'Retention',    p: 'recommended',  n: 'Discussion Posted',        t: 'User posts in course forum', props: ['course_id','post_type','is_question'] },
    { s: 'Retention',    p: 'nice-to-have', n: 'Study Streak Achieved',    t: 'User maintains daily learning streak', props: ['streak_days','course_id','badge_earned'] },
    { s: 'Activation',   p: 'nice-to-have', n: 'Learning Goal Set',        t: 'User sets weekly study goal', props: ['goal_minutes_per_week','course_count','category'] },
    { s: 'Retention',    p: 'nice-to-have', n: 'Push Notification Opted In', t: 'User enables learning reminders', props: ['opt_in_source','reminder_time_set'] },
    { s: 'Acquisition',  p: 'recommended',  n: 'Webinar Registered',       t: 'User registers for live webinar', props: ['webinar_id','webinar_title','scheduled_date','category'] },
  ],

  food: [
    { s: 'Acquisition',  p: 'must-have',    n: 'Page Viewed',              t: 'Every page load', props: ['page_url','page_title','referrer','utm_source'] },
    { s: 'Retention',    p: 'must-have',    n: 'Restaurant Viewed',        t: 'User opens restaurant page', props: ['restaurant_id','restaurant_name','cuisine','rating','delivery_time_mins','price_range'] },
    { s: 'Retention',    p: 'must-have',    n: 'Menu Browsed',             t: 'User browses menu items', props: ['restaurant_id','category_browsed','items_viewed'] },
    { s: 'Retention',    p: 'must-have',    n: 'Search Performed',         t: 'User searches restaurant/dish', props: ['search_query','location','results_count','filters_used'] },
    { s: 'Retention',    p: 'recommended',  n: 'Filter Applied',           t: 'User filters by cuisine/rating/time', props: ['filter_type','filter_value','results_count'] },
    //{ s: 'Revenue',      p: 'must-have',    n: 'Dish Added to Cart',       t: 'User adds item to cart', props: ['item_id','item_name','restaurant_id','price','quantity','customisations'] },
    { s: 'Revenue',      p: 'must-have',    n: 'Cart Viewed',              t: 'User views cart', props: ['cart_total','items_count','restaurant_id','estimated_time'] },
    { s: 'Revenue',      p: 'recommended',  n: 'Coupon Applied',           t: 'User applies coupon', props: ['coupon_code','discount_amount','cart_total'] },
    { s: 'Revenue',      p: 'must-have',    n: 'Checkout Started',         t: 'User proceeds to place order', props: ['cart_total','items_count','delivery_address_saved'] },
    { s: 'Revenue',      p: 'must-have',    n: 'Charged',                  t: 'Order placed and payment done', props: ['Amount','Payment Mode','Charged ID','restaurant_id','items_count','delivery_time_mins'] },
    { s: 'Revenue',      p: 'must-have',    n: 'Order Tracked',            t: 'User tracks delivery status', props: ['order_id','order_status','estimated_delivery_mins','restaurant_id'] },
    { s: 'Revenue',      p: 'must-have',    n: 'Cart Abandoned',           t: 'User exits with items in cart', props: ['cart_total','items_count','restaurant_id','time_in_cart_mins'] },
    { s: 'Retention',    p: 'recommended',  n: 'Restaurant Favourited',    t: 'User saves restaurant', props: ['restaurant_id','restaurant_name','cuisine'] },
    { s: 'Retention',    p: 'recommended',  n: 'Reorder Clicked',          t: 'User reorders from order history', props: ['order_id','restaurant_id','cart_total'] },
    { s: 'Retention',    p: 'recommended',  n: 'Review Submitted',         t: 'User rates order/restaurant', props: ['order_id','rating','restaurant_id','review_length'] },
    { s: 'Activation',   p: 'must-have',    n: 'Account Created',          t: 'User registers', props: ['signup_method','referral_code','delivery_area'] },
    { s: 'Activation',   p: 'recommended',  n: 'Address Saved',            t: 'User saves delivery address', props: ['address_type','city','is_default'] },
    { s: 'Revenue',      p: 'recommended',  n: 'Subscription Started',     t: 'User subscribes to meal plan/pass', props: ['plan_name','plan_price','billing_cycle'] },
    { s: 'Retention',    p: 'nice-to-have', n: 'Push Notification Opted In', t: 'User enables order/promo notifications', props: ['opt_in_source','notification_types'] },
    { s: 'Referral',     p: 'recommended',  n: 'Referral Link Shared',     t: 'User shares referral with friend', props: ['share_channel','referral_code','bonus_amount'] },
    { s: 'Revenue',      p: 'recommended',  n: 'Payment Failed',           t: 'Payment for order fails', props: ['failure_reason','payment_method','order_total'] },
    { s: 'Retention',    p: 'nice-to-have', n: 'Offer Viewed',             t: 'User views promotional offer', props: ['offer_id','offer_name','discount_value','restaurant_id'] },
  ],
};

// Map AI-detected verticals to library keys
function mapVertical(vertical) {
  const v = (vertical || '').toLowerCase();
  if (/e.?commerce|shop|retail|marketplace|jewel|fashion|apparel|electronics|furniture|grocery/.test(v)) return 'ecommerce';
  if (/saas|software|platform|tool|productivity|crm|erp|b2b|developer|api/.test(v)) return 'saas';
  if (/fintech|finance|invest|trading|crypto|stock|banking|insurance|lending|wallet/.test(v)) return 'fintech';
  if (/media|news|blog|publish|content|magazine|podcast|video|streaming|entertainment/.test(v)) return 'media';
  if (/travel|hotel|flight|booking|tourism|vacation|holiday|airbnb|hostel/.test(v)) return 'travel';
  if (/education|edtech|learning|course|tutoring|school|university|upskill/.test(v)) return 'education';
  if (/food|restaurant|delivery|recipe|dining|catering|meal/.test(v)) return 'food';
  return 'ecommerce'; // sensible default
}

// ─── Build AI prompt — only for classification & customisation ────────────────
function buildPrompt(originalUrl, merged) {
  return `You are a CleverTap analytics expert. Analyse this website and respond with ONLY a raw JSON object — no markdown, no backticks, no text before or after.

## Website
URL: ${originalUrl}
Title: ${merged.homeTitle}
Description: ${merged.homeMetaDesc.slice(0, 200)}
Pages crawled: ${merged.pageTypes.join(', ')}
H1s: ${merged.allH1s.slice(0,8).join(' | ')}
Nav: ${merged.allNavLinks.slice(0,20).join(', ')}
CTAs: ${merged.allCtaTexts.slice(0,20).join(', ')}
Body sample: ${merged.bodyTextByPage[0]?.slice(0, 400) || ''}

Respond with ONLY this JSON:
{
  "businessVertical": "one of: E-commerce, SaaS, FinTech, Media, Travel, EdTech, Food Delivery, or other specific vertical",
  "businessDescription": "2-3 sentences about what this site does and who uses it",
  "websiteType": "specific type e.g. Fashion E-commerce Store",
  "analyticsInsight": "2-3 sentences of strategic analytics insight for this business",
  "customisations": {
    "productNoun": "what they call their product e.g. Listing / Dish / Course / Asset",
    "purchaseVerb": "what completing a transaction is called e.g. Order Placed / Booking Confirmed / Trade Executed",
    "userNoun": "what they call their users e.g. Traveller / Student / Investor / Customer"
  }
}

Output ONLY valid JSON starting with { and ending with }`;
}

// ─── Generic HTTPS POST ───────────────────────────────────────────────────────
function httpsPost({ hostname, path, headers, body, timeout = 30000 }) {
  return new Promise((resolve, reject) => {
    const req = https.request({ hostname, path, method: 'POST', headers }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve(data));
    });
    req.on('error', reject);
    req.setTimeout(timeout, () => { req.destroy(); reject(new Error('Request timed out')); });
    req.write(body);
    req.end();
  });
}

// ─── AI provider router ───────────────────────────────────────────────────────
async function callAI(prompt) {
  if (process.env.GROQ_API_KEY) {
    console.log('[AI] Using Groq');
    const raw = await httpsPost({
      hostname: 'api.groq.com',
      path:     '/openai/v1/chat/completions',
      headers:  { 'Content-Type': 'application/json', 'Authorization': `Bearer ${process.env.GROQ_API_KEY}` },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile', max_tokens: 6000, temperature: 0.1,
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    const parsed = JSON.parse(raw);
    if (parsed.error) throw new Error(`Groq error: ${parsed.error.message}`);
    return parsed.choices?.[0]?.message?.content || '';
  }

  if (process.env.GEMINI_API_KEY) {
    console.log('[AI] Using Gemini');
    const raw = await httpsPost({
      hostname: 'generativelanguage.googleapis.com',
      path:     `/v1beta/models/gemini-2.0-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
      headers:  { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { maxOutputTokens: 6000, temperature: 0.1 },
      }),
    });
    const parsed = JSON.parse(raw);
    if (parsed.error) throw new Error(`Gemini error: ${parsed.error.message}`);
    return parsed.candidates?.[0]?.content?.parts?.[0]?.text || '';
  }

  if (process.env.ANTHROPIC_API_KEY) {
    console.log('[AI] Using Anthropic');
    const raw = await httpsPost({
      hostname: 'api.anthropic.com',
      path:     '/v1/messages',
      headers:  { 'Content-Type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514', max_tokens: 6000,
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    const parsed = JSON.parse(raw);
    if (parsed.error) throw new Error(`Anthropic error: ${parsed.error.message}`);
    return parsed.content?.[0]?.text || '';
  }

  throw new Error('No AI API key found. Set GROQ_API_KEY, GEMINI_API_KEY, or ANTHROPIC_API_KEY in your .env file.');
}

// ─── Main exported function ───────────────────────────────────────────────────
async function scanWebsite(originalUrl) {
  let browser;
  const allPageData = [];

  try {
    browser = await puppeteer.launch(getLaunchOptions());
    const baseHostname = new URL(originalUrl).hostname;

    // Step 1: Load homepage
    console.log(`[Scanner] Step 1/3 — Loading homepage: ${originalUrl}`);
    const homePage = await browser.newPage();
    await applyStealth(homePage);
    const homeLoaded = await gotoSafe(homePage, originalUrl);
    if (!homeLoaded) throw new Error('Could not load homepage');

    const homeSignals = await extractSignals(homePage, 'homepage');
    allPageData.push(homeSignals);
    console.log(`[Scanner] Homepage: "${homeSignals.pageTitle}"`);

    // Step 2: Discover & select pages
    console.log(`[Scanner] Step 2/3 — Discovering links...`);
    const allLinks    = await discoverLinks(homePage, baseHostname);
    const uniqueLinks = [...new Set(allLinks)];
    const pagesToCrawl = selectPages(uniqueLinks, originalUrl);
    console.log(`[Scanner] Crawling: ${pagesToCrawl.map(p => p.type).join(', ')}`);
    await homePage.close();

    // Step 3: Crawl pages in parallel batches
    console.log(`[Scanner] Step 3/3 — Crawling ${pagesToCrawl.length} pages...`);
    const BATCH_SIZE = 3;
    for (let i = 0; i < pagesToCrawl.length; i += BATCH_SIZE) {
      const batch = pagesToCrawl.slice(i, i + BATCH_SIZE);
      await Promise.all(batch.map(async ({ url, type }) => {
        const page = await browser.newPage();
        try {
          await applyStealth(page);
          const ok = await gotoSafe(page, url);
          if (ok) {
            const signals = await extractSignals(page, type);
            allPageData.push(signals);
            console.log(`[Scanner]  ✓ ${type}: ${signals.pageTitle}`);
          }
        } catch (err) {
          console.warn(`[Scanner]  ✗ ${type}: ${err.message}`);
        } finally {
          await page.close().catch(() => {});
        }
      }));
    }

    // Step 4: Merge signals
    const merged = mergeSignals(allPageData);

    // Step 5: AI classifies vertical + customisations only
    console.log(`[Scanner] Sending to AI for vertical classification...`);
    const prompt   = buildPrompt(originalUrl, merged);
    const rawReply = await callAI(prompt);

    let aiResult;
    try {
      const jsonMatch = rawReply.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error('No JSON in response');
      aiResult = JSON.parse(jsonMatch[0]);
    } catch (e) {
      console.warn('[Scanner] AI parse failed, using defaults:', e.message);
      aiResult = {
        businessVertical: 'E-commerce',
        businessDescription: `${homeSignals.pageTitle} — an online platform.`,
        websiteType: 'Website',
        analyticsInsight: 'Track user behaviour across the full funnel to optimise conversions.',
        customisations: { productNoun: 'Product', purchaseVerb: 'Order Placed', userNoun: 'Customer' },
      };
    }

    // Step 6: Pick event library by vertical & customise names
    const verticalKey  = mapVertical(aiResult.businessVertical);
    const libraryEvents = EVENT_LIBRARY[verticalKey] || EVENT_LIBRARY.ecommerce;
    const custom        = aiResult.customisations || {};

    const recommendedEvents = libraryEvents.map(ev => {
      // Customise generic nouns in event names
      let name = ev.n;
      if (custom.productNoun) {
        name = name
          .replace(/\bProduct\b/g, custom.productNoun)
          .replace(/\bListing\b/g,  custom.productNoun)
          .replace(/\bCourse\b/g,   custom.productNoun)
          .replace(/\bDish\b/g,     custom.productNoun);
      }

      return {
        eventName:           name,
        priority:            ev.p,
        category:            ev.s,
        reason:              `Tracks ${name.toLowerCase()} — essential for ${aiResult.businessVertical} analytics.`,
        triggerDescription:  ev.t,
        suggestedProperties: ev.props,
      };
    });

    console.log(`[Scanner] Done — ${recommendedEvents.length} events from ${verticalKey} library, ${allPageData.length} pages scanned`);

    return {
      url:               allPageData[0].url,
      pageTitle:         allPageData[0].pageTitle,
      pagesScanned:      allPageData.length,
      pageTypes:         merged.pageTypes,
      businessVertical:  aiResult.businessVertical,
      businessDescription: aiResult.businessDescription,
      websiteType:       aiResult.websiteType,
      recommendedEvents,
      analyticsInsight:  aiResult.analyticsInsight,
      scanSummary: {
        totalEventsRecommended: recommendedEvents.length,
        mustHave:    recommendedEvents.filter(e => e.priority === 'must-have').length,
        recommended: recommendedEvents.filter(e => e.priority === 'recommended').length,
        niceToHave:  recommendedEvents.filter(e => e.priority === 'nice-to-have').length,
        pagesScanned: allPageData.length,
      },
    };

  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

module.exports = { scanWebsite };