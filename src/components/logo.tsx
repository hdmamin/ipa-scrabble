import React from 'react';

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

/**
 * The IPA Scrabble logo — a hand-drawn wug with a Scrabble tile. Used as the
 * main brand mark (lobby + game header). The smaller Wug mascot
 * (components/wug.tsx) is reserved for the easter egg and game-over screen.
 */
const Logo: React.FC<{ className?: string }> = ({ className = 'h-20 w-auto' }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img
    src={`${BASE_PATH}/logo.png`}
    alt="IPA Scrabble"
    className={`object-contain ${className}`}
    draggable={false}
  />
);

export default Logo;
