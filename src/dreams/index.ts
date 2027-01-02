import type { Dream } from '../engine/dream.ts'
import { pigMan, souvenirs } from './boardwalk/index.ts'
import { gondola, ouagadougou } from './ouagadougou/index.ts'
import { killhouse } from './killhouse/index.ts'
import { there } from './there/index.ts'
import { secondFloor, tradition } from './tradition/index.ts'
import { valhalla } from './valhalla/index.ts'

/** The order the dreams take turns in. */
export const dreams: readonly [Dream, ...Dream[]] = [pigMan, souvenirs, there, valhalla, ouagadougou, gondola, killhouse, secondFloor, tradition]
