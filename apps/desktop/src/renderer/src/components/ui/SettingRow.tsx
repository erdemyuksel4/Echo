import React from 'react';
import type { LucideIcon } from 'lucide-react';

/** One setting: what it is on the left, how to change it on the right. */
export const SettingRow: React.FC<{
  icon: LucideIcon;
  title: string;
  hint: string;
  children?: React.ReactNode;
}> = ({ icon: Icon, title, hint, children }) => (
  <div className="flex items-center gap-3 rounded-xl border border-line bg-card p-4">
    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent/20 text-accent-soft">
      <Icon className="h-5 w-5" />
    </div>
    <div className="min-w-0 flex-1">
      <h3 className="text-sm font-semibold text-white">{title}</h3>
      <p className="text-xs text-fg-mute">{hint}</p>
    </div>
    {children}
  </div>
);

export const Switch: React.FC<{
  label: string;
  isOn: boolean;
  isDisabled?: boolean;
  onToggle: () => void;
}> = ({ label, isOn, isDisabled, onToggle }) => (
  <button
    type="button"
    role="switch"
    aria-label={label}
    aria-checked={isOn}
    disabled={isDisabled}
    onClick={onToggle}
    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-40 ${
      isOn ? 'bg-accent' : 'bg-raised-hi'
    }`}
  >
    <span
      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
        isOn ? 'translate-x-6' : 'translate-x-1'
      }`}
    />
  </button>
);

export const SELECT_CLASS =
  'max-w-[45%] shrink-0 rounded-lg border border-line bg-panel px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none disabled:opacity-40';
