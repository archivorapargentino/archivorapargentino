const SHEET_CSV_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vQM10NnmHnP1UPPF7EU1EOBF5vI9pTXPyj1MbcIoKUZyt9k8ovtbuURMMekuAuYFMYaHGw9UNdss8em/pub?output=csv';

const PROVINCE_ALIASES = {
  'buenos aires': 'Buenos Aires',
  'buenoz aires': 'Buenos Aires',
  'caba': 'Ciudad de Buenos Aires',
  'ciudad autonoma de buenos aires': 'Ciudad de Buenos Aires',
  'cordoba': 'Córdoba',
  'rio negro': 'Río Negro',
  'neuquen': 'Neuquén',
  'tucuman': 'Tucumán',
  'entre rios': 'Entre Ríos',
  'santa fe': 'Santa Fe',
  'chubut': 'Chubut',
  'mendoza': 'Mendoza',
  'tierra del fuego': 'Tierra del Fuego',
  'tierra de fuego': 'Tierra del Fuego',
  'santa cruz': 'Santa Cruz',
  'misiones': 'Misiones',
  'salta': 'Salta',
  'jujuy': 'Jujuy',
  'chaco': 'Chaco',
  'corrientes': 'Corrientes',
  'la rioja': 'La Rioja',
  'san juan': 'San Juan',
  'santiago del estero': 'Santiago del Estero',
  'la pampa': 'La Pampa',
  'san luis': 'San Luis',
  'catamarca': 'Catamarca',
  'formosa': 'Formosa'
};

const SPECIAL_BUCKETS = ['Interprovincial', 'Internacional', 'Sin dato'];

// Query que manda al catálogo; el resto usa el nombre de la provincia tal cual
const CATALOG_QUERY = { 'Ciudad de Buenos Aires': 'CABA' };

const BUCKET_COLORS = ['var(--bucket-0)', 'var(--bucket-1)', 'var(--bucket-2)', 'var(--bucket-3)', 'var(--bucket-4)'];
const BUCKET_THRESHOLDS = [1, 5, 20, 60];
const SVG_NS = 'http://www.w3.org/2000/svg';

const yearSlider = document.getElementById('yearSlider');
const yearValue = document.getElementById('yearValue');
const sliderMin = document.getElementById('sliderMin');
const sliderMax = document.getElementById('sliderMax');
const totalNumber = document.getElementById('totalNumber');
const totalLabel = document.getElementById('totalLabel');
const provRanking = document.getElementById('provRanking');
const otherBuckets = document.getElementById('otherBuckets');
const yearChart = document.getElementById('yearChart');
const mapTip = document.getElementById('mapTip');
const mapPanel = document.querySelector('.map-panel');
const mapSvg = document.querySelector('.map-svg');
const zoomSlider = document.getElementById('zoomSlider');
const zoomValue = document.getElementById('zoomValue');
const zoomReset = document.getElementById('zoomReset');

const MAP_W = 1000;
const MAP_H = 1000;
const MAX_ZOOM = 6;

let data = [];
let paths = [];
let zoom = 1;
let pan = { x: 0, y: 0 };
let dragState = null;
let suppressClick = false;

function normalize(s) {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function parseCSV(text) {
  const rows = [];
  let currentRow = [];
  let currentVal = '';
  let insideQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (char === '"' && insideQuotes && nextChar === '"') {
      currentVal += '"';
      i++;
    } else if (char === '"') {
      insideQuotes = !insideQuotes;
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

function provinceOf(location) {
  if (!location) return 'Sin dato';
  const tokens = location.split(/[,/]/).map(normalize).filter(Boolean);
  for (const t of tokens) {
    if (PROVINCE_ALIASES[t]) return PROVINCE_ALIASES[t];
    if (t.startsWith('interprovincial')) return 'Interprovincial';
    if (t.split(' ').includes('gba')) return 'Buenos Aires';
  }
  if (tokens.some(t => t.includes('uruguay') || t.includes('chile'))) return 'Internacional';
  return 'Sin dato';
}

function bucketOf(count) {
  if (count <= 0) return 0;
  let bucket = 1;
  BUCKET_THRESHOLDS.forEach(t => { if (count >= t) bucket++; });
  return Math.min(bucket, BUCKET_COLORS.length - 1);
}

function decadeClass(year) {
  if (year < 2000) return 'd-90s';
  if (year < 2010) return 'd-00s';
  if (year < 2020) return 'd-10s';
  return 'd-20s';
}

function catalogLink(province) {
  const q = CATALOG_QUERY[province] || province;
  return `index.html?q=${encodeURIComponent(q)}`;
}

function setupMap() {
  paths = Array.from(document.querySelectorAll('#features path'));

  // Etiquetas de provincia a partir de los círculos de posición
  const labelGroup = document.getElementById('label_points');
  labelGroup.querySelectorAll('circle').forEach(circle => {
    circle.style.fill = 'none';
    const name = circle.getAttribute('class');
    const text = document.createElementNS(SVG_NS, 'text');
    text.setAttribute('x', circle.getAttribute('cx'));
    text.setAttribute('y', circle.getAttribute('cy'));
    text.setAttribute('text-anchor', 'middle');
    text.setAttribute('class', 'map-label');
    text.textContent = name === 'Ciudad de Buenos Aires' ? 'CABA' : name;
    labelGroup.appendChild(text);
  });

  paths.forEach(path => {
    const name = path.getAttribute('name');
    const title = document.createElementNS(SVG_NS, 'title');
    path.appendChild(title);

    path.addEventListener('mouseenter', () => {
      // Pintar encima de sus vecinas para que el lift del hover se vea limpio.
      // Guard: re-insertar un nodo bajo el cursor re-dispara mouseenter y
      // reinicia la transición CSS en loop; mover solo si no es ya el último.
      if (path.nextElementSibling) path.parentNode.appendChild(path);
    });
    path.addEventListener('mousemove', e => {
      const rect = mapPanel.getBoundingClientRect();
      mapTip.textContent = `${name}: ${path.dataset.count || 0} discos`;
      mapTip.hidden = false;
      mapTip.style.left = `${e.clientX - rect.left}px`;
      mapTip.style.top = `${e.clientY - rect.top}px`;
    });
    path.addEventListener('mouseleave', () => { mapTip.hidden = true; });
    path.addEventListener('click', () => {
      if (suppressClick) return;
      window.location.href = catalogLink(name);
    });
  });
}

function applyViewBox() {
  const w = MAP_W / zoom;
  const h = MAP_H / zoom;
  pan.x = Math.max(0, Math.min(pan.x, MAP_W - w));
  pan.y = Math.max(0, Math.min(pan.y, MAP_H - h));
  mapSvg.setAttribute('viewBox', `${pan.x} ${pan.y} ${w} ${h}`);
}

function zoomTo(z) {
  z = Math.min(MAX_ZOOM, Math.max(1, z));
  // Mantener el centro del mapa fijo al cambiar el zoom
  const cx = pan.x + (MAP_W / zoom) / 2;
  const cy = pan.y + (MAP_H / zoom) / 2;
  zoom = z;
  pan.x = cx - (MAP_W / zoom) / 2;
  pan.y = cy - (MAP_H / zoom) / 2;
  applyViewBox();
  zoomSlider.value = zoom.toFixed(1);
  zoomValue.textContent = `${zoom.toFixed(1).replace(/\.0$/, '')}×`;
  mapSvg.classList.toggle('zoomed', zoom > 1.001);
}

mapSvg.addEventListener('pointerdown', e => {
  dragState = { x: e.clientX, y: e.clientY, moved: false };
});

mapSvg.addEventListener('pointermove', e => {
  if (!dragState || e.buttons !== 1) return;
  const dx = e.clientX - dragState.x;
  const dy = e.clientY - dragState.y;
  if (!dragState.moved && Math.hypot(dx, dy) > 5) {
    dragState.moved = true;
    // Capturar recién al confirmar arrastre: con capture desde el pointerdown,
    // el click se retargetea al SVG y nunca llega a los paths.
    try { mapSvg.setPointerCapture(e.pointerId); } catch (err) { }
  }
  if (dragState.moved) {
    suppressClick = true;
    const scale = (MAP_W / zoom) / mapSvg.getBoundingClientRect().width;
    pan.x -= dx * scale;
    pan.y -= dy * scale;
    applyViewBox();
  }
  dragState.x = e.clientX;
  dragState.y = e.clientY;
});

function endDrag(e) {
  if (dragState && dragState.moved) {
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 400);
  }
  dragState = null;
  try { mapSvg.releasePointerCapture(e.pointerId); } catch (err) { }
}

mapSvg.addEventListener('pointerup', endDrag);
mapSvg.addEventListener('pointercancel', endDrag);

zoomSlider.addEventListener('input', () => zoomTo(parseFloat(zoomSlider.value)));
zoomReset.addEventListener('click', () => zoomTo(1));

function updateYear(selectedYear) {
  yearValue.textContent = selectedYear;

  const filtered = data.filter(d => d.year > 0 && d.year <= selectedYear);
  const counts = {};
  filtered.forEach(d => { counts[d.prov] = (counts[d.prov] || 0) + 1; });

  paths.forEach(path => {
    const name = path.getAttribute('name');
    const count = counts[name] || 0;
    path.dataset.count = count;
    path.style.fill = BUCKET_COLORS[bucketOf(count)];
    path.querySelector('title').textContent = `${name}: ${count} discos hasta ${selectedYear}`;
  });

  totalNumber.textContent = filtered.length;
  totalLabel.textContent = `discos hasta ${selectedYear}`;

  const provinces = Object.entries(counts)
    .filter(([p]) => !SPECIAL_BUCKETS.includes(p))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);

  const maxCount = provinces.length ? provinces[0][1] : 1;
  provRanking.innerHTML = provinces.map(([name, count]) => `
    <li>
      <span class="rank-name" role="link" tabindex="0" data-prov="${name}">${name}</span>
      <span class="rank-count">${count}</span>
      <div class="rank-bar"><i></i></div>
    </li>
  `).join('');

  provRanking.querySelectorAll('.rank-bar i').forEach((bar, i) => {
    bar.style.width = `${Math.round((provinces[i][1] / maxCount) * 100)}%`;
  });

  provRanking.querySelectorAll('.rank-name').forEach(el => {
    const name = el.dataset.prov;
    const go = () => { window.location.href = catalogLink(name); };
    el.addEventListener('click', go);
    el.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  });

  otherBuckets.innerHTML = SPECIAL_BUCKETS.map(p => {
    const count = counts[p] || 0;
    return `<li>${p}: <strong>${count}</strong></li>`;
  }).join('') + `<li>Sin año: <strong>${data.filter(d => d.year === 0).length}</strong></li>`;
}

function renderYearChart() {
  const byYear = {};
  data.forEach(d => { if (d.year > 0) byYear[d.year] = (byYear[d.year] || 0) + 1; });

  const years = Object.keys(byYear).map(Number).sort((a, b) => a - b);
  if (!years.length) return;
  const maxCount = Math.max(...years.map(y => byYear[y]));

  yearChart.innerHTML = years.map(y => `
      <div class="col" title="${y}: ${byYear[y]} discos">
        <div class="bar ${decadeClass(y)}"></div>
        <span class="y">${y % 5 === 0 ? y : ''}</span>
      </div>
    `).join('');

  yearChart.querySelectorAll('.bar').forEach((bar, i) => {
    bar.style.height = `${Math.max(3, Math.round((byYear[years[i]] / maxCount) * 170))}px`;
  });
}

async function init() {
  try {
    const response = await fetch(SHEET_CSV_URL + '&_cb=' + Date.now(), { cache: 'no-store' });
    if (!response.ok) throw new Error('Error al conectar con la planilla');
    const rows = parseCSV(await response.text());
    data = rows.map((cols, index) => ({
      year: parseInt(cols[1]) || 0,
      location: (cols[5] || '').trim(),
      id: index
    })).map(d => ({ ...d, prov: provinceOf(d.location) }));

    const validYears = data.filter(d => d.year > 0).map(d => d.year);
    const minYear = Math.min(...validYears);
    const maxYear = Math.max(...validYears);
    yearSlider.min = minYear;
    yearSlider.max = maxYear;
    yearSlider.value = maxYear;
    sliderMin.textContent = minYear;
    sliderMax.textContent = maxYear;
    yearValue.textContent = maxYear;

    setupMap();
    renderYearChart();
    updateYear(maxYear);
  } catch (err) {
    totalLabel.textContent = 'Error al cargar los datos desde Google Sheets.';
  }
}

yearSlider.addEventListener('input', () => updateYear(parseInt(yearSlider.value)));

init();
