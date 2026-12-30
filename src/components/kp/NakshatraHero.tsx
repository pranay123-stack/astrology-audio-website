import { Activity, BadgeCheck, Sparkles } from "lucide-react";
import { Starfield } from "@/components/layout/Starfield";

/**
 * The Nakshatra Dasha page header: the 27 nakshatras circling a cricket ball, with the page's
 * promise in three chips. Static (server component); the wheel turns slowly unless the visitor
 * asks for reduced motion.
 */
export function NakshatraHero({
  eyebrow,
  title,
  tagline,
  intro,
  stats,
}: {
  eyebrow: string;
  title: string;
  tagline: string;
  intro: string;
  stats: [string, string, string];
}) {
  const icons = [Sparkles, Activity, BadgeCheck];
  return (
    <section className="relative isolate overflow-hidden border-b border-line" data-testid="nak-hero">
      <Starfield />
      {/* A pitch strip of light behind the wheel. */}
      <div aria-hidden className="pointer-events-none absolute inset-y-0 right-[8%] -z-10 hidden w-40 -skew-x-12 bg-gradient-to-b from-gold/0 via-gold/10 to-gold/0 lg:block" />
      <div className="container-page relative grid items-center gap-10 py-12 sm:py-16 lg:grid-cols-[1.25fr_1fr]">
        <div className="animate-rise">
          <p className="inline-flex items-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-xs font-semibold tracking-[0.18em] text-gold-soft uppercase">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75 motion-reduce:hidden" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
            </span>
            {eyebrow}
          </p>
          <h1 className="mt-4 text-5xl font-semibold sm:text-6xl">
            <span className="bg-gradient-to-r from-gold-soft via-gold to-gold-deep bg-clip-text text-transparent">{title}</span>
          </h1>
          <p className="mt-3 text-xl font-medium text-ink sm:text-2xl" data-testid="nak-tagline">{tagline}</p>
          <p className="mt-4 max-w-2xl text-lg text-ink/80">{intro}</p>
          <ul className="mt-6 flex flex-wrap gap-3">
            {stats.map((s, i) => {
              const Icon = icons[i];
              return (
                <li key={s} className="inline-flex items-center gap-2 rounded-xl border border-line bg-white/5 px-3 py-2 text-sm font-medium">
                  <Icon className="h-4 w-4 text-gold-soft" aria-hidden /> {s}
                </li>
              );
            })}
          </ul>
        </div>
        <NakshatraWheel />
      </div>
    </section>
  );
}

/** 27 nakshatra segments and 9 planet points around a cricket ball. Decorative. */
function NakshatraWheel() {
  const seg = (i: number, r1: number, r2: number) => {
    const a = (i / 27) * 2 * Math.PI - Math.PI / 2;
    const b = ((i + 1) / 27) * 2 * Math.PI - Math.PI / 2 - 0.02;
    const p = (r: number, t: number) => `${(200 + r * Math.cos(t)).toFixed(2)} ${(200 + r * Math.sin(t)).toFixed(2)}`;
    return `M ${p(r1, a)} A ${r1} ${r1} 0 0 1 ${p(r1, b)} L ${p(r2, b)} A ${r2} ${r2} 0 0 0 ${p(r2, a)} Z`;
  };
  return (
    <div aria-hidden className="relative mx-auto aspect-square w-full max-w-[13rem] sm:max-w-[18rem] lg:max-w-[22rem]">
      <div className="absolute inset-6 rounded-full bg-gold/10 blur-3xl" />
      <svg viewBox="0 0 400 400" className="relative h-full w-full">
        <g className="origin-center animate-slow-spin" style={{ transformBox: "view-box" }}>
          {Array.from({ length: 27 }, (_, i) => (
            <path key={i} d={seg(i, 188, 160)} fill={i % 3 === 0 ? "rgb(252 196 25 / 0.55)" : i % 3 === 1 ? "rgb(252 196 25 / 0.28)" : "rgb(255 248 231 / 0.12)"} />
          ))}
          {Array.from({ length: 9 }, (_, i) => {
            const t = (i / 9) * 2 * Math.PI;
            return <circle key={i} cx={200 + 140 * Math.cos(t)} cy={200 + 140 * Math.sin(t)} r={i === 0 ? 7 : 4.5} fill={i === 0 ? "#ffe066" : "rgb(255 224 102 / 0.7)"} />;
          })}
        </g>
        <circle cx="200" cy="200" r="122" fill="none" stroke="rgb(252 196 25 / 0.35)" strokeDasharray="2 7" />
        {/* The ball: red leather, a double seam and its stitches. */}
        <defs>
          <radialGradient id="nak-ball" cx="38%" cy="34%" r="70%">
            <stop offset="0%" stopColor="#ff6b57" />
            <stop offset="55%" stopColor="#c0221a" />
            <stop offset="100%" stopColor="#5e0b08" />
          </radialGradient>
        </defs>
        <circle cx="200" cy="200" r="86" fill="url(#nak-ball)" />
        <g fill="none" stroke="#fff3d6" strokeOpacity="0.85" strokeWidth="2">
          <path d="M 152 130 Q 200 200 152 270" />
          <path d="M 162 126 Q 212 200 162 274" />
        </g>
        <g stroke="#fff3d6" strokeOpacity="0.7" strokeWidth="1.6">
          {Array.from({ length: 11 }, (_, i) => {
            const y = 140 + i * 12;
            const x = 157 + 0.9 * (40 - Math.abs(200 - y) * 0.55);
            return <line key={i} x1={x - 7} y1={y - 3} x2={x + 7} y2={y + 3} />;
          })}
        </g>
        <circle cx="176" cy="172" r="22" fill="#fff" opacity="0.08" />
      </svg>
    </div>
  );
}
