import { create } from 'zustand';
import type { SealedIdentity, UserProfile } from '@echo/shared';

export type StoredIdentityProfile = UserProfile & { publicKeyHex: string };

interface AuthState {
  identity: StoredIdentityProfile | null;
  isLoaded: boolean;
  /** An account file exists but cannot be read, so a new account must not be the first offer. */
  isDamaged: boolean;
  /** False when the system has no key store and the private key lies unprotected on disk. */
  isKeyProtected: boolean;
  loadIdentity: () => Promise<void>;
  createIdentity: (displayName: string, avatarColor: string) => Promise<void>;
  receiveIdentity: (sealed: SealedIdentity) => Promise<void>;
  rename: (displayName: string) => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => {
  const loadIdentity = async (): Promise<void> => {
    try {
      const state = await window.echoApi.getIdentityState();
      set({
        identity: state.status === 'ready' ? state.identity : null,
        isDamaged: state.status === 'damaged',
        isKeyProtected: state.status !== 'ready' || state.isProtected,
        isLoaded: true,
      });
    } catch (err) {
      // Not knowing is not the same as having no account.
      console.error('Failed to load identity:', err);
      set({ isLoaded: true, isDamaged: true });
    }
  };

  return {
    identity: null,
    isLoaded: false,
    isDamaged: false,
    isKeyProtected: true,
    loadIdentity,

    createIdentity: async (displayName, avatarColor) => {
      await window.echoApi.createIdentity(displayName, avatarColor);
      await loadIdentity();
    },

    rename: async (displayName) => {
      const identity = await window.echoApi.renameIdentity(displayName);
      if (!identity) throw new Error('Name could not be saved');
      set({ identity });
    },

    receiveIdentity: async (sealed) => {
      await window.echoApi.finishDeviceLink(sealed);
      await loadIdentity();
    },
  };
});
