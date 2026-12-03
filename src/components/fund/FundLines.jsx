import { useEffect, useMemo, useRef, useState } from "react";
import AsciiFill from "./AsciiFill.jsx";
import useLivePortfolios from "./useLivePortfolios.js";
import { NA, displayName, longDate, pct, signed } from "./format.js";

// Every live fund on one chart: cumulative return over the last WINDOW_MONTHS months, each line
// rebased to 0% at the start of the window so they share an axis. Hovering the chart snaps to the
// nearest line's closest mark and shows, from the start of the window to that mark, the return
// and the annualised volatility. Clicking opens that fund's page (on touch, the
// first tap shows the tooltip and a second tap on the same line opens it).
// Each line has a dimmed dot fill beneath it (the fund cards' ASCII fill, drawn as dots), over a
// solid background-coloured area that hides the hero's dot cloud below the lines.
// So people notice the hover, the first time the chart is in view (once per visit) the top fund's
// tooltip shows by itself for 2 seconds and follows the mouse's x anywhere on the page, so the
// link between moving and the readout is obvious; then it fades (or becomes the normal hover).

// The first two match the original fund cards (purple, lilac).
const COLORS = ["#c45be0", "#d9c4e2", "#d07ab0", "#9b86f0", "#e8b27a"];
// How far back the chart reaches, in calendar months from the latest mark.
const WINDOW_MONTHS = 3;
// Marks are daily (trading days).
const PERIODS_PER_YEAR = 252;
// Fewer daily returns than this and vol is too noisy to show.
const MIN_RETURNS = 5;
// SVG user units; the chart stretches to its box (strokes don't scale).
const W = 1000;
const H = 300;
const PAD_T = 18;
const PAD_B = 18;
// How far the solid area under the lines reaches below the chart, in chart heights (the hero
// clips it at its bottom edge, where the next section's matching background takes over).
const UNDER_DEPTH = 4;

const iso = (t) => new Date(t).toISOString().slice(0, 10);
const fundUrl = (slug) => `/paper-fund/${slug}/`;
const shortDay = (t) => longDate(iso(t)).replace(/ \d{4}$/, "");

function rawSeries(portfolio) {
  return (portfolio.factsheet?.series?.daily ?? [])
    .filter((d) => Number.isFinite(d.fund) && d.fund > 0)
    .map((d) => ({ t: Date.parse(d.date), v: d.fund }))
    .filter((d) => Number.isFinite(d.t))
    .sort((a, b) => a.t - b.t);
}

// Index of the mark nearest time t; null outside the series' range.
function nearestMark(points, t) {
  if (!points.length || t < points[0].t || t > points[points.length - 1].t) return null;
  let lo = 0;
  let hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid].t <= t) lo = mid;
    else hi = mid;
  }
  return t - points[lo].t <= points[hi].t - t ? lo : hi;
}

// The line's value at time t, interpolated between the marks either side (so a moving dot rides
// the line smoothly), plus the nearest real mark for the tooltip's stats.
function pointAt(s, t, x, y) {
  const pts = s.points;
  const tt = Math.min(pts[pts.length - 1].t, Math.max(pts[0].t, t));
  let k = 1;
  while (k < pts.length - 1 && pts[k].t < tt) k += 1;
  const a = pts[k - 1];
  const b = pts[k];
  const f = b.t === a.t ? 0 : (tt - a.t) / (b.t - a.t);
  const r = a.r + (b.r - a.r) * f;
  return { i: nearestMark(pts, tt), t: tt, fx: x(tt) / W, fy: y(r) / H };
}

// Demo timings (ms).
const DEMO = { delay: 700, follow: 2000, fade: 400, key: "fl-demo-seen" };

// Return and annualised volatility from the first mark to mark i, using running sums of the
// daily returns.
function statsTo(s, i) {
  const n = i;
  const ret = s.points[i].r;
  if (n < MIN_RETURNS) return { ret, vol: null };
  const mean = s.sum[i] / n;
  const variance = (s.sumSq[i] - n * mean * mean) / (n - 1);
  const vol = Math.sqrt(Math.max(variance, 0)) * Math.sqrt(PERIODS_PER_YEAR);
  return { ret, vol };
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
      // sum[i] / sumSq[i]: running totals of the daily returns up to mark i.
      const sum = [0];
      const sumSq = [0];
      for (let i = 1; i < inWindow.length; i += 1) {
        const daily = inWindow[i].v / inWindow[i - 1].v - 1;
        sum.push(sum[i - 1] + daily);
        sumSq.push(sumSq[i - 1] + daily * daily);
      }
      return {
        slug: portfolio.slug,
        name: displayName(portfolio.name),
        color: COLORS[index % COLORS.length],
        points: base ? inWindow.map((d) => ({ t: d.t, r: d.v / base - 1 })) : [],
        sum,
        sumSq,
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
      if (s.points.length >= 2) {
        const bottom = H * UNDER_DEPTH;
        const first = x(s.points[0].t).toFixed(1);
        const last = x(s.points[s.points.length - 1].t).toFixed(1);
        s.under = `${s.line}L${last},${bottom}L${first},${bottom}Z`;
      }
      // Fractions of the chart box, for the ASCII fill canvas.
      // Rounded: it is also written into the page for the pre-React paint (AsciiFill prepaint).
      s.fill = s.points.map((p) => [+(x(p.t) / W).toFixed(4), +(y(p.r) / H).toFixed(4)]);
      s.last = s.points[s.points.length - 1]?.r;
    }

    return { series, t0, t1, x, y };
  }, [portfolios]);
}

export default function FundLines({ portfolios: initial }) {
  const portfolios = useLivePortfolios(initial);
  const chart = useChart(portfolios);
  const box = useRef(null);
  const [hover, setHover] = useState(null);
  // Touch only: the line whose tooltip a first tap opened; tapping it again opens the fund.
  const [armed, setArmed] = useState(null);
  const pointerType = useRef("mouse");
  // Demo: "idle" | "run" | "out" | "done". A ref too, so handlers can cancel it.
  const [demo, setDemo] = useState("idle");
  const demoRef = useRef("idle");
  const overChart = useRef(false);
  const setDemoState = (state) => {
    demoRef.current = state;
    setDemo(state);
  };

  useEffect(() => {
    const el = box.current;
    const live = chart?.series.filter((s) => s.points.length >= 2) ?? [];
    if (!el || !live.length || demoRef.current !== "idle") return undefined;
    let seen = false;
    try {
      seen = sessionStorage.getItem(DEMO.key) === "1";
    } catch {
      // Storage blocked: show it anyway.
    }
    if (seen || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      demoRef.current = "done";
      return undefined;
    }

    // The top fund: the line that ends highest.
    const lead = live.reduce((a, b) => (b.points[b.points.length - 1].r > a.points[a.points.length - 1].r ? b : a));
    const index = chart.series.indexOf(lead);
    const last = lead.points[lead.points.length - 1].t;
    // Where the mouse is across the chart (0-1), tracked from page load; null until it moves.
    let mouseFx = null;
    const timers = [];
    const show = () => {
      const t = mouseFx === null ? last : chart.t0 + mouseFx * (chart.t1 - chart.t0);
      setHover({ index, ...pointAt(lead, t, chart.x, chart.y) });
    };
    const onPointer = (event) => {
      if (event.pointerType === "touch") return;
      const rect = el.getBoundingClientRect();
      if (!rect.width) return;
      mouseFx = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
      if (demoRef.current === "run") show();
    };
    window.addEventListener("pointermove", onPointer, { passive: true });
    const cleanup = () => {
      timers.forEach(clearTimeout);
      window.removeEventListener("pointermove", onPointer);
    };
    const finish = () => {
      cleanup();
      if (demoRef.current === "run" || demoRef.current === "out") setHover(null);
      setDemoState("done");
    };
    const start = () => {
      if (demoRef.current !== "idle" || document.hidden) return;
      try {
        sessionStorage.setItem(DEMO.key, "1");
      } catch {
        // ignore
      }
      setDemoState("run");
      show();
      timers.push(
        setTimeout(() => {
          if (demoRef.current !== "run") return;
          window.removeEventListener("pointermove", onPointer);
          // Mouse already on the chart: hand straight over to the normal hover.
          if (overChart.current) {
            setDemoState("done");
            return;
          }
          setDemoState("out");
          timers.push(setTimeout(finish, DEMO.fade));
        }, DEMO.follow),
      );
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.intersectionRatio >= 0.6 && demoRef.current === "idle") {
          observer.disconnect();
          timers.push(setTimeout(start, DEMO.delay));
        }
      },
      { threshold: [0, 0.6, 1] },
    );
    observer.observe(el);
    const onHidden = () => document.hidden && demoRef.current === "run" && finish();
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      observer.disconnect();
      cleanup();
      document.removeEventListener("visibilitychange", onHidden);
    };
  }, [chart]);

  // A tap or click ends the demo at once; the real hover takes over.
  const endDemo = () => {
    if (demoRef.current === "idle" || demoRef.current === "run" || demoRef.current === "out") setDemoState("done");
  };

  if (!chart) return null;
  const { series, t0, t1, x, y } = chart;
  const active = hover?.index ?? null;

  // The line nearest the pointer, snapped to its closest mark, or null.
  function nearest(event) {
    const rect = box.current?.getBoundingClientRect();
    if (!rect?.width) return null;
    const fx = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const py = ((event.clientY - rect.top) / rect.height) * H;
    const t = t0 + fx * (t1 - t0);
    let best = null;
    series.forEach((s, index) => {
      const i = nearestMark(s.points, t);
      if (i === null) return;
      const distance = Math.abs(y(s.points[i].r) - py);
      if (!best || distance < best.distance) best = { index, i, distance };
    });
    if (!best) return null;
    const p = series[best.index].points[best.i];
    return { index: best.index, i: best.i, t: p.t, fx: x(p.t) / W, fy: y(p.r) / H };
  }

  function onMove(event) {
    overChart.current = true;
    // While the demo runs, the top fund stays hovered (its window listener follows the mouse).
    if (demoRef.current === "run" && event.pointerType !== "touch") return;
    endDemo();
    setHover(nearest(event));
  }

  function onClick(event) {
    endDemo();
    const hit = nearest(event);
    if (!hit) return;
    if (pointerType.current === "touch" && armed !== hit.index) {
      setArmed(hit.index);
      setHover(hit);
      return;
    }
    window.location.href = fundUrl(series[hit.index].slug);
  }

  function onLeave() {
    overChart.current = false;
    if (demoRef.current === "run" || demoRef.current === "out") return;
    setHover(null);
    setArmed(null);
  }

  const summary = series
    .filter((s) => s.last !== undefined)
    .map((s) => `${s.name} ${signed(s.last, 1)}`)
    .join(", ");

  const tip = hover && series[hover.index];
  const stats = tip && statsTo(tip, hover.i);

  return (
    <div className="fl">
      <div
        className={`fl__chart${demo === "run" ? " is-demo" : demo === "out" ? " is-demo is-demo-out" : ""}`}
        ref={box}
        onPointerDown={(event) => {
          pointerType.current = event.pointerType;
          endDemo();
        }}
        onPointerMove={onMove}
        onPointerLeave={onLeave}
        onClick={onClick}
        role="img"
        aria-label={`Live funds, cumulative return over the last ${WINDOW_MONTHS} months: ${summary}.`}
      >
        <svg className="fl__under" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          {series.map((s) => (s.under ? <path key={`u-${s.slug}`} d={s.under} /> : null))}
        </svg>
        {series.map((s, index) =>
          s.fill.length >= 2 ? (
            <AsciiFill
              key={`f-${s.slug}`}
              points={s.fill}
              color={s.color}
              size={7}
              dots
              prepaint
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
              style={{ left: `${hover.fx * 100}%`, top: `${hover.fy * 100}%`, background: tip.color }}
            />
            <div
              className={`fl__tip ${hover.fx > 0.6 ? "is-left" : ""}`}
              style={{ left: `${hover.fx * 100}%`, top: `${hover.fy * 100}%` }}
            >
              <strong>
                <i style={{ background: tip.color }} />
                {tip.name}
              </strong>
              <span>
                {shortDay(tip.points[0].t)} – {longDate(iso(hover.t))}
              </span>
              <dl className="fl__stats">
                <div>
                  <dt>Return</dt>
                  <dd>{signed(stats.ret, 1)}</dd>
                </div>
                <div>
                  <dt>Vol</dt>
                  <dd>{stats.vol === null ? NA : pct(stats.vol, 1)}</dd>
                </div>
              </dl>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
