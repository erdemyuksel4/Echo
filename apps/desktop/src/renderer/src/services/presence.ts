import { PRESENCE_MODES } from '@echo/shared';
import type { MenuItems } from '../components/ui/ContextMenu';
import { useChatStore } from '../stores/useChatStore';
import { PRESENCE_LOOKS, setOwnPresence, usePresenceStore } from '../stores/usePresenceStore';
import { wsService } from './websocket';

export function presenceItems(): MenuItems {
  const { mode: current } = usePresenceStore.getState();
  return PRESENCE_MODES.map((mode) => ({
    label: mode === 'busy' ? 'Meşgul (bildirim yok)' : PRESENCE_LOOKS[mode].label,
    isChecked: mode === current,
    onSelect: () => {
      setOwnPresence(mode);
      // Groups that are not connected right now learn it when they sign in.
      for (const { id } of useChatStore.getState().groups) {
        if (wsService.isConnected(id)) wsService.sendPresence(id, mode);
      }
    },
  }));
}
