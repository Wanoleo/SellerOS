import { useEffect, useRef } from "react";

/** Decorative only: no input interception, persistence, or pointer telemetry. */
export function MouseTrail() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const node = canvas.current;
    if (!node || !window.matchMedia) return;
    const pointer = matchMedia("(hover: hover) and (pointer: fine)");
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    if (!pointer.matches || reduced.matches) return;
    const ctx = node.getContext("2d");
    if (!ctx) return;
    let points: { x: number; y: number; at: number }[] = [];
    let frame = 0;
    const resize = () => {
      const scale = Math.min(devicePixelRatio || 1, 2);
      node.width = innerWidth * scale;
      node.height = innerHeight * scale;
      node.style.width = `${innerWidth}px`;
      node.style.height = `${innerHeight}px`;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
    };
    const clear = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      points = [];
      ctx.clearRect(0, 0, innerWidth, innerHeight);
    };
    const draw = (now: number) => {
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      points = points.filter((point) => now - point.at < 300);
      points.forEach((point) => {
        const life = 1 - (now - point.at) / 300;
        ctx.beginPath();
        ctx.fillStyle = `rgba(239,107,32,${life * 0.22})`;
        ctx.arc(point.x, point.y, 1 + life * 3, 0, Math.PI * 2);
        ctx.fill();
      });
      frame = points.length ? requestAnimationFrame(draw) : 0;
    };
    const move = (event: PointerEvent) => {
      if (
        !pointer.matches ||
        reduced.matches ||
        event.pointerType !== "mouse" ||
        document.hidden ||
        (event.target instanceof Element &&
          event.target.closest("input,textarea,select,[contenteditable=true]"))
      ) {
        clear();
        return;
      }
      points.push({
        x: event.clientX,
        y: event.clientY,
        at: performance.now(),
      });
      points = points.slice(-16);
      if (!frame) frame = requestAnimationFrame(draw);
    };
    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("blur", clear);
    document.addEventListener("visibilitychange", clear);
    document.documentElement.addEventListener("pointerleave", clear);
    reduced.addEventListener("change", clear);
    pointer.addEventListener("change", clear);
    return () => {
      clear();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("blur", clear);
      document.removeEventListener("visibilitychange", clear);
      document.documentElement.removeEventListener("pointerleave", clear);
      reduced.removeEventListener("change", clear);
      pointer.removeEventListener("change", clear);
    };
  }, []);
  return <canvas ref={canvas} className="mouse-trail" aria-hidden="true" />;
}
