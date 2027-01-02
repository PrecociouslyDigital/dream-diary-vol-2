import { Group, Mesh } from 'three'
import { growLawn, plantBlades, plantClumps } from './grass.ts'
import { shapeLand } from './land.ts'

/** The land outside, without its river. `blades` is the part of `outlook` that reflections skip. `rough` is a simple version, for baking light. `blow` moves the wind on. */
export const buildOutlook = async (): Promise<{ outlook: Group; blades: Group; rough: Mesh; blow(seconds: number): void }> => {
  const wind = { value: 0 }
  const [lawn, blades, clumps] = await Promise.all([growLawn(wind), plantBlades(wind), plantClumps(wind)])
  const land = new Mesh(await shapeLand(240, 300), lawn)
  land.receiveShadow = true
  return { outlook: new Group().add(land, blades, clumps), blades, rough: new Mesh(await shapeLand(24, 30), lawn), blow(seconds) { wind.value += seconds } }
}
