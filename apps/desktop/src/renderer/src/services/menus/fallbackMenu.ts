import { EyeOff, Power, Settings } from 'lucide-react';
import { PANEL_WINDOWS, PanelIdSchema } from '@echo/shared';
import { panelMenuItems } from '../../components/panels/PanelDockStrip';
import type { MenuItems } from '../../components/ui/ContextMenu';
import { openMenu } from '../../stores/useMenuStore';
import { setAlertSetting, useAlertSettingsStore } from '../../stores/useAlertSettingsStore';
import { useOverlayStore } from '../../stores/useOverlayStore';
import { inputMenuItems, targetMenuItems } from './editMenus';

export function echoMenuItems(): MenuItems {
  const { clickThrough, hotkey, isAppWindow, openSettings } = useOverlayStore.getState();
  const { widget } = useAlertSettingsStore.getState();
  return [
    !isAppWindow && {
      label: 'Oyundayken widget',
      isChecked: widget,
      onSelect: () => setAlertSetting('widget', !widget),
    },
    !isAppWindow && {
      label: 'Arkaya tıklama',
      isChecked: clickThrough,
      onSelect: () => void window.echoApi.overlay.setClickThrough(!clickThrough),
    },
    { label: 'Ayarlar', icon: Settings, onSelect: () => openSettings() },
    { type: 'separator' },
    {
      label: `Echo'yu ${isAppWindow ? 'küçült' : 'gizle'} (${hotkey})`,
      icon: EyeOff,
      onSelect: () => void window.echoApi.overlay.close(),
    },
    {
      label: 'Uygulamayı kapat',
      icon: Power,
      isDanger: true,
      onSelect: () => void window.echoApi.quit(),
    },
  ];
}

function handleContextMenu(event: MouseEvent): void {
  // A more specific menu has already been opened.
  if (event.defaultPrevented) return;
  const target = event.target as Element;
  if (target.matches('input:not([type=range]):not([type=checkbox]), textarea')) {
    openMenu(event, 'Yazı', inputMenuItems(target as HTMLInputElement | HTMLTextAreaElement));
    return;
  }
  const items = targetMenuItems(target);
  if (items.length > 0) {
    openMenu(event, 'Echo', items);
    return;
  }
  const isDetached = target.ownerDocument !== document;
  const area = isDetached ? target.ownerDocument.body : target.closest('.panel');
  const strip = area?.querySelector<HTMLElement>('[data-dock-strip]');
  const panel = PanelIdSchema.safeParse(strip?.dataset.dockStrip);
  if (panel.success) {
    openMenu(event, PANEL_WINDOWS[panel.data].title, panelMenuItems(panel.data, isDetached));
  } else if (!target.closest('.fixed.inset-0.z-50')) {
    openMenu(event, 'Echo', echoMenuItems());
  }
}

/** Gives every place without a menu of its own a fitting one. Returns a cleanup function. */
export function listenForMenus(host: Window): () => void {
  const { document: hostDocument } = host;
  hostDocument.addEventListener('contextmenu', handleContextMenu);
  return () => hostDocument.removeEventListener('contextmenu', handleContextMenu);
}
