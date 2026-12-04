/**
 * The painted seal of the login ("Sello pintado", diseno/prototipo/Acceso.dc.html, decision 023).
 * Only SVG presentation attributes: the CSP blocks inline styles.
 */

// Checkered cloth inside the seal: 14 columns × 3 rows, opacity pattern from the design.
const CLOTH = Array.from({ length: 14 }, (_, col) =>
  [0, 1, 2].map((row) => {
    const even = col % 2 === 0;
    const opacity = row === 1 ? (even ? 0.25 : 0.5) : even ? 0.9 : 0.25;
    return { x: 60 + col * 22, y: 236 + row * 16, opacity };
  }),
).flat();

// Stack of tortillas, bottom to top, alternating tones; the top one is lighter.
const STACK = [250, 241, 232, 223, 214, 205, 196].map((cy, i) => ({
  cy,
  fill: i % 2 === 0 ? '#D99A2B' : '#E3B45A',
}));
const SPOTS: [number, number][] = [
  [176, 194],
  [192, 199],
  [210, 192],
  [226, 198],
  [184, 202],
  [218, 202],
  [202, 190],
];

function Corn({ transform }: { transform: string }) {
  return (
    <g transform={transform}>
      <path
        d="M0 60 C -30 30 -34 -10 -18 -40 C -10 -10 -6 20 0 60 Z"
        fill="#3E8E3E"
        stroke="#1F4D23"
        strokeWidth="2"
      />
      <ellipse cx="0" cy="-8" rx="17" ry="52" fill="url(#kSeal)" stroke="#8A5A00" strokeWidth="2" />
      <path
        d="M0 64 C 30 34 34 -6 20 -34 C 12 -6 8 24 0 64 Z"
        fill="#4FA24F"
        stroke="#1F4D23"
        strokeWidth="2"
      />
      <path d="M-4 62 C -18 40 -24 20 -22 6 C -10 26 -4 44 -4 62 Z" fill="#2E7D32" />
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
        <pattern id="kSeal" width="8" height="8" patternUnits="userSpaceOnUse">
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
        <clipPath id="sealIn">
          <circle cx="200" cy="200" r="142" />
        </clipPath>
        <path id="arcTop" d="M 40 200 A 160 160 0 0 1 360 200" />
        <path id="arcBot" d="M 16 200 A 184 184 0 0 0 384 200" />
      </defs>
      <circle cx="200" cy="200" r="196" fill="#F6D10F" stroke="#1B1B1B" strokeWidth="8" />
      <circle cx="200" cy="200" r="146" fill="#FFFFFF" stroke="#1B1B1B" strokeWidth="8" />
      <text
        fontFamily="Baloo 2, sans-serif"
        fontWeight="800"
        fontSize="32"
        letterSpacing="2"
        fill="#1B1B1B"
      >
        <textPath href="#arcTop" startOffset="50%" textAnchor="middle">
          POR SU COLOR Y SABOR
        </textPath>
      </text>
      <text
        fontFamily="Baloo 2, sans-serif"
        fontWeight="800"
        fontSize="28"
        letterSpacing="2"
        fill="#1B1B1B"
      >
        <textPath href="#arcBot" startOffset="50%" textAnchor="middle">
          SIEMPRE SERÁ LA MEJOR
        </textPath>
      </text>
      <circle cx="27" cy="200" r="6" fill="#2E7D32" />
      <circle cx="373" cy="200" r="6" fill="#2E7D32" />
      <g clipPath="url(#sealIn)">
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
        <Corn transform="translate(118 214) rotate(-12)" />
        <Corn transform="translate(284 214) rotate(12)" />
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
        {SPOTS.map(([cx, cy]) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="1.8" fill="#9C6A1C" />
        ))}
      </g>
    </svg>
  );
}
