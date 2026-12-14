import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => ({
  root: 'src/renderer',
  base: './',
  plugins: [
    react(),
    {
      name: 'android-native-viewport-insets',
      transformIndexHtml(html) {
        // The Android shell sizes its WebView inside the system bars.
        return mode === 'android' ? html.replace(', viewport-fit=cover"', '"') : html
      }
    }
  ],
  build: {
    outDir: '../../dist-web',
    emptyOutDir: true,
    rollupOptions: mode === 'android' ? {
      output: {
        // Android asset packaging expands and renames .gz files.
        // The OCR worker needs the original compressed bytes at the bundled URL.
        assetFileNames: (asset) => (asset.names ?? [asset.name]).some((name) => name?.endsWith('.traineddata.gz'))
          ? 'assets/[name]-[hash][extname].bin'
          : 'assets/[name]-[hash][extname]'
      }
    } : undefined
  }
}))
