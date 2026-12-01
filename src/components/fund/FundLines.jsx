import { useMemo, useRef, useState } from "react";
import AsciiFill from "./AsciiFill.jsx";
import useLivePortfolios from "./useLivePortfolios.js";
import { displayName, longDate, signed } from "./format.js";

// Every live fund on one chart: cumulative return over the last WINDOW_MONTHS months, each line
// rebased to 0% at the start of the window so they share an axis. Hovering the chart
// highlights the line nearest the pointer and names it in a tooltip.
// Each line has the dimmed ASCII fill beneath it, as on the earlier fund cards.

// The first two match the original fund cards (purple, lilac).
const COLORS = ["#c45be0", "#d9c4e2", "#d07ab0", "#9b86f0", "#e8b27a"];
// How far back the chart reaches, in calendar months from the latest mark.
const WINDOW_MONTHS = 3;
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
    const from = new Date(end);
    from.setUTCMonth(from.getUTCMonth() - WINDOW_MONTHS);
    const start = from.getTime();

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
      // Fractions of the chart box, for the ASCII fill canvas.
      s.fill = s.points.map((p) => [x(p.t) / W, y(p.r) / H]);
      s.last = s.points[s.points.length - 1]?.r;
    }

    return { series, t0, t1, y };
  }, [portfolios]);
}

export default function FundLines({ portfolios: initial }) {
  const portfolios = useLivePortfolios(initial);
  const chart = useChart(portfolios);
  const box = useRef(null);
  const [hover, setHover] = useState(null);

  if (!chart) return null;
  const { series, t0, t1, y } = chart;
  const active = hover?.index ?? null;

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
      </div>

      <div
        className="fl__chart"
        ref={box}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
        role="img"
        aria-label={`Live funds, cumulative return over the last ${WINDOW_MONTHS} months: ${summary}.`}
      >
        {series.map((s, index) =>
          s.fill.length >= 2 ? (
            <AsciiFill
              key={`f-${s.slug}`}
              points={s.fill}
              color={s.color}
              size={7}
              className={`fl__fill ${active === null || active === index ? "" : "is-dim"}`}
            />
          ) : null,
        )}
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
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
    </div>
  );
}
