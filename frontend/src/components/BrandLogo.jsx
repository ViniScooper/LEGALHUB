/**
 * BrandLogo.jsx — Identidade geométrica executiva do LEGALHUB
 * Monograma arquitetônico minimalista "L" + pilar jurídico em acento índigo.
 */
export function BrandLogo({ size = 36, className = '', style }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      style={{ display: 'block', flexShrink: 0, ...style }}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="lhBrandGrad" x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0f172a" />
          <stop offset="100%" stopColor="#1e293b" />
        </linearGradient>
      </defs>
      <rect width="36" height="36" rx="9" fill="url(#lhBrandGrad)" />
      <rect x="0.75" y="0.75" width="34.5" height="34.5" rx="8.25" stroke="#ffffff" strokeOpacity="0.1" strokeWidth="1.5" />
      {/* Arquitetura monograma LH */}
      <path d="M10.5 9.5H14V23H22.5V26.5H10.5V9.5Z" fill="#ffffff" />
      <path d="M22.5 9.5H26V20.5H22.5V9.5Z" fill="#818cf8" />
      <rect x="16.5" y="16" width="9.5" height="3" rx="1" fill="#818cf8" />
    </svg>
  );
}

export default BrandLogo;
