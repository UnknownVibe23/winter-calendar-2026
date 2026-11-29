import { createPrng } from './snow';

/** Planner-fixed card values. */
export const HEARTS_PER_BURST = 6;
export const HEART_COOLDOWN_MS = 600;

/** One heart burst: rise + fade over ~900ms, then DOM removal. */
export const HEART_ANIMATION_MS = 900;
/** Latest per-heart animation delay inside one burst. */
export const HEART_DELAY_MAX_MS = 140;
/** Safety buffer so every heart of a burst has finished before removal. */
export const HEART_REMOVE_BUFFER_MS = 100;

/**
 * Warm heart palette, taken only from existing scene color constants:
 * GOLD and ORANGE from src/scene.ts, CREAM from src/door-palette.ts (the
 * scene test asserts the values match those constants exactly).
 */
export const HEART_PALETTE: readonly string[] = ['#d9a441', '#f3e2c3', '#e07b39'];

/** Burst origin in scene units: just above the dog silhouette's back. */
export const HEART_ORIGIN = { x: 142, y: 226 } as const;

/** Flat vector heart extents in local units (origin at the top dip). */
export const HEART_BBOX = { minX: -8.6, minY: -0.6, maxX: 8.6, maxY: 13.4 } as const;

/** Documented per-heart bounds in scene units. */
export const HEART_OFFSET_X_MIN = -26;
export const HEART_OFFSET_X_MAX = 26;
export const HEART_DRIFT_MIN = -14;
export const HEART_DRIFT_MAX = 14;
export const HEART_RISE_MIN = 36;
export const HEART_RISE_MAX = 62;
export const HEART_SCALE_MIN = 0.5;
export const HEART_SCALE_MAX = 1;

export interface HeartSpec {
  /** Horizontal offset from HEART_ORIGIN.x at spawn time. */
  offsetX: number;
  /** Signed horizontal drift applied while rising (direction + magnitude). */
  drift: number;
  /** Rise distance in scene units (upward). */
  rise: number;
  /** Scale of the flat heart shape. */
  scale: number;
  /** CSS animation delay in ms. */
  delayMs: number;
  /** Index into HEART_PALETTE. */
  paletteIndex: number;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Deterministic plan for one burst: same seed => same plan. Every heart
 * starts at (HEART_ORIGIN.x + offsetX, HEART_ORIGIN.y), i.e. above the dog
 * silhouette's back area, and with the documented bounds it never leaves
 * the 360x300 scene box (start or end position).
 */
export function planHeartBurst(seed: number): HeartSpec[] {
  const rand = createPrng(seed >>> 0);
  const hearts: HeartSpec[] = [];
  for (let index = 0; index < HEARTS_PER_BURST; index += 1) {
    hearts.push({
      offsetX: round2(HEART_OFFSET_X_MIN + rand() * (HEART_OFFSET_X_MAX - HEART_OFFSET_X_MIN)),
      drift: round2(HEART_DRIFT_MIN + rand() * (HEART_DRIFT_MAX - HEART_DRIFT_MIN)),
      rise: round2(HEART_RISE_MIN + rand() * (HEART_RISE_MAX - HEART_RISE_MIN)),
      scale: round2(HEART_SCALE_MIN + rand() * (HEART_SCALE_MAX - HEART_SCALE_MIN)),
      delayMs: Math.round(rand() * HEART_DELAY_MAX_MS),
      paletteIndex: Math.floor(rand() * HEART_PALETTE.length) % HEART_PALETTE.length,
    });
  }
  return hearts;
}

/**
 * Cooldown gate: null means never spawned (=> true); otherwise false while
 * now - lastSpawnAt < HEART_COOLDOWN_MS, true at exactly the cooldown.
 */
export function canSpawn(now: number, lastSpawnAt: number | null): boolean {
  if (lastSpawnAt === null) {
    return true;
  }
  return now - lastSpawnAt >= HEART_COOLDOWN_MS;
}

/** Total DOM lifetime of one burst: animation + max delay + buffer. */
export function heartLifetimeMs(): number {
  return HEART_ANIMATION_MS + HEART_DELAY_MAX_MS + HEART_REMOVE_BUFFER_MS;
}
