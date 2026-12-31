import type { SoundId } from '../../../assets.manifest.ts'
import { playSound } from '../../engine/sound.ts'

export type BlockSound = 'doorOpen' | 'doorClose' | 'punch' | 'woodStep' | 'pigHurt' | 'pigGrunt'
export const play = (sound: BlockSound, volume = 1) => playSound(sound satisfies SoundId, volume)
