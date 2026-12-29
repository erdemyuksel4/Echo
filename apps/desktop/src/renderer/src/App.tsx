import React, { useEffect } from 'react';
import { WifiOff, Loader2 } from 'lucide-react';
import { useAuthStore } from './stores/useAuthStore';
import { useChatStore } from './stores/useChatStore';
import { useVoiceStore } from './stores/useVoiceStore';
import { OnboardingModal } from './components/OnboardingModal';
import { Sidebar } from './components/Sidebar';
import { ChannelList } from './components/ChannelList';
import { ChatArea } from './components/ChatArea';
import { DmChatArea } from './components/DmChatArea';
import { ConversationPanel } from './components/panels/ConversationPanel';
import { DockablePanel } from './components/panels/DockablePanel';
import { PanelLayoutView } from './components/panels/PanelLayoutView';
import { StreamPanel } from './components/panels/StreamPanel';
import { VoiceWindowPanel } from './components/panels/VoiceWindowPanel';
import { ContextMenuHost } from './components/ui/ContextMenuHost';
import { ProfileCardHost } from './components/ProfileCard';
import { AppDialogs } from './components/AppDialogs';
import { useClickThrough } from './hooks/useClickThrough';
import { useStreamWindow } from './hooks/useStreamWindow';
import { listenForMenus } from './services/menus/fallbackMenu';
import { useDmStore } from './stores/useDmStore';
import { useLayoutStore } from './stores/useLayoutStore';
import { usePanelWindowStore } from './stores/usePanelWindowStore';
import { MemberList } from './components/MemberList';
import { DirectMessagesView } from './components/DirectMessagesView';
import { VoiceStageView } from './components/VoiceStageView';
import { SettingsModal } from './components/SettingsModal';
import { OverlayNotice } from './components/overlay/OverlayNotice';
import { PassiveOverlay } from './components/overlay/OverlayWidget';
import { WidgetPlacementEditor } from './components/overlay/WidgetPlacementEditor';
import { startPushToTalk } from './services/pushToTalk';
import { startProfiles } from './services/profiles';
import { startOverlay } from './services/overlay';
import { startUnreadBadge } from './services/unread';
import { startAutoInstall } from './services/updates';
import { useArePanelsShown, useOverlayStore } from './stores/useOverlayStore';
import { TransferPanel } from './components/files/TransferPanel';
import { UpdateNotification } from './components/UpdateNotification';
import { RequiredUpdate } from './components/RequiredUpdate';
import { TitleBar } from './components/TitleBar';
import { WhatsNew } from './components/WhatsNew';
import { MusicPlayerWidget } from './components/music/MusicPlayerWidget';
import { MusicModal } from './components/music/MusicModal';
import { webrtcService } from './services/webrtc';
import { SERVER_HTTP_URL } from './config';

import { wsService } from './services/websocket';
import { dmWebSocketService } from './services/dmWebsocket';

export const App: React.FC = () => {
  const { identity, isLoaded, loadIdentity } = useAuthStore();
  const { groups, activeGroupId, activeGroupMeta, connectionStatus, channels, activeChannelId } =
    useChatStore();
  const activePeer = useDmStore((s) => s.activePeer);
  const hosts = usePanelWindowStore((s) => s.hosts);
  const userId = identity?.userId;
  const activeChannel = channels.find((c) => c.id === activeChannelId);
  const {
    isAppWindow,
    clickThrough,
    hasKeyHelper,
    isMemberListOpen,
    isPlacingWidget,
    settingsTab,
    closeSettings,
  } = useOverlayStore();
  const inputMode = useVoiceStore((s) => s.inputMode);
  const pttKey = useVoiceStore((s) => s.pttKey);
  const pttReleaseDelay = useVoiceStore((s) => s.pttReleaseDelay);
  const currentChannelId = useVoiceStore((s) => s.currentChannelId);

  const isPushToTalk = inputMode === 'ptt' && currentChannelId !== null;
  useEffect(() => {
    if (!isPushToTalk) return;
    return startPushToTalk({
      combo: pttKey,
      releaseDelay: pttReleaseDelay,
      hasKeyHelper,
      hosts: Object.values(hosts),
    });
  }, [isPushToTalk, pttKey, pttReleaseDelay, hasKeyHelper, hosts]);

  useEffect(() => {
    loadIdentity();
    void webrtcService.init();
  }, [loadIdentity]);

  // Connect DM WebSocket as soon as identity is available
  useEffect(() => {
    if (identity) {
      dmWebSocketService.connect();
    }
  }, [identity]);

  // Load and sync user's groups on startup
  useEffect(() => {
    if (!userId) return;

    void (async () => {
      // Chosen before the list is loaded, so that nobody is moved away from where they went since.
      const { groups: known, activeGroupId, setActiveGroup } = useChatStore.getState();
      if (!activeGroupId && known[0]) setActiveGroup(known[0].id);
      try {
        const { getSignedAuthHeaders } = await import('./services/signedFetch');
        const headers = await getSignedAuthHeaders('user-groups');
        const res = await fetch(`${SERVER_HTTP_URL}/api/users/${userId}/groups`, {
          headers,
        });
        const serverGroups: { id: string; name: string }[] = res.ok ? await res.json() : [];
        if (serverGroups && serverGroups.length > 0) {
          const currentGroups = useChatStore.getState().groups;
          const merged = [...currentGroups];
          for (const sg of serverGroups) {
            const idx = merged.findIndex((g) => g.id === sg.id);
            if (idx === -1) {
              merged.push(sg);
            } else {
              merged[idx] = sg; // Update name if changed
            }
          }
          useChatStore.getState().setGroups(merged);

          const currentActive = useChatStore.getState().activeGroupId;
          if (known.length > 0 && !currentActive) return;
          const targetId =
            currentActive && merged.some((g) => g.id === currentActive)
              ? currentActive
              : merged[0]!.id;
          useChatStore.getState().setActiveGroup(targetId);
          wsService.connect(targetId);
        } else {
          const currentActive = useChatStore.getState().activeGroupId;
          if (currentActive) {
            wsService.connect(currentActive);
          }
        }
      } catch {
        const currentActive = useChatStore.getState().activeGroupId;
        if (currentActive) {
          wsService.connect(currentActive);
        }
      }
    })();
  }, [userId]);

  // Messages in groups that are not open arrive as well, with sound and notification
  const groupIds = groups.map((g) => g.id).join('|');
  useEffect(() => {
    if (userId) wsService.keepConnected(groupIds ? groupIds.split('|') : []);
  }, [userId, groupIds]);

  useEffect(() => startOverlay(), []);
  useEffect(() => startProfiles(), []);
  useEffect(() => startAutoInstall(), []);
  useEffect(() => startUnreadBadge(), []);
  useEffect(() => listenForMenus(window), []);

  const voiceChannel = activeChannel?.type === 'voice' ? activeChannel : null;
  useStreamWindow(voiceChannel?.id ?? null);
  useClickThrough();
  // Panels with a height of their own may use the whole screen.
  const isTall = useLayoutStore((s) =>
    Object.values(s.layout.sizes).some(({ mode, height }) => mode === 'fill' || height !== null),
  );
  const isOpen = useArePanelsShown();
  const isConnecting = connectionStatus === 'connecting';

  const hasThread =
    useChatStore((s) => s.activeThreadMessage !== null) &&
    activeGroupId !== null &&
    activeChannel?.type === 'text' &&
    !hosts.chat;

  // One of these at a time takes the main place in the layout.
  const mainPanel = activeGroupId ? (
    voiceChannel ? (
      !hosts.voice &&
      activeGroupMeta && <VoiceStageView channel={voiceChannel} group={activeGroupMeta} />
    ) : (
      !hosts.chat && <ChatArea channelId={activeChannelId} />
    )
  ) : activePeer && !hosts.chat ? (
    <DmChatArea peer={activePeer} />
  ) : (
    !hosts.inbox && <DirectMessagesView />
  );

  // Panels are hidden rather than unmounted while passive, so drafts, scroll positions
  // and watched streams survive closing the overlay.
  return (
    <>
      {isAppWindow && <TitleBar />}
      <ContextMenuHost />
      <ProfileCardHost />
      <WhatsNew />
      <RequiredUpdate />
      {!isOpen && <PassiveOverlay />}
      {isOpen && isPlacingWidget && (
        <div className="fixed inset-0 bg-black/45">
          <WidgetPlacementEditor />
        </div>
      )}

      <div
        data-empty
        className={
          isOpen && !isPlacingWidget
            ? `fixed inset-x-0 bottom-0 top-[var(--title-bar,0px)] flex select-none items-center justify-center text-fg ${
                isAppWindow ? 'bg-ink p-3 pt-0' : clickThrough ? 'p-6' : 'bg-black/45 p-6'
              }`
            : 'hidden'
        }
      >
        {!isLoaded ? (
          <div className="panel flex w-72 flex-col items-center gap-5 p-8">
            <p className="text-lg font-semibold text-white">Echo açılıyor</p>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-card">
              <div className="h-full w-1/2 animate-indeterminate rounded-full bg-accent-hi" />
            </div>
          </div>
        ) : !identity ? (
          <OnboardingModal />
        ) : (
          <div
            data-empty
            className={`flex h-full w-full flex-col gap-3 ${isTall || isAppWindow ? '' : 'max-h-[980px]'}`}
          >
            <OverlayNotice />
            <UpdateNotification />
            {activeGroupId && connectionStatus !== 'connected' && (
              <div
                role="status"
                className="flex items-center gap-2 self-center rounded-full bg-amber-400 px-4 py-2 text-xs font-semibold text-ink"
              >
                {isConnecting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <WifiOff className="h-4 w-4" />
                )}
                {isConnecting
                  ? 'Sunucuya bağlanılıyor...'
                  : 'Bağlantı koptu, yeniden bağlanılıyor...'}
              </div>
            )}

            <PanelLayoutView
              hasThread={hasThread}
              panels={{
                servers: !hosts.servers && <Sidebar />,
                channels: !hosts.channels && <ChannelList />,
                main: mainPanel,
                members: !hosts.members && isMemberListOpen && activeGroupId && <MemberList />,
              }}
            />
            <DockablePanel id="servers">
              <Sidebar />
            </DockablePanel>
            <DockablePanel id="channels">
              <ChannelList />
            </DockablePanel>
            <DockablePanel id="inbox">
              <DirectMessagesView />
            </DockablePanel>
            <DockablePanel id="members">
              <MemberList />
            </DockablePanel>
            <DockablePanel id="chat">
              <ConversationPanel />
            </DockablePanel>
            <DockablePanel id="voice">
              <VoiceWindowPanel />
            </DockablePanel>
            <DockablePanel id="stream">
              <StreamPanel />
            </DockablePanel>

            <TransferPanel />
            <AppDialogs />
            <SettingsModal
              isOpen={settingsTab !== null}
              onClose={closeSettings}
              initialTab={settingsTab ?? 'voice'}
            />
            <MusicPlayerWidget />
            <MusicModal />
          </div>
        )}
      </div>
    </>
  );
};

export default App;
