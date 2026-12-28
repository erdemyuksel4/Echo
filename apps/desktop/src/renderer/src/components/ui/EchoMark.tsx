import React, { useId } from 'react';

/** The Echo sign in the colors of the chosen theme. */
export const EchoMark: React.FC<{ className?: string }> = ({ className }) => {
  const gradient = useId();
  return (
    <svg viewBox="0 12 64 40" className={className} aria-hidden>
      <defs>
        <linearGradient id={gradient} gradientUnits="userSpaceOnUse" x1="2" y1="14" x2="62" y2="50">
          <stop stopColor="rgb(var(--accent-soft))" />
          <stop offset="1" stopColor="rgb(var(--accent))" />
        </linearGradient>
      </defs>
      <path
        fill={`url(#${gradient})`}
        d="M20 14a18 18 0 1 0 9.5 33.3q2.5-1.6 5 0A18 18 0 1 0 34.5 16.7q-2.5 1.6-5 0A18 18 0 0 0 20 14z"
      />
      <g fill="rgb(var(--ink))">
        <rect x="12.5" y="25" width="5" height="14" rx="2.5" />
        <rect x="21.5" y="25" width="5" height="14" rx="2.5" />
      </g>
      <g fill="#fff">
        <rect x="38.5" y="25" width="5" height="14" rx="2.5" />
        <rect x="47.5" y="25" width="5" height="14" rx="2.5" />
      </g>
    </svg>
  );
};
