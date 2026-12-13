'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Newsreader, Courier_Prime } from 'next/font/google'
import NavBar from '@/components/NavBar'
import Sidebar from '@/components/Sidebar'
import type { Reel } from '@/lib/types'
import { playKey, keySoundBus, keyAudioContext } from '@/lib/typewriter'
import { REEL_W, REEL_H, drawReel, typingDelay, pickMimeType, headerLines } from '@/lib/reelCanvas'

const serifFont = Newsreader({ weight: ['500', '700'], subsets: ['latin'], display: 'swap' })
const monoFont = Courier_Prime({ weight: ['400', '700'], subsets: ['latin'], display: 'swap' })

type Mode = 'play' | 'live'
type Phase = 'idle' | 'countdown' | 'running'

const TEAL = '#10454B'

function todayLabel() {
  return new Date().toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })
}

function pad3(n: number) {
  return String(n).padStart(3, '0')
}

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

  const reel = reels.find((r) => r.id === selectedId) ?? null
  const busy = phase !== 'idle'
  const hasReel = !!reel // the preview canvas only exists once a reel is selected

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const liveRef = useRef<HTMLTextAreaElement>(null)
  const camStream = useRef<MediaStream | null>(null)
  const reelRef = useRef<Reel | null>(reel)
  const phaseRef = useRef<Phase>('idle')
  const typed = useRef('')
  const countdown = useRef<number | null>(null)
  const solidUntil = useRef(0)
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
  }, [])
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
      body: JSON.stringify({ date_label: todayLabel() }),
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
      ?.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      .then((s) => {
        if (cancelled) { s.getTracks().forEach((t) => t.stop()); return }
        camStream.current = s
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
          family: r.font === 'mono' ? monoFont.style.fontFamily : serifFont.style.fontFamily,
          mono: r.font === 'mono',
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
      document.fonts.load(`500 44px ${serifFont.style.fontFamily}`),
      document.fonts.load(`700 44px ${serifFont.style.fontFamily}`),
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
    if (!reelRef.current?.key_sound) return
    playKey(ch === '\n' ? 'return' : ch === ' ' ? 'space' : 'key')
  }

  async function prepareRecorder(r: Reel): Promise<boolean> {
    const canvas = canvasRef.current
    if (!canvas || typeof MediaRecorder === 'undefined') {
      setMessage('Dieser Browser kann nicht aufnehmen. Bitte Chrome oder Edge nutzen.')
      return false
    }
    const stream = canvas.captureStream(30)
    const ac = keyAudioContext()
    if (ac && (r.key_sound || r.mic)) {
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
    const { mime, ext } = pickMimeType()
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 8_000_000 } : { videoBitsPerSecond: 8_000_000 })
    const chunks: Blob[] = []
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
    rec.onstop = () => {
      const blob = new Blob(chunks, { type: mime || 'video/webm' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `reel-${pad3(r.number)}.${ext}`
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
      stream.getTracks().forEach((t) => { if (t.kind === 'video') t.stop() })
      setMessage(ext === 'mp4'
        ? `Gespeichert als reel-${pad3(r.number)}.mp4`
        : `Gespeichert als reel-${pad3(r.number)}.webm. In CapCut oder Edits öffnen und als MP4 exportieren.`)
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
    if (!r || busy) return
    if (mode === 'play' && !r.content.trim()) {
      setMessage('Schreib zuerst den Text, den die App abtippen soll.')
      return
    }
    setMessage('')
    flush()
    if (record && !(await prepareRecorder(r))) return

    typed.current = ''
    if (liveRef.current) liveRef.current.value = ''
    setRecording(record)
    setPhase('countdown')
    ;[3, 2, 1].forEach((n, i) => later(() => { countdown.current = n }, i * 800))
    later(() => {
      countdown.current = null
      setPhase('running')
      if (record) recorder.current?.start(1000)
      if (mode === 'live') {
        liveRef.current?.focus()
        return
      }
      // Playback: type the prepared text with a human rhythm
      const text = r.content
      let i = 0
      let prev = '\n'
      const step = () => {
        if (i >= text.length) {
          later(() => stop(), 1800)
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
        }, i === 0 ? 400 : typingDelay(ch, prev, r.speed))
      }
      step()
    }, 2400)
  }

  function stop() {
    timers.current.forEach((t) => window.clearTimeout(t))
    timers.current = []
    countdown.current = null
    const r = reelRef.current
    const rec = recorder.current
    if (rec && rec.state !== 'inactive') {
      rec.stop()
      if (r) update({ status: 'recorded', recorded_at: new Date().toISOString() }, r.id)
    }
    recorder.current = null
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
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); stop() } }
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

      <main className="px-6 md:px-12 py-8 grid gap-8 lg:grid-cols-[170px_minmax(0,1fr)_auto] items-start">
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
                  {r.title || (r.status === 'recorded' ? 'aufgenommen' : 'Entwurf')}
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
          <section className="space-y-6 min-w-0">
            <div className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_90px] gap-3">
              <label className="block">
                <span className="font-mono micro-caps text-garden-muted-soft">Ort</span>
                <input className={inputCls} disabled={busy} value={reel.place} onChange={(e) => update({ place: e.target.value })} placeholder="Köln" />
              </label>
              <label className="block">
                <span className="font-mono micro-caps text-garden-muted-soft">Datum</span>
                <input className={inputCls} disabled={busy} value={reel.date_label} onChange={(e) => update({ date_label: e.target.value })} />
              </label>
              <label className="block col-span-2 sm:col-span-1">
                <span className="font-mono micro-caps text-garden-muted-soft">Nr.</span>
                <input
                  className={inputCls}
                  disabled={busy}
                  type="number"
                  min={1}
                  value={reel.number}
                  onChange={(e) => update({ number: Math.max(1, parseInt(e.target.value) || 1) })}
                />
              </label>
            </div>
            <label className="block">
              <span className="font-mono micro-caps text-garden-muted-soft">Titel</span>
              <input className={inputCls} disabled={busy} value={reel.title} onChange={(e) => update({ title: e.target.value })} placeholder="Fast ein Lächeln" />
            </label>
            <label className="block">
              <span className="font-mono micro-caps text-garden-muted-soft">
                {mode === 'play' ? 'Text, den die App abtippt' : 'Vorlage (nur für dich, nicht im Video)'}
              </span>
              <textarea
                className={`${inputCls} font-display text-[17px] leading-relaxed min-h-[220px] resize-y`}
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
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-[14px] text-garden-ink-soft">Schrift</span>
                <Seg value={reel.font} disabled={busy} onChange={(v) => update({ font: v })} options={[['serif', 'Serif'], ['mono', 'Schreibmaschine']]} />
              </div>
              {mode === 'play' && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-[14px] text-garden-ink-soft">Tempo</span>
                  <Seg value={reel.speed} disabled={busy} onChange={(v) => update({ speed: v })} options={[['slow', 'Ruhig'], ['natural', 'Natürlich'], ['fast', 'Zügig']]} />
                </div>
              )}
              <div className="divide-y divide-garden-hairline-soft">
                <Toggle label="Kamera" on={reel.camera} disabled={busy} onChange={(v) => update({ camera: v })} />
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

        {/* Preview + recording */}
        {reel && (
          <section className="flex flex-col items-center gap-4 lg:sticky lg:top-8">
            <div
              className="relative rounded-xl overflow-hidden border border-garden-hairline bg-white shadow-sm"
              style={{ height: 'min(72vh, 700px)', aspectRatio: '9 / 16' }}
              onClick={() => { if (mode === 'live' && phase === 'running') liveRef.current?.focus() }}
            >
              <canvas ref={canvasRef} width={REEL_W} height={REEL_H} className="w-full h-full block" />
              {recording && phase === 'running' && (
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
                  else if (e.key === 'Backspace' || e.key === 'Delete') { if (reelRef.current?.key_sound) playKey('back') }
                  else if (e.key.length === 1) keySound(e.key)
                }}
              />
            </div>
            <video ref={videoRef} muted playsInline autoPlay className="absolute w-px h-px opacity-0 pointer-events-none" />

            <div className="flex items-center gap-2">
              {busy ? (
                <button
                  onClick={stop}
                  className="px-5 py-2 rounded-full text-white text-[14px]"
                  style={{ background: TEAL }}
                >
                  ■ Stopp
                </button>
              ) : (
                <>
                  <button
                    onClick={() => start(false)}
                    className="px-4 py-2 rounded-full border border-garden-hairline text-[14px] text-garden-ink hover:border-garden-ink-soft transition-colors"
                  >
                    Probelauf
                  </button>
                  <button
                    onClick={() => start(true)}
                    className="px-5 py-2 rounded-full text-white text-[14px]"
                    style={{ background: TEAL }}
                  >
                    ● Aufnehmen
                  </button>
                </>
              )}
            </div>
            <p className="text-[12px] text-garden-muted text-center max-w-[300px] min-h-[2.5em]">
              {camError || message || (busy
                ? (mode === 'live' ? 'Tipp einfach los. Esc oder Stopp beendet die Aufnahme.' : 'Esc oder Stopp bricht ab.')
                : (mode === 'live'
                  ? 'Nach dem Countdown tippst du selbst. Der Tab muss dabei im Vordergrund bleiben.'
                  : 'Nach dem Countdown tippt die App deinen Text ab und stoppt am Ende von selbst.'))}
            </p>
          </section>
        )}
      </main>

      <NavBar />
    </div>
  )
}
