import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import BoardClient from './BoardClient'
import type { Board, BoardItem } from '@/lib/types'

export const dynamic = 'force-dynamic'

export default async function BoardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const [{ data: board }, { data: items }] = await Promise.all([
    supabase.from('boards').select('*').eq('id', id).maybeSingle(),
    supabase.from('board_items').select('*').eq('board_id', id).order('z', { ascending: true }),
  ])
  if (!board) notFound()

  return <BoardClient board={board as Board} initialItems={(items ?? []) as BoardItem[]} />
}
