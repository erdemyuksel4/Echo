import React from 'react';
import { ImageOff, Loader2 } from 'lucide-react';
import { withoutSpoiler, type Attachment } from '@echo/shared';
import { useAttachmentUrl } from '../services/sealedFiles';

interface Props {
  attachment: Attachment;
  onOpen: (image: { url: string; name: string }) => void;
}

/** A picture in a message. An encrypted one needs a moment until it can be shown. */
export const AttachmentPicture: React.FC<Props> = ({ attachment, onOpen }) => {
  const { url, hasFailed } = useAttachmentUrl(attachment);
  const name = withoutSpoiler(attachment.name);
  if (!url) {
    return (
      <div
        data-picture={hasFailed ? 'failed' : 'loading'}
        className="flex h-32 w-48 flex-col items-center justify-center gap-2 rounded-xl border border-line bg-ink text-xs text-fg-mute"
      >
        {hasFailed ? (
          <>
            <ImageOff className="h-5 w-5" />
            Görsel açılamadı
          </>
        ) : (
          <Loader2 className="h-5 w-5 animate-spin" />
        )}
      </div>
    );
  }
  return (
    <button
      className="relative max-w-sm overflow-hidden rounded-xl border border-line bg-card hover:border-accent/50 transition cursor-zoom-in shadow group"
      onClick={() => onOpen({ url, name })}
      title="Büyütmek için tıkla"
      data-image-url={url}
      data-image-name={name}
    >
      {attachment.type === 'gif' && (
        <span className="absolute top-1.5 left-1.5 z-10 rounded bg-black/60 px-1.5 py-0.5 text-[11px] font-semibold text-white">
          GIF
        </span>
      )}
      <img
        src={url}
        alt={name}
        loading="lazy"
        className="max-h-72 w-auto object-contain rounded-xl group-hover:opacity-95 transition"
        style={{ maxWidth: '100%' }}
      />
    </button>
  );
};
