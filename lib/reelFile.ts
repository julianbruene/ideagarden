// Chrome's MediaRecorder writes a "fragmented" file: the header says the
// video is 0 s long and the frames follow in many small pieces. Players that
// read the whole file cope, but phone file info and apps like Edits only
// read the header and see a few seconds. Rewriting it as a normal MP4 (header
// with the real length up front) fixes that; the frames are copied, not
// re-encoded, so quality and size stay the same.
//
// Recording the key sounds live isn't reliable either: Chrome drops silent
// stretches and, under load, bits of audio, so the clicks drift ahead of the
// letters. Studio therefore records the video alone, notes when each key was
// struck, renders the clicks afterwards and adds them here as a new track.

/** Whether the browser can encode AAC, which a soundtrack in MP4 needs. */
export async function canAddSoundtrack(): Promise<boolean> {
  try {
    const { canEncodeAudio } = await import('mediabunny')
    return await canEncodeAudio('aac')
  } catch {
    return false
  }
}

export async function finalizeRecording(
  raw: Blob,
  ext: string,
  makeSoundtrack?: (seconds: number) => Promise<AudioBuffer>,
): Promise<Blob> {
  const mb = await import('mediabunny')
  const type = raw.type || (ext === 'mp4' ? 'video/mp4' : 'video/webm')
  const input = new mb.Input({ source: new mb.BlobSource(raw), formats: mb.ALL_FORMATS })
  const target = new mb.BufferTarget()
  const output = new mb.Output({
    format: ext === 'mp4' ? new mb.Mp4OutputFormat({ fastStart: 'in-memory' }) : new mb.WebMOutputFormat(),
    target,
  })

  if (!makeSoundtrack) {
    // Just rewrite the container
    const conversion = await mb.Conversion.init({ input, output })
    if (!conversion.isValid) throw new Error('Recording could not be rewritten')
    await conversion.execute()
  } else {
    // Copy the video as is, add the rendered soundtrack
    const video = await input.getPrimaryVideoTrack()
    if (!video?.codec) throw new Error('No video in recording')
    const decoderConfig = await video.getDecoderConfig()
    const seconds = await input.computeDuration()
    const soundtrack = await makeSoundtrack(seconds)

    const videoSource = new mb.EncodedVideoPacketSource(video.codec)
    output.addVideoTrack(videoSource)
    const audioSource = new mb.AudioBufferSource({ codec: ext === 'mp4' ? 'aac' : 'opus', bitrate: 192_000 })
    output.addAudioTrack(audioSource)
    await output.start()

    // Feed both tracks side by side so the muxer can interleave them
    await Promise.all([
      (async () => {
        let first = true
        for await (const packet of new mb.EncodedPacketSink(video).packets()) {
          await videoSource.add(packet, first && decoderConfig ? { decoderConfig } : undefined)
          first = false
        }
        videoSource.close()
      })(),
      (async () => {
        await audioSource.add(soundtrack)
        audioSource.close()
      })(),
    ])
    await output.finalize()
  }

  const buf = target.buffer
  if (!buf) throw new Error('Rewrite produced no data')
  return new Blob([buf], { type })
}
