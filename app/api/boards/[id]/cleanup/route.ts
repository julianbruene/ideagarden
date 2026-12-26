import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

interface Params { params: Promise<{ id: string }> }

// Removes uploaded images of a board that no item shows any more. Called when
// you leave the board, so deletes can be undone while you're still on it.
export async function POST(_req: Request, { params }: Params) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: board } = await supabase.from('boards').select('id').eq('id', id).eq('user_id', user.id).maybeSingle()
  if (!board) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const folder = `${user.id}/boards/${id}`
  const { data: files, error } = await supabase.storage.from('node-images').list(folder, { limit: 1000 })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const { data: rows } = await supabase
    .from('board_items')
    .select('data')
    .eq('board_id', id)
    .eq('user_id', user.id)
    .eq('kind', 'image')
  const used = new Set((rows ?? []).map((r) => (r.data as { path?: string })?.path))

  // Very fresh files may belong to an upload whose item is still on its way
  const cutoff = Date.now() - 2 * 60 * 1000
  const orphans = (files ?? [])
    .filter((f) => f.id && !used.has(`${folder}/${f.name}`))
    .filter((f) => !f.created_at || new Date(f.created_at).getTime() < cutoff)
    .map((f) => `${folder}/${f.name}`)

  if (orphans.length) await supabase.storage.from('node-images').remove(orphans)
  return NextResponse.json({ ok: true, removed: orphans.length })
}
