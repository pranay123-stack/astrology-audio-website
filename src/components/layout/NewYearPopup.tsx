"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Sparkles, X } from "lucide-react";
import { markNewYearClosed, newYearDue } from "@/content/new-year";
import { siteConfig } from "@/lib/config";
import { localePath } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";

/** Fireworks: where each burst sits in the top band, its colour and when it goes off. */
const BURSTS = [
  { x: 14, y: 30, color: "#ffe066", delay: 0, size: 1 },
  { x: 82, y: 22, color: "#ff8a65", delay: 0.6, size: 0.85 },
  { x: 50, y: 12, color: "#fcc419", delay: 1.2, size: 1.15 },
  { x: 30, y: 60, color: "#ffd6a5", delay: 1.9, size: 0.7 },
  { x: 70, y: 58, color: "#ffe066", delay: 2.5, size: 0.8 },
];
const RAYS = Array.from({ length: 12 }, (_, i) => i * 30);
/** Gold flakes drifting down (fixed, so server and browser draw the same). */
const FLAKES = [6, 17, 28, 39, 47, 58, 66, 77, 88, 95].map((x, i) => ({ x, delay: (i * 0.73) % 4, dur: 4 + (i % 3) }));

const TEXT = {
  en: {
    eyebrow: "Happy New Year",
    title: "Welcome 2027",
    message: (name: string) =>
      `May the new year bring you good health, happiness and success. Thank you for being part of ${name} — wishing you a year full of right predictions!`,
    button: "Begin 2027: join the course",
    close: "Thank you",
    closeLabel: "Close",
  },
  hi: {
    eyebrow: "नववर्ष की हार्दिक शुभकामनाएँ",
    title: "स्वागत 2027",
    message: (name: string) =>
      `नया साल आपके जीवन में अच्छा स्वास्थ्य, खुशियाँ और सफलता लाए। ${name} परिवार का हिस्सा बनने के लिए धन्यवाद — आपका पूरा साल सही भविष्यवाणियों से भरा रहे!`,
    button: "2027 की शुरुआत: कोर्स से जुड़ें",
    close: "धन्यवाद",
    closeLabel: "बंद करें",
  },
};

/** The New Year greeting, shown once to each visitor in early January (see content/new-year.ts). */
export function NewYearPopup() {
  const { lang } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!newYearDue(Date.now())) return;
    const t = window.setTimeout(() => setOpen(true), 1200);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    const d = dialog.current;
    if (open && d && !d.open) d.showModal();
  }, [open]);

  const close = () => {
    markNewYearClosed(Date.now());
    dialog.current?.close();
    setOpen(false);
  };

  if (!open) return null;
  const t = lang === "hi" ? TEXT.hi : TEXT.en;
  return (
    <dialog
      ref={dialog}
      onClose={close}
      onClick={(e) => e.target === e.currentTarget && close()}
      aria-labelledby="new-year-title"
      className="ny-pop m-auto w-[calc(100vw-2rem)] max-w-md overflow-hidden rounded-3xl border border-gold/50 bg-night p-0 text-ink shadow-[0_0_0_1px_rgb(252_196_25/0.25),0_30px_80px_-20px_rgb(220_38_38/0.7)] backdrop:bg-black/75"
      data-testid="new-year-popup"
    >
      <div className="relative overflow-hidden bg-[radial-gradient(ellipse_90%_70%_at_50%_0%,rgb(179_38_26/0.85),transparent_70%),radial-gradient(ellipse_60%_40%_at_50%_100%,rgb(252_196_25/0.18),transparent_70%)]">
        {/* Fireworks and falling gold, drawn behind the text. */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-56" aria-hidden>
          {BURSTS.map((b, i) => (
            <span key={i} className="absolute" style={{ left: `${b.x}%`, top: `${b.y}%`, transform: `scale(${b.size})` }}>
              {RAYS.map((a) => (
                <span
                  key={a}
                  className="ny-ray absolute left-0 top-0 block h-3 w-[3px] rounded-full"
                  style={{ "--a": `${a}deg`, background: b.color, boxShadow: `0 0 6px ${b.color}`, animationDelay: `${b.delay}s` } as React.CSSProperties}
                />
              ))}
            </span>
          ))}
        </div>
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          {FLAKES.map((f, i) => (
            <span
              key={i}
              className="ny-flake absolute top-0 block h-1.5 w-1.5 rotate-45 bg-gold-soft/80"
              style={{ left: `${f.x}%`, animationDelay: `${f.delay}s`, animationDuration: `${f.dur}s` }}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={close}
          className="absolute top-3 right-3 z-10 rounded-full bg-night/70 p-2 text-ink hover:bg-night"
          aria-label={t.closeLabel}
          data-testid="new-year-close"
        >
          <X className="h-5 w-5" aria-hidden />
        </button>

        <div className="relative space-y-4 px-6 pt-12 pb-7 text-center">
          <p className={`inline-flex items-center gap-2 font-semibold text-gold-soft ${lang === "hi" ? "text-base" : "text-sm tracking-[0.2em] uppercase"}`} lang={lang}>
            <Sparkles className="h-4 w-4" aria-hidden />
            {t.eyebrow}
            <Sparkles className="h-4 w-4" aria-hidden />
          </p>
          <h2 id="new-year-title" className="font-display leading-none" lang={lang}>
            <span className="sr-only">{t.title}</span>
            <span aria-hidden className="ny-year block bg-gradient-to-b from-[#fff3bf] via-gold to-gold-deep bg-clip-text text-[5.5rem] font-bold text-transparent drop-shadow-[0_4px_24px_rgb(252_196_25/0.45)] sm:text-8xl">
              2027
            </span>
          </h2>
          <div className="mx-auto flex max-w-[14rem] items-center gap-3 text-gold/70" aria-hidden>
            <span className="h-px flex-1 bg-gradient-to-r from-transparent to-gold/70" />
            <span className="text-lg">✦</span>
            <span className="h-px flex-1 bg-gradient-to-l from-transparent to-gold/70" />
          </div>
          <p className="text-[0.95rem] leading-relaxed text-ink/90" lang={lang}>
            {t.message(siteConfig.name)}
          </p>
          <div className="flex flex-col gap-2 pt-2">
            <Link href={localePath(lang, "/contact#questionnaire")} onClick={close} className="btn-gold w-full justify-center" data-testid="new-year-button">
              {t.button}
            </Link>
            <button type="button" onClick={close} className="btn-ghost w-full justify-center" data-testid="new-year-thanks">
              {t.close}
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
