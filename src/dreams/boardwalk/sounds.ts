import { playSound } from '../../engine/sound.ts'

export type BlockSound = 'doorOpen' | 'doorClose' | 'blockHit' | 'woodStep'
export const play = (sound: BlockSound, volume: number) => playSound(sound, volume)
