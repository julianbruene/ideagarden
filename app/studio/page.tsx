import { createClient } from '@/lib/supabase/server'
import StudioClient from './StudioClient'
import type { Reel } from '@/lib/types'

export const dynamic = 'force-dynamic'

export default async function StudioPage() {
  const supabase = await createClient()
  const { data } = await supabase
    .from('reels')
    .select('*')
    .order('number', { ascending: false })

  return <StudioClient initialReels={(data ?? []) as Reel[]} />
}
