import { MathUtils, Vector3, type Object3D } from 'three'
import type { DreamScene, Shot } from '../../engine/dream.ts'
import { cityNoise, DOCKS, listenFrom, loopSound } from '../../engine/sound.ts'
import { onRiver, RIDE as COURSE } from './valley.ts'
import { loadView } from './view.ts'

const RIDE = { from: COURSE.from, aside: 0, speed: COURSE.length / 75, seconds: 75 } as const
/** Where the passenger sits, in metres behind the middle of the boat, and how low. */
const SEAT = { back: 1.7, feet: -0.28 } as const

/** One stroke of the oar, in seconds. Nobody is rowing. The oar moves by itself. */
const STROKE = 3.6
const row = (oar: Object3D, clock: number) => {
  const t = clock / STROKE * Math.PI * 2
  // The blade goes back through the water and returns above it.
  oar.rotation.set(-1.1 - 0.22 * Math.max(0, Math.sin(t)), 0, 0.5 * Math.cos(t) - 0.15)
}

const seatAt = (along: number): Shot => {
  const { x, z, turn } = onRiver(along - SEAT.back, RIDE.aside)
  return { feet: [x, SEAT.feet, z], yaw: turn + 180, pitch: 8, fov: 50 }
}

/** A ride down the river towards the arch. The passenger can look around, and stays in their seat. */
export const ride: DreamScene = {
  name: 'ride',
  shot: seatAt(RIDE.from),
  picturedAt: 0.05,
  closeUps: { oar: { shot: { ...seatAt(RIDE.from), yaw: seatAt(RIDE.from).yaw - 120, pitch: -18 }, picturedAt: 1 }, later: { shot: seatAt(RIDE.from), picturedAt: 60 } },
  async load(stage) {
    const { world, gondola, oar, outside, below, mirrorStill, pass } = await loadView(stage)
    return {
      ...world,
      solids: [{ centre: [0, SEAT.feet - 0.5, seatAt(RIDE.from).feet[2]], size: [4000, 1, 4000] }],
      gait: { walk: 0, run: 0, runBy: 'holding', bob: 'gentle' },
      begin() {
        gondola.visible = outside.visible = below.visible = true
        mirrorStill(false)
        let clock = 0
        let docks: ReturnType<typeof cityNoise> | undefined
        const seat = new Vector3(...seatAt(RIDE.from).feet)
        return {
          update(seconds, player) {
            pass(seconds)
            docks?.update(seconds)
            clock += seconds
            const along = RIDE.from + clock * RIDE.speed
            const next = new Vector3(...seatAt(along).feet)
            player.shift(next.clone().sub(seat).setY(0))
            seat.copy(next)
            const { x, z, turn } = onRiver(along, RIDE.aside)
            gondola.position.set(x, -0.14 + Math.sin(clock * 1.1) * 0.02, z)
            // The model points along x.
            gondola.rotation.set(Math.sin(clock * 0.8) * 0.014, MathUtils.degToRad(turn - 90), 0)
            row(oar, clock)
            listenFrom(player.eye)
            return clock > RIDE.seconds ? 'leaving' : 'staying'
          },
          startSound() {
            docks = cityNoise(DOCKS)
            const [water, oars] = [loopSound('river'), loopSound('oars')]
            water.setVolume(0.2)
            oars.setVolume(0.12)
            return () => { for (const sound of [docks, water, oars]) sound?.stop() }
          },
        }
      },
    }
  },
}
