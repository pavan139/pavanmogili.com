/**
 * Build config. The static-HTML plugin renders the page; the bundle report feeds the budgets
 * in scripts/postbuild.mjs.
 */
import { defineConfig, type Plugin, type ViteDevServer } from 'vite';
import { bundleReport } from './scripts/bundle-report.mjs';
import * as render from './src/page/render';

/** Renders src/content.ts into the static HTML (the page, its metadata, 404). */
function staticContent(): Plugin {
  let server: ViteDevServer | undefined;
  const load = async (): Promise<typeof render> =>
    server ? ((await server.ssrLoadModule('/src/page/render.ts')) as typeof render) : render;
  return {
    name: 'static-content',
    configureServer(s) {
      server = s;
    },
    transformIndexHtml: {
      order: 'pre',
      async handler(html) {
        const r = await load();
        return html.replace('<!--@meta-->', r.renderMeta()).replace('<!--@body-->', r.renderBody());
      },
    },
    async generateBundle() {
      const r = await load();
      this.emitFile({ type: 'asset', fileName: '404.html', source: r.render404() });
    },
  };
}

// cross-origin isolation (precise timers); safe: no third-party requests
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

/**
 * The 3D engine is needed on nearly every visit, but the page would ask for it only once its own
 * script has arrived and run. So the page announces it, for the browser to fetch when it has
 * nothing better to do. (Not as a `modulepreload`: that is also read at once, and on a slow
 * processor the words would wait for it.)
 */
function announceEngine(): Plugin {
  return {
    name: 'announce-engine',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, { bundle }) {
        const engine = Object.values(bundle ?? {}).find((c) => c.type === 'chunk' && c.facadeModuleId?.endsWith('/src/wall/page.ts'));
        if (!engine) throw new Error('[announce-engine] src/wall/page.ts has no file of its own any more');
        return [{ tag: 'link', attrs: { rel: 'preload', as: 'script', href: `./${engine.fileName}`, fetchpriority: 'low', crossorigin: true }, injectTo: 'head' }];
      },
    },
  };
}

/** Shaders are sent as they are written: without their comments and margins they are half as long. */
function shorterShaders(): Plugin {
  return {
    name: 'shorter-shaders',
    apply: 'build',
    enforce: 'pre',
    transform(code, id) {
      if (!code.includes('/* glsl */ `') || !id.endsWith('.ts')) return null;
      const short = (_: string, body: string) =>
        `\`${body
          .replace(/\/\*[^]*?\*\//g, '')
          .replace(/\/\/.*$/gm, '')
          .replace(/^\s+|[ \t]+$/gm, '')}\``;
      return { code: code.replace(/\/\* glsl \*\/ `([^`]*)`/g, short), map: null };
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [staticContent(), shorterShaders(), announceEngine(), bundleReport()],
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    chunkSizeWarningLimit: 2600,
  },
  // HMR=off keeps a page from reloading while its picture is taken (bench/shoot.mjs)
  server: { host: '127.0.0.1', port: 5174, headers: isolation, hmr: process.env.HMR === 'off' ? false : undefined },
  preview: { host: '127.0.0.1', port: 4174, headers: isolation },
});
