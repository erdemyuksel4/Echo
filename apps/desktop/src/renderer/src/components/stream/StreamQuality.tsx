import React, { useEffect, useState } from 'react';

const INTERVAL_MS = 2000;

interface Props {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  /** What is sent, while there is no picture of it on screen. */
  track?: MediaStreamTrack;
}

/** Size and frame rate of the picture that is really on screen, not the ones that were asked for. */
export const StreamQuality: React.FC<Props> = ({ videoRef, track }) => {
  const [text, setText] = useState('');

  useEffect(() => {
    let frames: number | null = null;
    let since = performance.now();
    const update = (): void => {
      if (track) {
        const { width, height, frameRate } = track.getSettings();
        if (width && height) {
          setText(`${width}×${height}${frameRate ? ` · ${Math.round(frameRate)} FPS` : ''}`);
        }
        return;
      }
      const video = videoRef.current;
      if (!video?.videoWidth) return;
      const now = performance.now();
      const total = video.getVideoPlaybackQuality().totalVideoFrames;
      const size = `${video.videoWidth}×${video.videoHeight}`;
      const fps = frames === null ? null : Math.round(((total - frames) * 1000) / (now - since));
      frames = total;
      since = now;
      setText(fps !== null && fps >= 0 ? `${size} · ${fps} FPS` : size);
    };
    update();
    const timer = setInterval(update, INTERVAL_MS);
    return () => clearInterval(timer);
  }, [videoRef, track]);

  if (!text) return null;
  return (
    <div
      data-stream-quality
      className="rounded-full bg-black/70 px-2 py-0.5 text-[12px] font-semibold tabular-nums text-white"
    >
      {text}
    </div>
  );
};
