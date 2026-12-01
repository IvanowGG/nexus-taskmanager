// Decorative app backgrounds: gradient, animated aurora / mesh, particles
// or a user image with blur and dim.

import { useEffect, useRef } from 'react';
import type { AnimationLevel, BackgroundSettings } from '../lib/settings';

function Particles({ intensity, animate }: { intensity: number; animate: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    let raf = 0;
    let last = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const count = Math.round(30 + 70 * intensity);
    const css = getComputedStyle(document.documentElement);
    const accent = css.getPropertyValue('--accent-rgb').trim() || '124 140 255';
    const accent2 = css.getPropertyValue('--accent2-rgb').trim() || '34 211 238';
    const parts = Array.from({ length: count }, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * 0.00012,
      vy: (Math.random() - 0.5) * 0.00012,
      r: 0.6 + Math.random() * 1.8,
      c: i % 3 === 0 ? accent2 : accent,
    }));
    const resize = () => {
      canvas.width = canvas.clientWidth * dpr;
      canvas.height = canvas.clientHeight * dpr;
    };
    resize();
    window.addEventListener('resize', resize);
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      if (t - last < 33 || document.hidden) return; // ~30 fps is plenty
      const dt = Math.min(100, t - last);
      last = t;
      const { width: w, height: h } = canvas;
      ctx.clearRect(0, 0, w, h);
      const link = 120 * dpr;
      for (const p of parts) {
        if (animate) {
          p.x = (p.x + p.vx * dt + 1) % 1;
          p.y = (p.y + p.vy * dt + 1) % 1;
        }
      }
      ctx.lineWidth = 0.6 * dpr;
      for (let i = 0; i < parts.length; i++) {
        const a = parts[i];
        for (let j = i + 1; j < parts.length; j++) {
          const b = parts[j];
          const dx = (a.x - b.x) * w;
          const dy = (a.y - b.y) * h;
          const d = Math.hypot(dx, dy);
          if (d < link) {
            ctx.strokeStyle = `rgb(${a.c} / ${(1 - d / link) * 0.22 * intensity})`;
            ctx.beginPath();
            ctx.moveTo(a.x * w, a.y * h);
            ctx.lineTo(b.x * w, b.y * h);
            ctx.stroke();
          }
        }
      }
      for (const p of parts) {
        ctx.fillStyle = `rgb(${p.c} / ${0.35 + 0.5 * intensity})`;
        ctx.beginPath();
        ctx.arc(p.x * w, p.y * h, p.r * dpr, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!animate) cancelAnimationFrame(raf);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [intensity, animate]);
  return <canvas ref={ref} className="bg-particles" />;
}

export function Background({ bg, animation, themeKey }: { bg: BackgroundSettings; animation: AnimationLevel; themeKey: string }) {
  const animate = animation === 'full';
  const style = { '--fx': bg.intensity } as React.CSSProperties;
  return (
    <div className={`app-bg bg-${bg.kind}${animate ? ' bg-animated' : ''}`} style={style} aria-hidden="true">
      {bg.kind === 'aurora' && (
        <>
          <span className="blob b1" />
          <span className="blob b2" />
          <span className="blob b3" />
          <span className="blob b4" />
        </>
      )}
      {bg.kind === 'mesh' && <span className="mesh" />}
      {bg.kind === 'particles' && <Particles key={themeKey} intensity={bg.intensity} animate={animate} />}
      {bg.kind === 'image' && bg.image && (
        <>
          <img className="bg-image" src={bg.image} alt="" style={{ filter: `blur(${bg.blur}px)` }} />
          <span className="bg-dim" style={{ opacity: bg.dim }} />
        </>
      )}
      <span className="bg-noise" />
    </div>
  );
}
