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
    .select('number, place, font, camera, key_sound, speed, text_size, text_px, type_ms, pre_s, post_s, cam_height, cam_zoom, cam_x, cam_y')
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
      text_px: last?.text_px ?? 40,
      type_ms: last?.type_ms ?? 78,
      pre_s: last?.pre_s ?? 2,
      post_s: last?.post_s ?? 3,
      // …and the same camera framing, since the setup usually stays put
      cam_height: last?.cam_height ?? 'm',
      cam_zoom: last?.cam_zoom ?? 1,
      cam_x: last?.cam_x ?? 0.5,
      cam_y: last?.cam_y ?? 0.5,
    })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ reel: data }, { status: 201 })
}
