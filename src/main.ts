/**
 * Entry. The page is complete before this runs: it adds the lights, the search, and the 3D
 * wall (src/wall), which is fetched only after the text has been painted.
 *
 * Markers for tests: html.js, html.is-solid (the wall is drawn), html.is-flat (still pictures).
 */
import './page/page.css';
import { device } from './device';
import type { Wall } from './wall/page';

const html = document.documentElement;
html.classList.add('js');
let wall: Wall | null = null;

// the lights: the system's setting first, then whatever the switch says
const lights = document.querySelector<HTMLButtonElement>('[data-lights]');
const dark = matchMedia('(prefers-color-scheme: dark)');
let chosen = false;
function setLights(night: boolean): void {
  html.dataset.theme = night ? 'night' : 'day';
  if (lights) lights.textContent = night ? 'Day' : 'Night';
  wall?.theme();
}
setLights(dark.matches);
dark.addEventListener('change', () => chosen || setLights(dark.matches));
if (lights) {
  lights.hidden = false;
  lights.addEventListener('click', () => {
    chosen = true;
    setLights(html.dataset.theme !== 'night');
  });
}

// The wall. The first paint belongs to the words: nothing 3D is fetched until the browser has
// drawn the page once. (A hidden tab draws nothing, so there is nothing to wait for.)
const painted = new Promise<void>((done) => {
  if (document.visibilityState === 'hidden') done();
  else requestAnimationFrame(() => setTimeout(done, 0));
});
const flat = () => html.classList.add('is-flat');
const canvas = document.querySelector<HTMLCanvasElement>('[data-wall]');
const { quality, pinned, why } = device();
if (canvas && quality) {
  const less = matchMedia('(prefers-reduced-motion: reduce)');
  painted
    .then(() => Promise.all([import('./wall/page'), document.fonts.ready]))
    .then(async ([m]) => {
      canvas.hidden = false;
      wall = new m.Wall({ canvas, root: canvas.parentElement!, quality, calm: less.matches, adapt: !pinned, tooSlow: giveUp });
      less.addEventListener('change', () => wall?.setCalm(less.matches));
      canvas.addEventListener('webglcontextlost', giveUp, { once: true });
      await wall.start();
      if (pinned) Object.assign(window, { wall }); // for the tests
    })
    .catch((err) => {
      // a stale tab after a deploy, or a driver that refuses a shader: the flat page
      console.warn('[site] the page could not be drawn in 3D', err);
      giveUp();
    });
} else {
  html.dataset.flat = why;
  flat();
}
function giveUp(): void {
  wall?.end();
  wall = null;
  if (canvas) canvas.hidden = true;
  html.classList.remove('is-solid');
  flat();
}

// The search loads on first use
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
