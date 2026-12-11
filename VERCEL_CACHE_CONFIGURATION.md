# ARTFUL permanent cache configuration (Vercel frontend)

The Vercel frontend configuration is stored in `frontend/vercel.json`. Because the
Vercel project's Root Directory is `frontend`, Vercel reads this file at the project
root during deployment.

## Cache rules included

| Path | Cache-Control | Purpose |
|---|---|---|
| `/` and `/index.html` | `no-store, no-cache, must-revalidate, max-age=0` | Always request the latest app shell |
| `/build-version.json` | `no-store, no-cache, must-revalidate, max-age=0` | Detect a newly deployed build |
| `/static/(.*)` | `public, max-age=31536000, immutable` | Cache CRA content-hashed JS/CSS chunks |
| `/fonts/(.*)` | `public, max-age=31536000, immutable` | Cache the versioned local font |
| `/logo-(.*)` | `public, max-age=31536000, immutable` | Cache versioned logo files |
| `/favicon(.*)` and `/apple-touch-icon.png` | `public, max-age=86400` | Cache icons for one day |

Do not add a blanket `/* no-store` rule. That would disable efficient caching for
static assets and increase repeat-visit downloads. JSON API responses are handled by
the backend and are not covered by these frontend static-file rules.

## Build-version refresh behavior

`npm run build` runs `prebuild`, which writes a unique `build-version.json` and the
matching frontend build constant. Open tabs check for a newer deployment every minute
and when the tab becomes visible. The page refresh is deferred while a form field is
focused or while the customer is on `/checkout`, protecting active checkout/payment
flows from an automatic reload. The cart is persisted in `localStorage` under
`artful_cart` in this project.

## Deploy

1. Keep Vercel Root Directory set to `frontend`.
2. Commit/push this updated project or upload it through your normal deployment flow.
3. Wait for the Vercel production deployment to finish.
4. Verify response headers in a terminal, replacing the domain with the live site:

```bash
curl -I https://YOUR-DOMAIN/
curl -I https://YOUR-DOMAIN/index.html
curl -I https://YOUR-DOMAIN/build-version.json
curl -I https://YOUR-DOMAIN/static/js/main.HASH.js
```

The HTML and build-version responses should show `no-store` / `no-cache`; a hashed JS
file should show `public, max-age=31536000, immutable`.

## Backend

This archive does not change the Render backend, database, payment gateway, checkout
API, or order processing. The frontend cache rules do not apply to backend API URLs.

## Verification limits

The ZIP structure and configuration JSON are validated. A full React production build
has not been run here because the project dependencies are not installed in this
runtime. Verify the Vercel deployment and the response headers after deploying.
