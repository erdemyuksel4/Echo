import React, { useState } from 'react';
import { X, type LucideIcon } from 'lucide-react';
import { comboTypesText, type HotkeyResult, type KeyBinding } from '@echo/shared';
import { useKeyRecorder } from '../../hooks/useKeyRecorder';

const ERRORS: Record<Exclude<HotkeyResult, 'ok'>, (label: string) => string> = {
  invalid: () => 'Bu tuş kullanılamaz. Başka bir tuş dene.',
  duplicate: (label) => `${label} Echo'da zaten başka bir işe atanmış.`,
  taken: (label) => `${label} başka bir program tarafından kullanılıyor.`,
  unsupported: () =>
    "Echo'nun tuş programı çalışmıyor. Şimdilik Ctrl veya Alt ile bir harf ya da bir F tuşu seç.",
};

interface Props {
  icon: LucideIcon;
  label: string;
  /** What is assigned now, as shown on the button. */
  keyLabel: string | null;
  combo?: string;
  /** Why the assigned key does not work, if it does not. */
  problem?: 'taken' | 'unsupported';
  onAssign: (binding: KeyBinding) => Promise<HotkeyResult>;
  onClear?: () => void;
}

export const HotkeyRow: React.FC<Props> = ({
  icon: Icon,
  label,
  keyLabel,
  combo,
  problem,
  onAssign,
  onClear,
}) => {
  const [isRecording, setIsRecording] = useState(false);
  const [error, setError] = useState('');

  useKeyRecorder(
    isRecording,
    (binding) => {
      setIsRecording(false);
      if (!binding) {
        setError(ERRORS.invalid(''));
        return;
      }
      void onAssign(binding).then((result) =>
        setError(result === 'ok' ? '' : ERRORS[result](binding.label)),
      );
    },
    () => setIsRecording(false),
  );

  const message = error || (keyLabel && problem ? ERRORS[problem](keyLabel) : '');
  const alsoTypes = !message && combo !== undefined && comboTypesText(combo);
  return (
    <div className="px-4 py-2.5">
      <div className="flex items-center gap-3">
        <Icon className="h-5 w-5 shrink-0 text-accent-soft" />
        <span className="min-w-0 flex-1 text-sm font-semibold text-white">{label}</span>
        <button
          type="button"
          aria-label={`${label}: ${keyLabel ?? 'tuş atanmamış'}. Değiştir`}
          className={isRecording ? 'pill-primary' : 'pill bg-raised text-white hover:bg-raised-hi'}
          onClick={() => {
            setError('');
            setIsRecording(!isRecording);
          }}
        >
          {isRecording ? 'Tuşa bas…' : (keyLabel ?? 'Tuş ata')}
        </button>
        {onClear && (
          <button
            type="button"
            title="Tuşu kaldır"
            aria-label={`${label}: tuşu kaldır`}
            className={`icon-button ${keyLabel ? '' : 'invisible'}`}
            onClick={() => {
              setError('');
              onClear();
            }}
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      <p aria-live="polite" className={`text-xs ${message ? 'text-rose-400' : 'text-amber-300'}`}>
        {message ||
          (alsoTypes && `${keyLabel} yazı da yazar: başka programda yazarken de çalışır.`)}
      </p>
    </div>
  );
};
