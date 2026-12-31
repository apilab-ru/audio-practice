/// <reference types='vitest' />
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { ServerOptions } from 'node:https';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { sentryVitePlugin } from '@sentry/bundler-plugins/vite';
import vue from '@vitejs/plugin-vue';
import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';

const catalogProxy = {
  '/api': {
    target: process.env.CATALOG_API_ORIGIN ?? 'http://127.0.0.1:8000',
    changeOrigin: true,
    rewrite: (path: string): string => path.replace(/^\/api(?=\/|$)/, ''),
  },
};

/** Load the configured development certificate and key together. */
function loadDevelopmentHttps(): ServerOptions | undefined {
  const { WEB_HTTPS_CERT: certificate, WEB_HTTPS_KEY: key } = process.env;

  if (!certificate && !key) return undefined;

  if (!certificate || !key) {
    throw new Error('Set both WEB_HTTPS_CERT and WEB_HTTPS_KEY to enable development HTTPS.');
  }

  const workspace = fileURLToPath(new URL('../../', import.meta.url));

  return {
    cert: readFileSync(resolve(workspace, certificate)),
    key: readFileSync(resolve(workspace, key)),
  };
}

/** Embed the Vite build asset list in the release service worker. */
function buildOfflineShell(): Plugin {
  return {
    name: 'audio-practice-offline-shell',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle): void {
      const source = readFileSync(new URL('./public/offline-sw.js', import.meta.url), 'utf8');
      const assets = Object.keys(bundle)
        .filter((file) => file.startsWith('assets/') && !file.endsWith('.map'))
        .map((file) => `/${file}`)
        .sort();
      const version = createHash('sha256')
        .update(source)
        .update(JSON.stringify(assets))
        .update(String(bundle['index.html']?.type === 'asset' ? bundle['index.html'].source : ''))
        .update(readFileSync(new URL('./public/speech-recognizer.js', import.meta.url)))
        .update(readFileSync(new URL('./public/speech-microphone.js', import.meta.url)))
        .digest('hex')
        .slice(0, 16);
      this.emitFile({
        type: 'asset',
        fileName: 'offline-sw.js',
        source: source
          .replace("'audio-practice-shell-v1'", JSON.stringify(`audio-practice-shell-${version}`))
          .replace(
            'const RELEASE_ASSETS = [];',
            `const RELEASE_ASSETS = ${JSON.stringify(assets)};`,
          ),
      });
    },
  };
}

/** Upload source maps and remove them from the build when a Sentry token is set. */
function uploadSourceMaps(): Plugin[] {
  const authToken = process.env.SENTRY_AUTH_TOKEN;

  if (!authToken) return [];

  // The plugin reads SENTRY_ORG and SENTRY_PROJECT. Build IDs link the maps
  // to errors, so the build needs no release and sends no commit history.
  return [
    sentryVitePlugin({
      authToken,
      telemetry: false,
      release: { inject: false, create: false, finalize: false, setCommits: false, deploy: false },
      // A Sentry failure must not stop a deployment.
      errorHandler: (problem) => console.warn(`Source maps: ${problem.message}`),
    }),
  ].flat();
}

export default defineConfig(() => ({
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/apps/web',
  server: {
    port: 4200,
    host: process.env.WEB_DEV_HOST || 'localhost',
    https: loadDevelopmentHttps(),
    proxy: catalogProxy,
  },
  preview: {
    port: 4300,
    host: 'localhost',
    proxy: catalogProxy,
  },
  plugins: [vue(), nxReadySignal(), buildOfflineShell(), uploadSourceMaps()],
  build: {
    outDir: './dist',
    emptyOutDir: true,
    reportCompressedSize: true,
    commonjsOptions: {
      transformMixedEsModules: true,
    },
  },
  test: {
    name: '@audio-practice/web',
    watch: false,
    globals: true,
    environment: 'jsdom',
    include: ['{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    reporters: ['default'],
    coverage: {
      reportsDirectory: './test-output/vitest/coverage',
      provider: 'v8' as const,
    },
  },
}));
