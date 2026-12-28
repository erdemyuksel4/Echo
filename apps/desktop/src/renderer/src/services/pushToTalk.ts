import { comboTypesText, isKeyCombo, KeyTracker } from '@echo/shared';
import { isTypingInEcho } from './typing';
import { webrtcService } from './webrtc';

interface Options {
  combo: string;
  releaseDelay: number;
  /** The key helper runs, so the key also works in games. */
  hasKeyHelper: boolean;
  hosts: Window[];
}

/** Transmits while the chosen key is held. Returns a cleanup function. */
export function startPushToTalk({ combo, releaseDelay, hasKeyHelper, hosts }: Options): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const setHeld = (isHeld: boolean): void => {
    if (isHeld && comboTypesText(combo) && isTypingInEcho()) return;
    clearTimeout(timer);
    if (isHeld) webrtcService.setPttActive(true);
    else timer = setTimeout(() => webrtcService.setPttActive(false), releaseDelay);
  };
  const stopTalking = (): void => {
    clearTimeout(timer);
    webrtcService.setPttActive(false);
  };

  const { overlay } = window.echoApi;
  if (hasKeyHelper && isKeyCombo(combo)) {
    const stopListening = overlay.onPushToTalk(setHeld);
    void overlay.setPushToTalk(combo);
    return () => {
      stopListening();
      void overlay.setPushToTalk(null);
      stopTalking();
    };
  }

  // Without the helper the key works while one of Echo's windows has the focus.
  const tracker = new KeyTracker<'talk'>();
  tracker.setBindings([{ id: 'talk', combo }]);
  const press = (e: KeyboardEvent): void => {
    if (tracker.press(e.code).length > 0) setHeld(true);
  };
  const release = (e: KeyboardEvent): void => {
    if (tracker.release(e.code).length > 0) setHeld(false);
  };
  const lose = (): void => {
    if (tracker.reset().length > 0) setHeld(false);
  };
  const windows = [window, ...hosts];
  for (const host of windows) {
    host.addEventListener('keydown', press);
    host.addEventListener('keyup', release);
    host.addEventListener('blur', lose);
  }
  return () => {
    for (const host of windows) {
      host.removeEventListener('keydown', press);
      host.removeEventListener('keyup', release);
      host.removeEventListener('blur', lose);
    }
    stopTalking();
  };
}
