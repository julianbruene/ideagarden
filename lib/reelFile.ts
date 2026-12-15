// Chrome's MediaRecorder writes a "fragmented" file: the header says the
// video is 0 s long and the frames follow in many small pieces. Players that
// read the whole file cope, but phone file info and apps like Edits only
// read the header and see a few seconds. Rewriting it as a normal MP4 (header
// with the real length up front) fixes that; the frames are copied, not
// re-encoded, so quality and size stay the same.

export async function finalizeRecording(raw: Blob, ext: string): Promise<Blob> {
  const {
    Input, Output, Conversion, BlobSource, BufferTarget, ALL_FORMATS, Mp4OutputFormat, WebMOutputFormat,
  } = await import('mediabunny')
  const input = new Input({ source: new BlobSource(raw), formats: ALL_FORMATS })
  const output = new Output({
    format: ext === 'mp4' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(),
    target: new BufferTarget(),
  })
  const conversion = await Conversion.init({ input, output })
  if (!conversion.isValid) throw new Error('Recording could not be rewritten')
  await conversion.execute()
  const buf = output.target.buffer
  if (!buf) throw new Error('Rewrite produced no data')
  return new Blob([buf], { type: raw.type || (ext === 'mp4' ? 'video/mp4' : 'video/webm') })
}
