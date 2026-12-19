import React from 'react';

interface WugProps {
  className?: string;
  /** Body fill color (CSS color). */
  color?: string;
  /** Outline / ink color. */
  ink?: string;
  title?: string;
}

/**
 * The Wug — mascot of the famous Berko Gleason (1958) wug test. Drawn as a
 * simple, friendly blue "shape guy": one rounded body, two eyes, a smile, and
 * two little feet. Scalable SVG; sized via className (e.g. "w-16 h-16").
 * Used as the logo, on the game-over screen, and raining from the sky during
 * the wug easter egg.
 */
const Wug: React.FC<WugProps> = ({
  className = 'w-16 h-16',
  color = '#5dade2',
  ink = '#2e6da4',
  title = 'The Wug',
}) => (
  <svg
    viewBox="0 0 100 100"
    className={className}
    role="img"
    aria-label={title}
    xmlns="http://www.w3.org/2000/svg"
  >
    {/* little feet (behind the body so they peek out at the bottom) */}
    <g fill={ink}>
      <ellipse cx="38" cy="89" rx="8" ry="5" />
      <ellipse cx="62" cy="89" rx="8" ry="5" />
    </g>

    {/* body: one simple rounded blob */}
    <path
      d="M50 13 C 69 13 81 30 81 52 C 81 74 69 88 50 88 C 31 88 19 74 19 52 C 19 30 31 13 50 13 Z"
      fill={color}
      stroke={ink}
      strokeWidth="3.5"
      strokeLinejoin="round"
    />

    {/* eyes */}
    <g>
      <circle cx="40" cy="45" r="8.5" fill="#fffdf5" stroke={ink} strokeWidth="2.5" />
      <circle cx="42.5" cy="46.5" r="3.5" fill="#2c3e50" />
      <circle cx="62" cy="45" r="8.5" fill="#fffdf5" stroke={ink} strokeWidth="2.5" />
      <circle cx="64.5" cy="46.5" r="3.5" fill="#2c3e50" />
    </g>

    {/* smile */}
    <path
      d="M40 63 Q51 72 62 63"
      stroke={ink}
      strokeWidth="3.5"
      strokeLinecap="round"
      fill="none"
    />
  </svg>
);

export default Wug;
