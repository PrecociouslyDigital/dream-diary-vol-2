import { FramebufferTexture, Matrix4, Mesh, PlaneGeometry, Scene, ShaderMaterial, Vector2, Vector3, type PerspectiveCamera, type WebGLRenderer } from 'three'

/** Metres across. Everything in view when you look down is within this. */
const REACH = 14

/**
 * The ground the dreamer was looking down at when the dream changed. It lies on the floor of the next dream until they look up.
 * It is a picture of the last frame, projected back down from the eye, so the first frame of the next dream looks the same.
 */
export class Afterimage {
  readonly scene = new Scene()
  readonly #ground: Mesh<PlaneGeometry, ShaderMaterial>
  #picture = new FramebufferTexture(1, 1)

  constructor() {
    this.#ground = new Mesh(new PlaneGeometry(REACH, REACH).rotateX(-Math.PI / 2), new ShaderMaterial({
      uniforms: { picture: { value: null }, project: { value: new Matrix4() }, strength: { value: 1 } },
      vertexShader: `
        uniform mat4 project;
        varying vec4 seen;
        void main() {
          vec4 spot = modelMatrix * vec4(position, 1.0);
          seen = project * spot;
          gl_Position = projectionMatrix * viewMatrix * spot;
        }`,
      // The picture is already in the screen's own colours.
      fragmentShader: `
        uniform sampler2D picture;
        uniform float strength;
        varying vec4 seen;
        void main() {
          if (seen.w <= 0.0) discard;
          vec2 at = seen.xy / seen.w * 0.5 + 0.5;
          vec2 edge = min(at, 1.0 - at);
          if (min(edge.x, edge.y) < 0.0) discard;
          gl_FragColor = vec4(texture2D(picture, at).rgb, strength);
        }`,
      transparent: true, depthTest: false, depthWrite: false,
    }))
    this.#ground.frustumCulled = false
    this.scene.add(this.#ground)
  }

  /** Copies what is on the canvas now. */
  take(renderer: WebGLRenderer) {
    const { width, height } = renderer.getDrawingBufferSize(new Vector2())
    this.#picture.dispose()
    this.#picture = new FramebufferTexture(width, height)
    renderer.copyFramebufferToTexture(this.#picture)
    this.#ground.material.uniforms['picture']!.value = this.#picture
  }

  /** Lays the picture on the floor under someone who is looking down exactly as they were when it was taken. */
  lay(eye: PerspectiveCamera, feet: Vector3) {
    eye.updateMatrixWorld()
    this.#ground.position.copy(feet)
    this.#ground.material.uniforms['project']!.value.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse)
  }

  set strength(strength: number) { this.#ground.material.uniforms['strength']!.value = strength }
}
