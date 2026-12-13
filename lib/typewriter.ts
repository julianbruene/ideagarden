// Typewriter mode helpers for the writing view:
// - synthesized key clicks and a carriage-return "ding" (Web Audio, no files)
// - caret measurement so the current line can stay at a fixed height

let ctx: AudioContext | null = null
let noise: AudioBuffer | null = null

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

function noiseBuffer(ac: AudioContext) {
  if (noise) return noise
  const len = Math.floor(ac.sampleRate * 0.04)
  noise = ac.createBuffer(1, len, ac.sampleRate)
  const d = noise.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 5)
  return noise
}

export type KeySound = 'key' | 'space' | 'back' | 'return'

export function playKey(kind: KeySound) {
  const ac = audio()
  if (!ac) return
  const t = ac.currentTime

  if (kind === 'return') {
    // carriage thunk + bell
    playKey('space')
    const o = ac.createOscillator()
    const g = ac.createGain()
    o.type = 'sine'
    o.frequency.value = 2093 // C7
    g.gain.setValueAtTime(0.0001, t + 0.05)
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.06)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2)
    o.connect(g).connect(ac.destination)
    o.start(t + 0.05)
    o.stop(t + 1.25)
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
  src.connect(filter).connect(g).connect(ac.destination)
  src.start(t)
}

// Pixel offset of the caret's line top inside a textarea (mirror-div technique).
const MIRROR_PROPS = [
  'boxSizing', 'width', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
  'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
  'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'lineHeight',
  'textTransform', 'wordSpacing', 'textIndent', 'tabSize',
] as const

export function caretTop(ta: HTMLTextAreaElement): number {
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
  document.body.removeChild(div)
  // An inline span sits a few px below its line box top; snap to the line grid.
  const lh = parseFloat(cs.lineHeight)
  const padTop = parseFloat(cs.paddingTop) || 0
  return lh > 0 ? padTop + Math.floor((top - padTop) / lh) * lh : top
}
