import React, { useEffect, useRef, useState } from 'react';
import { PROFILE_ABOUT_MAX_LENGTH, type ProfileImageKind } from '@echo/shared';
import { prepareProfileImage, saveOwnProfile } from '../services/profiles';
import { useAuthStore } from '../stores/useAuthStore';
import { useProfileStore } from '../stores/useProfileStore';
import { NameStylePicker } from './NameStylePicker';
import { ProfileCardView } from './ProfileCard';

const IMAGES: { kind: ProfileImageKind; label: string; limit: string }[] = [
  { kind: 'avatar', label: 'Profil fotoğrafı', limit: '1 MB' },
  { kind: 'background', label: 'Arka plan', limit: '2 MB' },
];

/** Address of a file for as long as it is shown. */
function useBlobUrl(blob: Blob | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) {
      setUrl(null);
      return;
    }
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}

const ImageRow: React.FC<{
  kind: ProfileImageKind;
  label: string;
  limit: string;
  hasImage: boolean;
  onChoose: (file: File) => void;
  onRemove: () => void;
}> = ({ kind, label, limit, hasImage, onChoose, onRemove }) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  return (
    <div className="flex items-center gap-2">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold text-white">{label}</div>
        <div className="text-xs text-fg-mute">Görsel ya da en fazla {limit} GIF</div>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        data-image={kind}
        aria-label={label}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onChoose(file);
          e.target.value = '';
        }}
      />
      {hasImage && (
        <button type="button" className="pill-quiet" onClick={onRemove}>
          Kaldır
        </button>
      )}
      <button type="button" className="pill-quiet" onClick={() => inputRef.current?.click()}>
        Seç
      </button>
    </div>
  );
};

export const ProfileSettings: React.FC = () => {
  const identity = useAuthStore((s) => s.identity);
  const shown = useProfileStore((s) => s.profiles[identity?.userId ?? '']);
  const [name, setName] = useState(identity?.displayName ?? '');
  const [about, setAbout] = useState(shown?.profile.about ?? '');
  const [files, setFiles] = useState({
    avatar: shown?.files.avatar ?? null,
    background: shown?.files.background ?? null,
  });
  const [status, setStatus] = useState<{ text: string; isError: boolean } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const avatarUrl = useBlobUrl(files.avatar);
  const backgroundUrl = useBlobUrl(files.background);
  const formRef = useRef<HTMLFormElement | null>(null);
  if (!identity) return null;

  const isNameValid = name.trim().length >= 2;
  const isChanged =
    name.trim() !== identity.displayName ||
    about.trim() !== (shown?.profile.about ?? '') ||
    files.avatar !== (shown?.files.avatar ?? null) ||
    files.background !== (shown?.files.background ?? null);

  const choose = async (kind: ProfileImageKind, limit: string, file: File): Promise<void> => {
    setStatus(null);
    try {
      const image = await prepareProfileImage(kind, file);
      setFiles((current) => ({ ...current, [kind]: image }));
    } catch (err) {
      const text =
        err instanceof RangeError
          ? `Bu GIF çok büyük. En fazla ${limit} olabilir.`
          : 'Bu görsel açılamadı. Başka bir görsel dene.';
      setStatus({ text, isError: true });
    }
  };

  const save = async (): Promise<void> => {
    setIsSaving(true);
    try {
      await saveOwnProfile(name, about, files);
      setStatus({ text: 'Profilin kaydedildi.', isError: false });
    } catch (err) {
      console.warn('Profile could not be saved:', err);
      setStatus({ text: 'Profil kaydedilemedi, tekrar dene.', isError: true });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="flex flex-wrap items-start gap-5 rounded-xl bg-card p-4">
      <ProfileCardView
        user={{ ...identity, displayName: name.trim() || identity.displayName }}
        about={about}
        avatarUrl={avatarUrl}
        backgroundUrl={backgroundUrl}
        onEdit={(kind) =>
          formRef.current?.querySelector<HTMLElement>(`[data-image="${kind}"]`)?.click()
        }
      />
      <form
        ref={formRef}
        className="min-w-[260px] flex-1 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="block text-xs font-semibold text-fg-soft">
          Ad
          <input
            value={name}
            maxLength={32}
            onChange={(e) => setName(e.target.value)}
            className="mt-1.5 h-11 w-full rounded-xl bg-ink px-4 text-sm font-normal text-white"
          />
        </label>
        <label className="block text-xs font-semibold text-fg-soft">
          <span className="flex justify-between">
            Açıklama
            <span className="font-normal text-fg-mute">
              {about.length}/{PROFILE_ABOUT_MAX_LENGTH}
            </span>
          </span>
          <textarea
            value={about}
            maxLength={PROFILE_ABOUT_MAX_LENGTH}
            rows={3}
            onChange={(e) => setAbout(e.target.value)}
            className="mt-1.5 w-full resize-none rounded-xl bg-ink px-4 py-3 text-sm font-normal text-white"
          />
        </label>
        {IMAGES.map(({ kind, label, limit }) => (
          <ImageRow
            key={kind}
            kind={kind}
            label={label}
            limit={limit}
            hasImage={files[kind] !== null}
            onChoose={(file) => void choose(kind, limit, file)}
            onRemove={() => setFiles((current) => ({ ...current, [kind]: null }))}
          />
        ))}
        <p className="text-xs text-fg-mute">
          Fotoğrafların ve açıklaman sunucuda saklanmaz. Gruplarındaki kişilerin cihazına
          gönderilir.
        </p>
        <div className="flex items-center gap-3">
          <button
            type="submit"
            className="pill-primary"
            disabled={!isNameValid || !isChanged || isSaving}
          >
            Kaydet
          </button>
          <p
            role="status"
            className={`text-xs ${status?.isError ? 'text-rose-400' : 'text-emerald-400'}`}
          >
            {isNameValid ? status?.text : 'Ad en az 2 karakter olmalı.'}
          </p>
        </div>
      </form>
      <NameStylePicker userId={identity.userId} name={name.trim() || identity.displayName} />
    </div>
  );
};
