import { match } from 'ts-pattern'

/** How far the dreamer walks before realising they are lost. Standing around for long enough also does it. */
const LOST_AFTER = { metres: 32, seconds: 45 }
const LINES = { lost: { says: "I don't know how to get there.", seconds: 4.4 }, remembering: { says: 'I should check google maps.', seconds: 240 }, reminded: { says: 'I can pull out my phone with Tab' } } as const

export type Story =
  | { kind: 'walking'; for: number }
  | { kind: 'lost'; for: number }
  | { kind: 'remembering'; for: number }
  | { kind: 'reminded' }
  | { kind: 'navigating' }
  | { kind: 'over' }
export const BEGINNING: Story = { kind: 'walking', for: 0 }

export type Moment = { seconds: number; metresWalked: number; wantsPhone: boolean }

/** Moves the story on. `says` is a line for the dreamer to say now. */
export const next = (story: Story, moment: Moment): { story: Story; says?: string } => {
  const { seconds, metresWalked, wantsPhone } = moment
  // The dreamer can take out the phone before they have said why.
  if (wantsPhone && story.kind !== 'navigating' && story.kind !== 'over') return { story: { kind: 'navigating' } }
  return match(story)
  .returnType<{ story: Story; says?: string }>()
  .with({ kind: 'walking' }, story => metresWalked >= LOST_AFTER.metres || story.for >= LOST_AFTER.seconds
    ? { story: { kind: 'lost', for: 0 }, says: LINES.lost.says }
    : { story: { ...story, for: story.for + seconds } })
  .with({ kind: 'lost' }, story => story.for >= LINES.lost.seconds
    ? { story: { kind: 'remembering', for: 0 }, says: LINES.remembering.says }
    : { story: { ...story, for: story.for + seconds } })
  .with({ kind: 'remembering' }, story => story.for >= LINES.remembering.seconds
    ? { story: { kind: 'reminded' }, says: LINES.reminded.says }
    : { story: { ...story, for: story.for + seconds } })
  .with({ kind: 'reminded' }, story => ({ story }))
  .with({ kind: 'navigating' }, story => ({ story: wantsPhone ? { kind: 'over' } : story }))
  .with({ kind: 'over' }, story => ({ story }))
  .exhaustive()
}

export const isPhoneUp = ({ kind }: Story) => kind === 'navigating'
