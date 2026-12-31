import { effect } from '@preact/signals'
import { LOOP_MARGIN, manifest, type SoundId } from '../../assets.manifest.ts'
import { settings } from './settings.ts'

let shared: AudioContext | undefined
/** Browsers keep this silent until the player clicks. */
const audio = () => shared ??= new AudioContext()

export const allowSound = () => { void audio().resume() }
export const pauseSound = () => { void audio().suspend() }

type Kind = 'sfx' | 'music'
const outputs = new Map<Kind, GainNode>()
/** Connect every sound to one of these, so that the volume settings apply to it. */
export const speakers = (kind: Kind): GainNode => {
  const known = outputs.get(kind)
  if (known) return known
  const made = new GainNode(audio())
  made.connect(audio().destination)
  outputs.set(kind, made)
  // Hearing isn't linear, so the slider is squared.
  effect(() => { made.gain.value = settings.value[kind] ** 2 * 1.6 })
  return made
}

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
    tone.connect(fade).connect(speakers('sfx'))
    tone.start(start)
    tone.stop(start + seconds)
  }
}

/** The buzz of fluorescent tubes, silent until you call `setNearness`. */
export const hum = (volume = 0.02) => {
  const context = audio()
  const out = new GainNode(context, { gain: 0 })
  const buzz = new BiquadFilterNode(context, { type: 'peaking', frequency: 2400, Q: 2, gain: 14 })
  const tones = [new OscillatorNode(context, { frequency: 120, type: 'sawtooth' }), new OscillatorNode(context, { frequency: 240.6, type: 'triangle' }), new OscillatorNode(context, { frequency: 60, type: 'sine' })]
  const soften = new BiquadFilterNode(context, { type: 'lowpass', frequency: 400 })
  for (const tone of tones) { tone.connect(buzz); tone.start() }
  buzz.connect(soften).connect(out).connect(speakers('sfx'))
  return {
    /** 1 is under the tubes. Lower is quieter and duller, as if through glass. */
    setNearness(near: number) {
      out.gain.setTargetAtTime(volume * near, context.currentTime, 0.03)
      soften.frequency.setTargetAtTime(400 + 2800 * near ** 2, context.currentTime, 0.03)
    },
    stop() {
      out.gain.setTargetAtTime(0, context.currentTime, 0.03)
      for (const tone of tones) tone.stop(context.currentTime + 0.2)
    },
  }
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

type Passing = { id: SoundId; volume: number; every: readonly [soonest: number, latest: number] }
/** Sounds that pass by now and then. */
const PASSING: readonly Passing[] = [
  { id: 'car', volume: 0.1, every: [14, 34] }, { id: 'moped', volume: 0.09, every: [35, 80] },
  { id: 'carHorn', volume: 0.03, every: [30, 90] }, { id: 'churchBell', volume: 0.05, every: [70, 160] },
]

/** A city heard from a quiet alley: a faint murmur, with single sounds passing by. */
export const cityNoise = () => {
  const context = audio()
  const murmur = loopSound('parisNight')
  murmur.setVolume(0.16)
  const out = new GainNode(context)
  out.connect(speakers('sfx'))
  const between = (low: number, high: number) => low + Math.random() * (high - low)
  const due = PASSING.map(({ every: [soonest, latest] }) => between(soonest * 0.3, latest))
  return {
    update(seconds: number) {
      PASSING.forEach(({ id, volume, every }, i) => {
        due[i]! -= seconds
        if (due[i]! > 0) return
        due[i] = between(...every)
        const [from, to] = Math.random() < 0.5 ? [-0.8, 0.8] : [0.8, -0.8]
        void playSound(id, volume * between(0.6, 1), out, { from: from * between(0.3, 1), to: to * between(0.3, 1) })
      })
    },
    stop() {
      murmur.stop()
      out.gain.setTargetAtTime(0, context.currentTime, 0.1)
      setTimeout(() => out.disconnect(), 800)
    },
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
    source.connect(new BiquadFilterNode(context, { type: 'bandpass', frequency: frequency * vary, Q })).connect(fade).connect(speakers('sfx'))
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

/** Plays a recording once, at a slightly different pitch each time. `side` moves it across, from -1 on the left to 1 on the right. */
export const playSound = async (id: SoundId, volume = 1, out: AudioNode = speakers('sfx'), side = { from: 0, to: 0 }) => {
  const context = audio()
  const buffer = await recording(id)
  const source = new AudioBufferSourceNode(context, { buffer, playbackRate: 0.92 + Math.random() * 0.16 })
  const ears = new StereoPannerNode(context, { pan: side.from })
  ears.pan.linearRampToValueAtTime(side.to, context.currentTime + buffer.duration)
  source.connect(new GainNode(context, { gain: volume })).connect(ears).connect(out)
  source.start()
}

const isBlended = (id: SoundId) => 'isLoop' in manifest.sounds[id]

/** Loops a recording, silent until you call `setVolume`. */
export const loopSound = (id: SoundId) => {
  const context = audio()
  const out = new GainNode(context, { gain: 0 })
  out.connect(speakers('sfx'))
  let source: AudioBufferSourceNode | undefined
  let isOver = false
  void recording(id).then(buffer => {
    if (isOver) return
    source = new AudioBufferSourceNode(context, { buffer, loop: true })
    if (isBlended(id)) Object.assign(source, { loopStart: LOOP_MARGIN, loopEnd: buffer.duration - LOOP_MARGIN })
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
  tone.connect(fade).connect(speakers('sfx'))
  tone.start(now)
  tone.stop(now + 0.12)
}
