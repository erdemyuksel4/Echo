import { describe, expect, it, vi } from 'vitest';
import { raiseVoiceBitrate, VOICE_BITRATE } from '../src/renderer/src/services/voiceBitrate';

function connection(kind: string, encodings: RTCRtpEncodingParameters[]) {
  const setParameters = vi.fn().mockResolvedValue(undefined);
  const sender = { track: { kind }, getParameters: () => ({ encodings }), setParameters };
  return { pc: { getSenders: () => [sender] } as unknown as RTCPeerConnection, setParameters };
}

describe('voice bitrate', () => {
  it('raises the limit of the voice', async () => {
    const { pc, setParameters } = connection('audio', [{ active: true }]);
    await raiseVoiceBitrate(pc);
    expect(setParameters).toHaveBeenCalledWith({
      encodings: [{ active: true, maxBitrate: VOICE_BITRATE }],
    });
  });

  it('leaves the camera and a limit that is already set alone', async () => {
    const camera = connection('video', [{}]);
    const raised = connection('audio', [{ maxBitrate: VOICE_BITRATE }]);
    await raiseVoiceBitrate(camera.pc);
    await raiseVoiceBitrate(raised.pc);
    expect(camera.setParameters).not.toHaveBeenCalled();
    expect(raised.setParameters).not.toHaveBeenCalled();
  });

  it('keeps the call going when the limit is refused', async () => {
    const { pc, setParameters } = connection('audio', [{}]);
    setParameters.mockRejectedValue(new Error('refused'));
    await expect(raiseVoiceBitrate(pc)).resolves.toBeUndefined();
  });
});
