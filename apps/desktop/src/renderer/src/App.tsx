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
import { StreamPanel } from './components/panels/StreamPanel';
import { VoiceWindowPanel } from './components/panels/VoiceWindowPanel';
import { ContextMenuHost } from './components/ui/ContextMenuHost';
import { AppDialogs } from './components/AppDialogs';
import { useClickThrough } from './hooks/useClickThrough';
import { useStreamWindow } from './hooks/useStreamWindow';
import { listenForMenus } from './services/menus/fallbackMenu';
import { useDmStore } from './stores/useDmStore';
import { usePanelWindowStore } from './stores/usePanelWindowStore';
import { MemberList } from './components/MemberList';
import { DirectMessagesView } from './components/DirectMessagesView';
import { VoiceStageView } from './components/VoiceStageView';
import { SettingsModal } from './components/SettingsModal';
import { OverlayNotice } from './components/overlay/OverlayNotice';
import { PassiveOverlay } from './components/overlay/OverlayWidget';
import { WidgetPlacementEditor } from './components/overlay/WidgetPlacementEditor';
import { startOverlay } from './services/overlay';
import { useOverlayStore } from './stores/useOverlayStore';
import { UpdateNotification } from './components/UpdateNotification';
import { MusicPlayerWidget } from './components/music/MusicPlayerWidget';
import { MusicModal } from './components/music/MusicModal';
import { webrtcService } from './services/webrtc';
import { SERVER_HTTP_URL } from './config';

import { wsService } from './services/websocket';
import { dmWebSocketService } from './services/dmWebsocket';

export const App: React.FC = () => {
  const { identity, isLoaded, loadIdentity } = useAuthStore();
  const { activeGroupId, activeGroupMeta, connectionStatus, channels, activeChannelId } =
    useChatStore();
  const activePeer = useDmStore((s) => s.activePeer);
  const hosts = usePanelWindowStore((s) => s.hosts);
  const activeChannel = channels.find((c) => c.id === activeChannelId);
  const { mode, clickThrough, isMemberListOpen, isPlacingWidget, settingsTab, closeSettings } =
    useOverlayStore();
  const { inputMode, pttKey, pttReleaseDelay, currentChannelId } = useVoiceStore();

  // Global Push-to-Talk keydown and keyup listeners
  useEffect(() => {
    let pttTimer: ReturnType<typeof setTimeout> | null = null;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (inputMode !== 'ptt' || !currentChannelId) return;

      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      const isModifier =
        [
          'ControlLeft',
          'ControlRight',
          'AltLeft',
          'AltRight',
          'ShiftLeft',
          'ShiftRight',
          'CapsLock',
        ].includes(e.code) || e.code.startsWith('F');

      if (isInput && !isModifier) return;

      if (e.code === pttKey) {
        if (pttTimer) {
          clearTimeout(pttTimer);
          pttTimer = null;
        }
        webrtcService.setPttActive(true);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (inputMode !== 'ptt' || !currentChannelId) return;

      if (e.code === pttKey) {
        if (pttTimer) clearTimeout(pttTimer);
        pttTimer = setTimeout(() => {
          webrtcService.setPttActive(false);
          pttTimer = null;
        }, pttReleaseDelay);
      }
    };

    // The key also has to work while a detached panel has the focus.
    const documents = [document, ...Object.values(hosts).map((host) => host.document)];
    for (const target of documents) {
      target.addEventListener('keydown', handleKeyDown);
      target.addEventListener('keyup', handleKeyUp);
    }

    return () => {
      for (const target of documents) {
        target.removeEventListener('keydown', handleKeyDown);
        target.removeEventListener('keyup', handleKeyUp);
      }
      if (pttTimer) clearTimeout(pttTimer);
    };
  }, [inputMode, pttKey, pttReleaseDelay, currentChannelId, hosts]);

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
    if (!identity) return;

    void (async () => {
      try {
        const { getSignedAuthHeaders } = await import('./services/signedFetch');
        const headers = await getSignedAuthHeaders('user-groups');
        const res = await fetch(`${SERVER_HTTP_URL}/api/users/${identity.userId}/groups`, {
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
  }, [identity]);

  useEffect(() => startOverlay(), []);
  useEffect(() => listenForMenus(window), []);

  const voiceChannel = activeChannel?.type === 'voice' ? activeChannel : null;
  useStreamWindow(voiceChannel?.id ?? null);
  useClickThrough();
  const isOpen = mode === 'open';
  const isConnecting = connectionStatus === 'connecting';

  // Panels are hidden rather than unmounted while passive, so drafts, scroll positions
  // and watched streams survive closing the overlay.
  return (
    <>
      <ContextMenuHost />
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
            ? `fixed inset-0 flex select-none items-center justify-center p-6 text-fg ${
                clickThrough ? '' : 'bg-black/45'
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
            className="flex h-full max-h-[980px] w-full max-w-[1500px] flex-col gap-3"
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

            <div data-empty className="flex min-h-0 flex-1 items-start gap-3">
              <DockablePanel id="servers">
                <Sidebar />
              </DockablePanel>
              <DockablePanel id="channels">
                <ChannelList />
              </DockablePanel>
              {!hosts.voice && voiceChannel && activeGroupMeta && (
                <VoiceStageView channel={voiceChannel} group={activeGroupMeta} />
              )}
              {!hosts.chat && activeGroupId && !voiceChannel && (
                <ChatArea channelId={activeChannelId} />
              )}
              {!hosts.chat && !activeGroupId && activePeer && <DmChatArea peer={activePeer} />}
              <DockablePanel
                id="inbox"
                isDocked={!activeGroupId && (!activePeer || Boolean(hosts.chat))}
              >
                <DirectMessagesView />
              </DockablePanel>
              <DockablePanel id="members" isDocked={isMemberListOpen && Boolean(activeGroupId)}>
                <MemberList />
              </DockablePanel>
              <DockablePanel id="chat" isDocked={false}>
                <ConversationPanel />
              </DockablePanel>
              <DockablePanel id="voice" isDocked={false}>
                <VoiceWindowPanel />
              </DockablePanel>
              <DockablePanel id="stream" isDocked={false}>
                <StreamPanel />
              </DockablePanel>
            </div>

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
