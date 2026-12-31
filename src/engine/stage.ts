import {
  BlendFunction, BloomEffect, BrightnessContrastEffect, ChromaticAberrationEffect, EffectComposer, EffectPass, HueSaturationEffect,
  NoiseEffect, RenderPass, SMAAEffect, ToneMappingEffect, ToneMappingMode, VignetteEffect,
} from 'postprocessing'
import { N8AOPostPass } from 'n8ao'
import { Afterimage, widen } from './afterimage.ts'
import { DoorwayEffect, type Doorway } from './doorway.ts'
import { SunbeamsEffect, type Beams } from './sunbeams.ts'
import { Box2, HalfFloatType, LOD, Matrix4, NoToneMapping, PCFShadowMap, PerspectiveCamera, Vector2, Vector3, WebGLRenderer, type Object3D, type Scene, type WebGLRenderTarget } from 'three'
import { openingOnScreen } from './opening.ts'

export type Look =
  /** Straight from the renderer, like an old game. */
  | { film: 'none' }
  | { film: 'video'; exposure: number; bloom: number; grain: number; vignette: number; saturation: number; contrast: number; fringe: number }

/** Turned copies of the scene. Past `mouth.x`, they are only visible through the mouth. Past `until` along x, they are not drawn. */
export type Repeats = { x: number; z: number; count: number; until: number; mouth: Mouth }
/** An upright rectangle at `x`. It spans `from` to `to` along z. */
export type Mouth = { x: number; height: number; from: number; to: number }
export const DRAWN_ONCE = 1
const NOTHING = 31

type View = { scene: Scene; look: Look; repeats?: Repeats; held?: Scene; carried?: { scene: Scene }; doorway?: Doorway; beams?: Beams }
type Show = { composer: EffectComposer; doorway?: { effect: DoorwayEffect; pass: EffectPass }; copies: { eye: PerspectiveCamera; turn: Matrix4; pass: CopyPass; repeats: Repeats }[] }

/** Leaves shadow redraws to a later pass. This one sees nothing that casts shadows, so it would draw an empty shadow map. */
class SkyPass extends RenderPass {
  override render(renderer: WebGLRenderer, input: WebGLRenderTarget, output: WebGLRenderTarget, seconds?: number, stencil?: boolean) {
    const { needsUpdate } = renderer.shadowMap
    renderer.shadowMap.needsUpdate = false
    super.render(renderer, input, output, seconds, stencil)
    renderer.shadowMap.needsUpdate = needsUpdate
  }
}

/** Draws inside `area` only, which is in pixels from the top left. */
class CopyPass extends RenderPass {
  readonly area = new Box2()
  override render(renderer: WebGLRenderer, input: WebGLRenderTarget, output: WebGLRenderTarget, seconds?: number, stencil?: boolean) {
    const { min, max } = this.area
    input.scissor.set(min.x, input.height - max.y, max.x - min.x, max.y - min.y)
    input.scissorTest = true
    super.render(renderer, input, output, seconds, stencil)
    input.scissorTest = false
  }
}

/** Shadow maps only redraw when you set `renderer.shadowMap.needsUpdate`. */
export class Stage {
  readonly camera = new PerspectiveCamera(70, 1, 0.05, 600)
  readonly renderer: WebGLRenderer
  readonly #sky = new PerspectiveCamera()
  readonly #handEye = new PerspectiveCamera(70, 1, 0.05, 10)
  /** Narrow, so that something close to the eye isn't stretched. */
  readonly #carryEye = new PerspectiveCamera(40, 1, 0.02, 10)
  /** Drawn last, straight onto the screen, so that it looks the same in every dream. */
  carried: Scene | undefined
  /** Drawn over the dream, under whatever is carried. */
  afterimage: Afterimage | undefined
  readonly #afterimage = new Afterimage()
  readonly #shows = new Map<Scene, Show>()
  #current: Show | undefined

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.renderer.toneMapping = NoToneMapping
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = PCFShadowMap
    this.renderer.shadowMap.autoUpdate = false
    // Otherwise each pass would reset the triangle count.
    this.renderer.info.autoReset = false
    this.#fit()
    addEventListener('resize', () => this.#fit())
  }

  #fit() {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
    this.renderer.setSize(innerWidth, innerHeight)
    for (const { composer } of this.#shows.values()) composer.setSize(innerWidth, innerHeight)
    for (const eye of [this.camera, this.#handEye, this.#carryEye]) {
      eye.aspect = innerWidth / innerHeight
      eye.updateProjectionMatrix()
    }
    // Resizing wipes the canvas, and nothing else draws while the game is paused.
    this.render(0)
  }

  /** Puts a scene on screen. The first time is slow, unless `warm` has already been called. */
  show(view: View) {
    const show = this.#shows.get(view.scene) ?? this.#build(view)
    this.#shows.set(view.scene, show)
    this.#current = show
    this.renderer.toneMappingExposure = view.look.film === 'none' ? 1 : view.look.exposure
  }

  /** Draws everything in a scene once, so that showing it later is quick. It leaves that scene on screen. */
  warm(view: View) {
    this.show(view)
    const changed: { part: Object3D; frustumCulled: boolean; visible: boolean }[] = []
    const levels: LOD[] = []
    for (const scene of [view.scene, ...view.held ? [view.held] : [], ...view.carried ? [view.carried.scene] : []]) scene.traverse(part => {
      changed.push({ part, frustumCulled: part.frustumCulled, visible: part.visible })
      part.frustumCulled = false
      part.visible = true
      if (part instanceof LOD) {
        // Drawing would otherwise hide all but one level. Every level has to be drawn once.
        part.autoUpdate = false
        levels.push(part)
      }
    })
    const { carried } = this
    this.carried = view.carried?.scene
    this.afterimage = view.carried && this.#afterimage
    this.renderer.shadowMap.needsUpdate = true
    this.render(0, true)
    this.carried = carried
    this.afterimage = undefined
    for (const { part, frustumCulled, visible } of changed) Object.assign(part, { frustumCulled, visible })
    for (const level of levels) level.autoUpdate = true
    this.renderer.shadowMap.needsUpdate = true
    this.render(0)
    // Reading a pixel back waits for the graphics card to finish.
    const gl = this.renderer.getContext()
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
  }

  #build({ scene, look, repeats, held, doorway, beams }: View): Show {
    const composer = new EffectComposer(this.renderer, { frameBufferType: HalfFloatType, multisampling: look.film === 'none' ? 4 : 0 })
    const draw = <P extends RenderPass>(pass: P): P => {
      pass.clear = false
      pass.ignoreBackground = true
      composer.addPass(pass)
      return pass
    }
    // The sky goes first, then the copies, then the real thing, so that glass always has something behind it.
    this.#sky.layers.set(NOTHING)
    // Lights must be on the sky's layer too. Otherwise three.js looks up every material's shader again every frame.
    scene.traverse(part => { if ('isLight' in part) part.layers.enable(NOTHING) })
    composer.addPass(new SkyPass(scene, this.#sky))
    // Turning the eye one way looks the same as turning the world the other way.
    const copies = repeats === undefined ? [] : Array.from({ length: repeats.count - 1 }, (_, i) => {
      const eye = new PerspectiveCamera()
      const pass = draw(new CopyPass(scene, eye))
      const turn = new Matrix4().makeTranslation(repeats.x, 0, repeats.z)
        .multiply(new Matrix4().makeRotationY((i + 1) / repeats.count * Math.PI * 2))
        .multiply(new Matrix4().makeTranslation(-repeats.x, 0, -repeats.z))
      return { eye, turn, pass, repeats }
    })
    this.camera.layers.enable(DRAWN_ONCE)
    draw(new RenderPass(scene, this.camera))
    if (held) {
      const pass = new RenderPass(held, this.#handEye)
      pass.clearPass.setClearFlags(false, true, false)
      pass.ignoreBackground = true
      pass.skipShadowMapUpdate = true
      composer.addPass(pass)
    }
    if (look.film === 'none') {
      // Only the last pass reaches the screen, so this one carries the others there unchanged.
      composer.addPass(new EffectPass(this.camera, new BrightnessContrastEffect()))
      return { composer, copies }
    }

    const occlusion = new N8AOPostPass(scene, this.camera, innerWidth, innerHeight)
    occlusion.configuration.aoRadius = 0.7
    occlusion.configuration.intensity = 2.5
    occlusion.configuration.distanceFalloff = 0.6
    occlusion.configuration.gammaCorrection = false
    occlusion.setQualityMode('Medium')
    occlusion.configuration.halfRes = true
    composer.addPass(occlusion)
    if (beams) composer.addPass(new EffectPass(this.camera, new SunbeamsEffect(this.camera, beams)))

    const grain = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY })
    grain.blendMode.opacity.value = look.grain
    composer.addPass(new EffectPass(this.camera,
      new BloomEffect({ intensity: look.bloom, luminanceThreshold: 1, luminanceSmoothing: 0.4, mipmapBlur: true, radius: 0.72 }),
      new ToneMappingEffect({ mode: ToneMappingMode.AGX }),
      new HueSaturationEffect({ saturation: look.saturation }),
      new BrightnessContrastEffect({ contrast: look.contrast }),
      new VignetteEffect({ darkness: look.vignette, offset: 0.3 }),
      grain,
    ))
    composer.addPass(new EffectPass(this.camera,
      new ChromaticAberrationEffect({ offset: new Vector2(look.fringe, look.fringe * 0.5), radialModulation: true, modulationOffset: 0.3 }),
    ))
    const through = doorway && new DoorwayEffect(scene, this.camera, doorway)
    const seeThrough = through && new EffectPass(this.camera, through)
    if (seeThrough) composer.addPass(seeThrough)
    composer.addPass(new EffectPass(this.camera, new SMAAEffect()))
    return { composer, copies, ...through && seeThrough ? { doorway: { effect: through, pass: seeThrough } } : {} }
  }

  /** The part of the picture where the copies can be seen. */
  #seenOf({ until, mouth: { x, height, from, to } }: Repeats, isWhole: boolean): Box2 {
    const size = this.renderer.getDrawingBufferSize(new Vector2())
    if (isWhole || this.camera.position.x < x) return new Box2(new Vector2(), size)
    if (this.camera.position.x > until) return new Box2()
    return openingOnScreen(this.camera, [[0, from], [0, to], [height, to], [height, from]].map(([y, z]) => new Vector3(x, y, z)), { width: size.x, height: size.y })
  }

  /** Takes a picture of the dream on screen, without anything carried. */
  remember(scene: Scene): Afterimage {
    const { carried } = this
    const { fov } = this.camera
    this.carried = undefined
    this.render(0)
    this.#afterimage.take(this.renderer, 'exact')
    widen(this.camera)
    this.render(0)
    this.#afterimage.take(this.renderer, 'wide')
    this.#afterimage.measure(this.renderer, scene, this.camera)
    this.camera.fov = fov
    this.camera.updateProjectionMatrix()
    this.carried = carried
    return this.#afterimage
  }

  /** Draws one frame. `isWhole` also draws what is out of sight. */
  render(seconds: number, isWhole = false) {
    if (!this.#current) return
    this.renderer.info.reset()
    const { composer, copies, doorway } = this.#current
    this.camera.updateMatrixWorld()
    if (doorway) doorway.pass.enabled = isWhole || doorway.effect.isInSight
    for (const { pass, repeats } of copies) {
      pass.area.copy(this.#seenOf(repeats, isWhole))
      pass.enabled = !pass.area.isEmpty()
    }
    const still = { eye: this.#sky, turn: new Matrix4() }
    for (const { eye, turn } of [still, ...copies]) {
      eye.matrixAutoUpdate = false
      eye.matrix.copy(turn).multiply(this.camera.matrixWorld)
      eye.matrixWorldNeedsUpdate = true
      eye.projectionMatrix.copy(this.camera.projectionMatrix)
      eye.projectionMatrixInverse.copy(this.camera.projectionMatrixInverse)
    }
    composer.render(seconds)
    this.renderer.setRenderTarget(null)
    this.renderer.autoClear = false
    if (this.afterimage) {
      this.renderer.clearDepth()
      this.renderer.render(this.afterimage.scene, this.camera)
    }
    if (!this.carried) return
    this.renderer.clearDepth()
    this.renderer.render(this.carried, this.#carryEye)
  }
}
