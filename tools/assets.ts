import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { getBounds, NodeIO, type Document, type JSONDocument, type Mesh } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { compactPrimitive, dedup, dequantize, flatten, join, metalRough, prune, simplify, textureCompress, transformMesh, unpartition, weld, weldPrimitive } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer'
import sharp from 'sharp'
import { Euler, Matrix4, Quaternion, Vector3 } from 'three'
import { manifest } from '../assets.manifest.ts'
import { fetchMaterial, fetchModel, fetchSky, type Credit } from './sources.ts'

const OUT = 'public/assets'
/** Bump after changing how assets are built, or cached ones won't be rebuilt. */
const BUILD = '4'

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })

const read = async (files: Map<string, Buffer>): Promise<Document> => {
  const glb = files.get('model.glb')
  if (glb) return io.readBinary(glb)
  const gltf = files.get('model.gltf')
  if (!gltf) throw new Error('no glTF in the download')
  return io.readJSON({ json: JSON.parse(gltf.toString()), resources: Object.fromEntries(files) } as JSONDocument)
}

const countTriangles = (doc: Document) =>
  doc.getRoot().listMeshes().flatMap(m => m.listPrimitives())
    .reduce((n, p) => n + (p.getIndices() ?? p.getAttribute('POSITION'))!.getCount() / 3, 0)

/** Gives every node a mesh of its own, so that moving one doesn't move the others. */
const unshare = (doc: Document) => {
  const seen = new Set<Mesh>()
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh()
    if (!mesh) continue
    if (!seen.has(mesh)) { seen.add(mesh); continue }
    const copy = mesh.clone()
    for (const shared of mesh.listPrimitives()) {
      const own = shared.clone()
      for (const semantic of own.listSemantics()) own.setAttribute(semantic, own.getAttribute(semantic)!.clone())
      copy.removePrimitive(shared).addPrimitive(own)
    }
    node.setMesh(copy)
  }
}

/** Keeps only the largest connected piece, with no textures. */
const keepShape = (doc: Document) => {
  for (const material of doc.getRoot().listMaterials()) material.dispose()
  const [biggest, ...others] = doc.getRoot().listMeshes().flatMap(m => m.listPrimitives())
    .sort((a, b) => (b.getIndices()?.getCount() ?? 0) - (a.getIndices()?.getCount() ?? 0))
  for (const other of others) other.dispose()
  for (const primitive of biggest ? [biggest] : []) {
    for (const semantic of primitive.listSemantics()) if (semantic !== 'POSITION') primitive.setAttribute(semantic, null)
    weldPrimitive(primitive)
    const indices = primitive.getIndices()!
    const parent = Uint32Array.from({ length: primitive.getAttribute('POSITION')!.getCount() }, (_, i) => i)
    const root = (i: number): number => { while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!; return i }
    const corners = [...indices.getArray()!]
    for (let i = 0; i < corners.length; i += 3) for (const j of [1, 2]) parent[root(corners[i]!)] = root(corners[i + j]!)
    const sizes = new Map<number, number>()
    for (const c of corners) sizes.set(root(c), (sizes.get(root(c)) ?? 0) + 1)
    const [largest] = [...sizes].sort((a, b) => b[1] - a[1])[0]!
    indices.setArray(Uint32Array.from(corners.filter(c => root(c) === largest)))
    compactPrimitive(primitive)
  }
}

const applyToEveryMesh = (doc: Document, matrix: Matrix4) => {
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh()
    if (!mesh) continue
    transformMesh(mesh, matrix.clone().multiply(new Matrix4().fromArray(node.getWorldMatrix())).toArray())
    node.setMatrix(new Matrix4().toArray())
  }
}

/** Stands the model on the origin, upright and at its real size. */
const standUp = (doc: Document, turn: readonly [number, number, number], height: number | undefined) => {
  const radians = turn.map(d => d * Math.PI / 180) as [number, number, number]
  applyToEveryMesh(doc, new Matrix4().makeRotationFromEuler(new Euler(...radians)))
  const { min, max } = getBounds(doc.getRoot().listScenes()[0]!)
  const scale = height === undefined ? 1 : height / (max[1] - min[1])
  const base = new Vector3((min[0] + max[0]) / 2, min[1], (min[2] + max[2]) / 2)
  applyToEveryMesh(doc, new Matrix4().compose(base.multiplyScalar(-scale), new Quaternion(), new Vector3(scale, scale, scale)))
}

const cached = async (kind: string, name: string, entry: unknown, build: () => Promise<Credit>): Promise<Credit> => {
  const stamp = `.cache/built/${kind}-${name}-${createHash('sha1').update(BUILD + JSON.stringify(entry)).digest('hex')}.json`
  if (existsSync(stamp) && (await readdir(`${OUT}/${kind}`)).some(f => f.startsWith(`${name}.`))) {
    return JSON.parse(await readFile(stamp, 'utf8')) as Credit
  }
  for (const f of await readdir(`${OUT}/${kind}`)) if (f.startsWith(`${name}.`)) await rm(`${OUT}/${kind}/${f}`)
  const credit = await build()
  await writeFile(stamp, JSON.stringify(credit))
  return credit
}

for (const dir of [`${OUT}/models`, `${OUT}/materials`, `${OUT}/skies`, '.cache/built']) await mkdir(dir, { recursive: true })
await MeshoptSimplifier.ready

const credits: Credit[] = []
const failures: string[] = []
const attempt = async (name: string, credit: Promise<Credit>) => {
  try { credits.push(await credit) } catch (e) { failures.push(`${name}: ${e instanceof Error ? e.message : e}`) }
}

for (const [name, model] of Object.entries(manifest.models)) {
  await attempt(name, cached('models', name, model, async () => {
    const { files, credit } = await fetchModel(model.source)
    const doc = await read(files)
    doc.setLogger({ debug() {}, info() {}, warn() {}, error: console.error })
    for (const a of doc.getRoot().listAnimations()) a.dispose()
    for (const s of doc.getRoot().listSkins()) s.dispose()
    await doc.transform(metalRough(), dequantize(), flatten(), dedup())
    unshare(doc)
    if (model.shapeOnly) keepShape(doc)
    standUp(doc, model.turn ?? [0, 0, 0], model.height)
    await doc.transform(join(), weld())
    const before = countTriangles(doc)
    const ratio = (model.triangles ?? Infinity) / before
    if (ratio < 1) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error: model.shapeOnly ? 1 : 0.05 }))
    const size = model.textureSize ?? 512
    await doc.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [size, size], quality: 82 }), prune(), unpartition())
    const glb = await io.writeBinary(doc)
    await writeFile(`${OUT}/models/${name}.glb`, glb)
    console.log(`${name.padEnd(15)} ${Math.round(before)} -> ${Math.round(countTriangles(doc))} triangles, ${Math.round(glb.length / 1024)} KB`)
    return credit
  }))
}
for (const [name, material] of Object.entries(manifest.materials)) {
  await attempt(name, cached('materials', name, material, async () => {
    const { maps, credit } = await fetchMaterial(material.source)
    const size = material.textureSize ?? 1024
    for (const [map, bytes] of maps) await sharp(bytes).resize(size, size).webp({ quality: 85 }).toFile(`${OUT}/materials/${name}.${map}.webp`)
    console.log(`${name.padEnd(15)} ${[...maps.keys()].join(' ')}`)
    return credit
  }))
}
for (const [name, sky] of Object.entries(manifest.skies)) {
  await attempt(name, cached('skies', name, sky, async () => {
    const { hdr, credit } = await fetchSky(sky.source)
    await writeFile(`${OUT}/skies/${name}.hdr`, hdr)
    return credit
  }))
}

const materialMaps = Object.fromEntries(Object.keys(manifest.materials).map(name => [name, [] as string[]]))
for (const file of (await readdir(`${OUT}/materials`)).sort()) {
  const [name, map] = file.split('.')
  if (name && map) materialMaps[name]?.push(map)
}
await writeFile('src/engine/material-maps.json', JSON.stringify(materialMaps, null, 2) + '\n')

const line = (c: Credit) => `- [${c.title.replace(/[[\]]/g, '')}](${c.url}) by ${c.author}, ${c.license}`
await writeFile('CREDITS.md', `# Credits\n\nGenerated by \`npm run assets\`.\n\n${credits.map(line).sort().join('\n')}\n`)

if (failures.length > 0) {
  console.error(`\nfailed:\n${failures.join('\n')}`)
  process.exit(1)
}
