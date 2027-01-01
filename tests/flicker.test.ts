import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MeshBasicMaterial, Vector3, type BufferGeometry, type Material } from 'three'
import { buildHouse, type Kit } from '../src/dreams/there/brownstone.ts'
import { doorAt, FLOORS, type House } from '../src/dreams/there/block.ts'
import type { Placement } from '../src/engine/kit.ts'
import { FlickerFinder } from './flicker.ts'

const EYES = 1.62
const NAMES = ['ashlar', 'stone', 'brick', 'plain', 'iron', 'wood', 'cloth', 'shadow', 'glass'] as const
const materials = Object.fromEntries(NAMES.map(name => [name, Object.assign(new MeshBasicMaterial(), { name })])) as unknown as Kit['materials']
const HOUSE: House = { wall: 'chocolate', hasBay: false, isTall: false, door: 1, hood: 'flat', trim: 'fluted', doorPaint: 'black', fence: 'spears', yard: 'hedge', cornice: 'black', cloths: ['linen', 'white'], seed: 5 }

for (const look of [{ hood: 'flat', trim: 'fluted', hasBay: false }, { hood: 'pointed', trim: 'fluted', hasBay: true }, { hood: 'arched', trim: 'moulded', hasBay: false }] as const) {
  test(`nothing flickers on a house with ${look.hood} hoods${look.hasBay ? ' and a bay' : ''}`, async () => {
    const house = { ...HOUSE, ...look }
    const finder = new FlickerFinder()
    // The shadows lie on the curtains on purpose, and are drawn to allow for it.
    const near = { add(material: Material, geometry: BufferGeometry, placement: Placement) { if (material !== materials.shadow) finder.add(material, geometry, placement) } } as Kit['solid']
    await buildHouse({ solid: near, fine: near, distant: { add() {} } as unknown as Kit['distant'], planters: [], materials }, { at: [0, 0, 0] }, house, false)
    const door = doorAt(house)
    const onSteps = [-0.45, 0, 0.45].map(by => new Vector3(door + by, FLOORS.parlour + EYES, 0.7))
    const onPavement = [[door, 4.2], [-1, 4.2], [4.5, 4.2], [-3, 9], [2, 9], [7, 9]].map(([x, z]) => new Vector3(x, EYES, z))
    const clashes = finder.find([...onSteps, ...onPavement])
    assert.deepEqual(clashes.map(({ at, area, parts }) => `${parts.join(' on ')} at ${at.toArray().map(n => n.toFixed(2))}, ${(area * 1e4).toFixed(0)} cm²`), [])
  })
}
