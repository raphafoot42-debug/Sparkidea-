"use client";

import { useEffect, useState } from "react";

// Écran large (26/12, décidé avec Raphaël) : sur un grand PC, le contenu
// restait tassé au milieu avec du vide sur les côtés, et le texte restait
// aussi petit que sur un écran normal. Ce hook dit si on est sur un écran
// large (par défaut 1400px) pour que les pages concernées élargissent leur
// mise en page et agrandissent un peu leur texte à ce moment-là seulement.
export function useIsWide(breakpoint = 1400): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(`(min-width: ${breakpoint}px)`);
    setWide(mq.matches);
    const onChange = () => setWide(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [breakpoint]);
  return wide;
}
