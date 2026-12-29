const HOST = /^((www|m|music)\.)?youtube\.com$|^youtu\.be$/;

/** The playlist that a pasted link leads to, or null if it is something else. */
export function playlistIdOf(text: string): string | null {
  const link = text.trim();
  if (/\s/.test(link)) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(link) ? link : `https://${link}`);
    const id = url.searchParams.get('list') ?? '';
    return HOST.test(url.hostname) && /^[\w-]{2,64}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}
