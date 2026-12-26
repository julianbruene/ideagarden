import { createClient } from '@/lib/supabase/server'
import BoardsClient, { type BoardSummary } from './BoardsClient'

export const dynamic = 'force-dynamic'

export default async function BoardsPage() {
  const supabase = await createClient()
  const [{ data: boards }, { data: items }] = await Promise.all([
    supabase.from('boards').select('id, title, updated_at').order('updated_at', { ascending: false }),
    supabase.from('board_items').select('board_id, kind, data, z'),
  ])

  // Per board: how many items, and a few images for the preview
  const summaries: BoardSummary[] = (boards ?? []).map((b) => {
    const own = (items ?? []).filter((i) => i.board_id === b.id)
    const images = own
      .filter((i) => i.kind === 'image' && (i.data as { src?: string })?.src)
      .sort((a, z) => z.z - a.z)
      .slice(0, 4)
      .map((i) => (i.data as { src: string }).src)
    const colors = own
      .filter((i) => i.kind === 'palette')
      .flatMap((i) => (i.data as { colors?: string[] })?.colors ?? [])
      .slice(0, 6)
    return { id: b.id, title: b.title, updated_at: b.updated_at, count: own.length, images, colors }
  })

  return <BoardsClient initialBoards={summaries} />
}
