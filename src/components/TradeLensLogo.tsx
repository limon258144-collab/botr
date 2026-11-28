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
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <circle cx="18" cy="18" r="16.5" stroke="#00e5ff" strokeOpacity="0.45" strokeWidth="1.25" />
        <line x1="10" y1="8" x2="10" y2="28" stroke="#00e5ff" strokeWidth="2" strokeLinecap="round" />
        <rect x="7.5" y="12" width="5" height="10" rx="1" fill="#00e5ff" />
        <line x1="18" y1="6" x2="18" y2="30" stroke="#a855f7" strokeWidth="2" strokeLinecap="round" />
        <rect x="15.5" y="10" width="5" height="14" rx="1" fill="#a855f7" />
        <line x1="26" y1="10" x2="26" y2="26" stroke="#10b981" strokeWidth="2" strokeLinecap="round" />
        <rect x="23.5" y="13.5" width="5" height="8" rx="1" fill="#10b981" />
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
