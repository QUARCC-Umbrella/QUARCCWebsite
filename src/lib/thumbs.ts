// Research thumbnails: 10 styles x 20 colours, drawn as inline SVG at build time (no
// JavaScript, nothing to load, and the ASCII styles never become page text: their glyphs sit in
// an embedded SVG image). A post picks its look in front matter:
//   thumbnail:
//     style: line-equity   # one of THUMB_STYLES
//     color: violet        # one of THUMB_COLORS
// Either can be left out; the missing one is picked from the post's slug, so it stays stable.
// Preview every style and colour at /dev/thumbnails/ while running `npm run dev` (not built).

export const THUMB_STYLES = [
  { id: "dots-halftone", family: "Dotted", name: "Halftone cloud" },
  { id: "dots-wave", family: "Dotted", name: "Interference" },
  { id: "dots-scatter", family: "Dotted", name: "Scatter plot" },
  { id: "ascii-field", family: "Still ASCII", name: "Digit field" },
  { id: "ascii-terrain", family: "Still ASCII", name: "Ridge" },
  { id: "ascii-tape", family: "Still ASCII", name: "Ticker tape" },
  { id: "logo-mark", family: "Logo", name: "Logo crop" },
  { id: "logo-dots", family: "Logo", name: "Dotted logo" },
  { id: "line-equity", family: "Line chart", name: "Equity curve" },
  { id: "line-multi", family: "Line chart", name: "Multi-line" },
] as const;

// Accents tuned to read on the site's near-black; "violet" and "orchid" are QUARCC's purples.
export const THUMB_COLORS = [
  { id: "violet", name: "QUARCC violet", hex: "#b244d0" },
  { id: "orchid", name: "Orchid", hex: "#c86ae4" },
  { id: "lilac", name: "Lilac", hex: "#c7add0" },
  { id: "magenta", name: "Magenta", hex: "#e0479e" },
  { id: "rose", name: "Rose", hex: "#f0718f" },
  { id: "crimson", name: "Crimson", hex: "#e5484d" },
  { id: "coral", name: "Coral", hex: "#ff7a59" },
  { id: "tangerine", name: "Tangerine", hex: "#f59e3b" },
  { id: "amber", name: "Amber", hex: "#f2c14e" },
  { id: "lime", name: "Lime", hex: "#b5d86a" },
  { id: "mint", name: "Mint", hex: "#5fd3a5" },
  { id: "emerald", name: "Emerald", hex: "#2fb67c" },
  { id: "teal", name: "Teal", hex: "#2bb3b1" },
  { id: "cyan", name: "Cyan", hex: "#4cc9f0" },
  { id: "sky", name: "Sky", hex: "#6aa8ff" },
  { id: "cobalt", name: "Cobalt", hex: "#4361ee" },
  { id: "indigo", name: "Indigo", hex: "#6c63ff" },
  { id: "periwinkle", name: "Periwinkle", hex: "#9b9cf7" },
  { id: "cream", name: "Cream", hex: "#efe6d6" },
  { id: "silver", name: "Silver", hex: "#b9bcc4" },
] as const;

export type ThumbStyle = (typeof THUMB_STYLES)[number]["id"];
export type ThumbColor = (typeof THUMB_COLORS)[number]["id"];
export const THUMB_STYLE_IDS = THUMB_STYLES.map((s) => s.id) as [ThumbStyle, ...ThumbStyle[]];
export const THUMB_COLOR_IDS = THUMB_COLORS.map((c) => c.id) as [ThumbColor, ...ThumbColor[]];

const W = 400;
const H = 256;
const CREAM = "#efe6d6";
const LOGO = { src: "/quarcc-logo.png", w: 252, h: 168, box: { x: 42, y: 15, w: 182, h: 111 } }; // box = opaque area of the PNG

// ---------- helpers ----------

function hashString(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function noise1(seed: number) {
  const r = rng(seed);
  const knots = Array.from({ length: 64 }, r);
  return (x: number) => {
    const i = Math.floor(x);
    const f = x - i;
    const s = f * f * (3 - 2 * f);
    const a = knots[((i % 64) + 64) % 64];
    const b = knots[(((i + 1) % 64) + 64) % 64];
    return a + (b - a) * s;
  };
}

const f1 = (n: number) => (Math.round(n * 10) / 10).toString();
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Many round dots in one element: zero-length segments with round caps.
function dots(points: [number, number][], radius: number, color: string, opacity = 1) {
  if (!points.length) return "";
  const d = points.map(([x, y]) => `M${f1(x)} ${f1(y)}h0`).join("");
  return `<path d="${d}" stroke="${color}" stroke-opacity="${opacity}" stroke-width="${f1(radius * 2)}" stroke-linecap="round" fill="none"/>`;
}

function walk(r: () => number, n: number, drift: number, vol: number) {
  const out = [0];
  for (let i = 1; i < n; i++) out.push(out[i - 1] + drift + (r() + r() + r() - 1.5) * vol);
  return out;
}

function toPath(values: number[], top: number, bottom: number, min = Math.min(...values), max = Math.max(...values)) {
  const span = max - min || 1;
  return values.map((v, i) => [(i / (values.length - 1)) * W, bottom - ((v - min) / span) * (bottom - top)] as [number, number]);
}

const line = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? "L" : "M"}${f1(x)} ${f1(y)}`).join("");

// Glyph rows as an embedded SVG image, so the characters are never page text.
function glyphImage(rows: string[], color: string, opacity: number, size = 11, lineHeight = 11.6, attrs = "") {
  const text = rows
    .map((row, i) => `<text x="0" y="${f1((i + 0.85) * lineHeight)}" xml:space="preserve">${esc(row)}</text>`)
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><g font-family="ui-monospace,Menlo,Consolas,monospace" font-size="${size}" fill="${color}" fill-opacity="${opacity}">${text}</g></svg>`;
  return `<image href="data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}" x="0" y="0" width="${W}" height="${H}" ${attrs}/>`;
}

// ---------- styles ----------

type Ctx = { id: (name: string) => string; a: string; r: () => number; seed: number };

const STYLES: Record<ThumbStyle, (c: Ctx) => string> = {
  "dots-halftone": ({ a, r }) => {
    const blobs = Array.from({ length: 3 }, () => ({ x: W * (0.12 + r() * 0.76), y: H * (0.2 + r() * 0.7), s: 45 + r() * 70, w: 0.55 + r() * 0.45 }));
    const levels: [number, number][][] = [[], [], [], []];
    const pitch = 9;
    for (let y = pitch / 2; y < H; y += pitch) {
      for (let x = pitch / 2; x < W; x += pitch) {
        let d = 0;
        for (const b of blobs) d += b.w * Math.exp(-((x - b.x) ** 2 + (y - b.y) ** 2) / (2 * b.s * b.s));
        const k = d > 0.85 ? 3 : d > 0.58 ? 2 : d > 0.34 ? 1 : d > 0.14 ? 0 : -1;
        if (k >= 0) levels[k].push([x, y]);
      }
    }
    return dots(levels[0], 0.9, CREAM, 0.28) + dots(levels[1], 1.5, a, 0.55) + dots(levels[2], 2.2, a, 0.8) + dots(levels[3], 3, a, 1);
  },

  "dots-wave": ({ a, r }) => {
    const t1 = r() * Math.PI;
    const t2 = t1 + 0.6 + r() * 1.2;
    const k1 = 0.03 + r() * 0.03;
    const k2 = 0.025 + r() * 0.03;
    const p1 = r() * 6.28;
    const p2 = r() * 6.28;
    const levels: [number, number][][] = [[], [], [], []];
    const pitch = 10;
    for (let y = pitch / 2; y < H; y += pitch) {
      for (let x = pitch / 2; x < W; x += pitch) {
        const v =
          0.5 +
          0.25 * Math.sin(k1 * (x * Math.cos(t1) + y * Math.sin(t1)) + p1) +
          0.25 * Math.sin(k2 * (x * Math.cos(t2) + y * Math.sin(t2)) + p2);
        const fade = 0.55 + 0.45 * (y / H);
        const d = v * fade;
        const k = d > 0.78 ? 3 : d > 0.62 ? 2 : d > 0.47 ? 1 : d > 0.32 ? 0 : -1;
        if (k >= 0) levels[k].push([x, y]);
      }
    }
    return dots(levels[0], 0.8, CREAM, 0.22) + dots(levels[1], 1.4, a, 0.5) + dots(levels[2], 2, a, 0.78) + dots(levels[3], 2.7, a, 1);
  },

  "dots-scatter": ({ a, r }) => {
    const x0 = 36;
    const y0 = H - 30;
    const slope = 0.35 + r() * 0.35;
    const pts: [number, number][] = [];
    const faint: [number, number][] = [];
    for (let i = 0; i < 150; i++) {
      const x = x0 + 8 + r() * (W - x0 - 24);
      const g = (r() + r() + r() + r() - 2) * 34;
      const y = y0 - 18 - (x - x0) * slope * 0.62 + g;
      if (y < 14 || y > y0 - 4) continue;
      (r() < 0.22 ? faint : pts).push([x, y]);
    }
    const ly = (x: number) => y0 - 18 - (x - x0) * slope * 0.62;
    const ticks = Array.from({ length: 9 }, (_, i) => `M${x0 + 20 + i * 40} ${y0}v4`).join("");
    return (
      `<path d="M${x0} 12V${y0}H${W - 10}${ticks}" stroke="${CREAM}" stroke-opacity="0.18" fill="none"/>` +
      dots(faint, 1.5, CREAM, 0.4) +
      dots(pts, 2.3, a, 0.9) +
      `<path d="M${x0} ${f1(ly(x0))}L${W - 10} ${f1(ly(W - 10))}" stroke="${CREAM}" stroke-opacity="0.7" stroke-width="1.2" stroke-dasharray="5 4"/>`
    );
  },

  "ascii-field": ({ a, r, id }) => {
    const rows: string[] = [];
    for (let y = 0; y < 22; y++) {
      let row = "";
      for (let x = 0; x < 61; x++) row += r() < 0.2 ? " " : r() < 0.86 ? String(Math.floor(r() * 10)) : " .+-x="[Math.floor(r() * 6)];
      rows.push(row);
    }
    const gx = 25 + r() * 50;
    const gy = 25 + r() * 50;
    return (
      `<radialGradient id="${id("f")}" cx="${gx}%" cy="${gy}%" r="70%"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0.18"/></radialGradient>` +
      `<mask id="${id("m")}"><rect width="${W}" height="${H}" fill="url(#${id("f")})"/></mask>` +
      glyphImage(rows, a, 0.55, 11, 11.6, `mask="url(#${id("m")})"`)
    );
  },

  "ascii-terrain": ({ a, seed, id }) => {
    const RAMP = "@%#*+=-:. ";
    const cols = 61;
    const rowsN = 22;
    const ridge = (n: (x: number) => number, base: number, amp: number) => (c: number) =>
      rowsN * (base + amp * (n(c * 0.07) - 0.5) + amp * 0.45 * (n(c * 0.23 + 9) - 0.5));
    const make = (top: (c: number) => number, depth: number, s: number) => {
      const r = rng(s);
      const rows: string[] = [];
      for (let y = 0; y < rowsN; y++) {
        let row = "";
        for (let c = 0; c < cols; c++) {
          const t = top(c);
          if (y < t) {
            row += " ";
            continue;
          }
          const level = Math.max(0, 1 - (y - t) / (rowsN * depth));
          const v = level + (r() - 0.5) * 0.35;
          row += RAMP[Math.min(RAMP.length - 1, Math.max(0, Math.floor((1 - v) * RAMP.length)))];
        }
        rows.push(row);
      }
      return rows;
    };
    const back = make(ridge(noise1(seed + 1), 0.28, 0.5), 0.55, seed + 2);
    const front = make(ridge(noise1(seed + 3), 0.5, 0.55), 0.6, seed + 4);
    return (
      `<linearGradient id="${id("f")}" x1="0" y1="0" x2="0" y2="1"><stop offset="0.3" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0.15"/></linearGradient>` +
      `<mask id="${id("m")}"><rect width="${W}" height="${H}" fill="url(#${id("f")})"/></mask>` +
      `<g mask="url(#${id("m")})">${glyphImage(back, CREAM, 0.22)}${glyphImage(front, a, 0.75)}</g>`
    );
  },

  "ascii-tape": ({ a, r, id }) => {
    const lh = 17.5;
    const n = Math.ceil(H / lh);
    const hot = 3 + Math.floor(r() * (n - 6));
    const rowsUp: string[] = [];
    const rowsDown: string[] = [];
    for (let y = 0; y < n; y++) {
      let up = " ".repeat(Math.floor(r() * 6));
      let down = up;
      while (up.length < 66) {
        const v = (r() * 2 - 0.9) * (r() < 0.15 ? 9 : 3);
        const tok = (v >= 0 ? "+" : "-") + Math.abs(v).toFixed(2);
        const pad = " ".repeat(3);
        up += (v >= 0 ? tok : " ".repeat(tok.length)) + pad;
        down += (v < 0 ? tok : " ".repeat(tok.length)) + pad;
      }
      rowsUp.push(up);
      rowsDown.push(down);
    }
    const band = `<rect x="0" y="${f1(hot * lh + 3)}" width="${W}" height="${f1(lh)}" fill="${a}" fill-opacity="0.13"/>`;
    const hotRow = Array.from({ length: n }, (_, i) => (i === hot ? rowsUp[i] : ""));
    return (
      `<linearGradient id="${id("f")}"><stop offset="0" stop-color="#fff" stop-opacity="0.1"/><stop offset="0.25" stop-color="#fff"/><stop offset="0.75" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0.1"/></linearGradient>` +
      `<mask id="${id("m")}"><rect width="${W}" height="${H}" fill="url(#${id("f")})"/></mask>` +
      band +
      `<g mask="url(#${id("m")})">${glyphImage(rowsUp, a, 0.6, 11, lh)}${glyphImage(rowsDown, CREAM, 0.3, 11, lh)}${glyphImage(hotRow, a, 1, 11, lh)}</g>`
    );
  },

  "logo-mark": ({ a, r, id }) => {
    const h = 225 + r() * 25;
    const s = h / LOGO.box.h;
    const left = W * (0.34 + r() * 0.12);
    const top = 22 + r() * 20;
    const img = `<image href="${LOGO.src}" x="${f1(left - LOGO.box.x * s)}" y="${f1(top - LOGO.box.y * s)}" width="${f1(LOGO.w * s)}" height="${f1(LOGO.h * s)}"/>`;
    return (
      `<linearGradient id="${id("g")}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${CREAM}"/><stop offset="0.55" stop-color="${a}"/><stop offset="1" stop-color="${a}" stop-opacity="0.4"/></linearGradient>` +
      `<mask id="${id("m")}" style="mask-type:alpha" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}">${img}</mask>` +
      `<filter id="${id("b")}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="14"/></filter>` +
      `<g filter="url(#${id("b")})" opacity="0.55"><rect width="${W}" height="${H}" fill="${a}" mask="url(#${id("m")})"/></g>` +
      `<rect width="${W}" height="${H}" fill="url(#${id("g")})" mask="url(#${id("m")})" opacity="0.92"/>`
    );
  },

  "logo-dots": ({ a, id }) => {
    const h = 150;
    const s = h / LOGO.box.h;
    const left = W / 2 - (LOGO.box.w * s) / 2;
    const top = H / 2 - h / 2;
    const img = `<image href="${LOGO.src}" x="${f1(left - LOGO.box.x * s)}" y="${f1(top - LOGO.box.y * s)}" width="${f1(LOGO.w * s)}" height="${f1(LOGO.h * s)}"/>`;
    return (
      `<pattern id="${id("p")}" width="4.6" height="4.6" patternUnits="userSpaceOnUse"><circle cx="2.3" cy="2.3" r="1.35" fill="${a}"/></pattern>` +
      `<pattern id="${id("q")}" width="9.2" height="9.2" patternUnits="userSpaceOnUse"><circle cx="4.6" cy="4.6" r="0.9" fill="${CREAM}" fill-opacity="0.12"/></pattern>` +
      `<mask id="${id("m")}" style="mask-type:alpha" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}">${img}</mask>` +
      `<rect width="${W}" height="${H}" fill="url(#${id("q")})"/>` +
      `<rect width="${W}" height="${H}" fill="url(#${id("p")})" mask="url(#${id("m")})"/>`
    );
  },

  "line-equity": ({ a, r, id }) => {
    const n = 64;
    const fund = walk(r, n, 0.55, 2.4);
    const bench = walk(r, n, 0.25, 1.7);
    const min = Math.min(...fund, ...bench);
    const max = Math.max(...fund, ...bench);
    const fp = toPath(fund, 46, H - 34, min, max);
    const bp = toPath(bench, 46, H - 34, min, max);
    const area = `${line(fp)}L${W} ${H}L0 ${H}Z`;
    const [ex, ey] = fp[fp.length - 1];
    const grid = [0.25, 0.5, 0.75].map((t) => `M0 ${f1(H * t)}H${W}`).join("");
    return (
      `<pattern id="${id("p")}" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="2.5" cy="2.5" r="1.1" fill="${a}"/></pattern>` +
      `<linearGradient id="${id("f")}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>` +
      `<mask id="${id("m")}"><rect width="${W}" height="${H}" fill="url(#${id("f")})"/></mask>` +
      `<path d="${grid}" stroke="${CREAM}" stroke-opacity="0.07"/>` +
      `<path d="${area}" fill="url(#${id("p")})" mask="url(#${id("m")})" opacity="0.55"/>` +
      `<path d="${line(bp)}" fill="none" stroke="${CREAM}" stroke-opacity="0.35" stroke-width="1.2" stroke-dasharray="4 4"/>` +
      `<path d="${line(fp)}" fill="none" stroke="${a}" stroke-width="2" stroke-linejoin="round"/>` +
      `<circle cx="${f1(ex - 3)}" cy="${f1(ey)}" r="8" fill="${a}" fill-opacity="0.25"/><circle cx="${f1(ex - 3)}" cy="${f1(ey)}" r="3.2" fill="${a}"/>`
    );
  },

  "line-multi": ({ a, r }) => {
    const n = 48;
    const series = [walk(r, n, 0.5, 2.2), walk(r, n, 0.3, 2.6), walk(r, n, 0.1, 1.8)];
    const all = series.flat();
    const min = Math.min(...all);
    const max = Math.max(...all);
    const paths = series.map((s) => toPath(s, 40, H - 40, min, max));
    const ci = Math.floor(n * (0.58 + r() * 0.22));
    const cx = (ci / (n - 1)) * W;
    const ticks = Array.from({ length: 11 }, (_, i) => `M${i * 40} ${H - 18}v6`).join("");
    const styles = [
      { c: a, o: 1, w: 2 },
      { c: CREAM, o: 0.7, w: 1.4 },
      { c: "#8c8696", o: 0.55, w: 1.2 },
    ];
    return (
      `<path d="M0 ${H - 18}H${W}${ticks}" stroke="${CREAM}" stroke-opacity="0.15"/>` +
      `<path d="M${f1(cx)} 14V${H - 18}" stroke="${CREAM}" stroke-opacity="0.28" stroke-dasharray="3 4"/>` +
      paths
        .map((p, i) => `<path d="${line(p)}" fill="none" stroke="${styles[i].c}" stroke-opacity="${styles[i].o}" stroke-width="${styles[i].w}" stroke-linejoin="round"/>`)
        .reverse()
        .join("") +
      paths.map((p, i) => `<circle cx="${f1(p[ci][0])}" cy="${f1(p[ci][1])}" r="3" fill="#0b090d" stroke="${styles[i].c}" stroke-width="1.5"/>`).join("")
    );
  },
};

// ---------- public API ----------

let counter = 0;

export function colorHex(color: ThumbColor) {
  return THUMB_COLORS.find((c) => c.id === color)!.hex;
}

/** The style and colour for a post: front matter wins, the slug fills in the rest. */
export function thumbFor(slug: string, chosen?: { style?: ThumbStyle; color?: ThumbColor }) {
  const h = hashString(slug);
  return {
    style: chosen?.style ?? THUMB_STYLES[h % THUMB_STYLES.length].id,
    color: chosen?.color ?? THUMB_COLORS[(h >>> 8) % THUMB_COLORS.length].id,
    seed: h,
  };
}

/** SVG markup for one thumbnail. It fills its box (400x256 art, cropped to fit). */
export function renderThumb(style: ThumbStyle, color: ThumbColor, seed = 1) {
  const uid = `t${(counter++).toString(36)}`;
  const a = colorHex(color);
  const r = rng(seed);
  const gx = W * (0.2 + r() * 0.6);
  const gy = H * (0.2 + r() * 0.7);
  const body = STYLES[style]({ id: (name) => `${uid}${name}`, a, r, seed });
  return (
    `<svg class="thumb-art" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">` +
    `<defs><radialGradient id="${uid}glow" cx="${f1(gx)}" cy="${f1(gy)}" r="${W * 0.6}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${a}" stop-opacity="0.2"/><stop offset="1" stop-color="${a}" stop-opacity="0"/></radialGradient></defs>` +
    `<rect width="${W}" height="${H}" fill="#0b090d"/><rect width="${W}" height="${H}" fill="url(#${uid}glow)"/>` +
    body +
    `</svg>`
  );
}
