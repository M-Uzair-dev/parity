/** One optical model, shared by the WebGL scenes and the SVG filter. All lengths are CSS px. */
export type Body = {
  x: number; y: number;                 // centre
  halfWidth: number; halfHeight: number; radius: number;
  bezel: number;                        // how far in from the edge the surface curves
  height: number;                       // thickness at the top of the curve
  profile: number;                      // 2 is a sphere, 3.5 is flatter with a tight edge
  reveal: 0 | 1;                        // 1 shows the second backdrop through the glass
  merge: number;                        // how far away it starts to flow into its neighbours
};

export const MAX_BODIES = 6;
export const IOR = { red: 1.405, green: 1.425, blue: 1.45 };
/** Air gap between the glass and the page. */
export const GAP = 46;

export const PRESETS = {
  lens: { bezel: 108, height: 66, profile: 2, reveal: 1, merge: 24 },
  bead: { bezel: 22, height: 18, profile: 2, reveal: 0, merge: 24 },
  control: { bezel: 26, height: 24, profile: 3.5, reveal: 0, merge: 0 },
} as const satisfies Record<string, Pick<Body, 'bezel' | 'height' | 'profile' | 'reveal' | 'merge'>>;

export function sdRoundBox(px: number, py: number, b: Pick<Body, 'x' | 'y' | 'halfWidth' | 'halfHeight' | 'radius'>): number {
  const qx = Math.abs(px - b.x) - b.halfWidth + b.radius;
  const qy = Math.abs(py - b.y) - b.halfHeight + b.radius;
  return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - b.radius;
}

export function domeHeight(distance: number, b: Pick<Body, 'bezel' | 'height' | 'profile'>): number {
  const k = 1 - Math.min(Math.max(-distance / b.bezel, 0), 1);
  return b.height * Math.sqrt(Math.max(1 - k ** b.profile, 0));
}

/** Snell's law for a ray looking straight down: how far sideways it lands after crossing `depth`. */
export function refractOffset(slope: number, depth: number, ior: number): number {
  const incidence = Math.atan(slope);
  return Math.tan(incidence - Math.asin(Math.sin(incidence) / ior)) * depth;
}
