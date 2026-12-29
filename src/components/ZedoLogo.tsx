/**
 * LOCKED OFFICIAL ZEDO APP LOGO
 * Protected component & bundled asset reference.
 * Do not remove, hide, replace, or delete during updates.
 */
import React, { useState } from 'react';
import zedoLogoAsset from '../assets/images/zedo_app_logo_1798524379878.jpg';

export const LOCKED_ZEDO_LOGO_META = Object.freeze({
  id: 'zedo-official-logo-locked',
  name: 'Zedo Official Emblem',
  locked: true,
});

interface ZedoLogoProps {
  className?: string;
  sizeClass?: string;
  roundedClass?: string;
  showLockGlow?: boolean;
}

export function ZedoLogo({
  className = '',
  sizeClass = 'w-20 h-20',
  roundedClass = 'rounded-2xl',
  showLockGlow = false,
}: ZedoLogoProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div
      data-zedo-logo={LOCKED_ZEDO_LOGO_META.id}
      data-locked="true"
      className={`${sizeClass} ${roundedClass} overflow-hidden border border-neutral-700 bg-neutral-950 select-none shrink-0 relative ${
        showLockGlow ? 'shadow-[0_0_24px_rgba(34,211,238,0.35)] border-cyan-400/60' : 'shadow-2xl'
      } ${className}`}
    >
      {!imgFailed ? (
        <img
          src={zedoLogoAsset}
          alt="Zedo Logo"
          referrerPolicy="no-referrer"
          draggable={false}
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover block"
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-neutral-900 via-black to-cyan-950">
          <svg className="w-3/5 h-3/5 text-white" viewBox="0 0 48 48" fill="none">
            <path
              d="M11 13 H35 L13 35 H37"
              stroke="currentColor"
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M38 6 L39.8 10.2 L44 12 L39.8 13.8 L38 18 L36.2 13.8 L32 12 L36.2 10.2 Z"
              fill="#22d3ee"
            />
          </svg>
        </div>
      )}
    </div>
  );
}
