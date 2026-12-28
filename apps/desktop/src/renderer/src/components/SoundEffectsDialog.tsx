import React, { useEffect, useRef, useState } from 'react';
import { Pencil, Plus, Square, Trash2, Volume2, X } from 'lucide-react';
import { useEscapeClose } from '../hooks/useEscapeClose';
import {
  addEffects,
  deleteEffect,
  EFFECT_MAX_LEVEL,
  EFFECT_MAX_SECONDS,
  getEffectLevel,
  loadEffects,
  playEffect,
  renameEffect,
  setEffectLevel,
  stopEffect,
} from '../services/soundEffects';
import { useSoundEffectStore } from '../stores/useSoundEffectStore';
import { useVoiceStore } from '../stores/useVoiceStore';

export const SoundEffectsDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { effects, playingId } = useSoundEffectStore();
  const { connectionStatus, isDeafened } = useVoiceStore();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [error, setError] = useState('');
  const [level, setLevel] = useState(getEffectLevel);
  useEscapeClose(true, onClose);

  useEffect(() => {
    loadEffects().catch((err: unknown) => {
      console.warn('Sound effects could not be read:', err);
      setError('Efektlerin okunamadı. Echo’yu yeniden başlatmayı dene.');
    });
  }, []);

  const add = async (files: File[]): Promise<void> => {
    setError('');
    setIsAdding(true);
    try {
      const failed = await addEffects(files);
      if (failed.length > 0) {
        setError(`Açılamadı: ${failed.join(', ')}. 30 MB altında MP3, WAV veya OGG dene.`);
      }
    } finally {
      setIsAdding(false);
    }
  };

  const isEmpty = effects?.length === 0;
  const hint =
    connectionStatus !== 'connected'
      ? 'Ses odasında değilsin, şu an yalnızca sen duyarsın.'
      : isDeafened
        ? 'Sağırlaştırılmışken de odadakiler efektini duyar.'
        : 'Bastığın efekti odadaki herkes duyar.';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-label="Ses efektleri"
        className="flex max-h-[80vh] w-full max-w-lg flex-col rounded-2xl bg-panel p-5"
      >
        <div className="flex items-center gap-2">
          <h2 className="panel-title flex-1">Ses efektleri</h2>
          {!isEmpty && (
            <button
              type="button"
              className={`icon-button ${isEditing ? '!bg-accent text-white' : ''}`}
              title={isEditing ? 'Düzenlemeyi bitir' : 'Efektleri düzenle'}
              onClick={() => setIsEditing(!isEditing)}
            >
              <Pencil className="h-4 w-4" />
            </button>
          )}
          <button type="button" autoFocus onClick={onClose} className="icon-button" title="Kapat">
            <X className="h-[18px] w-[18px]" />
          </button>
        </div>
        <p className="mb-4 text-xs text-fg-mute">{hint}</p>

        <div className="min-h-0 overflow-y-auto">
          {isEmpty && (
            <p className="rounded-xl bg-card p-4 text-xs text-fg-soft">
              Henüz efektin yok. Bilgisayarından istediğin kadar ses dosyası ekle. Her birinin ilk{' '}
              {EFFECT_MAX_SECONDS} saniyesi alınır ve yalnızca bu bilgisayarda saklanır.
            </p>
          )}
          <div className={`grid gap-2 ${isEditing ? '' : 'grid-cols-2 sm:grid-cols-3'}`}>
            {effects?.map((effect) =>
              isEditing ? (
                <div key={effect.id} className="flex items-center gap-2">
                  <input
                    defaultValue={effect.name}
                    maxLength={40}
                    aria-label="Efektin adı"
                    onBlur={(e) => void renameEffect(effect.id, e.target.value)}
                    className="h-10 min-w-0 flex-1 rounded-xl bg-ink px-3 text-sm text-white"
                  />
                  <button
                    type="button"
                    className="icon-button shrink-0 hover:!bg-rose-950/60 hover:text-rose-400"
                    title={`${effect.name} efektini sil`}
                    onClick={() => void deleteEffect(effect.id)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <button
                  key={effect.id}
                  type="button"
                  data-effect
                  title={playingId === effect.id ? 'Durdur' : effect.name}
                  onClick={() => {
                    if (playingId === effect.id) stopEffect();
                    else void playEffect(effect.id);
                  }}
                  className={`flex h-14 min-w-0 items-center gap-2 rounded-xl px-3 text-left text-xs font-semibold text-white transition-colors ${
                    playingId === effect.id ? 'bg-accent' : 'bg-card hover:bg-raised'
                  }`}
                >
                  {playingId === effect.id ? (
                    <Square className="h-4 w-4 shrink-0" />
                  ) : (
                    <Volume2 className="h-4 w-4 shrink-0 text-fg-mute" />
                  )}
                  <span className="line-clamp-2 min-w-0 break-words">{effect.name}</span>
                </button>
              ),
            )}
          </div>
        </div>

        {error && <p className="mt-3 text-xs text-rose-400">{error}</p>}

        <div className="mt-4 flex flex-wrap items-center gap-4">
          <input
            ref={inputRef}
            type="file"
            accept="audio/*"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = '';
              void add(files);
            }}
          />
          <button
            type="button"
            className="pill-primary"
            disabled={isAdding}
            onClick={() => inputRef.current?.click()}
          >
            <Plus className="h-4 w-4" />
            {isAdding ? 'Ekleniyor...' : 'Efekt ekle'}
          </button>
          <label className="flex min-w-[220px] flex-1 items-center gap-3 text-xs text-fg-soft">
            Gönderme sesi
            <input
              type="range"
              min={0}
              max={EFFECT_MAX_LEVEL}
              step={0.05}
              value={level}
              onChange={(e) => {
                setLevel(Number(e.target.value));
                setEffectLevel(Number(e.target.value));
              }}
              className="min-w-0 flex-1 cursor-pointer accent-accent-hi"
            />
            <span className="w-10 text-right text-fg-mute">%{Math.round(level * 100)}</span>
          </label>
        </div>
      </div>
    </div>
  );
};
