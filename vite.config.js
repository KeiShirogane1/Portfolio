import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: false,
    host: true
  },
  build: {
    target: 'es2020',
    rollupOptions: {
      output: {
        manualChunks(id) {
          const norm = id.replace(/\\/g, '/')
          if (
            /\/node_modules\/(react|react-dom|scheduler)\//.test(norm) ||
            norm.includes('commonjsHelpers') ||
            norm.includes('vite/preload-helper')
          ) {
            return 'react-vendor'
          }
          if (
            /\/node_modules\/(three|three-stdlib|@react-three|postprocessing|n8ao|maath|troika-[^/]+|suspend-react|its-fine|camera-controls|react-use-measure|zustand)\//.test(
              norm
            )
          ) {
            return 'three-vendor'
          }
        }
      }
    }
  }
})
