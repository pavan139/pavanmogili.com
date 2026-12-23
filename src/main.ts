/**
 * Entry. The page is complete before this runs: it adds the switches in the bar, the search,
 * and the 3D wall (src/wall), which is fetched only after the text has been painted.
 *
 * Markers for tests: html.js, html.is-solid (the wall is drawn), html.is-flat (still pictures),
 * html.is-late (pictures until the 3D arrives).
 */
import './page/page.css';
import { device } from './device';
import type { Wall } from './wall/page';

const html = document.documentElement;
html.classList.add('js');
let wall: Wall | null = null;

/** A switch in the bar: the system's setting first, then whatever the visitor says. */
function choice(el: HTMLButtonElement | null, query: string, words: [string, string], names: [string, string], set: (on: boolean, chosen: boolean) => void): void {
  const system = matchMedia(query);
  let on = system.matches;
  let chosen = false;
  const apply = () => {
    // it names what a press will bring
    if (el) [el.textContent, el.ariaLabel] = [words[on ? 1 : 0], names[on ? 1 : 0]];
    set(on, chosen);
  };
  system.addEventListener('change', () => {
    if (chosen) return;
    on = system.matches;
    apply();
  });
  el?.addEventListener('click', () => {
    chosen = true;
    on = !on;
    apply();
  });
  apply();
}

const lights = document.querySelector<HTMLButtonElement>('[data-lights]');
if (lights) lights.hidden = false;
choice(lights, '(prefers-color-scheme: dark)', ['Night', 'Day'], ['Night colors', 'Day colors'], (night, chosen) => {
  html.dataset.theme = night ? 'night' : 'day';
  wall?.theme();
  if (!chosen) return;
  // the browser's own bar follows the wall
  const color = getComputedStyle(html).getPropertyValue('--wall').trim();
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) meta.content = color;
});

// (shown once there is something that moves)
const motion = document.querySelector<HTMLButtonElement>('[data-motion-switch]');
let still = false;
choice(motion, '(prefers-reduced-motion: reduce)', ['Pause', 'Play'], ['Pause all motion', 'Play all motion'], (less) => {
  still = less;
  html.dataset.motion = less ? 'still' : 'on';
  wall?.setCalm(less);
});

// Off on every visit until somebody asks for it (and only shown when there is something to hear)
const sound = document.querySelector<HTMLButtonElement>('[data-sound]');
let loud = false;
sound?.addEventListener('click', () => {
  loud = !loud;
  sound.textContent = loud ? 'Mute' : 'Sound';
  sound.ariaLabel = loud ? 'Mute all sound' : 'Turn sound on';
  wall?.setSound(loud);
});

// The wall. The first paint belongs to the words: nothing 3D is fetched until the browser has
// drawn the page once. (A hidden tab draws nothing, so there is nothing to wait for.)
const painted = new Promise<void>((done) => {
  if (document.visibilityState === 'hidden') done();
  else requestAnimationFrame(() => setTimeout(done, 0));
});
/** Shows the still pictures. The reason is kept on the page, for whoever wonders. */
const flat = (why: string) => {
  html.dataset.flat = why;
  html.classList.add('is-flat');
};
const canvas = document.querySelector<HTMLCanvasElement>('[data-wall]');
const { quality, pinned, why } = device();
/** seconds without the first instrument, after which its picture is shown until it is there */
const LATE = 6;
if (canvas && quality) {
  setTimeout(() => {
    if (!document.querySelector('.is-built')) html.classList.add('is-late');
  }, LATE * 1000);
  // (from then on the visitor's own colors count, and a drawing would not follow them)
  matchMedia('(forced-colors: active)').addEventListener('change', (e) => e.matches && giveUp('forced-colors'));
  painted
    .then(() => Promise.all([import('./wall/page'), document.fonts.ready]))
    .then(async ([m]) => {
      canvas.hidden = false;
      wall = new m.Wall({ canvas, root: canvas.parentElement!, quality, calm: still, adapt: !pinned, giveUp });
      canvas.addEventListener('webglcontextlost', () => giveUp('context-lost'), { once: true });
      await wall.start();
      if (html.classList.contains('is-flat')) return;
      if (motion) motion.hidden = false;
      if (sound && 'AudioContext' in window) sound.hidden = false;
      if (pinned) Object.assign(window, { wall }); // for the tests
    })
    .catch((err) => {
      // a stale tab after a deploy, or a driver that refuses a shader: the flat page
      console.warn('[site] the page could not be drawn in 3D', err);
      giveUp('failed');
    });
} else flat(why);

/** Back to still pictures, for good: the graphics hardware is too slow, or gave up. */
function giveUp(why: string): void {
  wall?.end();
  wall = null;
  if (canvas) canvas.hidden = true;
  if (motion) motion.hidden = true;
  if (sound) sound.hidden = true;
  html.classList.remove('is-solid');
  flat(why);
}

// The search loads on first use (or with the wall of tiles under it)
const input = document.querySelector<HTMLInputElement>('#ask-input');
const form = document.querySelector<HTMLFormElement>('[data-ask-form]');
if (input && form) {
  for (const el of [input, form.querySelector('button')!, ...document.querySelectorAll<HTMLButtonElement>('[data-ask]')]) el.disabled = false;
  let search: Promise<typeof import('./page/search/ui')> | null = null;
  const load = async () => {
    try {
      return await (search ??= import('./page/search/ui'));
    } catch (err) {
      // no connection, or a tab from before a deploy: say so, and fetch it again the next time
      search = null;
      console.warn('[site] the search could not be loaded', err);
      const out = document.querySelector<HTMLElement>('[data-ask-results]');
      if (out) out.innerHTML = `<p class="answer-refusal">${out.dataset.failed}</p>`;
      return null;
    }
  };
  input.addEventListener('focus', () => void load(), { once: true });
  // the wall of tiles under the field follows every letter
  input.addEventListener('input', () => void load().then((m) => m?.follow(input.value)));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    // (on a phone the keyboard makes room for the answer)
    if (matchMedia('(pointer: coarse)').matches) input.blur();
    void load().then((m) => m?.run(input.value));
  });
  document.addEventListener('click', (e) => {
    const example = (e.target as HTMLElement).closest<HTMLElement>('[data-ask]');
    if (!example) return;
    input.value = example.dataset.ask ?? '';
    void load().then((m) => m?.run(input.value));
  });
}
