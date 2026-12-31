import { signal } from '@preact/signals'

export const subtitle = signal<string | undefined>(undefined)
let left = 0

/** Shows a line someone says, for about as long as it takes to read. */
export const say = (line: string) => {
  subtitle.value = line
  left = 1.6 + line.length * 0.06
}
export const hush = () => { subtitle.value = undefined }

export const tickSubtitles = (seconds: number) => {
  left -= seconds
  if (left <= 0 && subtitle.value !== undefined) hush()
}
