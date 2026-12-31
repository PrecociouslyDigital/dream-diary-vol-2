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
/** Four seconds of rumbling noise, which loops. */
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
    /** `right` runs from -1 for a car on the player's left to 1 for one on their right. */
    move(metresAway: number, right: number, approaching: boolean) {
      const now = context.currentTime
      out.gain.setTargetAtTime(0.9 / (1 + (metresAway / 7) ** 2), now, 0.05)
      tyres.frequency.setTargetAtTime((approaching ? 900 : 560) + 2600 / (1 + metresAway / 3), now, 0.08)
      side.pan.setTargetAtTime(right, now, 0.05)
    },
    stop() { source.stop() },
  }
}

export type Ground = 'stone' | 'metal'
/** One quiet step. */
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

/** A car horn, leaned on. */
export const honk = (seconds = 1.6, volume = 0.12) => {
  const context = audio()
  const end = context.currentTime + seconds
  const out = new GainNode(context, { gain: volume })
  out.gain.setValueAtTime(volume, end - 0.08)
  out.gain.linearRampToValueAtTime(0, end)
  const soften = new BiquadFilterNode(context, { type: 'lowpass', frequency: 1800 })
  soften.connect(out).connect(context.destination)
  for (const frequency of [415, 523]) {
    const tone = new OscillatorNode(context, { frequency, type: 'sawtooth' })
    tone.connect(soften)
    tone.start()
    tone.stop(end)
  }
}
