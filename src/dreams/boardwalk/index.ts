import type { Dream } from '../../engine/dream.ts'
import { boardwalk } from './boardwalk.ts'
import { street } from './street.ts'
import { shop } from './shop.ts'

export const dream: Dream = { name: 'boardwalk', scenes: [boardwalk, street, shop] }
