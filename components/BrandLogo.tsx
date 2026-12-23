import { useId, type CSSProperties } from "react";

// ---------------------------------------------------------------------------
// Logo de Spark Idea (23/12, Raphaël).
// - BrandLogo : le vrai logo (ampoule, crayon, engrenage, avion), pour les
//   grandes tailles. Version sombre ou claire selon le thème du site.
// - BrandMark : la petite version (l'ampoule et l'avion), traits épais, pour
//   les petites tailles : onglet, menu, avatar de Spark dans la discussion.
// ---------------------------------------------------------------------------

export function BrandLogo({ size = 64, style }: { size?: number; style?: CSSProperties }) {
  const img: CSSProperties = { width: size, height: size, borderRadius: "50%", display: "block", objectFit: "cover" };
  return (
    <span style={{ display: "inline-block", width: size, height: size, flex: "none", ...style }} aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/logo-dark.jpg" alt="" width={size} height={size} className="brand-dark" style={img} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/logo-light.jpg" alt="" width={size} height={size} className="brand-light" style={img} />
    </span>
  );
}

export function BrandMark({ size = 22, style }: { size?: number; style?: CSSProperties }) {
  const id = `bm${useId().replace(/:/g, "")}`;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden style={{ flex: "none", display: "block", ...style }}>
      <defs>
        <linearGradient id={id} x1="8" y1="8" x2="56" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#22d3ee" />
          <stop offset="1" stopColor="#a855f7" />
        </linearGradient>
      </defs>
      <g fill="none" stroke={`url(#${id})`} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M23.5 43c-4.6-3.6-8-8.6-8-15.2C15.5 18.5 23 11 32.3 11c2.9 0 5.6.7 8 2" />
        <path d="M49 27c.3 1.1.4 2.2.4 3.3 0 6.4-3.3 10.8-7.9 14.2" />
        <path d="M24 49h16.5M25.5 55h13.5" />
        <path d="M33 20 59 7l-6.5 24-7.5-7-3.6 4.2.5-7.7z" fill={`url(#${id})`} fillOpacity=".18" />
        <path d="M45 24 59 7" />
      </g>
    </svg>
  );
}
