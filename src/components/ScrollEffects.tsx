"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp } from "lucide-react";

/**
 * Landing page scroll behaviour, one passive listener and no libraries:
 * progress bar, navbar shadow, hero tilt/parallax, scroll-linked "How it works" steps,
 * reveal-on-scroll for [data-reveal] elements, and a back-to-top button.
 */
export function ScrollEffects() {
  const bar = useRef<HTMLDivElement>(null);
  const [showTop, setShowTop] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;

    const update = () => {
      raf = 0;
      const y = window.scrollY;
      const max = Math.max(1, root.scrollHeight - window.innerHeight);
      if (bar.current) bar.current.style.transform = `scaleX(${Math.min(1, y / max)})`;
      if (y > 8) root.setAttribute("data-scrolled", "");
      else root.removeAttribute("data-scrolled");
      setShowTop(y > 900);
      if (!reduce) root.style.setProperty("--hero", String(Math.min(1, y / 520)));

      const steps = document.querySelector<HTMLElement>("[data-steps]");
      if (steps) {
        const items = Array.from(steps.querySelectorAll<HTMLElement>(".step-item"));
        const r = steps.getBoundingClientRect();
        const p = Math.min(1, Math.max(0, (window.innerHeight * 0.65 - r.top) / Math.max(1, r.height)));
        items.forEach((el, i) => {
          if (p > i / items.length - 0.001 && r.top < window.innerHeight * 0.75) el.setAttribute("data-active", "");
          else el.removeAttribute("data-active");
        });
      }
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);

    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const el = e.target as HTMLElement;
          el.setAttribute("data-in", "");
          io.unobserve(el);
          // Once shown, drop the reveal styles so hover transitions behave normally.
          setTimeout(() => el.removeAttribute("data-reveal"), 1200);
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -6% 0px" },
    );
    document.querySelectorAll("[data-reveal]").forEach((el) => io.observe(el));

    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
      io.disconnect();
      root.removeAttribute("data-scrolled");
      root.style.removeProperty("--hero");
    };
  }, []);

  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5" aria-hidden>
        <div ref={bar} className="h-full origin-left scale-x-0 bg-gradient-to-r from-brand via-brand-soft to-accent" />
      </div>
      <button
        type="button"
        aria-label="Back to top"
        onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        className={`fixed bottom-6 right-6 z-40 grid h-11 w-11 place-items-center rounded-full border border-line bg-elevated/90 text-white shadow-lg backdrop-blur transition ${
          showTop ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0"
        } hover:border-brand/50`}
        tabIndex={showTop ? 0 : -1}
      >
        <ArrowUp size={18} />
      </button>
    </>
  );
}
