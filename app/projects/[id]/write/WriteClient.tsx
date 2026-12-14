'use client'

import { useState, useRef, useEffect, useCallback } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { Courier_Prime } from 'next/font/google'
import type { Project, Input } from '@/lib/types'
import { playKey, caretPos } from '@/lib/typewriter'

const typewriterFont = Courier_Prime({ weight: ['400', '700'], subsets: ['latin'], display: 'swap' })
// Line height of the typewriter text (px) — also the height of the guide band
const TW_LINE = 28

// Where the current line sits in typewriter mode (fraction of viewport height)
const TYPEWRITER_LINE = 0.78

function readPref(key: string, fallback: boolean) {
  if (typeof window === 'undefined') return fallback
  try { const v = localStorage.getItem(key); return v === null ? fallback : v === '1' } catch { return fallback }
}
function writePref(key: string, on: boolean) {
  try { localStorage.setItem(key, on ? '1' : '0') } catch { /* private mode */ }
}

interface Props {
  project: Project
  notes: Input[]
}

function isImageNote(content: string) { return content.startsWith('[img]') }
function getImageUrl(content: string) { return content.slice(5) }

function sortByOutline(a: Input, b: Input) {
  const ao = a.outline_order ?? Number.MAX_SAFE_INTEGER
  const bo = b.outline_order ?? Number.MAX_SAFE_INTEGER
  if (ao !== bo) return ao - bo
  return new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
}

export default function WriteClient({ project: initialProject, notes }: Props) {
  const [title, setTitle] = useState(initialProject.title ?? '')
  const [content, setContent] = useState(initialProject.writing_content ?? '')
  const [kernidee, setKernidee] = useState(initialProject.kernidee ?? '')
  const [panelOpen, setPanelOpen] = useState(false)
  const [savingState, setSavingState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [expandedNote, setExpandedNote] = useState<string | null>(null)
  const [notesState, setNotesState] = useState<Input[]>(notes)
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null)
  const [editingNoteField, setEditingNoteField] = useState<'content' | 'transcript'>('content')
  const [editNoteDraft, setEditNoteDraft] = useState('')
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(new Set())

  // ── Typewriter mode ───────────────────────────────────────────
  const [typewriter, setTypewriter] = useState(false)
  // x position (px, within the writing area) of the rider that follows the caret
  const [riderX, setRiderX] = useState<number | null>(null)
  const [keySound, setKeySound] = useState(true)
  const scrollRef = useRef<HTMLDivElement>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)

  // Load saved preferences after mount (localStorage isn't there during SSR)
  useEffect(() => {
    setTypewriter(readPref('ig-typewriter', false))
    setKeySound(readPref('ig-typewriter-sound', true))
  }, [])

  function toggleTypewriter() {
    setTypewriter((on) => { writePref('ig-typewriter', !on); return !on })
  }

  // Entering typewriter mode: roll the paper to the end of the text, so the
  // last line rests on the carriage and you continue right there.
  useEffect(() => {
    if (!typewriter) return
    const id = setTimeout(() => {
      const ta = textRef.current
      if (!ta) return
      ta.focus({ preventScroll: true })
      ta.setSelectionRange(ta.value.length, ta.value.length)
      centerCaret('auto')
    }, 60)
    return () => clearTimeout(id)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typewriter])
  function toggleKeySound() {
    setKeySound((on) => { writePref('ig-typewriter-sound', !on); return !on })
  }

  // Keep the line with the caret at a fixed height — the paper moves, not your eyes.
  const centerCaret = useCallback((behavior: ScrollBehavior = 'auto') => {
    const box = scrollRef.current
    const ta = textRef.current
    if (!box || !ta) return
    const taTop = ta.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop
    const pos = caretPos(ta)
    const y = taTop + pos.top
    setRiderX(ta.getBoundingClientRect().left - box.getBoundingClientRect().left + pos.left)
    box.scrollTo({ top: Math.max(0, y - box.clientHeight * TYPEWRITER_LINE), behavior })
  }, [])

  // Textarea grows with its content so the page (not the field) scrolls
  useEffect(() => {
    const ta = textRef.current
    if (!ta) return
    ta.style.height = 'auto'
    ta.style.height = `${ta.scrollHeight}px`
    if (typewriter && document.activeElement === ta) requestAnimationFrame(() => centerCaret())
  }, [content, typewriter, centerCaret])

  function handleWriteKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (!typewriter) return
    if (e.key === 'Enter') {
      if (keySound) playKey('return')
      requestAnimationFrame(() => centerCaret('smooth'))
      return
    }
    if (!keySound || e.metaKey || e.ctrlKey || e.altKey) return
    if (e.key === 'Backspace' || e.key === 'Delete') playKey('back')
    else if (e.key === ' ') playKey('space')
    else if (e.key.length === 1) playKey('key')
  }

  function handleCaretMove() {
    if (typewriter) requestAnimationFrame(() => centerCaret())
  }

  function toggleSectionCollapse(id: string) {
    setCollapsedSections((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }

  async function saveNoteEdit(note: Input) {
    const field = editingNoteField
    const current = field === 'content' ? note.content : (note.image_transcript ?? '')
    if (editNoteDraft === current) { setEditingNoteId(null); return }

    const payload = field === 'content'
      ? { content: editNoteDraft }
      : { image_transcript: editNoteDraft || null }

    const optimistic: Input = field === 'content'
      ? { ...note, content: editNoteDraft }
      : { ...note, image_transcript: editNoteDraft || null }
    setNotesState((prev) => prev.map((n) => n.id === note.id ? optimistic : n))
    setEditingNoteId(null)
    setEditNoteDraft('')

    const res = await fetch(`/api/inputs/${note.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    if (res.ok) {
      const { input } = await res.json()
      if (input) setNotesState((prev) => prev.map((n) => n.id === note.id ? input : n))
    }
  }

  async function toggleUsed(note: Input) {
    const next = !note.used
    setNotesState((prev) => prev.map((n) => n.id === note.id ? { ...n, used: next } : n))
    await fetch(`/api/inputs/${note.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ used: next }),
    })
  }

  const lastSaved = useRef({
    title: initialProject.title ?? '',
    content: initialProject.writing_content ?? '',
    kernidee: initialProject.kernidee ?? '',
  })
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const save = useCallback(async () => {
    if (
      title === lastSaved.current.title &&
      content === lastSaved.current.content &&
      kernidee === lastSaved.current.kernidee
    ) return

    const snapshot = { title, content, kernidee }
    try {
      await fetch(`/api/projects/${initialProject.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: snapshot.title.trim() || null,
          writing_content: snapshot.content,
          kernidee: snapshot.kernidee.trim() || null,
        }),
      })
      lastSaved.current = { ...snapshot }
    } catch (e) {
      console.error('Autosave failed:', e)
    }
  }, [title, content, kernidee, initialProject.id])

  useEffect(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(save, 1200)
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
    }
  }, [title, content, kernidee, save])

  useEffect(() => {
    const handler = () => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
      save()
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [save])

  async function handleManualSave() {
    if (savingState === 'saving') return
    if (saveTimer.current) clearTimeout(saveTimer.current)
    setSavingState('saving')
    try {
      // Force-save by clearing the snapshot cache so save() fires even if
      // the autosave already wrote the same value.
      lastSaved.current = { title: '__force', content: '__force', kernidee: '__force' }
      await save()
      setSavingState('saved')
      setTimeout(() => setSavingState('idle'), 2000)
    } catch (e) {
      console.error('Manual save failed:', e)
      setSavingState('idle')
    }
  }

  const sortedNotes = [...notesState].filter((n) => n.role === 'user' && n.is_note !== false).sort(sortByOutline)
  const backHref = initialProject.parent_project_id
    ? `/projects/${initialProject.parent_project_id}`
    : `/projects/${initialProject.id}`

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col transition-colors duration-300 bg-white`}
      style={{ minHeight: '100dvh' }}
    >
      <div className="relative z-10 flex-shrink-0 flex items-center justify-between px-4 md:px-6 py-3">
        <Link
          href={backHref}
          className="p-1.5 -ml-1.5 rounded-lg text-garden-muted/50 hover:text-garden-muted hover:bg-garden-bg transition-colors flex items-center gap-1.5"
          title="Zurück"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15 18 9 12 15 6" />
          </svg>
          <span className="text-xs hidden md:inline">Zurück</span>
        </Link>

        <div className={`flex items-center gap-1 ${panelOpen ? 'md:mr-80' : 'md:mr-8'}`}>
          {typewriter && (
            <button
              onClick={toggleKeySound}
              title={keySound ? 'Tippgeräusche aus' : 'Tippgeräusche an'}
              className="p-1.5 rounded-lg text-garden-muted/60 hover:text-garden-ink hover:bg-black/5 transition-colors"
            >
              {keySound ? (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <path d="M15.5 8.5a5 5 0 010 7M19 5a10 10 0 010 14" />
                </svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <line x1="22" y1="9" x2="16" y2="15" /><line x1="16" y1="9" x2="22" y2="15" />
                </svg>
              )}
            </button>
          )}
          <button
            onClick={toggleTypewriter}
            title="Schreibmaschinen-Modus"
            className={`px-3 py-1.5 rounded-full text-xs transition-colors flex items-center gap-1.5 ${
              typewriter
                ? 'bg-garden-ink text-white'
                : 'text-garden-muted hover:text-garden-ink hover:bg-black/5'
            }`}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
              <rect x="2" y="9" width="20" height="11" rx="2" />
              <path d="M6 9V4h12v5M6 13h.01M10 13h.01M14 13h.01M18 13h.01M8 17h8" />
            </svg>
            Schreibmaschine
          </button>
        </div>
      </div>

      <div className="relative flex-1 min-h-0">
        <div
          ref={scrollRef}
          className="absolute inset-0 overflow-y-auto"
          onMouseDown={(e) => {
            // Clicking empty paper in typewriter mode puts you back at the carriage
            if (!typewriter || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return
            e.preventDefault()
            const ta = textRef.current
            if (!ta) return
            ta.focus({ preventScroll: true })
            ta.setSelectionRange(ta.value.length, ta.value.length)
            centerCaret('smooth')
          }}
        >
          <div
            className={`mx-auto px-6 md:px-12 lg:px-16 py-6 md:py-12 lg:py-16 ${typewriter ? 'max-w-3xl' : 'max-w-4xl'}`}
            style={typewriter ? { paddingTop: `${TYPEWRITER_LINE * 100}vh`, paddingBottom: '60vh' } : undefined}
          >
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Titel"
              className={`w-full text-garden-text bg-transparent outline-none placeholder:text-garden-muted-soft/50 mb-10 leading-tight ${
                typewriter ? `${typewriterFont.className} text-xl md:text-2xl tracking-tight` : 'font-display text-3xl md:text-5xl'
              }`}
              style={{ fontWeight: typewriter ? 400 : 500 }}
            />

            <textarea
              ref={textRef}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              onKeyDown={handleWriteKeyDown}
              onClick={handleCaretMove}
              onKeyUp={(e) => { if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End' || e.key.startsWith('Page')) handleCaretMove() }}
              placeholder="Hier schreiben…"
              className={`w-full bg-transparent outline-none resize-none overflow-hidden text-garden-text placeholder:text-garden-muted-soft/40 ${
                typewriter ? typewriterFont.className : 'font-serif text-lg md:text-xl'
              }`}
              style={typewriter
                ? { fontSize: 15, lineHeight: `${TW_LINE}px`, fontWeight: 400, minHeight: `${TW_LINE}px`, color: '#4A4743', caretColor: '#10454B' }
                : { lineHeight: 1.8, minHeight: '70vh', fontWeight: 400 }}
            />
          </div>
        </div>

        {/* Typewriter rail: a metal rail across the page; the current line rests
            on it and a small teal rider travels along with the caret. Below the
            rail the page stays white (it covers the text continuing under it). */}
        {typewriter && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 bg-white"
            style={{ top: `calc(${TYPEWRITER_LINE * 100}% + ${TW_LINE + 4}px)` }}
          >
            <div
              className="relative h-[7px]"
              style={{
                background: 'linear-gradient(#8E8C88, #3E3C39 45%, #1F1E1C 55%, #6E6C68)',
                boxShadow: '0 2px 4px rgba(0,0,0,0.18)',
              }}
            >
              {riderX !== null && (
                <span
                  className="absolute -top-[5px] w-[14px] h-[17px] rounded-[3px] bg-[#10454B] transition-[left] duration-100 ease-out"
                  style={{ left: riderX - 7, boxShadow: '0 1px 2px rgba(0,0,0,0.3)' }}
                >
                  <span className="absolute left-[6px] -top-[6px] w-[2px] h-[6px] bg-[#10454B]" />
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Edge tab — desktop */}
      {!panelOpen && (
        <button
          onClick={() => setPanelOpen(true)}
          className="hidden md:flex fixed right-0 top-1/2 -translate-y-1/2 items-center gap-1 bg-garden-bg border border-r-0 border-garden-border rounded-l-xl py-4 px-2 text-garden-muted/60 hover:text-garden-accent hover:bg-white transition-colors"
          title="Kernidee & Notes"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15 18 9 12 15 6" />
          </svg>
        </button>
      )}

      {/* Mobile panel toggle */}
      {!panelOpen && (
        <button
          onClick={() => setPanelOpen(true)}
          className="md:hidden fixed right-4 bottom-4 bg-garden-surface border border-garden-border rounded-full p-3 shadow-paper-lg text-garden-muted hover:text-garden-accent transition-colors"
          title="Kernidee & Notes"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/>
            <polyline points="14 2 14 8 20 8"/>
          </svg>
        </button>
      )}

      {/* Side panel / bottom sheet */}
      {panelOpen && (
        <>
          <div
            className="md:hidden fixed inset-0 bg-black/20 z-40"
            onClick={() => setPanelOpen(false)}
          />

          <aside className="
            fixed z-50 bg-garden-surface border-garden-border
            md:top-0 md:right-0 md:h-full md:w-80 md:border-l md:shadow-paper-lg
            inset-x-0 bottom-0 max-h-[85vh] rounded-t-2xl border-t shadow-paper-lg
            md:rounded-none md:inset-x-auto
            flex flex-col animate-fade-in
          ">
            <div className="flex-shrink-0 flex items-center justify-between px-4 py-3 border-b border-garden-border">
              <h3 className="text-xs uppercase tracking-widest text-garden-muted font-semibold">
                Referenz
              </h3>
              <button
                onClick={() => setPanelOpen(false)}
                className="p-1 rounded-lg text-garden-muted hover:text-garden-text transition-colors"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <line x1="18" y1="6" x2="6" y2="18"/>
                  <line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">

              {/* Kernidee — always at top, always editable */}
              <div className="px-4 py-4 border-b border-garden-border/60 bg-garden-bg/30">
                <p className="text-[10px] uppercase tracking-widest text-garden-muted-soft font-medium mb-2">
                  Kernidee
                </p>
                <textarea
                  value={kernidee}
                  onChange={(e) => setKernidee(e.target.value)}
                  placeholder="Welcher eine Gedanke trägt diesen Text?"
                  rows={2}
                  className="w-full bg-transparent font-serif text-sm text-garden-text outline-none placeholder:text-garden-muted-soft/60 resize-none leading-relaxed"
                  style={{ fontStyle: kernidee ? 'normal' : 'italic' }}
                />
              </div>

              {/* Outline — sections + indented notes, mirrors ProjectOutline structure */}
              <div className="px-4 py-4">
                <p className="font-mono micro-caps text-garden-accent-deep mb-3">
                  Outline ({sortedNotes.length})
                </p>

                {sortedNotes.length === 0 ? (
                  <p className="text-xs text-garden-muted-soft italic">
                    Keine Notes. Im Projekt anlegen.
                  </p>
                ) : (() => {
                  // Walk sorted list, group notes under preceding sections
                  // Free notes (before first real section) live under virtual 'Offen' section
                  const OFFEN_ID = '__offen__'
                  const hasFreeNotes = sortedNotes.length > 0 && !sortedNotes[0].is_section
                  const offenCollapsed = collapsedSections.has(OFFEN_ID)
                  let currentSectionId: string | null = hasFreeNotes ? OFFEN_ID : null
                  let currentCollapsed = hasFreeNotes ? offenCollapsed : false
                  let sectionCounter = 0
                  let noteCounter = 0
                  return (
                    <ul className="space-y-1.5">
                      {hasFreeNotes && (
                        <li>
                          <button
                            onClick={() => toggleSectionCollapse(OFFEN_ID)}
                            className="w-full flex items-center gap-1.5 border-b border-garden-hairline pb-1.5 pt-2"
                          >
                            <svg
                              width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                              strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"
                              className={`flex-shrink-0 text-garden-muted transition-transform ${offenCollapsed ? '-rotate-90' : ''}`}
                            >
                              <polyline points="6 9 12 15 18 9"/>
                            </svg>
                            <span className="font-mono micro-caps text-garden-muted-soft">Offen</span>
                            <span
                              className="font-display text-garden-muted truncate flex-1 text-left"
                              style={{ fontSize: 13, fontWeight: 400, fontStyle: 'italic' }}
                            >
                              noch nicht zugeordnet
                            </span>
                          </button>
                        </li>
                      )}
                      {sortedNotes.map((item) => {
                        if (item.is_section) {
                          currentSectionId = item.id
                          currentCollapsed = collapsedSections.has(item.id)
                          sectionCounter++
                          return (
                            <li key={item.id} className="pt-2">
                              <button
                                onClick={() => toggleSectionCollapse(item.id)}
                                className="w-full flex items-center gap-1.5 group border-b border-garden-hairline pb-1.5 text-left"
                              >
                                <svg
                                  width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                                  strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"
                                  className={`flex-shrink-0 text-garden-muted transition-transform ${currentCollapsed ? '-rotate-90' : ''}`}
                                >
                                  <polyline points="6 9 12 15 18 9"/>
                                </svg>
                                <span className="font-mono micro-caps tabnums text-garden-muted-soft">
                                  §{String(sectionCounter).padStart(2, '0')}
                                </span>
                                <span
                                  className="font-display text-garden-ink truncate flex-1"
                                  style={{ fontSize: 14, fontWeight: 500, fontStyle: 'italic' }}
                                >
                                  {item.content || (
                                    <span className="text-garden-muted-soft">Unbenannter Abschnitt</span>
                                  )}
                                </span>
                              </button>
                            </li>
                          )
                        }

                        // Note row — hidden if its section is collapsed
                        if (currentSectionId && currentCollapsed) return null

                        noteCounter++
                        const expanded = expandedNote === item.id
                        const isImg = isImageNote(item.content)
                        const isEditing = editingNoteId === item.id
                        const preview = isImg
                          ? (item.image_transcript?.slice(0, 60) ?? 'Screenshot')
                          : item.content.slice(0, 60)
                        const indent = !!currentSectionId
                        return (
                          <li key={item.id} className={indent ? 'ml-4' : ''}>
                            <div className={`rounded-lg border transition-colors ${
                              item.used
                                ? 'bg-garden-accent-soft/40 border-garden-accent/30'
                                : expanded
                                  ? 'bg-garden-bg/60 border-garden-accent/30'
                                  : 'bg-garden-bg/60 border-garden-hairline/50 hover:border-garden-accent/30'
                            }`}>
                              <div className="flex items-stretch">
                                <button
                                  onClick={() => setExpandedNote(expanded ? null : item.id)}
                                  className="flex-1 text-left text-xs px-2.5 py-2 min-w-0"
                                >
                                  <div className="flex items-center gap-1.5 text-garden-text">
                                    <span className="text-[9px] tabular-nums text-garden-muted-soft font-medium flex-shrink-0">
                                      {String(noteCounter).padStart(2, '0')}
                                    </span>
                                    {item.starred && (
                                      <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" className="text-garden-accent flex-shrink-0">
                                        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
                                      </svg>
                                    )}
                                    <span className={`truncate flex-1 ${item.used ? 'text-garden-muted line-through decoration-garden-muted/40' : ''}`}>
                                      {preview}
                                    </span>
                                  </div>
                                </button>
                                <button
                                  onClick={() => toggleUsed(item)}
                                  title={item.used ? 'Als unverwendet markieren' : 'Als verwendet markieren'}
                                  className={`flex-shrink-0 px-2 transition-colors ${
                                    item.used
                                      ? 'text-garden-accent'
                                      : 'text-garden-muted-soft hover:text-garden-accent'
                                  }`}
                                >
                                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
                                    <polyline points="20 6 9 17 4 12"/>
                                  </svg>
                                </button>
                              </div>
                            </div>

                            {expanded && (
                              <div className="mt-1.5 ml-1 pl-2 border-l-2 border-garden-accent/30">
                                {isImg && (
                                  <Image
                                    src={getImageUrl(item.content)}
                                    alt="Note"
                                    width={300}
                                    height={200}
                                    className="w-full rounded-lg object-cover max-h-40 mb-1.5"
                                    unoptimized
                                  />
                                )}

                                {isEditing ? (
                                  <div>
                                    <textarea
                                      autoFocus
                                      value={editNoteDraft}
                                      onChange={(e) => setEditNoteDraft(e.target.value)}
                                      onBlur={() => saveNoteEdit(item)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Escape') { e.preventDefault(); setEditingNoteId(null); setEditNoteDraft('') }
                                        else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); saveNoteEdit(item) }
                                      }}
                                      className="w-full bg-white border border-garden-accent/40 rounded-lg px-2 py-1.5 text-xs text-garden-text leading-relaxed resize-y outline-none focus:ring-2 focus:ring-garden-accent/20"
                                      rows={4}
                                    />
                                    <p className="text-[10px] text-garden-muted-soft mt-1">Cmd+Enter speichern · Esc abbrechen</p>
                                  </div>
                                ) : isImg ? (
                                  item.image_transcript ? (
                                    <p
                                      className="text-xs text-garden-muted leading-relaxed whitespace-pre-wrap break-words cursor-text hover:text-garden-text transition-colors"
                                      onClick={() => {
                                        setEditingNoteId(item.id)
                                        setEditingNoteField('transcript')
                                        setEditNoteDraft(item.image_transcript ?? '')
                                      }}
                                      title="Klick zum Bearbeiten"
                                    >
                                      {item.image_transcript}
                                    </p>
                                  ) : (
                                    <button
                                      onClick={() => {
                                        setEditingNoteId(item.id)
                                        setEditingNoteField('transcript')
                                        setEditNoteDraft('')
                                      }}
                                      className="text-xs text-garden-muted-soft hover:text-garden-accent italic"
                                    >
                                      + Text hinzufügen
                                    </button>
                                  )
                                ) : (
                                  <p
                                    className="text-xs text-garden-text leading-relaxed whitespace-pre-wrap break-words py-1 cursor-text hover:bg-white/40 -mx-1 px-1 rounded transition-colors"
                                    onClick={() => {
                                      setEditingNoteId(item.id)
                                      setEditingNoteField('content')
                                      setEditNoteDraft(item.content)
                                    }}
                                    title="Klick zum Bearbeiten"
                                  >
                                    {item.content}
                                  </p>
                                )}
                              </div>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  )
                })()}
              </div>
            </div>

            {/* Footer — word count + finish action */}
            <div className="flex-shrink-0 border-t border-garden-hairline px-4 py-3 bg-garden-bg/40">
              {/* Word count */}
              {(() => {
                const trimmed = content.trim()
                const words = trimmed === '' ? 0 : trimmed.split(/\s+/).length
                const chars = content.length
                const minutes = Math.max(1, Math.round(words / 220))
                return (
                  <div className="flex items-center justify-between font-mono text-[10px] text-garden-muted-soft mb-3 pb-3 border-b border-garden-hairline-soft">
                    <span><span className="tabnums text-garden-ink">{words}</span> {words === 1 ? 'Wort' : 'Wörter'}</span>
                    <span><span className="tabnums">{chars}</span> Zeichen</span>
                    {words > 0 && (
                      <span><span className="tabnums">~{minutes}</span> min Lesezeit</span>
                    )}
                  </div>
                )
              })()}

              <button
                onClick={handleManualSave}
                disabled={savingState === 'saving'}
                className={`w-full text-xs transition-colors flex items-center justify-center gap-1.5 py-2 rounded-lg disabled:opacity-40 ${
                  savingState === 'saved'
                    ? 'text-garden-accent bg-garden-accent-soft'
                    : 'text-garden-muted hover:text-garden-ink hover:bg-garden-hairline-soft'
                }`}
              >
                {savingState === 'saving' ? (
                  <>
                    <span className="w-3 h-3 border-2 border-garden-muted border-t-transparent rounded-full animate-spin" />
                    Speichere…
                  </>
                ) : savingState === 'saved' ? (
                  <>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12"/>
                    </svg>
                    Gespeichert
                  </>
                ) : (
                  <>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                      <path d="M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2z"/>
                      <polyline points="17 21 17 13 7 13 7 21"/>
                      <polyline points="7 3 7 8 15 8"/>
                    </svg>
                    Speichern
                  </>
                )}
              </button>
            </div>
          </aside>
        </>
      )}
    </div>
  )
}
