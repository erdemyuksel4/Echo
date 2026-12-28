/** Emojis that Windows can draw. Flags are missing, because it shows them as two letters. */
const list = (emojis: string): string[] => emojis.trim().split(/\s+/);

export const EMOJI_GROUPS: { label: string; emojis: string[] }[] = [
  {
    label: 'Yüzler',
    emojis:
      list(`😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 😉 😊 😇 🥰 😍 🤩 😘 😗 😚 😙 🥲 😋 😛 😜 🤪 😝 🤑 🤗 🤭
      🤫 🤔 🤐 🤨 😐 😑 😶 😏 😒 🙄 😬 🤥 😌 😔 😪 🤤 😴 😷 🤒 🤕 🤢 🤮 🤧 🥵 🥶 🥴 😵 🤯 🤠 🥳 🥸 😎 🤓
      🧐 😕 😟 🙁 😮 😯 😲 😳 🥺 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 😈 👿 💀 💩
      🤡 👹 👻 👽 👾 🤖 😺 😸 😹 😻 😼 😽 🙀 😿 😾 🙈 🙉 🙊`),
  },
  {
    label: 'El ve insan',
    emojis:
      list(`👋 🤚 ✋ 🖖 👌 🤌 🤏 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 🖕 👇 👍 👎 ✊ 👊 🤛 🤜 👏 🙌 👐 🤲 🤝 🙏 ✍️
      💅 🤳 💪 🧠 👀 👁️ 👅 👄 🙅 🙆 💁 🙋 🙇 🤦 🤷 👶 🧒 👦 👧 🧑 👨 👩 🧓 👴 👵 👮 🥷 👷 🤴 👸 🎅 🧙
      🧛 🧟 💃 🕺 🏃 🚶 🧍 🛌 👫 👪 🗣️ 👤`),
  },
  {
    label: 'Kalpler ve işaretler',
    emojis:
      list(`❤️ 🧡 💛 💚 💙 💜 🤎 🖤 🤍 💔 💕 💞 💓 💗 💖 💘 💝 💋 💯 💢 💥 💫 💦 💨 💣 💬 💤 ✅ ❌ ❎ ❓
      ❗ ⚠️ 🚫 ⛔ 🔞 ♻️ ➕ ➖ ⬆️ ⬇️ ⬅️ ➡️ 🔄 🔔 🔕 🔊 🔇 🎵 🎶 ⭐ 🌟 ✨ ⚡ 🔥`),
  },
  {
    label: 'Doğa',
    emojis:
      list(`🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐔 🐧 🐦 🐤 🦆 🦅 🦉 🦇 🐺 🐗 🐴 🦄 🐝 🐛 🦋 🐌
      🐞 🐜 🕷️ 🦂 🐢 🐍 🦎 🐙 🦑 🦐 🦀 🐡 🐟 🐬 🐳 🦈 🐊 🐘 🐪 🦒 🐄 🐎 🐑 🐐 🦌 🐕 🐈 🐓 🦃 🐇 🦔 🌵 🎄
      🌲 🌴 🌱 🍀 🍁 🍄 💐 🌷 🌹 🌸 🌻 🌞 🌙 🌍 ☀️ ☁️ 🌧️ ⛈️ ❄️ ⛄ 🌈 🌊 🌪️`),
  },
  {
    label: 'Yiyecek',
    emojis:
      list(`🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🍈 🍒 🍑 🥭 🍍 🥝 🍅 🍆 🥑 🥦 🥒 🌶️ 🌽 🥕 🧄 🧅 🥔 🥐 🍞 🥨 🧀 🥚 🍳
      🥞 🥓 🥩 🍗 🍖 🌭 🍔 🍟 🍕 🥪 🥙 🌮 🌯 🥗 🍝 🍜 🍲 🍣 🍤 🍚 🍦 🍩 🍪 🎂 🍰 🧁 🍫 🍬 🍭 🍿 ☕ 🍵 🥤
      🧋 🧃 🍺 🍻 🥂 🍷 🥃 🍹 🧉`),
  },
  {
    label: 'Oyun ve eğlence',
    emojis:
      list(`🎮 🕹️ 🎲 🎯 🎳 🎰 🧩 ♟️ 🃏 ⚽ 🏀 🏈 ⚾ 🎾 🏐 🎱 🏓 🏸 🥊 🥋 ⛳ 🎣 🎿 🏂 🛹 🏋️ 🚴 🏆 🥇 🥈 🥉 🏅
      🎖️ 🎉 🎊 🎈 🎁 🎤 🎧 🎸 🎹 🥁 🎺 🎻 🎬 🎨 🎭 🎪`),
  },
  {
    label: 'Eşya ve ulaşım',
    emojis:
      list(`📱 💻 🖥️ ⌨️ 🖱️ 💾 📷 🎥 📺 📻 ⏰ ⌛ 🔋 🔌 💡 🔦 💸 💵 💳 💎 🔧 🔨 🛠️ 🔫 🔪 🗡️ ⚔️ 🛡️ 🚬 ⚰️ 💊
      💉 🧻 🚽 🚿 🛁 🔑 🚪 🛏️ 🛋️ 📦 📚 📝 📌 📎 ✂️ 🗑️ 🔒 🔓 👑 🎩 👓 🕶️ 👕 👖 👟 🎒 🚗 🚕 🚌 🏎️ 🚓 🚑
      🚒 🚚 🚜 🏍️ 🚲 🛴 🚀 ✈️ 🚁 ⛵ 🚢 🏠 🏢 🏥 🏫 🏖️ 🏝️ 🏔️ 🌋`),
  },
];

const STORAGE_KEY = 'echo_recent_emojis';
const MAX_RECENT = 16;
const KNOWN = new Set(EMOJI_GROUPS.flatMap((group) => group.emojis));

/** The emojis used last on this computer, newest first. */
export function readRecentEmojis(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(stored) ? stored.filter((e): e is string => KNOWN.has(e as string)) : [];
  } catch {
    return [];
  }
}

export function rememberEmoji(emoji: string): void {
  const recent = [emoji, ...readRecentEmojis().filter((e) => e !== emoji)].slice(0, MAX_RECENT);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(recent));
  } catch {
    // Only the list of recent ones is lost
  }
}

/** Puts an emoji in the place of the selection. */
export function insertAt(
  text: string,
  start: number,
  end: number,
  emoji: string,
): { text: string; cursor: number } {
  return { text: text.slice(0, start) + emoji + text.slice(end), cursor: start + emoji.length };
}
