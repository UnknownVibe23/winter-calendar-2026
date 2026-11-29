import { describe, expect, it } from 'vitest';
import {
  HEART_ANIMATION_MS,
  HEART_BBOX,
  HEART_COOLDOWN_MS,
  HEART_DELAY_MAX_MS,
  HEART_DRIFT_MAX,
  HEART_DRIFT_MIN,
  HEART_ORIGIN,
  HEART_PALETTE,
  HEART_RISE_MAX,
  HEART_RISE_MIN,
  HEART_SCALE_MAX,
  HEART_SCALE_MIN,
  HEART_OFFSET_X_MAX,
  HEART_OFFSET_X_MIN,
  HEARTS_PER_BURST,
  canSpawn,
  heartLifetimeMs,
  planHeartBurst,
} from './hearts';

const SCENE_W = 360;
const SCENE_H = 300;
/** Scene y of the dog silhouette's back line under HEART_ORIGIN.x (~233). */
const DOG_BACK_Y = 233;

describe('planHeartBurst', () => {
  it('is deterministic: same seed => identical plan', () => {
    expect(planHeartBurst(7)).toEqual(planHeartBurst(7));
    expect(planHeartBurst(0)).toEqual(planHeartBurst(0));
    expect(planHeartBurst(123456)).toEqual(planHeartBurst(123456));
  });

  it('different seeds give different plans', () => {
    expect(planHeartBurst(1)).not.toEqual(planHeartBurst(2));
    expect(planHeartBurst(0)).not.toEqual(planHeartBurst(100));
  });

  it('returns exactly HEARTS_PER_BURST (6) hearts for every seed', () => {
    expect(HEARTS_PER_BURST).toBe(6);
    for (const seed of [0, 1, 2, 3, 42, 999, 2026]) {
      expect(planHeartBurst(seed)).toHaveLength(HEARTS_PER_BURST);
    }
  });

  it('keeps every plan value within the documented bounds', () => {
    for (let seed = 0; seed < 50; seed += 1) {
      for (const heart of planHeartBurst(seed)) {
        expect(heart.offsetX).toBeGreaterThanOrEqual(HEART_OFFSET_X_MIN);
        expect(heart.offsetX).toBeLessThanOrEqual(HEART_OFFSET_X_MAX);
        expect(heart.drift).toBeGreaterThanOrEqual(HEART_DRIFT_MIN);
        expect(heart.drift).toBeLessThanOrEqual(HEART_DRIFT_MAX);
        expect(heart.rise).toBeGreaterThanOrEqual(HEART_RISE_MIN);
        expect(heart.rise).toBeLessThanOrEqual(HEART_RISE_MAX);
        expect(heart.scale).toBeGreaterThanOrEqual(HEART_SCALE_MIN);
        expect(heart.scale).toBeLessThanOrEqual(HEART_SCALE_MAX);
        expect(Number.isInteger(heart.delayMs)).toBe(true);
        expect(heart.delayMs).toBeGreaterThanOrEqual(0);
        expect(heart.delayMs).toBeLessThanOrEqual(HEART_DELAY_MAX_MS);
        expect(heart.paletteIndex).toBeGreaterThanOrEqual(0);
        expect(heart.paletteIndex).toBeLessThan(HEART_PALETTE.length);
        expect(HEART_PALETTE[heart.paletteIndex]).toMatch(/^#[0-9a-f]{6}$/);
      }
    }
  });

  it('every heart starts above the dog back area and never leaves the scene box (spawn and end)', () => {
    for (let seed = 0; seed < 50; seed += 1) {
      for (const heart of planHeartBurst(seed)) {
        const startX = HEART_ORIGIN.x + heart.offsetX;
        const startY = HEART_ORIGIN.y;
        const endX = startX + heart.drift;
        const endY = startY - heart.rise;
        expect(startY).toBeLessThanOrEqual(DOG_BACK_Y);
        for (const [px, py] of [
          [startX, startY],
          [endX, endY],
        ]) {
          expect(px + HEART_BBOX.minX * heart.scale).toBeGreaterThanOrEqual(0);
          expect(px + HEART_BBOX.maxX * heart.scale).toBeLessThanOrEqual(SCENE_W);
          expect(py + HEART_BBOX.minY * heart.scale).toBeGreaterThanOrEqual(0);
          expect(py + HEART_BBOX.maxY * heart.scale).toBeLessThanOrEqual(SCENE_H);
        }
      }
    }
  });
});

describe('canSpawn', () => {
  it('is fixed at 600ms', () => {
    expect(HEART_COOLDOWN_MS).toBe(600);
  });

  it('never spawned (null) => true', () => {
    expect(canSpawn(0, null)).toBe(true);
    expect(canSpawn(123456, null)).toBe(true);
  });

  it('exactly 600ms elapsed => true', () => {
    expect(canSpawn(600, 0)).toBe(true);
    expect(canSpawn(1600, 1000)).toBe(true);
  });

  it('599ms elapsed => false', () => {
    expect(canSpawn(599, 0)).toBe(false);
    expect(canSpawn(1599, 1000)).toBe(false);
  });

  it('anything within the cooldown => false', () => {
    expect(canSpawn(0, 0)).toBe(false);
    expect(canSpawn(100, 0)).toBe(false);
    expect(canSpawn(1000, 500)).toBe(false);
  });

  it('well past the cooldown => true', () => {
    expect(canSpawn(10000, 0)).toBe(true);
  });
});

describe('heartLifetimeMs', () => {
  it('covers the ~900ms animation plus the max delay plus a buffer', () => {
    expect(HEART_ANIMATION_MS).toBe(900);
    expect(heartLifetimeMs()).toBe(HEART_ANIMATION_MS + HEART_DELAY_MAX_MS + 100);
    expect(heartLifetimeMs()).toBeGreaterThanOrEqual(HEART_ANIMATION_MS + HEART_DELAY_MAX_MS);
  });
});
