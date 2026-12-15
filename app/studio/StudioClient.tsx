'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Courier_Prime } from 'next/font/google'
import NavBar from '@/components/NavBar'
import InstagramOverlay from './InstagramOverlay'
import { finalizeRecording, canAddSoundtrack } from '@/lib/reelFile'
import Sidebar from '@/components/Sidebar'
import type { Reel } from '@/lib/types'
import { playKey, keySoundBus, keyAudioContext, renderKeyTrack, type KeyEvent, type KeySound } from '@/lib/typewriter'
import {
  REEL_W, REEL_H, drawReel, typingDelay, pickMimeType, headerLines,
  camHeightPx, camGeometry, CAM_ZOOM_MAX, type CamFraming, estimateTypingMs,
  TEXT_PX_MIN, TEXT_PX_MAX, TYPE_MS_CALM, TYPE_MS_BRISK,
} from '@/lib/reelCanvas'

const monoFont = Courier_Prime({ weight: ['400', '700'], subsets: ['latin'], display: 'swap' })

type Mode = 'play' | 'live'
// countdown (not recorded) → pre (camera only) → running (typing) → post (camera only)
type Phase = 'idle' | 'countdown' | 'pre' | 'running' | 'post'

const TEAL = '#10454B'

function pad3(n: number) {
  return String(n).padStart(3, '0')
}

function framing(r: Reel): CamFraming {
  return { height: r.cam_height ?? 'm', zoom: r.cam_zoom ?? 1, x: r.cam_x ?? 0.5, y: r.cam_y ?? 0.5 }
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

function fmtDuration(ms: number) {
  const s = Math.round(ms / 1000)
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min`
}

const fmtSec = (s: number) => `${s % 1 ? s.toFixed(1).replace('.', ',') : s} s`

// Small segmented control
function Seg<T extends string>({ value, options, onChange, disabled }: {
  value: T; options: [T, string][]; onChange: (v: T) => void; disabled?: boolean
}) {
  return (
    <div className="inline-flex p-0.5 rounded-full border border-garden-hairline bg-garden-surface">
      {options.map(([v, label]) => (
        <button
          key={v}
          type="button"
          disabled={disabled}
          onClick={() => onChange(v)}
          className={`px-3 py-1 rounded-full text-[13px] transition-colors disabled:opacity-50 ${
            value === v ? 'bg-garden-ink text-white' : 'text-garden-muted hover:text-garden-ink'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

// A labelled slider row in the settings card
function Slider({ label, value, min, max, step, onChange, disabled, left, right, readout }: {
  label: string; value: number; min: number; max: number; step: number
  onChange: (v: number) => void; disabled?: boolean
  left?: React.ReactNode; right?: React.ReactNode; readout?: string
}) {
  return (
    <label className="flex items-center justify-between gap-4">
      <span className="text-[14px] text-garden-ink-soft">{label}</span>
      <span className="flex items-center gap-2 flex-1 max-w-[280px]">
        {left && <span className="text-[12px] text-garden-muted">{left}</span>}
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="flex-1 min-w-0 disabled:opacity-50"
          style={{ accentColor: TEAL }}
        />
        {right && <span className="text-[12px] text-garden-muted">{right}</span>}
        {readout && <span className="font-mono text-[12px] text-garden-ink-soft w-10 text-right tabular-nums">{readout}</span>}
      </span>
    </label>
  )
}

function Toggle({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <label className={`flex items-center justify-between gap-4 py-2 ${disabled ? 'opacity-50' : 'cursor-pointer'}`}>
      <span className="text-[14px] text-garden-ink-soft">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        disabled={disabled}
        onClick={() => onChange(!on)}
        className="relative w-9 h-5 rounded-full transition-colors"
        style={{ background: on ? TEAL : '#D9D3C6' }}
      >
        <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${on ? 'left-[18px]' : 'left-0.5'}`} />
      </button>
    </label>
  )
}

export default function StudioClient({ initialReels }: { initialReels: Reel[] }) {
  const [reels, setReels] = useState<Reel[]>(initialReels)
  const [selectedId, setSelectedId] = useState<string | null>(initialReels[0]?.id ?? null)
  const [mode, setMode] = useState<Mode>('play')
  const [phase, setPhase] = useState<Phase>('idle')
  const [recording, setRecording] = useState(false)
  const [message, setMessage] = useState('')
  const [camError, setCamError] = useState('')
  const [camRes, setCamRes] = useState<{ w: number; h: number } | null>(null)
  const [overlay, setOverlay] = useState(false)
  const [finishing, setFinishing] = useState(false) // rewriting the recorded file
  const [endsAt, setEndsAt] = useState<number | null>(null) // end of pre/post roll, for the on-screen count
  const [, setTickNow] = useState(0)
  const [take, setTake] = useState<{ url: string; ext: string; reelId: string; number: number } | null>(null)

  const reel = reels.find((r) => r.id === selectedId) ?? null
  const busy = phase !== 'idle'
  const hasReel = !!reel // the preview canvas only exists once a reel is selected

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const liveRef = useRef<HTMLTextAreaElement>(null)
  const stageRef = useRef<HTMLElement>(null)
  const keyLog = useRef<KeyEvent[]>([])        // key strikes during a recording
  const recT0 = useRef<number | null>(null)     // performance.now() when the recorder started
  const camStream = useRef<MediaStream | null>(null)
  const reelRef = useRef<Reel | null>(reel)
  const phaseRef = useRef<Phase>('idle')
  const typed = useRef('')
  const countdown = useRef<number | null>(null)
  const solidUntil = useRef(0)
  const scroll = useRef({ rows: 0 })
  const timers = useRef<number[]>([])
  const recorder = useRef<MediaRecorder | null>(null)
  const micStream = useRef<MediaStream | null>(null)
  const mixDest = useRef<MediaStreamAudioDestinationNode | null>(null)
  const pending = useRef<Record<string, Partial<Reel>>>({})
  const saveTimer = useRef<number | null>(null)

  reelRef.current = reel
  phaseRef.current = phase

  // Remember the mode per browser
  useEffect(() => {
    const m = localStorage.getItem('ig-studio-mode')
    if (m === 'live' || m === 'play') setMode(m)
    setOverlay(localStorage.getItem('ig-studio-overlay') === '1')
  }, [])
  function toggleOverlay() {
    setOverlay((o) => {
      localStorage.setItem('ig-studio-overlay', o ? '0' : '1')
      return !o
    })
  }

  // Re-render a few times a second while a pre/post roll counts down
  useEffect(() => {
    if (endsAt === null) return
    const t = window.setInterval(() => setTickNow(Date.now()), 250)
    return () => window.clearInterval(t)
  }, [endsAt])
  function changeMode(m: Mode) {
    setMode(m)
    localStorage.setItem('ig-studio-mode', m)
  }

  // ---- saving ------------------------------------------------------------

  const flush = useCallback(() => {
    const batch = pending.current
    pending.current = {}
    for (const [id, patch] of Object.entries(batch)) {
      void fetch(`/api/reels/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
        keepalive: true, // survives leaving the page right after typing
      })
    }
  }, [])

  function update(patch: Partial<Reel>, id = selectedId) {
    if (!id) return
    setReels((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)))
    pending.current[id] = { ...pending.current[id], ...patch }
    if (saveTimer.current) window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(flush, 600)
  }

  useEffect(() => {
    window.addEventListener('pagehide', flush)
    return () => { window.removeEventListener('pagehide', flush); flush() }
  }, [flush])

  async function createReel() {
    const res = await fetch('/api/reels', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    })
    if (!res.ok) { setMessage('Konnte kein neues Reel anlegen.'); return }
    const { reel: created } = (await res.json()) as { reel: Reel }
    setReels((rs) => [created, ...rs])
    setSelectedId(created.id)
  }

  async function deleteReel() {
    if (!reel) return
    if (!confirm(`No. ${pad3(reel.number)} löschen? Das lässt sich nicht rückgängig machen.`)) return
    await fetch(`/api/reels/${reel.id}`, { method: 'DELETE' })
    const rest = reels.filter((r) => r.id !== reel.id)
    setReels(rest)
    setSelectedId(rest[0]?.id ?? null)
  }

  // ---- camera ------------------------------------------------------------

  const wantCamera = !!reel?.camera
  useEffect(() => {
    if (!wantCamera) return
    let cancelled = false
    setCamError('')
    navigator.mediaDevices
      // Ask for 4K: cameras that can't simply give their best; the extra pixels make zooming sharp
      ?.getUserMedia({ video: { width: { ideal: 3840 }, height: { ideal: 2160 }, frameRate: { ideal: 30 } }, audio: false })
      .then((s) => {
        if (cancelled) { s.getTracks().forEach((t) => t.stop()); return }
        camStream.current = s
        // What the camera actually delivers (may be less than the 1080p we ask for)
        const st = s.getVideoTracks()[0]?.getSettings()
        if (st?.width && st?.height) setCamRes({ w: st.width, h: st.height })
        if (videoRef.current) {
          videoRef.current.srcObject = s
          void videoRef.current.play().catch(() => {})
        }
      })
      .catch(() => setCamError('Kamera nicht verfügbar. Erlaube den Zugriff im Browser oder schalte die Kamera aus.'))
    return () => {
      cancelled = true
      camStream.current?.getTracks().forEach((t) => t.stop())
      camStream.current = null
      setCamRes(null)
    }
  }, [wantCamera])

  // ---- drawing loop --------------------------------------------------------

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    let raf = 0
    const tick = () => {
      const r = reelRef.current
      if (r) {
        const now = performance.now()
        drawReel(ctx, {
          video: r.camera ? videoRef.current : null,
          header: headerLines(r),
          text: phaseRef.current === 'idle' ? r.content : typed.current,
          family: monoFont.style.fontFamily,
          scroll: scroll.current,
          size: r.text_px ?? 40,
          cam: framing(r),
          cursorSolid: now < solidUntil.current,
          countdown: countdown.current,
          now,
        })
      } else {
        ctx.fillStyle = '#FFFFFF'
        ctx.fillRect(0, 0, REEL_W, REEL_H)
      }
      raf = requestAnimationFrame(tick)
    }
    // Make sure both fonts are ready before the first frames
    void Promise.all([
      document.fonts.load(`400 40px ${monoFont.style.fontFamily}`),
      document.fonts.load(`700 40px ${monoFont.style.fontFamily}`),
    ]).catch(() => {})
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [hasReel])

  // ---- run: countdown → typing (→ recording) --------------------------------

  function later(fn: () => void, ms: number) {
    timers.current.push(window.setTimeout(fn, ms))
  }

  function keySound(ch: string) {
    keyKind(ch === '\n' ? 'return' : ch === ' ' ? 'space' : 'key')
  }

  // Play a key sound, and while recording note when it was struck so the
  // soundtrack can be rendered in sync afterwards
  function keyKind(kind: KeySound) {
    if (!reelRef.current?.key_sound) return
    playKey(kind)
    if (recT0.current !== null) keyLog.current.push({ t: (performance.now() - recT0.current) / 1000, kind })
  }

  async function prepareRecorder(r: Reel): Promise<boolean> {
    const canvas = canvasRef.current
    if (!canvas || typeof MediaRecorder === 'undefined') {
      setMessage('Dieser Browser kann nicht aufnehmen. Bitte Chrome oder Edge nutzen.')
      return false
    }
    const stream = canvas.captureStream(30)
    const { mime, ext } = pickMimeType()
    // Key sounds only (no mic): leave audio out of the live recording and
    // render the clicks afterwards, exactly on the letters (see lib/reelFile)
    const renderSound = r.key_sound && !r.mic && ext === 'mp4' && (await canAddSoundtrack())
    keyLog.current = []
    const ac = keyAudioContext()
    if (ac && !renderSound && (r.key_sound || r.mic)) {
      const dest = ac.createMediaStreamDestination()
      mixDest.current = dest
      if (r.key_sound) keySoundBus()?.connect(dest)
      if (r.mic) {
        try {
          const mic = await navigator.mediaDevices.getUserMedia({ audio: true })
          micStream.current = mic
          ac.createMediaStreamSource(mic).connect(dest)
        } catch {
          setMessage('Mikrofon nicht verfügbar. Es wird ohne Mikrofon aufgenommen.')
        }
      }
      dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t))
    }
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 8_000_000 } : { videoBitsPerSecond: 8_000_000 })
    const chunks: Blob[] = []
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
    rec.onstop = async () => {
      const raw = new Blob(chunks, { type: mime || 'video/webm' })
      stream.getTracks().forEach((t) => { if (t.kind === 'video') t.stop() })
      // Give the file a proper header with its real length (see lib/reelFile)
      setFinishing(true)
      const events = keyLog.current.slice()
      let blob = raw
      let note = ''
      try {
        blob = renderSound
          ? await finalizeRecording(raw, ext, (seconds) => renderKeyTrack(events, seconds))
          : await finalizeRecording(raw, ext)
      } catch (err) {
        console.warn('Could not finalize recording', err)
        try {
          // At least fix the length, even if the soundtrack failed
          blob = await finalizeRecording(raw, ext)
          note = renderSound ? 'Hinweis: Das Tippgeräusch konnte nicht hinzugefügt werden.' : ''
        } catch {
          note = 'Hinweis: Die Datei konnte nicht nachbearbeitet werden. Manche Apps zeigen dann eine falsche Länge an.'
        }
      }
      setFinishing(false)
      // Keep the take for review; nothing is downloaded until you export it
      setTake((old) => {
        if (old) URL.revokeObjectURL(old.url)
        return { url: URL.createObjectURL(blob), ext, reelId: r.id, number: r.number }
      })
      setMessage(note)
    }
    recorder.current = rec
    return true
  }

  function cleanupAudio() {
    const dest = mixDest.current
    if (dest) {
      try { keySoundBus()?.disconnect(dest) } catch {}
      mixDest.current = null
    }
    micStream.current?.getTracks().forEach((t) => t.stop())
    micStream.current = null
  }

  async function start(record: boolean) {
    const r = reelRef.current
    if (!r || busy || finishing) return
    if (mode === 'play' && !r.content.trim()) {
      setMessage('Schreib zuerst den Text, den die App abtippen soll.')
      return
    }
    if (record && take) {
      setSelectedId(take.reelId)
      setMessage('Erst die letzte Aufnahme exportieren oder verwerfen.')
      return
    }
    setMessage('')
    flush()
    if (record && !(await prepareRecorder(r))) return

    typed.current = ''
    scroll.current.rows = 0
    if (liveRef.current) liveRef.current.value = ''
    setRecording(record)
    setPhase('countdown')
    // Bring the preview up to the top of the screen, close to the webcam
    stageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    ;[3, 2, 1].forEach((n, i) => later(() => { countdown.current = n }, i * 800))
    const preMs = Math.max(0, r.pre_s ?? 2) * 1000
    later(() => {
      countdown.current = null
      // Start once the countdown is gone from the canvas, so it never lands in the video
      if (record) requestAnimationFrame(() => requestAnimationFrame(() => {
        recorder.current?.start(1000)
        recT0.current = performance.now() // time zero for the key log
      }))
      // Pre-roll: camera and empty paper, before anything is typed
      if (preMs > 0) {
        setPhase('pre')
        setEndsAt(Date.now() + preMs)
      }
      later(() => {
        setPhase('running')
        setEndsAt(null)
        if (mode === 'live') {
          liveRef.current?.focus()
          return
        }
        typeOut(r)
      }, preMs)
    }, 2400)
  }

  // Playback: type the prepared text with a human rhythm, then the post-roll
  function typeOut(r: Reel) {
    const text = r.content
    let i = 0
    let prev = '\n'
    const step = () => {
      if (i >= text.length) {
        later(() => postRoll(), 600)
        return
      }
      const ch = text[i]
      later(() => {
        typed.current += ch
        solidUntil.current = performance.now() + 450
        keySound(ch)
        prev = ch
        i++
        step()
      }, i === 0 ? 400 : typingDelay(ch, prev, r.type_ms ?? 78))
    }
    step()
  }

  // Keep the camera rolling for a few seconds after the text, then stop
  function postRoll() {
    const postMs = Math.max(0, reelRef.current?.post_s ?? 3) * 1000
    if (postMs <= 0) { stop(); return }
    setPhase('post')
    setEndsAt(Date.now() + postMs)
    liveRef.current?.blur()
    later(() => stop(), postMs)
  }

  // Stopp / Esc: while typing live, finishing starts the post-roll;
  // anything else (or pressing again) ends right away
  function finish() {
    if (phaseRef.current === 'running' && mode === 'live' && (reelRef.current?.post_s ?? 3) > 0) postRoll()
    else stop()
  }

  function stop() {
    timers.current.forEach((t) => window.clearTimeout(t))
    timers.current = []
    countdown.current = null
    setEndsAt(null)
    const r = reelRef.current
    const rec = recorder.current
    if (rec && rec.state !== 'inactive') {
      rec.stop()
    }
    recorder.current = null
    recT0.current = null
    // A live take becomes the reel's text if there was none prepared
    if (mode === 'live' && r && !r.content.trim() && typed.current.trim()) {
      update({ content: typed.current }, r.id)
    }
    cleanupAudio()
    setRecording(false)
    setPhase('idle')
    liveRef.current?.blur()
  }

  // Esc stops a running take
  useEffect(() => {
    if (!busy) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); finish() } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy])

  // Stop everything when leaving the page
  useEffect(() => () => {
    timers.current.forEach((t) => window.clearTimeout(t))
    if (recorder.current?.state === 'recording') recorder.current.stop()
    cleanupAudio()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function exportTake() {
    if (!take) return
    const a = document.createElement('a')
    a.href = take.url
    a.download = `reel-${pad3(take.number)}.${take.ext}`
    document.body.appendChild(a)
    a.click()
    a.remove()
    update({ status: 'recorded', recorded_at: new Date().toISOString() }, take.reelId)
    setMessage(take.ext === 'mp4'
      ? `Exportiert als reel-${pad3(take.number)}.mp4`
      : `Exportiert als reel-${pad3(take.number)}.webm. In CapCut oder Edits öffnen und als MP4 exportieren.`)
  }

  function discardTake() {
    if (take) URL.revokeObjectURL(take.url)
    setTake(null)
    setMessage('')
  }

  // A take that hasn't been exported shouldn't vanish by accident
  useEffect(() => {
    if (!take) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [take])

  const showTake = !!take && take.reelId === selectedId && !busy

  // ---- framing: drag the camera image in the preview -------------------------

  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null)
  const canFrame = !!reel?.camera && !busy && !showTake

  // Pointer position in canvas pixels, and whether it's over the camera area
  function overCamera(e: React.PointerEvent<HTMLCanvasElement>) {
    const r = reelRef.current
    const rect = e.currentTarget.getBoundingClientRect()
    const y = ((e.clientY - rect.top) / rect.height) * REEL_H
    return !!r?.camera && y < camHeightPx(r.cam_height ?? 'm')
  }

  function onFramePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const r = reelRef.current
    if (!canFrame || !r || !overCamera(e)) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { px: e.clientX, py: e.clientY, x: r.cam_x ?? 0.5, y: r.cam_y ?? 0.5 }
  }

  function onFramePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = e.currentTarget
    const d = drag.current
    if (!d) {
      canvas.style.cursor = canFrame && overCamera(e) ? 'grab' : ''
      return
    }
    canvas.style.cursor = 'grabbing'
    const r = reelRef.current
    const v = videoRef.current
    if (!r || !v?.videoWidth) return
    const toCanvas = REEL_W / canvas.getBoundingClientRect().width
    const g = camGeometry(v.videoWidth, v.videoHeight, REEL_W, camHeightPx(r.cam_height ?? 'm'), r.cam_zoom ?? 1)
    // Dragging the picture right reveals more of its left side
    const dx = ((e.clientX - d.px) * toCanvas) / g.scale
    const dy = ((e.clientY - d.py) * toCanvas) / g.scale
    const patch: Partial<Reel> = {}
    if (g.spareX > 0.5) patch.cam_x = clamp01(d.x - dx / g.spareX)
    if (g.spareY > 0.5) patch.cam_y = clamp01(d.y - dy / g.spareY)
    if (Object.keys(patch).length) update(patch, r.id)
  }

  function onFramePointerUp(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drag.current) return
    drag.current = null
    e.currentTarget.style.cursor = canFrame && overCamera(e) ? 'grab' : ''
  }

  const estimatedMs = reel
    ? (reel.pre_s ?? 2) * 1000 + estimateTypingMs(reel.content, reel.type_ms ?? 78) + 600 + (reel.post_s ?? 3) * 1000
    : 0
  const rollLeft = endsAt !== null ? Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)) : 0

  // Zoom up to which every reel pixel still has its own camera pixel
  const sharpZoom = reel && camRes
    ? 1 / Math.max(REEL_W / camRes.w, camHeightPx(reel.cam_height ?? 'm') / camRes.h)
    : 1

  const framed = !!reel && ((reel.cam_zoom ?? 1) !== 1 || (reel.cam_x ?? 0.5) !== 0.5 || (reel.cam_y ?? 0.5) !== 0.5)

  // ---- UI -----------------------------------------------------------------

  const inputCls = 'w-full bg-garden-surface border border-garden-hairline rounded-md px-3 py-2 text-[15px] text-garden-ink outline-none focus:border-garden-ink-soft disabled:opacity-60'

  return (
    <div className="min-h-screen bg-garden-bg pb-24 md:pb-0 md:pl-60">
      <Sidebar />

      <header className="px-6 md:px-12 page-header-pt pb-6 md:pb-8 border-b border-garden-hairline">
        <div className="flex items-center gap-3 mb-3">
          <span className="font-mono micro-caps text-garden-muted-soft">05 · Studio</span>
          <span className="h-px flex-1 bg-garden-hairline" />
          <span className="font-mono micro-caps text-garden-muted-soft">
            {reels.length === 1 ? '1 Reel' : `${reels.length} Reels`}
          </span>
        </div>
        <h1
          className="font-display display-tight balance text-garden-ink"
          style={{ fontSize: 'clamp(32px, 5vw, 56px)', lineHeight: 1.05, fontWeight: 400 }}
        >
          Text, der <em style={{ fontWeight: 500, fontStyle: 'italic', color: TEAL }}>entsteht</em>.
        </h1>
        <p className="font-display italic text-garden-muted mt-3 text-[15px] leading-relaxed">
          Oben du, unten das Papier. Die App nimmt auf und gibt dir ein fertiges Video im Hochformat.
        </p>
      </header>

      <main className="px-6 md:px-12 py-8 grid gap-8 lg:grid-cols-[170px_minmax(0,1fr)] items-start">
        {/* Reel list */}
        <aside>
          <button
            onClick={createReel}
            disabled={busy}
            className="w-full mb-3 px-3 py-2 rounded-md border border-dashed border-garden-hairline text-[14px] text-garden-muted hover:text-garden-ink hover:border-garden-ink-soft transition-colors disabled:opacity-50"
          >
            + Neues Reel
          </button>
          <div className="flex lg:flex-col gap-1 overflow-x-auto">
            {reels.map((r) => (
              <button
                key={r.id}
                disabled={busy}
                onClick={() => setSelectedId(r.id)}
                className={`text-left px-3 py-2 rounded-md border shrink-0 transition-colors ${
                  r.id === selectedId ? 'bg-garden-surface border-garden-hairline' : 'border-transparent hover:bg-garden-surface/60'
                }`}
              >
                <span className="block font-mono text-[13px] text-garden-ink">No. {pad3(r.number)}</span>
                <span className="block text-[12px] text-garden-muted truncate max-w-[140px]">
                  {r.title.split('\n')[0] || r.content.slice(0, 40) || 'Entwurf'}
                </span>
                {r.status === 'recorded' && (
                  <span className="inline-block mt-1 font-mono micro-caps" style={{ color: TEAL }}>● aufgenommen</span>
                )}
              </button>
            ))}
          </div>
        </aside>

        {/* Editor */}
        {reel ? (
          <section className="space-y-6 min-w-0 max-w-3xl">
            <label className="block">
              <span className="font-mono micro-caps text-garden-muted-soft">Überschrift (optional, fett über dem Text)</span>
              <textarea
                className={`${inputCls} ${monoFont.className} text-[15px] min-h-[64px] resize-y`}
                disabled={busy}
                rows={2}
                value={reel.title}
                onChange={(e) => update({ title: e.target.value })}
                placeholder={'Köln, Dezember\nNo. 1 – Fast ein Lächeln'}
              />
            </label>
            <label className="block">
              <span className="font-mono micro-caps text-garden-muted-soft">
                {mode === 'play' ? 'Text, den die App abtippt' : 'Vorlage (nur für dich, nicht im Video)'}
              </span>
              <textarea
                className={`${inputCls} ${monoFont.className} text-[15px] leading-relaxed min-h-[220px] resize-y`}
                disabled={busy && mode === 'play'}
                value={reel.content}
                onChange={(e) => update({ content: e.target.value })}
                placeholder="Köln ist im Dezember die schönste Stadt der Welt …"
              />
            </label>

            <div className="rounded-lg border border-garden-hairline bg-garden-surface px-4 py-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-[14px] text-garden-ink-soft">Modus</span>
                <Seg value={mode} disabled={busy} onChange={changeMode} options={[['play', 'Abspielen'], ['live', 'Live tippen']]} />
              </div>
              <Slider
                label="Schriftgröße"
                min={TEXT_PX_MIN}
                max={TEXT_PX_MAX}
                step={1}
                disabled={busy}
                value={reel.text_px ?? 40}
                onChange={(v) => update({ text_px: v })}
                left={<span className="text-[11px] leading-none">A</span>}
                right={<span className="text-[17px] leading-none">A</span>}
                readout={String(Math.round(reel.text_px ?? 40))}
              />
              {mode === 'play' && (
                // Right is brisker, so the slider runs over the inverted delay
                <Slider
                  label="Tempo"
                  min={TYPE_MS_BRISK}
                  max={TYPE_MS_CALM}
                  step={1}
                  disabled={busy}
                  value={TYPE_MS_CALM + TYPE_MS_BRISK - (reel.type_ms ?? 78)}
                  onChange={(v) => update({ type_ms: TYPE_MS_CALM + TYPE_MS_BRISK - v })}
                  left="Ruhig"
                  right="Zügig"
                  // 1 = calmest, 100 = briskest; easy to note down and reuse
                  readout={String(Math.round(((TYPE_MS_CALM - (reel.type_ms ?? 78)) / (TYPE_MS_CALM - TYPE_MS_BRISK)) * 99) + 1)}
                />
              )}
              <Slider
                label="Vorlauf"
                min={0}
                max={10}
                step={0.5}
                disabled={busy}
                value={reel.pre_s ?? 2}
                onChange={(v) => update({ pre_s: v })}
                readout={fmtSec(reel.pre_s ?? 2)}
              />
              <Slider
                label="Nachlauf"
                min={0}
                max={10}
                step={0.5}
                disabled={busy}
                value={reel.post_s ?? 3}
                onChange={(v) => update({ post_s: v })}
                readout={fmtSec(reel.post_s ?? 3)}
              />
              <p className="text-[12px] text-garden-muted leading-snug">
                {mode === 'play'
                  ? <>Geschätzte Länge: <span className="font-mono text-garden-ink-soft">≈ {fmtDuration(estimatedMs)}</span> (Vorlauf, Tippen, Nachlauf)</>
                  : 'Vor- und Nachlauf filmen nur die Kamera, ohne Tippen. Stopp oder Esc startet beim Live-Tippen den Nachlauf.'}
              </p>
              <div className="divide-y divide-garden-hairline-soft">
                <Toggle label="Kamera" on={reel.camera} disabled={busy} onChange={(v) => update({ camera: v })} />
                {reel.camera && (
                  <div className="py-2 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-[14px] text-garden-ink-soft">Kamerabereich</span>
                      <Seg
                        value={reel.cam_height ?? 'm'}
                        disabled={busy}
                        onChange={(v) => update({ cam_height: v })}
                        options={[['s', 'Klein'], ['m', 'Mittel'], ['l', 'Groß']]}
                      />
                    </div>
                    <Slider
                      label="Zoom"
                      min={1}
                      max={CAM_ZOOM_MAX}
                      step={0.05}
                      disabled={busy}
                      value={reel.cam_zoom ?? 1}
                      onChange={(v) => update({ cam_zoom: v })}
                      readout={`${(reel.cam_zoom ?? 1).toFixed(1)}×`}
                    />
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-[12px] text-garden-muted leading-snug">
                        Ausschnitt: Kamerabild in der Vorschau mit der Maus verschieben.
                        {camRes ? (
                          <span className="block mt-1">
                            Deine Kamera liefert {camRes.w} × {camRes.h}. Bis etwa {sharpZoom.toFixed(1)}× bleibt das Bild voll scharf
                            {(reel.cam_zoom ?? 1) > sharpZoom * 1.1 ? ', darüber wird es weicher.' : '.'}
                          </span>
                        ) : (reel.cam_zoom ?? 1) > 1.8 && ' Ab etwa 2× wird das Bild weicher.'}
                      </p>
                      {framed && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => update({ cam_zoom: 1, cam_x: 0.5, cam_y: 0.5 })}
                          className="shrink-0 text-[12px] text-garden-muted hover:text-garden-ink underline underline-offset-2 disabled:opacity-50"
                        >
                          Zurücksetzen
                        </button>
                      )}
                    </div>
                  </div>
                )}
                <Toggle label="Tippgeräusch" on={reel.key_sound} disabled={busy} onChange={(v) => update({ key_sound: v })} />
                <Toggle label="Mikrofon" on={reel.mic} disabled={busy} onChange={(v) => update({ mic: v })} />
              </div>
            </div>

            <button onClick={deleteReel} disabled={busy} className="text-[13px] text-garden-muted hover:text-garden-danger transition-colors disabled:opacity-50">
              Reel löschen
            </button>
          </section>
        ) : (
          <section className="text-garden-muted font-display italic text-[17px]">
            Noch kein Reel. Leg mit „+ Neues Reel“ eins an.
          </section>
        )}
      </main>

      {/* Preview + recording: below text and settings, centred on the screen
          (the sidebar is offset), so you read along close to the webcam */}
      {reel && (
          <section
            ref={stageRef}
            className="flex flex-col items-center gap-4 px-6 pt-2 pb-12 scroll-mt-4 md:-translate-x-[7.5rem]"
          >
            <div
              className="relative rounded-xl overflow-hidden border border-garden-hairline bg-white shadow-sm"
              style={{ height: 'min(72vh, 700px)', aspectRatio: '9 / 16' }}
              onClick={() => { if (mode === 'live' && phase === 'running') liveRef.current?.focus() }}
            >
              <canvas
                ref={canvasRef}
                width={REEL_W}
                height={REEL_H}
                className="w-full h-full block touch-none"
                onPointerDown={onFramePointerDown}
                onPointerMove={onFramePointerMove}
                onPointerUp={onFramePointerUp}
                onPointerCancel={onFramePointerUp}
              />
              {showTake && (
                <video src={take.url} controls playsInline className="absolute inset-0 w-full h-full bg-black" />
              )}
              {/* Shown over the preview only; the recording comes from the canvas */}
              {overlay && <InstagramOverlay />}
              {recording && phase !== 'countdown' && (
                <span className="absolute top-3 left-3 flex items-center gap-1.5 px-2 py-1 rounded-full bg-black/60 text-white text-[11px] font-mono">
                  <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" /> REC
                </span>
              )}
              {/* Invisible input for live typing; the canvas shows what's typed */}
              <textarea
                ref={liveRef}
                aria-label="Live tippen"
                className="absolute inset-0 opacity-0 resize-none cursor-text"
                style={{ pointerEvents: mode === 'live' && phase === 'running' ? 'auto' : 'none' }}
                tabIndex={mode === 'live' && phase === 'running' ? 0 : -1}
                onChange={(e) => {
                  if (phaseRef.current !== 'running') return
                  typed.current = e.target.value
                  solidUntil.current = performance.now() + 450
                }}
                onKeyDown={(e) => {
                  if (phaseRef.current !== 'running' || e.metaKey || e.ctrlKey) return
                  if (e.key === 'Enter') keySound('\n')
                  else if (e.key === 'Backspace' || e.key === 'Delete') keyKind('back')
                  else if (e.key.length === 1) keySound(e.key)
                }}
              />
            </div>
            <video ref={videoRef} muted playsInline autoPlay className="absolute w-px h-px opacity-0 pointer-events-none" />

            <div className="flex items-center gap-2">
              {showTake ? (
                <>
                  <button
                    onClick={discardTake}
                    className="px-4 py-2 rounded-full border border-garden-hairline text-[14px] text-garden-ink hover:border-garden-ink-soft transition-colors"
                  >
                    Verwerfen
                  </button>
                  <button
                    onClick={exportTake}
                    className="px-5 py-2 rounded-full text-white text-[14px]"
                    style={{ background: TEAL }}
                  >
                    ↓ Exportieren
                  </button>
                </>
              ) : busy ? (
                <button
                  onClick={finish}
                  className="px-5 py-2 rounded-full text-white text-[14px]"
                  style={{ background: TEAL }}
                >
                  ■ Stopp
                </button>
              ) : (
                <>
                  <button
                    onClick={() => start(false)}
                    disabled={finishing}
                    className="px-4 py-2 rounded-full border border-garden-hairline text-[14px] text-garden-ink hover:border-garden-ink-soft transition-colors disabled:opacity-50"
                  >
                    Probelauf
                  </button>
                  <button
                    onClick={() => start(true)}
                    disabled={finishing}
                    className="px-5 py-2 rounded-full text-white text-[14px] disabled:opacity-50"
                    style={{ background: TEAL }}
                  >
                    ● Aufnehmen
                  </button>
                </>
              )}
            </div>
            <p className="text-[12px] text-garden-muted text-center max-w-[300px] min-h-[2.5em]">
              {camError || (finishing ? 'Video wird fertiggestellt …' : '') || message || (showTake
                ? 'Schau dir die Aufnahme an. Exportieren speichert sie als Video, Verwerfen löscht sie.'
                : phase === 'pre'
                ? `Vorlauf … ${rollLeft}${mode === 'live' ? ' – dann tippst du los.' : ''}`
                : phase === 'post'
                ? `Nachlauf … ${rollLeft}`
                : busy
                ? (mode === 'live'
                  ? ((reel.post_s ?? 3) > 0 ? 'Tipp einfach los. Stopp oder Esc startet den Nachlauf.' : 'Tipp einfach los. Stopp oder Esc beendet die Aufnahme.')
                  : 'Esc oder Stopp bricht ab.')
                : (mode === 'live'
                  ? 'Nach dem Countdown tippst du selbst. Der Tab muss dabei im Vordergrund bleiben.'
                  : 'Nach dem Countdown tippt die App deinen Text ab und stoppt am Ende von selbst.'))}
            </p>
            <button
              type="button"
              onClick={toggleOverlay}
              className="flex items-center gap-2 text-[12px] text-garden-muted hover:text-garden-ink transition-colors"
              aria-pressed={overlay}
            >
              <span
                className="w-3 h-3 rounded-[3px] border"
                style={{ borderColor: overlay ? '#E6734E' : '#C9C2B4', background: overlay ? 'rgba(230,115,78,0.35)' : 'transparent' }}
              />
              Instagram-Rahmen {overlay ? 'ausblenden' : 'einblenden'}
            </button>
          </section>
      )}

      <NavBar />
    </div>
  )
}
