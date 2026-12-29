import React from 'react';

interface Props {
  url: string;
  name: string;
  isGif: boolean;
  onOpen: (image: { url: string; name: string }) => void;
}

/** A picture in a message; the frame is exactly as large as the picture. */
export const PictureButton: React.FC<Props> = ({ url, name, isGif, onOpen }) => (
  <button
    type="button"
    className="group/picture relative block w-fit max-w-[min(100%,24rem)] cursor-zoom-in overflow-hidden rounded-xl"
    onClick={() => onOpen({ url, name })}
    title="Büyütmek için tıkla"
    data-image-url={url}
    data-image-name={name}
  >
    {isGif && (
      <span className="absolute left-1.5 top-1.5 z-10 rounded bg-black/60 px-1.5 py-0.5 text-[11px] font-semibold text-white">
        GIF
      </span>
    )}
    <img
      src={url}
      alt={name}
      loading="lazy"
      className="block h-auto max-h-72 w-auto max-w-full transition-opacity group-hover/picture:opacity-90"
    />
  </button>
);
