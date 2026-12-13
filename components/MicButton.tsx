'use client'

import { useEffect, useRef, useState } from 'react'

// Dictation button (browser speech recognition, de-DE). Calls onText with
// the final transcript when you stop; the caller decides where it goes.

interface SpeechRec {
  lang: string
  continuous: boolean
  interimResults: boolean
  start: () => void
  stop: () => void
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onend: (() => void) | null
  onerror: ((e: { error: string }) => void) | null
}

function getRecognizer(): SpeechRec | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec }
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition
  return Ctor ? new Ctor() : null
}

interface Props {
  onText: (text: string) => void
  // Live preview while speaking (optional)
  onInterim?: (text: string) => void
  className?: string
}

export default function MicButton({ onText, onInterim, className = '' }: Props) {
  const [listening, setListening] = useState(false)
  const recRef = useRef<SpeechRec | null>(null)
  const finalRef = useRef('')

  useEffect(() => () => recRef.current?.stop(), [])

  function toggle() {
    if (listening) { recRef.current?.stop(); return }
    const rec = getRecognizer()
    if (!rec) { alert('Spracheingabe geht in diesem Browser nicht — bitte Chrome, Edge oder Safari nutzen.'); return }
    rec.lang = 'de-DE'
    rec.continuous = true
    rec.interimResults = true
    finalRef.current = ''
    rec.onresult = (e) => {
      let fin = ''
      let interim = ''
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i]
        if (r.isFinal) fin += r[0].transcript
        else interim += r[0].transcript
      }
      finalRef.current = fin
      onInterim?.((fin + interim).trim())
    }
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') alert('Mikrofon ist blockiert — bitte im Browser erlauben.')
    }
    rec.onend = () => {
      setListening(false)
      recRef.current = null
      onInterim?.('')
      const text = finalRef.current.trim()
      if (text) onText(text)
    }
    recRef.current = rec
    setListening(true)
    rec.start()
  }

  return (
    <button
      type="button"
      onClick={toggle}
      title={listening ? 'Aufnahme beenden' : 'Einsprechen'}
      className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors flex-shrink-0 ${
        listening
          ? 'bg-garden-accent text-white animate-pulse'
          : 'text-garden-muted hover:text-garden-accent hover:bg-garden-accent-soft'
      } ${className}`}
    >
      {listening ? (
        <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="5" width="14" height="14" rx="2" /></svg>
      ) : (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5 11a7 7 0 0014 0M12 18v3" />
        </svg>
      )}
    </button>
  )
}
