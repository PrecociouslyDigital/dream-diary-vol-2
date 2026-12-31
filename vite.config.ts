import { writeFile } from 'node:fs/promises'
import { defineConfig, type Plugin } from 'vite'

/** Saves what the nudging mode sends into the repo. */
const saveLayout: Plugin = {
  name: 'save-layout',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/save-layout', (request, response) => {
      let body = ''
      request.on('data', chunk => { body += chunk })
      request.on('end', async () => {
        await writeFile('src/engine/layout.json', JSON.stringify(JSON.parse(body), null, 2) + '\n')
        response.end()
      })
    })
  },
}

export default defineConfig({
  base: './',
  plugins: [saveLayout],
  server: { watch: { ignored: ['**/layout.json', '**/.cache/**', '**/shots/**'] } },
  build: { target: 'es2023', chunkSizeWarningLimit: 6000 },
})
