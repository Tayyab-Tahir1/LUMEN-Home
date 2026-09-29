import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const here = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: here('../src/web'),
  plugins: [react(), tailwindcss()],
  build: {
    outDir: here('../.build/web'),
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500,
  },
});
