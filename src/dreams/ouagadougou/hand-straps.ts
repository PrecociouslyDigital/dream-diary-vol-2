import { BoxGeometry, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, Float32BufferAttribute, Group, InstancedBufferAttribute, InstancedMesh, MathUtils, Matrix4, Mesh, MeshStandardMaterial, Vector3, type Material } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { dice } from '../../engine/kit.ts'
import { patchOne } from '../../engine/light.ts'
import { cars, STATION } from './metro-plan.ts'
import { hang, swing, type Push, type Strap } from './strap-swing.ts'

const BAR = { y: 2.46, ceiling: 2.6, thick: 0.017, spans: [[-7.65, -3.47], [-2.13, 2.04], [3.39, 7.56]] } as const
const STRAPS_PER_BAR = 5
const BAND = { wide: 0.04, thick: 0.0054 } as const
/** One side of a strap, as [across, below the bar] in metres. The other side mirrors it. */
const OUTLINE = [[0, -0.021], [0.016, -0.014], [0.021, 0.002], [0.014, 0.022], [0.0035, 0.048], [0.003, 0.09], [0.003, 0.16], [0.006, 0.215], [0.024, 0.29], [0.045, 0.37], [0.05, 0.43], [0.036, 0.485], [0, 0.508]] as const
const LONG = 0.508

const shapeBand = (): BufferGeometry => {
  const [down, up] = [OUTLINE, OUTLINE.slice(1, -1).toReversed()]
  const path = new CatmullRomCurve3([...down.map(([z, y]) => new Vector3(0, -y, z)), ...up.map(([z, y]) => new Vector3(0, -y, -z))], true)
  const [ALONG, AROUND] = [120, 14]
  const [position, normal, index] = [[] as number[], [] as number[], [] as number[]]
  for (let i = 0; i <= ALONG; i++) {
    const [at, way] = [path.getPointAt(i / ALONG), path.getTangentAt(i / ALONG)]
    const out = new Vector3(0, -way.z, way.y)
    for (let j = 0; j < AROUND; j++) {
      const [c, s] = [Math.cos(j / AROUND * Math.PI * 2), Math.sin(j / AROUND * Math.PI * 2)]
      const [across, deep] = [Math.sign(c) * Math.abs(c) ** 0.35 * BAND.wide / 2, Math.sign(s) * Math.abs(s) ** 0.6 * BAND.thick / 2]
      position.push(at.x + across, at.y + out.y * deep, at.z + out.z * deep)
      const face = out.clone().multiplyScalar(s).add(new Vector3(Math.sign(c) * Math.abs(c) ** 6, 0, 0)).normalize()
      normal.push(face.x, face.y, face.z)
      const [a, b, next] = [i * AROUND + j, i * AROUND + (j + 1) % AROUND, AROUND]
      if (i < ALONG) index.push(a, a + next, b, b, a + next, b + next)
    }
  }
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(position, 3)).setAttribute('normal', new Float32BufferAttribute(normal, 3)).setIndex(index)
}

/** Bends instanced straps. `lean` holds the angle at the bar, along and across the train, then the extra bend at the bottom in the same order. */
const bendable = (material: MeshStandardMaterial): MeshStandardMaterial => {
  patchOne(material, 'strap', shader => {
    shader.vertexShader = shader.vertexShader.replace('void main() {', `
	attribute vec4 lean;
	vec3 leanBy( vec3 v, vec2 angle ) {
		vec2 c = cos( angle ), s = sin( angle );
		v = vec3( v.x, v.y * c.y + v.z * s.y, v.z * c.y - v.y * s.y );
		return vec3( v.x * c.x - v.y * s.x, v.y * c.x + v.x * s.x, v.z );
	}
	void main() {
		float below = clamp( - position.y / ${LONG.toFixed(3)}, 0.0, 1.0 );`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n\tobjectNormal = leanBy( objectNormal, lean.xy + lean.zw * below );')
      // A curved strap moves about half as far as a straight one tilted by the same angle.
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\ttransformed = leanBy( transformed, lean.xy + lean.zw * below * 0.5 );')
  })
  return material
}

/** Vinyl hand straps that hang from bars in each car. Call `sway` every frame. */
export const hangStraps = (brass: Material): { straps: Group; sway(seconds: number, push: Push): void } => {
  const random = dice(52)
  const straps = new Group()
  const bars = cars.flatMap(car => BAR.spans.map(([from, to]) => [car + from, car + to] as const))
  for (const [from, to] of bars) {
    const bar = new CylinderGeometry(BAR.thick, BAR.thick, to - from, 16).rotateZ(Math.PI / 2)
    const posts = [0.05, 0.5, 0.95].flatMap(t => {
      const x = (t - 0.5) * (to - from)
      const tall = BAR.ceiling - BAR.y
      return [new CylinderGeometry(0.011, 0.011, tall, 12).translate(x, tall / 2, 0), new CylinderGeometry(0.032, 0.036, 0.014, 20).translate(x, tall - 0.005, 0), new CylinderGeometry(0.024, 0.024, 0.04, 16).rotateZ(Math.PI / 2).translate(x, 0, 0)]
    })
    const rail = new Mesh(mergeGeometries([bar, ...posts]), brass)
    rail.position.set((from + to) / 2, BAR.y, STATION.track)
    straps.add(rail)
  }
  const places = bars.flatMap(([from, to]) => Array.from({ length: STRAPS_PER_BAR }, (_, i) => MathUtils.lerp(from, to, (i + 0.5) / STRAPS_PER_BAR) + random.between(-0.05, 0.05)))
  const hanging: Strap[] = places.map(() => hang(random))
  const lean = new InstancedBufferAttribute(new Float32Array(places.length * 4), 4)
  const clasp = new BoxGeometry(BAND.wide + 0.008, 0.03, 0.017).translate(0, -0.07, 0)
  const vinyl = new MeshStandardMaterial({ color: new Color('#6e1f1c'), roughness: 0.36 })
  const bronze = new MeshStandardMaterial({ color: '#b8935a', metalness: 0.85, roughness: 0.25 })
  for (const [shape, paint] of [[shapeBand(), vinyl], [clasp, bronze]] as const) {
    shape.setAttribute('lean', lean)
    const all = new InstancedMesh(shape, bendable(paint), places.length)
    places.forEach((x, i) => all.setMatrixAt(i, new Matrix4().makeTranslation(x, BAR.y, STATION.track)))
    all.frustumCulled = false
    straps.add(all)
  }
  return {
    straps,
    sway(seconds, push) {
      hanging.forEach((strap, i) => {
        swing(strap, seconds, push)
        lean.setXYZW(i, strap.along.angle, strap.across.angle, strap.along.bend, strap.across.bend)
      })
      lean.needsUpdate = true
    },
  }
}
