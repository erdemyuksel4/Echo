import React from 'react';
import { Keyboard, TriangleAlert } from 'lucide-react';
import { useOverlayStore } from '../../stores/useOverlayStore';

/** Explains the hotkey once, and warns whenever it could not be registered. */
export const OverlayNotice: React.FC = () => {
  const { hotkey, hotkeyRegistered, introSeen, isAppWindow, openSettings } = useOverlayStore();
  if (hotkeyRegistered && (introSeen || isAppWindow)) return null;

  const Icon = hotkeyRegistered ? Keyboard : TriangleAlert;
  return (
    <div role="status" className="panel flex shrink-0 items-center gap-4 self-center px-5 py-3">
      <Icon
        className={`h-5 w-5 shrink-0 ${hotkeyRegistered ? 'text-accent-soft' : 'text-amber-400'}`}
      />
      <p className="text-xs text-fg-soft">
        {hotkeyRegistered ? (
          <>
            Echo artık ekranın kenarında duruyor. <strong className="text-white">{hotkey}</strong>{' '}
            ile açılır, aynı tuş veya Esc ile kapanır.
          </>
        ) : (
          <>
            <strong className="text-white">{hotkey}</strong> kısayolunu başka bir uygulama
            kullanıyor. Yeni bir kısayol seç veya Echo&apos;yu saatin yanındaki simgeden aç.
          </>
        )}
      </p>
      {hotkeyRegistered ? (
        <button
          type="button"
          className="pill-primary shrink-0"
          onClick={() => void window.echoApi.overlay.setIntroSeen()}
        >
          Anladım
        </button>
      ) : (
        <button
          type="button"
          className="pill-primary shrink-0"
          onClick={() => openSettings('shortcuts')}
        >
          Kısayol seç
        </button>
      )}
    </div>
  );
};
