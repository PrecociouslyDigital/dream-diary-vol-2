import { match } from 'ts-pattern'
import { namesUsedBy } from './engine/assets.ts'
import type { Carried, CloseUp, Dream, DreamScene, Shot, Visit, World } from './engine/dream.ts'
import { startPhysics } from './engine/physics.ts'
import { Player, watchKeys, type Waking } from './engine/player.ts'
import { leave, nextDream, openingDream, readProgress } from './engine/progress.ts'
import { load, save } from './engine/saved.ts'
import { allowSound, loadSounds, pauseSound } from './engine/sound.ts'
import { Stage } from './engine/stage.ts'
import { hush, tickSubtitles } from './engine/subtitles.ts'
import { frameSeconds } from './engine/time.ts'
import { creditDream, isPaused, pause, showOverlay, unpause } from './menu/menu.tsx'
import { dreams } from './dreams/index.ts'

const STEP = 1 / 60

const canvas = document.querySelector('canvas')!
const query = new URLSearchParams(location.search)
const stage = new Stage(canvas)
const keys = watchKeys()

const enter = (world: World, shot: Shot, waking?: Waking): { player: Player; visit: Visit } => {
  const visit = world.begin()
  stage.show(world)
  const player = new Player(stage.camera, canvas, world, shot, keys, waking)
  visit.update(0, player)
  return { player, visit }
}

const takePicture = async (name: string, scene: DreamScene, { shot, picturedAt, taps = {} }: CloseUp) => {
  const world = await scene.load(stage)
  const { player, visit } = enter(world, shot)
  stage.renderer.shadowMap.needsUpdate = true
  const due = Object.entries(taps).map(([second, key]) => ({ second: Number(second), key }))
  for (let t = 0; t < picturedAt; t += STEP) {
    for (const { second, key } of due) if (second >= t && second < t + STEP) player.tap(key)
    if (due.length > 0) player.update(STEP)
    visit.update(STEP, player)
    world.carried?.update(STEP, player.glance)
  }
  stage.carried = world.carried?.scene
  stage.render(STEP)
  stage.render(STEP)
  canvas.classList.add('awake')
  document.documentElement.dataset['pictured'] = name
}

const wait = (milliseconds: number) => new Promise(resolve => setTimeout(resolve, milliseconds))
// In full screen, some browsers let a game keep shortcuts like Ctrl+W, and Esc can then pause without leaving full screen.
type Keyboard = { lock?(codes: string[]): Promise<void> }
addEventListener('fullscreenchange', () => {
  if (document.fullscreenElement) void (navigator as { keyboard?: Keyboard }).keyboard?.lock?.(['KeyW', 'ControlLeft', 'Escape'])
})

let isNudging = false

/** Tries for a while, because browsers refuse for a moment after someone presses Esc. */
const holdMouse = async () => {
  for (let tries = 0; tries < 8 && document.pointerLockElement !== canvas; tries++) {
    try { await canvas.requestPointerLock() } catch { /* It may work on the next try. */ }
    await wait(200)
  }
}
const resume = async () => {
  await holdMouse()
  allowSound()
  unpause()
}
const stopPlaying = () => {
  if (isNudging) return
  pause()
  pauseSound()
}
const pauseWhenLeftAlone = () => {
  document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement !== canvas) stopPlaying() })
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopPlaying() })
  addEventListener('keydown', e => { if (e.code === 'Escape') document.exitPointerLock() })
  addEventListener('blur', () => { document.exitPointerLock(); stopPlaying() })
}

type Ending = 'left' | 'skipped'
let wantsToSkip = false

/** What the dreamer was looking down at when the last dream ended. It goes once they have looked up. */
let kept: Carried | undefined
const letGo = () => {
  kept = undefined
  stage.afterimage = undefined
}
const look = (seconds: number, world: World, { glance }: Player) => {
  if (glance === 0) letGo()
  const carried = kept ?? world.carried
  carried?.update(seconds, glance)
  stage.carried = glance > 0 ? carried?.scene : undefined
  // Someone looking a little downwards in the next dream would otherwise keep a strip of the old ground.
  if (stage.afterimage) stage.afterimage.strength = Math.min(1, glance / 0.12)
}

const live = (world: World, visit: Visit, player: Player) => new Promise<Ending>(end => {
  let last: number | undefined
  const frame = (now: number) => {
    const seconds = frameSeconds(last ?? now, now)
    last = now
    if (wantsToSkip) {
      wantsToSkip = false
      return end('skipped')
    }
    if (isPaused()) return void requestAnimationFrame(frame)
    player.update(seconds)
    const moment = isNudging ? 'staying' : visit.update(seconds, player)
    tickSubtitles(seconds)
    look(seconds, world, player)
    stage.render(seconds)
    if (import.meta.env.DEV) Object.assign(document.documentElement.dataset, {
      feet: player.feet.toArray().map(n => n.toFixed(2)).join(),
      triangles: stage.renderer.info.render.triangles,
    })
    match(moment).with('staying', () => { requestAnimationFrame(frame) }).with('leaving', () => end('left')).exhaustive()
  }
  frame(performance.now())
})

const listenForNudging = (world: World, signal: AbortSignal) => {
  let stop: (() => void) | undefined
  if (import.meta.env.DEV) addEventListener('keydown', async e => {
    if (e.code !== 'Backquote') return
    e.preventDefault()
    isNudging = !isNudging
    document.exitPointerLock()
    const { nudge } = await import('./engine/nudge.ts')
    stop?.()
    stop = isNudging ? nudge(stage, world.scene) : undefined
  }, { signal })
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

type Ready = { worlds: World[]; uses: ReadonlySet<string> }
const seeFrom = (world: World, shot: Shot) => enter(world, shot).player.dispose()

/** A dream's scenes load last to first, because the alley borrows the shop's room. */
const prepare = async ({ scenes, sounds }: Dream, first?: { world: World }): Promise<Ready> => {
  const worlds: World[] = []
  const uses = await namesUsedBy(async () => {
    for (const [i, scene] of [...scenes.entries()].toReversed()) {
      const world = i === 0 && first ? first.world : await scene.load(stage)
      seeFrom(world, scene.shot)
      stage.warm(world)
      worlds.unshift(world)
      await wait(0)
    }
    await loadSounds(sounds)
  })
  return { worlds, uses: new Set([...uses, ...sounds]) }
}

/** Loads and draws every dream up front behind a still of the first one, so that nothing has to load while someone is playing. */
const prepareAll = async (opening: Dream, shot: Shot): Promise<Map<Dream, Ready>> => {
  let world: World | undefined
  const openingUses = await namesUsedBy(async () => { world = await opening.scenes[0].load(stage) })
  seeFrom(world!, shot)
  stage.renderer.shadowMap.needsUpdate = true
  stage.render(STEP)
  const still = coverWithStill()

  const ready = new Map<Dream, Ready>()
  for (const dream of dreams) if (dream !== opening) ready.set(dream, await prepare(dream))
  const { worlds, uses } = await prepare(opening, { world: world! })
  ready.set(opening, { worlds, uses: new Set([...openingUses, ...uses]) })

  seeFrom(world!, shot)
  stage.renderer.shadowMap.needsUpdate = true
  stage.render(STEP)
  canvas.classList.add('awake')
  still.classList.add('ready')
  still.addEventListener('transitionend', e => { if (e.propertyName === 'opacity') still.remove() })
  return ready
}

/** Plays one dream from start to end, or until the player skips it. */
const dreamThrough = async ({ scenes }: Dream, { worlds, uses }: Ready, from: { scene: number; shot: Shot; waking?: Waking | undefined }): Promise<Waking | undefined> => {
  creditDream(uses)
  let { shot, waking } = from
  for (const [i, world] of [...worlds.entries()].slice(from.scene)) {
    const { player, visit } = enter(world, shot, waking)
    if (waking) stage.afterimage?.lay(stage.camera, player.feet)
    waking = undefined
    stage.renderer.shadowMap.needsUpdate = true
    document.documentElement.dataset['scene'] = scenes[i]!.name
    const listeners = new AbortController()
    listenForNudging(world, listeners.signal)
    const stopSound = visit.startSound?.()
    const ending = await live(world, visit, player)
    shot = visit.handOver?.(player) ?? scenes[i + 1]?.shot ?? shot
    listeners.abort()
    stopSound?.()
    player.dispose()
    if (ending === 'skipped') {
      hush()
      letGo()
      break
    }
    if (world.carried && player.glance > 0) {
      kept = world.carried
      stage.afterimage = stage.remember()
      waking = { fov: stage.camera.fov }
    }
  }
  return waking
}

const play = async () => {
  const names = dreams.map(d => d.name) as [string, ...string[]]
  const called = (name: string) => dreams.find(d => d.name === name)!
  let progress = readProgress(load('progress'))

  // `start=shop` begins at one scene. A page can set `data-start` instead, for sites that drop the query.
  const start = query.get('start') ?? document.documentElement.dataset['start']
  const wanted = dreams.find(d => d.scenes.some(s => s.name === start))
  let dream = wanted ?? called(openingDream(names, Math.random()))
  const scene = Math.max(0, dream.scenes.findIndex(s => s.name === start))
  const opening = dream.scenes[scene]!.shot
  // `at=x,y,z,yaw` starts somewhere else in that scene, to try one spot without walking there.
  const [x, y, z, yaw = 0] = query.get('at')?.split(',').map(Number) ?? []
  let from: { scene: number; shot: Shot; waking?: Waking | undefined } = { scene, shot: x !== undefined && y !== undefined && z !== undefined ? { feet: [x, y, z] as const, yaw, pitch: 0, fov: opening.fov } : opening }

  const firstClick = new Promise<void>(resolve => document.addEventListener('click', () => resolve(), { once: true }))
  const ready = await prepareAll(dream, scene === 0 ? from.shot : dream.scenes[0].shot)
  document.documentElement.dataset['scene'] = dream.scenes[scene]!.name
  await firstClick
  allowSound()
  void holdMouse()
  pauseWhenLeftAlone()
  canvas.addEventListener('click', () => { if (!isNudging) void canvas.requestPointerLock() })
  showOverlay({
    resume: () => void resume(),
    skip() {
      wantsToSkip = true
      void resume()
    },
  })

  for (;;) {
    const waking = await dreamThrough(dream, ready.get(dream)!, from)
    progress = leave(names, progress, dream.name)
    save('progress', progress)
    dream = called(nextDream(names, progress))
    from = { scene: 0, shot: dream.scenes[0].shot, waking }
  }
}

await startPhysics()
const picture = query.get('picture')
// `scene-closeUp@3.5` takes the picture three and a half seconds in.
const [view, moment] = picture?.split('@') ?? []
const [sceneName, closeUp] = view?.split('-') ?? []
const pictured = dreams.flatMap(d => d.scenes).find(s => s.name === sceneName)
if (import.meta.env.DEV && query.has('gallery')) await (await import('./engine/gallery.ts')).gallery(stage)
else if (picture && pictured) {
  const wanted: CloseUp = closeUp ? pictured.closeUps![closeUp]! : pictured
  await takePicture(picture, pictured, { ...wanted, picturedAt: moment === undefined ? wanted.picturedAt : Number(moment) })
}
else await play()
