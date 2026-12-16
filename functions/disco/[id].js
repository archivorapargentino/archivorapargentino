const SHEET_CSV_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vQM10NnmHnP1UPPF7EU1EOBF5vI9pTXPyj1MbcIoKUZyt9k8ovtbuURMMekuAuYFMYaHGw9UNdss8em/pub?output=csv';

// Caché en memoria para no saturar la planilla de Google ni los servicios de carátulas
let sheetCache = {
  rows: null,
  timestamp: 0
};
const CACHE_TTL = 60 * 1000; // 1 minuto

const coverMemoryCache = {};
const DEFAULT_COVER = 'https://raw.githubusercontent.com/archivorapargentino/archivorapargentino/main/tapas/buenosairessubte.jpg';

async function fetchJson(url) {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(3500)
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (e) {
    return null;
  }
}

async function getCoverForAlbum(cols) {
  const manualCover = (cols[3] || '').trim();
  const link = (cols[2] || '').trim();
  const tracklist = (cols[4] || '').trim();

  // 1. Carátula manual en la planilla
  if (manualCover) {
    return { url: manualCover, width: 500, height: 500 };
  }

  // 2. Video de YouTube directo en la columna de enlace
  if (link && (link.includes('youtube.com') || link.includes('youtu.be'))) {
    const ytMatch = link.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?.*v=|embed\/|v\/|shorts\/))([\w-]{11})/);
    if (ytMatch) {
      return { url: `https://img.youtube.com/vi/${ytMatch[1]}/hqdefault.jpg`, width: 480, height: 360 };
    }
  }

  // 3. Primer tema con ID de video en la lista de temas (tracklist)
  if (tracklist && tracklist.includes('|')) {
    const lines = tracklist.split(/[\r\n]+/);
    for (const l of lines) {
      if (l.includes('|')) {
        const idPart = l.split('|')[1].trim().replace(/[^a-zA-Z0-9_-]/g, '');
        if (idPart && idPart.length === 11) {
          return { url: `https://img.youtube.com/vi/${idPart}/hqdefault.jpg`, width: 480, height: 360 };
        }
      }
    }
  }

  // 4. Spotify (obtenido vía oEmbed oficial)
  if (link && link.includes('spotify.com')) {
    const cleanUrl = link.split('?')[0];
    if (coverMemoryCache[cleanUrl]) return coverMemoryCache[cleanUrl];
    const data = await fetchJson(`https://open.spotify.com/oembed?url=${encodeURIComponent(cleanUrl)}`);
    if (data && data.thumbnail_url) {
      // Spotify devuelve URLs tipo: https://i.scdn.co/image/ab67616d0000b273...
      // Reemplazar el segmento de tamaño para obtener 640x640 en lugar de 300x300
      const bigUrl = data.thumbnail_url
        .replace('ab67616d00004851', 'ab67616d0000b273')  // small → large
        .replace('/image/ab67616d00001e02', '/image/ab67616d0000b273'); // medium → large
      const cover = { url: bigUrl, width: 640, height: 640 };
      coverMemoryCache[cleanUrl] = cover;
      return cover;
    }
  }

  // 5. SoundCloud (obtenido vía oEmbed oficial)
  if (link && link.includes('soundcloud.com')) {
    const cleanUrl = link.split('?')[0];
    if (coverMemoryCache[cleanUrl]) return coverMemoryCache[cleanUrl];
    const data = await fetchJson(`https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(cleanUrl)}`);
    if (data && data.thumbnail_url) {
      const highRes = data.thumbnail_url.replace('-large.jpg', '-t500x500.jpg');
      const cover = { url: highRes, width: 500, height: 500 };
      coverMemoryCache[cleanUrl] = cover;
      return cover;
    }
  }

  // 6. Imagen de reserva por defecto
  return { url: DEFAULT_COVER, width: 1200, height: 630 };
}

async function fetchCSV(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(3500)
  });
  if (!res.ok) {
    throw new Error(`HTTP status ${res.status}`);
  }
  return await res.text();
}

function parseCSV(text) {
  const rows = [];
  let currentRow = [];
  let currentVal = '';
  let insideQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (char === '"') {
      if (insideQuotes && nextChar === '"') {
        currentVal += '"';
        i++;
      } else {
        insideQuotes = !insideQuotes;
      }
    } else if (char === ',' && !insideQuotes) {
      currentRow.push(currentVal.trim());
      currentVal = '';
    } else if ((char === '\r' || char === '\n') && !insideQuotes) {
      if (char === '\r' && nextChar === '\n') i++;
      currentRow.push(currentVal.trim());
      if (currentRow.some(c => c.length > 0)) rows.push(currentRow);
      currentRow = [];
      currentVal = '';
    } else {
      currentVal += char;
    }
  }
  if (currentVal || currentRow.length > 0) {
    currentRow.push(currentVal.trim());
    if (currentRow.some(c => c.length > 0)) rows.push(currentRow);
  }
  return rows;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export async function onRequestGet(context) {
  const { params, request, env } = context;
  const albumIndex = parseInt(params.id, 10);

  let html = '';
  try {
    const tplRes = await env.ASSETS.fetch(new URL('/_disco.html', request.url));
    if (tplRes.ok) {
      html = await tplRes.text();
    }
  } catch (err) {
    // template no disponible, cae al error genérico de abajo
  }

  if (!html) {
    return new Response('Error loading template', { status: 500 });
  }

  // Sin ID válido, servir la plantilla original
  if (isNaN(albumIndex) || albumIndex < 0) {
    return new Response(html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=86400'
      }
    });
  }

  try {
    const now = Date.now();
    if (!sheetCache.rows || now - sheetCache.timestamp > CACHE_TTL) {
      const csvText = await fetchCSV(SHEET_CSV_URL);
      sheetCache.rows = parseCSV(csvText);
      sheetCache.timestamp = now;
    }

    const rows = sheetCache.rows;
    if (albumIndex < rows.length) {
      const cols = rows[albumIndex];
      const rawArtistAlbum = (cols[0] || '').replace(/^Hoja \d+\s*/i, '').trim();
      const year = (cols[1] || '').trim();
      const link = (cols[2] || '').trim();
      const manualCover = (cols[3] || '').trim();
      const location = (cols[5] || '').trim();
      const crew = (cols[6] || '').trim();
      const resena = (cols[7] || '').trim();

      let artist = rawArtistAlbum;
      let album = rawArtistAlbum;
      if (rawArtistAlbum.includes(' - ')) {
        const parts = rawArtistAlbum.split(' - ');
        artist = parts[0].trim();
        album = parts.slice(1).join(' - ').replace(/\(\d{4}\??\)/g, '').trim();
      }

      // Buscar imagen de portada usando todos los métodos disponibles (YouTube, Spotify, SoundCloud, manual)
      const cover = await getCoverForAlbum(cols);
      const coverUrl = cover.url;
      const coverWidth = cover.width;
      const coverHeight = cover.height;

      // Descripción para redes
      const descParts = [];
      if (year) descParts.push(`Año: ${year}`);
      if (location) descParts.push(`Ubicación: ${location}`);
      if (crew) descParts.push(`Crew/Sello: ${crew}`);
      let description = descParts.join(' · ');
      if (resena) {
        description += (description ? ' — ' : '') + resena.slice(0, 150) + (resena.length > 150 ? '...' : '');
      }
      if (!description) {
        description = 'Catálogo discográfico histórico y contemporáneo del hip hop argentino (1989-presente).';
      }

      const pageTitle = `${escapeHtml(album)} - ${escapeHtml(artist)} | Archivo del Rap Argentino`;
      const url = new URL(request.url);
      const canonicalUrl = `${url.origin}/disco/${albumIndex}`;

      const coverExt = (coverUrl.split('?')[0].match(/\.(png|webp|gif)$/i) || [])[1];
      const coverMime = coverExt ? `image/${coverExt}` : 'image/jpeg';

      const ogMetaTags = `
  <title>${pageTitle}</title>
  <meta name="description" content="${escapeHtml(description)}">
  ${canonicalUrl ? `<link rel="canonical" href="${escapeHtml(canonicalUrl)}">` : ''}
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Archivo del Rap Argentino">
  <meta property="og:locale" content="es_AR">
  <meta property="fb:app_id" content="966242223397117">
  <meta property="og:title" content="${escapeHtml(album)} - ${escapeHtml(artist)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  ${canonicalUrl ? `<meta property="og:url" content="${escapeHtml(canonicalUrl)}">` : ''}
  ${coverUrl ? `<meta property="og:image" content="${escapeHtml(coverUrl)}">` : ''}
  ${coverUrl ? `<meta property="og:image:secure_url" content="${escapeHtml(coverUrl)}">` : ''}
  ${coverUrl && coverWidth ? `<meta property="og:image:width" content="${coverWidth}">` : ''}
  ${coverUrl && coverHeight ? `<meta property="og:image:height" content="${coverHeight}">` : ''}
  <meta property="og:image:type" content="${coverMime}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeHtml(album)} - ${escapeHtml(artist)}">
  <meta name="twitter:description" content="${escapeHtml(description)}">
  ${coverUrl ? `<meta name="twitter:image" content="${escapeHtml(coverUrl)}">` : ''}
      `.trim();

      // Inyectar en el HTML reemplazando el <title> existente
      html = html.replace(/<title>.*?<\/title>/i, ogMetaTags);
    }
  } catch (err) {
    console.error('Error fetching/injecting disk metadata:', err);
    // En caso de error, sirve la plantilla por defecto sin romper la página
  }

  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=86400'
    }
  });
}
