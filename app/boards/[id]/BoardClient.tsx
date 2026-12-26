'use client'

import Link from 'next/link'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import NavBar from '@/components/NavBar'
import Sidebar from '@/components/Sidebar'
import type { Board, BoardItem, BoardItemData, BoardItemKind } from '@/lib/types'
import { uploadBoardImage } from '@/lib/boardImage'

// A free canvas. Items sit at x/y in board coordinates; the view maps them to
// the screen as screen = board * zoom + (view.x, view.y).

type View = { x: number; y: number; zoom: number }
type Init = Pick<BoardItem, 'x' | 'y' | 'w' | 'h'> & { data: BoardItemData }
type Snapshot = BoardItem[]

const ZOOM_MIN = 0.1
const ZOOM_MAX = 3
const HEADING_PX = { s: 22, m: 34, l: 52 } as const
const DEFAULT_PALETTE = ['#1B1A17', '#E6734E', '#10454B', '#D9D3C6', '#FAF8F4']
const SWATCH = 64
const SWATCH_GAP = 10
const ACCENT = '#E6734E'
const HISTORY_MAX = 100

const clampZoom = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z))
const isText = (k: BoardItemKind) => k === 'heading' || k === 'note'
const paletteWidth = (n: number) => Math.max(1, n + 1) * (SWATCH + SWATCH_GAP)

// Light colours need an edge to stay visible on the paper
function isLight(hex: string) {
  const m = hex.replace('#', '')
  if (m.length < 6) return false
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m.slice(i, i + 2), 16))
  return 0.299 * r + 0.587 * g + 0.114 * b > 215
}

// "#e6734e", "E6734E", "#abc" (only when allowShort) → "#e6734e"
function parseHex(s: string, allowShort: boolean) {
  const m = s.trim().replace(/^#/, '')
  if (/^[0-9a-f]{6}$/i.test(m)) return `#${m.toLowerCase()}`
  if (allowShort && /^[0-9a-f]{3}$/i.test(m)) return `#${m.split('').map((c) => c + c).join('').toLowerCase()}`
  return null
}

type Gesture =
  | { type: 'pan'; sx: number; sy: number; vx: number; vy: number }
  | { type: 'move'; id: string; sx: number; sy: number; ox: number; oy: number; moved: boolean; wasSelected: boolean; target: HTMLElement; before: Snapshot }
  | { type: 'resize'; id: string; sx: number; sy: number; ow: number; oh: number; mode: 'aspect' | 'width' | 'length'; aspect: number; vertical: boolean; before: Snapshot }
  | { type: 'pinch'; d0: number; mx: number; my: number; v0: View }

function AutoTextarea({ value, onChange, className, style, placeholder }: {
  value: string; onChange: (v: string) => void; className?: string; style?: React.CSSProperties; placeholder?: string
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = '0px'
    el.style.height = `${el.scrollHeight}px`
  }, [value])
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  }, [])
  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={`block w-full bg-transparent resize-none outline-none overflow-hidden ${className ?? ''}`}
      style={style}
    />
  )
}

// Small panel to set one palette colour: picker, hex field, pipette
function ColorEditor({ value, onChange, onCopy, onRemove, onClose, style }: {
  value: string
  onChange: (hex: string) => void
  onCopy: () => void
  onRemove: () => void
  onClose: () => void
  style: React.CSSProperties
}) {
  const [draft, setDraft] = useState(value.toUpperCase())
  const [shown, setShown] = useState(value)
  // Picker or pipette changed the colour: show it in the field
  if (value !== shown) { setShown(value); setDraft(value.toUpperCase()) }
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => { inputRef.current?.select() }, [])
  const hasPipette = typeof window !== 'undefined' && 'EyeDropper' in window

  function commit() {
    const hex = parseHex(draft, true)
    if (hex) onChange(hex)
    else setDraft(value.toUpperCase())
  }

  async function pipette() {
    try {
      const Dropper = (window as unknown as { EyeDropper: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper
      const res = await new Dropper().open()
      const hex = parseHex(res.sRGBHex, true)
      if (hex) onChange(hex)
    } catch { /* cancelled */ }
  }

  const btn = 'px-2.5 py-1 rounded-full text-[12px] text-garden-ink-soft hover:bg-garden-bg transition-colors'
  return (
    <div data-ui className="absolute z-[9000] w-[264px] rounded-xl bg-garden-surface border border-garden-hairline shadow-md p-3" style={style}>
      <div className="flex items-center gap-3">
        <label
          className="relative block w-12 h-12 shrink-0 rounded-md cursor-pointer overflow-hidden"
          style={{ background: value, boxShadow: isLight(value) ? 'inset 0 0 0 1px #D9D3C6' : undefined }}
          title="Farbwähler öffnen"
        >
          <input
            type="color"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
        </label>
        <div className="flex-1 min-w-0">
          <span className="block text-[10px] tracking-[0.12em] uppercase text-garden-muted mb-1">Hex</span>
          <input
            ref={inputRef}
            value={draft}
            spellCheck={false}
            maxLength={7}
            onChange={(e) => {
              const v = e.target.value.toUpperCase()
              setDraft(v)
              const hex = parseHex(v, false)
              if (hex) onChange(hex)
            }}
            onBlur={commit}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter') { commit(); onClose() }
              if (e.key === 'Escape') onClose()
            }}
            className="w-full font-mono text-[14px] bg-garden-bg rounded-md px-2 py-1.5 outline-none border border-transparent focus:border-garden-hairline"
          />
        </div>
      </div>
      <div className="flex items-center gap-0.5 mt-2.5 -mx-1">
        {hasPipette && <button className={btn} onClick={pipette} title="Farbe vom Bildschirm aufnehmen, z. B. aus einem Bild">Pipette</button>}
        <button className={btn} onClick={onCopy}>Kopieren</button>
        <button className={`${btn} hover:text-garden-danger`} onClick={onRemove}>Entfernen</button>
        <button className={`${btn} ml-auto font-medium text-garden-ink`} onClick={onClose}>Fertig</button>
      </div>
    </div>
  )
}

export default function BoardClient({ board, initialItems }: { board: Board; initialItems: BoardItem[] }) {
  const [items, setItems] = useState<BoardItem[]>(initialItems)
  const [view, setView] = useState<View>({ x: board.view_x, y: board.view_y, zoom: board.view_zoom || 1 })
  const [title, setTitle] = useState(board.title)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [colorEdit, setColorEdit] = useState<{ id: string; index: number } | null>(null)
  const [gestureOn, setGestureOn] = useState(false)
  const [uploading, setUploading] = useState(0)
  const [toast, setToast] = useState('')
  const [dropActive, setDropActive] = useState(false)
  const [spaceDown, setSpaceDown] = useState(false)
  const [hist, setHist] = useState({ undo: 0, redo: 0 })

  const viewportRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const viewRef = useRef(view)
  const itemsRef = useRef(items)
  const selectedRef = useRef(selectedId)
  const editingRef = useRef(editingId)
  const colorEditRef = useRef(colorEdit)
  const spaceRef = useRef(spaceDown)
  viewRef.current = view
  itemsRef.current = items
  selectedRef.current = selectedId
  editingRef.current = editingId
  colorEditRef.current = colorEdit
  spaceRef.current = spaceDown

  // ---- saving --------------------------------------------------------------
  // Requests for one item run in order (create → move → delete → restore …)

  const ops = useRef<Record<string, Promise<unknown>>>({})
  const pending = useRef<Record<string, Partial<BoardItem>>>({})
  const saveTimer = useRef<number | null>(null)
  const boardPending = useRef<Record<string, unknown>>({})
  const boardTimer = useRef<number | null>(null)

  const send = useCallback((id: string, job: () => Promise<unknown>) => {
    ops.current[id] = (ops.current[id] ?? Promise.resolve()).then(job).catch((err) => console.error(err))
  }, [])

  const flush = useCallback(() => {
    const batch = pending.current
    pending.current = {}
    for (const [id, patch] of Object.entries(batch)) {
      send(id, () => fetch(`/api/board-items/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
        keepalive: true,
      }))
    }
    const b = boardPending.current
    boardPending.current = {}
    if (Object.keys(b).length) {
      void fetch(`/api/boards/${board.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(b),
        keepalive: true,
      })
    }
  }, [board.id, send])

  function patchItem(id: string, patch: Partial<Pick<BoardItem, 'x' | 'y' | 'w' | 'h' | 'z' | 'data'>>, save = true) {
    setItems((list) => list.map((i) => (i.id === id ? { ...i, ...patch } : i)))
    if (!save) return
    pending.current[id] = { ...pending.current[id], ...patch }
    if (saveTimer.current) window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(flush, 500)
  }

  function patchBoard(patch: Record<string, unknown>, delay = 700) {
    boardPending.current = { ...boardPending.current, ...patch }
    if (boardTimer.current) window.clearTimeout(boardTimer.current)
    boardTimer.current = window.setTimeout(flush, delay)
  }

  function postItem(item: BoardItem) {
    send(item.id, async () => {
      const res = await fetch(`/api/boards/${board.id}/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id, kind: item.kind, x: item.x, y: item.y, w: item.w, h: item.h, z: item.z, data: item.data }),
        keepalive: true,
      })
      if (!res.ok) {
        showToast('Konnte nicht gespeichert werden.')
        setItems((l) => l.filter((i) => i.id !== item.id))
      }
    })
  }

  // Leaving the board: save, then remove image files nothing shows any more
  useEffect(() => {
    const cleanup = () => { void fetch(`/api/boards/${board.id}/cleanup`, { method: 'POST', keepalive: true }) }
    const onHide = () => { flush(); cleanup() }
    window.addEventListener('pagehide', onHide)
    return () => {
      window.removeEventListener('pagehide', onHide)
      flush()
      void Promise.all(Object.values(ops.current)).then(cleanup)
    }
  }, [flush, board.id])

  // Remember where you were looking
  const firstView = useRef(true)
  useEffect(() => {
    if (firstView.current) { firstView.current = false; return }
    patchBoard({ view_x: view.x, view_y: view.y, view_zoom: view.zoom }, 900)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view])

  function showToast(text: string) {
    setToast(text)
    window.setTimeout(() => setToast((t) => (t === text ? '' : t)), 2200)
  }

  // ---- undo / redo -----------------------------------------------------------
  // Every change stores the item list from before it. Undo puts that list
  // back and sends the server whatever differs.

  const past = useRef<Snapshot[]>([])
  const future = useRef<Snapshot[]>([])
  const editSnap = useRef<Snapshot | null>(null)
  const colorRecorded = useRef(false)

  function syncHist() {
    setHist({ undo: past.current.length, redo: future.current.length })
  }

  function checkpoint(snap: Snapshot = itemsRef.current) {
    past.current.push(snap)
    if (past.current.length > HISTORY_MAX) past.current.shift()
    future.current = []
    syncHist()
  }

  function restore(target: Snapshot) {
    const cur = itemsRef.current
    const curMap = new Map(cur.map((i) => [i.id, i]))
    const keep = new Set(target.map((i) => i.id))
    for (const c of cur) {
      if (keep.has(c.id)) continue
      delete pending.current[c.id]
      send(c.id, () => fetch(`/api/board-items/${c.id}`, { method: 'DELETE', keepalive: true }))
    }
    for (const t of target) {
      const c = curMap.get(t.id)
      if (!c) { delete pending.current[t.id]; postItem(t); continue }
      const diff: Partial<BoardItem> = {}
      for (const k of ['x', 'y', 'w', 'h', 'z'] as const) if (c[k] !== t[k]) diff[k] = t[k]
      if (JSON.stringify(c.data) !== JSON.stringify(t.data)) diff.data = t.data
      if (Object.keys(diff).length) pending.current[t.id] = { ...pending.current[t.id], ...diff }
    }
    flush()
    itemsRef.current = target
    setItems(target)
    if (selectedRef.current && !keep.has(selectedRef.current)) setSelectedId(null)
  }

  function undo() {
    endEditing()
    setColorEdit(null)
    const prev = past.current.pop()
    if (!prev) return
    future.current.push(itemsRef.current)
    restore(prev)
    syncHist()
  }

  function redo() {
    endEditing()
    setColorEdit(null)
    const next = future.current.pop()
    if (!next) return
    past.current.push(itemsRef.current)
    restore(next)
    syncHist()
  }

  // ---- geometry ------------------------------------------------------------

  function rect() {
    return viewportRef.current!.getBoundingClientRect()
  }
  function toBoard(clientX: number, clientY: number) {
    const r = rect()
    const v = viewRef.current
    return { x: (clientX - r.left - v.x) / v.zoom, y: (clientY - r.top - v.y) / v.zoom }
  }
  function viewCenter() {
    const r = rect()
    return toBoard(r.left + r.width / 2, r.top + r.height / 2)
  }
  function zoomAt(clientX: number, clientY: number, next: number) {
    const r = rect()
    const v = viewRef.current
    const z = clampZoom(next)
    const px = clientX - r.left, py = clientY - r.top
    const bx = (px - v.x) / v.zoom, by = (py - v.y) / v.zoom
    setView({ zoom: z, x: px - bx * z, y: py - by * z })
  }
  function zoomCenter(factor: number) {
    const r = rect()
    zoomAt(r.left + r.width / 2, r.top + r.height / 2, viewRef.current.zoom * factor)
  }
  function fitAll(list = itemsRef.current) {
    const r = rect()
    if (!list.length) { setView({ x: r.width / 2, y: r.height / 2, zoom: 1 }); return }
    const minX = Math.min(...list.map((i) => i.x)), minY = Math.min(...list.map((i) => i.y))
    const maxX = Math.max(...list.map((i) => i.x + i.w)), maxY = Math.max(...list.map((i) => i.y + i.h))
    // Keep clear of the tool bar on the left and the zoom bar below
    const padL = 100, padR = 48, padT = 48, padB = 72
    const availW = r.width - padL - padR, availH = r.height - padT - padB
    const z = clampZoom(Math.min(availW / Math.max(1, maxX - minX), availH / Math.max(1, maxY - minY), 1.25))
    setView({
      zoom: z,
      x: padL + (availW - (maxX - minX) * z) / 2 - minX * z,
      y: padT + (availH - (maxY - minY) * z) / 2 - minY * z,
    })
  }

  // A board whose view was never moved opens showing everything
  useEffect(() => {
    if (board.view_x === 0 && board.view_y === 0 && (board.view_zoom ?? 1) === 1) {
      firstView.current = true
      fitAll(initialItems)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const maxZ = () => itemsRef.current.reduce((m, i) => Math.max(m, i.z), 0)

  // ---- creating / deleting ---------------------------------------------------

  function createItem(kind: BoardItemKind, init: Init, edit = false): BoardItem {
    const before = itemsRef.current
    const now = new Date().toISOString()
    const item: BoardItem = {
      id: crypto.randomUUID(), board_id: board.id, user_id: board.user_id, kind, ...init,
      z: maxZ() + 1, created_at: now, updated_at: now,
    }
    // A new text only counts as a change once it has words (see endEditing)
    if (edit) editSnap.current = before
    else checkpoint(before)
    itemsRef.current = [...before, item]
    setItems(itemsRef.current)
    setSelectedId(item.id)
    setColorEdit(null)
    if (edit) { editingRef.current = item.id; setEditingId(item.id) }
    postItem(item)
    return item
  }

  function addHeading(at = viewCenter()) {
    endEditing()
    createItem('heading', { x: at.x - 160, y: at.y - 24, w: 320, h: 48, data: { text: '', size: 'm' } }, true)
  }
  function addNote(at = viewCenter()) {
    endEditing()
    createItem('note', { x: at.x - 120, y: at.y - 50, w: 240, h: 100, data: { text: '' } }, true)
  }
  function addPalette() {
    endEditing()
    const c = viewCenter()
    const colors = [...DEFAULT_PALETTE]
    createItem('palette', { x: c.x - paletteWidth(colors.length) / 2, y: c.y - 46, w: paletteWidth(colors.length), h: SWATCH + 28, data: { colors } })
  }
  function addDivider() {
    endEditing()
    const c = viewCenter()
    createItem('divider', { x: c.x - 12, y: c.y - 240, w: 24, h: 480, data: { vertical: true } })
  }

  async function addImages(files: File[], at = viewCenter()) {
    const imgs = files.filter((f) => f.type.startsWith('image/'))
    if (!imgs.length) return
    endEditing()
    setUploading((n) => n + imgs.length)
    let offset = 0
    for (const f of imgs) {
      try {
        const up = await uploadBoardImage(f, board.id)
        if (!up) { showToast('Ein Bild konnte nicht hochgeladen werden.'); continue }
        const w = Math.min(320, up.width)
        const h = Math.round((w * up.height) / up.width)
        createItem('image', { x: at.x - w / 2 + offset, y: at.y - h / 2 + offset, w, h, data: { src: up.src, path: up.path } })
        offset += 28
      } catch (err) {
        console.error(err)
        showToast('Ein Bild konnte nicht hochgeladen werden.')
      } finally {
        setUploading((n) => n - 1)
      }
    }
  }

  function deleteItem(id: string, record = true) {
    if (!itemsRef.current.some((i) => i.id === id)) return
    if (record) checkpoint()
    itemsRef.current = itemsRef.current.filter((i) => i.id !== id)
    setItems(itemsRef.current)
    delete pending.current[id]
    if (selectedRef.current === id) setSelectedId(null)
    if (editingRef.current === id) { editingRef.current = null; setEditingId(null) }
    setColorEdit((c) => (c?.id === id ? null : c))
    send(id, () => fetch(`/api/board-items/${id}`, { method: 'DELETE', keepalive: true }))
  }

  function duplicateItem(id: string) {
    const it = itemsRef.current.find((i) => i.id === id)
    if (!it) return
    endEditing()
    createItem(it.kind, { x: it.x + 28, y: it.y + 28, w: it.w, h: it.h, data: { ...it.data } })
  }

  // ---- editing text ----------------------------------------------------------

  function startEditing(id: string) {
    if (editingRef.current === id) return
    endEditing()
    editSnap.current = itemsRef.current
    editingRef.current = id
    setEditingId(id)
  }

  // Leaving a text: record it for undo, store its real height, drop it if empty
  function endEditing() {
    const id = editingRef.current
    if (!id) return
    editingRef.current = null
    setEditingId(null)
    const snap = editSnap.current
    editSnap.current = null
    const it = itemsRef.current.find((i) => i.id === id)
    if (!it) return
    const old = snap?.find((i) => i.id === id)
    if (!(it.data.text ?? '').trim()) {
      deleteItem(id, false)
      if (old && snap) checkpoint(snap)
      return
    }
    if (snap && (!old || old.data.text !== it.data.text)) checkpoint(snap)
    const el = viewportRef.current?.querySelector<HTMLElement>(`[data-item-id="${id}"]`)
    if (el && Math.abs(el.offsetHeight - it.h) > 1) patchItem(id, { h: el.offsetHeight })
  }

  // ---- palette colours -----------------------------------------------------

  function openColor(id: string, index: number) {
    colorRecorded.current = false
    setSelectedId(id)
    setColorEdit({ id, index })
  }
  function setColor(raw: string) {
    const hex = raw.toUpperCase()
    const t = colorEditRef.current
    if (!t) return
    const it = itemsRef.current.find((i) => i.id === t.id)
    if (!it) return
    const colors = [...(it.data.colors ?? [])]
    if (colors[t.index]?.toLowerCase() === hex.toLowerCase()) return
    // One undo step per editing session, not one per picker movement
    if (!colorRecorded.current) { checkpoint(); colorRecorded.current = true }
    colors[t.index] = hex
    patchItem(t.id, { data: { ...it.data, colors } })
  }
  function addColor(id: string) {
    const it = itemsRef.current.find((i) => i.id === id)
    if (!it) return
    checkpoint()
    const colors = [...(it.data.colors ?? []), '#C9C2B4']
    patchItem(id, { data: { ...it.data, colors }, w: paletteWidth(colors.length) })
    setSelectedId(id)
    setColorEdit({ id, index: colors.length - 1 })
    colorRecorded.current = true
  }
  function removeColor(id: string, index: number) {
    const it = itemsRef.current.find((i) => i.id === id)
    if (!it) return
    checkpoint()
    const colors = (it.data.colors ?? []).filter((_, i) => i !== index)
    patchItem(id, { data: { ...it.data, colors }, w: paletteWidth(colors.length) })
    setColorEdit(null)
  }
  async function copyColor(hex: string) {
    const h = hex.toUpperCase()
    try { await navigator.clipboard.writeText(h); showToast(`${h} kopiert`) } catch { showToast(h) }
  }

  // ---- pointer: pan, move, resize, pinch -------------------------------------

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    const target = e.target as HTMLElement
    if (target.closest('[data-ui]')) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })

    // Two fingers: pinch to zoom
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      gesture.current = { type: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, v0: viewRef.current }
      return
    }
    if (e.button !== 0 && e.button !== 1) return
    if (target.closest('textarea, input')) return

    const itemEl = target.closest<HTMLElement>('[data-item-id]')
    e.currentTarget.setPointerCapture(e.pointerId)
    setColorEdit(null)

    if (!itemEl || e.button === 1 || spaceRef.current) {
      if (!itemEl) { endEditing(); setSelectedId(null) }
      gesture.current = { type: 'pan', sx: e.clientX, sy: e.clientY, vx: viewRef.current.x, vy: viewRef.current.y }
      setGestureOn(true)
      return
    }

    const id = itemEl.dataset.itemId!
    const it = itemsRef.current.find((i) => i.id === id)
    if (!it) return
    e.preventDefault()
    if (editingRef.current && editingRef.current !== id) endEditing()

    // Palette controls
    const remove = target.closest<HTMLElement>('[data-remove]')
    if (remove) { removeColor(id, Number(remove.dataset.remove)); return }
    if (target.closest('[data-add-color]')) { addColor(id); return }

    const before = itemsRef.current
    const wasSelected = selectedRef.current === id
    setSelectedId(id)
    const top = maxZ()
    if (it.z < top) patchItem(id, { z: top + 1 })

    if (target.closest('[data-handle]')) {
      gesture.current = {
        type: 'resize', id, sx: e.clientX, sy: e.clientY, ow: it.w, oh: it.h,
        mode: it.kind === 'image' ? 'aspect' : it.kind === 'divider' ? 'length' : 'width',
        aspect: it.w / Math.max(1, it.h),
        vertical: it.data.vertical !== false,
        before,
      }
    } else {
      gesture.current = { type: 'move', id, sx: e.clientX, sy: e.clientY, ox: it.x, oy: it.y, moved: false, wasSelected, target, before }
    }
    setGestureOn(true)
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const g = gesture.current
    if (!g) return
    const z = viewRef.current.zoom

    if (g.type === 'pinch') {
      if (pointers.current.size < 2) return
      const [a, b] = [...pointers.current.values()]
      const d = Math.hypot(a.x - b.x, a.y - b.y)
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2
      const r = rect()
      const nz = clampZoom(g.v0.zoom * (d / Math.max(1, g.d0)))
      const bx = (g.mx - r.left - g.v0.x) / g.v0.zoom, by = (g.my - r.top - g.v0.y) / g.v0.zoom
      setView({ zoom: nz, x: mx - r.left - bx * nz, y: my - r.top - by * nz })
      return
    }

    const dx = e.clientX - g.sx, dy = e.clientY - g.sy
    if (g.type === 'pan') {
      setView((v) => ({ ...v, x: g.vx + dx, y: g.vy + dy }))
    } else if (g.type === 'move') {
      if (!g.moved && Math.hypot(dx, dy) < 3) return
      g.moved = true
      patchItem(g.id, { x: g.ox + dx / z, y: g.oy + dy / z }, false)
    } else if (g.type === 'resize') {
      if (g.mode === 'aspect') {
        const w = Math.max(40, g.ow + dx / z)
        patchItem(g.id, { w, h: w / g.aspect }, false)
      } else if (g.mode === 'width') {
        patchItem(g.id, { w: Math.max(80, g.ow + dx / z) }, false)
      } else if (g.vertical) {
        patchItem(g.id, { h: Math.max(40, g.oh + dy / z) }, false)
      } else {
        patchItem(g.id, { w: Math.max(40, g.ow + dx / z) }, false)
      }
    }
  }

  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    pointers.current.delete(e.pointerId)
    const g = gesture.current
    if (g?.type === 'pinch') {
      if (pointers.current.size < 2) gesture.current = null
      setGestureOn(false)
      return
    }
    gesture.current = null
    setGestureOn(false)
    if (!g) return
    const it = g.type === 'pan' ? null : itemsRef.current.find((i) => i.id === g.id)
    if (g.type === 'move' && it) {
      if (g.moved) {
        checkpoint(g.before)
        patchItem(it.id, { x: it.x, y: it.y })
      } else {
        // A click without moving
        const swatch = g.target.closest<HTMLElement>('[data-swatch]')
        if (swatch && it.kind === 'palette') openColor(it.id, Number(swatch.dataset.swatch))
        else if (g.wasSelected && isText(it.kind)) startEditing(it.id)
      }
    } else if (g.type === 'resize' && it) {
      if (it.w !== g.ow || it.h !== g.oh) checkpoint(g.before)
      patchItem(it.id, { w: it.w, h: it.h })
    }
  }

  function onDoubleClick(e: React.MouseEvent<HTMLDivElement>) {
    const target = e.target as HTMLElement
    if (target.closest('[data-ui], textarea, input')) return
    const itemEl = target.closest<HTMLElement>('[data-item-id]')
    if (!itemEl) { addNote(toBoard(e.clientX, e.clientY)); return }
    const it = itemsRef.current.find((i) => i.id === itemEl.dataset.itemId)
    if (it && isText(it.kind)) startEditing(it.id)
  }

  // Wheel: scroll pans, Ctrl/⌘ + wheel or a trackpad pinch zooms
  useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest('[data-ui]')) return
      e.preventDefault()
      const k = e.deltaMode === 1 ? 16 : 1
      if (e.ctrlKey || e.metaKey) zoomAt(e.clientX, e.clientY, viewRef.current.zoom * Math.exp(-e.deltaY * k * 0.01))
      else setView((v) => ({ ...v, x: v.x - e.deltaX * k, y: v.y - e.deltaY * k }))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Keyboard: Ctrl+Z / Ctrl+Shift+Z, Delete, Esc, Ctrl+D, Space pans
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('textarea, input')) {
        if (e.key === 'Escape') { e.preventDefault(); endEditing() }
        return
      }
      const mod = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()
      if (mod && key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return }
      if (mod && key === 'y') { e.preventDefault(); redo(); return }
      if (e.key === ' ') { e.preventDefault(); setSpaceDown(true); return }
      const id = selectedRef.current
      if ((e.key === 'Delete' || e.key === 'Backspace') && id) { e.preventDefault(); deleteItem(id) }
      else if (e.key === 'Escape') { if (colorEditRef.current) setColorEdit(null); else setSelectedId(null) }
      else if (mod && key === 'd' && id) { e.preventDefault(); duplicateItem(id) }
      else if (e.key === 'Enter' && id) {
        const it = itemsRef.current.find((i) => i.id === id)
        if (it && isText(it.kind)) { e.preventDefault(); startEditing(id) }
      }
    }
    const up = (e: KeyboardEvent) => { if (e.key === ' ') setSpaceDown(false) }
    // Paste images straight onto the board
    const paste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement).closest?.('textarea, input')) return
      const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'))
      if (files.length) { e.preventDefault(); void addImages(files) }
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('paste', paste)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('paste', paste)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---- rendering -------------------------------------------------------------

  const z = view.zoom
  const selected = items.find((i) => i.id === selectedId) ?? null
  const sorted = [...items].sort((a, b) => a.z - b.z)
  const grid = z < 0.4 ? 48 * z : 24 * z

  function renderItem(it: BoardItem) {
    const isSel = it.id === selectedId
    const editing = it.id === editingId
    const autoHeight = isText(it.kind) || it.kind === 'palette'
    const outline = isSel ? { outline: `${2 / z}px solid ${ACCENT}`, outlineOffset: `${4 / z}px` } : {}
    const resizable = it.kind === 'image' || isText(it.kind) || it.kind === 'divider'
    const vertical = it.data.vertical !== false
    const handlePx = 12 / z

    return (
      <div
        key={it.id}
        data-item-id={it.id}
        className={`absolute ${editing ? 'cursor-text' : spaceDown ? '' : 'cursor-grab active:cursor-grabbing'}`}
        style={{ left: it.x, top: it.y, width: it.kind === 'palette' ? undefined : it.w, height: autoHeight ? undefined : it.h, zIndex: it.z, ...outline }}
      >
        {it.kind === 'image' && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={it.data.src}
            alt=""
            draggable={false}
            className="w-full h-full object-cover rounded-[3px] pointer-events-none select-none"
            style={{ boxShadow: '0 1px 3px rgba(27,26,23,0.12)' }}
          />
        )}

        {it.kind === 'heading' && (() => {
          const style = { fontSize: HEADING_PX[it.data.size ?? 'm'], lineHeight: 1.12, fontWeight: 400 }
          return editing ? (
            <AutoTextarea
              value={it.data.text ?? ''}
              onChange={(text) => patchItem(it.id, { data: { ...it.data, text } })}
              placeholder="Überschrift"
              className="font-display text-garden-ink"
              style={style}
            />
          ) : (
            <div className="font-display text-garden-ink whitespace-pre-wrap break-words select-none" style={style}>
              {it.data.text || <span className="text-garden-muted-soft italic">Überschrift</span>}
            </div>
          )
        })()}

        {it.kind === 'note' && (
          <div className="rounded-md border border-garden-hairline bg-[#FFFDF8] px-3.5 py-3" style={{ boxShadow: '0 1px 3px rgba(27,26,23,0.08)' }}>
            {editing ? (
              <AutoTextarea
                value={it.data.text ?? ''}
                onChange={(text) => patchItem(it.id, { data: { ...it.data, text } })}
                placeholder="Notiz …"
                className="text-[15px] leading-relaxed text-garden-ink-soft"
              />
            ) : (
              <div className="text-[15px] leading-relaxed text-garden-ink-soft whitespace-pre-wrap break-words select-none min-h-[1.5em]">
                {it.data.text || <span className="text-garden-muted-soft italic">Notiz …</span>}
              </div>
            )}
          </div>
        )}

        {it.kind === 'palette' && (
          <div className="flex items-start select-none" style={{ gap: SWATCH_GAP }}>
            {(it.data.colors ?? []).map((c, i) => {
              const active = colorEdit?.id === it.id && colorEdit.index === i
              return (
                <div key={i} data-swatch={i} className="group relative flex flex-col items-center gap-1.5 cursor-pointer" title="Klicken zum Ändern">
                  <span
                    className="block rounded-md"
                    style={{
                      width: SWATCH,
                      height: SWATCH,
                      background: c,
                      boxShadow: active
                        ? `0 0 0 2px #FAF8F4, 0 0 0 4px ${ACCENT}`
                        : isLight(c) ? 'inset 0 0 0 1px #D9D3C6' : '0 1px 2px rgba(27,26,23,0.15)',
                    }}
                  />
                  <span className="font-mono text-[11px] text-garden-muted uppercase">{c}</span>
                  {isSel && (
                    <span
                      data-remove={i}
                      title="Farbe entfernen"
                      className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-white border border-garden-hairline text-[12px] leading-[18px] text-center text-garden-muted hover:text-garden-ink opacity-0 group-hover:opacity-100 cursor-pointer"
                    >×</span>
                  )}
                </div>
              )
            })}
            {isSel && (
              <div
                data-add-color
                title="Farbe hinzufügen"
                className="flex items-center justify-center rounded-md border border-dashed border-garden-hairline text-garden-muted hover:text-garden-ink cursor-pointer text-[22px]"
                style={{ width: SWATCH, height: SWATCH }}
              >+</div>
            )}
          </div>
        )}

        {it.kind === 'divider' && (
          <span
            className="absolute bg-[#CFC8BA] rounded-full"
            style={vertical ? { left: '50%', top: 0, bottom: 0, width: 2, marginLeft: -1 } : { top: '50%', left: 0, right: 0, height: 2, marginTop: -1 }}
          />
        )}

        {isSel && resizable && !editing && (
          <span
            data-handle
            className="absolute bg-white rounded-[2px]"
            style={{
              width: handlePx,
              height: handlePx,
              border: `${2 / z}px solid ${ACCENT}`,
              cursor: it.kind === 'divider' ? (vertical ? 'ns-resize' : 'ew-resize') : it.kind === 'image' ? 'nwse-resize' : 'ew-resize',
              ...(it.kind === 'divider'
                ? vertical
                  ? { left: '50%', bottom: -handlePx / 2, marginLeft: -handlePx / 2 }
                  : { top: '50%', right: -handlePx / 2, marginTop: -handlePx / 2 }
                : it.kind === 'image'
                ? { right: -handlePx / 2, bottom: -handlePx / 2 }
                : { right: -handlePx / 2 - 4 / z, top: '50%', marginTop: -handlePx / 2 }),
            }}
          />
        )}
      </div>
    )
  }

  // Floating bar above the selected item
  function renderSelectionBar() {
    if (!selected || gestureOn) return null
    const vpW = viewportRef.current?.clientWidth ?? 0
    const itemLeft = selected.x * z + view.x
    const itemRight = (selected.x + selected.w) * z + view.x
    const top = Math.max(8, selected.y * z + view.y - 46)
    // Items on the right half get the bar aligned to their right edge, so it stays on screen
    const place = itemLeft > vpW / 2
      ? { right: Math.max(8, vpW - itemRight) }
      : { left: Math.max(8, itemLeft) }
    const btn = 'px-2.5 py-1 rounded-full text-[12px] text-garden-ink-soft hover:bg-garden-bg transition-colors'
    return (
      <div
        data-ui
        className="absolute z-[9000] flex items-center gap-0.5 px-1 py-1 rounded-full bg-garden-surface border border-garden-hairline shadow-sm"
        style={{ ...place, top }}
      >
        {selected.kind === 'heading' && (['s', 'm', 'l'] as const).map((s) => (
          <button
            key={s}
            className={`${btn} ${selected.data.size === s || (!selected.data.size && s === 'm') ? 'bg-garden-ink text-white hover:bg-garden-ink' : ''}`}
            onClick={() => {
              if ((selected.data.size ?? 'm') === s) return
              checkpoint()
              patchItem(selected.id, { data: { ...selected.data, size: s } })
            }}
          >
            {s === 's' ? 'Klein' : s === 'm' ? 'Mittel' : 'Groß'}
          </button>
        ))}
        {isText(selected.kind) && editingId !== selected.id && (
          <button className={btn} onClick={() => startEditing(selected.id)}>Bearbeiten</button>
        )}
        {selected.kind === 'palette' && (
          <button className={btn} onClick={() => addColor(selected.id)}>+ Farbe</button>
        )}
        {selected.kind === 'divider' && (
          <button
            className={btn}
            onClick={() => {
              const v = selected.data.vertical !== false
              // Turn around its centre
              const cx = selected.x + selected.w / 2, cy = selected.y + selected.h / 2
              const len = v ? selected.h : selected.w
              checkpoint()
              patchItem(selected.id, v
                ? { data: { ...selected.data, vertical: false }, w: len, h: 24, x: cx - len / 2, y: cy - 12 }
                : { data: { ...selected.data, vertical: true }, w: 24, h: len, x: cx - 12, y: cy - len / 2 })
            }}
          >
            Drehen
          </button>
        )}
        {selected.kind === 'image' && selected.data.src && (
          <a className={btn} href={selected.data.src} target="_blank" rel="noreferrer">Öffnen</a>
        )}
        <button className={btn} onClick={() => duplicateItem(selected.id)} title="Strg+D">Duplizieren</button>
        <button className={`${btn} hover:text-garden-danger`} onClick={() => deleteItem(selected.id)} title="Entf">Löschen</button>
      </div>
    )
  }

  // Colour panel below the palette (above it when there's no room)
  function renderColorEditor() {
    if (!colorEdit || gestureOn) return null
    const it = items.find((i) => i.id === colorEdit.id)
    const value = it?.data.colors?.[colorEdit.index]
    if (!it || !value) return null
    const vp = viewportRef.current
    const vpW = vp?.clientWidth ?? 0, vpH = vp?.clientHeight ?? 0
    const swatchLeft = (it.x + colorEdit.index * (SWATCH + SWATCH_GAP)) * z + view.x
    const below = (it.y + it.h) * z + view.y + 10
    const top = below + 130 > vpH ? Math.max(8, it.y * z + view.y - 190) : below
    const left = Math.min(Math.max(8, swatchLeft), Math.max(8, vpW - 272))
    return (
      <ColorEditor
        key={`${colorEdit.id}-${colorEdit.index}`}
        value={value}
        onChange={setColor}
        onCopy={() => void copyColor(value)}
        onRemove={() => removeColor(colorEdit.id, colorEdit.index)}
        onClose={() => setColorEdit(null)}
        style={{ left, top }}
      />
    )
  }

  const tool = 'flex flex-col items-center gap-1 w-14 py-2 rounded-lg text-garden-muted hover:text-garden-ink hover:bg-garden-bg transition-colors'
  const histBtn = 'w-8 h-8 flex items-center justify-center rounded-full text-garden-ink-soft hover:bg-garden-surface disabled:opacity-30 disabled:hover:bg-transparent transition-colors'

  return (
    <>
      <Sidebar />
      <div className="fixed inset-0 md:left-60 bottom-[84px] md:bottom-0 flex flex-col bg-garden-bg">
        {/* Top bar */}
        <div className="h-14 shrink-0 flex items-center gap-3 px-4 md:px-6 border-b border-garden-hairline">
          <Link href="/boards" className="text-[13px] text-garden-muted hover:text-garden-ink transition-colors shrink-0">← Boards</Link>
          <span className="h-4 w-px bg-garden-hairline" />
          <input
            value={title}
            onChange={(e) => { setTitle(e.target.value); patchBoard({ title: e.target.value }) }}
            placeholder="Ohne Titel"
            className="flex-1 min-w-0 bg-transparent outline-none font-display text-[20px] text-garden-ink placeholder:italic placeholder:text-garden-muted-soft"
          />
          <span className="text-[12px] text-garden-muted shrink-0">
            {uploading > 0 ? (uploading === 1 ? 'Lade 1 Bild hoch …' : `Lade ${uploading} Bilder hoch …`) : ''}
          </span>
          <div className="flex items-center shrink-0">
            <button className={histBtn} onClick={undo} disabled={!hist.undo} title="Rückgängig (Strg+Z)" aria-label="Rückgängig">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round"><path d="M9 14L4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 010 11H11" /></svg>
            </button>
            <button className={histBtn} onClick={redo} disabled={!hist.redo} title="Wiederholen (Strg+Umschalt+Z)" aria-label="Wiederholen">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round"><path d="M15 14l5-5-5-5" /><path d="M20 9H9.5a5.5 5.5 0 000 11H13" /></svg>
            </button>
          </div>
        </div>

        {/* Canvas */}
        <div
          ref={viewportRef}
          className={`relative flex-1 overflow-hidden touch-none select-none ${spaceDown ? 'cursor-grab' : ''}`}
          style={{
            backgroundColor: '#F6F3EE',
            backgroundImage: 'radial-gradient(circle, #D9D3C6 1px, transparent 1.3px)',
            backgroundSize: `${grid}px ${grid}px`,
            backgroundPosition: `${view.x}px ${view.y}px`,
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onDoubleClick={onDoubleClick}
          onDragOver={(e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); setDropActive(true) } }}
          onDragLeave={(e) => { if (e.currentTarget === e.target) setDropActive(false) }}
          onDrop={(e) => {
            e.preventDefault()
            setDropActive(false)
            void addImages([...e.dataTransfer.files], toBoard(e.clientX, e.clientY))
          }}
        >
          <div className="absolute left-0 top-0" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${z})`, transformOrigin: '0 0' }}>
            {sorted.map(renderItem)}
          </div>

          {renderSelectionBar()}
          {renderColorEditor()}

          {items.length === 0 && uploading === 0 && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none px-8">
              <p className="max-w-md text-center font-display italic text-[17px] leading-relaxed text-garden-muted">
                Zieh Bilder hierher, füge sie mit Strg+V ein oder nimm links ein Werkzeug.
                <br />Ein Doppelklick auf die Fläche legt eine Notiz an.
              </p>
            </div>
          )}

          {dropActive && (
            <div className="absolute inset-3 rounded-xl border-2 border-dashed pointer-events-none flex items-center justify-center" style={{ borderColor: ACCENT, background: 'rgba(230,115,78,0.06)' }}>
              <span className="font-display italic text-[18px]" style={{ color: ACCENT }}>Loslassen zum Ablegen</span>
            </div>
          )}

          {/* Tools */}
          <div data-ui className="absolute left-3 top-3 z-[9001] flex flex-col gap-0.5 p-1 rounded-xl bg-garden-surface border border-garden-hairline shadow-sm">
            <button className={tool} onClick={() => fileRef.current?.click()} title="Bilder hochladen (oder hierher ziehen / Strg+V)">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="1.8" /><path d="M21 16l-5-5-9 9" /></svg>
              <span className="text-[10px]">Bild</span>
            </button>
            <button className={tool} onClick={() => addHeading()} title="Überschrift">
              <span className="font-display text-[19px] leading-[18px]">T</span>
              <span className="text-[10px]">Titel</span>
            </button>
            <button className={tool} onClick={() => addNote()} title="Notiz (oder Doppelklick auf die Fläche)">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round"><path d="M5 3h10l4 4v14H5z" /><path d="M9 11h6M9 15h6" /></svg>
              <span className="text-[10px]">Notiz</span>
            </button>
            <button className={tool} onClick={addPalette} title="Farbpalette">
              <span className="flex gap-0.5"><span className="w-1.5 h-4 rounded-sm bg-garden-ink" /><span className="w-1.5 h-4 rounded-sm" style={{ background: ACCENT }} /><span className="w-1.5 h-4 rounded-sm bg-[#10454B]" /></span>
              <span className="text-[10px]">Farben</span>
            </button>
            <button className={tool} onClick={addDivider} title="Trennlinie">
              <span className="block w-px h-[18px] bg-current" />
              <span className="text-[10px]">Linie</span>
            </button>
          </div>

          {/* Zoom */}
          <div data-ui className="absolute right-3 bottom-3 z-[9001] flex items-center gap-0.5 p-1 rounded-full bg-garden-surface border border-garden-hairline shadow-sm text-[12px] text-garden-ink-soft">
            <button className="w-7 h-7 rounded-full hover:bg-garden-bg" onClick={() => zoomCenter(1 / 1.2)} title="Verkleinern">−</button>
            <button className="px-1.5 h-7 rounded-full hover:bg-garden-bg font-mono tabular-nums w-14" onClick={() => zoomCenter(1 / viewRef.current.zoom)} title="Auf 100 %">
              {Math.round(z * 100)} %
            </button>
            <button className="w-7 h-7 rounded-full hover:bg-garden-bg" onClick={() => zoomCenter(1.2)} title="Vergrößern">+</button>
            <span className="w-px h-4 bg-garden-hairline mx-1" />
            <button className="px-2.5 h-7 rounded-full hover:bg-garden-bg" onClick={() => fitAll()} title="Alles zeigen">Alles zeigen</button>
          </div>

          <p data-ui className="hidden md:block absolute left-3 bottom-3 z-[9001] text-[11px] text-garden-muted-soft pointer-events-none">
            Fläche ziehen zum Verschieben · Strg + Mausrad zoomt · Strg+Z macht rückgängig
          </p>

          {toast && (
            <div data-ui className="absolute left-1/2 -translate-x-1/2 bottom-16 z-[9002] px-3 py-1.5 rounded-full bg-garden-ink text-white text-[12px] shadow">
              {toast}
            </div>
          )}
        </div>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => { void addImages([...(e.target.files ?? [])]); e.target.value = '' }}
      />
      <NavBar />
    </>
  )
}
