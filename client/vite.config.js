import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Keep the session cookie on the same site as the browser UI.
const localServer = {
  host: 'localhost',
  port: 5173,
  strictPort: true,
  proxy: { '/api': 'http://127.0.0.1:5000' },
};

export default defineConfig({
  plugins: [react()],
  server: localServer,
  preview: localServer,
});
