import React from 'react';

export const MyanmarFlagIcon: React.FC = () => (
  <svg viewBox="0 0 36 36" className="w-4 h-4 rounded-full shrink-0 shadow-2xs">
    <clipPath id="mmCircle">
      <circle cx="18" cy="18" r="18" />
    </clipPath>
    <g clipPath="url(#mmCircle)">
      <rect width="36" height="12" y="0" fill="#FECB00" />
      <rect width="36" height="12" y="12" fill="#34B233" />
      <rect width="36" height="12" y="24" fill="#EA2839" />
      <polygon
        fill="#FFFFFF"
        points="18,6.5 20.9,15.3 30.1,15.3 22.7,20.7 25.5,29.5 18,24.1 10.5,29.5 13.3,20.7 5.9,15.3 15.1,15.3"
      />
    </g>
  </svg>
);

export const UkFlagIcon: React.FC = () => (
  <svg viewBox="0 0 36 36" className="w-4 h-4 rounded-full shrink-0 shadow-2xs">
    <clipPath id="ukCircle">
      <circle cx="18" cy="18" r="18" />
    </clipPath>
    <g clipPath="url(#ukCircle)">
      <rect width="36" height="36" fill="#012169" />
      <path d="M0,0 L36,36 M36,0 L0,36" stroke="#FFFFFF" strokeWidth="6" />
      <path d="M0,0 L36,36 M36,0 L0,36" stroke="#C8102E" strokeWidth="3" />
      <path d="M18,0 V36 M0,18 H36" stroke="#FFFFFF" strokeWidth="10" />
      <path d="M18,0 V36 M0,18 H36" stroke="#C8102E" strokeWidth="6" />
    </g>
  </svg>
);
