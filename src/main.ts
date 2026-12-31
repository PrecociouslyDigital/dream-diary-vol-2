import type { DreamScene } from './engine/dream.ts'
import { startPhysics } from './engine/physics.ts'
import { Player } from './engine/player.ts'
import { Stage } from './engine/stage.ts'
import { dream } from './dreams/boardwalk/index.ts'

const STEP = 1 / 60

const canvas = document.querySelector('canvas')!
const query = new URLSearchParams(location.search)
const stage = new Stage(canvas)

const enter = async (scene: DreamScene) => {
  const world = await scene.load(stage)
  stage.show(world.scene, world.look)
  const player = new Player(stage.camera, canvas, world.solids, scene.shot)
  stage.renderer.shadowMap.needsUpdate = true
  return { world, player }
}

const takePicture = async (scene: DreamScene) => {
  const { world, player } = await enter(scene)
  for (let t = 0; t < scene.picturedAt; t += STEP) world.update(STEP, player)
  stage.render(STEP)
  stage.render(STEP)
  canvas.classList.add('awake')
  document.documentElement.dataset['pictured'] = scene.name
}

const play = async () => {
  const awake = new Promise<void>(resolve => canvas.addEventListener('click', () => resolve(), { once: true }))
  canvas.addEventListener('click', () => { if (!nudging) void canvas.requestPointerLock() })

  let nudging: (() => void) | undefined
  for (let turn = 0; ; turn++) {
    const scene = dream.scenes[turn % dream.scenes.length] ?? dream.scenes[0]
    const { world, player } = await enter(scene)
    const listeners = new AbortController()
    if (import.meta.env.DEV) {
      const { nudge } = await import('./engine/nudge.ts')
      addEventListener('keydown', e => {
        if (e.code !== 'Tab') return
        e.preventDefault()
        document.exitPointerLock()
        nudging = nudging ? nudging() as undefined : nudge(stage, world.scene)
      }, { signal: listeners.signal })
    }
    stage.render(STEP)
    canvas.classList.add('awake')
    if (turn === 0) await awake

    await new Promise<void>(leave => {
      let last = performance.now()
      const frame = (now: number) => {
        const seconds = Math.min((now - last) / 1000, 0.05)
        last = now
        player.update(seconds)
        const moment = nudging ? 'staying' : world.update(seconds, player)
        stage.render(seconds)
        if (moment === 'leaving') leave()
        else requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
    })
    listeners.abort()
    canvas.classList.remove('awake')
    player.dispose()
  }
}

await startPhysics()
const pictured = dream.scenes.find(s => s.name === query.get('picture'))
if (import.meta.env.DEV && query.has('gallery')) await (await import('./engine/gallery.ts')).gallery(stage)
else if (pictured) await takePicture(pictured)
else await play()
