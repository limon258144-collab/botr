import React, { useState } from 'react';

interface TradeLensLogoProps {
  size?: number;
  className?: string;
}

export const TradeLensLogo: React.FC<TradeLensLogoProps> = ({ size = 28, className = '' }) => {
  const [imgError, setImgError] = useState(false);

  if (imgError) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 120 120"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`rounded-full ${className}`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="tlrGold" x1="35" y1="10" x2="85" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="50%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#b45309" />
          </linearGradient>
          <linearGradient id="tlrCyanWing" x1="12" y1="36" x2="45" y2="78" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#67e8f9" />
            <stop offset="55%" stopColor="#06b6d4" />
            <stop offset="100%" stopColor="#1d4ed8" />
          </linearGradient>
          <linearGradient id="tlrPinkWing" x1="108" y1="36" x2="75" y2="78" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#f0abfc" />
            <stop offset="55%" stopColor="#c026d3" />
            <stop offset="100%" stopColor="#6d28d9" />
          </linearGradient>
          <linearGradient id="tlrHelmet" x1="42" y1="30" x2="78" y2="76" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#334155" />
            <stop offset="50%" stopColor="#0f172a" />
            <stop offset="100%" stopColor="#020617" />
          </linearGradient>
          <linearGradient id="tlrBanner" x1="18" y1="86" x2="102" y2="86" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#22d3ee" />
            <stop offset="50%" stopColor="#3b82f6" />
            <stop offset="100%" stopColor="#d946ef" />
          </linearGradient>
        </defs>
        <circle cx="60" cy="60" r="59" fill="#02040a" />
        <path d="M16 36 L44 54 L42 63 L22 50 Z M20 50 L44 62 L42 70 L24 62 Z M26 63 L45 70 L43 76 L29 72 Z" fill="url(#tlrCyanWing)" />
        <path d="M104 36 L76 54 L78 63 L98 50 Z M100 50 L76 62 L78 70 L96 62 Z M94 63 L75 70 L77 76 L91 72 Z" fill="url(#tlrPinkWing)" />
        <path d="M40 33 L37 18 L49 25 L60 11 L71 25 L83 18 L80 33 Z" fill="url(#tlrGold)" stroke="#fef08a" strokeWidth="1" strokeLinejoin="round" />
        <polygon points="60,17 63.5,23 60,29 56.5,23" fill="#22d3ee" stroke="#e0f2fe" strokeWidth="0.8" />
        <path d="M41 37 C45 29 75 29 79 37 L82 54 L72 74 L60 79 L48 74 L38 54 Z" fill="url(#tlrHelmet)" stroke="#38bdf8" strokeWidth="1.2" />
        <path d="M43 49 L56 54 L53 59 L43 54 Z" fill="#00f0ff" />
        <path d="M77 49 L64 54 L67 59 L77 54 Z" fill="#00f0ff" />
        <path d="M58 32 L62 32 L61 48 L59 48 Z" fill="#38bdf8" opacity="0.85" />
        <polygon points="22,78 98,78 106,88 98,98 22,98 14,88" fill="#050a18" stroke="url(#tlrBanner)" strokeWidth="2.2" />
        <text x="60" y="92" textAnchor="middle" fontFamily="system-ui,sans-serif" fontWeight="900" fontStyle="italic" fontSize="13.5" letterSpacing="0.5">
          <tspan fill="#ffffff">TRADE </tspan>
          <tspan fill="#22d3ee">LENS</tspan>
        </text>
        <polygon points="60,97 65,103 60,109 55,103" fill="#22d3ee" stroke="#e0f2fe" strokeWidth="0.8" />
      </svg>
    );
  }

  return (
    <img
      src="/assets/aistudio/image_6afebafa.png"
      alt="TRADE LENS"
      width={size}
      height={size}
      draggable={false}
      referrerPolicy="no-referrer"
      onError={() => setImgError(true)}
      style={{ width: size, height: size }}
      className={`select-none rounded-full object-cover ${className}`}
    />
  );
};
