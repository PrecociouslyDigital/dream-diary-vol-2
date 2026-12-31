import { finish, isPlaying, openGame, watch } from './browser.ts'

const [scene = 'boardwalk', at] = process.argv.slice(2)
const { browser, url } = await openGame()
const page = await browser.newPage({ viewport: { width: 320, height: 180 } })
const problems = watch(page)

type Draw = { triangles: number; copies: number }
await page.addInitScript(() => {
  const draws: Draw[] = []
  Object.assign(window, { draws })
  const gl = WebGL2RenderingContext.prototype as unknown as Record<string, (...args: number[]) => void>
  // Each draw call, and which of its arguments are the corner count and the copy count.
  for (const [name, corners, copies] of [['drawElements', 1], ['drawArrays', 2], ['drawElementsInstanced', 1, 4], ['drawArraysInstanced', 2, 3]] as const) {
    const draw = gl[name]!
    gl[name] = function (...args) {
      draws.push({ triangles: args[corners]! / 3, copies: copies === undefined ? 1 : args[copies]! })
      draw.apply(this, args)
    }
  }
})
await page.goto(`${url}?start=${scene}${at ? `&at=${at}` : ''}`)
await isPlaying(page)
await page.mouse.click(160, 90)
await page.waitForTimeout(4000)
const draws = await page.evaluate(async () => {
  const { draws } = window as unknown as { draws: Draw[] }
  const frame = () => new Promise(requestAnimationFrame)
  await frame()
  draws.length = 0
  await frame()
  return [...draws]
})

const cost = (some: readonly Draw[]) => some.reduce((sum, { triangles, copies }) => sum + triangles * copies, 0)
const millions = (n: number) => `${(n / 1e6).toFixed(2)} million`
console.log(`${scene}: ${millions(cost(draws))} triangles in ${draws.length} draws. The heaviest shapes:`)
const shapes = [...Map.groupBy(draws, ({ triangles, copies }) => `${Math.round(triangles)} triangles × ${copies} copies`)].map(([shape, same]) => ({ shape, times: same.length, total: cost(same) }))
for (const { shape, times, total } of shapes.toSorted((a, b) => b.total - a.total).slice(0, 15)) console.log(`  ${millions(total)}: ${shape}, drawn ${times} times`)
finish(problems)
