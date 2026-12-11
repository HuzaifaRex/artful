# ARTFUL – permanent browser cache / deployment update configuration

The frontend now generates a unique build version before every `npm run build` and
checks `/build-version.json` once per minute (and when an old tab becomes visible).
When a newer deployment is detected, it reloads the page. It waits if the customer
or admin is actively typing in a form so it does not discard in-progress input.

## Required Render response headers

For a Render **Static Site**, add these rules in the service's **Settings → Headers**.
These are response headers; HTML meta tags are not a substitute.

| Path | Header | Value |
|---|---|---|
| `/` | `Cache-Control` | `no-cache, no-store, must-revalidate, max-age=0` |
| `/index.html` | `Cache-Control` | `no-cache, no-store, must-revalidate, max-age=0` |
| `/build-version.json` | `Cache-Control` | `no-store, no-cache, must-revalidate, max-age=0` |
| `/static/*` | `Cache-Control` | `public, max-age=31536000, immutable` |
| `/fonts/*` | `Cache-Control` | `public, max-age=31536000, immutable` |
| `/logo-*` | `Cache-Control` | `public, max-age=31536000, immutable` |

CRA production JS/CSS files in `/static/` use content-hashed filenames, so long-lived
caching is safe. HTML and build-version JSON must always revalidate. Do not add a
`/* no-store` rule because that would disable efficient caching for all images/assets.

After adding headers, deploy a fresh build. Verify with:

```bash
curl -I https://YOUR-DOMAIN/
curl -I https://YOUR-DOMAIN/index.html
curl -I https://YOUR-DOMAIN/build-version.json
curl -I https://YOUR-DOMAIN/static/js/main.HASH.js
```

The first three should show `no-store` / `no-cache`; the hashed JS should show
`public, max-age=31536000, immutable`.

If the frontend is a Render **Web Service** rather than a Static Site, configure the
same response headers in that service's static-file serving layer instead. Do not
apply the Static Site instructions blindly to the API service.
