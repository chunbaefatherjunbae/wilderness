// World <-> screen mapping in one place (ART_GUIDE A02). Renderer-agnostic: a Phaser renderer would reuse it.
import { WORLD } from '../world/world.js';

export type View = {
  /** CSS px per world unit. */
  zoom: number;
  /** Backing-store px per world unit (integer: each art pixel covers whole backing pixels). */
  ppu: number;
  backingWidth: number;
  backingHeight: number;
  /** Visible world size in world units. */
  worldWidth: number;
  worldHeight: number
};
/**
 * Crisp pixel art without rendering at full device resolution: the backing store is scaled so that one
 * backing px is exactly k = round(dpr) device px (CSS `image-rendering: pixelated` does the integer
 * upscale), and one world px is an integer number (ppu) of backing px. Cost ~ CSS pixel count, not device.
 * targetZoom is the desired CSS px per world unit; the result is the nearest crisp zoom (>= 1 ppu).
 */
export function viewFor(cssWidth: number, cssHeight: number, dpr: number, targetZoom: number): View {
  const ratio = dpr > 0 && Number.isFinite(dpr) ? dpr : 1;
  const k = Math.max(1, Math.round(ratio));
  const ppu = Math.max(1, Math.round(targetZoom * ratio / k));
  const zoom = ppu * k / ratio;
  return { zoom, ppu, backingWidth: Math.max(1, Math.round(cssWidth * ratio / k)), backingHeight: Math.max(1, Math.round(cssHeight * ratio / k)), worldWidth: cssWidth / zoom, worldHeight: cssHeight / zoom };
}
/** Camera-centred target zoom candidates (P0-11 compares on devices; character sprite is 36 world px tall). */
// Option A art is drawn at 1 art px per world unit: the camera shows it at 2× (2.4× on taller screens).
export const targetZoom = (cssHeight: number) => cssHeight < 400 ? 2 : 2.4;
/** Top-left of the camera in world units: follows the player, clamped to the world, snapped to whole backing px. */
export function cameraOrigin(view: View, x: number, y: number) {
  const snap = (v: number, size: number) => Math.round(Math.max(0, Math.min(WORLD - size, v - size / 2)) * view.ppu) / view.ppu;
  return { x: snap(x, view.worldWidth), y: snap(y, view.worldHeight) };
}
/** World point -> CSS px within the canvas (for DOM overlays such as the target label). */
export const toScreen = (view: View, origin: { x: number; y: number }, x: number, y: number) => ({ x: (x - origin.x) * view.zoom, y: (y - origin.y) * view.zoom });
