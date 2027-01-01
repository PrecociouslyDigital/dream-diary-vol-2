import { mkdir } from 'node:fs/promises'
import { openGame, watch } from './browser.ts'

const names = process.argv.slice(2)
if (names.length === 0) {
  console.error('usage: npm run shoot -- <scene|gallery|gallery=model,model> [<scene>...]')
  process.exit(1)
}

const { browser, url, close } = await openGame()
await mkdir('shots', { recursive: true })

const shoot = async (name: string) => {
  const started = performance.now()
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
  const problems = watch(page)
  const isGallery = name.startsWith('gallery')
  await page.goto(isGallery ? `${url}?${name}` : `${url}?picture=${name}`)
  await Promise.race([
    page.waitForSelector(`html[data-pictured="${isGallery ? 'gallery' : name}"]`, { state: 'attached', timeout: 400_000 }).catch(e => problems.push(e.message)),
    page.waitForEvent('pageerror', { timeout: 0 }).catch(() => undefined),
  ])
  await page.waitForTimeout(1500)
  await page.screenshot({ path: `shots/${name}.png`, timeout: 120_000 })
  await page.close()
  console.log(`shots/${name}.png in ${Math.round((performance.now() - started) / 1000)}s`)
  if (problems.length > 0) { console.error(problems.join('\n')); process.exitCode = 1 }
}

await Promise.all(names.map(shoot))
await close()
