import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  worker: { format: 'es' },
  // Both kernels locate their .wasm files themselves; pre-bundling would break those paths.
  optimizeDeps: {
    exclude: ['manifold-3d', 'occt-wasm'],
    // Scan the worker up front; finding its imports late makes the dev server reload the page.
    entries: ['index.html', 'src/geometry/worker.ts'],
  },
  test: { include: ['tests/**/*.test.ts'] },
});
