import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// The API runs on port 3000 (npm run dev in the project root).
const API_URL = process.env.API_URL ?? 'http://localhost:3000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // In development the browser talks only to Vite (port 5173), and Vite forwards /api
    // to the API. Same address for both, so no CORS is needed, just like in production,
    // where the API serves the built UI itself.
    proxy: {
      '/api': API_URL,
      '/health': API_URL,
    },
  },
  test: {
    environment: 'jsdom', // a fake browser (DOM, localStorage) inside Node
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['src/test-setup.ts'],
  },
});
