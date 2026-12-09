import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import vercel from '@astrojs/vercel';
import tailwindcss from '@tailwindcss/vite';

/**
 * Ensures React 19 dev pre-bundling always uses development jsxDEV runtime in `astro dev`.
 */
function react19DevRuntimeFixPlugin() {
  return {
    name: 'otp-radar-react19-dev-fix',
    config(_config, { command }) {
      if (command === 'serve') {
        return {
          define: {
            'process.env.NODE_ENV': JSON.stringify('development'),
          },
          optimizeDeps: {
            esbuildOptions: {
              define: {
                'process.env.NODE_ENV': JSON.stringify('development'),
              },
            },
          },
        };
      }
    },
  };
}

const siteUrl =
  process.env.PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : 'https://otp-radar.vercel.app');

export default defineConfig({
  site: siteUrl,
  output: 'static',
  adapter: vercel(),
  integrations: [react(), sitemap()],
  vite: {
    ssr: {
      // Bundle server runtime deps directly into the serverless entrypoint so
      // Windows pnpm workspace symlinks never break on Vercel Linux Lambda.
      noExternal: true,
    },
    plugins: [tailwindcss(), react19DevRuntimeFixPlugin()],
  },
});
