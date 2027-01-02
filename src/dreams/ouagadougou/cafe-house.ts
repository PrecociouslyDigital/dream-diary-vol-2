import { CanvasTexture, Color, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, Vector3, type Material } from 'three'
import { dice } from '../../engine/kit.ts'
import type { Tuft } from '../../engine/leaves.ts'
import { patchOne } from '../../engine/light.ts'
import type { Quads, Spot } from '../../engine/quads.ts'
import { HIGH, TERRACE } from './plaza-plan.ts'

/** An opening with a pointed arch. `middle` and `half` are along x, and the rest are heights. Its sides are straight up to `spring`. `round` is the radius of each side of the arch, measured in half widths. */
type Lancet = { middle: number; half: number; sill: number; spring: number; round: number }
const archAt = ({ half, spring, round }: Lancet, across: number) => {
  const radius = half * round
  return spring + Math.sqrt(Math.max(0, radius ** 2 - (Math.abs(across) + radius - half) ** 2))
}
const PIECES = 14
/** Points along the arch from left to right, moved `out` metres away from the opening. */
const archOf = (lancet: Lancet, out = 0): (readonly [x: number, y: number])[] => {
  const wider = { ...lancet, half: lancet.half + out, round: (lancet.half * lancet.round + out) / (lancet.half + out) }
  return Array.from({ length: PIECES + 1 }, (_, i) => {
    // The points bunch up at the sides, where the arch is steepest.
    const across = -Math.cos(i / PIECES * Math.PI) * wider.half
    return [lancet.middle + across, archAt(wider, across)] as const
  })
}

const BAY = 5.6
const DOOR: Lancet = { middle: 0, half: 1.2, sill: 0.02, spring: 2.5, round: 1.7 }
const pairOf = (sill: number, spring: number, half: number, apart: number): Lancet[] => [-apart, apart].map(middle => ({ middle, half, sill, spring, round: 2 }))
const DOWNSTAIRS = pairOf(0.95, 3, 0.66, 0.98)
const UPSTAIRS = pairOf(6.1, 7.4, 0.5, 0.85)

/** One part of the house. `from` and `to` are along x in the scene, and `back` is how far it is set back from the terrace. */
type Part = { from: number; to: number; back: number; tall: number; doors?: readonly number[] }
const middle = (TERRACE.left + TERRACE.right) / 2
const PARTS: readonly Part[] = [
  { from: middle - BAY * 3, to: middle + BAY * 3, back: 0, tall: 5.7, doors: [1, 4] },
  { from: middle - BAY * 7, to: middle - BAY * 3, back: 2.6, tall: 9.6 }, { from: middle - BAY * 12, to: middle - BAY * 7, back: 6, tall: 5.7 },
  { from: middle + BAY * 3, to: middle + BAY * 6, back: 3.4, tall: 9.6 }, { from: middle + BAY * 7.2, to: middle + BAY * 12.2, back: 7, tall: 5.7 },
]
const TOWER = { from: middle + BAY * 6, wide: BAY * 1.2, back: 1.8, tall: 17.5 } as const
/** Everything but the middle part stands on the hillside, this far below the terrace. */
const FOOT = -46
/** The house's footprint, which trees must stay out of. */
export const HOUSE = { left: middle - BAY * 12 - 4, right: middle + BAY * 12.2 + 4, front: TERRACE.back, deep: 15 } as const

type Materials = { ashlar: Material; trim: Material; wood: Material }
const [WALL, PIER, TRIM, WOOD, BARE, WHITE] = [new Color('#d9c8ae'), new Color('#b9ab97'), new Color('#e6dcc9'), new Color('#34493f'), new Color('#000000'), new Color('#ffffff')]

/** Window glass with a warm room behind it. The room is a flat picture set further back, so it shifts against the frames as you walk past. A pane with curtains across its lower half has their measurements as its vertex colour: the height of the sill, the middle of the window along x, and half its width. Black means no curtains. */
const roomBehindGlass = (): MeshStandardMaterial => {
  const [WIDE, TALL, METRES] = [1024, 512, BAY * 2] as const
  const pen = Object.assign(document.createElement('canvas'), { width: WIDE, height: TALL }).getContext('2d')!
  const random = dice(51)
  const metre = WIDE / METRES
  const fill = (colour: string, x: number, y: number, wide: number, tall: number) => { pen.fillStyle = colour; pen.fillRect(x * metre, TALL - (y + tall) * metre, wide * metre, tall * metre) }
  fill('#5b3d22', 0, 0, METRES, 5.6)
  fill('#2c1c10', 0, 0, METRES, 1.15)
  fill('#6b4a2a', 0, 1.15, METRES, 0.07)
  for (let x = 0; x < METRES; x += 0.56) fill('#3a2615', x + 0.05, 0.15, 0.46, 0.85)
  fill('#24160c', 1, 1.3, 3.4, 2.1)
  for (const y of [1.36, 2.02, 2.68]) {
    fill('#7a552f', 1, y - 0.05, 3.4, 0.05)
    for (let x = 1.06; x < 4.3; x += random.between(0.09, 0.17)) fill(random.pick(['#7f9a4e', '#c98b3a', '#9c3f2a', '#e0c890', '#4a6b62']), x, y, 0.07, random.between(0.2, 0.44))
  }
  for (const [x, y, w, h] of [[5.3, 1.9, 0.8, 1], [6.4, 2.1, 1.1, 0.8], [9.3, 1.8, 0.9, 1.2]] as const) { fill('#a47c3e', x, y, w, h); fill(random.pick(['#8c5a3c', '#5f6e58', '#b08a58']), x + 0.07, y + 0.07, w - 0.14, h - 0.14) }
  fill('#150d07', 7.9, 0, 1.05, 2.35)
  for (const x of [1.6, 3.8, 6, 8.4, 10.4]) {
    const [cx, cy] = [x * metre, TALL - 3.05 * metre]
    const light = pen.createRadialGradient(cx, cy, 2, cx, cy, 1.9 * metre)
    light.addColorStop(0, 'rgba(255,214,140,0.9)')
    light.addColorStop(0.14, 'rgba(255,180,96,0.42)')
    light.addColorStop(1, 'rgba(255,160,80,0)')
    pen.fillStyle = light
    pen.fillRect(cx - 2 * metre, cy - 2 * metre, 4 * metre, 4 * metre)
    fill('#1a120b', x - 0.01, 3.2, 0.02, 2.4)
    fill('#fff0cc', x - 0.11, 2.95, 0.22, 0.2)
    fill('#33220f', x - 0.18, 3.13, 0.36, 0.1)
  }
  const room = new CanvasTexture(pen.canvas)
  room.colorSpace = SRGBColorSpace
  room.wrapS = room.wrapT = RepeatWrapping
  room.anisotropy = 4
  const glass = new MeshStandardMaterial({ color: '#77828c', vertexColors: true, metalness: 0.22, roughness: 0.07 })
  patchOne(glass, 'room behind glass', shader => {
    Object.assign(shader.uniforms, { room: { value: room } })
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform sampler2D room;\nvoid main() {').replace('#include <emissivemap_fragment>', `
	{
		vec3 at = ( ( vec4( - vViewPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz;
		vec3 way = at - cameraPosition;
		float up = at.y - ${HIGH.toFixed(2)};
		vec2 beyond = vec2( - at.x, up ) + vec2( - way.x, way.y ) / max( 0.2, way.z ) * 2.4;
		// Upstairs has the same room again.
		beyond.y = mod( beyond.y, 5.0 );
		vec3 seen = texture2D( room, beyond / vec2( ${METRES.toFixed(2)}, ${(TALL / metre).toFixed(2)} ) ).rgb;
		vec3 lit = seen * 0.85, cloth = vec3( 0.02 );
		float half_ = vColor.b;
		if ( half_ > 0.0 ) {
			// Where the eye meets the curtains, which hang a little behind the glass. Measured from the middle of the sill.
			vec2 hung = vec2( at.x - vColor.g, up - vColor.r ) + way.xy / max( 0.2, way.z ) * 0.12;
			const float ROD = 1.14;
			float side = sign( hung.x ), which = vColor.g * 1.7 + side * 3.1;
			float fallen = clamp( ( ROD - hung.y ) / ROD, 0.0, 1.0 );
			// A pair of them, which part towards the bottom.
			float inner = half_ * ( 0.03 + 0.2 * pow( fallen, 1.4 ) + 0.015 * sin( hung.y * 7.0 + which ) );
			float across = ( abs( hung.x ) - inner ) / ( half_ - inner );
			float uneven = across + 0.045 * sin( across * 8.0 + which ) * fallen + 0.012 * sin( hung.y * 5.0 + across * 14.0 + which ) * fallen;
			const float PLEATS = 6.0;
			float pleat = uneven * PLEATS;
			// Tight under the rings, and looser further down.
			float fold = 0.5 + 0.5 * cos( 6.2832 * pleat );
			fold = mix( pow( fold, 3.0 ), 0.7 * fold + 0.3 * ( 0.5 + 0.5 * sin( 6.2832 * pleat * 0.53 + which ) ), smoothstep( 0.0, 0.4, fallen ) );
			float soft = fwidth( hung.y ) + 0.002;
			float top = ROD - 0.032 - 0.022 * ( 1.0 - abs( cos( 3.1416 * pleat ) ) );
			float hem = 0.035 + 0.02 * fold + 0.014 * sin( across * 5.0 + which );
			float isCloth = smoothstep( hem - soft, hem + soft, hung.y ) * ( 1.0 - smoothstep( top - soft, top + soft, hung.y ) ) * smoothstep( -0.01, 0.01, across );
			float shade = ( 0.34 + 0.66 * fold ) * ( 1.0 - 0.25 * smoothstep( 0.016, 0.0, abs( hung.y - hem - 0.05 ) ) );
			lit = mix( lit, seen * 0.12 + vec3( 0.3, 0.2, 0.105 ) * shade, isCloth );
			cloth = mix( cloth, vec3( 0.6, 0.54, 0.44 ) * shade, isCloth );
			vec2 fromRing = vec2( ( fract( pleat + 0.5 ) - 0.5 ) / PLEATS * ( half_ - inner ), hung.y - ROD + 0.012 );
			float isBrass = max( 1.0 - smoothstep( 0.009, 0.009 + soft, abs( hung.y - ROD ) ), step( 0.0, across ) * ( 1.0 - smoothstep( 0.004, 0.004 + soft, abs( length( fromRing ) - 0.02 ) ) ) );
			lit = mix( lit, vec3( 0.1, 0.06, 0.02 ), isBrass );
			cloth = mix( cloth, vec3( 0.5, 0.34, 0.14 ), isBrass );
		}
		diffuseColor.rgb = cloth;
		totalEmissiveRadiance += lit;
	}`)
  })
  return glass
}

const DEEP = 0.34
/** A window or a glass door, set back into the wall. */
const buildLancet = ({ quad, wall, slab, box, world }: Spot, { trim, wood }: Materials, glass: Material, x: number, lancet: Lancet, isDoor: boolean) => {
  const { middle, half, sill, spring } = lancet
  const arch = archOf(lancet).map(([at, y]) => [at + x, y] as const)
  const [l, r] = [middle + x - half, middle + x + half]
  const outline = [[l, sill], ...arch, [r, sill]] as const
  for (const [i, [ax, ay]] of outline.slice(0, -1).entries()) {
    const [bx, by] = outline[i + 1]!
    quad(trim, TRIM, [bx, by, 0], [ax, ay, 0], [ax, ay, -DEEP], [bx, by, -DEEP])
  }
  const [inner, outer] = [0.03, 0.19].map(out => archOf(lancet, out).map(([at, y]) => [at + x, y] as const)) as [(readonly [number, number])[], (readonly [number, number])[]]
  const ends = [inner, outer].map(line => [[line[0]![0], spring - 0.35], ...line, [line.at(-1)![0], spring - 0.35]] as const)
  for (let i = 0; i + 1 < ends[0]!.length; i++) {
    const [a, b, c, d] = [ends[0]![i]!, ends[0]![i + 1]!, ends[1]![i + 1]!, ends[1]![i]!]
    quad(trim, TRIM, [...a, 0.09], [...b, 0.09], [...c, 0.09], [...d, 0.09])
    quad(trim, TRIM, [...d, 0.09], [...c, 0.09], [...c, 0], [...d, 0])
    quad(trim, TRIM, [...a, 0], [...b, 0], [...b, 0.09], [...a, 0.09])
  }
  for (const side of [l - 0.11, r + 0.11]) slab(trim, TRIM, [side, spring - 0.5, 0.07], [0.22, 0.16, 0.16])

  const curtains = isDoor ? BARE : new Color(sill, world([middle + x, 0, 0]).x, half)
  const [pane, frame] = [-DEEP + 0.06, -DEEP + 0.13]
  for (const [i, [ax, ay]] of arch.slice(0, -1).entries()) {
    const [bx, by] = arch[i + 1]!
    wall(glass, curtains, [ax, sill, pane], [bx, sill, pane], [bx, by, pane], [ax, ay, pane])
  }
  const bar = (at: number, y: number, wide: number, tall: number, deep = 0.07) => slab(wood, WOOD, [at, y, frame], [wide, tall, deep])
  const edge = archOf(lancet, -0.09).map(([at, y]) => [at + x, y] as const)
  for (let i = 0; i < PIECES; i++) {
    const [a, b, c, d] = [edge[i]!, edge[i + 1]!, arch[i + 1]!, arch[i]!]
    quad(wood, WOOD, [...a, frame + 0.035], [...b, frame + 0.035], [...c, frame + 0.035], [...d, frame + 0.035])
    quad(wood, WOOD, [...a, pane], [...b, pane], [...b, frame + 0.035], [...a, frame + 0.035])
  }
  for (const side of [l + 0.045, r - 0.045]) bar(side, sill, 0.09, spring - sill)
  bar(middle + x, sill, isDoor ? 0.15 : 0.05, archAt(lancet, 0) - sill - 0.05, 0.078)
  if (isDoor) {
    bar(middle + x, spring - 0.12, half * 2, 0.12, 0.1)
    bar(middle + x, sill, half * 2, 0.34, 0.086)
    for (const side of [-1, 1]) {
      for (const y of [0.95, 1.55]) bar(middle + x + side * half / 2, y, half, 0.04, 0.06)
      box(trim, new Color('#b08a4c'), [middle + x + side * 0.13, 0.92, frame + 0.08], [0.03, 0.34, 0.05])
    }
    slab(trim, TRIM, [middle + x, 0, 0.35], [half * 2 + 0.7, 0.02, 0.7])
    slab(trim, TRIM, [middle + x, 0, -DEEP / 2], [half * 2, 0.02, DEEP])
  } else {
    slab(trim, TRIM, [middle + x, sill - 0.1, -DEEP / 2], [half * 2, 0.1, DEEP])
    const rows = Math.round((spring - sill) / 0.5)
    for (let i = 0; i <= rows; i++) bar(middle + x, sill + (spring - sill) * i / rows - (i === 0 ? 0 : 0.02), half * 2, i === 0 ? 0.09 : 0.04, i === 0 ? 0.09 : 0.06)
    for (const side of [-1, 1]) bar(middle + x + side * half / 2, sill, 0.03, archAt(lancet, half / 2) - sill - 0.03, 0.05)
  }
}

/** One bay of wall with openings in it, from `low` up to `tall`. */
const buildBay = (spot: Spot, materials: Materials, glass: Material, x: number, wide: number, low: number, tall: number, openings: readonly (readonly Lancet[])[], isDoor: boolean) => {
  const { wall, slab } = spot
  const { ashlar, trim } = materials
  const fill = (x0: number, x1: number, a: number, b: number, top: number) => { if (x1 - x0 > 0.001) wall(ashlar, WALL, [x + x0, a, 0], [x + x1, b, 0], [x + x1, top, 0], [x + x0, top, 0]) }
  let floor = low
  for (const [storey, lancets] of openings.entries()) {
    const ceiling = storey === openings.length - 1 ? tall : 5.3
    let along = -wide / 2
    for (const lancet of lancets) {
      const { middle, half, sill } = lancet
      fill(along, middle - half, floor, floor, ceiling)
      fill(middle - half, middle + half, floor, floor, sill)
      const arch = archOf(lancet)
      for (const [i, [ax, ay]] of arch.slice(0, -1).entries()) fill(ax, arch[i + 1]![0], ay, arch[i + 1]![1], ceiling)
      along = middle + half
      buildLancet(spot, materials, glass, x, lancet, isDoor)
    }
    fill(along, wide / 2, floor, floor, ceiling)
    if (!isDoor) {
      const [{ half, sill, middle }] = lancets as [Lancet]
      slab(trim, TRIM, [x, sill - 0.16, 0.1], [(Math.abs(middle) + half) * 2 + 0.3, 0.16, 0.34])
    }
    floor = ceiling
  }
}

/** A cornice on small brackets, with a parapet over it. */
const crown = ({ slab, box }: Spot, { ashlar, trim }: Materials, l: number, r: number, tall: number) => {
  const [x, wide] = [(l + r) / 2, r - l]
  slab(trim, TRIM, [x, tall - 0.5, 0.06], [wide + 0.12, 0.12, 0.14])
  for (let at = l + 0.3; at < r - 0.1; at += 0.56) slab(trim, TRIM, [at, tall - 0.3, 0.16], [0.2, 0.3, 0.32])
  slab(trim, TRIM, [x, tall, 0.1], [wide + 0.5, 0.2, 0.72])
  box(ashlar, WALL, [x, tall + 0.2, -0.1], [wide, 0.75, 0.4])
  slab(trim, TRIM, [x, tall + 0.95, -0.1], [wide + 0.14, 0.12, 0.54])
}

const buttress = ({ slab, quad }: Spot, { ashlar, trim }: Materials, x: number, low: number, tall: number) => {
  const [half, STEP] = [0.4, 3.4]
  const stage = (from: number, to: number, out: number, next: number) => {
    slab(ashlar, PIER, [x, from, out / 2], [half * 2, to - from - 0.05, out])
    const [l, r, top] = [x - half - 0.05, x + half + 0.05, to + (out - next) * 1.3]
    quad(trim, TRIM, [l, to, out + 0.06], [r, to, out + 0.06], [r, top, next], [l, top, next])
    quad(trim, TRIM, [r, to, out + 0.06], [r, to, 0], [r, top, next], [r, top, next])
    quad(trim, TRIM, [l, to, 0], [l, to, out + 0.06], [l, top, next], [l, top, next])
    slab(trim, TRIM, [x, to - 0.1, out / 2 + 0.03], [half * 2 + 0.1, 0.1, out + 0.06])
  }
  stage(low, STEP, 0.95, 0.5)
  stage(STEP, tall - 1.1, 0.5, 0)
}

/** The café, and the rest of the big stone house it is in. The house runs on past both sides of the terrace, and closes off the view behind it. Ivy for its walls goes into `leaves`. */
export const buildCafeHouse = (quads: Quads, materials: Materials, leaves: Tuft[]) => {
  const glass = roomBehindGlass()
  const { ashlar, trim } = materials
  const random = dice(83)
  const lantern = new MeshStandardMaterial({ color: 'black', vertexColors: true, emissive: new Color(1, 0.72, 0.4), emissiveIntensity: 3 })
  for (const { from, to, back, tall, doors = [] } of PARTS) {
    // Facing the terrace, so x runs the other way.
    const spot = quads.at({ at: [to, HIGH, TERRACE.back + back], turn: [0, 180, 0] })
    const { wall, box, quad } = spot
    const wide = to - from
    const count = Math.round(wide / BAY)
    const low = back === 0 ? 0 : FOOT
    for (let i = 0; i < count; i++) {
      const isDoor = doors.includes(i)
      const x = (i + 0.5) * BAY
      buildBay(spot, materials, glass, x, BAY, low, tall, isDoor ? [[DOOR]] : tall > 7 ? [DOWNSTAIRS, UPSTAIRS] : [DOWNSTAIRS], isDoor)
      for (const [l, r] of isDoor ? [[x - BAY / 2, x - DOOR.half - 0.2], [x + DOOR.half + 0.2, x + BAY / 2]] as const : [[x - BAY / 2, x + BAY / 2]] as const) box(trim, TRIM, [(l + r) / 2, low, 0.05], [r - l, 0.45 - low, 0.12])
      if (isDoor) for (const side of [-1, 1]) {
        const at = x + side * 1.85
        box(materials.wood, WOOD, [at, 2.28, 0.1], [0.05, 0.05, 0.2])
        box(lantern, WHITE, [at, 1.98, 0.2], [0.13, 0.26, 0.13])
        box(materials.wood, WOOD, [at, 2.24, 0.2], [0.2, 0.05, 0.2])
      }
    }
    for (let i = 0; i <= count; i++) buttress(spot, materials, Math.min(wide - 0.4, Math.max(0.4, i * BAY)), low, tall)
    if (tall > 7) box(trim, TRIM, [wide / 2, 5.2, 0.04], [wide, 0.16, 0.14])
    crown(spot, materials, 0, wide, tall)
    const DEPTH = 12
    for (const [x, near, far] of [[0, -DEPTH, 0], [wide, 0, -DEPTH]] as const) wall(ashlar, WALL, [x, low, near], [x, low, far], [x, tall + 0.95, far], [x, tall + 0.95, near])
    quad(trim, TRIM, [0, tall + 0.3, -0.3], [wide, tall + 0.3, -0.3], [wide, tall + 0.3, -DEPTH], [0, tall + 0.3, -DEPTH])
    // Ivy hangs over the parapets, except over the café.
    if (back > 0) for (let x = 0; x < wide; x += 0.09) {
      const lush = Math.sin(x * 0.55 + from) * 0.5 + Math.sin(x * 1.7) * 0.3 + 0.25
      for (let down = 0; down < lush * tall * 0.75; down += 0.2) {
        const at = spot.world([x + random.between(-0.3, 0.3), tall + 1.1 - down, 0.25 + random.between(0, 0.35)])
        if (random.chance(0.7)) leaves.push({ at, out: new Vector3(0, 0.3, -1).normalize(), size: random.between(0.45, 0.9), colour: new Color(random.pick(['#4c7a2a', '#5d8a2e', '#3f6a26'])).multiplyScalar(random.between(0.6, 1)) })
      }
    }
  }
  const { from, wide, back, tall } = TOWER
  const spot = quads.at({ at: [from + wide, HIGH, TERRACE.back + back], turn: [0, 180, 0] })
  const high = (by: number, { sill, spring, ...rest }: Lancet): Lancet => ({ ...rest, sill: sill + by, spring: spring + by })
  buildBay(spot, materials, glass, wide / 2, wide, FOOT, tall, [UPSTAIRS.map(lancet => high(-4.4, lancet)), DOWNSTAIRS.map(lancet => high(11.3, lancet))], false)
  for (const x of [0.4, wide - 0.4]) buttress(spot, materials, x, FOOT, tall)
  for (const [x, near, far] of [[0, -wide, 0], [wide, 0, -wide]] as const) spot.wall(ashlar, WALL, [x, FOOT, near], [x, FOOT, far], [x, tall + 1, far], [x, tall + 1, near])
  crown(spot, materials, 0, wide, tall)
  // The sides that can be seen from the terrace and the river.
  crown(quads.at({ at: [from, HIGH, TERRACE.back + back], turn: [0, -90, 0] }), materials, 0, wide, tall)
  crown(quads.at({ at: [from + wide, HIGH, TERRACE.back + back + wide], turn: [0, 90, 0] }), materials, 0, wide, tall)
  const peak = [wide / 2, tall + 6, -wide / 2] as const
  const eaves = [[-0.2, tall + 1, 0.2], [wide + 0.2, tall + 1, 0.2], [wide + 0.2, tall + 1, -wide - 0.2], [-0.2, tall + 1, -wide - 0.2]] as const
  for (const [i, corner] of eaves.entries()) spot.quad(trim, new Color('#9a5a40'), corner, eaves[(i + 1) % 4]!, peak, peak)
}
