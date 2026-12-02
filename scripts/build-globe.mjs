// Builds the home page globe (the "Lectures, workshops..." panel), centred on the Americas:
//   Public/images/globe-americas.svg  sea, graticule, faint land, lakes, shading (black and white)
//   Public/images/globe-dots.json     which cells of a 4px grid are land, as a base64 bitset;
//                                     the page draws these dots on a canvas and twinkles them
// Source: Natural Earth 1:50m land and lakes (public domain), naturalearthdata.com
// (geojson from github.com/nvkelso/natural-earth-vector). Prints the Montreal pin position.
//   node scripts/build-globe.mjs path/to/ne_50m_land.geojson path/to/ne_50m_lakes.geojson
import { readFileSync, writeFileSync } from "node:fs";

const [landPath, lakesPath] = process.argv.slice(2);
const SIZE = 560;
const R = 262;
const C = SIZE / 2;
const LON0 = -78; // centre of view
const LAT0 = 18;
const MONTREAL = [-73.57, 45.5];
const STEP = 4; // dot grid pitch, in SVG units
const rad = Math.PI / 180;

// Orthographic projection. Points on the far side are pushed onto the rim, which traces the
// horizon closely enough once the sphere's clip path trims the rest.
function project([lon, lat]) {
  const l = (lon - LON0) * rad;
  const p = lat * rad;
  const p0 = LAT0 * rad;
  const x = R * Math.cos(p) * Math.sin(l);
  const y = R * (Math.cos(p0) * Math.sin(p) - Math.sin(p0) * Math.cos(p) * Math.cos(l));
  const front = Math.sin(p0) * Math.sin(p) + Math.cos(p0) * Math.cos(p) * Math.cos(l) >= 0;
  if (front) return { x: C + x, y: C - y, front };
  const k = R / (Math.hypot(x, y) || 1);
  return { x: C + x * k, y: C - y * k, front };
}

// Douglas-Peucker in projected pixels. A closed ring (first point = last) is split at the
// point farthest from its start, since a zero-length base segment has no distance to measure.
function simplify(pts, tol) {
  if (pts.length < 4) return pts;
  const [fx, fy] = pts[0];
  const [lx, ly] = pts[pts.length - 1];
  if (fx === lx && fy === ly) {
    let far = 1;
    for (let i = 1; i < pts.length - 1; i++) if (Math.hypot(pts[i][0] - fx, pts[i][1] - fy) > Math.hypot(pts[far][0] - fx, pts[far][1] - fy)) far = i;
    return [...simplify(pts.slice(0, far + 1), tol), ...simplify(pts.slice(far), tol).slice(1)];
  }
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let max = 0;
    let idx = -1;
    const [ax, ay] = pts[a];
    const [bx, by] = pts[b];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / len;
      if (d > max) {
        max = d;
        idx = i;
      }
    }
    if (max > tol) {
      keep[idx] = 1;
      stack.push([a, idx], [idx, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

const area = (pts) => Math.abs(pts.reduce((s, [x, y], i) => s + x * pts[(i + 1) % pts.length][1] - pts[(i + 1) % pts.length][0] * y, 0)) / 2;

function pathFor(geojson, keep = () => true) {
  const out = [];
  for (const f of JSON.parse(readFileSync(geojson, "utf8")).features.filter(keep)) {
    const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const poly of polys) {
      for (const ring of poly) {
        const projected = ring.map(project);
        if (!projected.some((p) => p.front)) continue;
        const pts = simplify(projected.map((p) => [p.x, p.y]), 1.1);
        if (pts.length < 3 || area(pts) < 10) continue;
        out.push("M" + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L") + "Z");
      }
    }
  }
  return out.join("");
}

// Graticule every 30 degrees, front side only.
function graticule() {
  const lines = [];
  const trace = (pts) => {
    let seg = [];
    for (const pt of pts) {
      const p = project(pt);
      if (p.front) seg.push(`${p.x.toFixed(1)} ${p.y.toFixed(1)}`);
      else if (seg.length) {
        if (seg.length > 1) lines.push("M" + seg.join("L"));
        seg = [];
      }
    }
    if (seg.length > 1) lines.push("M" + seg.join("L"));
  };
  for (let lon = -180; lon < 180; lon += 30) trace(Array.from({ length: 91 }, (_, i) => [lon, -90 + i * 2]));
  for (let lat = -60; lat <= 60; lat += 30) trace(Array.from({ length: 181 }, (_, i) => [-180 + i * 2, lat]));
  return lines.join("");
}

const bigLake = (f) => {
  const [x1, y1, x2, y2] = f.bbox ?? [0, 0, 0, 0];
  return x2 - x1 >= 1.5 || y2 - y1 >= 1.5;
};
const land = pathFor(landPath);
const lakes = pathFor(lakesPath, bigLake);

// Land test for a lon/lat point: even-odd over each feature's rings, with a bbox prefilter.
function polygons(geojson, keep = () => true) {
  return JSON.parse(readFileSync(geojson, "utf8"))
    .features.filter(keep)
    .map((f) => ({
      bbox: f.bbox,
      rings: (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates).flat(),
    }));
}
function inside(features, lon, lat) {
  for (const { bbox, rings } of features) {
    if (bbox && (lon < bbox[0] || lon > bbox[2] || lat < bbox[1] || lat > bbox[3])) continue;
    let hit = false;
    for (const ring of rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) hit = !hit;
      }
    }
    if (hit) return true;
  }
  return false;
}
// Inverse orthographic: SVG point to lon/lat, or null off the globe.
function unproject(px, py) {
  const x = px - C;
  const y = C - py;
  const rho = Math.hypot(x, y);
  if (rho > R - 1) return null;
  if (rho === 0) return [LON0, LAT0];
  const c = Math.asin(rho / R);
  const p0 = LAT0 * rad;
  const lat = Math.asin(Math.cos(c) * Math.sin(p0) + (y * Math.sin(c) * Math.cos(p0)) / rho) / rad;
  const lon = LON0 + Math.atan2(x * Math.sin(c), rho * Math.cos(c) * Math.cos(p0) - y * Math.sin(c) * Math.sin(p0)) / rad;
  return [((lon + 540) % 360) - 180, lat];
}
const landPolys = polygons(landPath);
const lakePolys = polygons(lakesPath, bigLake);
const cols = SIZE / STEP;
const bits = new Uint8Array(Math.ceil((cols * cols) / 8));
let dotCount = 0;
for (let r = 0; r < cols; r++) {
  for (let c = 0; c < cols; c++) {
    const ll = unproject(c * STEP + STEP / 2, r * STEP + STEP / 2);
    if (!ll || !inside(landPolys, ...ll) || inside(lakePolys, ...ll)) continue;
    const i = r * cols + c;
    bits[i >> 3] |= 1 << (i & 7);
    dotCount++;
  }
}
writeFileSync(
  new URL("../Public/images/globe-dots.json", import.meta.url),
  JSON.stringify({ size: SIZE, step: STEP, cols, r: R, bits: Buffer.from(bits).toString("base64") }),
);

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}" width="${SIZE}" height="${SIZE}">
<defs>
<radialGradient id="sea" cx="${C - 70}" cy="${C - 90}" r="${R * 1.25}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#070707"/><stop offset="1" stop-color="#000"/></radialGradient>
<radialGradient id="shade" cx="${C - 80}" cy="${C - 100}" r="${R * 1.35}" gradientUnits="userSpaceOnUse"><stop offset="0.45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.7"/></radialGradient>
<radialGradient id="rim" cx="${C}" cy="${C}" r="${R}" gradientUnits="userSpaceOnUse"><stop offset="0.86" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity="0.08"/></radialGradient>
<clipPath id="sphere"><circle cx="${C}" cy="${C}" r="${R}"/></clipPath>
</defs>
<circle cx="${C}" cy="${C}" r="${R}" fill="url(#sea)"/>
<g clip-path="url(#sphere)">
<path d="${graticule()}" fill="none" stroke="#fff" stroke-opacity="0.045" stroke-width="0.8"/>
<path d="${land}" fill="#fff" fill-opacity="0.035"/>
<path d="${lakes}" fill="url(#sea)"/>
<circle cx="${C}" cy="${C}" r="${R}" fill="url(#shade)"/>
<circle cx="${C}" cy="${C}" r="${R}" fill="url(#rim)"/>
</g>
<circle cx="${C}" cy="${C}" r="${R - 0.5}" fill="none" stroke="#fff" stroke-opacity="0.1"/>
</svg>
`;
writeFileSync(new URL("../Public/images/globe-americas.svg", import.meta.url), svg);
const pin = project(MONTREAL);
console.log(`svg ${(svg.length / 1024).toFixed(1)} KB, ${dotCount} land dots; Montreal pin at left ${((pin.x / SIZE) * 100).toFixed(2)}%, top ${((pin.y / SIZE) * 100).toFixed(2)}%`);
