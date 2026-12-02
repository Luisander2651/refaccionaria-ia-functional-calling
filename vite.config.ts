import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { headersFile } from './shared/securityHeaders';

const outDir = resolve(import.meta.dirname, 'dist');

/** Writes dist/_headers from the shared constant, so static assets get the same headers (CA-6). */
function securityHeadersFile(): Plugin {
  let dir = outDir;
  return {
    name: 'security-headers-file',
    apply: 'build',
    configResolved(config) {
      dir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      writeFileSync(resolve(dir, '_headers'), headersFile());
    },
  };
}

export default defineConfig({
  root: resolve(import.meta.dirname, 'src/web'),
  plugins: [react(), securityHeadersFile()],
  build: {
    outDir,
    emptyOutDir: true,
    // Never inline assets as data: URLs; the CSP only allows 'self' (decision 015).
    assetsInlineLimit: 0,
  },
});
