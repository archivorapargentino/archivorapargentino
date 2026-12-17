# AGENTS.md

Static site for Archivo del Rap Argentino. Primary platform: **Cloudflare Pages** (free), custom domain `archivorapargentino.com.ar`, deployed from `main`. Vercel stays as backup (`vercel.json` is harmless on CF and still works there). No build step, no package.json, no tests or lint — just push to `main`.

## Data source (critical)

All album data comes from a **published Google Sheet CSV**, fetched client-side. The sheet URL is duplicated in 5 places — update all when it changes:
- `js/app.js:1` (catalog page)
- `functions/disco/[id].js:1` (Cloudflare Pages Function, active OG-meta route)
- `api/disco.js:5` (Vercel serverless function, backup)
- `_disco.html:99` (inline, disco detail page)
- `js/stats.js:1` (estadísticas page)

Sheet columns (index): `0` artist - album, `1` year, `2` link, `3` manual cover, `4` tracklist, `5` location, `6` crew, `7` resena. A row's **index is the album ID** used in URLs — inserting rows shifts IDs.

## Routing / API

- `/disco/:id` is not a real file. On Cloudflare Pages, `functions/disco/[id].js` handles it directly (file-based routing; `vercel.json` is ignored). On Vercel (backup), `vercel.json` rewrites it to `/api/disco?id=:id`.
- The active function reads `_disco.html` as template (via `env.ASSETS.fetch`, CF can't read the FS at runtime) and injects `<title>` + OG/Twitter meta tags (for social sharing) by replacing the existing `<title>`. On fetch error it silently serves the template. Keep `functions/disco/[id].js` and `api/disco.js` in sync when changing logic.
- OG URLs of static pages (`index`, `estadisticas`, `acerca`, `colaborar`) hardcode the domain — update all 4 if the domain changes. Disco pages build their canonical from request headers, no change needed.
- Cover resolution chain: manual cover col → YouTube thumb → Spotify/SoundCloud oEmbed → `DEFAULT_COVER` (GitHub raw URL from `archivorapargentino` main branch).
- `estadisticas.html` is a static page (no rewrite). Its Argentina map is an inline SVG from SimpleMaps (free license, attribution in page footer) — 24 paths keyed by `name` attribute; province counts from normalizing sheet col `5` via `PROVINCE_ALIASES` in `js/stats.js`.

## Gotchas

- **CSP** is set per-page via `<meta http-equiv="Content-Security-Policy">`. `index.html` allows `script-src 'self'` (no inline), `_disco.html` allows `'unsafe-inline'`. Adding a new external API/embed domain requires editing CSP in both files (and `acerca.html`/`colaborar.html` if relevant).
- Cover cache is `localStorage['hh_covers']`; append `?clearCache` to the URL to bust it. Server-side sheet cache in both functions has a 60s TTL; the CF function sets `Cache-Control: public, s-maxage=300, stale-while-revalidate=86400`.
- Anti-bot: `robots.txt` blocks AI crawlers (GPTBot, ClaudeBot, CCBot, PerplexityBot, Bytespider, Amazonbot, Google-Extended, Applebot-Extended, meta-externalagent, cohere-ai); Cloudflare **Bot Fight Mode** (free) blocks the rest at network level. The 1M-request Vercel pause (Dec 2026) was caused by crawlers hitting every `/disco/:id`.
- URL params drive state: `q`, `filtro`, `orden` (see `js/app.js:34`).
- **YouTube `playlist=` quirk** (`_disco.html`): with `embed/VIDEO?playlist=A,B`, the player starts at `A` (first ID in the param), ignoring the URL-path video — despite Google's docs saying otherwise. Click-to-play queues must include the clicked video as the first element (`trackIds.slice(index)`, not `index + 1`).
- **Dead files, don't touch:** root `app.js` (stale duplicate with an old sheet URL) and `old_version.js`. The live catalog code is `js/app.js`.
- Manual covers referencing `/tapas/...` fall back to local `tapas/` dir; some covers are GitHub raw URLs to this repo.
- `"ARA Archivo rap argentino"` folder = design assets (logos/fonts), not runtime code.
- UI copy is Spanish; commits use `design: `-style prefixes.
