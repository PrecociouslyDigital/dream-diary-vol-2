import { mkdir, writeFile } from 'node:fs/promises'
import { metalRough, textureCompress } from '@gltf-transform/functions'
import sharp from 'sharp'
import { openGame, finish, watch } from './browser.ts'
import { io, read } from './gltf.ts'
import { fetchModel, type ModelSource } from './sources.ts'

const SIDES = { front: 0, threeQuarters: 40, side: 90, back: 180 }

const refs = process.argv.slice(2)
if (refs.length === 0) {
  console.error('usage: npm run inspect -- <objaverse uid|polyhaven id> [<ref>...]')
  process.exit(1)
}

const sourceOf = (ref: string): ModelSource => /^[0-9a-f]{32}$/.test(ref) ? { from: 'objaverse', uid: ref } : { from: 'polyhaven', id: ref }
const { browser, url, close } = await openGame()
await mkdir('.cache/inspect', { recursive: true })

const inspect = async (ref: string): Promise<string[]> => {
  const { files, credit } = await fetchModel(sourceOf(ref))
  const doc = await read(files)
  // Some models have so many big textures that they crash the browser.
  await doc.transform(metalRough(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024] }))
  const glb = Buffer.from(await io.writeBinary(doc))
  const root = doc.getRoot()
  console.log([
    `\n${credit.title} by ${credit.author} (${credit.license})  ${ref}`,
    ...root.listSkins().map((skin, i) => `  skin ${i}: ${skin.listJoints().map(j => j.getName()).join(' ')}`),
    ...root.listAnimations().map(a => `  moves: ${a.getName()}`),
    ...root.listMeshes().map(m => `  mesh ${m.getName()}: ${m.listPrimitives().map(p => p.getMaterial()?.getName() ?? 'plain').join(', ')}`).slice(0, 40),
  ].join('\n'))
  const page = await browser.newPage({ viewport: { width: 1600, height: 500 } })
  const problems = watch(page)
  await page.route(/inspected\.glb/, route => route.fulfill({ body: glb, contentType: 'model/gltf-binary' }))
  await page.route(/inspect\.html/, route => route.fulfill({ contentType: 'text/html', body: '<body style="margin:0"><canvas></canvas><script type="module" src="/tools/inspect-page.ts"></script>' }))
  await page.goto(`${url}inspect.html?angles=${Object.values(SIDES).join()}`)
  const size = await page.waitForSelector('html[data-size]', { state: 'attached', timeout: 25_000 }).then(html => html.getAttribute('data-size')).catch(() => undefined)
  if (!size) return [`${ref} did not draw`, ...problems]
  const path = `.cache/inspect/${ref}.png`
  await writeFile(path, await page.screenshot())
  await page.close()
  console.log(`  ${size}, ${path}`)
  return problems
}

const problems: string[] = []
// Tabs that aren't in front stop drawing, so this takes one model at a time.
for (const ref of refs) problems.push(...await inspect(ref).catch((e: unknown) => [`${ref}: ${e}`]))
await close()
finish(problems)
