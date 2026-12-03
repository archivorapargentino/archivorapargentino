# AGENTS.md

Static site for Archivo del Rap Argentino, deployed on Vercel from `main`. No build step, no package.json, no tests or lint — just push to `main` and Vercel deploys.

## Data source (critical)

All album data comes from a **published Google Sheet CSV**, fetched client-side. The sheet URL is duplicated in 4 places — update all when it changes:
- `js/app.js:1` (catalog page)
- `api/disco.js:5` (serverless OG-meta function)
- `_disco.html:99` (inline, disco detail page)
- `js/stats.js:1` (estadísticas page)

Sheet columns (index): `0` artist - album, `1` year, `2` link, `3` manual cover, `4` tracklist, `5` location, `6` crew, `7` resena. A row's **index is the album ID** used in URLs — inserting rows shifts IDs.

## Routing / API

- `/disco/:id` is not a real file: `vercel.json` rewrites it to `/api/disco?id=:id`, a Vercel serverless function.
- `api/disco.js` reads `_disco.html` as template and injects `<title>` + OG/Twitter meta tags (for social sharing) by replacing the existing `<title>`. On fetch error it silently serves the template.
- Cover resolution chain: manual cover col → YouTube thumb → Spotify/SoundCloud oEmbed → `DEFAULT_COVER` (GitHub raw URL from `archivorapargentino` main branch).
- `estadisticas.html` is a static page (no rewrite). Its Argentina map is an inline SVG from SimpleMaps (free license, attribution in page footer) — 24 paths keyed by `name` attribute; province counts from normalizing sheet col `5` via `PROVINCE_ALIASES` in `js/stats.js`.

## Gotchas

- **CSP** is set per-page via `<meta http-equiv="Content-Security-Policy">`. `index.html` allows `script-src 'self'` (no inline), `_disco.html` allows `'unsafe-inline'`. Adding a new external API/embed domain requires editing CSP in both files (and `acerca.html`/`colaborar.html` if relevant).
- Cover cache is `localStorage['hh_covers']`; append `?clearCache` to the URL to bust it. Server-side sheet cache in `api/disco.js` has a 60s TTL.
- URL params drive state: `q`, `filtro`, `orden` (see `js/app.js:34`).
- **Dead files, don't touch:** root `app.js` (stale duplicate with an old sheet URL) and `old_version.js`. The live catalog code is `js/app.js`.
- Manual covers referencing `/tapas/...` fall back to local `tapas/` dir; some covers are GitHub raw URLs to this repo.
- `"ARA Archivo rap argentino"` folder = design assets (logos/fonts), not runtime code.
- UI copy is Spanish; commits use `design: `-style prefixes.
