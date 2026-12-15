// Typewriter mode helpers for the writing view:
// - synthesized key clicks and a carriage-return "ding" (Web Audio, no files)
// - caret measurement so the current line can stay at a fixed height

let ctx: AudioContext | null = null
const noises = new WeakMap<BaseAudioContext, AudioBuffer>()

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    ctx = new Ctor()
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

function noiseBuffer(ac: BaseAudioContext) {
  const cached = noises.get(ac)
  if (cached) return cached
  const len = Math.floor(ac.sampleRate * 0.04)
  const noise = ac.createBuffer(1, len, ac.sampleRate)
  const d = noise.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 5)
  noises.set(ac, noise)
  return noise
}

// All sounds go through one bus so a recorder can tap them (Studio).
let bus: GainNode | null = null
function out(ac: AudioContext): AudioNode {
  if (!bus) {
    bus = ac.createGain()
    bus.connect(ac.destination)
  }
  return bus
}

/** The bus all key sounds pass through — connect it to a recorder's audio mix. */
export function keySoundBus(): AudioNode | null {
  const ac = audio()
  return ac ? out(ac) : null
}

/** The shared AudioContext (for mixing other sources such as the mic into a recording). */
export function keyAudioContext(): AudioContext | null {
  return audio()
}

export type KeySound = 'key' | 'space' | 'back' | 'return'

export function playKey(kind: KeySound) {
  const ac = audio()
  if (!ac) return
  scheduleKey(ac, out(ac), kind, ac.currentTime)
}

/** A key sound at time `t` on any context — live, or offline for a soundtrack. */
function scheduleKey(ac: BaseAudioContext, dest: AudioNode, kind: KeySound, t: number) {
  if (kind === 'return') {
    // 1) Carriage return: a short ratcheting zip as the carriage slides back
    const zipLen = 0.22
    const zbuf = ac.createBuffer(1, Math.floor(ac.sampleRate * zipLen), ac.sampleRate)
    const zd = zbuf.getChannelData(0)
    for (let i = 0; i < zd.length; i++) {
      const ratchet = (Math.floor(i / (ac.sampleRate * 0.012)) % 2) ? 1 : 0.35 // ~40 clicks/s
      zd[i] = (Math.random() * 2 - 1) * ratchet * (1 - i / zd.length)
    }
    const zsrc = ac.createBufferSource()
    const zf = ac.createBiquadFilter()
    const zg = ac.createGain()
    zsrc.buffer = zbuf
    zf.type = 'bandpass'
    zf.Q.value = 2
    zf.frequency.setValueAtTime(900, t)
    zf.frequency.exponentialRampToValueAtTime(2600, t + zipLen)
    zg.gain.value = 0.22
    zsrc.connect(zf).connect(zg).connect(dest)
    zsrc.start(t)

    // 2) Bell at the end of the travel: a struck metal bell has inharmonic
    //    partials that die away at different speeds — that's the "ding".
    const bt = t + zipLen + 0.02
    const fundamental = 1760
    const partials: [number, number, number][] = [
      // [ratio, gain, decay seconds]
      [1, 0.16, 1.6],
      [2.76, 0.07, 0.9],
      [5.4, 0.035, 0.45],
      [8.93, 0.018, 0.25],
    ]
    for (const [ratio, gain, decay] of partials) {
      const o = ac.createOscillator()
      const g = ac.createGain()
      o.type = 'sine'
      o.frequency.value = fundamental * ratio
      g.gain.setValueAtTime(0.0001, bt)
      g.gain.exponentialRampToValueAtTime(gain, bt + 0.004)
      g.gain.exponentialRampToValueAtTime(0.0001, bt + decay)
      o.connect(g).connect(dest)
      o.start(bt)
      o.stop(bt + decay + 0.05)
    }
    return
  }

  const src = ac.createBufferSource()
  const filter = ac.createBiquadFilter()
  const g = ac.createGain()
  src.buffer = noiseBuffer(ac)
  filter.type = 'bandpass'
  filter.Q.value = 1.2
  filter.frequency.value =
    kind === 'space' ? 700 : kind === 'back' ? 1200 : 1700 + Math.random() * 700
  g.gain.value = kind === 'space' ? 0.5 : 0.35
  src.playbackRate.value = 0.9 + Math.random() * 0.2
  src.connect(filter).connect(g).connect(dest)
  src.start(t)
}

export interface KeyEvent { t: number; kind: KeySound } // t in seconds from the start of a recording

/** Render key sounds at exact times into an audio buffer (Studio's soundtrack). */
export async function renderKeyTrack(events: KeyEvent[], seconds: number, sampleRate = 48000): Promise<AudioBuffer> {
  const ac = new OfflineAudioContext(2, Math.max(1, Math.ceil(seconds * sampleRate)), sampleRate)
  for (const e of events) if (e.t >= 0 && e.t < seconds) scheduleKey(ac, ac.destination, e.kind, e.t)
  return ac.startRendering()
}

// Pixel offset of the caret's line top inside a textarea (mirror-div technique).
const MIRROR_PROPS = [
  'boxSizing', 'width', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
  'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
  'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'lineHeight',
  'textTransform', 'wordSpacing', 'textIndent', 'tabSize',
] as const

/** Caret line top and x offset inside a textarea (mirror-div technique). */
export function caretPos(ta: HTMLTextAreaElement): { top: number; left: number } {
  const div = document.createElement('div')
  const cs = getComputedStyle(ta)
  const s = div.style
  for (const p of MIRROR_PROPS) s[p] = cs[p]
  s.position = 'absolute'
  s.visibility = 'hidden'
  s.top = '0'
  s.left = '-9999px'
  s.whiteSpace = 'pre-wrap'
  s.overflowWrap = 'break-word'
  div.textContent = ta.value.slice(0, ta.selectionStart ?? ta.value.length)
  const marker = document.createElement('span')
  marker.textContent = '​'
  div.appendChild(marker)
  document.body.appendChild(div)
  const top = marker.offsetTop
  const left = marker.offsetLeft
  document.body.removeChild(div)
  // An inline span sits a few px below its line box top; snap to the line grid.
  const lh = parseFloat(cs.lineHeight)
  const padTop = parseFloat(cs.paddingTop) || 0
  return { top: lh > 0 ? padTop + Math.floor((top - padTop) / lh) * lh : top, left }
}

export function caretTop(ta: HTMLTextAreaElement): number {
  return caretPos(ta).top
}
