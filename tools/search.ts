import { mkdir } from 'node:fs/promises'
import sharp from 'sharp'
import { image, search, type Hit, type SearchKind } from './sources.ts'

const TILE = 220
const COLUMNS = 7
const LIMIT = 28

const isKind = (s: string | undefined): s is SearchKind => s === 'model' || s === 'material' || s === 'sky'
const [kind, ...queries] = process.argv.slice(2)
if (!isKind(kind) || queries.length === 0) {
  console.error('usage: npm run search -- <model|material|sky> <query> [<query>...]')
  process.exit(1)
}

const tile = async (hit: Hit, index: number) => {
  const label = Buffer.from(`<svg width="${TILE}" height="${TILE}"><rect width="34" height="26"/><text x="5" y="20" font-size="18" font-family="sans-serif" fill="white">${index}</text></svg>`)
  const picture = await image(hit.thumbnail).catch(() => undefined)
  const base = picture
    ? sharp(picture).resize(TILE, TILE, { fit: 'contain', background: '#444' }).flatten({ background: '#444' })
    : sharp({ create: { width: TILE, height: TILE, channels: 3, background: '#622' } })
  return base.composite([{ input: label }]).png().toBuffer()
}

await mkdir('.cache/search', { recursive: true })
for (const query of queries) {
  const hits = (await search(kind, query)).filter(h => h.triangles < 400_000).slice(0, LIMIT)
  if (hits.length === 0) { console.log(`\n${query}: nothing`); continue }
  const tiles = await Promise.all(hits.map(tile))
  const path = `.cache/search/${query.replace(/\W+/g, '-')}.png`
  await sharp({ create: { width: COLUMNS * TILE, height: Math.ceil(hits.length / COLUMNS) * TILE, channels: 3, background: '#444' } })
    .composite(tiles.map((input, i) => ({ input, left: (i % COLUMNS) * TILE, top: Math.floor(i / COLUMNS) * TILE })))
    .png().toFile(path)
  console.log(`\n${query}: ${path}`)
  hits.forEach((h, i) => console.log(`${String(i).padStart(3)}  ${h.ref}  ${h.triangles}  ${h.license}  ${h.title}`))
}
