import type { SoundId } from '../../assets.manifest.ts'

let shared: AudioContext | undefined
/** Browsers keep this silent until the player clicks. */
const audio = () => shared ??= new AudioContext()

export const allowSound = () => { void audio().resume() }

type Partial = { ratio: number; volume: number; seconds: number }
/** A small brass bell sounds slightly out of tune with itself. */
const BRASS: readonly Partial[] = [
  { ratio: 1, volume: 0.5, seconds: 1.6 }, { ratio: 2.01, volume: 0.3, seconds: 1.1 }, { ratio: 2.74, volume: 0.34, seconds: 0.9 },
  { ratio: 4.1, volume: 0.2, seconds: 0.5 }, { ratio: 5.43, volume: 0.16, seconds: 0.35 },
]

/** The bell over a shop door, knocked a few times. */
export const ringBell = (volume = 0.16) => {
  const context = audio()
  for (const [delay, strength] of [[0, 1], [0.13, 0.7], [0.29, 0.85], [0.5, 0.35]] as const) for (const { ratio, volume: part, seconds } of BRASS) {
    const start = context.currentTime + delay
    const tone = new OscillatorNode(context, { frequency: 2150 * ratio })
    const fade = new GainNode(context, { gain: 0 })
    fade.gain.setValueAtTime(volume * strength * part, start)
    fade.gain.exponentialRampToValueAtTime(0.0001, start + seconds)
    tone.connect(fade).connect(context.destination)
    tone.start(start)
    tone.stop(start + seconds)
  }
}

/** The buzz of fluorescent tubes. Returns a function that stops it. */
export const hum = (volume = 0.02) => {
  const context = audio()
  const out = new GainNode(context, { gain: volume })
  const buzz = new BiquadFilterNode(context, { type: 'peaking', frequency: 2400, Q: 2, gain: 14 })
  const tones = [new OscillatorNode(context, { frequency: 120, type: 'sawtooth' }), new OscillatorNode(context, { frequency: 240.6, type: 'triangle' }), new OscillatorNode(context, { frequency: 60, type: 'sine' })]
  const soften = new BiquadFilterNode(context, { type: 'lowpass', frequency: 3200 })
  for (const tone of tones) { tone.connect(buzz); tone.start() }
  buzz.connect(soften).connect(out).connect(context.destination)
  return () => { for (const tone of tones) tone.stop() }
}

let noise: AudioBuffer | undefined
const rumble = () => {
  if (noise) return noise
  const context = audio()
  noise = context.createBuffer(1, context.sampleRate * 4, context.sampleRate)
  const samples = noise.getChannelData(0)
  let level = 0
  for (let i = 0; i < samples.length; i++) {
    level = (level + (Math.random() * 2 - 1) * 0.06) * 0.985
    samples[i] = level * 2.4
  }
  return noise
}
const playNoise = (offset = 0) => {
  const source = new AudioBufferSourceNode(audio(), { buffer: rumble(), loop: true })
  source.start(0, offset)
  return source
}

/** Traffic a few blocks away. Returns a function that stops it. */
export const cityMurmur = (volume = 0.16) => {
  const context = audio()
  const source = playNoise()
  const swell = new OscillatorNode(context, { frequency: 0.07 })
  const depth = new GainNode(context, { gain: volume * 0.35 })
  const out = new GainNode(context, { gain: volume })
  source.connect(new BiquadFilterNode(context, { type: 'lowpass', frequency: 420 })).connect(out).connect(context.destination)
  swell.connect(depth).connect(out.gain)
  swell.start()
  return () => { source.stop(); swell.stop() }
}

/** The whoosh of one car. Call `move` as it goes by. */
export const carNoise = () => {
  const context = audio()
  const source = playNoise(1.7)
  const tyres = new BiquadFilterNode(context, { type: 'bandpass', frequency: 700, Q: 0.6 })
  const out = new GainNode(context, { gain: 0 })
  const side = new StereoPannerNode(context)
  source.connect(tyres).connect(out).connect(side).connect(context.destination)
  return {
    /** `speed` runs from 0 to 1. `right` runs from -1 for a car on the player's left to 1 for one on their right. */
    move(metresAway: number, right: number, speed: number) {
      const now = context.currentTime
      out.gain.setTargetAtTime(0.5 * (0.12 + 0.88 * speed) / (1 + (metresAway / 7) ** 2), now, 0.08)
      tyres.frequency.setTargetAtTime(380 + 900 * speed / (1 + metresAway / 5), now, 0.08)
      side.pan.setTargetAtTime(right, now, 0.05)
    },
    stop() { source.stop() },
  }
}

export type Ground = 'stone' | 'metal'
export const footstep = (ground: Ground) => {
  const context = audio()
  const now = context.currentTime
  const vary = 0.85 + Math.random() * 0.3
  const thud = (frequency: number, volume: number, seconds: number, Q: number) => {
    const source = playNoise(Math.random() * 3)
    const fade = new GainNode(context, { gain: volume })
    fade.gain.exponentialRampToValueAtTime(0.0001, now + seconds)
    source.connect(new BiquadFilterNode(context, { type: 'bandpass', frequency: frequency * vary, Q })).connect(fade).connect(context.destination)
    source.stop(now + seconds)
  }
  thud(ground === 'stone' ? 340 : 210, 0.22, 0.09, 0.8)
  if (ground === 'stone') thud(2100, 0.09, 0.05, 0.7)
  else for (const ring of [840, 1310, 2270]) thud(ring, 0.3, 0.28, 34)
}

const recordings = new Map<SoundId, Promise<AudioBuffer>>()
const recording = (id: SoundId) => {
  const known = recordings.get(id) ?? fetch(`assets/sounds/${id}.mp3`).then(r => r.arrayBuffer()).then(bytes => audio().decodeAudioData(bytes))
  recordings.set(id, known)
  return known
}

/** Fetches recordings ahead of time, so that the first one isn't late. */
export const loadSounds = (ids: readonly SoundId[]) => Promise.all(ids.map(recording))

/** Plays a recording once, at a slightly different pitch each time. */
export const playSound = async (id: SoundId, volume = 1) => {
  const context = audio()
  const source = new AudioBufferSourceNode(context, { buffer: await recording(id), playbackRate: 0.92 + Math.random() * 0.16 })
  source.connect(new GainNode(context, { gain: volume })).connect(context.destination)
  source.start()
}

/** Loops a recording, silent until you call `setVolume`. */
export const loopSound = (id: SoundId) => {
  const context = audio()
  const out = new GainNode(context, { gain: 0 })
  out.connect(context.destination)
  let source: AudioBufferSourceNode | undefined
  let isOver = false
  void recording(id).then(buffer => {
    if (isOver) return
    source = new AudioBufferSourceNode(context, { buffer, loop: true })
    source.connect(out)
    source.start()
  })
  return {
    setVolume(volume: number) { out.gain.setTargetAtTime(volume, context.currentTime, 0.15) },
    stop() { isOver = true; source?.stop() },
  }
}

/** `size` runs from 0 to 1. Bigger bubbles pop lower. */
export const popBubble = (size: number, volume: number) => {
  const context = audio()
  const now = context.currentTime
  const pitch = 190 + 260 * (1 - size) + Math.random() * 60
  const tone = new OscillatorNode(context, { frequency: pitch })
  tone.frequency.exponentialRampToValueAtTime(pitch * 2.3, now + 0.07)
  const fade = new GainNode(context, { gain: 0 })
  fade.gain.linearRampToValueAtTime(volume, now + 0.008)
  fade.gain.exponentialRampToValueAtTime(0.0001, now + 0.11)
  tone.connect(fade).connect(context.destination)
  tone.start(now)
  tone.stop(now + 0.12)
}
