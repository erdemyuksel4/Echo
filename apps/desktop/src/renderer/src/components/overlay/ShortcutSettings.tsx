import React from 'react';
import { Headphones, Mic, PhoneOff, PictureInPicture2, Video, type LucideIcon } from 'lucide-react';
import { SHORTCUT_ACTIONS, type ShortcutAction } from '@echo/shared';
import { useOverlayStore } from '../../stores/useOverlayStore';
import { HotkeyRow } from './HotkeyRow';

const ROWS: Record<ShortcutAction, { label: string; icon: LucideIcon }> = {
  mute: { label: 'Mikrofonu kapat / aç', icon: Mic },
  deafen: { label: 'Kulaklığı kapat / aç', icon: Headphones },
  camera: { label: 'Kamerayı aç / kapat', icon: Video },
  leave: { label: 'Ses kanalından ayrıl', icon: PhoneOff },
};

export const ShortcutSettings: React.FC = () => {
  const { hotkey, hotkeyRegistered, shortcuts, unavailableShortcuts } = useOverlayStore();
  const { overlay } = window.echoApi;
  return (
    <div className="space-y-3">
      <div className="rounded-xl bg-card py-1.5">
        <HotkeyRow
          icon={PictureInPicture2}
          label="Echo'yu aç / kapat"
          hotkey={hotkey}
          isRegistered={hotkeyRegistered}
          onAssign={overlay.setHotkey}
        />
        {SHORTCUT_ACTIONS.map((action) => (
          <HotkeyRow
            key={action}
            {...ROWS[action]}
            hotkey={shortcuts[action]}
            isRegistered={!unavailableShortcuts.includes(action)}
            onAssign={(next) => overlay.setShortcut(action, next)}
            onClear={() => void overlay.setShortcut(action, null)}
          />
        ))}
      </div>

      <p className="rounded-xl bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
        Atadığın tuş oyuna ve diğer programlara gitmez. Oyunda kullanmadığın bir tuş seç. Oyunu
        yönetici olarak açtıysan tuşlar çalışmayabilir.
      </p>
      <p className="px-1 text-xs text-fg-mute">
        Tuşlar oyundayken de çalışır: bir kez basınca kapatır, tekrar basınca açar. Mikrofon,
        kulaklık ve kamera için bir ses kanalında olman gerekir.
      </p>
      <p className="px-1 text-xs text-fg-mute">
        Paneller açıkken 1 sohbeti, 2 ses kanalını, 3 gelen kutusunu gösterir. Yazı yazarken Alt+1,
        Alt+2, Alt+3 kullan.
      </p>
    </div>
  );
};
