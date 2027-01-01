import { match } from 'ts-pattern'

/** `seconds` covers saying the line and then pausing for thought. */
const LINES = {
  first: { says: 'Damned universe decides to enlighten me as a Buddhist *after* I enter Valhalla', seconds: 11 },
  second: { says: 'Impossible to get good vegetarian food around here', seconds: 4.8 },
} as const
/** How long the player has to look at him before he speaks. */
const A_LOOK = 0.7
/** The wait after his last line, before the dream ends. */
export const SILENCE = 15

export type Story =
  | { kind: 'waiting for a look'; looked: number }
  | { kind: 'first line'; for: number }
  | { kind: 'second line'; for: number }
  | { kind: 'silence'; for: number }
  | { kind: 'over' }
export const BEGINNING: Story = { kind: 'waiting for a look', looked: 0 }

/** Advances the story by one frame. `says` appears once, when a line starts. */
export const next = (story: Story, { seconds, isLooking }: { seconds: number; isLooking: boolean }): { story: Story; says?: string } => match(story)
  .returnType<{ story: Story; says?: string }>()
  .with({ kind: 'waiting for a look' }, ({ looked }) => looked >= A_LOOK
    ? { story: { kind: 'first line', for: 0 }, says: LINES.first.says }
    : { story: { kind: 'waiting for a look', looked: isLooking ? looked + seconds : 0 } })
  .with({ kind: 'first line' }, story => story.for >= LINES.first.seconds
    ? { story: { kind: 'second line', for: 0 }, says: LINES.second.says }
    : { story: { ...story, for: story.for + seconds } })
  .with({ kind: 'second line' }, story => story.for >= LINES.second.seconds
    ? { story: { kind: 'silence', for: 0 } }
    : { story: { ...story, for: story.for + seconds } })
  .with({ kind: 'silence' }, story => ({ story: story.for >= SILENCE ? { kind: 'over' } : { ...story, for: story.for + seconds } }))
  .with({ kind: 'over' }, story => ({ story }))
  .exhaustive()
