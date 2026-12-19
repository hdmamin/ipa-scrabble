import React from 'react';

interface WugProps {
  className?: string;
  title?: string;
}

// GitHub Pages serves the site under a base path (NEXT_PUBLIC_BASE_PATH);
// public/ assets live at <basePath>/wug.png. Same pattern as word-validation.
const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

/**
 * The Wug — mascot of the famous Berko Gleason (1958) wug test: a simple,
 * friendly blue "shape guy." Uses the processed artwork in public/wug.png
 * (white background keyed out). Sized via className (e.g. "w-16 h-16").
 * Used as the logo, on the game-over screen, and in the wug easter egg.
 */
const Wug: React.FC<WugProps> = ({ className = 'w-16 h-16', title = 'The Wug' }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img
    src={`${BASE_PATH}/wug.png`}
    alt={title}
    className={`object-contain ${className}`}
    draggable={false}
  />
);

export default Wug;
