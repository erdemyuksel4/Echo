import React, { useRef, useState } from 'react';
import { useEscapeClose } from '../hooks/useEscapeClose';
import { preparePhoto, publishGroupPhoto } from '../services/groupPhoto';
import { useGroupPhotoStore } from '../stores/useGroupPhotoStore';
import { Avatar } from './ui/Avatar';

interface Props {
  groupId: string;
  groupName: string;
  onClose: () => void;
}

export const GroupPhotoDialog: React.FC<Props> = ({ groupId, groupName, onClose }) => {
  const current = useGroupPhotoStore((s) => s.photos[groupId]?.image ?? '');
  const [image, setImage] = useState(current);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  useEscapeClose(true, onClose);

  const choose = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    setError('');
    try {
      setImage(await preparePhoto(file));
    } catch (err) {
      console.warn('Photo could not be prepared:', err);
      setError('Bu görsel açılamadı. Başka bir görsel dene.');
    }
  };

  const save = async (): Promise<void> => {
    try {
      await publishGroupPhoto(groupId, image);
      onClose();
    } catch (err) {
      console.warn('Photo could not be sent:', err);
      setError('Fotoğraf gönderilemedi, tekrar dene.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-label="Grup fotoğrafı"
        className="flex w-full max-w-sm flex-col items-center rounded-2xl bg-panel p-6 text-center"
      >
        <h2 className="mb-5 text-base font-semibold text-white">Grup fotoğrafı</h2>
        <Avatar
          id={groupId}
          name={groupName}
          size={128}
          shape="squircle"
          image={image || undefined}
        />
        <p className="mt-4 text-xs text-fg-mute">
          Fotoğraf sunucuda saklanmaz, üyelerin cihazlarına gönderilir. O an çevrimdışı olanlar
          sonra çevrimiçi bir üyeden alır.
        </p>
        {error && (
          <p role="alert" className="mt-3 text-xs text-rose-400">
            {error}
          </p>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            void choose(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            autoFocus
            className="pill-quiet"
            onClick={() => inputRef.current?.click()}
          >
            Görsel veya GIF seç
          </button>
          {image && (
            <button type="button" className="pill-quiet" onClick={() => setImage('')}>
              Kaldır
            </button>
          )}
          <button
            type="button"
            className="pill-primary"
            disabled={image === current}
            onClick={() => void save()}
          >
            Kaydet
          </button>
        </div>
      </div>
    </div>
  );
};
