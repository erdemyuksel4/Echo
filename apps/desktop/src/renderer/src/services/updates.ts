import { p2pFileTransferService } from './p2pFileTransfer';
import { useChatWindowStore } from '../stores/useChatWindowStore';
import { useOutboxStore } from '../stores/useOutboxStore';
import { isOverlayOpen } from '../stores/useOverlayStore';
import { usePanelWindowStore } from '../stores/usePanelWindowStore';
import { useScreenShareStore } from '../stores/useScreenShareStore';
import { useVoiceStore } from '../stores/useVoiceStore';

const CHECK_GAP_MS = 5 * 60_000;
/** GitHub can take a moment until it offers a release that was just uploaded. */
const RELEASE_RETRY_MS = 60_000;
const RELEASE_RETRIES = 5;
const IDLE_CHECK_MS = 10_000;
const IDLE_CHECKS_NEEDED = 6;
const INSTALLED_KEY = 'echo_auto_installed_version';

let lastCheck = -Infinity;
let plannedCheck: ReturnType<typeof setTimeout> | null = null;

async function check(): Promise<string | undefined> {
  lastCheck = Date.now();
  try {
    return (await window.echoApi?.checkForUpdates())?.version;
  } catch (err) {
    console.warn('[Echo Updater] Check failed:', err);
    return undefined;
  }
}

/** The server announces a release only once, so one may have been missed without a connection. */
export function checkAfterReconnect(): void {
  // A connection that keeps breaking must not ask GitHub every time.
  plannedCheck ??= setTimeout(
    () => {
      plannedCheck = null;
      void check();
    },
    Math.max(0, lastCheck + CHECK_GAP_MS - Date.now()),
  );
}

/** The server says that this version has just been released. */
export async function handleAnnouncedRelease(
  version: string | undefined,
  retries = RELEASE_RETRIES,
): Promise<void> {
  const found = await check();
  if (!version || found === version || retries === 0) return;
  setTimeout(() => void handleAnnouncedRelease(version, retries - 1), RELEASE_RETRY_MS);
}

function hasUnsentText(): boolean {
  const fields = document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
    'textarea, input:not([type]), input[type="text"]',
  );
  return (
    Object.values(useChatWindowStore.getState().drafts).some((text) => text.trim() !== '') ||
    [...fields].some((field) => field.value.trim() !== '')
  );
}

/** Whether a restart now would interrupt nothing and lose nothing. */
export function isIdle(): boolean {
  return (
    !isOverlayOpen() &&
    !useVoiceStore.getState().currentChannelId &&
    !useScreenShareStore.getState().viewingShare &&
    Object.keys(usePanelWindowStore.getState().hosts).length === 0 &&
    useOutboxStore.getState().messages.length === 0 &&
    !p2pFileTransferService.isInUse() &&
    !hasUnsentText()
  );
}

/** Each version is tried once by itself; if that fails, it would fail again and again. */
function claimInstall(version: string): boolean {
  try {
    if (localStorage.getItem(INSTALLED_KEY) === version) return false;
    localStorage.setItem(INSTALLED_KEY, version);
    return true;
  } catch {
    return false;
  }
}

/** Installs a downloaded update as soon as nobody has used Echo for a minute. */
export function startAutoInstall(): () => void {
  if (!window.echoApi) return () => undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  const stopListening = window.echoApi.onUpdateDownloaded(({ version }) => {
    clearInterval(timer);
    let idleChecks = 0;
    timer = setInterval(() => {
      idleChecks = isIdle() ? idleChecks + 1 : 0;
      if (idleChecks < IDLE_CHECKS_NEEDED) return;
      clearInterval(timer);
      if (claimInstall(version)) window.echoApi.installUpdateQuietly();
    }, IDLE_CHECK_MS);
  });
  return () => {
    clearInterval(timer);
    stopListening();
  };
}
