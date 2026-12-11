/**
 * Panel icons, with the same strokes as the design (diseno/prototipo/*.dc.html).
 * Decorative only: the text or aria-label of their button or link says what they do.
 * No inline styles (CSP style-src 'self'): size and spacing come from admin.css.
 */

import type { ReactNode } from 'react';

type IconProps = { size?: 18 | 20 | 22 };

function Stroke({ size = 20, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      className="panel-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

/** Navigation: Refacciones. */
export const IconList = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />
  </Stroke>
);

/** Navigation: Marcas (the design's "Categorías y máquinas"); also "Editar precio". */
export const IconTag = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M3 12V4h8l10 10-8 8z" />
    <circle cx="8" cy="8" r="1.5" />
  </Stroke>
);

/** Navigation: Propuestas; also the proposals banner. */
export const IconInbox = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M3 13l3-8h12l3 8v6H3z" />
    <path d="M3 13h5l1 3h6l1-3h5" />
  </Stroke>
);

/** Navigation: Bitácora. */
export const IconClock = (p: IconProps) => (
  <Stroke {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </Stroke>
);

/** Navigation: Ver catálogo público; also "Ver ficha pública". */
export const IconEye = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </Stroke>
);

export const IconLogout = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9" />
  </Stroke>
);

export const IconPlus = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M12 5v14M5 12h14" />
  </Stroke>
);

export const IconCheck = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M5 12l5 5 9-10" />
  </Stroke>
);

export const IconPencil = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M4 20h4L19 9l-4-4L4 16v4z" />
    <path d="M13 7l4 4" />
  </Stroke>
);

export const IconTrash = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
  </Stroke>
);

/** The store mark of design v2: a "G" in a yellow seal (design system §6). */
/** `onLight`: on a light background (login) the ring is black, as on board V2-Acceso. */
export function Logo({ size = 34, onLight = false }: { size?: number; onLight?: boolean }) {
  return (
    <svg aria-hidden="true" className="panel-logo" width={size} height={size} viewBox="0 0 48 48">
      <circle
        cx="24"
        cy="24"
        r="22"
        fill="#F5CF0A"
        stroke={onLight ? '#161412' : '#F5CF0A'}
        strokeWidth="3"
      />
      <circle cx="24" cy="24" r="16.5" fill="none" stroke="#161412" strokeWidth="1.5" />
      <text
        x="24"
        y="32.5"
        textAnchor="middle"
        fontFamily="Barlow Condensed, sans-serif"
        fontWeight="800"
        fontSize="25"
        fill="#161412"
      >
        G
      </text>
    </svg>
  );
}

/** Navigation: Marcas (the design's "Máquinas y sistemas"). */
export const IconGrid = (p: IconProps) => (
  <Stroke {...p}>
    <rect x="4" y="4" width="7" height="7" />
    <rect x="13" y="4" width="7" height="7" />
    <rect x="4" y="13" width="7" height="7" />
    <rect x="13" y="13" width="7" height="7" />
  </Stroke>
);

/** Tab bar: "Más". */
export const IconMore = (p: IconProps) => (
  <Stroke {...p}>
    <circle cx="5" cy="12" r="1.5" />
    <circle cx="12" cy="12" r="1.5" />
    <circle cx="19" cy="12" r="1.5" />
  </Stroke>
);

/** Breadcrumb "← Refacciones" of the part form. */
export const IconBack = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M15 6l-6 6 6 6" />
  </Stroke>
);

/**
 * Deactivate a part (not in the design, which deletes: parts are deactivated, decision 019).
 * The design's eye with a slash across it.
 */
export const IconEyeOff = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
    <path d="M4 4l16 16" />
  </Stroke>
);

/** Reactivate a part: an arrow turning back. */
export const IconUndo = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M9 14l-5-5 5-5" />
    <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
  </Stroke>
);

/** Navigation: Conexiones MCP (two linked chain links). */
export const IconLink = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
    <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
  </Stroke>
);
