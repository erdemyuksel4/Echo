import React from 'react';
import { X, type LucideIcon } from 'lucide-react';
import { Backdrop } from './Backdrop';

export interface SettingsTabItem<Id extends string> {
  id: Id;
  label: string;
  icon: LucideIcon;
}

interface Props<Id extends string> {
  title: string;
  label: string;
  tabs: SettingsTabItem<Id>[];
  activeTab: Id;
  onTab: (id: Id) => void;
  onClose: () => void;
  children: React.ReactNode;
}

/** The window that the app's and a group's settings share. */
export function SettingsFrame<Id extends string>({
  title,
  label,
  tabs,
  activeTab,
  onTab,
  onClose,
  children,
}: Props<Id>): React.ReactElement {
  return (
    <Backdrop>
      <div
        role="dialog"
        aria-label={label}
        className="w-full max-w-3xl max-h-[90vh] flex flex-col panel"
      >
        <div className="shrink-0 bg-ink px-5 pb-4 pt-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="panel-title min-w-0 truncate">{title}</h2>
            <button type="button" onClick={onClose} className="icon-button" title="Kapat">
              <X className="h-[18px] w-[18px]" />
            </button>
          </div>
          <div role="tablist" className="flex flex-wrap gap-1.5">
            {tabs.map(({ id, label: name, icon: Icon }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={activeTab === id}
                onClick={() => onTab(id)}
                className={`${activeTab === id ? 'pill-primary' : 'pill-quiet'} !gap-1 !px-2.5 !py-1.5`}
              >
                <Icon className="h-4 w-4" />
                <span>{name}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto bg-panel p-5 space-y-5">{children}</div>

        <div className="flex justify-end border-t border-line bg-card px-6 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-accent px-5 py-2 text-xs font-semibold text-white hover:bg-accent-hi transition"
          >
            Tamam
          </button>
        </div>
      </div>
    </Backdrop>
  );
}
