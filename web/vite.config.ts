import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: '/',
  build: {
    outDir: path.resolve(__dirname, '../files/www'),
    assetsDir: 'console',
    emptyOutDir: false,
    sourcemap: false,
    target: 'es2020',
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'framer-motion', 'lucide-react'],
          charts: ['recharts'],
        },
      },
    },
  },
  server: {
    proxy: {
      '/ubus': {
        target: 'http://192.168.1.1',
        changeOrigin: true,
      },
    },
  },
});
