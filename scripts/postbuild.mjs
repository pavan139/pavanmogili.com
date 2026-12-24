#!/usr/bin/env node
/**
 * Runs after `vite build` (part of `npm run build`): byte budgets from tests/budgets.json,
 * then the content lint (banned copy, emoji, truth rules, JSON-LD, anchors, CSP hazards).
 * Fails the build on any error, so nothing over budget or off-brief can be deployed.
 *
 *   node scripts/postbuild.mjs [--json]
 *
 * Groups (Brotli KB):
 *   html, css, preloadedFonts, firstPaint (the three together), entryJs (the entry chunk and
 *   its static imports), wallJs (src/wall/page.ts and what it pulls in beyond the entry: the
 *   3D engine), rigJs (each instrument in src/wall/rigs, beyond the engine), rigsJs (all of
 *   them together), lmData (the language model on the first screen), searchJs, otherChunk
 *   (each other lazy chunk), still (each still picture) and stills (all of them, which only a
 *   browser without 3D fetches).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { brotliCompressSync, constants as zc } from 'node:zlib';
import { lintContent } from '../tests/lint/content.mjs';

const DIST = 'dist';
const budgets = JSON.parse(readFileSync('tests/budgets.json', 'utf8'));
const pending = budgets.pending ?? {};
const KB = 1024;

const files = [];
(function walk(d) {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else files.push(relative(DIST, p));
  }
})(DIST);

const PRECOMPRESSED = /\.(woff2|webp|avif|jpe?g|png|gif|ktx2|mp4|webm|zip|gz|br)$/i;
const brCache = new Map();
/** Bytes as served: Brotli for text, as-is for formats that are already compressed. */
const br = (f) => {
  if (!brCache.has(f)) {
    const b = readFileSync(join(DIST, f));
    brCache.set(f, PRECOMPRESSED.test(f) ? b.length : brotliCompressSync(b, { params: { [zc.BROTLI_PARAM_QUALITY]: 9 } }).length);
  }
  return brCache.get(f);
};
const sum = (list) => list.reduce((a, f) => a + br(f), 0);

const html = readFileSync(join(DIST, 'index.html'), 'utf8');
const attr = (tag, name) => (tag.match(new RegExp(`\\s${name}="([^"]*)"`)) ?? [])[1];
const rel = (href) => href.replace(/^\.?\//, '');
const css = [...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/g)].map((m) => rel(attr(m[0], 'href')));
const fonts = [...html.matchAll(/<link\b[^>]*rel="preload"[^>]*as="font"[^>]*>/g)].map((m) => rel(attr(m[0], 'href')));

// module graph from the bundle report written by vite.config.ts
const report = JSON.parse(readFileSync('.build/bundle-report.json', 'utf8'));
const byFile = new Map(report.chunks.map((c) => [c.file, c]));
const closure = (start) => {
  const seen = new Set();
  const visit = (f) => {
    if (seen.has(f) || !byFile.has(f)) return;
    seen.add(f);
    for (const i of byFile.get(f).imports) visit(i);
  };
  start.forEach(visit);
  return seen;
};
const entry = closure(report.chunks.filter((c) => c.isEntry).map((c) => c.file));
const facade = (path) => report.chunks.find((c) => c.facade === path);
const lazy = (path, less = entry) => {
  const c = facade(path);
  return c ? [...closure([c.file])].filter((f) => !less.has(f)) : [];
};
const wall = lazy('src/wall/page.ts');
const engine = new Set([...entry, ...wall]);
const RIG = /^src\/wall\/rigs\/([\w-]+)\.ts$/;
const rigs = report.chunks
  .filter((c) => RIG.test(c.facade ?? ''))
  .map((c) => ({ name: RIG.exec(c.facade)[1], files: lazy(c.facade, engine) }))
  .sort((a, b) => a.name.localeCompare(b.name));
const allRigs = [...new Set(rigs.flatMap((r) => r.files))];
const search = lazy('src/page/search/ui.ts', new Set([...engine, ...allRigs]));
const named = new Set([...engine, ...allRigs, ...search]);
const others = report.chunks.filter((c) => !named.has(c.file)).map((c) => c.file);
const lm = files.filter((f) => /site-lm[^/]*\.bin$/.test(f));
const recordings = files.filter((f) => /recordings[^/]*\.bin$/.test(f));
const stills = files.filter((f) => /^stills\//.test(f));

const rows = [];
const problems = [];
const check = (key, label, list, value = sum(list)) => {
  const limit = budgets[key];
  // a group that has lost its files would pass whatever they weigh
  if (!list.length) problems.push(`${label}: no file found`);
  const over = limit !== undefined && value > limit * KB;
  const status = !over ? 'ok' : pending[key] ? 'PENDING' : 'OVER';
  rows.push({ key, label, kb: value / KB, limit, status, files: list });
  if (over && !pending[key]) problems.push(`${label}: ${(value / KB).toFixed(1)} KB > ${limit} KB`);
  if (over && pending[key]) console.log(`budget pending: ${label} ${(value / KB).toFixed(1)} KB > ${limit} KB (${pending[key]})`);
};

check('html', 'HTML (index.html)', ['index.html']);
check('css', 'CSS', css);
check('preloadedFonts', 'preloaded fonts', fonts);
check('firstPaint', 'first paint (HTML + CSS + fonts)', ['index.html', ...css, ...fonts]);
check('entryJs', 'entry JS', [...entry]);
check('wallJs', '3D engine (src/wall/page.ts closure)', wall);
for (const r of rigs) check('rigJs', `instrument ${r.name}`, r.files);
check('rigsJs', `all ${rigs.length} instruments`, allRigs);
check('lmData', 'language model weights', lm);
check('soundData', 'recordings (fetched with the sign that offers sound)', recordings);
check('searchJs', 'search JS', search);
for (const f of others) check('otherChunk', `lazy chunk ${f}`, [f]);
for (const f of stills) check('still', `still picture ${f}`, [f]);
check('stills', `all ${stills.length} still pictures`, stills);
const distBytes = files.reduce((a, f) => a + statSync(join(DIST, f)).size, 0);
if (files.length > budgets.distFiles) problems.push(`dist/ has ${files.length} files > ${budgets.distFiles}`);
if (distBytes > budgets.distMB * KB * KB) problems.push(`dist/ is ${(distBytes / KB / KB).toFixed(2)} MB > ${budgets.distMB} MB`);

if (process.argv.includes('--json')) console.log(JSON.stringify({ rows, files: files.length, distBytes }, null, 2));
else {
  console.log(`budgets (KB, Brotli as served)   dist/: ${files.length} files, ${(distBytes / KB / KB).toFixed(2)} MB`);
  // (one line for each group with many members: the largest)
  const most = new Map();
  for (const r of rows) if (!(most.get(r.key)?.kb >= r.kb)) most.set(r.key, r);
  for (const r of rows) {
    if (r.status === 'ok' && most.get(r.key) !== r) continue;
    console.log(`  ${r.status.padEnd(7)} ${r.label.padEnd(46)} ${r.kb.toFixed(1).padStart(8)} / ${String(r.limit ?? '-').padStart(5)}`);
  }
}

const { errors, warnings } = await lintContent({ dist: DIST });
for (const w of warnings) console.log(`  warn  ${w}`);
for (const e of errors) console.log(`  FAIL  ${e}`);
problems.push(...errors);

if (problems.length) {
  console.error(`postbuild: ${problems.length} problem(s)`);
  process.exit(1);
}
console.log(`postbuild: budgets and content OK${warnings.length ? ` (${warnings.length} warnings)` : ''}`);
