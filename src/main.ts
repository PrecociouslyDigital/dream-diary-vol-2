import { match } from 'ts-pattern'
import type { DreamScene, Moment, Shot, World } from './engine/dream.ts'
import { startPhysics } from './engine/physics.ts'
import { Player } from './engine/player.ts'
import { allowSound } from './engine/sound.ts'
import { Stage } from './engine/stage.ts'
import { dream } from './dreams/boardwalk/index.ts'

const STEP = 1 / 60
const BLINK = 900

const canvas = document.querySelector('canvas')!
const query = new URLSearchParams(location.search)
const stage = new Stage(canvas)

const enter = (world: World, shot: Shot): Player => {
  stage.show(world.scene, world.look, world.repeats)
  const player = new Player(stage.camera, canvas, world, shot)
  world.update(0, player)
  stage.renderer.shadowMap.needsUpdate = true
  return player
}

const takePicture = async (name: string, scene: DreamScene, { shot, picturedAt }: { shot: Shot; picturedAt: number }) => {
  const world = await scene.load(stage)
  const player = enter(world, shot)
  for (let t = 0; t < picturedAt; t += STEP) world.update(STEP, player)
  stage.render(STEP)
  stage.render(STEP)
  canvas.classList.add('awake')
  document.documentElement.dataset['pictured'] = name
}

const wait = (milliseconds: number) => new Promise(resolve => setTimeout(resolve, milliseconds))
// In full screen, some browsers let a game keep shortcuts like Ctrl+W.
type Keyboard = { lock?(codes: string[]): Promise<void> }
addEventListener('fullscreenchange', () => {
  if (document.fullscreenElement) void (navigator as { keyboard?: Keyboard }).keyboard?.lock?.(['KeyW', 'ControlLeft'])
})

const cutToBlack = async () => {
  canvas.style.transition = 'none'
  canvas.classList.remove('awake')
  await wait(BLINK)
  canvas.style.transition = ''
}

const live = (world: World, player: Player, isPaused: () => boolean) => new Promise<Exclude<Moment, 'staying'>>(finish => {
  let last = performance.now()
  const frame = (now: number) => {
    const seconds = Math.min((now - last) / 1000, 0.05)
    last = now
    player.update(seconds)
    const moment = isPaused() ? 'staying' : world.update(seconds, player)
    stage.render(seconds)
    if (moment === 'staying') requestAnimationFrame(frame)
    else finish(moment)
  }
  requestAnimationFrame(frame)
})

const listenForNudging = (world: World, signal: AbortSignal) => {
  let stop: (() => void) | undefined
  if (import.meta.env.DEV) addEventListener('keydown', async e => {
    if (e.code !== 'Tab') return
    e.preventDefault()
    document.exitPointerLock()
    const { nudge } = await import('./engine/nudge.ts')
    if (stop) { stop(); stop = undefined } else stop = nudge(stage, world.scene)
  }, { signal })
  return () => stop !== undefined
}

const play = async () => {
  const firstClick = new Promise<void>(resolve => canvas.addEventListener('click', () => resolve(), { once: true }))
  let isNudging = () => false
  canvas.addEventListener('click', () => { if (!isNudging()) void canvas.requestPointerLock() })

  const first = Math.max(0, dream.scenes.findIndex(s => s.name === query.get('start')))
  const sceneAt = (turn: number) => dream.scenes[(first + turn) % dream.scenes.length] ?? dream.scenes[0]
  let loading = sceneAt(0).load(stage)
  // `at=x,y,z,yaw` starts you somewhere else in the first scene, to try one spot without walking there.
  const [x, y, z, yaw = 0] = query.get('at')?.split(',').map(Number) ?? []
  let carried: Shot | undefined = x !== undefined && y !== undefined && z !== undefined ? { feet: [x, y, z], yaw, pitch: 0, fov: sceneAt(0).shot.fov } : undefined
  for (let turn = 0; ; turn++) {
    const world = await loading
    let player = enter(world, carried ?? sceneAt(turn).shot)
    const listeners = new AbortController()
    isNudging = listenForNudging(world, listeners.signal)
    stage.render(STEP)
    canvas.classList.add('awake')
    document.documentElement.dataset['scene'] = sceneAt(turn).name
    loading = sceneAt(turn + 1).load(stage)
    if (turn === 0) await firstClick
    allowSound()
    const stopSound = world.startSound?.()

    while (await live(world, player, isNudging) === 'again') {
      await cutToBlack()
      player.dispose()
      player = enter(world, sceneAt(turn).shot)
      canvas.classList.add('awake')
    }
    carried = world.handOver?.(player)
    listeners.abort()
    stopSound?.()
    player.dispose()
    if (!carried) await match(sceneAt(turn).ending).with('cut', cutToBlack).with('wake up', wakeUp).exhaustive()
  }
}

const wakeUp = async () => {
  document.body.style.background = 'white'
  canvas.style.transition = 'opacity 4s'
  canvas.classList.remove('awake')
  await wait(5500)
  document.body.style.background = ''
  canvas.style.transition = ''
}

await startPhysics()
const picture = query.get('picture')
const [sceneName, closeUp] = picture?.split('-') ?? []
const pictured = dream.scenes.find(s => s.name === sceneName)
if (import.meta.env.DEV && query.has('gallery')) await (await import('./engine/gallery.ts')).gallery(stage)
else if (picture && pictured) await takePicture(picture, pictured, closeUp ? pictured.closeUps![closeUp]! : pictured)
else await play()
