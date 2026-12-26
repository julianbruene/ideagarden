import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

interface Params { params: Promise<{ id: string }> }

const KINDS = ['image', 'heading', 'note', 'palette', 'divider']

export async function POST(req: Request, { params }: Params) {
  const { id: boardId } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  // The board must be yours
  const { data: board } = await supabase.from('boards').select('id').eq('id', boardId).eq('user_id', user.id).maybeSingle()
  if (!board) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const body = await req.json()
  if (!KINDS.includes(body.kind)) return NextResponse.json({ error: 'Bad kind' }, { status: 400 })
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
  // The client picks the id, so an undone delete comes back as the same item
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  const id = typeof body.id === 'string' && UUID.test(body.id) ? body.id : undefined

  const { data, error } = await supabase
    .from('board_items')
    .insert({
      ...(id ? { id } : {}),
      board_id: boardId,
      user_id: user.id,
      kind: body.kind,
      x: num(body.x, 0),
      y: num(body.y, 0),
      w: num(body.w, 240),
      h: num(body.h, 160),
      z: Math.round(num(body.z, 0)),
      data: typeof body.data === 'object' && body.data ? body.data : {},
    })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  await supabase.from('boards').update({ updated_at: new Date().toISOString() }).eq('id', boardId).eq('user_id', user.id)
  return NextResponse.json({ item: data }, { status: 201 })
}
