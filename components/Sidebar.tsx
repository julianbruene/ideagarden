'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

type Workspace = 'garden' | 'lernen' | 'fiction'

// Dump and Garden were retired from the nav (captures now live in EDEN);
// their routes still exist so old notes stay reachable.
const gardenNav = [
  { href: '/lesen',    label: 'Lesen',    hint: '⌘1' },
  { href: '/projects', label: 'Projects', hint: '⌘2' },
  { href: '/done',     label: 'Kompost',  hint: '⌘3' },
  { href: '/handwerk', label: 'Handwerk', hint: '⌘4' },
  { href: '/studio',   label: 'Studio',   hint: '⌘5' },
  { href: '/boards',   label: 'Boards',   hint: '⌘6' },
]

const lernenNav = [
  { href: '/lernen/leitfragen', label: 'Leitfragen', hint: '⌘1' },
  { href: '/lernen', label: 'Konzepte', hint: '⌘2' },
  { href: '/lernen/quellen', label: 'Quellen', hint: '⌘3' },
]

const fictionNav = [
  { href: '/fiction/dump', label: 'Dump',  hint: '⌘1' },
  { href: '/fiction',      label: 'Texte', hint: '⌘2' },
]

const workspaces: { key: Workspace; label: string; home: string }[] = [
  { key: 'garden',  label: 'Garden',  home: '/lesen' },
  { key: 'lernen',  label: 'Lernen',  home: '/lernen' },
  { key: 'fiction', label: 'Fiction', home: '/fiction' },
]

function workspaceOf(pathname: string): Workspace {
  if (pathname.startsWith('/fiction')) return 'fiction'
  if (pathname.startsWith('/lernen')) return 'lernen'
  return 'garden'
}

function navFor(ws: Workspace) {
  if (ws === 'lernen') return lernenNav
  if (ws === 'fiction') return fictionNav
  return gardenNav
}

// Active-tab match. Special-cased so /lernen doesn't claim active
// when we're on /lernen/leitfragen — the nested static route
// would otherwise be swallowed by the bare /lernen prefix.
function isTabActive(href: string, pathname: string): boolean {
  if (href === '/lernen') {
    return pathname === '/lernen'
      || (pathname.startsWith('/lernen/')
          && !pathname.startsWith('/lernen/leitfragen')
          && !pathname.startsWith('/lernen/quellen'))
  }
  // /fiction is the Texte list — must not light up on /fiction/dump,
  // but should on a novel/text detail (/fiction/<id>).
  if (href === '/fiction') {
    return pathname === '/fiction'
      || (pathname.startsWith('/fiction/') && !pathname.startsWith('/fiction/dump'))
  }
  return pathname.startsWith(href)
}

export default function Sidebar() {
  const pathname = usePathname()
  const router = useRouter()
  const ws = workspaceOf(pathname)
  const navItems = navFor(ws)

  async function handleSignOut() {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push('/auth')
    router.refresh()
  }

  return (
    <aside className="hidden md:flex fixed left-0 top-0 h-screen w-60 flex-col bg-garden-bg border-r border-garden-hairline z-30">
      {/* Brand */}
      <div className="px-6 pt-6 pb-4">
        <Link href={workspaces.find((w) => w.key === ws)?.home ?? '/lesen'} className="block">
          <span className="flex items-baseline gap-2">
            {/* Mark: italic & + coral dot */}
            <span className="relative inline-block" style={{ width: 28, height: 28 }}>
              <span
                className="font-display absolute inset-0 flex items-center justify-center text-garden-ink"
                style={{ fontStyle: 'italic', fontWeight: 500, fontSize: 30, lineHeight: 1, letterSpacing: '-0.02em' }}
              >&amp;</span>
              <span
                className="absolute rounded-full bg-garden-accent"
                style={{ width: 5, height: 5, top: 2, right: 0 }}
              />
            </span>
            <span className="font-display display-tight text-[20px] leading-none text-garden-ink" style={{ fontWeight: 500 }}>
              Idea <em className="text-garden-accent" style={{ fontStyle: 'italic' }}>Garden</em>
            </span>
          </span>
        </Link>
        <div className="font-mono micro-caps mt-2 text-garden-muted-soft">v 0.4</div>
      </div>

      {/* Workspace switcher */}
      <div className="px-6 pb-4">
        <div className="flex items-center gap-1 p-0.5 rounded-full border border-garden-hairline bg-garden-surface">
          {workspaces.map((w) => (
            <Link
              key={w.key}
              href={w.home}
              className={`flex-1 text-center py-1 rounded-full font-mono micro-caps transition-colors ${
                ws === w.key ? 'bg-garden-bg text-garden-ink' : 'text-garden-muted-soft hover:text-garden-ink'
              }`}
            >
              {w.label}
            </Link>
          ))}
        </div>
      </div>

      {/* Tabs */}
      <nav className="px-3 flex flex-col gap-0.5">
        {navItems.map(({ href, label, hint }) => {
          const isActive = isTabActive(href, pathname)
          return (
            <Link
              key={href}
              href={href}
              className={`flex items-center justify-between px-3 py-2 rounded-md transition-colors ${
                isActive
                  ? 'bg-garden-surface text-garden-ink border border-garden-hairline'
                  : 'border border-transparent text-garden-muted hover:text-garden-ink'
              }`}
            >
              <span className="flex items-center gap-2.5">
                {isActive && <span className="w-1 h-4 rounded-full bg-garden-accent" />}
                <span
                  className="font-display text-[15px]"
                  style={{
                    fontWeight: isActive ? 500 : 400,
                    fontStyle: isActive ? 'italic' : 'normal',
                  }}
                >
                  {label}
                </span>
              </span>
              <span className="font-mono text-[10px] text-garden-muted-soft">{hint}</span>
            </Link>
          )
        })}
      </nav>

      {/* Footer — settings + sign out */}
      <div className="mt-auto px-6 py-5 border-t border-garden-hairline-soft space-y-3">
        <Link
          href="/settings"
          className={`flex items-center gap-2 text-[12px] transition-colors ${
            pathname.startsWith('/settings') ? 'text-garden-ink' : 'text-garden-muted hover:text-garden-ink'
          }`}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 01-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" />
          </svg>
          <span>Settings</span>
        </Link>
        <button
          onClick={handleSignOut}
          className="flex items-center gap-2 text-[12px] text-garden-muted hover:text-garden-ink transition-colors"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
          <span>Abmelden</span>
        </button>
      </div>
    </aside>
  )
}
