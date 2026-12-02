import { useEffect, useRef } from "react";
import { drawAsciiFill } from "./asciiFillDraw.js";

/**
 * Decorative ASCII fill between a line and a baseline, drawn on a canvas so the
 * glyphs never become page text. Glyphs are heaviest along the line and thin out
 * with distance from it, dithered like the site's other ASCII art.
 *
 * points:   [[x, y], ...] as fractions (0..1) of the canvas box, sorted by x
 * baseline: y fraction the fill runs to (1 = bottom edge)
 * color:    hex colour of the line the fill sits under
 * size:     glyph size in CSS px
 * dots:     draw round dots instead of glyphs (home hero): same fade and dither, dots grow
 *           near the line; needs no font, so it draws once, straight away
 * prepaint: also write the settings to data-fill, so prepaintFills() can draw the fill as soon
 *           as the page loads, before React (home hero)
 */
export default function AsciiFill({ points, baseline = 1, color, size = 8, dots = false, prepaint = false, className = "", style }) {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !points || points.length < 2) return undefined;
    let cancelled = false;

    const draw = () => {
      if (!cancelled) drawAsciiFill(canvas, { points, baseline, color, size, dots });
    };

    // Draw now (with the fallback font for glyphs), then again once Geist Mono is ready.
    draw();
    if (!dots) document.fonts?.load(`${size}px "Geist Mono"`).then(draw, () => {});
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [points, baseline, color, size, dots]);

  const fill = prepaint ? JSON.stringify({ points, baseline, color, size, dots }) : undefined;
  return <canvas ref={ref} className={`ascii-fill ${className}`} style={style} data-fill={fill} aria-hidden="true" />;
}
