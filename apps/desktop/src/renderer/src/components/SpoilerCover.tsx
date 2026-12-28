import React, { useState } from 'react';

/** Hides a picture until somebody clicks on it. */
export const SpoilerCover: React.FC<{ isHidden: boolean; children: React.ReactNode }> = ({
  isHidden,
  children,
}) => {
  const [isRevealed, setIsRevealed] = useState(false);
  if (!isHidden || isRevealed) return children;
  return (
    <div className="relative w-fit max-w-sm overflow-hidden rounded-xl" data-spoiler>
      <div aria-hidden className="pointer-events-none blur-3xl brightness-50">
        {children}
      </div>
      <button
        type="button"
        className="absolute inset-0 flex items-center justify-center"
        onClick={() => setIsRevealed(true)}
      >
        <span className="rounded-full bg-black/70 px-3 py-1.5 text-xs font-semibold text-white">
          SPOILER · Görmek için tıkla
        </span>
      </button>
    </div>
  );
};
