import { create } from 'zustand';

/** Set once the server says that this version may no longer write. */
export const useRequiredUpdateStore = create<{ isRequired: boolean }>(() => ({
  isRequired: false,
}));

export const requireUpdate = (): void => useRequiredUpdateStore.setState({ isRequired: true });
