import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function POST(req: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = (await req.json().catch(() => ({}))) as { place?: string; date_label?: string }

  // Numbering continues from the highest existing reel
  const { data: last } = await supabase
    .from('reels')
    .select('number, place, font, camera, key_sound, speed, text_size')
    .eq('user_id', user.id)
    .order('number', { ascending: false })
    .limit(1)
    .maybeSingle()

  const { data, error } = await supabase
    .from('reels')
    .insert({
      user_id: user.id,
      number: (last?.number ?? 0) + 1,
      // New reels inherit the last one's place and look
      place: body.place ?? last?.place ?? '',
      date_label: body.date_label ?? '',
      font: 'mono',
      camera: last?.camera ?? true,
      key_sound: last?.key_sound ?? true,
      speed: last?.speed ?? 'natural',
      text_size: last?.text_size ?? 'm',
    })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ reel: data }, { status: 201 })
}
