import { mdiBabyCarriage, mdiBike, mdiBikeFast, mdiBus, mdiCar, mdiTrainVariant, mdiWalk } from '@mdi/js'

/** A place on the map: avenues count up to the east, and streets count up to the north. */
export type Place = readonly [avenue: number, street: number]
export const HERE: Place = [1.45, 0]
export const THERE: Place = [-0.55, 7]

export type Icon = { paths: readonly string[]; isRushing?: true }
export type Mode = { name: string; icon: Icon; isOnFoot: boolean; mph: number; wait: number; turns: readonly Place[] }

const BY_CAR: readonly Place[] = [[2, 0], [2, 7]]
const ON_FOOT: readonly Place[] = [[1, 0], [1, 3], [0, 3], [0, 7]]

/** Every way to get There. */
export const MODES: readonly [Mode, ...Mode[]] = [
  { name: 'Driving', icon: { paths: [mdiCar] }, isOnFoot: false, mph: 6, wait: 3, turns: BY_CAR },
  { name: 'Walking', icon: { paths: [mdiWalk] }, isOnFoot: true, mph: 2.9, wait: 0, turns: ON_FOOT },
  { name: 'Transit', icon: { paths: [mdiTrainVariant] }, isOnFoot: false, mph: 9, wait: 8, turns: [[1, 0], [1, 7]] },
  { name: 'Biking', icon: { paths: [mdiBike] }, isOnFoot: false, mph: 9, wait: 1, turns: [[1, 0], [1, 7]] },
  { name: 'Walking faster', icon: { paths: [mdiWalk], isRushing: true }, isOnFoot: true, mph: 4.2, wait: 0, turns: ON_FOOT },
  { name: 'Driving (speeding)', icon: { paths: [mdiCar], isRushing: true }, isOnFoot: false, mph: 14, wait: 1, turns: BY_CAR },
  { name: 'Father with baby stroller', icon: { paths: [mdiWalk, mdiBabyCarriage] }, isOnFoot: true, mph: 2, wait: 6, turns: [[2, 0], [2, 2], [1, 2], [1, 4], [0, 4], [0, 5], [-1, 5], [-1, 7]] },
  { name: 'Bike courier', icon: { paths: [mdiBikeFast] }, isOnFoot: false, mph: 19, wait: 0, turns: [[1, 0], [1, 1], [0, 1], [0, 7]] },
  { name: 'Bus', icon: { paths: [mdiBus] }, isOnFoot: false, mph: 5, wait: 11, turns: [[1, 0], [1, 8], [-1, 8], [-1, 7]] },
]

export type End = 'you' | 'there'
const PLACES: Record<End, Place> = { you: HERE, there: THERE }

/** The way from one end to the other, which goes nowhere if they are the same. */
export const route = ({ turns }: Mode, from: End, to: End): readonly Place[] =>
  from === to ? [PLACES[to]] : from === 'you' ? [HERE, ...turns, THERE] : [THERE, ...turns.toReversed(), HERE]

const MILES = { avenue: 0.17, street: 0.05 }
export const miles = (places: readonly Place[]) =>
  places.slice(1).reduce((sum, [a, s], i) => sum + Math.abs(a - places[i]![0]) * MILES.avenue + Math.abs(s - places[i]![1]) * MILES.street, 0)
export const minutes = (mode: Mode, from: End, to: End) => from === to ? 0 : Math.max(1, Math.round(miles(route(mode, from, to)) / mode.mph * 60 + mode.wait))
