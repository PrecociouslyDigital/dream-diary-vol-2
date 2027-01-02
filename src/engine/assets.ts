import {
  DefaultLoadingManager, EquirectangularReflectionMapping, MeshStandardMaterial, NoColorSpace, RepeatWrapping, SRGBColorSpace, TextureLoader,
  type AnimationClip, type DataTexture, type Group, type MeshStandardMaterialParameters, type Object3D, type Texture,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'
import { manifest, type MaterialId, type ModelId, type SkyId, type SoundId } from '../../assets.manifest.ts'
import type { MaterialMap } from '../../tools/sources.ts'
import { keepTrying } from './download.ts'
import maps from './material-maps.json'

const textures = new TextureLoader()
const gltf = new GLTFLoader().register(parser => {
  // Decode through <img>, because some hosts' security policies block fetching blob: URLs.
  parser.textureLoader = new TextureLoader()
  return { name: 'images' }
})
const hdr = new HDRLoader()

/** Something the credits list. */
export type CreditId = ModelId | MaterialId | SkyId | SoundId | 'ezTree' | 'googleSansFlex' | 'shareTechMono' | 'arimo' | 'archivo' | 'materialDesignIcons'
const used = new Set<CreditId>()
export const use = (id: CreditId) => { used.add(id) }
/** The assets asked for while `load` ran. */
export const namesUsedBy = async (load: () => Promise<unknown>): Promise<ReadonlySet<CreditId>> => {
  used.clear()
  await load()
  return new Set(used)
}

let arrivedSoFar = 0
/** Reports the progress, from 0 to 1, of downloads started after this call. It replaces the last watcher. Call it when nothing else is downloading. */
export const watchDownloads = (onProgress: (arrived: number) => void) => {
  const before = arrivedSoFar
  DefaultLoadingManager.onProgress = (_, arrived, asked) => {
    arrivedSoFar = arrived
    onProgress((arrived - before) / (asked - before))
  }
}

const once = <K extends CreditId, V>(load: (key: K) => Promise<V>) => {
  const loaded = new Map<K, Promise<V>>()
  return (key: K) => {
    use(key)
    const value = loaded.get(key) ?? load(key)
    loaded.set(key, value)
    return value
  }
}

const loadModel = once((id: ModelId) => keepTrying(id, () => gltf.loadAsync(`assets/models/${id}.glb`)))
/** A clone, which still shares geometry and materials with every other clone. */
export const model = async (id: ModelId): Promise<Group> => (await loadModel(id)).scene.clone()

/** Use instead of `model` for models with a skeleton. */
export const actor = async (id: ModelId): Promise<{ body: Object3D; clips: AnimationClip[] }> => {
  const { scene, animations } = await loadModel(id)
  return { body: cloneSkinned(scene), clips: animations }
}

const loadMap = async (id: MaterialId, map: MaterialMap): Promise<Texture> => {
  const texture = await keepTrying(`${id}.${map}`, () => textures.loadAsync(`assets/materials/${id}.${map}.webp`))
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.colorSpace = map === 'color' ? SRGBColorSpace : NoColorSpace
  texture.repeat.setScalar(1 / manifest.materials[id].metres)
  texture.anisotropy = 8
  return texture
}

const SLOTS: Record<MaterialMap, 'map' | 'normalMap' | 'roughnessMap' | 'metalnessMap' | 'alphaMap'> = {
  color: 'map', normal: 'normalMap', roughness: 'roughnessMap', metalness: 'metalnessMap', opacity: 'alphaMap',
}

/** A tiling material for geometry whose UVs are in metres. */
export const material = async (id: MaterialId, tweaks: MeshStandardMaterialParameters = {}): Promise<MeshStandardMaterial> => {
  use(id)
  const available = maps[id] as MaterialMap[]
  const slots = await Promise.all(available.map(async map => [SLOTS[map], await loadMap(id, map)] as const))
  const metalness = available.includes('metalness') ? 1 : 0
  return new MeshStandardMaterial({ name: id, ...Object.fromEntries(slots), metalness, ...tweaks })
}

export const sky = once(async (id: SkyId): Promise<DataTexture> => {
  const texture = await keepTrying(id, () => hdr.loadAsync(`assets/skies/${id}.hdr`))
  texture.mapping = EquirectangularReflectionMapping
  return texture
})

/** Waits for textures to load. The library's trees are ready before their textures are. */
export const arrive = async (...textures: (Texture | null)[]) => {
  while (textures.some(texture => texture && !texture.image)) await new Promise(resolve => setTimeout(resolve, 20))
}
