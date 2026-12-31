import { signal } from '@preact/signals'

/** A line stays here while it fades out. */
export const subtitle = signal<{ line: string; isShown: boolean } | undefined>(undefined)
let left = 0

/** Shows a line someone says, for about as long as it takes to read. */
export const say = (line: string) => {
  subtitle.value = { line, isShown: true }
  left = 1.8 + line.length * 0.06
}
export const hush = () => { if (subtitle.value?.isShown) subtitle.value = { ...subtitle.value, isShown: false } }

export const tickSubtitles = (seconds: number) => {
  left -= seconds
  if (left <= 0) hush()
}
