// Studio: draws a typing reel onto a 1080×1920 canvas in Idea Garden's own
// typewriter look — webcam on top, white paper below; the line being typed
// rests on a deep-teal carriage bar and the paper slides up above it.

export const REEL_W = 1080
export const REEL_H = 1920
const CAM_SHARE = 0.4
const PAD_X = 104
const INK = '#4A4743'
const TEAL = '#10454B'
const BELOW = '#EDF2F2'
const SIZE = 44                 // Courier Prime, px
const LH = 80                   // line height, px
const BAR_AT = 0.74             // carriage position within the paper area

export interface ReelFrame {
  video: HTMLVideoElement | null   // webcam, or null when the camera is off
  header: string[]                 // already formatted header lines
  text: string                     // the text typed so far
  family: string                   // CSS font family (Courier Prime)
  cursorSolid: boolean             // while typing the cursor doesn't blink
  countdown: number | null         // 3, 2, 1 overlay
  now: number
  scroll: { rows: number }         // mutable: eased scroll position between frames
}

// --- layout -------------------------------------------------------------

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = []
  for (const para of text.split('\n')) {
    if (para === '') { out.push(''); continue }
    const words = para.split(/(\s+)/)
    let line = ''
    for (const w of words) {
      const next = line + w
      if (ctx.measureText(next).width <= maxW || line === '') {
        // A single word longer than the line gets broken by character
        if (ctx.measureText(next).width > maxW) {
          let chunk = ''
          for (const ch of next) {
            if (ctx.measureText(chunk + ch).width > maxW) { out.push(chunk); chunk = ch } else chunk += ch
          }
          line = chunk
        } else line = next
      } else {
        out.push(line.trimEnd())
        line = w.trimStart()
      }
    }
    out.push(line)
  }
  return out
}

// --- drawing ------------------------------------------------------------

function drawCover(ctx: CanvasRenderingContext2D, v: HTMLVideoElement, w: number, h: number) {
  const vw = v.videoWidth, vh = v.videoHeight
  if (!vw || !vh) return
  const scale = Math.max(w / vw, h / vh)
  const sw = w / scale, sh = h / scale
  ctx.drawImage(v, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, w, h)
}

export function drawReel(ctx: CanvasRenderingContext2D, f: ReelFrame) {
  const camH = f.video ? Math.round(REEL_H * CAM_SHARE) : 0
  const barY = Math.round(camH + (REEL_H - camH) * BAR_AT)

  // Camera
  if (camH) {
    ctx.fillStyle = '#1B1A17'
    ctx.fillRect(0, 0, REEL_W, camH)
    if (f.video && f.video.readyState >= 2) drawCover(ctx, f.video, REEL_W, camH)
  }

  // Paper above the carriage
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, camH, REEL_W, barY - camH)

  // Lines: header (bold), a blank line, then the text
  const maxW = REEL_W - PAD_X * 2
  ctx.font = `700 ${SIZE}px ${f.family}`
  const head = f.header.flatMap((h) => wrap(ctx, h, maxW))
  ctx.font = `400 ${SIZE}px ${f.family}`
  const body = wrap(ctx, f.text, maxW)
  const lines: { t: string; bold: boolean }[] = [
    ...head.map((t) => ({ t, bold: true })),
    ...(head.length ? [{ t: '', bold: false }] : []),
    ...body.map((t) => ({ t, bold: false })),
  ]
  if (lines.length === 0) lines.push({ t: '', bold: false })

  // The last line sits on the bar; ease towards it so the paper glides up
  const target = lines.length - 1
  const sc = f.scroll
  sc.rows = Math.abs(target - sc.rows) > 6 ? target : sc.rows + (target - sc.rows) * 0.18
  const lastBase = barY - 18 // baseline of the line on the carriage

  ctx.save()
  ctx.beginPath()
  ctx.rect(0, camH, REEL_W, barY - camH)
  ctx.clip()
  ctx.fillStyle = INK
  let caretX = PAD_X, caretBase = lastBase
  lines.forEach((l, i) => {
    const y = lastBase - (sc.rows - i) * LH
    ctx.font = `${l.bold ? 700 : 400} ${SIZE}px ${f.family}`
    if (y > camH - LH && y < barY + LH) ctx.fillText(l.t, PAD_X, y)
    if (i === lines.length - 1) { caretX = PAD_X + ctx.measureText(l.t).width; caretBase = y }
  })
  // Cursor
  if (f.cursorSolid || Math.floor(f.now / 530) % 2 === 0) {
    ctx.fillStyle = TEAL
    ctx.fillRect(caretX + 3, caretBase - SIZE * 0.82, 3, SIZE * 1.05)
  }
  ctx.restore()

  // The machine: tinted area below, teal bar, soft shadow, knob
  ctx.fillStyle = BELOW
  ctx.fillRect(0, barY, REEL_W, REEL_H - barY)
  const g = ctx.createLinearGradient(0, barY, 0, barY + 26)
  g.addColorStop(0, 'rgba(0,0,0,0.10)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, barY, REEL_W, 26)
  ctx.fillStyle = TEAL
  ctx.fillRect(0, barY - 3, REEL_W, 7)
  const kw = 92, kh = 30, kx = (REEL_W - kw) / 2, ky = barY - kh / 2 + 0.5
  ctx.beginPath()
  ctx.roundRect(kx, ky, kw, kh, kh / 2)
  ctx.fillStyle = '#F7F6F3'
  ctx.fill()
  ctx.lineWidth = 2.5
  ctx.strokeStyle = 'rgba(16,69,75,0.6)'
  ctx.stroke()

  // Countdown
  if (f.countdown) {
    ctx.fillStyle = 'rgba(255,255,255,0.85)'
    ctx.fillRect(0, camH, REEL_W, barY - camH)
    ctx.fillStyle = TEAL
    ctx.font = `700 220px ${f.family}`
    const t = String(f.countdown)
    ctx.fillText(t, (REEL_W - ctx.measureText(t).width) / 2, camH + (barY - camH) / 2 + 80)
  }
}

// --- typing rhythm --------------------------------------------------------

const BASE = { slow: 125, natural: 78, fast: 42 } as const
export type ReelSpeed = keyof typeof BASE

/** Delay (ms) before typing `ch`, given the previous character. */
export function typingDelay(ch: string, prev: string, speed: ReelSpeed): number {
  const b = BASE[speed]
  let d = b * (0.55 + Math.random() * 0.9)
  if ('.!?'.includes(prev)) d += b * (5 + Math.random() * 3)
  else if (',;:–—'.includes(prev)) d += b * (2 + Math.random() * 2)
  else if (prev === '\n') d += b * 7
  else if (prev === ' ' && Math.random() < 0.04) d += b * (3 + Math.random() * 4) // a short think
  if (ch === ' ') d *= 0.8
  return d
}

// --- recording ------------------------------------------------------------

export function pickMimeType(): { mime: string; ext: string } {
  const candidates: [string, string][] = [
    ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'mp4'],
    ['video/mp4;codecs=avc1,mp4a.40.2', 'mp4'],
    ['video/mp4', 'mp4'],
    ['video/webm;codecs=vp9,opus', 'webm'],
    ['video/webm', 'webm'],
  ]
  for (const [mime, ext] of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) return { mime, ext }
  }
  return { mime: '', ext: 'webm' }
}

/** The heading is free text you set yourself — one or more lines, may be empty. */
export function headerLines(r: { title: string }): string[] {
  return r.title.split('\n').map((l) => l.trimEnd()).filter((l, i, a) => l || (i > 0 && i < a.length - 1))
}
