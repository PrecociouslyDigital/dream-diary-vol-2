import type { MaterialSource, ModelSource, SkySource, SoundSource } from './tools/sources.ts'

type Model = {
  source: ModelSource
  /** Metres tall. Leave it out to keep the size the model came with. */
  height?: number
  /** Degrees about x, y and z that stand the model upright, facing +z. */
  turn?: readonly [number, number, number]
  triangles?: number
  /** Flat-shades the model, so that hard edges don't stop it reaching `triangles`. */
  isFlat?: true
  textureSize?: 256 | 512 | 1024 | 2048
  /** Materials whose shapes are left out. */
  without?: readonly string[]
  /** Keeps only these meshes, each as an object of its own with the same name, so that code can move them apart. */
  parts?: readonly string[]
  /** Keeps the animations, and the one skeleton with this index. */
  animated?: { skin: number }
}
/** `metres` is the width of one tile of the texture. */
type Material = { source: MaterialSource; metres: number; textureSize?: 256 | 512 | 1024 | 2048 }
type Sky = { source: SkySource }
type Sound = {
  source: SoundSource
  /** `from` and `seconds` cut out part of a longer recording. */
  from?: number
  seconds?: number
  /** Low-pass cutoff in hertz, to dull a sound. */
  below?: number
  /** High-pass cutoff in hertz, to remove wind and rumble. */
  above?: number
  /** Blends the end into the start, so that it repeats without a gap. Needs `seconds`. */
  isLoop?: true
  /** Playback speed. It shifts the pitch too: 0.5 is an octave lower. */
  speed?: number
}

const polyhaven = (id: string) => ({ from: 'polyhaven', id }) as const
const ambientcg = (id: string) => ({ from: 'ambientcg', id }) as const
const objaverse = (uid: string) => ({ from: 'objaverse', uid }) as const

const freesound = (id: number) => ({ from: 'freesound', id }) as const

/** Loops play from this many seconds in to this many seconds before the end. The asset tool pads them to match. */
export const LOOP_MARGIN = 0.15

const define = <M extends string, T extends string, S extends string, N extends string>(manifest: {
  models: Record<M, Model>; materials: Record<T, Material>; skies: Record<S, Sky>; sounds: Record<N, Sound>
}) => manifest

export const manifest = define({
  models: {
    crate: { source: polyhaven('plastic_crate_01'), triangles: 3000, textureSize: 512 },
    pottedPlant: { source: polyhaven('potted_plant_02'), triangles: 5000, textureSize: 512 },

    rider: { source: objaverse('ad3fe0536f4f40c5a2de5b5649b2e639'), height: 4.2, triangles: 16000, textureSize: 1024 },
    bollard: { source: objaverse('cb3dfbc282e74ac5bb0c83e1a6df37b9'), height: 1.05, triangles: 1500, textureSize: 256 },
    lampPost: { source: polyhaven('street_lamp_01'), triangles: 5000, textureSize: 512 },
    bench: { source: objaverse('01a5b64427984632bb44242da3813bb1'), height: 0.85 },
    awning: { source: objaverse('a3cd8618bb91405fb8e475689690f537'), height: 0.8 },

    storeShelves: { source: objaverse('8406794ee19b4af49e0ccc02d1132915'), height: 1.6, triangles: 20000 },
    register: { source: polyhaven('CashRegister_01'), triangles: 6000, textureSize: 512 },
    wetFloor: { source: polyhaven('WetFloorSign_01'), triangles: 1500, textureSize: 512 },
    camera: { source: polyhaven('security_camera_01'), triangles: 3000, textureSize: 256 },
    woman: { source: objaverse('bbaa566445074509a32ef5059a9d0bc2'), height: 1.22, animated: { skin: 0 } },
    burner: { source: objaverse('fc7b9b2644754ef0ae427ea9ee55210f'), height: 0.09 },
    pan: { source: polyhaven('brass_pan_01'), textureSize: 512 },
    postcards: { source: polyhaven('postcard_set_01'), textureSize: 1024 },
    cartons: { source: polyhaven('cardboard_box_01'), triangles: 2000, textureSize: 512 },
    gumball: { source: objaverse('4fccac6257d64c3680bd81fc8f34675d'), height: 1.2, triangles: 8000 },

    peasGreen: { source: objaverse('75d29ebba3824ce48b5c980b2d01aef1'), height: 0.24, triangles: 1500 },
    peasCarrot: { source: objaverse('635bdaa39ce44523823ccaf7a239d522'), height: 0.24, triangles: 1500 },
    snackTrio: { source: objaverse('fb44add4533149ab9dc559ec34d1b96c'), height: 0.24, triangles: 4000 },
    chipBag: { source: objaverse('7116fcdfbc3b4ad0bd578d6728915f84'), height: 0.26, triangles: 1500 },

    loaf: { source: objaverse('a605905280c54e90ae8876b50f93f2d1'), height: 0.13, triangles: 500, textureSize: 256 },
    baguette: { source: objaverse('3a3ffc68e286474a85377f4e9e7292bf'), height: 0.085, triangles: 500, isFlat: true, textureSize: 256 },
    croissant: { source: polyhaven('croissant'), triangles: 500, textureSize: 256 },
    breadBasket: { source: objaverse('bb7e9cf4496f420c8d825d2e507f124b'), height: 0.4, triangles: 2500 },
    cake: { source: polyhaven('strawberry_chocolate_cake'), triangles: 1500, textureSize: 256 },
    pretzel: { source: objaverse('afebd0f2418a4daca865cca0e485726f'), triangles: 1500, textureSize: 256 },
    espressoMachine: { source: objaverse('bab05bc7805d4b0dbc2cdcbb48441956'), height: 0.5, triangles: 4000 },
    cup: { source: objaverse('f94f06d5782b4b9eb7f19508c912c854'), height: 0.075, triangles: 600, textureSize: 256 },
    cafeBoard: { source: objaverse('091c13376ab444db9ca72b965fa9df2f'), height: 1 },
    espressoSign: { source: objaverse('6c4f52c52f66432f990cac928b6da690'), height: 0.3, triangles: 5000, isFlat: true, textureSize: 256 },
    cafeChair: { source: objaverse('30861044fa0d4d0b858cdc9eaa843af4'), height: 0.88, triangles: 1000, textureSize: 256 },
    stool: { source: polyhaven('metal_stool_01'), triangles: 1000, textureSize: 256 },
    cafeTable: { source: objaverse('4517652104744f4981defb6d4d18e481'), height: 0.74, textureSize: 256 },
    wineBottle: { source: objaverse('f2593afa7d63416a8acf4abe8fcbfcf7'), height: 0.31, triangles: 500, textureSize: 256 },
    wineGlass: { source: objaverse('a47ae444076342ccbcb3670598a4fcf2'), height: 0.2, triangles: 500, textureSize: 256 },
    copperLamp: { source: objaverse('4e71f7415f4b4167a270e24e75ef62a9'), height: 0.4, triangles: 800, textureSize: 256 },
    openSign: { source: objaverse('9a924db296cf4a1eb12991702ab48da5'), triangles: 1900, textureSize: 256 },
    dressForm: { source: objaverse('edce03ca9ee8410b8e0485504597389b'), height: 1.6, triangles: 2500 },
    beadedDress: { source: objaverse('a9643e0991d544eca968de7a7f9af140'), height: 1, triangles: 2500 },
    printDress: { source: objaverse('2612be461f424810ad1b1630d466b5ee'), height: 1, triangles: 2500 },
    shirt: { source: objaverse('c8d6912dc26340768dfaca1a83c4dd5e'), height: 0.7, triangles: 1200 },
    handbag: { source: objaverse('5c1fbd5bb1fd4c3f952293cd5afaf4fc'), height: 0.42, triangles: 800, textureSize: 256 },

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

    // Whole cars for close up, and light ones for a distance.
    cutlass: { source: objaverse('78f76d386a4341b0b71745bdc50fd5ab'), height: 1.4, turn: [0, 180, 0], textureSize: 2048 },
    cutlassFar: { source: objaverse('78f76d386a4341b0b71745bdc50fd5ab'), height: 1.4, turn: [0, 180, 0], triangles: 4000, textureSize: 256 },
    crownVic: { source: objaverse('4796500e717b42949998bb94c00ea200'), height: 1.48, turn: [0, -90, 0], textureSize: 2048 },
    crownVicFar: { source: objaverse('4796500e717b42949998bb94c00ea200'), height: 1.48, turn: [0, -90, 0], triangles: 4000, textureSize: 256 },
    sedan: { source: objaverse('000b76f2b03e44e8ab44e1a1614be0f4'), height: 1.75, turn: [0, 180, 0], textureSize: 2048 },
    sedanFar: { source: objaverse('000b76f2b03e44e8ab44e1a1614be0f4'), height: 1.75, turn: [0, 180, 0], triangles: 4000, textureSize: 256 },
    taxi: { source: objaverse('2429a825ff1646568e8e6e1453f9c501'), height: 1.6, textureSize: 2048 },
    taxiFar: { source: objaverse('2429a825ff1646568e8e6e1453f9c501'), height: 1.6, triangles: 4000, textureSize: 256 },
    lantern: { source: objaverse('f57db125f5e947db91c082d71c868610'), height: 0.42, triangles: 1500, textureSize: 256 },
    urn: { source: objaverse('c0c7f5fa24704a23b0f3cbdd689b8176'), height: 1 },
    streetLamp: { source: objaverse('4efdeb23f30e49aab10fac0c3064443d'), height: 4.2 },
    hydrant: { source: objaverse('0a9b36d36e904aee8b51e978a7c0acfd'), height: 0.8, triangles: 3000 },
    streetBin: { source: objaverse('c5d23e21daef4fc2a62704149f5f9af6'), height: 0.95 },
    trashBag: { source: objaverse('e0e9fb929170400c87c03c49a50ce315'), height: 0.5, triangles: 500, textureSize: 256 },

    oldViking: { source: objaverse('600e821c90e74cc8ae1bb078609327f0'), height: 1.78, textureSize: 2048 },
    meadHall: { source: objaverse('4533468d63a64f8b816e95d422da078e'), triangles: 50000, textureSize: 512, without: ['Fork_Mat', 'Knife_Mat', 'Spoon_Mat', 'lambert27', 'lambert30'] },
    lettuceBowl: { source: objaverse('8c1485f88cbe48688a2d14c793a632ca'), height: 0.15, triangles: 9000, without: ['CERAMICA'] },
    woodenBowl: { source: objaverse('0c84252f66b44ed5a1b48f65bc11b43c'), height: 0.1, textureSize: 512 },
    woodenFork: { source: objaverse('c181f252549e4da1a4c01fdadf4f77c7'), height: 0.011, textureSize: 256 },
    tankard: { source: objaverse('222e119436654a498913c10250cc1328'), height: 0.19, textureSize: 512 },

    gondola: { source: objaverse('9f2a7e32570641269d2550bfc7421181'), height: 1.9, textureSize: 1024 },
    dugout: { source: objaverse('36b2e4c732834705880f44e3981f5ed8'), height: 1.1, triangles: 600, textureSize: 256 },
    rowingBoat: { source: objaverse('f4b38ccf5ffb46018aa7931c0e106654'), height: 0.78, triangles: 700, textureSize: 256 },
    skiff: { source: objaverse('800ba0d317de4b86b0e3646416c77193'), triangles: 700, isFlat: true, textureSize: 256 },
    trawler: { source: objaverse('421f3239115c44539686fcb62835f115'), height: 9 },
    steamTug: { source: objaverse('13f5a79025134018a59d1c3b945861e5'), height: 18, triangles: 9000 },
    freighter: { source: objaverse('b7c97df584824ca682d26daabf401f87'), height: 26, triangles: 12000 },
    barge: { source: objaverse('6b3fbc0f0037401cbe8091a2e0684f45'), height: 12.8 },
    tinShack: { source: objaverse('4698d6d9b2c444dca5cc78637e0dfd90'), height: 3.2, triangles: 600, textureSize: 256 },
    shackRow: { source: objaverse('42f42629a3a241968bc58c48426ad0c5'), height: 6 },
    slumHouse: { source: objaverse('e902e0af80804d01924387da6af8eecf'), textureSize: 1024, triangles: 6000 },
    rustyHut: { source: objaverse('3bd366a20d3b48a8b38cbdd0f56375ec'), height: 4 },
    dockCrane: { source: objaverse('5d20917b925d4d0dae63e56058af1d11'), height: 26, triangles: 4000 },
    brutalKit: { source: objaverse('c9043d3066954260aef09877526f5b16') },
    parasol: { source: objaverse('c97432ffbe97469694f2ee4364aabf30'), height: 2.7, triangles: 4000 },
    escalator: { source: objaverse('93fbc863638144e182946c4472c40230'), turn: [0, 45, 0] },
    shopDummy: { source: objaverse('a404eb4a7297442d8168004cae1568ee'), height: 1.75 },
    ringLamp: { source: objaverse('c66c187d0ed44d759d2b6564fbc83a9c'), height: 1.6, triangles: 6000 },
    birdOfParadise: { source: objaverse('03de314c913c433ab4edf16c8345b528'), height: 2.4, textureSize: 512 },
    monstera: { source: objaverse('1ab9bf841df04c07b1819be596327629'), height: 1.5 },
    youngPalm: { source: objaverse('2517eb623aea48c4b4cc5e96e1e3f971'), height: 3 },
    fern: { source: polyhaven('fern_02') },
    // For rails of clothes, where there are dozens.
    beadedDressFar: { source: objaverse('a9643e0991d544eca968de7a7f9af140'), height: 1, triangles: 350, textureSize: 256 },
    printDressFar: { source: objaverse('2612be461f424810ad1b1630d466b5ee'), height: 1, triangles: 350, textureSize: 256 },
    shirtFar: { source: objaverse('c8d6912dc26340768dfaca1a83c4dd5e'), height: 0.7, triangles: 300, textureSize: 256 },
    suitJacket: { source: objaverse('8aa66be29de94480bb28e42330dd6d80'), height: 0.75, triangles: 2000 },
    redHeels: { source: objaverse('33805e7cc2804ea4bab58a5147b4badc'), height: 0.17, triangles: 1400, textureSize: 256 },
    scentBlack: { source: objaverse('2823ee6696844645a7e3b588494963ed'), height: 0.16, triangles: 500, isFlat: true, textureSize: 256 },
    scentWhite: { source: objaverse('a177d1813e67467bbe7262b81186de23'), height: 0.16, triangles: 700, textureSize: 256 },
    suitcaseBlue: { source: objaverse('16a80a9f0375413e9f752e493ff24341'), height: 0.62, triangles: 1500, textureSize: 512 },
    suitcaseRed: { source: objaverse('c2c0504dfff248c8ac5c30afc0abaee7'), height: 0.45, triangles: 2500, textureSize: 512 },
    armchair: { source: polyhaven('ArmChair_01'), triangles: 3000 },
    brassVase: { source: polyhaven('brass_vase_01'), triangles: 1500, textureSize: 256 },
    blueVase: { source: polyhaven('antique_ceramic_vase_01'), triangles: 1500, textureSize: 256 },
    whiteVase: { source: polyhaven('ceramic_vase_01'), triangles: 900, textureSize: 256 },
    metroCar: { source: objaverse('abc21eee368448a4884376ef1fc444fa'), height: 2.7, textureSize: 1024 },
    vinePot: { source: polyhaven('potted_plant_01'), triangles: 9000, textureSize: 512 },

    cagedBulb: { source: polyhaven('industrial_caged_sconce'), triangles: 4000, textureSize: 512, parts: ['Circle.014', 'Circle.002'] },
    pistol: {
      source: objaverse('b4136758508c486cadcd96c74d7882b8'), textureSize: 1024, parts: [
        '01_Slide_low_07_Slide_2k_0', '11_Extractor_low_07_Slide_2k_0', '15_Slide_Cover_Plate_low_06_Slide_Cover_Plate_512_0',
        '16_Sights_a_low_04_Sights_512_0', '16_Sights_b_low_04_Sights_512_0', '16_Sights_c_low_04_Sights_512_0', '05_Firing_Pin_low_02_Base_2k_0',
        '02_Barrel_low_01_Barrel_1k_0', '03_Recoil_Spin_Guide_Rod_a_low_02_Base_2k_0', '03_Recoil_Spin_Guide_Rod_b_low_02_Base_2k_0',
        '17_Frame_a_low_00_Frame_2k_0', '17_Frame_b_low_00_Frame_2k_0', '17_Frame_c_low_00_Frame_2k_0', '17_Frame_d_low_00_Frame_2k_0',
        '19_Magazine_Catch_low_00_Frame_2k_0', '21_Slide_Lock_low_02_Base_2k_0', '22_Locking_Block_low_02_Base_2k_0', '35_Plug_low_05_Plug_512_0',
        '23_Trigger_Mechanism_Housing_low_02_Base_2k_0', '23_Ejector_low_02_Base_2k_0', '26_Trigger_a_low_02_Base_2k_0', '26_Trigger_b_low_02_Base_2k_0', '26_Trigger_c_low_02_Base_2k_0',
        '27_Slide_Stop_Lever_a_low_02_Base_2k_0', '28_Trigger_Pin_low_02_Base_2k_0', '29_Trigger_Housing_Pin_low_02_Base_2k_0', '34_Locking_Block_Pin_low_02_Base_2k_0',
        '33_Magazite_Tube_low_03_Magazine_2k_0', '32_Magazine_Floorplate_a_low_03_Magazine_2k_0', '30_Follower_low_03_Magazine_2k_0',
        '00_Cartridge_a_low_02_Base_2k_0', '00_Cartridge_b_low_02_Base_2k_0',
      ],
    },
  },
  materials: {
    granite: { source: ambientcg('Granite002B'), metres: 0.9 },
    sandstone: { source: polyhaven('beige_wall_002'), metres: 2.4 },
    concrete: { source: polyhaven('concrete_wall_008'), metres: 2.5, textureSize: 512 },
    rust: { source: polyhaven('rusty_metal_02'), metres: 1, textureSize: 512 },
    rootySoil: { source: polyhaven('roots'), metres: 1.6, textureSize: 512 },
    paving: { source: polyhaven('concrete_pavers_02'), metres: 2 },
    asphalt: { source: polyhaven('asphalt_02'), metres: 3 },
    mesh: { source: ambientcg('MetalWalkway006'), metres: 1 },
    meshFine: { source: ambientcg('MetalWalkway003'), metres: 1.25, textureSize: 512 },
    ceilingTile: { source: ambientcg('OfficeCeiling001'), metres: 2.4 },
    floorTile: { source: ambientcg('Tiles107'), metres: 1.2 },
    ashlar: { source: polyhaven('sandstone_blocks_08'), metres: 2.6 },
    brick: { source: polyhaven('brick_wall_09'), metres: 1.8 },
    pouredConcrete: { source: polyhaven('concrete_floor_worn_001'), metres: 3.2 },
    doorWood: { source: polyhaven('oak_veneer_01'), metres: 0.9 },
    curtain: { source: polyhaven('hessian_230'), metres: 0.4, textureSize: 512 },
    castIron: { source: polyhaven('rust_coarse_01'), metres: 0.6, textureSize: 512 },
    plaster: { source: polyhaven('painted_plaster_wall'), metres: 2.5, textureSize: 512 },
    hallFloor: { source: polyhaven('dark_wooden_planks'), metres: 2 },
    hallBeam: { source: polyhaven('brown_planks_03'), metres: 1.8 },
    hallTable: { source: polyhaven('weathered_brown_planks'), metres: 1.6 },
    mossyBrick: { source: polyhaven('mossy_brick_floor'), metres: 2 },
    marble: { source: ambientcg('Marble012'), metres: 2.4 },
    blackMarble: { source: ambientcg('Marble016'), metres: 1.8 },
    turf: { source: ambientcg('Grass004'), metres: 5 },
    terrazzo: { source: ambientcg('Terrazzo018'), metres: 0.7 },
    osb: { source: polyhaven('oriented_strand_board'), metres: 2.51, textureSize: 2048 },
    osbBroad: { source: ambientcg('Chipboard004'), metres: 1.3 },
    osbFine: { source: ambientcg('Chipboard007'), metres: 1.7 },
    lumber: { source: polyhaven('oak_veneer_02'), metres: 0.8, textureSize: 512 },
    tinSheet: { source: polyhaven('rusty_corrugated_iron'), metres: 2, textureSize: 512 },
  },
  skies: {
    sunset: { source: polyhaven('belfast_sunset_puresky') },
    noon: { source: polyhaven('kloofendal_43d_clear_puresky') },
    autumn: { source: polyhaven('autumn_field_puresky') },
  },
  sounds: {
    doorOpen: { source: freesound(219499) },
    doorClose: { source: freesound(126041) },
    // Minecraft makes its digging sound from the footstep, played lower.
    woodStep: { source: freesound(76186), seconds: 0.16, below: 420 },
    blockHit: { source: freesound(76186), seconds: 0.16, below: 700, speed: 0.6 },
    simmer: { source: freesound(628595) },
    bubbles: { source: freesound(259658) },
    // Far-off street sounds.
    parisNight: { source: freesound(745894), from: 96, seconds: 44, above: 240, isLoop: true },
    moped: { source: freesound(450698), below: 3200, above: 120 },
    car: { source: freesound(553259), below: 2600, above: 120 },
    carHorn: { source: freesound(235363), from: 1, seconds: 3, below: 1500, above: 200 },
    churchBell: { source: freesound(252789), below: 2200, above: 120 },
    clatter: { source: freesound(697092) },
    cityRoar: { source: freesound(635473), from: 12, seconds: 50, below: 480, above: 50, isLoop: true },
    sparrow: { source: freesound(831661), from: 0.5, seconds: 2.6, above: 900 },
    cardinal: { source: freesound(737543), above: 900 },
    blueJay: { source: freesound(848096), above: 700 },
    leaves: { source: freesound(683958), from: 0.4, seconds: 0.55, above: 300 },
    trainRide: { source: freesound(416866), from: 20, seconds: 25, above: 35, isLoop: true },
    // A train slows down, stops and opens its doors. `metro-plan.ts` is timed to match.
    trainArrives: { source: freesound(141592), from: 51.8, seconds: 19 },
    river: { source: freesound(689647), from: 20, seconds: 40, above: 120, isLoop: true },
    oars: { source: freesound(438846), from: 6, seconds: 34, above: 90, isLoop: true },
    shipHorn: { source: freesound(507471), below: 1400 },
    pocket: { source: freesound(476804), from: 21.75, seconds: 0.6 },
    lockedDoor: { source: freesound(727791), from: 16.37, seconds: 0.95, above: 120 },
    hearth: { source: freesound(444920), from: 8, seconds: 40, above: 90, isLoop: true },
    farBattle: { source: freesound(192072), from: 20, seconds: 60, below: 900, above: 120, isLoop: true },
    gunshot: { source: freesound(828786) },
    slideBack: { source: freesound(393734), from: 5.75, seconds: 0.5 },
    slideForward: { source: freesound(393734), from: 7.15, seconds: 0.5 },
    magazineOut: { source: freesound(844898) },
    magazineIn: { source: freesound(867825), from: 6.05, seconds: 0.7 },
    pistolLands: { source: freesound(677157), seconds: 0.26 },
    pistolBounces: { source: freesound(677157), from: 6.1, seconds: 0.26 },
    pistolSettles: { source: freesound(677157), from: 3.28, seconds: 0.2 },
    bodyFalls: { source: freesound(739009), from: 0.16 },
    // Only the low notes get through a wall.
    generator: { source: freesound(846458), from: 1, seconds: 30, below: 480, above: 35, isLoop: true },
    ventilation: { source: freesound(427861), from: 20, seconds: 50, isLoop: true },
  },
})

export type ModelId = keyof typeof manifest.models
export type MaterialId = keyof typeof manifest.materials
export type SkyId = keyof typeof manifest.skies
export type SoundId = keyof typeof manifest.sounds
