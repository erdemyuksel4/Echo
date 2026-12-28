import type React from 'react';
import { create } from 'zustand';

export interface CardUser {
  userId: string;
  displayName: string;
  avatarColor?: string;
}

interface OpenCard {
  /** Tells one opening from the next, so the card starts fresh. */
  id: number;
  host: Window;
  position: { x: number; y: number };
  user: CardUser;
}

export const useProfileCardStore = create<{ card: OpenCard | null }>(() => ({ card: null }));

let lastId = 0;

/** Opens the small profile card at the pointer, in the window that was clicked. */
export function openProfileCard(event: React.MouseEvent, user: CardUser): void {
  event.stopPropagation();
  const element = event.currentTarget;
  const host = element.ownerDocument.defaultView ?? window;
  let position = { x: event.clientX, y: event.clientY };
  // Pressing Enter on a button gives no pointer position.
  if (position.x === 0 && position.y === 0) {
    const box = element.getBoundingClientRect();
    position = { x: box.right, y: box.top };
  }
  useProfileCardStore.setState({ card: { id: ++lastId, host, position, user } });
}

export const closeProfileCard = (): void => useProfileCardStore.setState({ card: null });
