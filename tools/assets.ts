import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { getBounds, type Document, type Mesh } from '@gltf-transform/core'
import { dedup, dequantize, flatten, join, metalRough, prune, simplify, textureCompress, transformMesh, unpartition, weld } from '@gltf-transform/functions'
import { MeshoptSimplifier } from 'meshoptimizer'
import sharp from 'sharp'
import { Euler, Matrix4, Quaternion, Vector3 } from 'three'
import { LOOP_MARGIN, manifest } from '../assets.manifest.ts'
import { io, read } from './gltf.ts'
import { fetchMaterial, fetchModel, fetchSky, fetchSound, type Credit, type SoundSource } from './sources.ts'

const OUT = 'public/assets'
/** Bump after changing how assets are built, or cached ones won't be rebuilt. */
const BUILD = '4'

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

/** `standUp` for models with a skeleton. It measures the joints and scales a parent node, leaving the skeleton alone. */
const scaleWhole = (doc: Document, height: number | undefined) => {
  if (height === undefined) return
  const scene = doc.getRoot().listScenes()[0]!
  const joints = doc.getRoot().listSkins().flatMap(s => s.listJoints()).filter(j => /(HeadTop_End|Foot)_\d+$/.test(j.getName())).map(j => j.getWorldTranslation())
  const heights = joints.map(j => j[1])
  const [low, high] = [Math.min(...heights), Math.max(...heights)]
  const scale = height / (high - low)
  const [x, , z] = joints[0]!
  const parent = doc.createNode('whole').setScale([scale, scale, scale]).setTranslation([-x * scale, -low * scale, -z * scale])
  for (const child of scene.listChildren()) parent.addChild(child)
  scene.addChild(parent)
}

type Lock = Record<string, { built: string; credit: Credit }>
const LOCK = 'assets.lock.json'
/** What each committed asset was built from, so that a fresh clone only builds what has changed. */
const lock = JSON.parse(await readFile(LOCK, 'utf8')) as Lock

const cached = async (kind: string, name: string, entry: unknown, build: () => Promise<Credit>): Promise<Credit> => {
  const key = `${kind}/${name}`
  const built = createHash('sha1').update(BUILD + JSON.stringify(entry)).digest('hex')
  const files = (await readdir(`${OUT}/${kind}`)).filter(f => f.startsWith(`${name}.`))
  const known = lock[key]
  if (known?.built === built && files.length > 0) return known.credit
  for (const f of files) await rm(`${OUT}/${kind}/${f}`)
  const credit = await build()
  lock[key] = { built, credit }
  return credit
}

for (const dir of [`${OUT}/models`, `${OUT}/materials`, `${OUT}/skies`, `${OUT}/sounds`, '.cache']) await mkdir(dir, { recursive: true })
await MeshoptSimplifier.ready

for (const kind of ['models', 'materials', 'skies', 'sounds'] as const) for (const file of await readdir(`${OUT}/${kind}`)) {
  if (!(file.split('.')[0]! in manifest[kind])) await rm(`${OUT}/${kind}/${file}`)
}

type Kind = 'models' | 'materials' | 'skies' | 'sounds' | 'libraries'
const credits: (Omit<Credit, 'license'> & { license: Credit['license'] | 'MIT' | 'OFL' | 'Apache'; kind: Kind; name: string })[] = [
  { kind: 'libraries', name: 'ezTree', title: 'EZ-Tree', author: 'Daniel Greenheck', license: 'MIT', url: 'https://github.com/dgreenheck/ez-tree' },
  { kind: 'libraries', name: 'googleSansFlex', title: 'Google Sans Flex', author: 'Google', license: 'OFL', url: 'https://fonts.google.com/specimen/Google+Sans+Flex' },
  { kind: 'libraries', name: 'shareTechMono', title: 'Share Tech Mono', author: 'Carrois Type Design', license: 'OFL', url: 'https://fonts.google.com/specimen/Share+Tech+Mono' },
  { kind: 'libraries', name: 'arimo', title: 'Arimo', author: 'Steve Matteson', license: 'OFL', url: 'https://fonts.google.com/specimen/Arimo' },
  { kind: 'libraries', name: 'archivo', title: 'Archivo', author: 'Omnibus-Type', license: 'OFL', url: 'https://fonts.google.com/specimen/Archivo' },
  { kind: 'libraries', name: 'materialDesignIcons', title: 'Material Design Icons', author: 'Pictogrammers', license: 'Apache', url: 'https://pictogrammers.com/library/mdi/' },
]
const failures: string[] = []
const attempt = async (kind: Kind, name: string, credit: Promise<Credit>) => {
  try { credits.push({ kind, name, ...await credit }) } catch (e) { failures.push(`${name}: ${e instanceof Error ? e.message : e}`) }
}

for (const [name, model] of Object.entries(manifest.models)) {
  await attempt('models', name, cached('models', name, model, async () => {
    const { files, credit } = await fetchModel(model.source)
    const doc = await read(files)
    doc.setLogger({ debug() {}, info() {}, warn() {}, error: console.error })
    for (const mesh of doc.getRoot().listMeshes()) for (const part of mesh.listPrimitives()) {
      if (model.without?.includes(part.getMaterial()?.getName() ?? '')) mesh.removePrimitive(part)
    }
    const { parts } = model
    if (parts) for (const node of doc.getRoot().listNodes()) {
      const mesh = node.getMesh()
      if (!mesh) continue
      if (parts.includes(mesh.getName())) node.setName(mesh.getName())
      else mesh.dispose()
    }
    if (model.animated) {
      const { skin } = model.animated
      doc.getRoot().listSkins().forEach((s, i) => {
        if (i !== skin) for (const node of doc.getRoot().listNodes()) if (node.getSkin() === s) node.dispose()
      })
      await doc.transform(metalRough(), dequantize(), prune())
      scaleWhole(doc, model.height)
    } else {
      for (const part of [...doc.getRoot().listAnimations(), ...doc.getRoot().listSkins()]) part.dispose()
      await doc.transform(metalRough(), dequantize(), flatten(), dedup())
      unshare(doc)
      standUp(doc, model.turn ?? [0, 0, 0], model.height)
      if (model.isFlat) for (const mesh of doc.getRoot().listMeshes()) for (const part of mesh.listPrimitives()) part.setAttribute('NORMAL', null).setAttribute('TANGENT', null)
      await doc.transform(...parts ? [] : [join()], weld())
    }
    const before = countTriangles(doc)
    const ratio = (model.triangles ?? Infinity) / before
    if (ratio < 1) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.05 }))
    const size = model.textureSize ?? 512
    await doc.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [size, size], quality: 82 }), prune(), unpartition())
    const glb = await io.writeBinary(doc)
    await writeFile(`${OUT}/models/${name}.glb`, glb)
    console.log(`${name.padEnd(15)} ${Math.round(before)} -> ${Math.round(countTriangles(doc))} triangles, ${Math.round(glb.length / 1024)} KB`)
    return credit
  }))
}
for (const [name, material] of Object.entries(manifest.materials)) {
  await attempt('materials', name, cached('materials', name, material, async () => {
    const size = material.textureSize ?? 1024
    const { maps, credit } = await fetchMaterial(material.source, size)
    for (const [map, bytes] of maps) await sharp(bytes).resize(size, size).webp({ quality: 85 }).toFile(`${OUT}/materials/${name}.${map}.webp`)
    console.log(`${name.padEnd(15)} ${[...maps.keys()].join(' ')}`)
    return credit
  }))
}
for (const [name, sky] of Object.entries(manifest.skies)) {
  await attempt('skies', name, cached('skies', name, sky, async () => {
    const { hdr, credit } = await fetchSky(sky.source)
    await writeFile(`${OUT}/skies/${name}.hdr`, hdr)
    return credit
  }))
}

const ffmpeg = (...args: string[]) => execFileSync('ffmpeg', ['-hide_banner', '-y', ...args], { stdio: ['ignore', 'ignore', 'pipe'], encoding: 'utf8' })
/** Seconds of overlap between the end of a loop and its start. */
const BLEND = 4
/** Fades the last seconds into the first ones. It then repeats a little of the start, which `loopSound` steps over. */
const blendEnds = (seconds: number) => [
  'asplit[a][b]',
  `[a]atrim=0:${seconds},afade=t=in:d=${BLEND}:curve=qsin[start]`,
  `[b]atrim=${seconds}:${seconds + BLEND},asetpts=PTS-STARTPTS,afade=t=out:d=${BLEND}:curve=qsin[end]`,
  '[start][end]amix=inputs=2:duration=longest:normalize=0,asplit[whole][again]',
  `[again]atrim=0:${LOOP_MARGIN * 2}[more]`,
  '[whole][more]concat=n=2:v=0:a=1',
].join(';')

for (const [name, sound] of Object.entries(manifest.sounds) as [string, { source: SoundSource; from?: number; seconds?: number; below?: number; above?: number; speed?: number; isLoop?: true }][]) {
  await attempt('sounds', name, cached('sounds', name, sound, async () => {
    const { mp3, credit } = await fetchSound(sound.source)
    const [raw, out] = [`.cache/${name}.mp3`, `${OUT}/sounds/${name}.mp3`]
    await writeFile(raw, mp3)
    const cut = [...sound.from ? ['-ss', `${sound.from}`] : [], ...sound.seconds ? ['-t', `${sound.seconds + (sound.isLoop ? BLEND : 0)}`] : []]
    const trim = 'silenceremove=start_periods=1:start_threshold=-45dB'
    const shape = [
      'aresample=44100', trim,
      ...sound.speed ? [`asetrate=${44100 * sound.speed}`, 'aresample=44100'] : [],
      ...sound.below ? [`lowpass=f=${sound.below}`, `lowpass=f=${sound.below}`] : [],
      ...sound.above ? [`highpass=f=${sound.above}`, `highpass=f=${sound.above}`] : [],
      ...sound.isLoop && sound.seconds ? [blendEnds(sound.seconds)] : [],
    ].join()
    const loudness = spawnSync('ffmpeg', ['-hide_banner', ...cut, '-i', raw, '-af', `${shape},volumedetect`, '-f', 'null', '-'], { encoding: 'utf8' }).stderr
    const peak = Number(/max_volume: (-?[\d.]+) dB/.exec(loudness)?.[1] ?? 0)
    ffmpeg(...cut, '-i', raw, '-af', `${shape},volume=${-3 - peak}dB`, '-ac', '1', '-b:a', '96k', '-map_metadata', '-1', out)
    console.log(`${name.padEnd(15)} ${credit.title} (${credit.license}), peak was ${peak} dB`)
    return credit
  }))
}

const materialMaps = Object.fromEntries(Object.keys(manifest.materials).map(name => [name, [] as string[]]))
for (const file of (await readdir(`${OUT}/materials`)).sort()) {
  const [name, map] = file.split('.')
  if (name && map) materialMaps[name]?.push(map)
}
await writeFile('src/engine/material-maps.json', JSON.stringify(materialMaps, null, 2) + '\n')

const isWanted = (key: string) => { const [kind, name] = key.split('/') as [keyof typeof manifest, string]; return name in manifest[kind] }
await writeFile(LOCK, JSON.stringify(Object.fromEntries(Object.entries(lock).filter(([key]) => isWanted(key)).toSorted(([a], [b]) => a.localeCompare(b))), null, 2) + '\n')

await writeFile('src/credits.json', JSON.stringify(credits.toSorted((a, b) => a.title.localeCompare(b.title)), null, 2) + '\n')

const line = (c: (typeof credits)[number]) => `- [${c.title.replace(/[[\]]/g, '')}](${c.url}) by ${c.author}, ${c.license}`
await writeFile('CREDITS.md', `# Credits\n\nGenerated by \`npm run assets\`.\n\n${credits.map(line).sort().join('\n')}\n`)

if (failures.length > 0) {
  console.error(`\nfailed:\n${failures.join('\n')}`)
  process.exit(1)
}
