"use client";

import { useEffect, useState } from "react";
import { useSiteLang } from "./LangProvider";

// Petit bouton flottant ↑ / ↓ (en bas à droite) pour monter ou descendre
// d'un écran sans molette. Il n'apparaît que si la page défile, quand on
// fait défiler ou qu'on approche la souris du bord droit, puis s'efface.
export function ScrollFab() {
  const en = useSiteLang() === "en";
  const [visible, setVisible] = useState(false);
  const [scrollable, setScrollable] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const show = () => {
      setVisible(true);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setVisible(false), 2500);
    };
    const check = () => setScrollable(document.documentElement.scrollHeight > window.innerHeight + 200);
    const onMove = (e: MouseEvent) => {
      if (e.clientX > window.innerWidth - 90) show();
    };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(document.body);
    window.addEventListener("scroll", show, { passive: true });
    window.addEventListener("mousemove", onMove, { passive: true });
    window.addEventListener("resize", check);
    return () => {
      if (timer) clearTimeout(timer);
      ro.disconnect();
      window.removeEventListener("scroll", show);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("resize", check);
    };
  }, []);

  if (!scrollable) return null;
  const step = (dir: 1 | -1) => window.scrollBy({ top: dir * window.innerHeight * 0.8, behavior: "smooth" });

  return (
    <div className={`sfab${visible ? " on" : ""}`} onMouseEnter={() => setVisible(true)}>
      <button type="button" aria-label={en ? "Scroll up" : "Remonter"} onClick={() => step(-1)}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 15l6-6 6 6" />
        </svg>
      </button>
      <span />
      <button type="button" aria-label={en ? "Scroll down" : "Descendre"} onClick={() => step(1)}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      <style>{`
.sfab{position:fixed;right:18px;bottom:22px;z-index:60;display:flex;flex-direction:column;align-items:center;border-radius:14px;background:rgba(var(--panel-rgb),.92);border:1px solid var(--border);box-shadow:0 8px 24px rgba(0,0,0,.25);backdrop-filter:blur(8px);opacity:0;transform:translateY(6px);pointer-events:none;transition:opacity .2s,transform .2s}
.sfab.on{opacity:1;transform:none;pointer-events:auto}
.sfab button{width:38px;height:34px;display:flex;align-items:center;justify-content:center;background:none;border:none;color:var(--text);cursor:pointer}
.sfab button:hover{color:var(--line)}
.sfab span{width:18px;height:1px;background:var(--border)}
@media (hover:none){.sfab{display:none}}
`}</style>
    </div>
  );
}
