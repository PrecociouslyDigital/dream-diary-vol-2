import { AmbientLight, Box3, Color, DirectionalLight, PerspectiveCamera, Scene, Vector3 } from 'three'
import { manifest, type ModelId } from '../../assets.manifest.ts'
import { actor } from './assets.ts'
import type { Stage } from './stage.ts'

const COLUMNS = 9

/** Every model from the front, labelled with its name and size, to check which way up it is. */
export const gallery = async ({ renderer }: Stage) => {
  const ids = Object.keys(manifest.models) as ModelId[]
  const width = innerWidth / COLUMNS
  const height = innerHeight / Math.ceil(ids.length / COLUMNS)
  renderer.setScissorTest(true)
  renderer.autoClear = false
  for (const [i, id] of ids.entries()) {
    const scene = new Scene()
    scene.background = new Color('#667')
    const subject = (await actor(id)).body
    const sun = new DirectionalLight('white', 3)
    sun.position.set(1, 2, 3)
    scene.add(subject, sun, new AmbientLight('white', 1.5))
    const box = new Box3().setFromObject(subject)
    const size = box.getSize(new Vector3())
    const centre = box.getCenter(new Vector3())
    const camera = new PerspectiveCamera(30, width / height, 0.001, 1000)
    camera.position.copy(centre).add(new Vector3(0.35, 0.25, 1).multiplyScalar(size.length() * 1.9))
    camera.lookAt(centre)
    const left = (i % COLUMNS) * width
    const top = Math.floor(i / COLUMNS) * height
    renderer.setViewport(left, innerHeight - top - height, width, height)
    renderer.setScissor(left, innerHeight - top - height, width, height)
    renderer.clear()
    renderer.render(scene, camera)
    const label = document.createElement('div')
    label.textContent = `${id} ${size.toArray().map(n => n.toFixed(2)).join(' x ')}`
    label.style.cssText = `position:fixed;left:${left + 4}px;top:${top + 2}px;font:11px sans-serif;color:white`
    document.body.append(label)
  }
  renderer.domElement.classList.add('awake')
  document.documentElement.dataset['pictured'] = 'gallery'
}
