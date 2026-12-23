/**
 * Entry. The page is complete before this runs: it adds the two switches in the bar, the search,
 * and the 3D wall (src/wall), which is fetched only after the text has been painted.
 *
 * Markers for tests: html.js, html.is-solid (the wall is drawn), html.is-flat (still pictures).
 */
import './page/page.css';
import { device } from './device';
import type { Wall } from './wall/page';

const html = document.documentElement;
html.classList.add('js');
let wall: Wall | null = null;

/** A switch in the bar: the system's setting first, then whatever the visitor says. */
function choice(el: HTMLButtonElement | null, query: string, words: [string, string], set: (on: boolean, chosen: boolean) => void): void {
  const system = matchMedia(query);
  let on = system.matches;
  let chosen = false;
  const apply = () => {
    // it names what a press will bring
    if (el) el.textContent = words[on ? 1 : 0];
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
choice(lights, '(prefers-color-scheme: dark)', ['Night', 'Day'], (night, chosen) => {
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
choice(motion, '(prefers-reduced-motion: reduce)', ['Still', 'Motion'], (less) => {
  still = less;
  html.dataset.motion = less ? 'still' : 'on';
  wall?.setCalm(less);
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
if (canvas && quality) {
  painted
    .then(() => Promise.all([import('./wall/page'), document.fonts.ready]))
    .then(async ([m]) => {
      canvas.hidden = false;
      wall = new m.Wall({ canvas, root: canvas.parentElement!, quality, calm: still, adapt: !pinned, giveUp });
      canvas.addEventListener('webglcontextlost', () => giveUp('context-lost'), { once: true });
      await wall.start();
      if (motion && !html.classList.contains('is-flat')) motion.hidden = false;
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
  html.classList.remove('is-solid');
  flat(why);
}

// The search loads on first use (or with the wall of tiles under it)
const input = document.querySelector<HTMLInputElement>('#ask-input');
const form = document.querySelector<HTMLFormElement>('[data-ask-form]');
if (input && form) {
  input.disabled = false;
  form.querySelector('button')!.disabled = false;
  let search: Promise<typeof import('./page/search/ui')> | null = null;
  const load = () => (search ??= import('./page/search/ui'));
  input.addEventListener('focus', () => void load(), { once: true });
  // the wall of tiles under the field follows every letter
  input.addEventListener('input', () => void load().then((m) => m.follow(input.value)));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    void load().then((m) => m.run(input.value));
  });
  document.addEventListener('click', (e) => {
    const example = (e.target as HTMLElement).closest<HTMLElement>('[data-ask]');
    if (!example) return;
    input.value = example.dataset.ask ?? '';
    void load().then((m) => m.run(input.value));
  });
}
