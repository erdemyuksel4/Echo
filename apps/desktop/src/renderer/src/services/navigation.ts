import { useChatStore } from '../stores/useChatStore';
import { useDmStore, type ActivePeer } from '../stores/useDmStore';
import { NavigationHistory } from './navigationHistory';
import { selectGroup } from './views';

/** A channel, a direct conversation, or with neither the inbox. */
interface Place {
  groupId: string | null;
  channelId: string | null;
  peer: ActivePeer | null;
}

const history = new NavigationHistory<Place>(
  (a, b) =>
    a.groupId === b.groupId && a.channelId === b.channelId && a.peer?.peerId === b.peer?.peerId,
);

function currentPlace(): Place | null {
  const { activeGroupId, activeChannelId } = useChatStore.getState();
  if (!activeGroupId) {
    return { groupId: null, channelId: null, peer: useDmStore.getState().activePeer };
  }
  // The channels of a group that opens for the first time are still on their way.
  if (!activeChannelId) return null;
  return { groupId: activeGroupId, channelId: activeChannelId, peer: null };
}

function exists({ groupId, channelId, peer }: Place): boolean {
  if (peer) return useDmStore.getState().threads.some((t) => t.peerId === peer.peerId);
  if (!groupId) return true;
  const { groups, groupSnapshots } = useChatStore.getState();
  const channels = groupSnapshots[groupId]?.channels ?? [];
  return groups.some((g) => g.id === groupId) && channels.some((c) => c.id === channelId);
}

/** Shows the place visited before (-1) or after (1) this one. */
export function navigate(step: 1 | -1): void {
  const here = currentPlace();
  if (here) history.visit(here);
  const place = history.move(step, exists);
  if (!place) return;
  const { activeGroupId, setActiveGroup, setActiveChannel } = useChatStore.getState();
  if (!place.groupId) {
    setActiveGroup(null);
    useDmStore.getState().setActivePeer(place.peer);
    return;
  }
  if (activeGroupId !== place.groupId) selectGroup(place.groupId);
  useDmStore.getState().setActivePeer(null);
  setActiveChannel(place.channelId);
}

/** Remembers what is shown. Returns a cleanup function. */
export function trackNavigation(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  // One click changes the group, the person and the channel in turn; only the end counts.
  const remember = (): void => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const place = currentPlace();
      if (place) history.visit(place);
    }, 0);
  };
  remember();
  const stops = [useChatStore.subscribe(remember), useDmStore.subscribe(remember)];
  return () => {
    clearTimeout(timer);
    stops.forEach((stop) => stop());
  };
}
