import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { unzipSync } from 'fflate'
import { match } from 'ts-pattern'

export type License = 'CC0' | 'CC-BY'
export type Credit = { title: string; author: string; license: License; url: string }

export type ModelSource =
  | { from: 'polyhaven'; id: string }
  | { from: 'objaverse'; uid: string }
export type MaterialSource =
  | { from: 'polyhaven'; id: string }
  | { from: 'ambientcg'; id: string }
export type SkySource = { from: 'polyhaven'; id: string }
export type SoundSource = { from: 'freesound'; id: number }

export type Hit = { ref: string; title: string; triangles: number; license: License; thumbnail: string }
export type MaterialMap = 'color' | 'normal' | 'roughness' | 'metalness' | 'opacity'

const CACHE = '.cache'

/** Cached on disk by URL and never refetched. */
const download = async (url: string): Promise<Buffer> => {
  const path = join(CACHE, createHash('sha1').update(url).digest('hex'))
  if (existsSync(path)) return readFile(path)
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${response.status} from ${url}`)
  const body = Buffer.from(await response.arrayBuffer())
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, body)
  return body
}
const json = async <T>(url: string): Promise<T> => JSON.parse((await download(url)).toString()) as T

export const image = download

type PolyhavenInfo = { name: string; authors: Record<string, string>; polycount?: number; tags: string[]; categories: string[] }
type PolyhavenFile = { url: string; include?: Record<string, { url: string }> }
type PolyhavenFiles = Record<string, Record<string, Record<string, PolyhavenFile>>>

const polyhavenCredit = async (id: string): Promise<Credit> => {
  const info = await json<PolyhavenInfo>(`https://api.polyhaven.com/info/${id}`)
  return { title: info.name, author: Object.keys(info.authors).join(', '), license: 'CC0', url: `https://polyhaven.com/a/${id}` }
}
const polyhavenFiles = (id: string) => json<PolyhavenFiles>(`https://api.polyhaven.com/files/${id}`)

type SketchfabModel = {
  uid: string; name: string; faceCount: number; viewerUrl: string
  license: { label: string }; user: { displayName: string }
  thumbnails: { images: { url: string; width: number }[] }
}
const parseLicense = (label: string): License => match(label)
  .with('CC0 Public Domain', () => 'CC0' as const)
  .with('CC Attribution', () => 'CC-BY' as const)
  .otherwise(() => { throw new Error(`We only use CC0 and CC-BY assets, and this one is "${label}"`) })
const OBJAVERSE = 'https://huggingface.co/datasets/allenai/objaverse/resolve/main'
const objaversePaths = async () =>
  JSON.parse(gunzipSync(await download(`${OBJAVERSE}/object-paths.json.gz`)).toString()) as Record<string, string>

type Download<T> = Promise<T & { credit: Credit }>

/** The files of a model, keyed by path. Exactly one of them is a .gltf or .glb. */
export const fetchModel = (source: ModelSource): Download<{ files: Map<string, Buffer> }> => match(source)
  .with({ from: 'polyhaven' }, async ({ id }) => {
    const gltf = (await polyhavenFiles(id))['gltf']?.['1k']?.['gltf']
    if (!gltf) throw new Error(`${id} has no 1k glTF`)
    const parts = await Promise.all(Object.entries(gltf.include ?? {}).map(async ([path, { url }]) => [path, await download(url)] as const))
    return { files: new Map([['model.gltf', await download(gltf.url)], ...parts]), credit: await polyhavenCredit(id) }
  })
  .with({ from: 'objaverse' }, async ({ uid }) => {
    const path = (await objaversePaths())[uid]
    if (!path) throw new Error(`${uid} is not in Objaverse`)
    const model = await json<SketchfabModel>(`https://api.sketchfab.com/v3/models/${uid}`)
    const credit = { title: model.name, author: model.user.displayName, license: parseLicense(model.license.label), url: model.viewerUrl }
    return { files: new Map([['model.glb', await download(`${OBJAVERSE}/${path}`)]]), credit }
  })
  .exhaustive()

const POLYHAVEN_MAPS: Record<string, MaterialMap> = { Diffuse: 'color', nor_gl: 'normal', Rough: 'roughness', Metal: 'metalness' }
const AMBIENTCG_MAPS: Record<string, MaterialMap> = { Color: 'color', NormalGL: 'normal', Roughness: 'roughness', Metalness: 'metalness', Opacity: 'opacity' }

export const fetchMaterial = (source: MaterialSource, pixels: number): Download<{ maps: Map<MaterialMap, Buffer> }> => match(source)
  .with({ from: 'polyhaven' }, async ({ id }) => {
    const files = await polyhavenFiles(id)
    const maps = new Map<MaterialMap, Buffer>()
    for (const [theirs, ours] of Object.entries(POLYHAVEN_MAPS)) {
      const file = files[theirs]?.[pixels > 1024 ? '2k' : '1k']?.['jpg']
      if (file) maps.set(ours, await download(file.url))
    }
    return { maps, credit: await polyhavenCredit(id) }
  })
  .with({ from: 'ambientcg' }, async ({ id }) => {
    const zip = unzipSync(await download(`https://ambientcg.com/get?file=${id}_${pixels > 1024 ? 2 : 1}K-JPG.zip`))
    const maps = new Map(Object.entries(zip).flatMap(([name, bytes]) => {
      const ours = AMBIENTCG_MAPS[name.replace(/^.*_/, '').replace(/\.\w+$/, '')]
      return ours ? [[ours, Buffer.from(bytes)] as const] : []
    }))
    return { maps, credit: { title: id, author: 'ambientCG', license: 'CC0', url: `https://ambientcg.com/a/${id}` } satisfies Credit }
  })
  .exhaustive()

export const fetchSky = async (source: SkySource): Download<{ hdr: Buffer }> => {
  const file = (await polyhavenFiles(source.id))['hdri']?.['1k']?.['hdr']
  if (!file) throw new Error(`${source.id} has no 1k HDR`)
  return { hdr: await download(file.url), credit: await polyhavenCredit(source.id) }
}

/** Freesound's own downloads need an account, so this takes the high quality preview. */
export const fetchSound = async ({ id }: SoundSource): Download<{ mp3: Buffer }> => {
  const url = `https://freesound.org/s/${id}/`
  const page = (await download(url)).toString()
  const preview = /data-mp3="([^"]+)-lq\.mp3"/.exec(page)?.[1]
  const [title, author] = /<title>Freesound - (.+) by (.+?)<\/title>/.exec(page)?.slice(1) ?? []
  if (!preview || !title || !author) throw new Error(`Couldn't read ${url}`)
  const license = match(/creativecommons\.org\/([a-z]+\/[a-z-]+)/.exec(page)?.[1])
    .with('publicdomain/zero', () => 'CC0' as const)
    .with('licenses/by', () => 'CC-BY' as const)
    .otherwise(other => { throw new Error(`We only use CC0 and CC-BY assets, and this one is "${other}"`) })
  return { mp3: await download(`${preview}-hq.mp3`), credit: { title, author, license, url } }
}

const searchPolyhaven = async (query: string, type: 'models' | 'textures' | 'hdris'): Promise<Hit[]> => {
  const words = query.toLowerCase().split(/\s+/)
  const all = await json<Record<string, PolyhavenInfo>>(`https://api.polyhaven.com/assets?t=${type}`)
  return Object.entries(all)
    .filter(([id, a]) => words.every(w => [id, a.name, ...a.tags, ...a.categories].join(' ').toLowerCase().includes(w)))
    .map(([id, a]) => ({
      ref: `polyhaven ${id}`, title: a.name, triangles: a.polycount ?? 0, license: 'CC0' as const,
      thumbnail: `https://cdn.polyhaven.com/asset_img/thumbs/${id}.png?width=256&height=256`,
    }))
}
const searchAmbientcg = async (query: string): Promise<Hit[]> => {
  type Results = { foundAssets: { assetId: string }[] }
  const { foundAssets } = await json<Results>(`https://ambientcg.com/api/v2/full_json?type=Material&limit=40&q=${encodeURIComponent(query)}`)
  return foundAssets.map(({ assetId }) => ({
    ref: `ambientcg ${assetId}`, title: assetId, triangles: 0, license: 'CC0' as const,
    thumbnail: `https://acg-media.struffelproductions.com/file/ambientCG-Web/media/thumbnail/256-PNG/${assetId}.png`,
  }))
}
const searchObjaverse = async (query: string): Promise<Hit[]> => {
  const paths = await objaversePaths()
  const pages = async (license: string) => {
    const found: SketchfabModel[] = []
    let url: string | null = `https://api.sketchfab.com/v3/search?type=models&downloadable=true&count=24&license=${license}&q=${encodeURIComponent(query)}`
    for (let page = 0; url && page < 4; page++) {
      const results: { results: SketchfabModel[]; next: string | null } = await json(url)
      found.push(...results.results)
      url = results.next
    }
    return found
  }
  return [...await pages('cc0'), ...await pages('by')].filter(m => paths[m.uid]).map(m => ({
    ref: `objaverse ${m.uid}`, title: m.name, triangles: m.faceCount, license: parseLicense(m.license.label),
    thumbnail: [...m.thumbnails.images].sort((a, b) => Math.abs(a.width - 256) - Math.abs(b.width - 256))[0]?.url ?? '',
  }))
}

export type SearchKind = 'model' | 'material' | 'sky'
export const search = (kind: SearchKind, query: string): Promise<Hit[]> => match(kind)
  .with('model', async () => [...await searchPolyhaven(query, 'models'), ...await searchObjaverse(query)])
  .with('material', async () => [...await searchPolyhaven(query, 'textures'), ...await searchAmbientcg(query)])
  .with('sky', () => searchPolyhaven(query, 'hdris'))
  .exhaustive()
