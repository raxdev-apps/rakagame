import React, { useId } from 'react';

interface RakaLogoProps {
  variant?: 'compact' | 'hero';
  className?: string;
}

/**
 * RAKAGAME by RAXDEV brand identity aligned directly with the RAXDEV app family
 * (CleanScan, GoalCompound, Life Path):
 * - Jewel-like warm luminous squircle icon with sculpted crown + bullseye emblem
 * - Clean bold geometric sans-serif title
 * - Understated, authentic "by RAXDEV" signature flush-left underneath
 */
export const RakaLogo: React.FC<RakaLogoProps> = ({ variant = 'compact', className = '' }) => {
  if (variant === 'hero') {
    return (
      <div className={`inline-flex items-center gap-4 sm:gap-5 ${className}`}>
        <RakaIcon className="w-16 h-16 sm:w-[76px] sm:h-[76px] shrink-0 drop-shadow-[0_14px_32px_rgba(245,158,11,0.34)]" />
        <div className="flex flex-col items-start">
          <h1 className="text-5xl sm:text-7xl font-extrabold tracking-[-0.035em] leading-[0.95] drop-shadow-[0_8px_28px_rgba(10,6,3,0.85)]">
            <span className="text-[#fffaf2]">RAKA</span>
            <span className="bg-gradient-to-b from-[#ffe59e] via-[#f4b342] to-[#df7c20] bg-clip-text text-transparent">
              GAME
            </span>
          </h1>
          <span className="mt-2 text-sm sm:text-[15px] font-medium tracking-[0.03em] text-[#b8a997] leading-none">
            by <span className="font-semibold text-[#dfd2c2]">RAXDEV</span>
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className={`inline-flex items-center gap-3 ${className}`}>
      <RakaIcon className="w-10 h-10 shrink-0 drop-shadow-[0_4px_14px_rgba(245,158,11,0.3)] group-hover:scale-[1.03] transition-transform duration-200" />
      <div className="flex flex-col items-start leading-none">
        <span className="text-[19px] font-extrabold tracking-[-0.025em] text-[#fffaf2] leading-[1.08]">
          RAKAGAME
        </span>
        <span className="mt-[3px] text-[11px] font-medium tracking-[0.02em] text-[#a99b8c] leading-none">
          by RAXDEV
        </span>
      </div>
    </div>
  );
};

export const RakaIcon: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => {
  const uid = useId().replace(/:/g, '');
  const bgId = `rkBg-${uid}`;
  const glowId = `rkGlow-${uid}`;
  const topSheenId = `rkSheen-${uid}`;
  const rimId = `rkRim-${uid}`;
  const crownId = `rkCrown-${uid}`;
  const baseId = `rkBase-${uid}`;
  const coreId = `rkCore-${uid}`;
  const shadowId = `rkShd-${uid}`;

  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <defs>
        {/* Deep warm mahogany-espresso squircle body */}
        <linearGradient id={bgId} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2a1b11" />
          <stop offset="52%" stopColor="#19100a" />
          <stop offset="100%" stopColor="#100a06" />
        </linearGradient>

        {/* Rich warm golden-amber inner aura (matches GoalCompound depth + Life Path warmth) */}
        <radialGradient id={glowId} cx="32" cy="36" r="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.48" />
          <stop offset="48%" stopColor="#e07a16" stopOpacity="0.24" />
          <stop offset="100%" stopColor="#120b07" stopOpacity="0" />
        </radialGradient>

        {/* Subtle upper glass sheen */}
        <linearGradient id={topSheenId} x1="32" y1="2" x2="32" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fff3d1" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#fff3d1" stopOpacity="0" />
        </linearGradient>

        {/* Luminous champagne-gold squircle border */}
        <linearGradient id={rimId} x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffebb0" stopOpacity="0.72" />
          <stop offset="45%" stopColor="#e6a73c" stopOpacity="0.48" />
          <stop offset="100%" stopColor="#8a561a" stopOpacity="0.58" />
        </linearGradient>

        {/* Sculpted crown foreground gradient */}
        <linearGradient id={crownId} x1="20" y1="14" x2="46" y2="46" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fffdf7" />
          <stop offset="38%" stopColor="#ffe39c" />
          <stop offset="78%" stopColor="#f2b23c" />
          <stop offset="100%" stopColor="#d97b1e" />
        </linearGradient>

        {/* Burnished crown base ribbon */}
        <linearGradient id={baseId} x1="17" y1="44" x2="47" y2="50" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#f5be4f" />
          <stop offset="50%" stopColor="#ffe59e" />
          <stop offset="100%" stopColor="#d47d1c" />
        </linearGradient>

        {/* Precision bullseye jewel core */}
        <radialGradient id={coreId} cx="31" cy="33" r="6" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fff9e2" />
          <stop offset="42%" stopColor="#fbbf24" />
          <stop offset="100%" stopColor="#c95b12" />
        </radialGradient>

        {/* Soft elevation shadow under foreground crown */}
        <filter id={shadowId} x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="2.2" stdDeviation="2.2" floodColor="#090502" floodOpacity="0.55" />
        </filter>
      </defs>

      {/* RAXDEV Signature Squircle */}
      <rect x="1.5" y="1.5" width="61" height="61" rx="15.5" fill={`url(#${bgId})`} />
      <rect x="1.5" y="1.5" width="61" height="61" rx="15.5" fill={`url(#${glowId})`} />
      <rect x="3" y="3" width="58" height="27" rx="13.5" fill={`url(#${topSheenId})`} />
      <rect x="1.5" y="1.5" width="61" height="61" rx="15.5" stroke={`url(#${rimId})`} strokeWidth="1.6" />

      {/* Precision Roulette / Dartboard Target Rings */}
      <circle cx="32" cy="34" r="21.5" stroke="#fcd375" strokeOpacity="0.2" strokeWidth="1.2" />
      <circle
        cx="32"
        cy="34"
        r="15.5"
        stroke="#fbbf24"
        strokeOpacity="0.34"
        strokeWidth="1.2"
        strokeDasharray="6 3.5"
      />
      {/* Cardinal precision ticks (N / E / S / W) */}
      <path
        d="M32 10.5V13.2M32 54.8V57.5M8.5 34H11.2M52.8 34H55.5"
        stroke="#fde29b"
        strokeOpacity="0.42"
        strokeWidth="1.4"
        strokeLinecap="round"
      />

      {/* Sculpted Sovereign Club Crown + Bullseye Emblem */}
      <g filter={`url(#${shadowId})`}>
        {/* Crown Main Silhouette */}
        <path
          d="M17.8 41.2L14.2 24.4C14.0 23.4 15.1 22.8 15.9 23.4L24.2 30.2L31.1 17.5C31.5 16.7 32.5 16.7 32.9 17.5L39.8 30.2L48.1 23.4C48.9 22.8 50.0 23.4 49.8 24.4L46.2 41.2C37.2 43.9 26.8 43.9 17.8 41.2Z"
          fill={`url(#${crownId})`}
        />

        {/* Subtle Inner Facet Highlight on Center Peak */}
        <path
          d="M32 17.6L35.4 31.2L32 29.2L28.6 31.2L32 17.6Z"
          fill="#ffffff"
          fillOpacity="0.38"
        />

        {/* Curved Crown Base Band */}
        <path
          d="M18.6 44.3C27.2 46.8 36.8 46.8 45.4 44.3C46.3 44.0 47.0 44.9 46.6 45.8L45.9 47.2C45.7 47.6 45.3 47.9 44.8 48.0C36.5 50.3 27.5 50.3 19.2 48.0C18.7 47.9 18.3 47.6 18.1 47.2L17.4 45.8C17.0 44.9 17.7 44.0 18.6 44.3Z"
          fill={`url(#${baseId})`}
        />

        {/* Three Crown Peak Orbs */}
        <circle cx="14.2" cy="19.6" r="2.4" fill="#ffe39c" />
        <circle cx="32" cy="12.6" r="2.9" fill="#fffdf5" />
        <circle cx="49.8" cy="19.6" r="2.4" fill="#ffe39c" />

        {/* Central Bullseye Precision Core */}
        <circle cx="32" cy="34.8" r="5.6" fill="#1e130b" fillOpacity="0.88" stroke="#fff3cf" strokeWidth="1.2" />
        <circle cx="32" cy="34.8" r="3.1" fill={`url(#${coreId})`} />
        <circle cx="31.1" cy="33.9" r="0.9" fill="#ffffff" />
      </g>

      {/* Crisp 4-point Signature Sparkle Glint */}
      <path
        d="M50.5 9.5L51.3 12.0L53.8 12.8L51.3 13.6L50.5 16.1L49.7 13.6L47.2 12.8L49.7 12.0L50.5 9.5Z"
        fill="#fff7db"
        fillOpacity="0.9"
      />
    </svg>
  );
};
