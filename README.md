# TRADE LENS — Smart Trading Tool & Admin Passkey System

Interactive trading assistant dashboard, time-limited Admin Passkey vault, and standalone injectible JS bot (`trade-lens-bot.js`) for Quotex and web trading terminals.

## Key Files
- `trade-lens-bot.js` — Root standalone script (for direct GitHub + jsDelivr short code loading).
- `public/trade-lens-bot.js` — Public static standalone script (served automatically at `/trade-lens-bot.js` on Vercel).
- `public/assets/aistudio/image_6afebafa.png` — Floating circular TRADE LENS orb logo.
- `vercel.json` — Vercel SPA rewrites + CORS and `no-cache` headers for `/trade-lens-bot.js`.

## Deploy on Vercel
1. Push this repository to GitHub (Public repository if using jsDelivr CDN short codes).
2. Import the repository into **Vercel** with:
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. After deploying, `/trade-lens-bot.js` is live at `https://your-vercel-domain.vercel.app/trade-lens-bot.js`.

## Injecting into Quotex
- **Direct Bookmarklet (Works even on strict CSP):** Open the **JS Bot Export** tab in the dashboard and click **Copy Bookmarklet URL**, then save it as a browser bookmark URL.
- **1-Line Vercel Loader:**
  ```js
  javascript:(function(){var s=document.createElement('script');s.src='https://your-vercel-domain.vercel.app/trade-lens-bot.js?v='+Date.now();(document.head||document.documentElement).appendChild(s);})();
  ```
- **1-Line GitHub jsDelivr Short Code:**
  ```js
  javascript:(function(){var s=document.createElement('script');s.src='https://cdn.jsdelivr.net/gh/<USERNAME>/<REPO>@main/trade-lens-bot.js';(document.head||document.documentElement).appendChild(s);})();
  ```

## Passkey System
- Signed `TL-...` pass keys issued in the **Admin Panel** embed their expiration timestamp and signature, so they validate across both the web dashboard and injected Quotex scripts without needing to re-export code.
