import { useMemo, useRef, useState } from "react";
import useLivePortfolios from "./useLivePortfolios.js";
import { displayName, longDate, signed } from "./format.js";

// Every live fund on one chart: cumulative return over the last 12 months, each line
// rebased to 0% at the start of the window so they share an axis. Hovering the chart
// highlights the line nearest the pointer and names it; the pills below do the same.

const COLORS = ["#c86ae4", "#e6d6ee", "#d07ab0", "#9b86f0", "#e8b27a"];
const YEAR_MS = 365.25 * 864e5;
// SVG user units; the chart stretches to its box (strokes don't scale).
const W = 1000;
const H = 300;
const PAD_T = 18;
const PAD_B = 18;

const iso = (t) => new Date(t).toISOString().slice(0, 10);

function rawSeries(portfolio) {
  return (portfolio.factsheet?.series?.daily ?? [])
    .filter((d) => Number.isFinite(d.fund) && d.fund > 0)
    .map((d) => ({ t: Date.parse(d.date), v: d.fund }))
    .filter((d) => Number.isFinite(d.t))
    .sort((a, b) => a.t - b.t);
}

// Value of a series at time t (linear between marks); null outside its range.
function valueAt(points, t) {
  if (!points.length || t < points[0].t || t > points[points.length - 1].t) return null;
  let lo = 0;
  let hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid].t <= t) lo = mid;
    else hi = mid;
  }
  const a = points[lo];
  const b = points[hi];
  if (b.t === a.t) return a.r;
  return a.r + ((b.r - a.r) * (t - a.t)) / (b.t - a.t);
}

function useChart(portfolios) {
  return useMemo(() => {
    const all = portfolios.map(rawSeries);
    const end = Math.max(...all.map((s) => (s.length ? s[s.length - 1].t : -Infinity)));
    if (!Number.isFinite(end)) return null;
    const start = end - YEAR_MS;

    const series = portfolios.map((portfolio, index) => {
      const rows = all[index];
      let inWindow = rows.filter((d) => d.t >= start);
      if (inWindow.length < 2) inWindow = rows;
      const base = inWindow[0]?.v;
      return {
        slug: portfolio.slug,
        name: displayName(portfolio.name),
        color: COLORS[index % COLORS.length],
        points: base ? inWindow.map((d) => ({ t: d.t, r: d.v / base - 1 })) : [],
      };
    });

    const live = series.filter((s) => s.points.length >= 2);
    if (!live.length) return null;
    const t0 = Math.min(...live.map((s) => s.points[0].t));
    const t1 = end;
    const values = live.flatMap((s) => s.points.map((p) => p.r));
    const span = Math.max(...values) - Math.min(...values) || 0.01;
    const lo = Math.min(...values) - span * 0.08;
    const hi = Math.max(...values) + span * 0.08;

    const x = (t) => ((t - t0) / (t1 - t0 || 1)) * W;
    const y = (r) => PAD_T + (1 - (r - lo) / (hi - lo)) * (H - PAD_T - PAD_B);

    for (const s of series) {
      s.line = s.points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.r).toFixed(1)}`).join("");
      s.area = s.points.length
        ? `${s.line}L${x(s.points[s.points.length - 1].t).toFixed(1)},${H}L${x(s.points[0].t).toFixed(1)},${H}Z`
        : "";
      s.last = s.points[s.points.length - 1]?.r;
    }

    return { series, t0, t1, y };
  }, [portfolios]);
}

export default function FundLines({ portfolios: initial }) {
  const portfolios = useLivePortfolios(initial);
  const chart = useChart(portfolios);
  const box = useRef(null);
  // hover: pointer over the chart; focus: a pill is hovered or focused.
  const [hover, setHover] = useState(null);
  const [focus, setFocus] = useState(null);

  if (!chart) return null;
  const { series, t0, t1, y } = chart;
  const active = hover?.index ?? focus;

  function onMove(event) {
    const rect = box.current?.getBoundingClientRect();
    if (!rect?.width) return;
    const fx = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const t = t0 + fx * (t1 - t0);
    const py = ((event.clientY - rect.top) / rect.height) * H;
    let best = null;
    series.forEach((s, index) => {
      const r = valueAt(s.points, t);
      if (r === null) return;
      const distance = Math.abs(y(r) - py);
      if (!best || distance < best.distance) best = { index, r, distance };
    });
    if (!best) {
      setHover(null);
      return;
    }
    setHover({ index: best.index, t, r: best.r, fx, fy: y(best.r) / H });
  }

  const summary = series
    .filter((s) => s.last !== undefined)
    .map((s) => `${s.name} ${signed(s.last, 1)}`)
    .join(", ");

  return (
    <div className="fl">
      <div className="fl__top">
        <a className="btn btn--navy btn--sm" href="/paper-fund/">
          All live strategies <span className="arrow">↗</span>
        </a>
        <span className="fl__caption">Cumulative return · last 12 months</span>
      </div>

      <div
        className="fl__chart"
        ref={box}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
        role="img"
        aria-label={`Live funds, cumulative return over the last 12 months: ${summary}.`}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <defs>
            {series.map((s, index) => (
              <linearGradient key={s.slug} id={`fl-fill-${index}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor={s.color} stopOpacity="0.16" />
                <stop offset="1" stopColor={s.color} stopOpacity="0" />
              </linearGradient>
            ))}
          </defs>
          {series.map((s, index) => (
            <path
              key={`a-${s.slug}`}
              d={s.area}
              fill={`url(#fl-fill-${index})`}
              opacity={active === null || active === index ? 1 : 0.15}
            />
          ))}
          {series.map((s, index) => (
            <path
              key={`l-${s.slug}`}
              d={s.line}
              fill="none"
              stroke={s.color}
              strokeWidth={active === index ? 2.2 : 1.5}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              opacity={active === null || active === index ? 1 : 0.22}
              className="fl__line"
            />
          ))}
        </svg>

        {hover ? (
          <>
            <span className="fl__guide" style={{ left: `${hover.fx * 100}%` }} />
            <span
              className="fl__dot"
              style={{ left: `${hover.fx * 100}%`, top: `${hover.fy * 100}%`, background: series[hover.index].color }}
            />
            <div
              className={`fl__tip ${hover.fx > 0.68 ? "is-left" : ""}`}
              style={{ left: `${hover.fx * 100}%`, top: `${hover.fy * 100}%` }}
            >
              <strong>
                <i style={{ background: series[hover.index].color }} />
                {series[hover.index].name}
              </strong>
              <span>
                {longDate(iso(hover.t))} · {signed(hover.r, 1)}
              </span>
            </div>
          </>
        ) : null}
      </div>

      <div className="fl__axis" aria-hidden="true">
        <span>{longDate(iso(t0))}</span>
        <span>{longDate(iso(t0 + (t1 - t0) / 2))}</span>
        <span>{longDate(iso(t1))}</span>
      </div>

      <ul className="fl__pills" role="list">
        {series.map((s, index) => (
          <li key={s.slug}>
            <a
              className={`fl__pill ${active === index ? "is-active" : ""}`}
              href={`/paper-fund/${s.slug}/`}
              onMouseEnter={() => setFocus(index)}
              onMouseLeave={() => setFocus(null)}
              onFocus={() => setFocus(index)}
              onBlur={() => setFocus(null)}
            >
              <i style={{ background: s.color }} />
              {s.name}
              <span className="arrow" aria-hidden="true">↗</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
