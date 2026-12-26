import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

interface Params { params: Promise<{ id: string }> }

const ALLOWED = ['title', 'view_x', 'view_y', 'view_zoom'] as const

export async function PATCH(req: Request, { params }: Params) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json()
  const updates: Record<string, unknown> = {}
  for (const key of ALLOWED) if (key in body) updates[key] = body[key]
  // Moving the view isn't an edit; only a new title counts as "changed"
  if ('title' in updates) updates.updated_at = new Date().toISOString()

  const { error } = await supabase.from('boards').update(updates).eq('id', id).eq('user_id', user.id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}

export async function DELETE(_req: Request, { params }: Params) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  // Remove the board's uploaded images from storage too
  const { data: images } = await supabase
    .from('board_items')
    .select('data')
    .eq('board_id', id)
    .eq('user_id', user.id)
    .eq('kind', 'image')
  const paths = new Set(
    (images ?? [])
      .map((r) => (r.data as { path?: string })?.path)
      .filter((p): p is string => !!p && p.startsWith(`${user.id}/`)),
  )
  // …plus anything left in the board's folder (deleted items not yet cleaned up)
  const folder = `${user.id}/boards/${id}`
  const { data: files } = await supabase.storage.from('node-images').list(folder, { limit: 1000 })
  for (const f of files ?? []) if (f.id) paths.add(`${folder}/${f.name}`)
  if (paths.size) await supabase.storage.from('node-images').remove([...paths])

  const { error } = await supabase.from('boards').delete().eq('id', id).eq('user_id', user.id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
