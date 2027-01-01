import { AdditiveBlending, Color, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial } from 'three'
import type { Metres } from '../../engine/dream.ts'
import { dice } from '../../engine/kit.ts'

/** A flame, standing on `at`. Both sizes are in metres. */
export type Flame = { at: Metres; height: number; width?: number }

/** Flames that always face the player. Call `burn` every frame. */
export const light = (flames: readonly Flame[]) => {
  const random = dice(11)
  const quad = new PlaneGeometry(1, 1).translate(0, 0.5, 0)
  const geometry = new InstancedBufferGeometry()
  geometry.index = quad.index
  for (const name of ['position', 'uv']) geometry.setAttribute(name, quad.getAttribute(name))
  geometry.setAttribute('foot', new InstancedBufferAttribute(new Float32Array(flames.flatMap(f => f.at)), 3))
  geometry.setAttribute('size', new InstancedBufferAttribute(new Float32Array(flames.flatMap(f => [f.width ?? f.height * 0.5, f.height])), 2))
  geometry.setAttribute('seed', new InstancedBufferAttribute(new Float32Array(flames.map(() => random.between(0, 100))), 1))
  geometry.instanceCount = flames.length
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { time: { value: 0 }, core: { value: new Color(6, 3.4, 1.1) }, edge: { value: new Color(2.6, 0.55, 0.05) } },
    vertexShader: `
      attribute vec3 foot;
      attribute vec2 size;
      attribute float seed;
      varying vec2 spot;
      varying float kind;
      void main() {
        spot = uv;
        kind = seed;
        vec3 right = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
        vec3 place = foot + right * position.x * size.x + vec3(0.0, position.y * size.y, 0.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.0);
      }`,
    fragmentShader: `
      uniform float time;
      uniform vec3 core;
      uniform vec3 edge;
      varying vec2 spot;
      varying float kind;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        float up = clamp(spot.y, 0.001, 0.999);
        float rise = time * 1.9 + kind;
        float sway = (noise(vec2(kind, up * 2.2 - rise)) - 0.5) * 0.55 * up;
        float lick = noise(vec2(spot.x * 4.0 + kind, up * 3.0 - rise * 1.4));
        float across = abs(spot.x - 0.5 + sway) * 2.0;
        float shape = 0.72 * pow(up, 0.35) * pow(1.0 - up, 0.75) * (0.75 + 0.6 * lick);
        float inside = (1.0 - smoothstep(shape * 0.25, shape, across)) * smoothstep(0.0, 0.08, up);
        gl_FragColor = vec4(mix(edge, core, smoothstep(0.35, 1.0, inside) * (1.0 - up * 0.6)) * inside, inside);
      }`,
  })
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false
  return { mesh, burn(seconds: number) { material.uniforms['time']!.value += seconds } }
}

/** The brightness of a fire over time. It averages 1. */
export const flicker = (time: number) => 1 + 0.09 * Math.sin(time * 7.3) + 0.07 * Math.sin(time * 12.7 + 1) + 0.05 * Math.sin(time * 23.1 + 2)
