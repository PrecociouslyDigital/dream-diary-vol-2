import { effect } from '@preact/signals'
import { Vector3, type PerspectiveCamera } from 'three'
import { LOOP_MARGIN, manifest, type SoundId } from '../../assets.manifest.ts'
import { keepTrying } from './download.ts'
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

/** Two quick wooden notes, like a message arriving on a phone. */
export const notify = (volume = 0.16) => {
  const context = audio()
  for (const [delay, frequency] of [[0, 1175], [0.13, 1760]] as const) for (const [ratio, share, seconds] of [[1, 1, 0.5], [3.9, 0.22, 0.09]] as const) {
    const start = context.currentTime + delay
    const tone = new OscillatorNode(context, { frequency: frequency * ratio })
    const fade = new GainNode(context, { gain: 0 })
    fade.gain.setValueAtTime(0, start)
    fade.gain.linearRampToValueAtTime(volume * share, start + 0.004)
    fade.gain.exponentialRampToValueAtTime(0.0001, start + seconds)
    tone.connect(fade).connect(speakers('sfx'))
    tone.start(start)
    tone.stop(start + seconds)
  }
}

/** Three soft notes, like the ones before an announcement. */
export const chime = (volume = 0.07) => {
  const context = audio()
  for (const [i, frequency] of [659, 523, 392].entries()) {
    const start = context.currentTime + i * 0.42
    const fade = new GainNode(context, { gain: 0 })
    fade.gain.setValueAtTime(0, start)
    fade.gain.linearRampToValueAtTime(volume, start + 0.02)
    fade.gain.exponentialRampToValueAtTime(0.0001, start + 1.5)
    fade.connect(speakers('sfx'))
    for (const [ratio, share] of [[1, 1], [2, 0.25], [3, 0.08]] as const) {
      const tone = new OscillatorNode(context, { frequency: frequency * ratio })
      tone.connect(new GainNode(context, { gain: share })).connect(fade)
      tone.start(start)
      tone.stop(start + 1.5)
    }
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
/** A steady murmur, and sounds that pass by now and then. */
export type City = { murmur: SoundId; volume: number; passing: readonly Passing[] }
export const PARIS: City = {
  murmur: 'parisNight', volume: 0.16, passing: [
    { id: 'car', volume: 0.1, every: [14, 34] }, { id: 'moped', volume: 0.09, every: [35, 80] },
    { id: 'carHorn', volume: 0.03, every: [30, 90] }, { id: 'churchBell', volume: 0.05, every: [70, 160] },
  ],
}
/** A river port, far below. */
export const DOCKS: City = { murmur: 'cityRoar', volume: 0.06, passing: [{ id: 'shipHorn', volume: 0.07, every: [16, 48] }] }
export const NEW_YORK: City = { murmur: 'cityRoar', volume: 0.07, passing: [] }

/** A city heard from a quiet street. */
export const cityNoise = ({ murmur: id, volume, passing }: City) => {
  const context = audio()
  const murmur = loopSound(id)
  murmur.setVolume(volume)
  const out = new GainNode(context)
  out.connect(speakers('sfx'))
  const between = (low: number, high: number) => low + Math.random() * (high - low)
  const due = passing.map(({ every: [soonest, latest] }) => between(soonest * 0.3, latest))
  return {
    update(seconds: number) {
      passing.forEach(({ id, volume, every }, i) => {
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
/** `side` runs from -1 on the left to 1 on the right. */
export const footstep = (ground: Ground, loudness = 1, side = 0) => {
  const context = audio()
  const ears = new StereoPannerNode(context, { pan: side })
  ears.connect(speakers('sfx'))
  const now = context.currentTime
  const vary = 0.85 + Math.random() * 0.3
  const thud = (frequency: number, volume: number, seconds: number, Q: number) => {
    const source = playNoise(Math.random() * 3)
    const fade = new GainNode(context, { gain: volume * loudness })
    fade.gain.exponentialRampToValueAtTime(0.0001, now + seconds)
    source.connect(new BiquadFilterNode(context, { type: 'bandpass', frequency: frequency * vary, Q })).connect(fade).connect(ears)
    source.stop(now + seconds)
  }
  thud(ground === 'stone' ? 340 : 210, 0.22, 0.09, 0.8)
  if (ground === 'stone') thud(2100, 0.09, 0.05, 0.7)
  else for (const ring of [840, 1310, 2270]) thud(ring, 0.3, 0.28, 34)
}

const download = (id: SoundId) => keepTrying(id, async () => {
  const response = await fetch(`assets/sounds/${id}.mp3`)
  if (!response.ok) throw new Error(`The server answered ${response.status}`)
  return audio().decodeAudioData(await response.arrayBuffer())
})
const recordings = new Map<SoundId, Promise<AudioBuffer>>()
const recording = (id: SoundId) => {
  const known = recordings.get(id) ?? download(id)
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

/** Plays a recording once, exactly as it was made, for something that is timed to match it. It fades in over `fade` seconds. Returns a way to stop it. */
export const playExactly = (id: SoundId, volume: number, fade = 0): () => void => {
  const context = audio()
  const began = context.currentTime
  const out = new GainNode(context, { gain: fade > 0 ? 0 : volume })
  if (fade > 0) out.gain.linearRampToValueAtTime(volume, began + fade)
  out.connect(speakers('sfx'))
  let isOver = false
  void recording(id).then(buffer => {
    if (isOver) return
    const source = new AudioBufferSourceNode(context, { buffer })
    source.connect(out)
    source.start(0, context.currentTime - began)
  })
  return () => {
    isOver = true
    out.gain.setTargetAtTime(0, context.currentTime, 0.2)
    setTimeout(() => out.disconnect(), 1200)
  }
}

/** Puts the ears where the eye is, for sounds that come from a spot. */
export const listenFrom = (eye: PerspectiveCamera) => {
  const { listener, currentTime } = audio()
  const [at, ahead, up] = [eye.position, eye.getWorldDirection(new Vector3()), new Vector3(0, 1, 0).applyQuaternion(eye.quaternion)]
  // Firefox only has the older way to move the listener.
  if (!('positionX' in listener)) {
    const old = listener as AudioListener
    old.setPosition(at.x, at.y, at.z)
    old.setOrientation(ahead.x, ahead.y, ahead.z, up.x, up.y, up.z)
    return
  }
  const settings = [
    [listener.positionX, at.x], [listener.positionY, at.y], [listener.positionZ, at.z], [listener.forwardX, ahead.x], [listener.forwardY, ahead.y], [listener.forwardZ, ahead.z],
    [listener.upX, up.x], [listener.upY, up.y], [listener.upZ, up.z],
  ] as const
  for (const [parameter, value] of settings) parameter.setTargetAtTime(value, currentTime, 0.02)
}

/** A spot in the scene to play sounds from. They are at full volume within 6 metres of it. */
export const soundFrom = ({ x, y, z }: Vector3): AudioNode => {
  const spot = new PannerNode(audio(), { panningModel: 'HRTF', refDistance: 6, positionX: x, positionY: y, positionZ: z })
  spot.connect(speakers('sfx'))
  return spot
}

/** Plays a recording once from a spot in the scene. */
export const playAt = async (id: SoundId, volume: number, at: Vector3) => {
  const context = audio()
  const buffer = await recording(id)
  const source = new AudioBufferSourceNode(context, { buffer, playbackRate: 0.95 + Math.random() * 0.1 })
  source.connect(new GainNode(context, { gain: volume })).connect(soundFrom(at))
  source.start()
}

const isBlended = (id: SoundId) => 'isLoop' in manifest.sounds[id]

/** The echo of a big room, `seconds` long. It gets duller as it fades. */
export const echo = (seconds: number, into: AudioNode): AudioNode => {
  const context = audio()
  const buffer = context.createBuffer(2, context.sampleRate * seconds, context.sampleRate)
  for (const side of [0, 1]) {
    const samples = buffer.getChannelData(side)
    let dulled = 0
    for (let i = 0; i < samples.length; i++) {
      const gone = i / samples.length
      dulled += (Math.random() * 2 - 1 - dulled) * (0.5 * (1 - gone) ** 2 + 0.04)
      samples[i] = dulled * 10 ** (-3 * gone)
    }
  }
  const room = new ConvolverNode(context, { buffer })
  room.connect(into)
  return room
}

/** Loops a recording, silent until you call `setVolume`. */
export const loopSound = (id: SoundId, into: AudioNode = speakers('sfx')) => {
  const context = audio()
  const out = new GainNode(context, { gain: 0 })
  out.connect(into)
  let source: AudioBufferSourceNode | undefined
  let [isOver, began] = [false, 0]
  void recording(id).then(buffer => {
    if (isOver) return
    began = context.currentTime
    source = new AudioBufferSourceNode(context, { buffer, loop: true })
    if (isBlended(id)) Object.assign(source, { loopStart: LOOP_MARGIN, loopEnd: buffer.duration - LOOP_MARGIN })
    source.connect(out)
    source.start()
  })
  return {
    setVolume(volume: number) { out.gain.setTargetAtTime(volume, context.currentTime, 0.15) },
    stop() { isOver = true; source?.stop() },
    /** Seconds into the recording, or `undefined` before it starts playing. */
    playedTo(): number | undefined {
      if (!source?.buffer) return undefined
      const [played, from, to] = [context.currentTime - began, source.loopStart, source.loopEnd || source.buffer.duration]
      return played < to ? played : from + (played - from) % (to - from)
    },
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
