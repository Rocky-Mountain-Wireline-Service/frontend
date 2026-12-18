/// <reference types="vite-ssg" />
import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig(({ mode }) => {
  // Vite exposes .env to client code as `import.meta.env`, but the SSG hooks
  // below run in plain Node, where only `process.env` exists. Without this the
  // build-time Sanity queries silently find no credentials and prerender zero
  // service pages.
  Object.assign(process.env, loadEnv(mode, process.cwd(), 'VITE_'));

  // Netlify sets URL to the site's primary address: the *.netlify.app name
  // until a custom domain is attached, the domain afterwards. Following it
  // keeps canonicals, og:url and the sitemap pointing at wherever this build
  // is actually served, with no variable to remember to change at launch.
  process.env.VITE_SITE_URL ||= process.env.URL || 'https://rmws.com';

  return {
    plugins: [vue(), tailwindcss()],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    ssgOptions: {
      script: 'async',
      // No HTML minifying: it trims whitespace inside text, which then no longer
      // matches what Vue renders, and each difference is patched on hydration.
      formatting: 'none',
      // Critical CSS (via `beasties`, picked up automatically when installed):
      // the rules each page uses are inlined in its <head>, and the full
      // stylesheets move to the end of <body>, so the page paints without
      // waiting on them. PageSpeed measured ~420ms of render-blocking CSS.
      // Font preloading is off: it preloaded all eleven subsets (Cyrillic,
      // Greek, Vietnamese…) the site never shows. The @font-face rules are
      // still inlined, so the browser finds the two fonts it needs at once.
      // The theme switch's rules are always kept: the built page has no
      // data-theme (a script in index.html sets it from the visitor's choice),
      // so they matched nothing and someone who picked the opposite of their
      // system setting saw the wrong colors until the stylesheet arrived.
      beastiesOptions: { preloadFonts: false, allowRules: [/data-theme/] },
      // One page at a time. vite-ssg renders 20 at once through one shared
      // beasties instance, and pages processed side by side lost most of
      // their own rules (the contact page kept the header and footer CSS but
      // not its hero or form). Fifteen pages; the cost is a few seconds.
      concurrency: 1,
      // Routes come from the CMS, not the file system: service detail pages
      // only exist because a `servicePage` document does.
      includedRoutes: async (paths: string[]) => {
        const { getPrerenderRoutes } = await import('./build/prerender');
        return getPrerenderRoutes(paths);
      },
      onFinished: async () => {
        const { writeSitemap } = await import('./build/prerender');
        await writeSitemap();
      },
    },
  };
});
