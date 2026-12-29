import { create } from 'zustand';

/** What Echo shows by itself, remembered on this device. */
export interface AlertSettings {
  /** Notifications of the operating system. */
  desktop: boolean;
  /** The start of the message beside the widget, on top of a game. */
  popup: boolean;
  /** The people in the voice channel and unread messages, while the panels are closed. */
  widget: boolean;
}

const KEYS: Record<keyof AlertSettings, string> = {
  desktop: 'echo_notifications_enabled',
  popup: 'echo_message_popup_enabled',
  widget: 'echo_widget_enabled',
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
  widget: load(KEYS.widget),
}));

export function setAlertSetting(name: keyof AlertSettings, isOn: boolean): void {
  useAlertSettingsStore.setState({ [name]: isOn });
  try {
    localStorage.setItem(KEYS[name], String(isOn));
  } catch {
    // The choice then lasts until the app closes
  }
}
