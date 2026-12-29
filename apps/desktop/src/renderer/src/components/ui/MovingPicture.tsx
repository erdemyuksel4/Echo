import React, { useEffect, useRef } from 'react';
import { GIF_SIZE, watchGif, type GifViewer } from '../../services/gifPlayer';

/** A GIF that can be paused and goes on from the same picture. Lies over the still picture. */
export const MovingPicture: React.FC<{ url: string; isPlaying: boolean }> = ({
  url,
  isPlaying,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewer = useRef<GifViewer | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    viewer.current = watchGif(url, canvasRef.current);
    return () => viewer.current?.stop();
  }, [url]);

  useEffect(() => viewer.current?.setPlaying(isPlaying), [url, isPlaying]);

  return (
    <canvas
      ref={canvasRef}
      data-playing={isPlaying}
      width={GIF_SIZE}
      height={GIF_SIZE}
      className="absolute inset-0 h-full w-full"
    />
  );
};
