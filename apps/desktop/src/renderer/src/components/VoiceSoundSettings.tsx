import React, { useRef, useState } from 'react';
import { LogIn, LogOut, Play, type LucideIcon } from 'lucide-react';
import { soundService } from '../services/sound';
import {
  atVoiceLevel,
  cutVoiceSound,
  getVoiceSound,
  getVoiceSoundLevel,
  playLocally,
  readAudioFile,
  setVoiceSound,
  setVoiceSoundLevel,
  VOICE_SOUND_MAX_LEVEL,
  VOICE_SOUND_MAX_SECONDS,
  type VoiceSoundKind,
} from '../services/voiceSounds';

const MAX_FILE_BYTES = 30 * 1024 * 1024;
const KINDS: { kind: VoiceSoundKind; label: string; hint: string; icon: LucideIcon }[] = [
  { kind: 'join', label: 'Giriş sesi', hint: 'Odaya girdiğinde çalar', icon: LogIn },
  { kind: 'leave', label: 'Çıkış sesi', hint: 'Odadan ayrılırken çalar', icon: LogOut },
];

const seconds = (value: number): string => `${value.toFixed(1).replace('.', ',')} sn`;
const percent = (value: number): string => `%${Math.round(value * 100)}`;

const RangeRow: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  step?: number;
  format?: (value: number) => string;
  onRelease?: () => void;
}> = ({ label, value, min, max, onChange, step = 0.1, format = seconds, onRelease }) => (
  <label className="flex items-center gap-3 text-xs text-fg-soft">
    <span className="w-20 shrink-0">{label}</span>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      onPointerUp={onRelease}
      onKeyUp={onRelease}
      className="min-w-0 flex-1 cursor-pointer accent-accent-hi"
    />
    <span className="w-14 shrink-0 text-right text-fg-mute">{format(value)}</span>
  </label>
);

const VoiceSoundCard: React.FC<(typeof KINDS)[number]> = ({ kind, label, hint, icon: Icon }) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isCustom, setIsCustom] = useState(getVoiceSound(kind) !== null);
  const [file, setFile] = useState<{ name: string; audio: AudioBuffer } | null>(null);
  const [start, setStart] = useState(0);
  const [length, setLength] = useState(VOICE_SOUND_MAX_SECONDS);
  const [level, setLevel] = useState(getVoiceSoundLevel(kind));
  const [error, setError] = useState('');

  const choose = async (chosen: File | undefined): Promise<void> => {
    if (!chosen) return;
    setError('');
    try {
      if (chosen.size > MAX_FILE_BYTES) throw new Error('File is too large');
      const audio = await readAudioFile(chosen);
      setFile({ name: chosen.name, audio });
      setStart(0);
      setLength(Math.min(VOICE_SOUND_MAX_SECONDS, audio.duration));
    } catch (err) {
      console.warn('Sound file could not be read:', err);
      setError('Bu ses dosyası açılamadı. 30 MB altında bir MP3, WAV veya OGG dene.');
    }
  };

  const listen = async (): Promise<void> => {
    const saved = getVoiceSound(kind);
    if (file) playLocally(atVoiceLevel(await cutVoiceSound(file.audio, start, length), level));
    else if (saved) playLocally(saved);
    else soundService.play(kind);
  };

  const save = async (): Promise<void> => {
    if (!file) return;
    try {
      setVoiceSound(kind, await cutVoiceSound(file.audio, start, length));
      setVoiceSoundLevel(kind, level);
      setIsCustom(true);
      setFile(null);
    } catch (err) {
      console.warn('Voice sound could not be saved:', err);
      setError('Ses kaydedilemedi, tekrar dene.');
    }
  };

  return (
    <div className="space-y-3 rounded-xl bg-card p-4" data-voice-sound={kind}>
      <div className="flex items-center gap-3">
        <Icon className="h-5 w-5 shrink-0 text-accent-soft" />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-white">{label}</h3>
          <p className="truncate text-xs text-fg-mute">
            {file ? file.name : `${hint} · ${isCustom ? 'Kendi sesin' : 'Varsayılan ses'}`}
          </p>
        </div>
        <button
          type="button"
          className="icon-button !bg-raised"
          title="Dinle"
          onClick={() => void listen()}
        >
          <Play className="h-4 w-4" />
        </button>
      </div>

      {file && (
        <>
          <RangeRow
            label="Başlangıç"
            value={start}
            min={0}
            max={Math.max(0, file.audio.duration - 0.1)}
            onChange={setStart}
          />
          <RangeRow
            label="Uzunluk"
            value={length}
            min={0.1}
            max={Math.min(VOICE_SOUND_MAX_SECONDS, file.audio.duration)}
            onChange={setLength}
          />
        </>
      )}
      {(file || isCustom) && (
        <div className="space-y-1">
          <RangeRow
            label="Ses düzeyi"
            value={level}
            min={0.1}
            max={VOICE_SOUND_MAX_LEVEL}
            step={0.05}
            format={percent}
            onChange={(value) => {
              setLevel(value);
              // Without a new file there is nothing to confirm with "Kaydet".
              if (!file) setVoiceSoundLevel(kind, value);
            }}
            onRelease={() => void listen()}
          />
          <p className="text-xs text-fg-mute">
            Herkes bu düzeyde duyar. %100, konuşma sesine yakındır.
          </p>
        </div>
      )}
      {error && (
        <p role="alert" className="text-xs text-rose-400">
          {error}
        </p>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(e) => {
          void choose(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <div className="flex flex-wrap gap-2">
        {file ? (
          <>
            <button type="button" className="pill-primary" onClick={() => void save()}>
              Kaydet
            </button>
            <button
              type="button"
              className="pill-quiet !bg-raised"
              onClick={() => {
                setFile(null);
                setLevel(getVoiceSoundLevel(kind));
              }}
            >
              Vazgeç
            </button>
          </>
        ) : (
          <button
            type="button"
            className="pill-quiet !bg-raised"
            onClick={() => inputRef.current?.click()}
          >
            Ses dosyası seç
          </button>
        )}
        {isCustom && !file && (
          <button
            type="button"
            className="pill-quiet !bg-raised"
            onClick={() => {
              setVoiceSound(kind, null);
              setIsCustom(false);
            }}
          >
            Varsayılana dön
          </button>
        )}
      </div>
    </div>
  );
};

export const VoiceSoundSettings: React.FC = () => (
  <div className="space-y-3">
    <p className="px-1 text-xs text-fg-mute">
      Odadaki herkes duyar, mikrofonun kapalıyken de. En fazla 3 saniye sürer. Dosya kendi
      bilgisayarında kalır.
    </p>
    {KINDS.map((item) => (
      <VoiceSoundCard key={item.kind} {...item} />
    ))}
  </div>
);
