'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import NavBar from '@/components/NavBar'
import Sidebar from '@/components/Sidebar'

export interface BoardSummary {
  id: string
  title: string
  updated_at: string
  count: number
  images: string[]
  colors: string[]
}

function when(iso: string) {
  return new Date(iso).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })
}

export default function BoardsClient({ initialBoards }: { initialBoards: BoardSummary[] }) {
  const router = useRouter()
  const [boards] = useState(initialBoards)
  const [creating, setCreating] = useState(false)

  async function createBoard() {
    setCreating(true)
    const res = await fetch('/api/boards', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '' }),
    })
    if (!res.ok) { setCreating(false); return }
    const { board } = await res.json()
    router.push(`/boards/${board.id}`)
  }

  return (
    <div className="min-h-screen bg-garden-bg pb-24 md:pb-0 md:pl-60">
      <Sidebar />

      <header className="px-6 md:px-12 page-header-pt pb-6 md:pb-8 border-b border-garden-hairline">
        <div className="flex items-center gap-3 mb-3">
          <span className="font-mono micro-caps text-garden-muted-soft">06 · Boards</span>
          <span className="h-px flex-1 bg-garden-hairline" />
          <span className="font-mono micro-caps text-garden-muted-soft">
            {boards.length === 1 ? '1 Board' : `${boards.length} Boards`}
          </span>
        </div>
        <h1
          className="font-display display-tight balance text-garden-ink"
          style={{ fontSize: 'clamp(32px, 5vw, 56px)', lineHeight: 1.05, fontWeight: 400 }}
        >
          Bilder, die eine <em className="text-garden-accent" style={{ fontWeight: 500, fontStyle: 'italic' }}>Richtung</em> zeigen.
        </h1>
        <p className="font-display italic text-garden-muted mt-3 text-[15px] leading-relaxed">
          Sammle Bilder, Farben und Gedanken auf einer freien Fläche und schieb sie hin, bis ein Look entsteht.
        </p>
      </header>

      <main className="px-6 md:px-12 py-8">
        <div className="grid gap-5 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3">
          <button
            onClick={createBoard}
            disabled={creating}
            className="min-h-[220px] rounded-xl border border-dashed border-garden-hairline text-garden-muted hover:text-garden-ink hover:border-garden-ink-soft transition-colors flex flex-col items-center justify-center gap-2 disabled:opacity-60"
          >
            <span className="font-display text-[34px] leading-none">+</span>
            <span className="text-[14px]">{creating ? 'Wird angelegt …' : 'Neues Board'}</span>
          </button>

          {boards.map((b) => (
            <Link
              key={b.id}
              href={`/boards/${b.id}`}
              className="group rounded-xl border border-garden-hairline bg-garden-surface overflow-hidden hover:border-garden-ink-soft transition-colors"
            >
              {/* Preview: up to four images, or the palette, or an empty field */}
              <div className="h-[160px] bg-[#F3F0EA] grid grid-cols-2 grid-rows-2 gap-px">
                {b.images.length > 0 ? (
                  b.images.map((src, i) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={src + i}
                      src={src}
                      alt=""
                      className={`w-full h-full object-cover ${b.images.length === 1 ? 'col-span-2 row-span-2' : b.images.length === 2 ? 'row-span-2' : b.images.length === 3 && i === 0 ? 'row-span-2' : ''}`}
                    />
                  ))
                ) : b.colors.length > 0 ? (
                  <div className="col-span-2 row-span-2 flex">
                    {b.colors.map((c, i) => <span key={c + i} className="flex-1" style={{ background: c }} />)}
                  </div>
                ) : (
                  <div className="col-span-2 row-span-2 flex items-center justify-center font-display italic text-garden-muted-soft text-[15px]">
                    noch leer
                  </div>
                )}
              </div>
              <div className="px-4 py-3 flex items-baseline justify-between gap-3">
                <span className="font-display text-[18px] text-garden-ink truncate">
                  {b.title || <span className="italic text-garden-muted">Ohne Titel</span>}
                </span>
                <span className="font-mono text-[11px] text-garden-muted-soft shrink-0">
                  {b.count} · {when(b.updated_at)}
                </span>
              </div>
            </Link>
          ))}
        </div>
      </main>

      <NavBar />
    </div>
  )
}
