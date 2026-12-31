import type { MaterialSource, ModelSource, SkySource } from './tools/sources.ts'

type Model = {
  source: ModelSource
  /** Metres tall. Leave it out to keep the size the model came with. */
  height?: number
  /** Degrees about x, y and z that stand the model upright, facing +z. */
  turn?: readonly [number, number, number]
  triangles?: number
  textureSize?: 256 | 512 | 1024
  /** Drops the textures and everything but the largest piece, for models that get a new material. */
  shapeOnly?: true
}
/** `metres` is the width of one tile of the texture. */
type Material = { source: MaterialSource; metres: number; textureSize?: 256 | 512 | 1024 }
type Sky = { source: SkySource }

const polyhaven = (id: string) => ({ from: 'polyhaven', id }) as const
const ambientcg = (id: string) => ({ from: 'ambientcg', id }) as const
const objaverse = (uid: string) => ({ from: 'objaverse', uid }) as const

const define = <M extends string, T extends string, S extends string>(manifest: {
  models: Record<M, Model>; materials: Record<T, Material>; skies: Record<S, Sky>
}) => manifest

export const manifest = define({
  models: {
    aircon: { source: polyhaven('exterior_aircon_unit'), triangles: 3000, textureSize: 512 },
    utilityBox: { source: polyhaven('utility_box_01'), triangles: 3000, textureSize: 512 },
    chair: { source: polyhaven('plastic_monobloc_chair_01'), triangles: 2500, textureSize: 256 },
    crate: { source: polyhaven('plastic_crate_01'), triangles: 3000, textureSize: 512 },
    trashbag: { source: polyhaven('trashbag'), triangles: 3000, textureSize: 512 },
    shutterDoor: { source: polyhaven('rollershutter_door'), triangles: 3000, textureSize: 512 },
    pottedPlant: { source: polyhaven('potted_plant_02'), triangles: 5000, textureSize: 512 },

    awning: { source: objaverse('a3cd8618bb91405fb8e475689690f537'), height: 0.8 },
    lampAwning: { source: objaverse('4985b1eb847f4a048028bd33ae16282b'), height: 0.8 },
    lantern: { source: objaverse('fb9dcbaee7214e7c8da3fce53f20d62f'), height: 0.6 },
    neonPalm: { source: objaverse('f8366d37c75b4a92b784ffbb72f3900a'), height: 1.6, turn: [-90, 0, 0] },
    neonCherry: { source: objaverse('ba11464601794316a2351d150774f10d'), height: 1.3 },
    neonPizza: { source: objaverse('51929116570a40aea2b1f28790122a4b'), height: 1.1, turn: [90, 0, 0] },
    neonSushi: { source: objaverse('5b149cbbabaf4aefbbd06e4153aaf2f3'), height: 1.2, turn: [0, 90, 0] },
    signTall: { source: objaverse('fab087c62fc3459a8b7664757d980c28'), height: 2.2 },
    signBar: { source: objaverse('5921cab512484fa780c34f418ddaa2d8'), height: 2.2 },
    signSet: { source: objaverse('188e5d8dd2cb4f098871b5dd5f6fa990'), height: 2 },

    gondola: { source: objaverse('ae4e079225ee4982b61b048ea4c1081a'), height: 1.9 },
    storeShelves: { source: objaverse('8406794ee19b4af49e0ccc02d1132915'), height: 1.6, triangles: 20000 },
    tube: { source: polyhaven('mounted_fluorescent_lights'), triangles: 6000, textureSize: 512 },
    register: { source: polyhaven('CashRegister_01'), triangles: 6000, textureSize: 512 },
    wetFloor: { source: polyhaven('WetFloorSign_01'), triangles: 1500, textureSize: 512 },
    camera: { source: polyhaven('security_camera_01'), triangles: 3000, textureSize: 256 },
    pot: { source: polyhaven('brass_pot_01'), textureSize: 512 },
    postcards: { source: polyhaven('postcard_set_01'), textureSize: 1024 },
    cartons: { source: polyhaven('cardboard_box_01'), triangles: 2000, textureSize: 512 },
    gumball: { source: objaverse('4fccac6257d64c3680bd81fc8f34675d'), height: 1.2, triangles: 8000 },

    peasGreen: { source: objaverse('75d29ebba3824ce48b5c980b2d01aef1'), height: 0.24, triangles: 1500 },
    peasCarrot: { source: objaverse('635bdaa39ce44523823ccaf7a239d522'), height: 0.24, triangles: 1500 },
    snackTrio: { source: objaverse('fb44add4533149ab9dc559ec34d1b96c'), height: 0.24, triangles: 4000 },
    chipBag: { source: objaverse('7116fcdfbc3b4ad0bd578d6728915f84'), height: 0.26, triangles: 1500 },
    shrimp: { source: objaverse('371bf54b6d2c40229ec45bca7feb3db6'), height: 0.03, triangles: 900, shapeOnly: true },

    catGold: { source: objaverse('9c1cd4d051bc419b8ce121f9cd2730ff'), height: 0.2, triangles: 4000 },
    catWhite: { source: objaverse('118f19a1e9a1479285a3141c0d1f9b3f'), height: 0.2, triangles: 4000 },
    catOrange: { source: objaverse('381487a18ca948808f3f1d2e4a7373f2'), height: 0.2, triangles: 4000 },
    catPainted: { source: objaverse('c6361e9accb24b8a986b25ff29327743'), height: 0.16, triangles: 3000 },
    globeHouse: { source: objaverse('3da3172455de4e8a855cd078bb5edb36'), height: 0.13, triangles: 5000 },
    globeSnow: { source: objaverse('35c6c839cd3841928e1ad03a4b5a5f52'), height: 0.14, triangles: 5000 },
    dolls: { source: objaverse('6b6c83e2d10f4d348e46b03994ccd8c4'), height: 0.18, triangles: 4000 },
    dollRed: { source: objaverse('0172156b20154a4e92d071bb3ebb0105'), height: 0.2, triangles: 3000 },
    liberty: { source: objaverse('a6eed066d5044ff6bd1d1ba1954a092e'), height: 0.3, triangles: 4000 },
    eiffel: { source: objaverse('c91c6bd4f96c4bca8e983a7c4c659d22'), height: 0.3 },
    torii: { source: objaverse('83f8f7fd06094cea86b0065a4412976f'), height: 0.15 },
    pagoda: { source: objaverse('6e5c75e219db492e9578014bf43736fa'), height: 0.3, triangles: 4000 },
    magnetCrab: { source: objaverse('eb1ff20f88534b8c8e7e98d4fdf44c22'), height: 0.07, triangles: 800, textureSize: 256 },
    magnetBeach: { source: objaverse('e4b15edd066842dbad9f14b1ad3cafe7'), height: 0.09, turn: [90, 0, 0], triangles: 800, textureSize: 256 },
    plushElephant: { source: objaverse('5072de467d74471fbbc7d945514c5d27'), height: 0.26, triangles: 4000 },
    plushBear: { source: objaverse('304f877357de42a6a018b1d96fa571af'), height: 0.28, triangles: 4000 },
    plushWhale: { source: objaverse('e099fdc80c954e44b784d9b9127ec4fc'), height: 0.18 },
    plushRay: { source: objaverse('ab8a4df5160f4dd8953beb9e485820b8'), height: 0.1 },
    plushDino: { source: objaverse('ba528ba533d749a6b710b01b48fddac2'), height: 0.3, triangles: 4000 },
  },
  materials: {
    brick: { source: polyhaven('red_brick'), metres: 2 },
    brickDark: { source: polyhaven('brick_wall_10'), metres: 2 },
    concrete: { source: polyhaven('concrete_wall_008'), metres: 3, textureSize: 512 },
    asphalt: { source: polyhaven('asphalt_02'), metres: 3 },
    mesh: { source: ambientcg('MetalWalkway006'), metres: 0.7 },
    meshFine: { source: ambientcg('MetalWalkway003'), metres: 0.8, textureSize: 512 },
    metal: { source: polyhaven('rusty_painted_metal'), metres: 1.5, textureSize: 512 },
    corrugated: { source: ambientcg('CorrugatedSteel005'), metres: 1.2, textureSize: 512 },
    ceilingTile: { source: ambientcg('OfficeCeiling001'), metres: 2.4 },
    lino: { source: polyhaven('floor_tiles_06'), metres: 2.4 },
    plaster: { source: polyhaven('painted_plaster_wall'), metres: 2.5, textureSize: 512 },
  },
  skies: {
    dusk: { source: polyhaven('qwantani_dusk_2_puresky') },
  },
})

export type ModelId = keyof typeof manifest.models
export type MaterialId = keyof typeof manifest.materials
export type SkyId = keyof typeof manifest.skies
