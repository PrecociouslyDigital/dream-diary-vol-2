import { mkdir } from 'node:fs/promises'
import { openGame, watch } from './browser.ts'

const names = process.argv.slice(2)
if (names.length === 0) {
  console.error('usage: npm run shoot -- <scene|gallery|gallery=model,model|scene:x,y,z,yaw,pitch,fov,seconds> [<scene>...]')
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

/** Takes pictures from several spots in one scene, which only loads once. */
const shootSpots = async (scene: string, spots: readonly string[]) => {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
  const problems = watch(page)
  await page.goto(`${url}?picture=${scene}`)
  await page.waitForSelector('html[data-pictured]', { state: 'attached', timeout: 400_000 })
  for (const spot of spots) {
    await page.evaluate(spot => (window as unknown as { lookFrom(...at: number[]): void }).lookFrom(...spot), spot.split(',').map(Number))
    await page.screenshot({ path: `shots/${scene}:${spot}.png`, timeout: 120_000 })
    console.log(`shots/${scene}:${spot}.png`)
  }
  await page.close()
  if (problems.length > 0) { console.error(problems.join('\n')); process.exitCode = 1 }
}

const [spots, scenes] = [names.filter(name => name.includes(':')), names.filter(name => !name.includes(':'))]
await Promise.all([...scenes.map(shoot), ...[...Map.groupBy(spots, name => name.split(':')[0]!)].map(([scene, some]) => shootSpots(scene, some.map(name => name.split(':')[1]!)))])
await close()
