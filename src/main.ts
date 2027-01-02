import { KEEPS_GROUND } from './engine/afterimage.ts'
import { Box3, Vector3 } from 'three'
import { match } from 'ts-pattern'
import { namesUsedBy, watchDownloads } from './engine/assets.ts'
import type { Carried, CloseUp, Dream, AnyScene, From, Shot, Visit, World } from './engine/dream.ts'
import { startPhysics } from './engine/physics.ts'
import { actionsFor, clash, keyOf, USUAL_KEYS, type Action } from './engine/actions.ts'
import { keys, learn, NO_CONTROLS, watchControls, type Controls } from './engine/controls.ts'
import { Player, STROLL, type Waking } from './engine/player.ts'
import { lineUp, loadInTurn } from './engine/lineup.ts'
import { loadingScreen } from './engine/loading-screen.ts'
import { rest, setPace } from './engine/pace.ts'
import { leave, nextDream, openingDream, readProgress } from './engine/progress.ts'
import { load, save } from './engine/saved.ts'
import { allowSound, loadSounds, pauseSound } from './engine/sound.ts'
import { actionsIn } from './engine/scene.ts'
import { Stage } from './engine/stage.ts'
import { hush, tickSubtitles } from './engine/subtitles.ts'
import { frameSeconds } from './engine/time.ts'
import { creditDream, isPaused, pause, showOverlay, unpause } from './menu/menu.tsx'
import { dreams } from './dreams/index.ts'

const STEP = 1 / 60

const canvas = document.querySelector('canvas')!
const query = new URLSearchParams(location.search)
const stage = new Stage(canvas)
const together = dreams.flatMap(({ scenes }) => scenes.map(actionsIn))
if (import.meta.env.DEV) for (const scene of together) for (const a of scene) for (const b of scene) {
  if (clash(together, a, b) && USUAL_KEYS[a].some(key => (USUAL_KEYS[b] as readonly string[]).includes(key))) throw new Error(`"${a}" and "${b}" usually share a key, but one scene has both`)
}
const controls = watchControls(() => document.pointerLockElement === canvas)

const enter = ({ gait = STROLL }: AnyScene, world: World<Action>, shot: Shot, { waking, from = 'before', by = controls }: { waking?: Waking | undefined; from?: From; by?: Controls } = {}): { player: Player; visit: Visit<Action> } => {
  const visit = world.begin(from)
  stage.show(world)
  const player = new Player(stage.camera, canvas, world, gait, shot, by, waking)
  visit.update(0, player)
  return { player, visit }
}

const takePicture = async (name: string, scene: AnyScene, { shot, picturedAt, taps = {} }: CloseUp) => {
  const world = await scene.load(stage)
  const { player, visit } = enter(scene, world, shot)
  stage.renderer.shadowMap.needsUpdate = true
  const due = Object.entries(taps).map(([second, action]) => ({ second: Number(second), action }))
  for (let t = 0; t < picturedAt; t += STEP) {
    for (const { second, action } of due) if (second >= t && second < t + STEP) controls.tap(action)
    if (due.length > 0) player.update(STEP)
    visit.update(STEP, player)
    world.carried?.update(STEP, player.glance)
  }
  stage.carried = world.carried?.scene
  stage.render(STEP)
  stage.render(STEP)
  canvas.classList.add('awake')
  if (import.meta.env.DEV) await letToolsLook(scene, world)
  document.documentElement.dataset['pictured'] = name
}

/** Lets `npm run shoot` move the camera, and `npm run overlaps` search the scene. */
const letToolsLook = async (scene: AnyScene, world: World<Action>) => {
  const { findOverlaps } = await import('./engine/overlaps.ts')
  Object.assign(window, {
    lookFrom(x: number, y: number, z: number, yaw: number, pitch = 0, fov = 65, at = 0) {
      const { player, visit } = enter(scene, world, { feet: [x, y, z], yaw, pitch, fov })
      for (let t = 0; t < at; t += STEP) visit.update(STEP, player)
      for (let i = 0; i < 2; i++) stage.render(STEP)
      player.dispose()
    },
    overlapsNear: (x: number, y: number, z: number, metres: number) => findOverlaps(world.scene, new Box3().setFromCenterAndSize(new Vector3(x, y, z), new Vector3().setScalar(metres * 2))),
  })
}

const wait = (milliseconds: number) => new Promise(resolve => setTimeout(resolve, milliseconds))

let isNudging = false

let wantsMouse = false
/** Tries for a while, because browsers refuse for a moment after someone presses Esc. Pausing stops it, or the menu would have no cursor. */
const holdMouse = async () => {
  wantsMouse = true
  for (let tries = 0; tries < 8 && wantsMouse && document.pointerLockElement !== canvas; tries++) {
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
  wantsMouse = false
  pause()
  pauseSound()
}
const pauseWhenLeftAlone = () => {
  document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement !== canvas) stopPlaying() })
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopPlaying() })
  addEventListener('keydown', e => {
    if (e.code !== 'Escape') return
    // Safari leaves full screen unless the game cancels Esc.
    e.preventDefault()
    document.exitPointerLock()
  })
  const leaveAlone = () => { document.exitPointerLock(); stopPlaying() }
  addEventListener('blur', leaveAlone)
  // On itch.io, Chrome leaves full screen on Esc. This pauses without leaving.
  const isForPausing = (e: KeyboardEvent | MouseEvent) => actionsFor(keys.value, keyOf(e)).includes('pause')
  addEventListener('keydown', e => {
    if (!isForPausing(e) || e.repeat) return
    e.preventDefault()
    learn('pause')
    if (isPaused()) void resume()
    else leaveAlone()
  })
  addEventListener('mousedown', e => { if (!isPaused() && isForPausing(e)) leaveAlone() })
}

type Ending = 'left' | 'returned' | 'skipped'
let wantsToSkip = false

/** What the dreamer was looking down at when the last dream ended. It goes once they have looked up. */
let kept: Carried | undefined
const letGo = () => {
  kept = undefined
  stage.afterimage = undefined
}
const look = (seconds: number, world: World<Action>, { glance }: Player) => {
  if (glance === 0) letGo()
  const carried = kept ?? world.carried
  carried?.update(seconds, glance)
  stage.carried = glance > 0 ? carried?.scene : undefined
  stage.afterimage?.drawIn(glance)
}

const live = (world: World<Action>, visit: Visit<Action>, player: Player) => new Promise<Ending>(end => {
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
    match(moment).with('staying', () => { requestAnimationFrame(frame) }).with('leaving', () => end('left')).with('returning', () => end('returned')).exhaustive()
  }
  frame(performance.now())
})

const listenForNudging = (world: World<Action>, signal: AbortSignal) => {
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

type Ready = { world: World<Action>; uses: ReadonlySet<string> }
/** Another scene may be playing, so this one gets none of the player's keys. */
const seeFrom = (scene: AnyScene, world: World<Action>, shot: Shot) => enter(scene, world, shot, { by: NO_CONTROLS }).player.dispose()
const dreamOf = (scene: AnyScene) => dreams.find(d => d.scenes.includes(scene))!
const loadedWith = (scene: AnyScene): readonly AnyScene[] => {
  const { isShared, scenes } = dreamOf(scene)
  return isShared ? scenes.toReversed() : [scene]
}

/** Loads a scene, and any that share with it, and draws them so that entering is instant. Another scene may be playing meanwhile. */
const loadScene = async (wanted: AnyScene): Promise<ReadonlyMap<AnyScene, Ready>> => {
  const worlds = new Map<AnyScene, World<Action>>()
  const { sounds } = dreamOf(wanted)
  const uses = await namesUsedBy(async () => {
    const heard = loadSounds(sounds)
    for (const scene of loadedWith(wanted)) {
      await rest()
      watchDownloads(arrived => loadingScreen.fill(scene, arrived * 0.4))
      const world = await scene.load(stage)
      loadingScreen.fill(scene, 0.5)
      await stage.send(world, done => loadingScreen.fill(scene, 0.5 + done * 0.4))
      stage.aside(() => {
        seeFrom(scene, world, scene.shot)
        stage.warm(world)
      })
      loadingScreen.fill(scene, 1)
      worlds.set(scene, world)
    }
    await heard
  })
  return new Map([...worlds].map(([scene, world]) => [scene, { world, uses: new Set([...uses, ...sounds]) }]))
}
const loader = loadInTurn(loadScene)

/** Returns the first scene once all are ready, showing the loading screen if it has to wait. */
const arriveAt = async (...scenes: readonly [AnyScene, ...AnyScene[]]): Promise<Ready> => {
  if (scenes.some(scene => !loader.get(scene))) {
    setPace('waiting')
    loadingScreen.show(scenes.flatMap(loadedWith))
    for (const scene of scenes) await loader.need(scene)
    setPace('playing')
  }
  return loader.need(scenes[0])
}

/** Plays one dream from start to end, or until the player skips it. */
const dreamThrough = async ({ scenes }: Dream, from: { scene: number; shot: Shot; waking?: Waking | undefined }): Promise<Waking | undefined> => {
  let { shot, waking } = from
  let came: From = 'before'
  for (let i = from.scene; i < scenes.length;) {
    const scene = scenes[i]!
    const { world, uses } = await arriveAt(scene)
    creditDream(uses)
    // Ignores skips made on the loading screen.
    wantsToSkip = false
    const { player, visit } = enter(scene, world, shot, { waking, from: came })
    if (waking) stage.afterimage?.lay(stage.camera, player.feet)
    waking = undefined
    stage.renderer.shadowMap.needsUpdate = true
    document.documentElement.dataset['scene'] = scene.name
    const listeners = new AbortController()
    listenForNudging(world, listeners.signal)
    const stopSound = visit.startSound?.()
    const living = live(world, visit, player)
    loadingScreen.hide()
    const ending = await living
    const isReturning = ending === 'returned' && i > 0
    shot = (isReturning ? visit.handBack?.(player) : visit.handOver?.(player) ?? scenes[i + 1]?.shot) ?? shot
    came = isReturning ? 'after' : 'before'
    i += isReturning ? -1 : 1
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
      stage.afterimage = KEEPS_GROUND ? stage.remember(world.scene) : undefined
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
  // Chosen early, so that it can start loading.
  const chooseNext = () => called(nextDream(names, leave(names, progress, dream.name), Math.random()))
  let next = chooseNext()
  const lookAhead = () => lineUp(dreams, { dream, scene: from.scene, next })
  const [first, second = first] = lookAhead() as [AnyScene, ...AnyScene[]]
  loader.expect(lookAhead())
  const { world } = await arriveAt(first, second)
  seeFrom(first, world, from.shot)
  stage.renderer.shadowMap.needsUpdate = true
  stage.render(STEP)
  loadingScreen.hide()
  document.documentElement.dataset['scene'] = dream.scenes[scene]!.name
  await firstClick
  allowSound()
  void holdMouse()
  pauseWhenLeftAlone()
  canvas.addEventListener('click', () => { if (!isNudging) void canvas.requestPointerLock() })
  showOverlay({
    together,
    resume: () => void resume(),
    skip() {
      wantsToSkip = true
      void resume()
    },
  })

  for (;;) {
    loader.expect(lookAhead())
    const waking = await dreamThrough(dream, from)
    progress = leave(names, progress, dream.name)
    save('progress', progress)
    dream = next
    next = chooseNext()
    from = { scene: 0, shot: dream.scenes[0].shot, waking }
  }
}

await startPhysics()
const picture = query.get('picture')
// `scene-closeUp@3.5` takes the picture three and a half seconds in.
const [view, moment] = picture?.split('@') ?? []
const [sceneName, closeUp] = view?.split('-') ?? []
const pictured = dreams.flatMap(d => d.scenes).find(s => s.name === sceneName)
if (import.meta.env.DEV && query.has('gallery')) await (await import('./engine/gallery.ts')).gallery(stage, query.get('gallery')!.split(',').filter(Boolean))
else if (picture && pictured) {
  const wanted: CloseUp = closeUp ? pictured.closeUps![closeUp]! : pictured
  await takePicture(picture, pictured, { ...wanted, picturedAt: moment === undefined ? wanted.picturedAt : Number(moment) })
}
else await play()
