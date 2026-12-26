import { createClient } from '@/lib/supabase/client'

// Board images: phone photos are often 4000+ px and several MB. A board shows
// many at once, so they're scaled down (longest side MAX_SIDE) and stored as
// WebP before upload. GIFs stay as they are so they keep moving.
const MAX_SIDE = 2000

export interface UploadedImage {
  src: string
  path: string
  width: number
  height: number
}

async function shrink(file: File): Promise<{ blob: Blob; ext: string; width: number; height: number }> {
  const bmp = await createImageBitmap(file)
  const { width, height } = bmp
  if (file.type === 'image/gif') {
    bmp.close()
    return { blob: file, ext: 'gif', width, height }
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height))
  const w = Math.round(width * scale), h = Math.round(height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, w, h)
  bmp.close()
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/webp', 0.86))
  if (!blob) return { blob: file, ext: file.name.split('.').pop() || 'png', width, height }
  return { blob, ext: 'webp', width: w, height: h }
}

export async function uploadBoardImage(file: File, boardId: string): Promise<UploadedImage | null> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { blob, ext, width, height } = await shrink(file)
  // The bucket's policy wants the user's id as the first folder
  const path = `${user.id}/boards/${boardId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
  const { error } = await supabase.storage.from('node-images').upload(path, blob, {
    upsert: false,
    contentType: blob.type || file.type,
    cacheControl: '31536000',
  })
  if (error) { console.error(error); return null }
  const { data } = supabase.storage.from('node-images').getPublicUrl(path)
  return { src: data.publicUrl, path, width, height }
}
