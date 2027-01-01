import { AmbientLight, Box3, Color, DirectionalLight, PerspectiveCamera, Scene, Vector3 } from 'three'
import { manifest, type ModelId } from '../../assets.manifest.ts'
import { actor } from './assets.ts'
import type { Stage } from './stage.ts'

const COLUMNS = 9

/** Models from the front, labelled with their name and size, to check which way up they are. It shows all of them unless `names` picks some. */
export const gallery = async ({ renderer }: Stage, names: readonly string[]) => {
  const ids = (Object.keys(manifest.models) as ModelId[]).filter(id => names.length === 0 || names.includes(id))
  const columns = names.length === 0 ? COLUMNS : Math.ceil(Math.sqrt(names.length * 1.4))
  const width = innerWidth / columns
  const height = innerHeight / Math.ceil(ids.length / columns)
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
    const left = (i % columns) * width
    const top = Math.floor(i / columns) * height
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
