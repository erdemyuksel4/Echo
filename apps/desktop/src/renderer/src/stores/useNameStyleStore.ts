import { create } from 'zustand';
import type { NameStyle } from '@echo/shared';

/** The color and font people have chosen for their names, by user id. */
export const useNameStyleStore = create<{ styles: Record<string, NameStyle> }>(() => ({
  styles: {},
}));
