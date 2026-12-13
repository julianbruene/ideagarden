// Studio: draws a typing reel (webcam on top, white paper below) onto a
// 1080×1920 canvas, and helps with typing rhythm and recording.

export const REEL_W = 1080
export const REEL_H = 1920
const CAM_SHARE = 0.4
const PAD_X = 96
const INK = '#1B1A17'

export interface ReelFrame {
  video: HTMLVideoElement | null   // webcam, or null when the camera is off
  header: string[]                 // already formatted header lines
  text: string                     // the text typed so far
  family: string                   // CSS font family
  mono: boolean
  cursorSolid: boolean             // while typing the cursor doesn't blink
  countdown: number | null         // 3, 2, 1 overlay (preview only)
  now: number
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

function cropMarks(ctx: CanvasRenderingContext2D, top: number) {
  ctx.strokeStyle = '#8F8A80'
  ctx.lineWidth = 2
  const y = top + 54, len = 36, x1 = 56, x2 = REEL_W - 56
  ctx.beginPath()
  // top-left └ and top-right ┘ like a page corner
  ctx.moveTo(x1 + len, y); ctx.lineTo(x1 + len, y - len + 6)
  ctx.moveTo(x1, y); ctx.lineTo(x1 + len, y)
  ctx.moveTo(x2 - len, y - len + 6); ctx.lineTo(x2 - len, y)
  ctx.lineTo(x2, y)
  ctx.stroke()
}

export function drawReel(ctx: CanvasRenderingContext2D, f: ReelFrame) {
  const camH = f.video ? Math.round(REEL_H * CAM_SHARE) : 0

  // Camera
  ctx.fillStyle = '#1B1A17'
  ctx.fillRect(0, 0, REEL_W, camH)
  if (f.video && f.video.readyState >= 2) drawCover(ctx, f.video, REEL_W, camH)

  // Paper
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, camH, REEL_W, REEL_H - camH)
  cropMarks(ctx, camH)

  const size = f.mono ? 40 : 44
  const lh = Math.round(size * 1.55)
  const maxW = REEL_W - PAD_X * 2
  const top = camH + 120
  const bottom = REEL_H - 140

  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = INK

  // Header (bold caps) + body lines
  ctx.font = `700 ${size}px ${f.family}`
  const headLines = f.header.flatMap((h) => wrap(ctx, h, maxW))
  ctx.font = `${f.mono ? 400 : 500} ${size}px ${f.family}`
  const bodyLines = wrap(ctx, f.text, maxW)

  const total = headLines.length + bodyLines.length
  const fit = Math.floor((bottom - top) / lh)
  const skip = Math.max(0, total - fit) // paper scrolls up once it's full

  let row = 0
  let caretX = PAD_X, caretRow = 0
  const put = (line: string, bold: boolean) => {
    if (row >= skip) {
      const y = top + (row - skip) * lh + size
      ctx.font = `${bold ? 700 : f.mono ? 400 : 500} ${size}px ${f.family}`
      ctx.fillText(line, PAD_X, y)
      caretX = PAD_X + ctx.measureText(line).width
      caretRow = row - skip
    }
    row++
  }
  headLines.forEach((l) => put(l, true))
  bodyLines.forEach((l) => put(l, false))
  if (bodyLines.length === 0) { caretX = PAD_X; caretRow = row - skip }

  // Cursor
  if (f.cursorSolid || Math.floor(f.now / 530) % 2 === 0) {
    const y = top + caretRow * lh
    ctx.fillStyle = INK
    ctx.fillRect(caretX + 3, y + size * 0.08, 3, size * 1.12)
  }

  // Countdown
  if (f.countdown) {
    ctx.fillStyle = 'rgba(255,255,255,0.82)'
    ctx.fillRect(0, camH, REEL_W, REEL_H - camH)
    ctx.fillStyle = '#10454B'
    ctx.font = `500 260px ${f.family}`
    const t = String(f.countdown)
    ctx.fillText(t, (REEL_W - ctx.measureText(t).width) / 2, camH + (REEL_H - camH) / 2 + 90)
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

export function headerLines(r: { place: string; date_label: string; number: number; title: string }): string[] {
  const up = (t: string) => t.trim().toLocaleUpperCase('de-DE')
  const first = [up(r.place), up(r.date_label)].filter(Boolean).join(', ')
  const no = `No. ${String(r.number).padStart(3, '0')}` // stays "No.", like a typed issue number
  const second = r.title.trim() ? `${no} – ${up(r.title)}` : no
  return [first, second].filter(Boolean)
}
