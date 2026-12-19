import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api/translation/to-english': {
        target: 'https://language-translator-bice-two.vercel.app',
        changeOrigin: true,
        rewrite: path => path.replace(/^\/api\/translation\/to-english$/, '/api/translate')
      },
      '/api/translation': {
        target: 'https://english-to-indic-translator.vercel.app',
        changeOrigin: true,
        rewrite: path => path.replace(/^\/api\/translation\/translate$/, '/api/translate')
      },
      '/api/v1': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: false,
        timeout: 130000,
        proxyTimeout: 130000,
        configure: proxy => {
          proxy.on('proxyReq', proxyReq => {
            const apiKey = process.env.CLINICAL_API_KEY
            if (apiKey) proxyReq.setHeader('X-API-Key', apiKey)
          })
        }
      }
    }
  }
})
