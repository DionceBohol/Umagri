import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import tailwind from '@tailwindcss/vite'

export default defineConfig({
  plugins: [tailwind(), {
    name: 'umagri-shared-html',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return html.replace(/<!--(navigation|dialogs)-->/g, (_, name) =>
          readFileSync(new URL(`./src/${name}.html`, import.meta.url), 'utf8'))
      },
    },
  }],
  build: {
    rolldownOptions: {
      input: ['index.html', 'timeline.html', 'solutions.html', 'login.html', 'signup.html', 'settings.html'],
    },
  },
})

