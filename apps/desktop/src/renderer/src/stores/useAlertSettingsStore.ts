import { create } from 'zustand';

/** How new messages are announced besides the sound, remembered on this device. */
export interface AlertSettings {
  /** Notifications of the operating system. */
  desktop: boolean;
  /** The start of the message beside the widget, on top of a game. */
  popup: boolean;
}

const KEYS: Record<keyof AlertSettings, string> = {
  desktop: 'echo_notifications_enabled',
  popup: 'echo_message_popup_enabled',
};

function load(key: string): boolean {
  try {
    return localStorage.getItem(key) !== 'false';
  } catch {
    return true;
  }
}

export const useAlertSettingsStore = create<AlertSettings>(() => ({
  desktop: load(KEYS.desktop),
  popup: load(KEYS.popup),
}));

export function setAlertSetting(name: keyof AlertSettings, isOn: boolean): void {
  useAlertSettingsStore.setState({ [name]: isOn });
  try {
    localStorage.setItem(KEYS[name], String(isOn));
  } catch {
    // The choice then lasts until the app closes
  }
}
