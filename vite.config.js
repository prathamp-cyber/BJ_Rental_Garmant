import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { SITE_ORIGIN } from './src/config/shop.js'

function htmlSiteOriginPlugin() {
  return {
    name: 'html-site-origin',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return html.replace(/%SITE_ORIGIN%/g, SITE_ORIGIN)
      },
    },
  }
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), htmlSiteOriginPlugin()],
  build: {
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
          'lucide-vendor': ['lucide-react'],
        },
      },
    },
  },
  server: {
    port: Number(process.env.VITE_PORT) || 3000,
    strictPort: true,
    open: process.env.VITE_OPEN !== 'false',
    proxy: {
      '/api': {
        target: process.env.VITE_API_TARGET || 'http://localhost:3001',
        changeOrigin: true,
      },
      '/sitemap.xml': {
        target: process.env.VITE_API_TARGET || 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
})
