import { Scene } from 'three'
import type { DreamScene } from '../../engine/dream.ts'

export const shop: DreamScene = {
  name: 'shop',
  shot: { feet: [0, 0, 0], yaw: 0, pitch: 0, fov: 70 },
  picturedAt: 0,
  load: async () => ({ scene: new Scene(), solids: [], look: { film: 'none' }, update: () => 'staying' }),
}
