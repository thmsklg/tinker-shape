import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  worker: { format: 'es' },
  // The release workflow sets it; without it the settings say that this is a development build.
  define: { 'import.meta.env.APP_VERSION': JSON.stringify(process.env.VERSION ?? '') },
  // The kernels and the solver locate their .wasm files themselves; pre-bundling would break those paths.
  optimizeDeps: {
    exclude: ['manifold-3d', 'occt-wasm', '@salusoft89/planegcs'],
    // Scan the worker up front; finding its imports late makes the dev server reload the page.
    entries: ['index.html', 'src/geometry/worker.ts'],
  },
  test: { include: ['tests/**/*.test.ts'] },
});
