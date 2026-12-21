// Baut die Kartendaten für "Europa-Krone" (v0.1).
// Quellen (gemeinfrei, Natural Earth):
//   - world-atlas countries-50m.json (TopoJSON, via CDN)
//   - Natural Earth ne_10m_populated_places_simple.geojson (via GitHub)
// Aufruf: node scripts/build-europa-map.mjs
// Ergebnis: src/europa/data/europa-map.json
import fs from 'node:fs';
import path from 'node:path';

const rootDir = path.resolve(import.meta.dirname, '..');
const outFile = path.join(rootDir, 'src/europa/data/europa-map.json');

const SOURCES = {
  countries: {
    url: 'https://cdn.jsdelivr.net/npm/world-atlas@2/countries-50m.json',
    cache: '/tmp/countries-50m.json',
  },
  places: {
    url: 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_populated_places_simple.geojson',
    cache: '/tmp/places.geojson',
  },
};

// Kartenausschnitt: Europa von Portugal bis zum Ural (60° O), Nordafrika/Nahost unten angeschnitten.
const VIEW = {lonMin: -25, lonMax: 60, latMin: 24, latMax: 72};
const K = Math.cos((52 * Math.PI) / 180); // Längengrad-Stauchung für realistische Proportionen
const SIMPLIFY_TOLERANCE = 0.035; // in Welt-Einheiten (ca. 0.05° = 4-6 km)

// Länder Europas (Natural-Earth-Name -> Kürzel, deutscher Name, Einwohner ca., Name in den Städtedaten)
const COUNTRIES = [
  ['Portugal', 'PT', 'Portugal', 10300000, 'Portugal'],
  ['Spain', 'ES', 'Spanien', 48300000, 'Spain'],
  ['Andorra', 'AD', 'Andorra', 80000, 'Andorra'],
  ['France', 'FR', 'Frankreich', 68000000, 'France'],
  ['Monaco', 'MC', 'Monaco', 39000, 'Monaco'],
  ['Belgium', 'BE', 'Belgien', 11700000, 'Belgium'],
  ['Netherlands', 'NL', 'Niederlande', 17900000, 'Netherlands'],
  ['Luxembourg', 'LU', 'Luxemburg', 660000, 'Luxembourg'],
  ['Germany', 'DE', 'Deutschland', 84500000, 'Germany'],
  ['Switzerland', 'CH', 'Schweiz', 8800000, 'Switzerland'],
  ['Liechtenstein', 'LI', 'Liechtenstein', 39000, 'Liechtenstein'],
  ['Austria', 'AT', 'Österreich', 9100000, 'Austria'],
  ['Italy', 'IT', 'Italien', 58900000, 'Italy'],
  ['San Marino', 'SM', 'San Marino', 34000, 'San Marino'],
  ['Vatican', 'VA', 'Vatikanstadt', 800, 'Vatican'],
  ['Malta', 'MT', 'Malta', 530000, 'Malta'],
  ['Slovenia', 'SI', 'Slowenien', 2100000, 'Slovenia'],
  ['Croatia', 'HR', 'Kroatien', 3800000, 'Croatia'],
  ['Bosnia and Herz.', 'BA', 'Bosnien und Herzegowina', 3200000, 'Bosnia and Herzegovina'],
  ['Serbia', 'RS', 'Serbien', 6600000, 'Serbia'],
  ['Montenegro', 'ME', 'Montenegro', 620000, 'Montenegro'],
  ['Kosovo', 'XK', 'Kosovo', 1800000, 'Kosovo'],
  ['Albania', 'AL', 'Albanien', 2800000, 'Albania'],
  ['Macedonia', 'MK', 'Nordmazedonien', 1800000, 'North Macedonia'],
  ['Greece', 'GR', 'Griechenland', 10400000, 'Greece'],
  ['Bulgaria', 'BG', 'Bulgarien', 6400000, 'Bulgaria'],
  ['Romania', 'RO', 'Rumänien', 19000000, 'Romania'],
  ['Moldova', 'MD', 'Moldau', 2500000, 'Moldova'],
  ['Hungary', 'HU', 'Ungarn', 9600000, 'Hungary'],
  ['Slovakia', 'SK', 'Slowakei', 5400000, 'Slovakia'],
  ['Czechia', 'CZ', 'Tschechien', 10900000, 'Czechia'],
  ['Poland', 'PL', 'Polen', 36700000, 'Poland'],
  ['Ukraine', 'UA', 'Ukraine', 37000000, 'Ukraine'],
  ['Belarus', 'BY', 'Weissrussland', 9200000, 'Belarus'],
  ['Lithuania', 'LT', 'Litauen', 2900000, 'Lithuania'],
  ['Latvia', 'LV', 'Lettland', 1900000, 'Latvia'],
  ['Estonia', 'EE', 'Estland', 1400000, 'Estonia'],
  ['Finland', 'FI', 'Finnland', 5600000, 'Finland'],
  ['Sweden', 'SE', 'Schweden', 10500000, 'Sweden'],
  ['Norway', 'NO', 'Norwegen', 5500000, 'Norway'],
  ['Denmark', 'DK', 'Dänemark', 5900000, 'Denmark'],
  ['Iceland', 'IS', 'Island', 390000, 'Iceland'],
  ['United Kingdom', 'GB', 'Vereinigtes Königreich', 68000000, 'United Kingdom'],
  ['Ireland', 'IE', 'Irland', 5300000, 'Ireland'],
  ['Turkey', 'TR', 'Türkei', 85000000, 'Turkey'],
  ['Cyprus', 'CY', 'Zypern', 1300000, 'Cyprus'],
  ['Russia', 'RU', 'Russland', 144000000, 'Russia'],
];

// Graue Nachbarn (nur angeschnitten, nicht antippbar)
const NEIGHBOR_NAMES_DE = {
  Morocco: 'Marokko',
  Algeria: 'Algerien',
  Tunisia: 'Tunesien',
  Libya: 'Libyen',
  Egypt: 'Ägypten',
  'W. Sahara': 'Westsahara',
  Mauritania: 'Mauretanien',
  Israel: 'Israel',
  Palestine: 'Palästina',
  Lebanon: 'Libanon',
  Syria: 'Syrien',
  Jordan: 'Jordanien',
  Iraq: 'Irak',
  Iran: 'Iran',
  'Saudi Arabia': 'Saudi-Arabien',
  Kuwait: 'Kuwait',
  Georgia: 'Georgien',
  Armenia: 'Armenien',
  Azerbaijan: 'Aserbaidschan',
  Kazakhstan: 'Kasachstan',
  'N. Cyprus': 'Nordzypern',
  'Faeroe Is.': 'Färöer',
};

async function loadSource(key) {
  const {url, cache} = SOURCES[key];
  if (fs.existsSync(cache)) {
    return JSON.parse(fs.readFileSync(cache, 'utf8'));
  }
  console.log(`Lade ${url} ...`);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Download fehlgeschlagen: ${res.status} ${url}`);
  }
  const text = await res.text();
  fs.writeFileSync(cache, text);
  return JSON.parse(text);
}

const toWorld = (lon, lat) => [(lon - VIEW.lonMin) * K, VIEW.latMax - lat];
// 3 Nachkommastellen: ca. 100 m genau, genug für Monaco/Vatikan und weiterhin klein.
const roundCoord = (v) => Math.round(v * 1000) / 1000;

// --- TopoJSON entpacken -----------------------------------------------------
function decodeTopology(topo) {
  const {scale, translate} = topo.transform;
  const arcs = topo.arcs.map((arc) => {
    let x = 0;
    let y = 0;
    return arc.map(([dx, dy]) => {
      x += dx;
      y += dy;
      return [x * scale[0] + translate[0], y * scale[1] + translate[1]];
    });
  });
  const ringOf = (indices) => {
    const pts = [];
    for (const idx of indices) {
      const arc = idx < 0 ? arcs[~idx].slice().reverse() : arcs[idx];
      for (let i = pts.length === 0 ? 0 : 1; i < arc.length; i++) {
        pts.push(arc[i]);
      }
    }
    return pts;
  };
  const out = [];
  for (const g of topo.objects.countries.geometries) {
    const polys = g.type === 'Polygon' ? [g.arcs] : g.arcs;
    // Nur Außenringe behalten (Löcher sind für die Karte nicht nötig).
    const rings = polys.map((poly) => ringOf(poly[0]));
    out.push({name: g.properties.name, rings});
  }
  return out;
}

// --- Zuschneiden auf den Kartenausschnitt (Sutherland-Hodgman) --------------
function clipRingToRect(ring, x0, y0, x1, y1) {
  const edges = [
    {inside: (p) => p[0] >= x0, cross: (a, b) => lerpX(a, b, x0)},
    {inside: (p) => p[0] <= x1, cross: (a, b) => lerpX(a, b, x1)},
    {inside: (p) => p[1] >= y0, cross: (a, b) => lerpY(a, b, y0)},
    {inside: (p) => p[1] <= y1, cross: (a, b) => lerpY(a, b, y1)},
  ];
  let pts = ring.slice();
  for (const edge of edges) {
    if (pts.length === 0) break;
    const input = pts;
    pts = [];
    for (let i = 0; i < input.length; i++) {
      const cur = input[i];
      const prev = input[(i + input.length - 1) % input.length];
      const curIn = edge.inside(cur);
      const prevIn = edge.inside(prev);
      if (curIn) {
        if (!prevIn) pts.push(edge.cross(prev, cur));
        pts.push(cur);
      } else if (prevIn) {
        pts.push(edge.cross(prev, cur));
      }
    }
  }
  return pts;
}
function lerpX(a, b, x) {
  const t = (x - a[0]) / (b[0] - a[0] || 1e-12);
  return [x, a[1] + (b[1] - a[1]) * t];
}
function lerpY(a, b, y) {
  const t = (y - a[1]) / (b[1] - a[1] || 1e-12);
  return [a[0] + (b[0] - a[0]) * t, y];
}

// --- Vereinfachen (Douglas-Peucker) -----------------------------------------
function perpDistSq(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lenSq = dx * dx + dy * dy;
  let t = lenSq === 0 ? 0 : ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const px = a[0] + t * dx - p[0];
  const py = a[1] + t * dy - p[1];
  return px * px + py * py;
}
function simplifyOpen(pts, tolSq) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length > 0) {
    const [first, last] = stack.pop();
    let maxDist = 0;
    let index = -1;
    for (let i = first + 1; i < last; i++) {
      const d = perpDistSq(pts[i], pts[first], pts[last]);
      if (d > maxDist) {
        maxDist = d;
        index = i;
      }
    }
    if (index !== -1 && maxDist > tolSq) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}
function simplifyRing(ring, tol) {
  if (ring.length < 4) return ring;
  // Sehr kleine Ringe (z. B. Monaco, Vatikan) nicht zusammenfalten.
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of ring) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (maxX - minX < tol * 6 || maxY - minY < tol * 6) return ring;
  // Ring als offene Linie mit doppeltem Startpunkt behandeln.
  const open = ring.slice();
  open.push(open[0]);
  const simple = simplifyOpen(open, tol * tol);
  simple.pop();
  return simple;
}

function ringArea(ring) {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum) / 2;
}

function buildPath(rings, {keepTiny = false} = {}) {
  const minArea = keepTiny ? 0 : 0.00004;
  let d = '';
  let kept = 0;
  for (const ring of rings) {
    if (ring.length < 3) continue;
    if (ringArea(ring) < minArea) continue;
    let s = '';
    for (let i = 0; i < ring.length; i++) {
      const [x, y] = ring[i];
      s += `${i === 0 ? 'M' : 'L'}${roundCoord(x)} ${roundCoord(y)}`;
    }
    d += `${s}Z`;
    kept++;
  }
  return kept > 0 ? d : null;
}

function toViewPolygon(ring, lonMin, lonMax, latMin, latMax) {
  const clipped = clipRingToRect(ring, lonMin, latMin, lonMax, latMax);
  if (clipped.length < 3) return null;
  const world = clipped.map(([lon, lat]) => toWorld(lon, lat));
  const simplified = simplifyRing(world, SIMPLIFY_TOLERANCE);
  if (simplified.length < 3) return null;
  return simplified;
}

function colorFor(i) {
  const hue = Math.round((i * 137.508 + 18) % 360);
  const sat = 50 + (i % 3) * 6;
  const light = 44 + (i % 4) * 4;
  // HSL -> Hex
  const s = sat / 100;
  const l = light / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = hue / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let rgb;
  if (hp < 1) rgb = [c, x, 0];
  else if (hp < 2) rgb = [x, c, 0];
  else if (hp < 3) rgb = [0, c, x];
  else if (hp < 4) rgb = [0, x, c];
  else if (hp < 5) rgb = [x, 0, c];
  else rgb = [c, 0, x];
  const m = l - c / 2;
  return (
    '#' +
    rgb
      .map((v) => Math.round((v + m) * 255).toString(16).padStart(2, '0'))
      .join('')
  );
}

async function main() {
  const topo = await loadSource('countries');
  const places = await loadSource('places');
  const feats = decodeTopology(topo);

  const byName = new Map(COUNTRIES.map(([ne, code, de, pop, placesName], i) => [ne, {code, de, pop, placesName, i}]));

  const countries = [];
  const neighbors = [];
  for (const feat of feats) {
    const meta = byName.get(feat.name);
    const rings = [];
    for (const rawRing of feat.rings) {
      // Ringe, die über die Antimeridian-Linie (±180°) laufen (z. B. Russlands äußerster Osten),
      // auf 0..360° verschieben. Sonst würden sie als breites Band über die ganze Karte gezogen.
      let lonsMin = Infinity;
      let lonsMax = -Infinity;
      for (const [lon] of rawRing) {
        if (lon < lonsMin) lonsMin = lon;
        if (lon > lonsMax) lonsMax = lon;
      }
      const ring = lonsMax - lonsMin > 180 ? rawRing.map(([lon, lat]) => [lon < 0 ? lon + 360 : lon, lat]) : rawRing;
      const viewRing = toViewPolygon(ring, VIEW.lonMin, VIEW.lonMax, VIEW.latMin, VIEW.latMax);
      if (viewRing) rings.push(viewRing);
    }
    if (rings.length === 0) continue;
    if (meta) {
      const d = buildPath(rings, {keepTiny: true});
      if (!d) continue;
      countries.push({
        id: meta.code,
        name: meta.de,
        color: colorFor(meta.i),
        pop: meta.pop,
        path: d,
      });
    } else if (NEIGHBOR_NAMES_DE[feat.name]) {
      const d = buildPath(rings);
      if (!d) continue;
      neighbors.push({name: NEIGHBOR_NAMES_DE[feat.name], path: d});
    }
  }

  // Städte: Hauptstadt + bis zu 8 größte Städte je Land, nur innerhalb des Kartenausschnitts.
  const placesByCountry = new Map();
  for (const f of places.features) {
    const p = f.properties;
    const [lon, lat] = f.geometry.coordinates;
    if (lon < VIEW.lonMin + 0.2 || lon > VIEW.lonMax - 0.2 || lat < VIEW.latMin + 0.2 || lat > VIEW.latMax - 0.2) {
      continue;
    }
    const list = placesByCountry.get(p.adm0name) ?? [];
    list.push({name: p.name, pop: p.pop_max || 0, lon, lat, capital: p.adm0cap === 1});
    placesByCountry.set(p.adm0name, list);
  }

  const cities = [];
  for (const [, code, , , placesName] of COUNTRIES) {
    const list = (placesByCountry.get(placesName) ?? []).slice().sort((a, b) => b.pop - a.pop);
    const capital = list.find((c) => c.capital) ?? list[0];
    const picked = [];
    if (capital) picked.push(capital);
    for (const c of list) {
      if (picked.length >= 9) break;
      if (picked.includes(c)) continue;
      if (picked.some((p) => p.name === c.name)) continue;
      picked.push(c);
    }
    for (const c of picked) {
      cities.push({
        id: `c${cities.length + 1}`,
        name: c.name,
        country: code,
        lon: Math.round(c.lon * 100) / 100,
        lat: Math.round(c.lat * 100) / 100,
        pop: c.pop,
        capital: Boolean(c.capital),
      });
    }
  }

  const order = new Map(COUNTRIES.map(([, code], i) => [code, i]));
  countries.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));

  const data = {
    version: 'v0.1',
    view: {...VIEW, k: Math.round(K * 10000) / 10000},
    countries,
    neighbors,
    cities,
  };

  fs.mkdirSync(path.dirname(outFile), {recursive: true});
  fs.writeFileSync(outFile, JSON.stringify(data));

  const bytes = fs.statSync(outFile).size;
  const missing = COUNTRIES.filter(([, code]) => !countries.some((c) => c.id === code));
  console.log(`Länder: ${countries.length} (fehlend: ${missing.map((m) => m[2]).join(', ') || 'keine'})`);
  console.log(`Nachbarn: ${neighbors.length}`);
  console.log(`Städte: ${cities.length}`);
  for (const c of countries) {
    const n = cities.filter((x) => x.country === c.id).length;
    if (n < 3) console.log(`  wenig Städte: ${c.name} (${n})`);
  }
  console.log(`Datei: ${path.relative(rootDir, outFile)} (${(bytes / 1024).toFixed(1)} KB)`);
  if (missing.length > 0) process.exitCode = 1;
  if (bytes > 400 * 1024) {
    console.warn('WARNUNG: Datei über 400 KB Budget');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
