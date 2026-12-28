import { useChatStore } from '../stores/useChatStore';
import { isPanelDetached, usePanelWindowStore } from '../stores/usePanelWindowStore';
import { useDmStore } from '../stores/useDmStore';
import { useVoiceStore } from '../stores/useVoiceStore';
import { wsService } from './websocket';

let lastGroupId: string | null = null;
const lastTextChannelIds = new Map<string, string>();

function rememberSelection(): void {
  const { activeGroupId, activeChannelId, channels } = useChatStore.getState();
  if (!activeGroupId) return;
  lastGroupId = activeGroupId;
  if (channels.some((c) => c.id === activeChannelId && c.type === 'text')) {
    lastTextChannelIds.set(activeGroupId, activeChannelId!);
  }
}

export function selectGroup(groupId: string): void {
  useDmStore.getState().setActivePeer(null);
  useChatStore.getState().setActiveGroup(groupId);
  wsService.connect(groupId);
}

export function showInbox(): void {
  if (isPanelDetached('inbox')) {
    usePanelWindowStore.getState().hosts.inbox?.focus();
    return;
  }
  useDmStore.getState().setActivePeer(null);
  useChatStore.getState().setActiveGroup(null);
}

/** Opens the last used group when the inbox is showing. Returns false without any group. */
function ensureGroup(preferredId?: string | null): string | null {
  const { activeGroupId, groups } = useChatStore.getState();
  const known = [preferredId, activeGroupId, lastGroupId].find((id) =>
    groups.some((g) => g.id === id),
  );
  const groupId = known ?? groups[0]?.id ?? null;
  if (groupId && groupId !== activeGroupId) selectGroup(groupId);
  return groupId;
}

export function showChat(): void {
  const groupId = ensureGroup();
  if (!groupId) return;
  const { channels, activeChannelId, setActiveChannel } = useChatStore.getState();
  const texts = channels.filter((c) => c.type === 'text');
  if (texts.some((c) => c.id === activeChannelId)) return;
  const target = texts.find((c) => c.id === lastTextChannelIds.get(groupId)) ?? texts[0];
  if (target) setActiveChannel(target.id);
}

/** Shows the joined voice channel, or the group's first one. It never joins by itself. */
export function showVoice(): void {
  const { currentChannelId, currentGroupId } = useVoiceStore.getState();
  if (!ensureGroup(currentChannelId ? currentGroupId : null)) return;
  const { channels } = useChatStore.getState();
  const voices = channels.filter((c) => c.type === 'voice');
  const target = voices.find((c) => c.id === currentChannelId) ?? voices[0];
  if (target) openVoiceChannel(target.id);
}

/** Shows a voice channel in its own window when it has one, else in the main view. */
export function openVoiceChannel(channelId: string): void {
  if (!isPanelDetached('voice')) {
    useChatStore.getState().setActiveChannel(channelId);
    return;
  }
  usePanelWindowStore.setState({ voiceChannelId: channelId });
  usePanelWindowStore.getState().hosts.voice?.focus();
}

const VIEWS: Record<string, () => void> = { '1': showChat, '2': showVoice, '3': showInbox };

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.matches('input, textarea, select');
}

/** 1, 2 and 3 switch views. While typing, or with Alt still held, Alt+1, 2 and 3 do. */
export function handleViewKey(event: KeyboardEvent): boolean {
  const view = VIEWS[event.code.replace(/^(Digit|Numpad)/, '')];
  // AltGr arrives as Ctrl+Alt and types a character on Turkish keyboards.
  if (!view || event.repeat || event.ctrlKey || event.metaKey || event.shiftKey) return false;
  if (!event.altKey && isTyping(event.target)) return false;
  // Dialogs cover the panels, so changing what is behind them would go unnoticed.
  if (document.querySelector('.fixed.inset-0.z-50, [role=menu]')) return false;
  event.preventDefault();
  view();
  return true;
}

export function trackSelection(): () => void {
  rememberSelection();
  return useChatStore.subscribe(rememberSelection);
}
