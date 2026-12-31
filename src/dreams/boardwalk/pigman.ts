import { BoxGeometry, CanvasTexture, Group, Mesh, MeshBasicMaterial, NearestFilter, SRGBColorSpace } from 'three'
import { dice } from '../../engine/kit.ts'

const PIXEL = 1.9 / 32
const LIGHT = { left: 0.68, right: 0.68, top: 1, bottom: 0.5, front: 0.86, back: 0.8 }
const SIDES = ['left', 'right', 'top', 'bottom', 'front', 'back'] as const
type Side = (typeof SIDES)[number]

const PINK = '#f0a5a2'
const ROSE = '#db7f80'
const DARK = '#8c4a4e'
const CLOTH = '#5d4327'
const BELT = '#c9a13b'

type Picture = (x: number, y: number, side: Side) => string
type Size = readonly [width: number, height: number, depth: number]

const random = dice(4)
const part = ([w, h, d]: Size, picture: Picture) => {
  const materials = SIDES.map(side => {
    const canvas = document.createElement('canvas')
    canvas.width = side === 'left' || side === 'right' ? d : w
    canvas.height = side === 'top' || side === 'bottom' ? d : h
    const context = canvas.getContext('2d')!
    for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
      context.fillStyle = picture(x, y, side)
      context.fillRect(x, y, 1, 1)
      context.fillStyle = `rgb(60 10 10 / ${random.between(0, 0.13)})`
      context.fillRect(x, y, 1, 1)
      context.fillStyle = `rgb(0 0 0 / ${1 - LIGHT[side]})`
      context.fillRect(x, y, 1, 1)
    }
    const map = new CanvasTexture(canvas)
    map.magFilter = map.minFilter = NearestFilter
    map.generateMipmaps = false
    map.colorSpace = SRGBColorSpace
    return new MeshBasicMaterial({ map })
  })
  return new Mesh(new BoxGeometry(w * PIXEL, h * PIXEL, d * PIXEL), materials)
}

const face: Picture = (x, y, side) => {
  if (side !== 'front') return PINK
  if (y === 3 && (x === 0 || x === 7)) return '#ffffff'
  if (y === 3 && (x === 1 || x === 6)) return '#1c1012'
  return PINK
}
const snout: Picture = (x, y, side) => side === 'front' && y === 1 && (x === 0 || x === 3) ? DARK : ROSE
const chest: Picture = (_x, y) => y === 10 ? BELT : y > 10 ? CLOTH : PINK
const arm: Picture = (_x, y) => y > 9 ? ROSE : PINK
const leg: Picture = (_x, y) => y < 6 ? CLOTH : y > 9 ? DARK : PINK

/** Hangs a limb from its top, so that it swings from the shoulder or hip. */
const limb = (size: Size, picture: Picture, x: number, y: number) => {
  const joint = new Group()
  const mesh = part(size, picture)
  mesh.position.y = (-size[1] / 2 + 1) * PIXEL
  joint.position.set(x * PIXEL, y * PIXEL, 0)
  joint.add(mesh)
  return joint
}

/** `run` only animates him. Moving `body` is up to the caller. */
export const pigman = () => {
  const body = new Group()
  const torso = part([8, 12, 4], chest)
  torso.position.y = 18 * PIXEL
  const head = new Group()
  head.position.y = 24 * PIXEL
  const skull = part([8, 8, 8], face)
  skull.position.y = 4 * PIXEL
  const nose = part([4, 3, 1], snout)
  nose.position.set(0, 2.5 * PIXEL, 4.5 * PIXEL)
  const ears = [-1, 1].map(s => {
    const ear = part([1, 3, 3], () => ROSE)
    ear.position.set(s * 4.5 * PIXEL, 7 * PIXEL, 0)
    ear.rotation.z = s * 0.35
    return ear
  })
  head.add(skull, nose, ...ears)
  const arms = [limb([4, 12, 4], arm, -6, 23), limb([4, 12, 4], arm, 6, 23)] as const
  const legs = [limb([4, 12, 4], leg, -2, 11), limb([4, 12, 4], leg, 2, 11)] as const
  body.add(torso, head, ...arms, ...legs)

  let [stride, hurt] = [0, 0]
  const skins: MeshBasicMaterial[] = []
  body.traverse(piece => { if (piece instanceof Mesh) skins.push(...piece.material as MeshBasicMaterial[]) })
  return {
    body,
    /** Turns him red for a moment. It only shows while `run` is being called. */
    flinch() { hurt = 0.4 },
    run(seconds: number, speed: number) {
      hurt = Math.max(0, hurt - seconds)
      for (const skin of skins) skin.color.set(hurt > 0 ? '#ff7a7a' : 'white')
      stride += seconds * speed * 1.75
      const swing = Math.sin(stride) * Math.min(1, speed / 5.2)
      legs[0].rotation.x = swing * 0.95
      legs[1].rotation.x = -swing * 0.95
      arms[0].rotation.x = -swing * 1.1
      arms[1].rotation.x = swing * 1.1
      head.rotation.x = Math.sin(stride * 2) * 0.04
    },
  }
}
