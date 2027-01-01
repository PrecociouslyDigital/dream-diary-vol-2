import type { Overlap } from '../src/engine/overlaps.ts'
import { finish, openGame, watch } from './browser.ts'

const [scene, spot = '0,0,0', metres = '60'] = process.argv.slice(2)
if (!scene) {
  console.error('usage: npm run overlaps -- <scene> [<x,y,z>] [<metres>]')
  process.exit(1)
}
const { browser, url } = await openGame()
const page = await browser.newPage({ viewport: { width: 320, height: 180 } })
const problems = watch(page)
await page.goto(`${url}?picture=${scene}`)
await page.waitForSelector('html[data-pictured]', { state: 'attached', timeout: 300_000 })
const found = await page.evaluate(([x, y, z, metres]) => (window as unknown as { overlapsNear(...at: number[]): Overlap[] }).overlapsNear(x!, y!, z!, metres!), [...spot.split(',').map(Number), Number(metres)])
const kinds = [...Map.groupBy(found, ({ first, second, facing }) => `facing ${facing}: ${first} and ${second}`)].map(([kind, same]) => ({ kind, area: same.reduce((sum, { area }) => sum + area, 0), spots: same.slice(0, 3) }))
console.log(`${kinds.length} kinds of overlap within ${metres} m of ${spot} in ${scene}. The biggest:`)
for (const { kind, area, spots } of kinds.toSorted((a, b) => b.area - a.area).slice(0, 60)) console.log(`  ${area.toFixed(3)} m² ${kind}, at ${spots.map(({ at }) => at.map(n => n.toFixed(2)).join()).join(' and ')}`)
finish(problems)
