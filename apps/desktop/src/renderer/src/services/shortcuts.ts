import { comboTypesText, type ShortcutAction } from '@echo/shared';
import { useOverlayStore } from '../stores/useOverlayStore';
import { useVoiceStore } from '../stores/useVoiceStore';
import { usePanelWindowStore } from '../stores/usePanelWindowStore';
import { joinLastVoiceChannel } from './lastVoiceChannel';
import { navigate } from './navigation';
import { soundService } from './sound';
import { isTypingInEcho } from './typing';
import { webrtcService } from './webrtc';

const isInVoice = (): boolean => useVoiceStore.getState().currentChannelId !== null;

/** Going back unseen, during a game, would only surprise the person later. */
const isChatOnScreen = (): boolean =>
  useOverlayStore.getState().mode === 'open' ||
  usePanelWindowStore.getState().hosts.chat !== undefined;

interface Action {
  /** Where the key means something; elsewhere a stray press does nothing. */
  canRun: () => boolean;
  run: () => void;
}

const inVoice = (run: () => void): Action => ({ canRun: isInVoice, run });
const onScreen = (run: () => void): Action => ({ canRun: isChatOnScreen, run });

const ACTIONS: Record<Exclude<ShortcutAction, 'pushToMute'>, Action> = {
  mute: inVoice(() => webrtcService.toggleMute()),
  deafen: inVoice(() => webrtcService.toggleDeafen()),
  inputMode: inVoice(() => {
    const isOpenMic = useVoiceStore.getState().inputMode === 'vad';
    webrtcService.setInputMode(isOpenMic ? 'ptt' : 'vad');
    soundService.play(isOpenMic ? 'mute' : 'unmute');
  }),
  camera: inVoice(() => {
    webrtcService
      .toggleCamera()
      .catch((err: unknown) => console.warn('Camera could not be switched:', err));
  }),
  joinVoice: { canRun: () => !isInVoice(), run: joinLastVoiceChannel },
  leave: inVoice(() => webrtcService.leave()),
  back: onScreen(() => navigate(-1)),
  forward: onScreen(() => navigate(1)),
};

/** Opens or closes Echo, unless the key is only writing in one of its windows. */
export function runOpenKey(): void {
  const { mode, openKey } = useOverlayStore.getState();
  if (openKey && comboTypesText(openKey.combo) && isTypingInEcho()) return;
  const { overlay } = window.echoApi;
  void (mode === 'open' ? overlay.close() : overlay.open());
}

/** A key that types is left alone while somebody writes in Echo. */
function isOnlyTyping(action: ShortcutAction): boolean {
  const binding = useOverlayStore.getState().shortcuts[action];
  return binding !== null && comboTypesText(binding.combo) && isTypingInEcho();
}

export function runShortcut(action: ShortcutAction): void {
  if (action === 'pushToMute' || isOnlyTyping(action)) return;
  const { canRun, run } = ACTIONS[action];
  if (canRun()) run();
}

/** Letting go always counts, so the microphone cannot stay silent. */
export function runPushToMute(isHeld: boolean): void {
  if (isHeld && (!isInVoice() || isOnlyTyping('pushToMute'))) return;
  webrtcService.setPushMuted(isHeld);
}
