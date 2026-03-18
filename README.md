# CleverTap Integration Tool
> A low-code / no-code wizard that auto-detects trackable events on any website and generates a ready-to-use CleverTap tracking script.

---

## Architecture

```
Browser (React Dashboard)
        │
        ▼
Backend (Node.js / Express — port 4000)
   ├── /api/scan           → Puppeteer scans target URL
   ├── /api/send-event     → Forwards event to CleverTap API
   ├── /api/send-batch     → Batch-forwards events
   └── /api/generate-script→ Returns personalised tracker.js snippet
        │
        ▼
CleverTap Upload API  (https://api.clevertap.com/1/upload)

Installed Website
   └── tracker.js (generated snippet)
         │  captures clicks, forms, page views, etc.
         ▼
       Backend /api/send-batch
```

---

## Project Structure

```
clevertap-tool/
├── backend/
│   ├── server.js          # Express app entry point
│   ├── routes.js          # All API route handlers + script builder
│   ├── scanner.js         # Puppeteer-based website DOM analyser
│   ├── clevertap.js       # CleverTap Upload API wrapper
│   └── package.json
│
├── frontend/
│   ├── public/
│   │   └── index.html
│   ├── src/
│   │   ├── App.js         # Router + sidebar layout
│   │   ├── App.css        # Design system & global styles
│   │   ├── index.js
│   │   └── pages/
│   │       ├── Wizard.jsx    # 5-step integration wizard
│   │       └── EventLog.jsx  # History + live test panel
│   └── package.json
│
├── tracker-script/
│   └── tracker.js         # Standalone tracking script (commented reference)
│
└── README.md
```

---

## Prerequisites

- **Node.js** v18 or later  
- **npm** v9 or later  
- A **CleverTap account** (free tier works)

---

## Quick Start

### 1. Clone / download the project

```bash
git clone https://github.com/your-org/clevertap-tool.git
cd clevertap-tool
```

### 2. Install backend dependencies

```bash
cd backend
npm install
```

> Puppeteer will automatically download a compatible Chromium binary during install (~300 MB).

### 3. Start the backend

```bash
npm start          # production
# or
npm run dev        # with nodemon auto-reload
```

Backend will be available at **http://localhost:4000**

### 4. Install and start the frontend

Open a second terminal:

```bash
cd frontend
npm install
npm start
```

The React dashboard will open at **http://localhost:3000** and proxies API calls to port 4000 automatically.

---

## Using the Wizard

1. **Enter URL** — type the page you want to analyse (e.g. `https://demo-shop.myshopify.com`).
2. **Scan** — click *Scan Website*. Puppeteer loads the page and inspects the DOM (15–30 s).
3. **Select Events** — choose which detected events to track. High-confidence events are pre-selected.
4. **Credentials** — enter your CleverTap Account ID and Passcode.
5. **Script** — copy the generated `<script>` tag and paste it into your site's HTML, before `</body>`.

---

## CleverTap Credentials

Find your credentials in the CleverTap dashboard:

```
Settings → Integration → Account Credentials
```

| Field      | Example Value   |
|------------|-----------------|
| Account ID | `ABC-123-4567Z` |
| Passcode   | `XXX-YYY-ZZZ`   |

---

## Example API Requests

### Scan a website
```bash
curl -X POST http://localhost:4000/api/scan \
  -H "Content-Type: application/json" \
  -d '{ "url": "https://example-shop.com/product/sneakers" }'
```

### Send a single event
```bash
curl -X POST http://localhost:4000/api/send-event \
  -H "Content-Type: application/json" \
  -d '{
    "accountId": "YOUR_ACCOUNT_ID",
    "passcode":  "YOUR_PASSCODE",
    "identity":  "user@example.com",
    "eventName": "Product Viewed",
    "eventData": {
      "product_name": "Air Max 90",
      "product_price": "120.00"
    }
  }'
```

### Batch send events
```bash
curl -X POST http://localhost:4000/api/send-batch \
  -H "Content-Type: application/json" \
  -d '{
    "accountId": "YOUR_ACCOUNT_ID",
    "passcode":  "YOUR_PASSCODE",
    "events": [
      { "identity": "user1", "eventName": "Page Viewed",   "eventData": { "page_url": "/home" } },
      { "identity": "user1", "eventName": "Added to Cart", "eventData": { "product": "Sneakers" } }
    ]
  }'
```

### Generate a tracking script
```bash
curl -X POST http://localhost:4000/api/generate-script \
  -H "Content-Type: application/json" \
  -d '{
    "accountId":      "YOUR_ACCOUNT_ID",
    "passcode":       "YOUR_PASSCODE",
    "backendUrl":     "https://your-backend.com",
    "selectedEvents": ["Page Viewed", "Added to Cart", "Checkout Started"]
  }'
```

---

## Tracker Script Usage (after installation)

Once the generated snippet is on your site:

```javascript
// Track a custom event anywhere in your code
CTTracker.track("CTA Clicked", { button: "Get Started", section: "hero" });

// Identify a logged-in user (call after successful login)
CTTracker.setIdentity("user@example.com");

// Immediately flush any queued events
CTTracker.flush();
```

---

## Supported Detected Events

| Event                 | Category       | Detection Method                    |
|-----------------------|----------------|-------------------------------------|
| Page Viewed           | Navigation     | Always detected                     |
| Product Viewed        | E-commerce     | URL pattern + `.product-detail`     |
| Added to Cart         | E-commerce     | `.add-to-cart` button               |
| Buy Now Clicked       | E-commerce     | `.buy-now` button                   |
| Added to Wishlist     | E-commerce     | `.add-to-wishlist` element          |
| Checkout Started      | E-commerce     | `.checkout` button / link           |
| Purchase Completed    | E-commerce     | URL pattern (thank-you pages)       |
| Category Viewed       | Navigation     | URL pattern + listing selectors     |
| User Login            | Authentication | Login form detection                |
| User Signup           | Authentication | Registration form detection         |
| Search Performed      | Navigation     | Search form / input detection       |
| Newsletter Subscribed | Engagement     | Newsletter / subscribe form         |
| Video Played          | Engagement     | `<video>`, YouTube/Vimeo iframes    |
| Contact Form Submitted| Engagement     | Contact form detection              |

---

## Deployment

### Backend (e.g. Railway, Render, Fly.io)

1. Set environment variable `PORT` if required by host.
2. Puppeteer requires a system Chromium. On most cloud hosts, install:
   ```bash
   apt-get install -y chromium-browser
   ```
   Or set `PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium-browser`.

### Frontend

```bash
cd frontend
npm run build
# Serve the build/ folder via Nginx, Netlify, Vercel, etc.
```

Remember to set the `proxy` field in `frontend/package.json` (or env vars) to point to your deployed backend URL.

---

## Environment Variables

| Variable                   | Default               | Description                       |
|----------------------------|-----------------------|-----------------------------------|
| `PORT`                     | `4000`                | Backend listening port            |
| `PUPPETEER_EXECUTABLE_PATH`| (bundled Chromium)    | Path to a custom Chromium binary  |

---

## License

MIT — free for personal and commercial use.
# EventRecommendationEngine
