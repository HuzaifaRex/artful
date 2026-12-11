# ARTFUL performance update — deployment notes

## Changes included in this source update

- Removed the storefront's forced 900 ms full-screen startup loader.
- Split storefront routes into lazy-loaded chunks; the admin application is downloaded only when an `/admin` route is opened.
- Lazy-loaded the chatbot and deferred homepage product rails / the all-products request until the sections approach the viewport.
- Removed the unused Google Fonts stylesheet (the site globally uses the local Arcon font) and preload the local font instead.
- Corrected the local font URL to `/fonts/Arcon-Regular.otf`.
- Reduced the two logo assets from 12,771 × 3,600 pixels to 1,200 × 338 pixels while preserving transparency, and gave them versioned filenames so browsers cannot reuse an older logo after a deploy.
- Versioned the local font filename for safe long-lived browser caching.
- Limited product-card API responses to card-required fields and two card images; full product details still load from the product-detail endpoint.
- Applied Cloudinary automatic format/quality and width-limited transformations for card, category, CMS/banner, and product-detail images. Legacy `/api/uploads/...` URLs now accept a width parameter and remain redirects to Cloudinary (image bytes do not pass through Render).
- Added common product-list sort indexes and disabled browser/CDN storage for JSON API responses so inventory, prices, and CMS data are fetched fresh.
- Checked for a registered service worker: none is registered by this app, so there is no app-controlled offline cache to clear.
- Removed the short-lived in-memory GET response TTL; simultaneous identical requests are still coalesced while in flight.

## Vercel frontend cache configuration

The frontend cache rules are configured in `frontend/vercel.json`. See `VERCEL_CACHE_CONFIGURATION.md` for the exact paths, deployment steps, and verification commands. The backend remains on Render and retains its API cache behavior.

## Render cold-start check

If the backend is on Render's **Free Web Service** compute plan, it spins down after 15 minutes without inbound traffic; the next request can take about one minute to wake it. This is a hosting-plan cold start, not browser cache, and frontend code cannot eliminate it. Check the backend service's Compute plan in Render. For a production shop that needs consistently fast first API responses, use an always-on paid web-service instance. See https://render.com/docs/free.

## Verification limits

The source archive does not include production environment variables, live database access, or Render service settings. A full CRA production build could not be completed in this environment because `npm ci` timed out while downloading dependencies. Python compilation and static JSX parsing passed, but production build, live browser waterfall, mobile device testing, and live API/database timing still need to be run after deployment.
