// Studio: draws a typing reel onto a 1080×1920 canvas in Idea Garden's own
// typewriter look — webcam on top, white paper below; the line being typed
// rests on a deep-teal carriage bar and the paper slides up above it.

export const REEL_W = 1080
export const REEL_H = 1920
// Share of the reel the camera takes, by setting
export const CAM_SHARES = { s: 0.3, m: 0.4, l: 0.5 } as const
export type CamHeight = keyof typeof CAM_SHARES
export const CAM_ZOOM_MAX = 3
const PAD_X = 80
const INK = '#4A4743'
const TEAL = '#10454B'
// Text size range (Courier Prime px); the line height follows the size
export const TEXT_PX_MIN = 28
export const TEXT_PX_MAX = 56
const LINE_RATIO = 1.85
// Instagram lays its UI over a reel. These guide values (1080×1920) are
// what Meta and the common creator guides use; Instagram itself doesn't
// publish exact pixels and its layout varies a little by phone and app version.
export const IG_SAFE = {
  top: 270,           // header (≈14 %)
  bottom: 420,        // name, caption (collapsed), audio
  bottomStrict: 670,  // ads / longer captions (≈35 %)
  right: 170,         // like / comment / share column…
  rightFrom: 1150,    // …which starts about here
}
// The carriage sits just above the caption area, and lines wrap before the
// button column, so the line being typed is never covered.
const BAR_Y = REEL_H - IG_SAFE.bottom - 40
const PAD_R = IG_SAFE.right

export interface ReelFrame {
  video: HTMLVideoElement | null   // webcam, or null when the camera is off
  header: string[]                 // already formatted header lines
  text: string                     // the text typed so far
  family: string                   // CSS font family (Courier Prime)
  cursorSolid: boolean             // while typing the cursor doesn't blink
  countdown: number | null         // 3, 2, 1 overlay
  now: number
  scroll: { rows: number }         // mutable: eased scroll position between frames
  size: number                     // text size in reel px
  cam: CamFraming
}

export interface CamFraming {
  height: CamHeight
  zoom: number   // 1 = just fills the area
  x: number      // 0..1, which part of the spare width is shown (0.5 = centred)
  y: number      // 0..1, same vertically
}

export function camHeightPx(h: CamHeight): number {
  return Math.round(REEL_H * (CAM_SHARES[h] ?? CAM_SHARES.m))
}

/** How the webcam image maps onto the camera area: scale (canvas px per
 *  video px), the cropped source size, and the spare source pixels that the
 *  focus point can move through. */
export function camGeometry(vw: number, vh: number, w: number, h: number, zoom: number) {
  const z = Math.min(CAM_ZOOM_MAX, Math.max(1, zoom || 1))
  const scale = Math.max(w / vw, h / vh) * z
  const sw = w / scale, sh = h / scale
  return { scale, sw, sh, spareX: vw - sw, spareY: vh - sh }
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

const clamp01 = (n: number) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0.5))

function drawCover(ctx: CanvasRenderingContext2D, v: HTMLVideoElement, w: number, h: number, cam: CamFraming) {
  const vw = v.videoWidth, vh = v.videoHeight
  if (!vw || !vh) return
  const g = camGeometry(vw, vh, w, h, cam.zoom)
  ctx.drawImage(v, g.spareX * clamp01(cam.x), g.spareY * clamp01(cam.y), g.sw, g.sh, 0, 0, w, h)
}

export function drawReel(ctx: CanvasRenderingContext2D, f: ReelFrame) {
  const SIZE = Math.min(TEXT_PX_MAX, Math.max(TEXT_PX_MIN, f.size || 40))
  const LH = Math.round(SIZE * LINE_RATIO)
  const camH = f.video ? camHeightPx(f.cam.height) : 0
  const barY = BAR_Y

  // Camera
  if (camH) {
    ctx.fillStyle = '#1B1A17'
    ctx.fillRect(0, 0, REEL_W, camH)
    if (f.video && f.video.readyState >= 2) drawCover(ctx, f.video, REEL_W, camH, f.cam)
  }

  // Paper above the carriage
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, camH, REEL_W, barY - camH)

  // Lines: header (bold), a blank line, then the text
  const maxW = REEL_W - PAD_X - PAD_R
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
  const lastBase = barY - 36 // baseline of the line on the carriage, with some air above the rail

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

  // Below the rail the page stays white
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, barY, REEL_W, REEL_H - barY)
  // Metal rail across the page, with a soft shadow
  const rh = 14
  const sh = ctx.createLinearGradient(0, barY + rh / 2, 0, barY + rh / 2 + 10)
  sh.addColorStop(0, 'rgba(0,0,0,0.16)')
  sh.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = sh
  ctx.fillRect(0, barY + rh / 2, REEL_W, 10)
  const rail = ctx.createLinearGradient(0, barY - rh / 2, 0, barY + rh / 2)
  rail.addColorStop(0, '#8E8C88')
  rail.addColorStop(0.45, '#3E3C39')
  rail.addColorStop(0.55, '#1F1E1C')
  rail.addColorStop(1, '#6E6C68')
  ctx.fillStyle = rail
  ctx.fillRect(0, barY - rh / 2, REEL_W, rh)
  // Teal rider that travels with the caret
  const rw = 28, rhh = 34, rx = caretX + 4 - rw / 2, ry = barY - rhh / 2 + 4
  ctx.fillStyle = TEAL
  ctx.beginPath()
  ctx.roundRect(rx, ry, rw, rhh, 6)
  ctx.fill()
  ctx.fillRect(caretX + 2, ry - 12, 4, 12)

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

// Base delay per keystroke (ms): higher is calmer
export const TYPE_MS_CALM = 160
export const TYPE_MS_BRISK = 30

/** Delay (ms) before typing `ch`, given the previous character and the base delay. */
export function typingDelay(ch: string, prev: string, baseMs: number): number {
  const b = Math.min(TYPE_MS_CALM, Math.max(TYPE_MS_BRISK, baseMs || 78))
  let d = b * (0.55 + Math.random() * 0.9)
  if ('.!?'.includes(prev)) d += b * (5 + Math.random() * 3)
  else if (',;:–—'.includes(prev)) d += b * (2 + Math.random() * 2)
  else if (prev === '\n') d += b * 7
  else if (prev === ' ' && Math.random() < 0.04) d += b * (3 + Math.random() * 4) // a short think
  if (ch === ' ') d *= 0.8
  return d
}

/** Expected typing time (ms) for a text — the average of typingDelay. */
export function estimateTypingMs(text: string, baseMs: number): number {
  const b = Math.min(TYPE_MS_CALM, Math.max(TYPE_MS_BRISK, baseMs || 78))
  let ms = 400
  let prev = '\n'
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (i > 0) {
      let d = b
      if ('.!?'.includes(prev)) d += b * 6.5
      else if (',;:–—'.includes(prev)) d += b * 3
      else if (prev === '\n') d += b * 7
      else if (prev === ' ') d += b * 0.22
      if (ch === ' ') d *= 0.8
      ms += d
    }
    prev = ch
  }
  return ms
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
