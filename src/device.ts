/**
 * Decides, before anything 3D is fetched, whether this browser draws the page in 3D and how
 * finely. It needs WebGL 2 on graphics hardware. Without that, or without JavaScript, the page
 * is flat and shows still pictures of the instruments.
 *
 *   ?wall=low | mid | high   pin the quality (and accept a software renderer, for the tests)
 *   ?wall=off                the flat page
 */
import type { Quality } from './wall/stage';

export interface Device {
  /** null: draw the flat page */
  quality: Quality | null;
  /** the quality was asked for in the address, so it is not adjusted */
  pinned: boolean;
  why: string;
}

/** What the page asks of a canvas. (A canvas answers the first one who asks, for good. It is only
    ever handed finished pictures: see Gl.screen.) */
const ASKED: WebGLContextAttributes = { antialias: false, alpha: true, depth: false, stencil: false, powerPreference: 'high-performance' };
export const contextOf = (canvas: HTMLCanvasElement): WebGL2RenderingContext | null => canvas.getContext('webgl2', ASKED);

const SOFTWARE = /swiftshader|llvmpipe|softpipe|lavapipe|software|microsoft basic render|\bwarp\b/i;

/** What draws WebGL 2 here, or null when nothing does. */
function graphics(canvas: HTMLCanvasElement): string | null {
  try {
    const gl = contextOf(canvas);
    if (!gl) return null;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    // the solids need a float render target
    const able = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    return able ? name : null;
  } catch {
    return null;
  }
}

/** A first guess; the wall corrects it from measured frame times (src/wall/pace.ts). */
function guess(name: string): Quality {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const cores = nav.hardwareConcurrency || 4;
  const memory = nav.deviceMemory ?? 4;
  if (matchMedia('(pointer: coarse)').matches) return /apple/i.test(name) || (memory >= 6 && cores >= 8) ? 'mid' : 'low';
  if (/apple m|nvidia|geforce|rtx|radeon (?:rx|pro)|arc\b/i.test(name)) return 'high';
  // (Safari calls every one "Apple GPU")
  if (/apple gpu/i.test(name) && cores >= 8) return 'high';
  return 'mid';
}

/** (`canvas` is the one that will be drawn on: starting up a second one would cost time) */
export function device(canvas: HTMLCanvasElement): Device {
  const asked = new URLSearchParams(location.search).get('wall');
  if (asked === 'off') return { quality: null, pinned: true, why: 'asked' };
  // colors the visitor has chosen for everything: a drawing would not follow them
  if (matchMedia('(forced-colors: active)').matches) return { quality: null, pinned: false, why: 'forced-colors' };
  const name = graphics(canvas);
  if (name === null) return { quality: null, pinned: false, why: 'no-webgl2' };
  if (asked === 'low' || asked === 'mid' || asked === 'high') return { quality: asked, pinned: true, why: 'asked' };
  if (SOFTWARE.test(name)) {
    // (its memory is wanted back)
    contextOf(canvas)?.getExtension('WEBGL_lose_context')?.loseContext();
    return { quality: null, pinned: false, why: 'software-gl' };
  }
  return { quality: guess(name), pinned: false, why: '' };
}
