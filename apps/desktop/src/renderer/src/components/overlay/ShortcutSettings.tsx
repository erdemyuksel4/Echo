import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Headphones,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  PictureInPicture2,
  ToggleLeft,
  Video,
  type LucideIcon,
} from 'lucide-react';
import {
  comboToAccelerator,
  SHORTCUT_ACTIONS,
  type HotkeyResult,
  type KeyBinding,
  type ShortcutAction,
} from '@echo/shared';
import { useOverlayStore } from '../../stores/useOverlayStore';
import { useVoiceStore } from '../../stores/useVoiceStore';
import { HotkeyRow } from './HotkeyRow';

const ROWS: Record<ShortcutAction, { label: string; icon: LucideIcon }> = {
  mute: { label: 'Mikrofonu kapat / aç', icon: Mic },
  pushToMute: { label: 'Basılı tutunca mikrofonu sustur', icon: MicOff },
  deafen: { label: 'Kulaklığı kapat / aç', icon: Headphones },
  inputMode: { label: 'Bas-konuş / ses algılama geçişi', icon: ToggleLeft },
  camera: { label: 'Kamerayı aç / kapat', icon: Video },
  joinVoice: { label: 'Son ses kanalına gir', icon: Phone },
  leave: { label: 'Ses kanalından ayrıl', icon: PhoneOff },
  back: { label: 'Önceki sohbete dön', icon: ArrowLeft },
  forward: { label: 'Sonraki sohbete geç', icon: ArrowRight },
};

export const ShortcutSettings: React.FC = () => {
  const { hotkey, openKey, hotkeyRegistered, shortcuts, unavailableShortcuts, hasKeyHelper } =
    useOverlayStore();
  const { overlay } = window.echoApi;
  // Only the key helper notices when a key is let go.
  const actions = SHORTCUT_ACTIONS.filter((a) => a !== 'pushToMute' || hasKeyHelper);

  const assign = async (
    binding: KeyBinding,
    save: (binding: KeyBinding) => Promise<HotkeyResult>,
  ): Promise<HotkeyResult> => {
    const { inputMode, pttKey } = useVoiceStore.getState();
    if (inputMode === 'ptt' && pttKey === binding.combo) return 'duplicate';
    return save(binding);
  };
  const problemOf = (action: ShortcutAction): 'taken' | 'unsupported' | undefined => {
    if (!unavailableShortcuts.includes(action)) return undefined;
    return comboToAccelerator(shortcuts[action]?.combo ?? '') ? 'taken' : 'unsupported';
  };

  return (
    <div className="space-y-3">
      <div className="rounded-xl bg-card py-1.5">
        <HotkeyRow
          icon={PictureInPicture2}
          label="Echo'yu aç / kapat"
          keyLabel={hotkey}
          combo={openKey?.combo}
          problem={hotkeyRegistered ? undefined : 'taken'}
          onAssign={(binding) => assign(binding, overlay.setOpenKey)}
        />
        {actions.map((action) => (
          <HotkeyRow
            key={action}
            {...ROWS[action]}
            keyLabel={shortcuts[action]?.label ?? null}
            combo={shortcuts[action]?.combo}
            problem={problemOf(action)}
            onAssign={(binding) => assign(binding, (b) => overlay.setShortcut(action, b))}
            onClear={() => void overlay.setShortcut(action, null)}
          />
        ))}
      </div>

      <p className="rounded-xl bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
        {hasKeyHelper
          ? 'Tek tuş, istediğin birleşim ya da fare yan tuşu atayabilirsin. Tuş oyuna da gider, o yüzden oyunda kullanmadığın birini seç. Echo’yu açan tuş, Ctrl veya Alt ile bir harf ya da rakamsa veya bir F tuşuysa oyuna gitmez.'
          : 'Echo’nun tuş programı çalışmıyor. Yalnızca Ctrl veya Alt içeren birleşimler ve F tuşları çalışır, bunlar da oyuna gitmez.'}{' '}
        Oyunu yönetici olarak açtıysan tuşlar çalışmayabilir.
      </p>
      <p className="px-1 text-xs text-fg-mute">
        Tuşlar oyundayken de çalışır: bir kez basınca kapatır, tekrar basınca açar. Mikrofon,
        kulaklık ve kamera için bir ses kanalında olman, sohbetler arasında gezmek için Echo’nun
        açık olması gerekir. Bas-konuş tuşu Ses bölümünde seçilir. Echo’da yazı yazarken, yazı yazan
        tuşlar kısayolu çalıştırmaz.
      </p>
      <p className="px-1 text-xs text-fg-mute">
        Paneller açıkken 1 sohbeti, 2 ses kanalını, 3 gelen kutusunu gösterir. Yazı yazarken Alt+1,
        Alt+2, Alt+3 kullan.
      </p>
    </div>
  );
};
