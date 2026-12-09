/**
 * The painted seal of the login, as drawn on board V2-Acceso (design system v1 §7.11, decision 034).
 * SVG artwork: its colors are part of the drawing, not tokens. Only SVG presentation attributes:
 * the CSP blocks inline styles.
 */

// Checkered cloth inside the seal: 14 columns × 3 rows; the middle row is lighter on odd columns.
const CLOTH = Array.from({ length: 14 }, (_, col) =>
  [0, 1, 2].map((row) => {
    const even = col % 2 === 0;
    const opacity = row === 1 ? (even ? 0.22 : 0.5) : even ? 0.9 : 0.22;
    return { x: 60 + col * 22, y: 236 + row * 16, opacity };
  }),
).flat();

// Stack of tortillas, bottom to top, alternating tones; the top one is lighter.
const STACK = [250, 241, 232, 223, 214, 205, 196].map((cy, i) => ({
  cy,
  fill: i % 2 === 0 ? '#D99A2B' : '#E3B45A',
}));

function Corn({ x, angle }: { x: number; angle: number }) {
  return (
    <g transform={`translate(${x} 214) rotate(${angle})`}>
      <path
        d="M0 60 C -30 30 -34 -10 -18 -40 C -10 -10 -6 20 0 60 Z"
        fill="#3E8E3E"
        stroke="#1F4D23"
        strokeWidth="2"
      />
      <ellipse cx="0" cy="-8" rx="17" ry="52" fill="url(#kS)" stroke="#8A5A00" strokeWidth="2" />
      <path
        d="M0 64 C 30 34 34 -6 20 -34 C 12 -6 8 24 0 64 Z"
        fill="#4FA24F"
        stroke="#1F4D23"
        strokeWidth="2"
      />
    </g>
  );
}

export function Seal() {
  return (
    <svg
      role="img"
      aria-label="Sello: Por su color y sabor, siempre será la mejor"
      viewBox="0 0 400 400"
      className="auth-seal"
    >
      <defs>
        <pattern id="kS" width="8" height="8" patternUnits="userSpaceOnUse">
          <rect width="8" height="8" fill="#F2C230" />
          <rect
            x="1"
            y="1"
            width="6"
            height="6"
            rx="2"
            fill="#E0A81E"
            stroke="#B9831A"
            strokeWidth="0.6"
          />
        </pattern>
        <clipPath id="sIn">
          <circle cx="200" cy="200" r="142" />
        </clipPath>
        <path id="aT" d="M 40 200 A 160 160 0 0 1 360 200" />
        <path id="aB" d="M 16 200 A 184 184 0 0 0 384 200" />
      </defs>
      <circle cx="200" cy="200" r="196" fill="#F5CF0A" stroke="#161412" strokeWidth="8" />
      <circle cx="200" cy="200" r="146" fill="#FFFFFF" stroke="#161412" strokeWidth="8" />
      <text
        fontFamily="Barlow Condensed, sans-serif"
        fontWeight="800"
        fontSize="36"
        letterSpacing="1"
        fill="#161412"
      >
        <textPath href="#aT" startOffset="50%" textAnchor="middle">
          POR SU COLOR Y SABOR
        </textPath>
      </text>
      <text
        fontFamily="Barlow Condensed, sans-serif"
        fontWeight="800"
        fontSize="31"
        letterSpacing="1"
        fill="#161412"
      >
        <textPath href="#aB" startOffset="50%" textAnchor="middle">
          SIEMPRE SERÁ LA MEJOR
        </textPath>
      </text>
      <circle cx="27" cy="200" r="6" fill="#2E7D32" />
      <circle cx="373" cy="200" r="6" fill="#2E7D32" />
      <g clipPath="url(#sIn)">
        {CLOTH.map((c) => (
          <rect
            key={`${c.x}-${c.y}`}
            x={c.x}
            y={c.y}
            width="22"
            height="16"
            fill="#1F5FAD"
            opacity={c.opacity}
          />
        ))}
        <Corn x={118} angle={-12} />
        <Corn x={284} angle={12} />
        {STACK.map((t) => (
          <ellipse
            key={t.cy}
            cx="200"
            cy={t.cy}
            rx="54"
            ry="14"
            fill={t.fill}
            stroke="#8A5A00"
            strokeWidth="1.6"
          />
        ))}
        <ellipse
          cx="200"
          cy="196"
          rx="54"
          ry="14"
          fill="#EFC77A"
          stroke="#8A5A00"
          strokeWidth="1.6"
        />
      </g>
    </svg>
  );
}
