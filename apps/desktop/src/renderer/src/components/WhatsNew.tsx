import React, { useEffect, useState } from 'react';
import { useEscapeClose } from '../hooks/useEscapeClose';
import { markVersionSeen, notesSince, seenVersion, type ReleaseNotes } from '../services/whatsNew';
import { useAuthStore } from '../stores/useAuthStore';
import { useOverlayStore } from '../stores/useOverlayStore';

/** Says once after an update what has changed, the next time the panels are open. */
export const WhatsNew: React.FC = () => {
  const isLoaded = useAuthStore((s) => s.isLoaded);
  const isOpen = useOverlayStore((s) => s.mode === 'open');
  const [current, setCurrent] = useState('');
  const [releases, setReleases] = useState<ReleaseNotes[]>([]);

  useEffect(() => {
    if (!isLoaded) return;
    // Somebody without an account has just installed Echo; to them everything is new.
    const isNewcomer = !useAuthStore.getState().identity;
    void window.echoApi?.getAppInfo().then(({ appVersion }) => {
      const found = isNewcomer ? [] : notesSince(seenVersion(), appVersion);
      setCurrent(appVersion);
      setReleases(found);
      if (found.length === 0) markVersionSeen(appVersion);
    });
  }, [isLoaded]);

  const isShown = isOpen && releases.length > 0;
  const close = (): void => {
    markVersionSeen(current);
    setReleases([]);
  };
  useEscapeClose(isShown, close);
  if (!isShown) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div
        role="dialog"
        aria-label="Echo güncellendi"
        className="flex max-h-[80vh] w-full max-w-md flex-col rounded-2xl bg-panel p-5"
      >
        <h2 className="panel-title">Echo güncellendi</h2>
        <div className="my-4 min-h-0 space-y-4 overflow-y-auto">
          {releases.map(({ version, notes }) => (
            <section key={version}>
              <h3 className="mb-2 text-xs font-semibold text-accent-soft">v{version}</h3>
              <ul className="list-disc space-y-1.5 pl-5 text-sm text-fg">
                {notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <button type="button" autoFocus onClick={close} className="pill-primary self-end">
          Tamam
        </button>
      </div>
    </div>
  );
};
