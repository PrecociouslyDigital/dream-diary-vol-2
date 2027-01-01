import { MathUtils, Vector3 } from 'three'
import type { DreamScene, Shot } from '../../engine/dream.ts'
import { listenFrom } from '../../engine/sound.ts'
import { onRiver, RIDE as COURSE } from './valley.ts'
import { loadView } from './view.ts'

const RIDE = { from: COURSE.from, aside: 0, speed: COURSE.length / 75, seconds: 75 } as const
/** Where the passenger sits, in metres behind the middle of the boat, and how low. */
const SEAT = { back: 1.7, feet: -0.28 } as const

const seatAt = (along: number): Shot => {
  const { x, z, turn } = onRiver(along - SEAT.back, RIDE.aside)
  return { feet: [x, SEAT.feet, z], yaw: turn + 180, pitch: 8, fov: 62 }
}

/** A ride down the river towards the arch. The passenger can look around, and stays in their seat. */
export const ride: DreamScene = {
  name: 'ride',
  shot: seatAt(RIDE.from),
  picturedAt: 0.05,
  closeUps: { later: { shot: seatAt(RIDE.from), picturedAt: 60 } },
  async load(stage) {
    const { world, gondola, pass } = await loadView(stage)
    return {
      ...world,
      solids: [{ centre: [0, SEAT.feet - 0.5, seatAt(RIDE.from).feet[2]], size: [4000, 1, 4000] }],
      gait: { walk: 0, run: 0, runBy: 'shift', bob: 'gentle' },
      begin() {
        gondola.visible = true
        let clock = 0
        const seat = new Vector3(...seatAt(RIDE.from).feet)
        return {
          update(seconds, player) {
            pass(seconds)
            clock += seconds
            const along = RIDE.from + clock * RIDE.speed
            const next = new Vector3(...seatAt(along).feet)
            player.shift(next.clone().sub(seat).setY(0))
            seat.copy(next)
            const { x, z, turn } = onRiver(along, RIDE.aside)
            gondola.position.set(x, -0.14 + Math.sin(clock * 1.1) * 0.02, z)
            // The model points along x.
            gondola.rotation.set(Math.sin(clock * 0.8) * 0.014, MathUtils.degToRad(turn - 90), 0)
            listenFrom(player.eye)
            return clock > RIDE.seconds ? 'leaving' : 'staying'
          },
        }
      },
    }
  },
}
