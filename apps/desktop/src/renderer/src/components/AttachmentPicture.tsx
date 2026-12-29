import React from 'react';
import { ImageOff, Loader2 } from 'lucide-react';
import { withoutSpoiler, type Attachment } from '@echo/shared';
import { useAttachmentUrl } from '../services/sealedFiles';
import { PictureButton } from './ui/PictureButton';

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
  return <PictureButton url={url} name={name} isGif={attachment.type === 'gif'} onOpen={onOpen} />;
};
