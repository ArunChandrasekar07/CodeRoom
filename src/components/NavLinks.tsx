"use client";

import { useEffect, useState } from "react";

const links = [
  { id: "features", label: "Features" },
  { id: "how", label: "How it works" },
  { id: "architecture", label: "Architecture" },
  { id: "roadmap", label: "Roadmap" },
];

/** Primary nav that highlights the section currently in view. */
export function NavLinks() {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      // The active section is the last one whose top has passed 40% of the viewport.
      const line = window.innerHeight * 0.4;
      let current: string | null = null;
      for (const l of links) {
        const el = document.getElementById(l.id);
        if (el && el.getBoundingClientRect().top <= line) current = l.id;
      }
      setActive(current);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <nav className="hidden items-center gap-8 md:flex" aria-label="Primary">
      {links.map((l) => (
        <a
          key={l.id}
          href={`#${l.id}`}
          aria-current={active === l.id ? "true" : undefined}
          className={`relative text-sm transition hover:text-white ${active === l.id ? "text-white" : "text-muted"}`}
        >
          {l.label}
          <span className={`absolute -bottom-1.5 left-0 h-px bg-brand transition-all duration-300 ${active === l.id ? "w-full" : "w-0"}`} />
        </a>
      ))}
    </nav>
  );
}
