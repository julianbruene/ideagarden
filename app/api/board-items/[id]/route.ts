import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

interface Params { params: Promise<{ id: string }> }

const ALLOWED = ['x', 'y', 'w', 'h', 'z', 'data'] as const

export async function PATCH(req: Request, { params }: Params) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json()
  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() }
  for (const key of ALLOWED) if (key in body) updates[key] = key === 'z' ? Math.round(body[key]) : body[key]

  const { error } = await supabase.from('board_items').update(updates).eq('id', id).eq('user_id', user.id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}

export async function DELETE(_req: Request, { params }: Params) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: item } = await supabase
    .from('board_items')
    .select('kind, data, board_id')
    .eq('id', id)
    .eq('user_id', user.id)
    .maybeSingle()
  if (!item) return NextResponse.json({ ok: true })

  // An image's file goes with it — unless a duplicate still shows it
  const path = (item.data as { path?: string })?.path
  if (item.kind === 'image' && path && path.startsWith(`${user.id}/`)) {
    const { count } = await supabase
      .from('board_items')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('data->>path', path)
      .neq('id', id)
    if (!count) await supabase.storage.from('node-images').remove([path])
  }

  const { error } = await supabase.from('board_items').delete().eq('id', id).eq('user_id', user.id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  await supabase.from('boards').update({ updated_at: new Date().toISOString() }).eq('id', item.board_id).eq('user_id', user.id)
  return NextResponse.json({ ok: true })
}
