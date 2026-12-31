import { chromium } from 'playwright-core'
import { createServer, preview } from 'vite'

/** Plays the game in a real browser for a while, to catch anything that breaks between scenes. */
const [start = 'boardwalk', keys = 'KeyW', seconds = '20', build] = process.argv.slice(2)

const server = build === 'built' ? await preview({ preview: { port: 0 } }) : await (await createServer({ server: { port: 0 }, logLevel: 'error' })).listen()
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] })
const page = await browser.newPage({ viewport: { width: 480, height: 270 } })
const problems: string[] = []
page.on('pageerror', e => problems.push(e.message))
page.on('console', m => { if (m.type() === 'error') problems.push(m.text()) })

await page.goto(`${server.resolvedUrls!.local[0]!}?start=${start}`)
await page.waitForSelector('html[data-scene]', { state: 'attached', timeout: 60_000 })
await page.click('canvas')
for (const key of keys.split('+')) await page.keyboard.down(key)
const visited: string[] = []
for (let i = 0; i < Number(seconds); i++) {
  await page.waitForTimeout(1000)
  const scene = await page.evaluate(() => document.documentElement.dataset['scene'] ?? '')
  if (visited.at(-1) !== scene) visited.push(scene)
}
await page.screenshot({ path: `shots/play-${start}.png` })
console.log(`visited ${visited.join(', then ')}`)
if (problems.length > 0) { console.error([...new Set(problems)].join('\n')); process.exitCode = 1 }
await browser.close()
process.exit()
