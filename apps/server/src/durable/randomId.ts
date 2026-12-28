/** Without I, L, O and U, so a code can be read aloud and typed. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Every character carries 5 bits from the platform's secure generator. */
export function randomText(length: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => ALPHABET[b & 31]).join('');
}

/** A number below `limit`, every one equally likely. */
export function randomBelow(limit: number): number {
  const highest = Math.floor(2 ** 32 / limit) * limit;
  const value = new Uint32Array(1);
  do {
    crypto.getRandomValues(value);
  } while (value[0]! >= highest);
  return value[0]! % limit;
}

/** Sorts by creation time, like the ids older versions stored. */
export function timeSortedId(now: number): string {
  return now.toString(36).toUpperCase() + randomText(12);
}
