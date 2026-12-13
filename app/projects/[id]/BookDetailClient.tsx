'use client'

import { useState, useRef, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  DndContext,
  closestCenter,
  PointerSensor,
  TouchSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { restrictToVerticalAxis } from '@dnd-kit/modifiers'
import NavBar from '@/components/NavBar'
import MicButton from '@/components/MicButton'
import type { Project, Input as InputRow } from '@/lib/types'

interface Props {
  book: Project
  initialChapters: Project[]
  initialBookNotes: InputRow[]
}

// ── Progress state ────────────────────────────────────────────────
type ChapterState = 'not_started' | 'in_progress' | 'done'
function chapterState(c: Project): ChapterState {
  if (c.status === 'done') return 'done'
  if (c.writing_content?.trim() || c.outline?.trim() || c.kernidee?.trim()) return 'in_progress'
  return 'not_started'
}

function StateDot({ state }: { state: ChapterState }) {
  const label = state === 'done' ? 'Fertig' : state === 'in_progress' ? 'In Arbeit' : 'Noch nicht begonnen'
  if (state === 'done') {
    return <span title={label} className="w-2 h-2 rounded-full bg-garden-accent flex-shrink-0" />
  }
  if (state === 'in_progress') {
    return (
      <span title={label} className="w-2 h-2 rounded-full border border-garden-accent flex-shrink-0 relative">
        <span className="absolute inset-0 m-auto w-1 h-1 rounded-full bg-garden-accent" />
      </span>
    )
  }
  return <span title={label} className="w-2 h-2 rounded-full border border-garden-muted-soft flex-shrink-0" />
}

// ── Sortable chapter row with inline-editable function ────────────
interface SortableChapterProps {
  chapter: Project
  index: number
  basePath: string
  onFunctionSaved: (id: string, fn: string | null) => void
}

function SortableChapter({ chapter, index, basePath, onFunctionSaved }: SortableChapterProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: chapter.id })
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  }

  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(chapter.chapter_function ?? '')
  const taRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => { setDraft(chapter.chapter_function ?? '') }, [chapter.chapter_function])

  async function saveFunction() {
    setEditing(false)
    const next = draft.trim() || null
    if (next === (chapter.chapter_function ?? null)) return
    onFunctionSaved(chapter.id, next)
    await fetch(`/api/projects/${chapter.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chapter_function: next }),
    })
  }

  const state = chapterState(chapter)

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="group flex items-stretch gap-2 py-3"
      // Hairline between chapters
    >
      {/* Drag handle */}
      <button
        {...attributes}
        {...listeners}
        className="flex-shrink-0 px-1 text-garden-muted-soft/60 hover:text-garden-muted cursor-grab active:cursor-grabbing touch-none opacity-0 group-hover:opacity-100 transition-opacity"
        title="Ziehen zum Sortieren"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
          <circle cx="9" cy="6" r="1.3"/><circle cx="15" cy="6" r="1.3"/>
          <circle cx="9" cy="12" r="1.3"/><circle cx="15" cy="12" r="1.3"/>
          <circle cx="9" cy="18" r="1.3"/><circle cx="15" cy="18" r="1.3"/>
        </svg>
      </button>

      <div className="flex items-center pt-1.5 flex-shrink-0">
        <StateDot state={state} />
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-2">
          <span className="font-mono micro-caps text-garden-muted-soft tabnums">
            {String(index + 1).padStart(2, '0')}
          </span>
          <Link
            href={`${basePath}/${chapter.id}`}
            className="font-display text-garden-ink hover:text-garden-accent transition-colors truncate"
            style={{ fontSize: 17, fontWeight: 500, lineHeight: 1.3 }}
          >
            {chapter.title || 'Unbenanntes Kapitel'}
          </Link>
        </div>

        {editing ? (
          <textarea
            ref={taRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={saveFunction}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); saveFunction() }
              if (e.key === 'Escape') { setDraft(chapter.chapter_function ?? ''); setEditing(false) }
            }}
            autoFocus
            rows={1}
            placeholder="Welche Funktion erfüllt dieses Kapitel im Buch?"
            className="w-full mt-1 bg-transparent resize-none outline-none font-display italic text-garden-muted text-[13px] leading-relaxed placeholder:text-garden-muted-soft/70"
          />
        ) : (
          <button
            onClick={() => setEditing(true)}
            className="block w-full text-left mt-1 font-display italic text-[13px] leading-relaxed transition-colors hover:text-garden-ink"
            style={{ color: chapter.chapter_function ? '#5C5650' : '#B8B2A6' }}
          >
            {chapter.chapter_function || 'Funktion festlegen — was tut dieses Kapitel?'}
          </button>
        )}
      </div>
    </div>
  )
}

// ── Chapter picker modal (for Book Dump → Chapter assignment) ────
interface PickerProps {
  chapters: Project[]
  onPick: (chapterId: string) => void
  onClose: () => void
}
function ChapterPicker({ chapters, onPick, onClose }: PickerProps) {
  return (
    <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4 animate-fade-in" onClick={onClose}>
      <div
        className="w-full max-w-md bg-garden-surface rounded-2xl border border-garden-hairline shadow-paper-lg overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-garden-hairline">
          <h3 className="font-display text-garden-ink" style={{ fontSize: 17, fontWeight: 500 }}>Welchem Kapitel zuordnen?</h3>
          <p className="font-mono micro-caps text-garden-muted-soft mt-1">Die Notiz wandert dort hin.</p>
        </div>
        {chapters.length === 0 ? (
          <div className="px-5 py-8 text-center">
            <p className="font-display italic text-garden-muted">Noch keine Kapitel.</p>
          </div>
        ) : (
          <div className="max-h-80 overflow-y-auto py-1">
            {chapters.map((c, i) => (
              <button
                key={c.id}
                onClick={() => onPick(c.id)}
                className="w-full flex items-center gap-3 px-5 py-3 hover:bg-garden-hairline-soft/40 transition-colors text-left"
              >
                <span className="font-mono micro-caps text-garden-muted-soft tabnums flex-shrink-0">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <StateDot state={chapterState(c)} />
                <span className="font-display text-garden-ink truncate" style={{ fontSize: 15 }}>
                  {c.title || 'Unbenanntes Kapitel'}
                </span>
              </button>
            ))}
          </div>
        )}
        <div className="px-5 py-3 border-t border-garden-hairline flex justify-end">
          <button onClick={onClose} className="font-mono micro-caps text-garden-muted hover:text-garden-ink transition-colors">
            Abbrechen
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Main component ───────────────────────────────────────────────
// Same two-column frame as the chapter page: left Kernthese + Zielleser +
// Book Dump, right the chapters.
export default function BookDetailClient({ book: initialBook, initialChapters, initialBookNotes }: Props) {
  const [book, setBook] = useState<Project>(initialBook)
  const [chapters, setChapters] = useState<Project[]>(initialChapters)
  const [bookNotes, setBookNotes] = useState<InputRow[]>(initialBookNotes)
  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState(book.title ?? '')
  const [kernideeDraft, setKernideeDraft] = useState(book.kernidee ?? '')
  const [zielleserDraft, setZielleserDraft] = useState(book.zielleser ?? '')
  const [noteDraft, setNoteDraft] = useState('')
  const [dictating, setDictating] = useState('')
  const [submittingNote, setSubmittingNote] = useState(false)
  const [pickingFor, setPickingFor] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [completing, setCompleting] = useState(false)
  const titleRef = useRef<HTMLInputElement>(null)
  const noteRef = useRef<HTMLTextAreaElement>(null)
  const router = useRouter()

  // Genre-aware framing — same machinery, fiction-tuned labels.
  const isFiction = book.genre === 'fiction'
  const kindLabel = isFiction ? 'Roman' : 'Buch'
  const backHref = isFiction ? '/fiction' : '/projects'
  const kernLabel = isFiction ? 'Prämisse' : 'Kernthese'
  const kernPlaceholder = isFiction
    ? 'Worum geht es — in einem Satz?'
    : 'Wofür steht dieses Buch — in einem Satz?'
  const audienceLabel = isFiction ? 'Ton & Genre' : 'Zielleser'
  const audiencePlaceholder = isFiction
    ? 'Wie soll es sich anfühlen? Genre, Stimmung.'
    : 'Wer soll das lesen — in einem Satz?'

  // Debounced auto-save for the two header free-text fields
  function useDebouncedSave(value: string, original: string | null, field: keyof Project) {
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    useEffect(() => {
      if (value === (original ?? '')) return
      if (timerRef.current) clearTimeout(timerRef.current)
      timerRef.current = setTimeout(async () => {
        const next = value.trim() || null
        await fetch(`/api/projects/${book.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ [field]: next }),
        })
        setBook((b) => ({ ...b, [field]: next } as Project))
      }, 800)
      return () => { if (timerRef.current) clearTimeout(timerRef.current) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [value])
  }
  useDebouncedSave(kernideeDraft, book.kernidee, 'kernidee')
  useDebouncedSave(zielleserDraft, book.zielleser ?? null, 'zielleser')

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const total = chapters.length
  const doneCount = chapters.filter((c) => chapterState(c) === 'done').length
  const inProgressCount = chapters.filter((c) => chapterState(c) === 'in_progress').length
  const allDone = total > 0 && doneCount === total

  async function saveTitle() {
    setEditingTitle(false)
    const trimmed = titleDraft.trim() || null
    if (trimmed === book.title) return
    setBook((b) => ({ ...b, title: trimmed }))
    await fetch(`/api/projects/${book.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: trimmed }),
    })
  }

  async function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIndex = chapters.findIndex((c) => c.id === active.id)
    const newIndex = chapters.findIndex((c) => c.id === over.id)
    if (oldIndex < 0 || newIndex < 0) return
    const reordered = arrayMove(chapters, oldIndex, newIndex)
    setChapters(reordered.map((c, i) => ({ ...c, chapter_order: i })))
    await fetch(`/api/projects/${book.id}/reorder-chapters`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ordered_ids: reordered.map((c) => c.id) }),
    })
  }

  async function addChapter() {
    if (creating) return
    setCreating(true)
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'single',
          parent_project_id: book.id,
          title: `Kapitel ${chapters.length + 1}`,
          genre: book.genre ?? 'nonfiction', // chapters inherit the novel's genre
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.project?.id) {
        alert(`Kapitel anlegen fehlgeschlagen: ${data?.error ?? res.status}`)
        return
      }
      // Don't navigate away — append to list so user keeps planning context
      setChapters((prev) => [...prev, data.project])
    } catch (err) {
      alert(`Netzwerkfehler: ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setCreating(false)
    }
  }

  async function handleDelete() {
    if (!window.confirm(`${kindLabel} löschen? Alle Kapitel werden mit gelöscht. Das kann nicht rückgängig gemacht werden.`)) return
    const res = await fetch(`/api/projects/${book.id}`, { method: 'DELETE' })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      alert(`Löschen fehlgeschlagen: ${data.error ?? res.status}`)
      return
    }
    router.push(backHref)
  }

  // Finishing moves the book to Kompost — no file download.
  async function handleMarkDone() {
    if (completing) return
    const question = allDone
      ? `${kindLabel} als fertig markieren? Es wird in den Kompost verschoben.`
      : `Erst ${doneCount} von ${total} Kapiteln sind fertig. Trotzdem abschließen und in den Kompost verschieben?`
    if (!window.confirm(question)) return
    setCompleting(true)
    try {
      const patchRes = await fetch(`/api/projects/${book.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'done', completed_at: new Date().toISOString() }),
      })
      if (!patchRes.ok) {
        const data = await patchRes.json().catch(() => ({}))
        alert(`Status-Update fehlgeschlagen: ${data.error ?? patchRes.status}`)
        setCompleting(false)
        return
      }
      router.push('/done')
    } catch (err) {
      alert(`Netzwerkfehler: ${err instanceof Error ? err.message : String(err)}`)
      setCompleting(false)
    }
  }

  // ── Book Dump actions ─────────────────────────────────────────
  async function saveBookNote(content: string) {
    const trimmed = content.trim()
    if (!trimmed || submittingNote) return
    setSubmittingNote(true)
    try {
      const res = await fetch(`/api/projects/${book.id}/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: trimmed, is_section: false }),
      })
      if (res.ok) {
        const { input } = await res.json()
        setBookNotes((prev) => [input, ...prev])
        setNoteDraft('')
        noteRef.current?.focus()
      }
    } finally {
      setSubmittingNote(false)
    }
  }

  async function addBookNote(e?: React.FormEvent) {
    e?.preventDefault()
    await saveBookNote(noteDraft)
  }

  // Dictation: spoken text joins whatever is already typed and is saved right away.
  function handleDictated(text: string) {
    void saveBookNote(noteDraft.trim() ? `${noteDraft.trim()} ${text}` : text)
  }

  async function deleteNote(id: string) {
    setBookNotes((prev) => prev.filter((n) => n.id !== id))
    await fetch(`/api/inputs/${id}`, { method: 'DELETE' })
  }

  async function assignNote(noteId: string, chapterId: string) {
    setPickingFor(null)
    setBookNotes((prev) => prev.filter((n) => n.id !== noteId))
    await fetch(`/api/inputs/${noteId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project_id: chapterId }),
    })
  }

  function handleFunctionSavedLocal(id: string, fn: string | null) {
    setChapters((prev) => prev.map((c) => c.id === id ? { ...c, chapter_function: fn } : c))
  }

  return (
    <div className="flex flex-col bg-garden-bg" style={{ height: '100dvh', paddingBottom: '56px' }}>

      {/* ── Header (same frame as the chapter page) ── */}
      <header className="flex-shrink-0 bg-garden-surface border-b border-garden-border px-4 md:px-6 py-3 md:py-3.5 flex items-center gap-3">
        <Link
          href={backHref}
          className="p-1.5 -ml-1.5 rounded-lg hover:bg-garden-border/40 text-garden-muted transition-colors"
          title={isFiction ? 'Zurück zu Romanen' : 'Zurück zu Projekten'}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15 18 9 12 15 6" />
          </svg>
        </Link>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 mb-0.5 min-w-0">
            <span className="text-[9px] uppercase tracking-widest text-garden-seed font-semibold flex-shrink-0">
              {kindLabel}
            </span>
          </div>
          {editingTitle ? (
            <input
              ref={titleRef}
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={saveTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') saveTitle()
                if (e.key === 'Escape') { setTitleDraft(book.title ?? ''); setEditingTitle(false) }
              }}
              className="w-full bg-transparent font-display text-base md:text-xl text-garden-text outline-none border-b border-garden-accent"
              placeholder={isFiction ? 'Romantitel hinzufügen…' : 'Buchtitel hinzufügen…'}
              autoFocus
            />
          ) : (
            <button
              onClick={() => { setEditingTitle(true); setTimeout(() => titleRef.current?.select(), 10) }}
              className="font-display text-base md:text-xl text-garden-text hover:text-garden-accent transition-colors truncate block max-w-full text-left"
              style={{ fontWeight: 500 }}
            >
              {book.title || (isFiction ? 'Unbenannter Roman' : 'Unbenanntes Buch')}
            </button>
          )}
          <div className="font-mono micro-caps text-garden-muted-soft mt-1 flex items-center gap-2 flex-wrap tabnums">
            <span>{total} Kapitel</span>
            {total > 0 && <><span>·</span><span>{doneCount} fertig</span></>}
            {inProgressCount > 0 && <><span>·</span><span>{inProgressCount} in Arbeit</span></>}
          </div>
        </div>

        <div className="relative">
          <button
            onClick={() => setMenuOpen((v) => !v)}
            className="p-1.5 rounded-lg text-garden-muted/60 hover:text-garden-text hover:bg-garden-bg transition-colors"
            title="Weitere Aktionen"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
              <circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/>
            </svg>
          </button>
          {menuOpen && (
            <>
              <div className="fixed inset-0 z-20" onClick={() => setMenuOpen(false)} />
              <div className="absolute top-full right-0 mt-1 z-30 bg-garden-surface border border-garden-border rounded-xl shadow-paper-lg overflow-hidden min-w-52 animate-fade-in">
                <button
                  onClick={() => { setMenuOpen(false); handleMarkDone() }}
                  disabled={completing || book.status === 'done'}
                  className="w-full flex items-center gap-2.5 px-4 py-3 text-sm text-garden-seed hover:bg-garden-seed-light transition-colors text-left disabled:opacity-40"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12"/>
                  </svg>
                  Als fertig markieren
                </button>
                <div className="h-px bg-garden-border/60" />
                <button
                  onClick={() => { setMenuOpen(false); handleDelete() }}
                  className="w-full flex items-center gap-2.5 px-4 py-3 text-sm text-garden-danger hover:bg-garden-danger-light transition-colors text-left"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="3 6 5 6 21 6"/>
                    <path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/>
                    <path d="M10 11v6M14 11v6M9 6V4h6v2"/>
                  </svg>
                  {kindLabel} löschen
                </button>
              </div>
            </>
          )}
        </div>
      </header>

      {/* ── Main: two columns — left Kernthese/Zielleser/Book Dump, right Kapitel ── */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-y-auto md:overflow-hidden max-w-6xl w-full mx-auto">

        {/* LEFT */}
        <div className="flex-shrink-0 flex flex-col md:w-2/5 md:min-h-0 md:overflow-y-auto md:border-r border-garden-hairline bg-garden-surface/40">
          <div className="flex-shrink-0 px-4 md:px-6 pt-4 pb-4 border-b border-garden-hairline">
            <p className="font-mono micro-caps text-garden-accent mb-1">{kernLabel}</p>
            <textarea
              value={kernideeDraft}
              onChange={(e) => setKernideeDraft(e.target.value)}
              placeholder={kernPlaceholder}
              rows={2}
              className="w-full bg-transparent font-display text-garden-ink outline-none placeholder:text-garden-muted-soft/60 resize-none leading-relaxed"
              style={{ fontSize: 15, fontStyle: 'italic', fontWeight: 400 }}
            />
          </div>

          <div className="flex-shrink-0 px-4 md:px-6 pt-4 pb-4 border-b border-garden-hairline">
            <p className="font-mono micro-caps text-garden-muted-soft mb-1">{audienceLabel}</p>
            <textarea
              value={zielleserDraft}
              onChange={(e) => setZielleserDraft(e.target.value)}
              placeholder={audiencePlaceholder}
              rows={1}
              className="w-full bg-transparent font-display text-garden-ink outline-none placeholder:text-garden-muted-soft/60 resize-none leading-relaxed"
              style={{ fontSize: 15, fontStyle: 'italic', fontWeight: 400 }}
            />
          </div>

          {/* Book Dump */}
          <div className="flex flex-col md:flex-1 md:min-h-0 px-4 md:px-6 pt-4 pb-4">
            <div className="flex items-center justify-between mb-2 flex-shrink-0">
              <p className="font-mono micro-caps text-garden-accent">Book Dump</p>
              <MicButton onText={handleDictated} onInterim={setDictating} />
            </div>

            <form onSubmit={addBookNote} className="flex-shrink-0 pb-3 mb-1 border-b border-garden-hairline">
              <textarea
                ref={noteRef}
                value={dictating ? `${noteDraft ? noteDraft + ' ' : ''}${dictating} …` : noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); addBookNote() }
                }}
                placeholder="Gedanken zum Buch — ↵ speichert."
                rows={2}
                readOnly={!!dictating}
                disabled={submittingNote}
                className="w-full bg-transparent resize-none outline-none text-garden-ink placeholder:text-garden-muted-soft/60 font-serif leading-relaxed"
                style={{ fontSize: 15 }}
              />
            </form>

            <div className="md:flex-1 md:min-h-0 md:overflow-y-auto">
              {bookNotes.map((note, i) => (
                <div
                  key={note.id}
                  className="group py-3 flex items-start gap-3 animate-fade-in"
                  style={{ borderTop: i === 0 ? 'none' : '1px solid #F0EBE0' }}
                >
                  <p
                    className="flex-1 min-w-0 font-serif text-garden-ink whitespace-pre-wrap leading-relaxed"
                    style={{ fontSize: 15 }}
                  >
                    {note.content}
                  </p>
                  <div className="flex-shrink-0 flex items-center gap-3 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={() => setPickingFor(note.id)}
                      className="font-mono micro-caps text-garden-accent hover:text-garden-accent-deep transition-colors"
                      title="Notiz einem Kapitel zuordnen"
                    >
                      → Kapitel
                    </button>
                    <button
                      onClick={() => deleteNote(note.id)}
                      className="font-mono micro-caps text-garden-muted hover:text-garden-accent transition-colors"
                    >
                      Löschen
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT: Kapitel */}
        <div className="flex flex-col flex-1 md:min-h-0 min-h-[60vh]">
          <div className="flex-shrink-0 px-4 md:px-6 py-2.5 border-b border-garden-hairline-soft bg-garden-surface/60 flex items-center gap-2">
            <p className="font-mono micro-caps text-garden-accent">Kapitel</p>
            <button
              onClick={addChapter}
              disabled={creating}
              title="Kapitel anlegen"
              className="p-0.5 rounded text-garden-muted-soft hover:text-garden-accent hover:bg-garden-accent-soft transition-colors disabled:opacity-40"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="5" x2="12" y2="19"/>
                <line x1="5" y1="12" x2="19" y2="12"/>
              </svg>
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto px-4 md:px-8 py-2">
            {chapters.length === 0 ? (
              <div className="py-10">
                <p className="font-display italic text-garden-muted mb-2">Noch keine Kapitel.</p>
                <button
                  onClick={addChapter}
                  disabled={creating}
                  className="font-mono micro-caps text-garden-accent hover:text-garden-accent-deep transition-colors"
                >
                  Erstes Kapitel anlegen →
                </button>
              </div>
            ) : (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                modifiers={[restrictToVerticalAxis]}
                onDragEnd={handleDragEnd}
              >
                <SortableContext items={chapters.map((c) => c.id)} strategy={verticalListSortingStrategy}>
                  <div className="divide-y divide-garden-hairline-soft max-w-2xl">
                    {chapters.map((chapter, i) => (
                      <SortableChapter
                        key={chapter.id}
                        chapter={chapter}
                        index={i}
                        basePath={backHref}
                        onFunctionSaved={handleFunctionSavedLocal}
                      />
                    ))}
                  </div>
                </SortableContext>
              </DndContext>
            )}
          </div>
        </div>
      </div>

      {/* Chapter picker for assigning a book note */}
      {pickingFor && (
        <ChapterPicker
          chapters={chapters}
          onPick={(chapterId) => assignNote(pickingFor, chapterId)}
          onClose={() => setPickingFor(null)}
        />
      )}

      <NavBar />
    </div>
  )
}
