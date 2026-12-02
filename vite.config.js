import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative base: the tool must run from any subdirectory (institutional hosting,
// GitHub Pages project sites, a local file server) without a rebuild.
export default defineConfig({
  plugins: [react()],
  base: './',
});
