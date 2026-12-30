/** Chromium sends a mono voice with 32 kbit/s, which already dulls its high part. */
export const VOICE_BITRATE = 64_000;

/** Raises the limit of the voice we send. Congestion control may still go below it. */
export async function raiseVoiceBitrate(pc: RTCPeerConnection): Promise<void> {
  const sender = pc.getSenders().find((s) => s.track?.kind === 'audio');
  if (!sender) return;
  const parameters = sender.getParameters();
  const encoding = parameters.encodings[0];
  if (!encoding || encoding.maxBitrate === VOICE_BITRATE) return;
  encoding.maxBitrate = VOICE_BITRATE;
  try {
    await sender.setParameters(parameters);
  } catch (err) {
    console.warn('[Echo WebRTC] Voice bitrate could not be raised:', err);
  }
}
