/**
 * Entry. The page is complete before this runs: it adds the switches in the bar, the search,
 * and the 3D wall (src/wall), which is fetched only after the text has been painted.
 *
 * Markers for tests: html.js, html.is-solid (the wall is drawn), html.is-flat (still pictures).
 */
import './page/page.css';
import { device } from './device';
import { modelFiles } from './lm/files';
import type { Wall } from './wall/page';

const html = document.documentElement;
html.classList.add('js');
let wall: Wall | null = null;

/** A switch in the bar: what `query` says first, then whatever the visitor says. */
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
// (black steel for everybody, until somebody turns the lights up)
choice(lights, 'all', ['Night', 'Day'], ['Night colors', 'Day colors'], (night, chosen) => {
  html.dataset.theme = night ? 'night' : 'day';
  wall?.theme();
  if (!chosen) return;
  // the browser's own bar follows the wall
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = getComputedStyle(html).getPropertyValue('--wall').trim();
});

// (shown once there is something that moves)
const motion = document.querySelector<HTMLButtonElement>('[data-motion-switch]');
const offer = document.querySelector<HTMLElement>('[data-offer]');
let still = false;
choice(motion, '(prefers-reduced-motion: reduce)', ['Pause', 'Play'], ['Pause all motion', 'Play all motion'], (less) => {
  still = less;
  html.dataset.motion = less ? 'still' : 'on';
  // (where nothing moves there is nothing to hear)
  if (offer && less) offer.hidden = true;
  wall?.setCalm(less);
});

// Off on every visit until somebody asks for it (and only shown when there is something to hear)
const sound = document.querySelector<HTMLButtonElement>('[data-sound]');
let loud = false;
function setLoud(on: boolean): void {
  loud = on;
  html.toggleAttribute('data-loud', on);
  if (sound) [sound.textContent, sound.ariaLabel] = on ? ['Mute', 'Mute all sound'] : ['Sound', 'Turn sound on'];
}
sound?.addEventListener('click', () => {
  setLoud(!loud);
  wall?.setSound(loud);
  if (loud) answer(true);
});

// Once in each visit a sign comes down and asks (src/wall/rigs/offer.ts)
offer?.querySelector('[data-offer-yes]')?.addEventListener('click', () => !loud && sound?.click());
offer?.addEventListener('gone', () => {
  const pressed = offer.contains(document.activeElement);
  offer.hidden = true;
  // (whoever answered with the keyboard goes on from here, not from the top of the page)
  if (pressed) document.querySelector<HTMLElement>('#main')?.focus({ preventScroll: true });
  // (once the picture is drawn in which it left)
  setTimeout(() => wall?.remove(offer));
});
/** Answers it for the visitor. A sign whose file has not come yet is called back. */
function answer(yes: boolean): void {
  if (!offer || offer.hidden) return;
  if (offer.classList.contains('is-built')) return offer.querySelector<HTMLButtonElement>(yes ? '[data-offer-yes]' : '[data-offer-no]')?.click();
  offer.hidden = true;
  wall?.remove(offer);
}
addEventListener('keydown', (e) => e.key === 'Escape' && answer(false));
// Whoever goes on with something else has answered too: with a press, by reading on, or with the keyboard.
const CONTROL = 'a, button, input, summary';
addEventListener(
  'pointerdown',
  (e) => {
    const on = e.target as Element;
    // (but not a finger that has only touched the page while the sign was still on its way down)
    if (!on.closest('[data-offer], [data-sound]') && (offer?.style.pointerEvents || on.closest(CONTROL))) answer(false);
  },
  { passive: true },
);
addEventListener('scroll', () => scrollY > innerHeight && answer(false), { passive: true });
addEventListener('focusin', (e) => {
  const on = (e.target as Element).closest(CONTROL);
  if (on?.closest('main') && !on.closest('[data-offer]')) answer(false);
});
function ask(): void {
  if (!offer || !wall || loud || still || sound?.hidden !== false) return;
  // (not to somebody who is already reading on or at one of the page's keys, nor where there is no room for it)
  if (scrollY > innerHeight * 0.3 || innerHeight < 560 || document.activeElement?.closest(CONTROL)?.closest('main')) return;
  try {
    if (sessionStorage.getItem('asked')) return;
    sessionStorage.setItem('asked', 'yes');
  } catch {
    // (a browser that keeps nothing is asked every time)
  }
  offer.hidden = false;
  wall.add(offer, 'offer');
  wall.expectSound();
}

// On a phone the open test case would fill two windows with words: there it opens when it is asked for
const example = document.querySelector<HTMLDetailsElement>('#plandesk-demo details');
if (example && innerWidth < 640 && location.hash !== '#plandesk-demo') {
  example.open = false;
  document.querySelector('[href="#plandesk-demo"]')?.addEventListener('click', () => (example.open = true));
}

// The wall. The first paint belongs to the words: nothing 3D is fetched until the browser has
// drawn the page once. (A hidden tab draws nothing, so there is nothing to wait for.)
const painted = new Promise<void>((done) => {
  if (document.visibilityState === 'hidden') done();
  else requestAnimationFrame(() => setTimeout(done, 0));
});
const canvas = document.querySelector<HTMLCanvasElement>('[data-wall]');
if (canvas)
  painted
    .then(() => solid(canvas))
    .catch((err) => {
      // a stale tab after a deploy, or a driver that refuses a shader: the flat page
      console.warn('[site] the page could not be drawn in 3D', err);
      giveUp((err as { why?: string }).why ?? 'failed');
    });

async function solid(canvas: HTMLCanvasElement): Promise<void> {
  const { quality, pinned, why } = device(canvas);
  if (!quality) return giveUp(why);
  // (from now on the visitor's own colors count, and a drawing would not follow them)
  matchMedia('(forced-colors: active)').addEventListener('change', (e) => e.matches && giveUp('forced-colors'));
  sketch();
  // (a file that never comes: pictures are better than empty places. A tab in the background waits)
  let left = PATIENCE;
  if (!pinned) late = window.setInterval(() => !document.hidden && --left <= 0 && giveUp('too-late'), 1000);
  // (the page asks for this file by itself, see vite.config.ts, so it is already on its way)
  const { Wall, ahead } = await import('./wall/page');
  if (scrollY < innerHeight) {
    // what the first instrument needs, while the shaders are being translated
    ahead('model');
    void modelFiles().catch(() => {});
  }
  await document.fonts.ready;
  if (html.classList.contains('is-flat')) return;
  canvas.hidden = false;
  wall = new Wall({ canvas, root: canvas.parentElement!, quality, calm: still, adapt: !pinned, giveUp, silent: () => setLoud(false) });
  canvas.addEventListener('webglcontextlost', () => wall && giveUp('context-lost'));
  await wall.start();
  clearInterval(late);
  if (html.classList.contains('is-flat')) return;
  if (motion) motion.hidden = false;
  if (sound && 'AudioContext' in window) sound.hidden = false;
  if (pinned) Object.assign(window, { wall }); // for the tests
  // once the page has been seen as it is, with its first instrument
  if (pinned && !/[?&]ask\b/.test(location.search)) return;
  const soon = () => (scrollY < innerHeight && document.querySelector('[data-sketch]:not(.is-built, .is-failed)') ? setTimeout(soon, 200) : ask());
  setTimeout(soon, 800);
}

/** seconds in which somebody looks at the page and nothing is drawn yet: after this many, it stays flat */
const PATIENCE = 20;
let late = 0;
/** ms after which a slow line or a slow machine gets a small picture of the first instrument */
const LATE = 900;
/** A picture stands in for the first instrument until it is there itself (see .sketch in page.css). */
function sketch(): void {
  const slot = document.querySelector<HTMLElement>('[data-sketch]');
  const over = () => !slot || slot.classList.contains('is-built') || html.classList.contains('is-flat');
  const look = () => {
    // (whoever comes in further down does not need it yet)
    const at = slot?.getBoundingClientRect();
    if (at && !over() && (at.top > innerHeight * 0.8 || at.bottom < 0)) return;
    removeEventListener('scroll', look);
    if (over()) return;
    const img = new Image();
    img.className = 'still sketch';
    img.alt = '';
    img.src = `./stills/${slot!.dataset.sketch}${innerWidth < 640 ? '-phone' : ''}-small.webp`;
    img.addEventListener('animationend', () => slot!.classList.contains('is-built') && img.remove());
    img.decode().then(() => over() || slot!.prepend(img), () => {});
  };
  setTimeout(() => {
    addEventListener('scroll', look, { passive: true });
    look();
  }, Math.max(0, LATE - performance.now()));
}

/** Still pictures, for good: there is no graphics hardware, or it is too slow, or it gave up. */
function giveUp(why: string): void {
  clearInterval(late);
  const was = wall;
  wall = null;
  was?.end();
  if (canvas) canvas.hidden = true;
  if (motion) motion.hidden = true;
  if (sound) sound.hidden = true;
  setLoud(false);
  if (offer) offer.hidden = true;
  html.classList.remove('is-solid');
  // (the reason is kept on the page, for whoever wonders)
  html.dataset.flat = why;
  html.classList.add('is-flat');
  // (the small picture makes way for the large one, once that is there)
  const small = document.querySelector('.sketch');
  const away = () => small?.remove();
  small?.parentElement!.querySelector<HTMLImageElement>('.still:not(.sketch)')!.decode().then(away, away);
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
