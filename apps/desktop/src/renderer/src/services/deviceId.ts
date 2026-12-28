const STORAGE_KEY = 'echo_device_id';

let deviceId: string | null = null;

/** A random name for this installation. It tells our connections apart, never who we are. */
export function getDeviceId(): string {
  if (deviceId) return deviceId;
  deviceId = crypto.randomUUID();
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) deviceId = stored;
    else localStorage.setItem(STORAGE_KEY, deviceId);
  } catch {
    // The name then lasts until the app closes
  }
  return deviceId;
}
