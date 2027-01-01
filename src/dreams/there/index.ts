import type { Dream } from '../../engine/dream.ts'
import { brownstones } from './street.ts'

/** Ends when the player puts their phone away. */
export const there: Dream = { name: 'there', scenes: [brownstones], sounds: ['cityRoar', 'sparrow', 'cardinal', 'blueJay', 'leaves', 'pocket', 'lockedDoor'] }
