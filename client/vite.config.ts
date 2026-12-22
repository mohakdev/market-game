import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  root: import.meta.dirname,
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true },
  server: {
    port: 5173,
    host: true,
    // The game server also answers matchmaking and WebSocket traffic under these paths.
    proxy: { '/matchmake': 'http://localhost:2567', '/api': 'http://localhost:2567' },
  },
});
