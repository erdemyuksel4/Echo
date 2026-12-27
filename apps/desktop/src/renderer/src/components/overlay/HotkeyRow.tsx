import React, { useEffect, useState } from 'react';
import { X, type LucideIcon } from 'lucide-react';
import { hotkeyFromKeyEvent, type HotkeyResult } from '@echo/shared';

const MODIFIER_CODES = /^(Control|Alt|Shift|Meta)(Left|Right)$/;

const ERRORS: Record<Exclude<HotkeyResult, 'ok'>, (hotkey: string) => string> = {
  invalid: () => 'Bu tuş kullanılamaz. Ctrl veya Alt ile bir harf, ya da bir F tuşu seç.',
  duplicate: (hotkey) => `${hotkey} Echo'da zaten başka bir işe atanmış.`,
  taken: (hotkey) => `${hotkey} başka bir program tarafından kullanılıyor.`,
};

interface Props {
  icon: LucideIcon;
  label: string;
  hotkey: string | null;
  /** False when another program took the hotkey before Echo could. */
  isRegistered: boolean;
  onAssign: (hotkey: string) => Promise<HotkeyResult>;
  onClear?: () => void;
}

export const HotkeyRow: React.FC<Props> = ({
  icon: Icon,
  label,
  hotkey,
  isRegistered,
  onAssign,
  onClear,
}) => {
  const [isRecording, setIsRecording] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isRecording) return;
    // A key that is already assigned would otherwise run its action instead of arriving here.
    void window.echoApi.overlay.suspendHotkeys(true);
    const handleKeyDown = (e: KeyboardEvent): void => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key !== 'Escape' && MODIFIER_CODES.test(e.code)) return;
      setIsRecording(false);
      if (e.key === 'Escape') return;

      const next = hotkeyFromKeyEvent(e);
      if (!next) {
        setError(ERRORS.invalid(''));
        return;
      }
      void onAssign(next).then((result) => setError(result === 'ok' ? '' : ERRORS[result](next)));
    };
    const cancel = (): void => setIsRecording(false);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('blur', cancel);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('blur', cancel);
      void window.echoApi.overlay.suspendHotkeys(false);
    };
    // The handler of the moment recording started is enough; it lasts for one key press.
  }, [isRecording]);

  const message = error || (hotkey && !isRegistered ? ERRORS.taken(hotkey) : '');
  return (
    <div className="px-4 py-2.5">
      <div className="flex items-center gap-3">
        <Icon className="h-5 w-5 shrink-0 text-accent-soft" />
        <span className="min-w-0 flex-1 text-sm font-semibold text-white">{label}</span>
        <button
          type="button"
          aria-label={`${label}: ${hotkey ?? 'tuş atanmamış'}. Değiştir`}
          className={isRecording ? 'pill-primary' : 'pill bg-raised text-white hover:bg-raised-hi'}
          onClick={() => {
            setError('');
            setIsRecording(!isRecording);
          }}
        >
          {isRecording ? 'Tuşlara bas…' : (hotkey ?? 'Tuş ata')}
        </button>
        {onClear && (
          <button
            type="button"
            title="Tuşu kaldır"
            aria-label={`${label}: tuşu kaldır`}
            className={`icon-button ${hotkey ? '' : 'invisible'}`}
            onClick={() => {
              setError('');
              onClear();
            }}
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      <p aria-live="polite" className="text-xs text-rose-400">
        {message}
      </p>
    </div>
  );
};
