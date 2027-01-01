import { AmbientLight, Box3, Color, DirectionalLight, MathUtils, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

/** Draws one model from several sides, for `inspect.ts` to photograph. */
const angles = new URLSearchParams(location.search).get('angles')!.split(',').map(Number)
const { scene: subject } = await new GLTFLoader().loadAsync('inspected.glb')
const scene = new Scene()
scene.background = new Color('#667')
const sun = new DirectionalLight('white', 3)
scene.add(subject, sun, new AmbientLight('white', 1.5))

const renderer = new WebGLRenderer({ canvas: document.querySelector('canvas')!, antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
renderer.setScissorTest(true)
const box = new Box3().setFromObject(subject, true)
const [size, centre] = [box.getSize(new Vector3()), box.getCenter(new Vector3())]
const width = innerWidth / angles.length
const camera = new PerspectiveCamera(30, width / innerHeight, size.length() / 100, size.length() * 100)
angles.forEach((angle, i) => {
  const from = new Vector3(0, 0.15, 1).applyAxisAngle(new Vector3(0, 1, 0), MathUtils.degToRad(angle))
  camera.position.copy(centre).addScaledVector(from, size.length() * 1.9)
  camera.lookAt(centre)
  sun.position.copy(from).add(new Vector3(0.5, 1, 0))
  renderer.setViewport(i * width, 0, width, innerHeight)
  renderer.setScissor(i * width, 0, width, innerHeight)
  renderer.render(scene, camera)
})
document.documentElement.dataset['size'] = size.toArray().map(n => n.toFixed(2)).join(' x ')
