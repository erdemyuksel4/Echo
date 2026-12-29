import React from 'react';
import {
  AppWindow,
  MessageSquare,
  MousePointerClick,
  Move,
  PanelBottom,
  PictureInPicture2,
  type LucideIcon,
} from 'lucide-react';
import { setAlertSetting, useAlertSettingsStore } from '../../stores/useAlertSettingsStore';
import { useOverlayStore } from '../../stores/useOverlayStore';

const SwitchRow: React.FC<{
  icon: LucideIcon;
  title: string;
  text: string;
  isOn: boolean;
  onChange: (isOn: boolean) => void;
}> = ({ icon: Icon, title, text, isOn, onChange }) => (
  <label className="flex cursor-pointer items-center gap-3 rounded-xl bg-card p-4">
    <Icon className="h-5 w-5 shrink-0 text-accent-soft" />
    <span className="min-w-0 flex-1">
      <span className="block text-sm font-semibold text-white">{title}</span>
      <span className="block text-xs text-fg-mute">{text}</span>
    </span>
    <input
      type="checkbox"
      role="switch"
      checked={isOn}
      onChange={(e) => onChange(e.target.checked)}
      className="h-5 w-5 cursor-pointer accent-accent-hi"
    />
  </label>
);

const ButtonRow: React.FC<{
  icon: LucideIcon;
  title: string;
  text: string;
  button: string;
  onClick: () => void;
}> = ({ icon: Icon, title, text, button, onClick }) => (
  <div className="flex items-center gap-3 rounded-xl bg-card p-4">
    <Icon className="h-5 w-5 shrink-0 text-accent-soft" />
    <div className="min-w-0 flex-1">
      <h3 className="text-sm font-semibold text-white">{title}</h3>
      <p className="text-xs text-fg-mute">{text}</p>
    </div>
    <button
      type="button"
      className="pill shrink-0 bg-raised text-white hover:bg-raised-hi"
      onClick={onClick}
    >
      {button}
    </button>
  </div>
);

export const OverlaySettings: React.FC = () => {
  const { setPlacingWidget, clickThrough, showInTaskbar, isAppWindow } = useOverlayStore();
  const { popup, widget } = useAlertSettingsStore();
  const restart = 'Echo yeniden başlar, sesteysen bağlantın kopar.';

  if (isAppWindow) {
    return (
      <ButtonRow
        icon={AppWindow}
        title="Normal pencere açık"
        text={`Oyunun üstünde görünen şeffaf panellere ve widget'a dönebilirsin. ${restart}`}
        button="Şeffaf panellere dön"
        onClick={() => void window.echoApi.overlay.setAppWindow(false)}
      />
    );
  }

  return (
    <div className="space-y-3">
      <ButtonRow
        icon={AppWindow}
        title="Normal pencere olarak kullan"
        text={`Arka plan şeffaf olmaz, Echo görev çubuğunda durur. Oyunun üstünde paneller ve widget görünmez. ${restart}`}
        button="Pencereye geç"
        onClick={() => void window.echoApi.overlay.setAppWindow(true)}
      />
      <SwitchRow
        icon={PanelBottom}
        title="Görev çubuğunda göster"
        text="Echo'nun simgesi görev çubuğunda durur, tıklayınca Echo açılır veya kapanır"
        isOn={showInTaskbar}
        onChange={(isOn) => void window.echoApi.overlay.setShowInTaskbar(isOn)}
      />
      <SwitchRow
        icon={PictureInPicture2}
        title="Widget'ı göster"
        text="Echo kapalıyken ekranın kenarında sestekiler ve okunmamış mesaj sayısı durur"
        isOn={widget}
        onChange={(isOn) => setAlertSetting('widget', isOn)}
      />
      {widget && (
        <ButtonRow
          icon={Move}
          title="Widget konumu"
          text="Oyundayken sestekilerin görüneceği yer"
          button="Taşı"
          onClick={() => setPlacingWidget(true)}
        />
      )}
      <SwitchRow
        icon={MousePointerClick}
        title="Boş alanlara tıklayınca arkadaki uygulamaya geç"
        text="Echo açıkken panellerin dışına tıklarsan tıklama arkadaki pencereye gider"
        isOn={clickThrough}
        onChange={(isOn) => void window.echoApi.overlay.setClickThrough(isOn)}
      />
      <SwitchRow
        icon={MessageSquare}
        title="Gelen mesajı oyunun üstünde göster"
        text="Gönderen ve mesajın başı 6 saniye görünür. Ekranını paylaşıyorsan izleyenler de görebilir"
        isOn={popup}
        onChange={(isOn) => setAlertSetting('popup', isOn)}
      />
      <p className="rounded-xl bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
        Echo oyunun üstünde görünmüyorsa oyunun görüntü ayarını &quot;Kenarlıksız&quot; yap.
      </p>
    </div>
  );
};
