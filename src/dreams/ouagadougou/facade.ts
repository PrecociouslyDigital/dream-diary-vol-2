import { CanvasTexture, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace } from 'three'
import { dice } from '../../engine/kit.ts'
import { normalsFrom } from './surfaces.ts'

/** One window's share of a wall, in metres. */
export const BAY = { wide: 3, tall: 3.2 } as const
const BAYS = 8
const PIXELS = 64

/** Walls of windows for buildings in the distance. Expects UVs in metres and vertex colours, as `Quads` makes them. */
export const facadeMaterial = (): MeshStandardMaterial => {
  const canvas = Object.assign(document.createElement('canvas'), { width: BAYS * PIXELS, height: BAYS * PIXELS })
  const context = canvas.getContext('2d')!
  const random = dice(31)
  const lit = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height })
  const glow = lit.getContext('2d')!
  glow.fillStyle = '#000000'
  glow.fillRect(0, 0, lit.width, lit.height)
  const fill = (colour: string, x: number, y: number, wide: number, tall: number) => { context.fillStyle = colour; context.fillRect(x, y, wide, tall) }
  fill('#ffffff', 0, 0, canvas.width, canvas.height)
  for (let row = 0; row < BAYS; row++) for (let column = 0; column < BAYS; column++) {
    const [x, y] = [column * PIXELS, row * PIXELS]
    const isRecessed = column % 4 === 3
    fill(isRecessed ? '#b9b9b9' : '#f2f2f2', x, y, PIXELS, PIXELS)
    fill('#cfcfcf', x, y, PIXELS, 4)
    const [left, top, wide, tall] = isRecessed ? [6, 10, 52, 34] : [12, 14, 40, 30]
    fill('#2b3238', x + left, y + top, wide, tall)
    if (random.chance(0.4)) fill(random.pick(['#8f8a80', '#a9a295', '#6f7a80']), x + left, y + top, wide * random.pick([0.5, 1]), tall * random.between(0.3, 1))
    if (random.chance(0.16)) {
      glow.fillStyle = random.pick(['#ffbe6e', '#ffd9a0', '#ffa552'])
      glow.fillRect(x + left, y + top, wide, tall)
    }
    fill('#dddddd', x + left + wide / 2 - 1, y + top, 2, tall)
    fill('#e6e6e6', x + left - 2, y + top + tall, wide + 4, 3)
    if (isRecessed) fill('#8b8b8b', x + 2, y + 44, 60, 14)
    else if (random.chance(0.45)) fill('#c6c8c8', x + random.between(16, 34), y + 50, 15, 10)
  }
  // Windows are set back into the wall, and their sills stick out.
  const height = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height }).getContext('2d')!
  height.fillStyle = '#b0b0b0'
  height.fillRect(0, 0, canvas.width, canvas.height)
  for (let row = 0; row < BAYS; row++) for (let column = 0; column < BAYS; column++) {
    const [x, y] = [column * PIXELS, row * PIXELS]
    const [left, top, wide, tall] = column % 4 === 3 ? [6, 10, 52, 34] : [12, 14, 40, 30]
    height.fillStyle = '#202020'
    height.fillRect(x + left, y + top, wide, tall)
    height.fillStyle = '#ffffff'
    height.fillRect(x + left - 3, y + top + tall, wide + 6, 4)
    height.fillRect(x, y, PIXELS, 3)
  }
  const [map, emissiveMap] = [canvas, lit].map(picture => {
    const texture = new CanvasTexture(picture)
    texture.wrapS = texture.wrapT = RepeatWrapping
    texture.colorSpace = SRGBColorSpace
    texture.anisotropy = 8
    texture.repeat.set(1 / (BAY.wide * BAYS), 1 / (BAY.tall * BAYS))
    return texture
  }) as [CanvasTexture, CanvasTexture]
  const normalMap = new CanvasTexture(normalsFrom(height, 2))
  normalMap.wrapS = normalMap.wrapT = RepeatWrapping
  normalMap.repeat.copy(map.repeat)
  normalMap.anisotropy = 8
  return new MeshStandardMaterial({ map, normalMap, emissiveMap, emissive: '#ffffff', emissiveIntensity: 1.1, vertexColors: true, roughness: 0.85 })
}
