import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const names = process.argv.slice(2)
if (names.length === 0) {
  console.error('usage: npm run shoot -- <scene|gallery> [<scene>...]')
  process.exit(1)
}

const server = await createServer({ server: { port: 0, hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const url = server.resolvedUrls!.local[0]!
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
await mkdir('shots', { recursive: true })

const shoot = async (name: string) => {
  const started = performance.now()
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
  const problems: string[] = []
  page.on('pageerror', e => problems.push(e.message))
  page.on('console', m => { if (m.type() === 'error') problems.push(m.text()) })
  await page.goto(name === 'gallery' ? `${url}?gallery` : `${url}?picture=${name}`)
  await Promise.race([
    page.waitForSelector(`html[data-pictured="${name}"]`, { state: 'attached', timeout: 400_000 }).catch(e => problems.push(e.message)),
    page.waitForEvent('pageerror', { timeout: 0 }).catch(() => undefined),
  ])
  await page.waitForTimeout(1500)
  await page.screenshot({ path: `shots/${name}.png`, timeout: 120_000 })
  await page.close()
  console.log(`shots/${name}.png in ${Math.round((performance.now() - started) / 1000)}s`)
  if (problems.length > 0) { console.error(problems.join('\n')); process.exitCode = 1 }
}

await Promise.all(names.map(shoot))
await browser.close()
await server.close()
