/** Words after an @ that address everybody. The app writes the Turkish one. */
export const EVERYONE_NAMES = ['herkes', 'everyone', 'here'];

const isWordCharacter = (character: string | undefined): boolean =>
  character !== undefined && /[\p{L}\p{N}_]/u.test(character);

function includesMention(text: string, name: string): boolean {
  const mention = `@${name}`;
  for (let at = text.indexOf(mention); at !== -1; at = text.indexOf(mention, at + 1)) {
    // "@Ali" is neither in "@Alican" nor in "posta@Ali".
    if (!isWordCharacter(text[at - 1]) && !isWordCharacter(text[at + mention.length])) return true;
  }
  return false;
}

/** Whether a readable text addresses this person, by name or together with everybody. */
export function isMentioned(text: string, displayName: string | undefined): boolean {
  const names = displayName?.trim() ? [...EVERYONE_NAMES, displayName.trim()] : EVERYONE_NAMES;
  // Upper and lower case of I differ between Turkish and other languages; either may match.
  return names.some(
    (name) =>
      includesMention(text.toLowerCase(), name.toLowerCase()) ||
      includesMention(text.toLocaleLowerCase('tr'), name.toLocaleLowerCase('tr')),
  );
}
