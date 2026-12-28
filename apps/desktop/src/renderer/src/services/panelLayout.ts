import { findDropTarget, SlotIdSchema, type DropTarget, type SlotId } from '@echo/shared';

export const SIZE_MODE_LABELS = { flex: 'Esnek', fill: 'Kapla', minimal: 'Minimal' } as const;

export function slotElement(id: SlotId): HTMLElement | null {
  return document.querySelector(`[data-slot="${id}"]`);
}

/** Where a panel would land when it is dropped at this point. */
export function dropTargetAt(id: SlotId, point: { x: number; y: number }): DropTarget | null {
  const boxes = [...document.querySelectorAll<HTMLElement>('[data-slot]')].flatMap((element) => {
    const slot = SlotIdSchema.safeParse(element.dataset.slot);
    if (!slot.success || slot.data === id) return [];
    const { left, top, right, bottom } = element.getBoundingClientRect();
    return [{ id: slot.data, left, top, right, bottom }];
  });
  return findDropTarget(boxes, point);
}
