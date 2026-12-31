import {
  BlendFunction, BloomEffect, BrightnessContrastEffect, ChromaticAberrationEffect, EffectComposer, EffectPass, HueSaturationEffect,
  NoiseEffect, RenderPass, SMAAEffect, ToneMappingEffect, ToneMappingMode, VignetteEffect,
} from 'postprocessing'
import { N8AOPostPass } from 'n8ao'
import { HalfFloatType, NoToneMapping, PCFShadowMap, PerspectiveCamera, Vector2, WebGLRenderer, type Scene } from 'three'

export type Look =
  /** Straight from the renderer, like an old game. */
  | { film: 'none' }
  | { film: 'video'; exposure: number; bloom: number; grain: number; vignette: number; saturation: number; contrast: number; fringe: number }

/** Shadow maps only redraw when you set `renderer.shadowMap.needsUpdate`. */
export class Stage {
  readonly camera = new PerspectiveCamera(70, 1, 0.05, 600)
  readonly renderer: WebGLRenderer
  #composer: EffectComposer | undefined

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.renderer.toneMapping = NoToneMapping
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = PCFShadowMap
    this.renderer.shadowMap.autoUpdate = false
    this.#fit()
    addEventListener('resize', () => this.#fit())
  }

  #fit() {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
    this.renderer.setSize(innerWidth, innerHeight)
    this.#composer?.setSize(innerWidth, innerHeight)
    this.camera.aspect = innerWidth / innerHeight
    this.camera.updateProjectionMatrix()
  }

  show(scene: Scene, look: Look) {
    this.#composer?.dispose()
    this.#composer = new EffectComposer(this.renderer, { frameBufferType: HalfFloatType })
    this.#composer.addPass(new RenderPass(scene, this.camera))
    if (look.film === 'none') return

    const occlusion = new N8AOPostPass(scene, this.camera, innerWidth, innerHeight)
    occlusion.configuration.aoRadius = 0.7
    occlusion.configuration.intensity = 2.5
    occlusion.configuration.distanceFalloff = 0.6
    occlusion.configuration.gammaCorrection = false
    occlusion.setQualityMode('Medium')
    this.#composer.addPass(occlusion)

    this.renderer.toneMappingExposure = look.exposure
    const grain = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY })
    grain.blendMode.opacity.value = look.grain
    this.#composer.addPass(new EffectPass(this.camera,
      new BloomEffect({ intensity: look.bloom, luminanceThreshold: 1, luminanceSmoothing: 0.4, mipmapBlur: true, radius: 0.72 }),
      new ToneMappingEffect({ mode: ToneMappingMode.AGX }),
      new HueSaturationEffect({ saturation: look.saturation }),
      new BrightnessContrastEffect({ contrast: look.contrast }),
      new VignetteEffect({ darkness: look.vignette, offset: 0.3 }),
      grain,
    ))
    this.#composer.addPass(new EffectPass(this.camera,
      new ChromaticAberrationEffect({ offset: new Vector2(look.fringe, look.fringe * 0.5), radialModulation: true, modulationOffset: 0.3 }),
    ))
    this.#composer.addPass(new EffectPass(this.camera, new SMAAEffect()))
  }

  render(seconds: number) { this.#composer?.render(seconds) }
}
