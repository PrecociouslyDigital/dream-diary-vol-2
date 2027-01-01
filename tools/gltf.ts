import { NodeIO, type Document, type JSONDocument } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'

export const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })

/** Opens the files that `fetchModel` downloads. */
export const read = async (files: Map<string, Buffer>): Promise<Document> => {
  const glb = files.get('model.glb')
  if (glb) return io.readBinary(glb)
  const gltf = files.get('model.gltf')
  if (!gltf) throw new Error('no glTF in the download')
  return io.readJSON({ json: JSON.parse(gltf.toString()), resources: Object.fromEntries(files) } as JSONDocument)
}
