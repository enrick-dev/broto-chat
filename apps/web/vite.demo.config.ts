import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

/** Põe o <broto-pet> dentro da página, para a demonstração ser um arquivo só. */
const brotoInline = (): Plugin => ({
  name: 'broto-inline',
  transformIndexHtml(html) {
    const js = readFileSync(new URL('./public/broto-pet.js', import.meta.url), 'utf8').replace(
      /<\/script/gi,
      '<\\/script',
    )
    return html.replace('<!--broto-pet-->', () => `<script>${js}</script>`)
  },
})

/** Demonstração: o app inteiro num HTML, com a API em memória (src/demo). */
export default defineConfig({
  plugins: [react(), brotoInline(), viteSingleFile()],
  define: { 'import.meta.env.VITE_ROTA': JSON.stringify('memoria') },
  publicDir: false,
  build: {
    minify: process.env.SEM_MINIFICAR ? false : 'esbuild',
    outDir: 'dist-demo',
    rollupOptions: { input: 'demo.html' },
  },
})
