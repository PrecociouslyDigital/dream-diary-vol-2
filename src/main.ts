import { match } from 'ts-pattern'
import { manifest, type SoundId } from '../assets.manifest.ts'
import type { DreamScene, Shot, World } from './engine/dream.ts'
import { startPhysics } from './engine/physics.ts'
import { Player, watchKeys } from './engine/player.ts'
import { allowSound, loadSounds } from './engine/sound.ts'
import { Stage } from './engine/stage.ts'
import { frameSeconds } from './engine/time.ts'
import { dream } from './dreams/boardwalk/index.ts'

const STEP = 1 / 60

const canvas = document.querySelector('canvas')!
const query = new URLSearchParams(location.search)
const stage = new Stage(canvas)
const keys = watchKeys()

const enter = (world: World, shot: Shot): Player => {
  world.arrive?.()
  stage.show(world)
  const player = new Player(stage.camera, canvas, world, shot, keys)
  world.update(0, player)
  return player
}

const takePicture = async (name: string, scene: DreamScene, { shot, picturedAt }: { shot: Shot; picturedAt: number }) => {
  const world = await scene.load(stage)
  const player = enter(world, shot)
  stage.renderer.shadowMap.needsUpdate = true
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

const live = (world: World, player: Player, isPaused: () => boolean) => new Promise<void>(leave => {
  let last: number | undefined
  const frame = (now: number) => {
    const seconds = frameSeconds(last ?? now, now)
    last = now
    player.update(seconds)
    const moment = isPaused() ? 'staying' : world.update(seconds, player)
    stage.render(seconds)
    if (import.meta.env.DEV) document.documentElement.dataset['feet'] = player.feet.toArray().map(n => n.toFixed(2)).join()
    match(moment).with('staying', () => { requestAnimationFrame(frame) }).with('leaving', () => leave()).exhaustive()
  }
  frame(performance.now())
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

const coverWithStill = () => {
  const still = document.createElement('canvas')
  still.className = 'still'
  still.width = canvas.width
  still.height = canvas.height
  still.getContext('2d')!.drawImage(canvas, 0, 0)
  document.body.append(still)
  still.getBoundingClientRect()
  still.classList.add('awake')
  return still
}

/**
 * Loads and draws every scene up front, so that changing scenes is instant.
 * Scenes load last to first, because the alley borrows the shop's room.
 */
const prepare = async (scenes: readonly DreamScene[], first: Shot): Promise<World[]> => {
  const [opening, ...later] = scenes
  const opened = await opening!.load(stage)
  const seeFrom = (world: World, shot: Shot) => enter(world, shot).dispose()
  seeFrom(opened, first)
  stage.renderer.shadowMap.needsUpdate = true
  stage.render(STEP)
  const still = coverWithStill()

  const worlds: World[] = []
  for (const scene of later.toReversed()) {
    const world = await scene.load(stage)
    seeFrom(world, scene.shot)
    stage.warm(world)
    worlds.unshift(world)
    await wait(0)
  }
  await loadSounds(Object.keys(manifest.sounds) as SoundId[])
  seeFrom(opened, first)
  stage.warm(opened)
  canvas.classList.add('awake')
  still.classList.add('ready')
  still.addEventListener('transitionend', e => { if (e.propertyName === 'opacity') still.remove() })
  return [opened, ...worlds]
}

const play = async () => {
  const firstClick = new Promise<void>(resolve => document.addEventListener('click', () => resolve(), { once: true }))
  let isNudging = () => false
  document.addEventListener('click', () => { if (!isNudging()) void canvas.requestPointerLock() })

  const scenes = dream.scenes.slice(Math.max(0, dream.scenes.findIndex(s => s.name === query.get('start'))))
  // `at=x,y,z,yaw` starts you somewhere else in the first scene, to try one spot without walking there.
  const [x, y, z, yaw = 0] = query.get('at')?.split(',').map(Number) ?? []
  const opening = scenes[0]!.shot
  let shot: Shot = x !== undefined && y !== undefined && z !== undefined ? { feet: [x, y, z], yaw, pitch: 0, fov: opening.fov } : opening
  const worlds = await prepare(scenes, shot)
  document.documentElement.dataset['scene'] = scenes[0]!.name
  await firstClick
  allowSound()

  for (const [i, world] of worlds.entries()) {
    const player = enter(world, shot)
    document.documentElement.dataset['scene'] = scenes[i]!.name
    const listeners = new AbortController()
    isNudging = listenForNudging(world, listeners.signal)
    const stopSound = world.startSound?.()
    await live(world, player, isNudging)
    shot = world.handOver?.(player) ?? scenes[i + 1]?.shot ?? shot
    listeners.abort()
    stopSound?.()
    player.dispose()
  }
  await wakeUp()
}

const wakeUp = async () => {
  document.exitPointerLock()
  document.body.style.background = 'white'
  canvas.style.transition = 'opacity 4s'
  canvas.classList.remove('awake')
  await wait(6000)
  location.reload()
}

await startPhysics()
const picture = query.get('picture')
// `scene-closeUp@3.5` takes the picture three and a half seconds in.
const [view, moment] = picture?.split('@') ?? []
const [sceneName, closeUp] = view?.split('-') ?? []
const pictured = dream.scenes.find(s => s.name === sceneName)
if (import.meta.env.DEV && query.has('gallery')) await (await import('./engine/gallery.ts')).gallery(stage)
else if (picture && pictured) {
  const { shot, picturedAt } = closeUp ? pictured.closeUps![closeUp]! : pictured
  await takePicture(picture, pictured, { shot, picturedAt: moment === undefined ? picturedAt : Number(moment) })
}
else await play()
