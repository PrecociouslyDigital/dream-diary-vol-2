import { CanvasTexture, SRGBColorSpace } from 'three'
import { dice } from '../../engine/kit.ts'

/** How many tiles across and up, and how many pixels one takes. */
const TILES = { across: 150, up: 54, each: 9 } as const
type Hue = 'night' | 'dawn' | 'gold' | 'sun' | 'stone' | 'shade' | 'ivy' | 'river' | 'foam' | 'red' | 'cream'
const GLASS: Record<Hue, readonly string[]> = {
  night: ['#1d3f57', '#234a63', '#1a374d'], dawn: ['#c98b52', '#d39a5e', '#bd7c47'], gold: ['#d8ab4e', '#e3ba62', '#c99b40'], sun: ['#f3dfa4', '#f0d68f'],
  stone: ['#b9c3cb', '#aab5be', '#c6cfd6'], shade: ['#7d8a95', '#717e89'], ivy: ['#3f7a4a', '#4c8a55', '#33673e'], river: ['#2b7f88', '#358f97', '#246f78'], foam: ['#a9d4d0', '#8fc4c2'],
  red: ['#8e2a24', '#9c332b', '#7e231f'], cream: ['#e8dcc0', '#efe5cd'],
}

/** Which colour of glass goes at a spot. `x` runs from -1 to 1, and `y` from 0 at the bottom to 1. */
type Picture = (x: number, y: number) => Hue
const rays = (x: number, y: number, from: number, count: number) => Math.floor((Math.atan2(y - from, x) / Math.PI + 1) * count) % 2 === 0
const edged = (picture: Picture): Picture => (x, y) => Math.abs(x) > 0.975 || y < 0.05 || y > 0.95 ? 'gold' : Math.abs(x) > 0.955 || y < 0.09 || y > 0.91 ? 'red' : picture(x, y)

/** The great arch, with the sun in it and the river running through. */
const arch: Picture = (x, y) => {
  const X = x * 1.4
  const [opening, sun] = [(X / 0.5) ** 2 + (Math.max(0, y - 0.16) / 0.55) ** 2, Math.hypot(X, y - 0.42)]
  const isInside = Math.abs(X) < 0.5 && opening < 1
  if (y < 0.24 + 0.012 * Math.sin(x * 40)) return Math.sin(x * 26 + Math.sin(y * 70) * 2) * Math.sin(y * 110) > 0.45 ? 'foam' : Math.abs(X) < 0.1 + (0.24 - y) * 0.7 ? 'gold' : 'river'
  if (isInside) return sun < 0.13 ? 'sun' : sun < 0.16 ? 'gold' : rays(X, y, 0.42, 22) ? 'dawn' : 'gold'
  if (Math.abs(X) < 1.02 && y < 0.8) return y > 0.76 ? 'shade' : opening < 1.16 && Math.sin(x * 50) + Math.sin(y * 31) > -0.5 ? 'ivy' : Math.sin(x * 33) > 0.93 ? 'shade' : 'stone'
  return y < 0.5 + 0.2 * Math.sin(Math.abs(x) * 7) ? 'ivy' : rays(X, y, 0.3, 30) ? 'night' : 'river'
}

/** Cranes, chimneys and boats along the river. */
const docks: Picture = (x, y) => {
  if (y < 0.26) return Math.sin(x * 30 + y * 60) * Math.sin(y * 120) > 0.5 ? 'foam' : 'river'
  for (const [at, tall] of [[-0.74, 0.74], [-0.5, 0.64], [0.56, 0.78]] as const) {
    if (Math.abs(x - at) < 0.018 && y < tall) return 'red'
    if (y > tall - 0.045 && y < tall && x > at - 0.06 && x < at + 0.24) return 'red'
    if (Math.abs(x - at - 0.2) < 0.005 && y < tall && y > tall - 0.25) return 'shade'
  }
  for (const [at, wide, tall] of [[-0.25, 0.09, 0.62], [-0.06, 0.07, 0.72], [0.12, 0.1, 0.55], [0.34, 0.08, 0.66], [0.84, 0.09, 0.6], [-0.9, 0.06, 0.56]] as const) if (Math.abs(x - at) < wide && y < tall) return Math.floor(y * 36) % 3 === 0 && Math.floor(x * 110) % 2 === 0 ? 'gold' : 'stone'
  if (y < 0.34) return 'shade'
  return Math.hypot(x * 1.4 - 0.3, y - 0.34) < 0.42 ? 'gold' : rays(x * 1.4 - 0.3, y, 0.3, 26) ? 'dawn' : 'cream'
}

/** Wheat and a rising sun. */
const harvest: Picture = (x, y) => {
  const out = Math.hypot(x * 1.4, y - 0.12)
  for (let i = -6; i <= 6; i++) {
    const stalk = i * 0.15 + (y - 0.1) * i * 0.03
    const away = Math.abs(x - stalk)
    if (away < 0.006 && y < 0.72) return 'ivy'
    if (y > 0.48 && y < 0.8 && away < 0.03 * (1 - ((y - 0.64) / 0.17) ** 2)) return Math.floor(y * 54) % 2 === 0 ? 'gold' : 'sun'
  }
  if (y < 0.16) return 'ivy'
  if (out < 0.5) return 'red'
  return out < 0.54 ? 'gold' : rays(x * 1.4, y, 0.12, 28) ? 'cream' : 'dawn'
}

const PICTURES = { arch, docks, harvest } as const
export type MosaicName = keyof typeof PICTURES
/** Metres tall for each metre across. */
export const MOSAIC_SHAPE = TILES.up / TILES.across

/** A mosaic of small glass tiles. */
export const layMosaic = (name: MosaicName): CanvasTexture => {
  const { across, up, each } = TILES
  const canvas = Object.assign(document.createElement('canvas'), { width: across * each, height: up * each })
  const pen = canvas.getContext('2d')!
  const random = dice(name.length * 7)
  pen.fillStyle = '#4b4740'
  pen.fillRect(0, 0, canvas.width, canvas.height)
  const picture = edged(PICTURES[name])
  for (let row = 0; row < up; row++) for (let i = 0; i < across; i++) {
    pen.fillStyle = random.pick(GLASS[picture((i + 0.5) / across * 2 - 1, 1 - (row + 0.5) / up)] as [string, ...string[]])
    pen.globalAlpha = random.between(0.86, 1)
    pen.fillRect(i * each + 1 + random.between(-0.4, 0.4), row * each + 1 + random.between(-0.4, 0.4), each - 1.6, each - 1.6)
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}
