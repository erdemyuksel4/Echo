import {
  Clipboard,
  Copy,
  ExternalLink,
  Image,
  Link2,
  Maximize2,
  Quote,
  Save,
  Scissors,
  TextSelect,
} from 'lucide-react';
import type { MenuItems } from '../../components/ui/ContextMenu';
import { useChatWindowStore } from '../../stores/useChatWindowStore';
import { showToast } from '../../stores/useMenuStore';

export async function copyText(text: string, host: Window, label = 'Kopyalandı'): Promise<void> {
  if (await window.echoApi.copyToClipboard(text)) showToast(label, host);
}

export function inputMenuItems(input: HTMLInputElement | HTMLTextAreaElement): MenuItems {
  const hasSelection = input.selectionStart !== input.selectionEnd;
  const run = (command: 'cut' | 'copy' | 'paste' | 'selectAll') => (): void => {
    input.focus();
    void window.echoApi.edit.run(command);
  };
  const isLocked = input.readOnly || input.disabled;
  return [
    { label: 'Kes', icon: Scissors, isDisabled: !hasSelection || isLocked, onSelect: run('cut') },
    { label: 'Kopyala', icon: Copy, isDisabled: !hasSelection, onSelect: run('copy') },
    { label: 'Yapıştır', icon: Clipboard, isDisabled: isLocked, onSelect: run('paste') },
    { type: 'separator' },
    { label: 'Tümünü seç', icon: TextSelect, isDisabled: !input.value, onSelect: run('selectAll') },
  ];
}

export function linkMenuItems(link: HTMLAnchorElement, host: Window): MenuItems {
  return [
    // The window's open handler passes https links to the browser and refuses the rest.
    { label: 'Tarayıcıda aç', icon: ExternalLink, onSelect: () => link.click() },
    {
      label: 'Bağlantıyı kopyala',
      icon: Link2,
      onSelect: () => void copyText(link.href, host),
    },
  ];
}

export function addToDraft(conversationId: string, text: string): void {
  const { drafts, setDraft } = useChatWindowStore.getState();
  const draft = drafts[conversationId] ?? '';
  setDraft(conversationId, `${draft}${draft && !draft.endsWith(' ') ? ' ' : ''}${text} `);
}

export function selectionMenuItems(host: Window, conversationId?: string): MenuItems {
  const text = host.getSelection()?.toString().trim() ?? '';
  if (!text) return [];
  return [
    { label: 'Seçimi kopyala', icon: Copy, onSelect: () => void copyText(text, host) },
    conversationId && {
      label: 'Alıntıla',
      icon: Quote,
      onSelect: () => addToDraft(conversationId, `“${text.replace(/\s+/g, ' ')}”`),
    },
  ];
}

const EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
};

async function toPng(image: Blob): Promise<Uint8Array> {
  const bitmap = await createImageBitmap(image);
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
  bitmap.close();
  const png = await canvas.convertToBlob({ type: 'image/png' });
  return new Uint8Array(await png.arrayBuffer());
}

async function withImage(
  url: string,
  host: Window,
  use: (image: Blob) => Promise<void>,
): Promise<void> {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    await use(await response.blob());
  } catch (err) {
    console.warn('Image could not be read:', err);
    showToast('Görsel alınamadı', host);
  }
}

/** For an element marked with data-image-url that opens the image when clicked. */
export function imageMenuItems(element: HTMLElement, host: Window): MenuItems {
  const url = element.dataset.imageUrl ?? '';
  const name = (element.dataset.imageName ?? 'gorsel').replace(/\.[a-z0-9]+$/i, '');
  return [
    { label: 'Görseli aç', icon: Maximize2, onSelect: () => element.click() },
    {
      label: 'Görseli kopyala',
      icon: Image,
      onSelect: () =>
        void withImage(url, host, async (image) => {
          if (await window.echoApi.edit.copyImage(await toPng(image))) {
            showToast('Görsel kopyalandı', host);
          }
        }),
    },
    {
      label: 'Görseli kaydet',
      icon: Save,
      onSelect: () =>
        void withImage(url, host, async (image) => {
          const extension = EXTENSIONS[image.type] ?? 'png';
          const bytes = new Uint8Array(await image.arrayBuffer());
          if (await window.echoApi.edit.saveImage(`${name}.${extension}`, bytes)) {
            showToast('Görsel kaydedildi', host);
          }
        }),
    },
    { label: 'Görsel bağlantısını kopyala', icon: Link2, onSelect: () => void copyText(url, host) },
  ];
}

/** Items for what exactly is under the pointer: a link, an image or selected text. */
export function targetMenuItems(target: Element, conversationId?: string): MenuItems {
  const host = target.ownerDocument.defaultView ?? window;
  const link = target.closest<HTMLAnchorElement>('a[href]');
  const image = target.closest<HTMLElement>('[data-image-url]');
  return [
    ...selectionMenuItems(host, conversationId),
    ...(link ? linkMenuItems(link, host) : []),
    ...(image ? imageMenuItems(image, host) : []),
  ];
}
