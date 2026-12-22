import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: process.env.ADMIN_BASE_PATH || '/',
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true },
});
