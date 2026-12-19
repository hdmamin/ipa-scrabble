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
 * The Wug — mascot of the famous Berko Gleason (1958) wug test, drawn as a
 * friendly segmented field-notes critter. Scalable SVG; sized via className
 * (e.g. "w-16 h-16"). Used as the logo, on the game-over screen, and raining
 * from the sky during the wug easter egg.
 */
const Wug: React.FC<WugProps> = ({
  className = 'w-16 h-16',
  color = '#8bc34a',
  ink = '#33691e',
  title = 'The Wug',
}) => (
  <svg
    viewBox="0 0 120 104"
    className={className}
    role="img"
    aria-label={title}
    xmlns="http://www.w3.org/2000/svg"
  >
    {/* legs (drawn behind the body) */}
    <g stroke={ink} strokeWidth="3.5" strokeLinecap="round">
      <line x1="30" y1="74" x2="26" y2="90" />
      <line x1="52" y1="76" x2="52" y2="92" />
      <line x1="76" y1="74" x2="82" y2="90" />
    </g>

    {/* antennae */}
    <g stroke={ink} strokeWidth="3" strokeLinecap="round" fill="none">
      <path d="M70 36 Q64 20 54 15" />
      <path d="M84 34 Q88 18 98 14" />
    </g>
    <circle cx="53" cy="14" r="4.5" fill={ink} />
    <circle cx="99" cy="13" r="4.5" fill={ink} />

    {/* body: tail → mid → head, drawn back-to-front so each fill crops the
        previous segment's outline into a clean segment line */}
    <g fill={color} stroke={ink} strokeWidth="3">
      <circle cx="28" cy="62" r="15" />
      <circle cx="52" cy="57" r="19" />
      <circle cx="80" cy="53" r="24" />
    </g>

    {/* face */}
    <g>
      <circle cx="72" cy="49" r="6.5" fill="#fffdf5" stroke={ink} strokeWidth="2" />
      <circle cx="74" cy="50" r="2.8" fill="#3a3025" />
      <circle cx="89" cy="47" r="6.5" fill="#fffdf5" stroke={ink} strokeWidth="2" />
      <circle cx="91" cy="48" r="2.8" fill="#3a3025" />
      {/* smile */}
      <path
        d="M74 64 Q81 71 90 64"
        stroke={ink}
        strokeWidth="2.5"
        strokeLinecap="round"
        fill="none"
      />
      {/* cheek */}
      <circle cx="66" cy="60" r="3.5" fill="#f48fb1" opacity="0.55" />
    </g>
  </svg>
);

export default Wug;
