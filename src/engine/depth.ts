/** GLSL that turns an effect's `depth` into metres straight ahead of the eye. The one in `postprocessing` is wrong when the depth buffer is reversed. */
export const METRES_AHEAD = `
  float metresAhead(const in float depth) { return cameraNear * cameraFar / (cameraFar - (cameraFar - cameraNear) * depth); }
`
