// End-to-end test of messages, invites, files and screen sharing with two real Electron clients.
//
//   pnpm dev:server                          (in another terminal)
//   pnpm test:chat                           (builds, then runs every scenario)
//   node scripts/chat-e2e.mjs messages       (one scenario, no build)
//
// ECHO_E2E_GIF is a moving GIF for the gifphoto scenario.
// ECHO_E2E_SERVER picks another local server than http://localhost:8787.
/* global window, document, navigator, performance, setInterval, WebSocket, HTMLElement, HTMLInputElement, HTMLTextAreaElement, MouseEvent, Event */
import { createHash, randomBytes } from 'node:crypto';
import {
  closeSync,
  createReadStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client, check, runScenarios, sleep } from './e2e-client.mjs';

// Helpers inside the page. They only use what a person could see and click.
function chatHooks() {
  window.__sent = [];
  const nativeSend = WebSocket.prototype.send;
  WebSocket.prototype.send = function (data) {
    window.__sent.push(String(data));
    if (window.__swallow && String(data).includes(window.__swallow)) return;
    nativeSend.call(this, data);
  };
  window.__fill = (el, value) => {
    const { prototype } = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  window.__messageBox = () =>
    document.querySelector('input[placeholder*="mesaj gönder"], input[placeholder^="Mesaj ekle"]');
  window.__say = async (text) => {
    window.__fill(window.__messageBox(), text);
    await new Promise((r) => setTimeout(r, 80));
    window.__messageBox().form.requestSubmit();
  };
  window.__button = (text) =>
    [...document.querySelectorAll('button, [role=menuitem]')].find(
      (b) => b.textContent.trim() === text,
    );
  window.__menu = (text) => {
    const el = [...document.querySelectorAll('span, div, button')]
      .filter((e) => e.textContent.trim() === text)
      .at(-1);
    const options = { bubbles: true, cancelable: true, clientX: 200, clientY: 200 };
    el.dispatchEvent(new MouseEvent('contextmenu', options));
  };
  window.__row = (text) =>
    [...document.querySelectorAll('[data-message-id]')].find((r) => r.innerText.includes(text));
  window.__count = (text) =>
    [...document.querySelectorAll('span')].filter((e) => e.textContent === text).length;
  // A drawn picture instead of the real screen, so nothing private is captured.
  const { mediaDevices } = navigator;
  const nativeGum = mediaDevices.getUserMedia.bind(mediaDevices);
  mediaDevices.getUserMedia = (constraints) => {
    if (constraints?.video?.mandatory?.chromeMediaSource !== 'desktop')
      return nativeGum(constraints);
    const canvas = document.createElement('canvas');
    Object.assign(canvas, { width: 640, height: 360 });
    const pen = canvas.getContext('2d');
    setInterval(() => {
      pen.fillStyle = `hsl(${(performance.now() / 20) % 360} 80% 50%)`;
      pen.fillRect(0, 0, 640, 360);
    }, 50);
    return Promise.resolve(canvas.captureStream(20));
  };
  window.__downloads = [];
  const nativeClick = HTMLElement.prototype.click;
  HTMLElement.prototype.click = function () {
    if (this.tagName === 'A' && this.download) window.__downloads.push(this.download);
    else nativeClick.call(this);
  };
}

const FILE_MB = Number(process.env.ECHO_E2E_FILE_MB ?? 400);
/** Received files go here and not into the person's own folder. */
const downloads = mkdtempSync(join(process.env.ECHO_E2E_TEMP ?? tmpdir(), 'echo-e2e-'));
process.env.ECHO_DOWNLOADS = downloads;
process.on('exit', () => rmSync(downloads, { recursive: true, force: true, maxRetries: 5 }));
const q = JSON.stringify;
const say = (client, text) => client.eval(`__say(${q(text)})`);
const sees = (client, text, timeout) =>
  client
    .until(`document.body.innerText.includes(${q(text)})`, `sees ${text}`, timeout)
    .then(() => true)
    .catch(() => false);
const choose = async (client, item) => {
  await client.until(`!!__button(${q(item)})`, `button ${item}`);
  await client.eval(`__button(${q(item)}).click()`);
};
/** Emojis, text formats and polls are behind one button. */
const openTools = async (client, tab) => {
  await client.click('Emoji, GIF, yazı biçimi ve anket');
  await choose(client, tab);
};
/** The bar over the message field names the message that is being answered. */
const quotes = (client, text) =>
  client
    .until(`!!document.querySelector('[data-reply-bar]')?.innerText.includes(${q(text)})`, text)
    .then(() => true)
    .catch(() => false);
/** What a changed app could send. */
const sendRaw = (client, t, d) =>
  client.eval(
    `__sockets.filter((s) => s.url.includes('/ws/group/')).at(-1).send(${q(JSON.stringify({ v: 1, t, d }))})`,
  );
/** Files are free for five minutes. The owner's clock goes on, but only until the next start. */
const skipFreeMinutes = (client) =>
  client.eval(`(() => {
    const now = Date.now;
    Date.now = () => now() + 6 * 60_000;
    window.__resetClock = () => (Date.now = now);
  })()`);
const openMenu = (client, text) => client.eval(`__menu(${q(text)})`);

async function prepare(...clients) {
  for (const client of clients) await client.eval(`(${chatHooks})()`);
}

async function inOneGroup(a, b) {
  await prepare(a, b);
  const code = await a.createGroup();
  await b.joinGroup(code);
  for (const c of [a, b]) await c.until('!!__messageBox()', 'message box');
  // The group is drawn once more when its history arrives.
  await sleep(300);
  return code;
}

const dropSocket = (client, part) =>
  client.eval(`(() => {
    const socket = __sockets.filter((s) => s.url.includes(${q(part)})).at(-1);
    socket.close();
    socket.onclose(new CloseEvent('close', { code: 1006 }));
  })()`);

/** Keeps what is on screen as a file to look at; a hidden window cannot be photographed. */
async function savePage(client, file = process.env.ECHO_E2E_PAGE) {
  if (!file) return;
  const page = await client.eval(`(() => {
    const css = [...document.styleSheets].flatMap((s) => [...s.cssRules]).map((r) => r.cssText);
    const root = document.documentElement.cloneNode(false).outerHTML.replace('</html>', '');
    return '<!doctype html>' + root + '<meta charset="utf-8"><style>' + css.join('\\n') + '</style>' +
      document.body.outerHTML;
  })()`);
  writeFileSync(file, page);
}

/** Drops a drawn picture named resim.png on the chat. */
const dropPicture = (client) =>
  client.eval(`(async () => {
      const canvas = document.createElement('canvas');
      Object.assign(canvas, { width: 320, height: 200 });
      canvas.getContext('2d').fillRect(20, 20, 100, 100);
      const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
      const data = new DataTransfer();
      data.items.add(new File([blob], 'resim.png', { type: 'image/png' }));
      let el = __messageBox();
      while (!el.className?.includes?.('panel relative')) el = el.parentElement;
      el.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
    })()`);

/** Answers with a drawn up history of several days instead of the server's. */
const fakeHistory = (client, total) =>
  client.eval(`(() => {
      const sent = __sent.map((m) => JSON.parse(m)).find((m) => m.t === 'msg.send');
      const { channelId } = sent.d;
      const day = 86400000;
      const history = Array.from({ length: ${total} }, (_, i) => ({
        id: '0' + String(i).padStart(6, '0'), channelId, authorId: 'u' + (i % 3), authorName: 'Eski ' + (i % 3),
        content: 'eski ' + i, attachments: [], replyTo: null, editedAt: null, deleted: false, reactions: {},
        createdAt: Date.now() - (i < 280 ? 6 * day - i * 1000 : day - i * 1000),
      }));
      Object.assign(history.at(-1), { replyTo: '0000020', replyToAuthorName: 'Eski 2', replyToContent: 'eski 20' });
      Object.assign(history.at(-2), { replyTo: 'yok', replyToAuthorName: 'Eski 1', replyToContent: 'yok' });
      const socket = __sockets.filter((s) => s.url.includes('/ws/group/')).at(-1);
      const answer = (before, limit) => {
        const end = before ? history.findIndex((m) => m.id === before) : history.length;
        const start = Math.max(0, end - limit);
        const d = { channelId, messages: history.slice(start, end), hasMore: start > 0 };
        socket.onmessage({ data: JSON.stringify({ v: 1, t: 'history.data', d }) });
      };
      window.__asked = [];
      const send = socket.send.bind(socket);
      socket.send = (data) => {
        const { t, d } = JSON.parse(data);
        if (t !== 'history.fetch') return send(data);
        __asked.push(d.limit);
        setTimeout(() => answer(d.before, d.limit), 50);
      };
      answer(undefined, 100);
    })()`);

/** The newest key a client would write with, or null while it has none. */
const newestKey = (client) =>
  client.eval(`(async () => {
    const { identity } = await window.echoApi.getIdentityState();
    const groupId = localStorage.getItem('echo_active_group_id');
    const place = { kind: 'group', groupId, channelId: 'c', authorId: identity.userId };
    const sealed = await window.echoApi.e2ee.seal({ place, body: { text: 'x' } });
    return sealed && sealed.split(':')[2];
  })()`);

/** Waits until all of them would write with the same key, another one than `before`. */
async function shareOneKey(clients, before = null) {
  const end = Date.now() + 15_000;
  while (Date.now() < end) {
    const keys = await Promise.all(clients.map(newestKey));
    if (keys[0] && keys[0] !== before && new Set(keys).size === 1) return keys[0];
    await sleep(200);
  }
  return null;
}

/** Whether a text is anywhere in the files of the local server, where a message would be stored. */
function isStored(text) {
  const root = join(
    dirname(fileURLToPath(import.meta.url)),
    '../apps/server/.wrangler/state/v3/do',
  );
  // SQLite removes files of its own while they are being looked at.
  const isThere = (path) => (statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? 0) > START;
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .some((path) => isThere(path) && readFileSync(path).includes(text));
}
const START = Date.now() - 60_000;

const ESCAPE = `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`;

const CONFIRM = `document.querySelector('[role=dialog] .bg-rose-600')`;
/** Deleting a message asks first. */
async function confirmDelete(client) {
  await client.until(`!!${CONFIRM}`, 'question');
  await client.eval(`${CONFIRM}.click()`);
}

/** Real mouse clicks, which also reach what listens for a press beside a window. */
function mouseOf(client) {
  const at = async (x, y) => {
    for (const type of ['mousePressed', 'mouseReleased']) {
      await client.cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    }
    await sleep(250);
  };
  const press = async (selector) => {
    const [x, y] = await client.eval(`(() => { const r = document.querySelector('${selector}')
      .getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    await at(x, y);
  };
  return { at, press };
}

const scenarios = {
  async messages(a, b) {
    await inOneGroup(a, b);
    await say(a, 'merhaba dünya');
    check('text: B reads it', await sees(b, 'merhaba dünya'));
    const sent = await a.eval(`__sent.filter((m) => m.includes('msg.send')).join()`);
    check('text: sent encrypted', !sent.includes('merhaba') && sent.includes('e2ee:v2:'));
    check(
      'text: nothing stays pending',
      (await a.eval('document.querySelectorAll("[data-pending]").length')) === 0,
    );
    check('text: no encryption claimed', !(await sees(b, 'E2EE', 300)));

    await say(a, 'ş'.repeat(4000));
    check('long: 4000 characters arrive', await sees(b, 'ş'.repeat(4000)));
    await a.eval(`__fill(__messageBox(), 'ğ'.repeat(4001))`);
    check('long: 4001 are refused with a counter', await sees(a, '4001 / 4000'));
    await a.eval('__messageBox().form.requestSubmit()');
    check('long: the text is kept', (await a.eval('__messageBox().value.length')) === 4001);

    await say(a, 'bak @Test B buraya');
    check(
      'mention: highlighted for B',
      await b.until(`!!document.querySelector('.ring-accent-hi')`, 'highlight').then(
        () => true,
        () => false,
      ),
    );

    await say(b, 'ilk hali');
    await sees(a, 'ilk hali');
    await openMenu(b, 'ilk hali');
    await choose(b, 'Düzenle');
    await b.until(`!!document.querySelector('textarea')`, 'edit box');
    check(
      'edit: starts with the text',
      (await b.eval(`document.querySelector('textarea').value`)) === 'ilk hali',
    );
    await b.eval(`__fill(document.querySelector('textarea'), 'son hali')`);
    await sleep(100);
    await choose(b, 'Kaydet');
    check('edit: A sees the new text', await sees(a, 'son hali'));

    await openMenu(a, 'son hali');
    await choose(a, 'Yanıtla');
    check('reply: quote is readable', await quotes(a, 'son hali'));
    await say(a, 'yanıtım');
    check(
      'reply: B sees the quote',
      await b.until('__count("son hali") === 2', 'quote').then(
        () => true,
        () => false,
      ),
    );

    await openMenu(b, 'yanıtım').catch(() => undefined);
    await openMenu(a, 'yanıtım');
    await choose(a, 'Mesajı sil');
    await a.until(`!!${CONFIRM}`, 'question');
    await sleep(500);
    check(
      'delete: asks first',
      !(await b.eval(`document.body.innerText.includes('[Bu mesaj silindi]')`)),
    );
    await savePage(a);
    await a.eval(`__button('Vazgeç').click()`);
    await a.until(`!${CONFIRM}`, 'closed');
    await sleep(500);
    check('delete: kept on second thoughts', await sees(b, 'yanıtım'));
    await openMenu(a, 'yanıtım');
    await choose(a, 'Mesajı sil');
    await confirmDelete(a);
    check('delete: B sees that it is gone', await sees(b, '[Bu mesaj silindi]'));
  },

  // Merged messages, dates and history in steps. Old messages cannot be sent, so the page gets
  // made up history on its own connection, in the pages it asks for.
  async timeline(a, b) {
    await inOneGroup(a, b);
    for (const text of ['ilk satır', 'ikinci satır', 'üçüncü satır']) await say(a, text);
    await sees(b, 'üçüncü satır');
    await say(b, 'araya giren');
    await sees(a, 'araya giren');
    const joined = `document.querySelectorAll('[data-joined]').length`;
    check('timeline: messages in a row are merged', (await b.eval(joined)) === 2);
    check('timeline: the day is named', await sees(b, 'Bugün'));
    await savePage(a);

    const total = 330;
    await fakeHistory(a, total);
    await sleep(500);
    const shown = () =>
      a.eval(
        `[...document.querySelectorAll('[data-message-id] span')].filter((e) => /^eski \\d+$/.test(e.textContent) && !e.closest('[data-quote]')).length`,
      );
    check('timeline: opens with two days', (await shown()) === 50, `${await shown()}`);
    const counts = [];
    for (let step = 0; step < 4; step++) {
      const older = `[...document.querySelectorAll('button')].find((b) => b.textContent === 'Daha eski mesajları göster')`;
      await a.eval(`${older}?.click()`);
      await sleep(700);
      counts.push(await shown());
    }
    check('timeline: older ones come in steps', counts.at(-1) === total, counts.join());
    const steps = counts.map((count, i) => count - (counts[i - 1] ?? 50));
    check('timeline: never more than 100 at once', Math.max(...steps) <= 100, steps.join());
    const asked = await a.eval('__asked');
    check(
      'timeline: asks for 100',
      asked.length > 0 && asked.every((n) => n === 100),
      asked.join(),
    );
    check(
      'timeline: a line for each day',
      (await a.eval(`document.querySelectorAll('[data-day]').length`)) >= 3,
    );
  },

  // A GIF as group photo moves for the owner and arrives moving at the other member.
  async oldquote(a, b) {
    await inOneGroup(a, b);
    await say(a, 'ilk satır');
    await sees(b, 'ilk satır');
    await fakeHistory(a, 330);
    await a.until(`document.querySelectorAll('[data-quote]').length === 2`, 'quotes');
    check(
      'oldquote: not loaded yet',
      !(await a.eval(`!!document.querySelector('[data-message-id="0000020"]')`)),
    );
    // Two quotes: one leads to a message that is not loaded, the other nowhere.
    await a.eval(`document.querySelectorAll('[data-quote]')[1].click()`);
    check(
      'oldquote: a quote leads to an old message',
      await a
        .until(
          `!!document.querySelector('[data-message-id="0000020"][data-highlighted]')`,
          'old message',
        )
        .then(
          () => true,
          () => false,
        ),
    );
    await a.eval(`document.querySelectorAll('[data-quote]')[0].click()`);
    check('oldquote: or says that it is gone', await sees(a, 'Asıl mesaj bulunamadı'));
  },

  async emojis(a, b) {
    await inOneGroup(a, b);
    await a.eval('window.echoApi.overlay.open()');
    await a.eval(`__fill(__messageBox(), 'selam dünya')`);
    await a.eval('__messageBox().setSelectionRange(5, 5)');
    await openTools(a, 'Emoji');
    const emoji = (e) => `document.querySelector('[aria-label="Emojiler"] [aria-label="${e}"]')`;
    await a.until(`!!${emoji('😂')}`, 'emojis');
    for (const e of ['😂', '🔥']) {
      await a.eval(`${emoji(e)}.click()`);
      await sleep(120);
    }
    await savePage(a);
    check('emojis: go to the cursor', (await a.eval('__messageBox().value')) === 'selam😂🔥 dünya');
    await a.eval('__messageBox().form.requestSubmit()');
    check('emojis: arrive', await sees(b, 'selam😂🔥 dünya'));
    await say(a, '🎉');
    check(
      'emojis: big when alone',
      await b
        .until(
          `parseFloat(getComputedStyle(document.querySelector('[data-big-emojis]') ?? document.body).fontSize) > 60`,
          'big',
        )
        .then(
          () => true,
          () => false,
        ),
    );
  },

  // A reply shows what it answers, with its picture, and leads there.
  async quotes(a, b) {
    await inOneGroup(a, b);
    await a.eval('window.echoApi.overlay.open()');
    await dropPicture(a);
    await a.until(`!!document.querySelector('img[alt^="resim"]')`, 'staged picture');
    await a.eval('__messageBox().form.requestSubmit()');
    const picture = `document.querySelector('[data-message-id] img[alt^="resim"]')`;
    await b.until(`${picture}?.naturalWidth > 0`, 'picture at B');
    for (let i = 1; i <= 30; i++) {
      await say(a, `dolgu ${i}`);
      await sleep(1100 / 4);
    }
    check('quotes: filled up', await sees(b, 'dolgu 30', 15000));
    await b.eval(
      `${picture}.closest('[data-message-id]').querySelector('[title="Yanıtla"]').click()`,
    );
    await sleep(200);
    await say(b, 'bu ne güzelmiş');
    for (const c of [a, b]) {
      const small = `document.querySelector('[data-quote] [data-quote-picture]')`;
      await c.until(`${small}?.naturalWidth > 0`, 'small picture');
    }
    check('quotes: both see the quoted picture', true);
    const inView = `(() => {
      const r = ${picture}.closest('[data-message-id]').getBoundingClientRect();
      const l = ${picture}.closest('.overflow-y-auto').getBoundingClientRect();
      return r.bottom > l.top && r.top < l.bottom; })()`;
    check('quotes: the original is out of view', !(await a.eval(inView)));
    await savePage(a);
    await a.eval(`document.querySelector('[data-quote]').click()`);
    await sleep(300);
    check('quotes: a click goes there', await a.eval(inView));
    check('quotes: and highlights it', await a.eval(`!!${picture}.closest('[data-highlighted]')`));
    await sleep(2800);
    check(
      'quotes: for a moment',
      !(await a.eval(`!!document.querySelector('[data-highlighted]')`)),
    );
    await a.eval(`${picture}.closest('[data-message-id]').querySelector('[title="Sil"]').click()`);
    await confirmDelete(a);
    check('quotes: says when it is deleted', await sees(b, 'Asıl mesaj silindi'));
  },

  async gifphoto(a, b) {
    if (!process.env.ECHO_E2E_GIF) return console.log('SKIP gifphoto: set ECHO_E2E_GIF to a GIF');
    await inOneGroup(a, b);
    const gif = readFileSync(process.env.ECHO_E2E_GIF).toString('base64');
    await a.eval('window.echoApi.overlay.open()');
    await a.eval(`(() => {
      const el = document.querySelector('button.h-12.ring-white');
      el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 50, clientY: 50 }));
    })()`);
    await choose(a, 'Fotoğrafı değiştir');
    await a.until(`!!document.querySelector('[aria-label="Grup fotoğrafı"] input')`, 'dialog');
    await a.eval(`(async () => {
      const bytes = Uint8Array.from(atob(${q(gif)}), (c) => c.charCodeAt(0));
      const files = new DataTransfer();
      files.items.add(new File([bytes], 'x.gif', { type: 'image/gif' }));
      const input = document.querySelector('[aria-label="Grup fotoğrafı"] input');
      input.files = files.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    const started = Date.now();
    await a.until(
      `!__button('Kaydet').disabled || !!document.querySelector('[role=dialog] [role=alert]')`,
      'picture',
      20000,
    );
    check('gifphoto: ready quickly', Date.now() - started < 5000, `${Date.now() - started} ms`);
    await choose(a, 'Kaydet');
    const picture = `[...document.querySelectorAll('img')].find((i) => i.src.startsWith('data:image/webp'))`;
    await b.until(`!!${picture}`, 'picture at B');
    const info = await b.eval(`(async () => {
      const img = ${picture};
      await img.decode();
      const data = await (await fetch(img.src)).arrayBuffer();
      const decoder = new ImageDecoder({ data, type: 'image/webp' });
      await Promise.all([decoder.tracks.ready, decoder.completed]);
      const { frameCount, repetitionCount } = decoder.tracks.selectedTrack;
      const colours = [];
      let length = 0;
      for (let frameIndex = 0; frameIndex < frameCount; frameIndex++) {
        const { image } = await decoder.decode({ frameIndex });
        length += image.duration / 1000;
        const canvas = new OffscreenCanvas(1, 1).getContext('2d');
        canvas.drawImage(image, 0, 0, 1, 1);
        colours.push([...canvas.getImageData(0, 0, 1, 1).data].join('/'));
      }
      return { frameCount, forever: repetitionCount === Infinity, width: img.naturalWidth, bytes: data.byteLength, length, colours: new Set(colours).size };
    })()`);
    check(
      'gifphoto: moves at B',
      info.frameCount > 10 && info.colours > 5 && info.forever,
      JSON.stringify(info),
    );
    check('gifphoto: small enough', info.bytes <= 65536);
    await b.eval('window.echoApi.overlay.open()');
    await savePage(b);
  },

  // Asking, voting, changing the vote and ending, as both sides see it.
  async polls(a, b) {
    await inOneGroup(a, b);
    await a.eval('window.echoApi.overlay.open()');
    await openTools(a, 'Anket');
    await a.until(`!!document.querySelector('[role=dialog]')`, 'dialog');
    const field = (n) =>
      `document.querySelectorAll('[role=dialog] input:not([type=checkbox])')[${n}]`;
    check('polls: not without answers', await a.eval(`__button('Paylaş').disabled`));
    await a.eval(`__button('Seçenek ekle').click()`);
    for (const [n, text] of ['Hangi oyun?', 'CS', 'Valorant', 'LoL'].entries()) {
      await a.eval(`__fill(${field(n)}, ${q(text)})`);
      await sleep(50);
    }
    await choose(a, 'Paylaş');
    const card = `document.querySelector('[aria-label="Anket: Hangi oyun?"]')`;
    for (const c of [a, b]) await c.until(`!!${card}`, 'poll');
    const vote = async (c, n) => {
      await c.eval(`${card}.querySelector('[data-answer="${n}"]').click()`);
      await sleep(80);
      await choose(c, 'Oy ver');
    };
    const shows = (c, text) =>
      c.until(`${card}.innerText.includes(${q(text)})`, text, 5000).then(
        () => true,
        () => false,
      );
    await vote(a, 1);
    check('polls: A sees the own vote', await shows(a, '1 oy · %100'));
    await vote(b, 0);
    check('polls: A sees both votes', (await shows(a, '2 kişi')) && (await shows(a, '1 oy · %50')));
    await choose(b, 'Oyumu geri al');
    check('polls: vote taken back', await shows(a, '1 kişi'));
    await vote(b, 1);
    check('polls: vote changed', await shows(a, '2 oy · %100'));
    check(
      'polls: cannot be edited',
      !(await a.eval(`!!document.querySelector('[title="Düzenle"]')`)),
    );
    check('polls: B cannot end it', !(await b.eval(`!!__button('Bitir')`)));
    await savePage(b);
    const pin = `document.querySelector('[data-pinned-poll]')`;
    check(
      'polls: pinned under the title',
      await b.eval(`!!${pin}?.innerText.includes('Hangi oyun?')`),
    );
    await b.cdp('Page.reload');
    await b.until(`!!${pin}`, 'pinned after a restart');
    await prepare(b);
    await b.eval(`${pin}.querySelector('button').click()`);
    await b.until(`!!${pin}.querySelector('[data-answer]')`, 'pinned opens');
    await savePage(b);
    check('polls: votes in the pinned one', await b.eval(`${pin}.innerText.includes('2 oy')`));
    await b.eval(`${pin}.querySelector('button').click()`);
    await sleep(200);
    await choose(a, 'Bitir');
    check('polls: ended for B', await shows(b, 'Anket bitti'));
    check('polls: no longer pinned', (await a.eval(`!${pin}`)) && (await b.eval(`!${pin}`)));
    check('polls: no more votes', !(await b.eval(`!!__button('Oyumu geri al')`)));
    await b.cdp('Page.reload');
    await b.until(`!!${card}`, 'poll after a restart');
    check('polls: kept on the server', await shows(b, '2 oy · %100'));
  },

  // Names, text formats and spoilers.
  async styles(a, b) {
    await inOneGroup(a, b);
    await say(a, 'ilk mesaj');
    await sees(b, 'ilk mesaj');
    const look = `(() => { const s = [...document.querySelectorAll('[data-user-name]')]
      .filter((e) => e.textContent.trim() === 'Test A').map((e) => getComputedStyle(e));
      return s.map((x) => x.color + ' ' + x.fontFamily).filter((x, i, all) => all.indexOf(x) === i); })()`;
    const [atA, atB] = [await a.eval(look), await b.eval(look)];
    check(
      'styles: one random color, the same for both',
      atA.length === 1 && atA[0] === atB[0],
      atA,
    );
    await a.eval('window.echoApi.overlay.open()');
    await a.click('Ayarlar');
    await a.until(`!!__button('Profil')`, 'settings');
    await choose(a, 'Profil');
    await a.until(`!!document.querySelector('[title="Turkuaz"]')`, 'colors');
    await a.click('Turkuaz');
    await a.click('Kitap');
    if (process.env.ECHO_E2E_SETTINGS) {
      const target = process.env.ECHO_E2E_PAGE;
      process.env.ECHO_E2E_PAGE = process.env.ECHO_E2E_SETTINGS;
      await savePage(a);
      process.env.ECHO_E2E_PAGE = target ?? '';
    }
    const isChosen = `(${look}).every((x) => x.startsWith('rgb(95, 214, 207)') && x.includes('Georgia'))`;
    check(
      'styles: B sees the choice at once',
      await b.until(isChosen, 'choice', 5000).then(
        () => true,
        () => false,
      ),
    );
    await b.cdp('Page.reload');
    await b.until(`(${look}).length > 0 && ${isChosen}`, 'choice after a restart');
    await prepare(b);

    await b.until('!!__messageBox()', 'message box');
    await b.eval(`__fill(__messageBox(), 'katil uşak')`);
    await b.eval(`__messageBox().setSelectionRange(6, 10)`);
    await openTools(b, 'Yazı biçimi');
    await b.until(`!!document.querySelector('[role=menu]')`, 'formats');
    await b.eval(
      `[...document.querySelectorAll('[role=menu] button')].find((x) => x.textContent === 'Spoiler').click()`,
    );
    await sleep(150);
    check('styles: spoiler marks', (await b.eval('__messageBox().value')) === 'katil ||uşak||');
    await b.eval('__messageBox().form.requestSubmit()');
    const spoiler = `document.querySelector('button[data-spoiler]')`;
    await a.until(`!!${spoiler}`, 'spoiler');
    check('styles: spoiler is hidden', !(await a.eval(`document.body.innerText.includes('uşak')`)));
    await say(b, '# Başlık **kalın**');
    await say(b, '> alıntı ~~üstü~~ ||*iç içe*||');
    await a.until(`!!document.querySelector('blockquote')`, 'quote');
    check('styles: heading', await a.eval(`!!document.querySelector('[role=heading] strong')`));
    await savePage(b);
    await a.eval(`${spoiler}.click()`);
    check('styles: spoiler opens', await sees(a, 'uşak', 2000));
  },

  // Whatever is written without a connection arrives once, in order, when it is back.
  async offline(a, b) {
    await inOneGroup(a, b);
    await a.eval(`(() => { window.__Real = WebSocket; window.WebSocket = class extends __Real {
      constructor() { super('ws://127.0.0.1:9/'); } }; })()`);
    await dropSocket(a, '/ws/group/');
    await say(a, 'çevrimdışı bir');
    await say(a, 'çevrimdışı iki');
    check(
      'offline: shown as waiting',
      (await a.eval(`document.querySelectorAll('[data-pending=sending]').length`)) === 2,
    );
    await say(b, 'sen yokken');
    await a.eval('window.WebSocket = __Real');
    check(
      'back: B gets both',
      (await sees(b, 'çevrimdışı iki', 40_000)) && (await sees(b, 'çevrimdışı bir')),
    );
    check('back: A gets what it missed', await sees(a, 'sen yokken'));
    check(
      'back: nothing stays pending',
      await a.until(`!document.querySelector('[data-pending]')`, 'empty').then(
        () => true,
        () => false,
      ),
    );

    // The server stores the message, but its answer never reaches us.
    await a.eval(`(() => { const s = __sockets.filter((s) => s.url.includes('/ws/group/')).at(-1);
      s.__handler = s.onmessage; s.onmessage = () => {}; })()`);
    await say(a, 'yanıtı kaybolan');
    await sees(b, 'yanıtı kaybolan');
    await dropSocket(a, '/ws/group/');
    await a.until(`!document.querySelector('[data-pending]')`, 'confirmed', 40_000);
    await sleep(500);
    for (const c of [a, b]) {
      check(
        `lost answer: ${c.name} sees it once`,
        (await c.eval('__count("yanıtı kaybolan")')) === 1,
      );
    }

    await a.eval(`window.__swallow = 'msg.send'`);
    await say(a, 'yutulan');
    check('no answer: said so', await sees(a, 'Gönderilemedi. Sunucu yanıt vermedi.', 20_000));
    await a.eval(`window.__swallow = null`);
    await choose(a, 'Tekrar dene');
    check('no answer: trying again works', await sees(b, 'yutulan'));
  },

  async members(a, b) {
    await prepare(a, b);
    const oldCode = await a.createGroup();
    check(
      'invite: code is not the group id',
      !/^ECHO-[0-9a-f]{8}-?$/i.test(oldCode),
      oldCode.length,
    );
    await openMenu(a, 'E2E');
    await choose(a, 'Davet kodunu yenile');
    await choose(a, 'Kodu yenile');
    check('invite: renewed', await sees(a, 'kopyalandı'));
    const newCode = await a.eval(
      `document.querySelector('[role=status].fixed').textContent.split(' ')[0]`,
    );
    check('invite: code has changed', newCode !== oldCode);
    await b.click('Grup Ekle veya Katıl');
    await sleep(200);
    await choose(b, 'Davetle Katıl');
    await sleep(200);
    await b.eval(`__type('Örn: ECHO-XXXX-XXXX', ${q(oldCode)})`);
    await sleep(1500);
    check('invite: the old code no longer works', !(await b.eval('!!__voiceButton()')));
    await b.eval(`__type('Örn: ECHO-XXXX-XXXX', ${q(newCode)})`);
    await b.until('!!__voiceButton()', 'group');
    check('invite: the new code works', true);

    await a.until(`document.body.innerText.includes('Test B')`, 'member');
    await openMenu(a, 'Test B');
    await choose(a, 'Gruptan çıkar');
    await sleep(200);
    await a.eval(`[...document.querySelectorAll('[role=dialog] button')].at(-1).click()`);
    check(
      'remove: B loses the group',
      await b.until('!__voiceButton()', 'gone').then(
        () => true,
        () => false,
      ),
    );
    check('remove: B is told why', await sees(b, 'gruptan çıkarıldın', 3000));
    check(
      'remove: gone from the bar',
      (await b.eval(`document.querySelectorAll('button[title="E2E"]').length`)) === 0,
    );
    check(
      'remove: A no longer lists B',
      await a.until('__count("Test B") === 0', 'gone').then(
        () => true,
        () => false,
      ),
    );
  },

  async direct(a, b) {
    await inOneGroup(a, b);
    await openMenu(a, 'Test B');
    await choose(a, 'Mesaj gönder');
    await a.until(`__messageBox()?.placeholder.includes('Test B')`, 'direct message');
    await say(a, 'özel selam');
    await b.click('Gelen kutusu (3)');
    check('dm: B gets it', await sees(b, 'özel selam'));
    await b.eval(
      `[...document.querySelectorAll('button, div')].filter((e) => e.textContent.includes('özel selam')).at(-1).click()`,
    );
    await b.until(`__messageBox()?.placeholder.includes('Test A')`, 'conversation');
    await say(b, 'özel yanıt');
    check('dm: A gets the answer', await sees(a, 'özel yanıt'));
    check('dm: no encryption claimed', !(await sees(a, 'Uçtan Uca', 300)));

    await a.eval(`(() => { window.__Real = WebSocket; window.WebSocket = class extends __Real {
      constructor() { super('ws://127.0.0.1:9/'); } }; })()`);
    await dropSocket(a, '/ws/user');
    await say(a, 'kopukken yazdım');
    await say(b, 'sen yokken yazdım');
    await sleep(500);
    await a.eval('window.WebSocket = __Real');
    check(
      'dm offline: B gets it once',
      (await sees(b, 'kopukken yazdım', 40_000)) &&
        (await b.eval('__count("kopukken yazdım")')) === 1,
    );
    check('dm offline: A gets what it missed', await sees(a, 'sen yokken yazdım', 20_000));
  },

  // A direct message shows up beside the groups, and stays unread until it was on screen.
  // The number on the taskbar button follows what is unread, in groups and direct messages.
  async badge(a, b) {
    await inOneGroup(a, b);
    await b.eval('window.echoApi.overlay.close()');
    await sleep(500);
    const shows = async (count) => {
      for (let i = 0; i < 30; i++) {
        if ((await b.eval('window.__badge ?? null')) === count) return true;
        await sleep(100);
      }
      console.log('      number', await b.eval('window.__badge ?? null'));
      return false;
    };
    await say(a, 'biri');
    await say(a, 'ikisi');
    check('badge: counts messages in a group', await shows(2));
    await b.eval('window.echoApi.overlay.open()');
    check('badge: gone once they are on screen', await shows(0));
    await b.eval('window.echoApi.overlay.close()');
    await sleep(300);
    await openMenu(a, 'Test B');
    await choose(a, 'Mesaj gönder');
    await a.until(`__messageBox()?.placeholder.includes('Test B')`, 'direct message');
    await say(a, 'özel');
    check('badge: counts a direct message', await shows(1));
  },

  async dmunread(a, b) {
    await inOneGroup(a, b);
    await b.eval('window.echoApi.overlay.open()');
    await b.until(`!!document.querySelector('[title="Ayarlar"]')?.offsetParent`, 'panels open');
    await openMenu(a, 'Test B');
    await choose(a, 'Mesaj gönder');
    await a.until(`__messageBox()?.placeholder.includes('Test B')`, 'direct message');
    await say(a, 'panel açıkken');
    const mark = `[...document.querySelectorAll('button')].find((e) => e.ariaLabel?.startsWith('Test A, '))`;
    const isMarked = (timeout) =>
      b.until(`!!${mark}`, 'mark', timeout).then(
        () => true,
        () => false,
      );
    check('dmunread: shown beside the groups', await isMarked(5000));
    await savePage(b);
    const isInboxMarked = `document.querySelector('[title="Gelen kutusu (3)"]').innerText.trim() === '1'`;
    check('dmunread: counted on the inbox', await b.eval(isInboxMarked));
    await b.eval(`${mark}?.click()`);
    await b.click('Gelen kutusu (3)');
    await sees(b, 'panel açıkken');
    await b.eval(
      `[...document.querySelectorAll('button')].filter((e) => e.textContent.includes('Test A')).at(-1).click()`,
    );
    await b.until(`__messageBox()?.placeholder.includes('Test A')`, 'conversation');
    check('dmunread: gone once it is open', !(await b.eval(`!!${mark}`)));

    await b.eval('window.echoApi.overlay.close()');
    await b.until(`!document.querySelector('[title="Ayarlar"]').offsetParent`, 'panels closed');
    await say(a, 'panel kapalıyken');
    await sleep(1500);
    await b.cdp('Page.reload');
    await b.until(`!!document.querySelector('[title="Gelen kutusu (3)"]')`, 'started again');
    const isCounted = `!!document.querySelector('[aria-label="1 okunmamış mesaj"]')`;
    check(
      'dmunread: still unread after a restart',
      await b
        .until(`!!document.querySelector('[aria-label="1 okunmamış mesaj"]')`, 'widget count', 6000)
        .then(
          () => true,
          () => false,
        ),
    );
    await b.eval('window.echoApi.overlay.open()');
    await b.click('Gelen kutusu (3)');
    await b.until(`!!document.querySelector('[title="Okundu say"]')`, 'unread card');
    await b.click('Okundu say');
    await sleep(800);
    await b.cdp('Page.reload');
    await b.until(`!!document.querySelector('[title="Gelen kutusu (3)"]')`, 'started again');
    await sleep(2500);
    check(
      'dmunread: stays read when marked so',
      !(await b.eval(isCounted)) && !(await b.eval(`!!${mark}`)),
    );
  },

  // Panels can be moved, sized, detached and put back, with a real pointer in the page.
  async layout(a, b) {
    await inOneGroup(a, b);
    await a.cdp('Emulation.setDeviceMetricsOverride', {
      width: 1600,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await a.eval('window.echoApi.overlay.open()');
    await a.until(`!!document.querySelector('[data-slot="main"]')?.offsetWidth`, 'panels');
    const rect = (id) =>
      a.eval(
        `(() => { const r = document.querySelector('[data-slot="${id}"]').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, right: r.right, bottom: r.bottom }; })()`,
      );
    const mouse = (type, x, y) =>
      a.cdp('Input.dispatchMouseEvent', {
        type,
        x,
        y,
        button: 'left',
        buttons: type === 'mouseReleased' ? 0 : 1,
        clickCount: 1,
      });
    const drag = async (from, to) => {
      await mouse('mousePressed', from.x, from.y);
      for (let i = 1; i <= 12; i++) {
        await mouse(
          'mouseMoved',
          from.x + ((to.x - from.x) * i) / 12,
          from.y + ((to.y - from.y) * i) / 12,
        );
        await sleep(30);
      }
      await mouse('mouseReleased', to.x, to.y);
      await sleep(150);
    };
    const main = await rect('main');
    check('layout: chat keeps its width', Math.abs(main.width - 892) < 2, main.width);
    await savePage(a);

    const channels = await rect('channels');
    await drag({ x: channels.right + 6, y: 300 }, { x: channels.right + 66, y: 300 });
    const wide = await rect('channels');
    check('layout: wider by its edge', wide.width > 300, Math.round(wide.width));
    await drag({ x: wide.right + 6, y: 300 }, { x: 1590, y: 300 });
    check('layout: stops at its limit', (await rect('channels')).width <= 480);

    const members = await rect('members');
    const target = await rect('servers');
    await drag(
      { x: members.x + members.width / 2, y: members.y + 4 },
      { x: target.x + 4, y: target.y + 120 },
    );
    check(
      'layout: members moved to the left',
      (await rect('members')).x < (await rect('servers')).x,
    );
    const place = await rect('channels');
    const moving = await rect('members');
    await drag(
      { x: moving.x + moving.width / 2, y: moving.y + 4 },
      { x: place.x + place.width / 2, y: 860 },
    );
    const below = await rect('members');
    const above = await rect('channels');
    check('layout: members below the channels', below.y >= above.bottom && below.x === above.x);

    const mode = (slot, label) =>
      a
        .eval(
          `(() => { const s = document.querySelector('[data-slot="${slot}"] [data-dock-strip]'); s.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 })); })()`,
        )
        .then(() => choose(a, label));
    await mode('main', 'Boyut: Kapla');
    await sleep(200);
    const full = await rect('main');
    check(
      'layout: fills the space',
      full.width > 900 && full.height > 700,
      `${full.width}x${full.height}`,
    );
    await savePage(a, process.env.ECHO_E2E_PAGE2);
    await mode('main', 'Boyut: Esnek');
    await mode('channels', 'Boyut: Minimal');
    await mode('members', 'Boyut: Minimal');
    await sleep(200);
    check('layout: minimal is a narrow strip', (await rect('channels')).width === 76);
    const flyout = (id) => a.eval(`!!document.querySelector('[data-flyout="${id}"]')`);
    const openSmall = async (id) => {
      await a.eval(`document.querySelector('[data-compact="${id}"] [aria-haspopup]').click()`);
      await sleep(250);
    };
    await openSmall('channels');
    check('layout: a click opens the whole panel', await flyout('channels'));
    await savePage(a, process.env.ECHO_E2E_PAGE3);
    await a.eval(
      `[...document.querySelectorAll('[data-flyout] [data-pick]')].find((x) => x.textContent.includes('genel')).click()`,
    );
    await sleep(100);
    check('layout: picking a channel closes it', !(await flyout('channels')));

    const servers = await rect('servers');
    const long = { x: servers.x + 38, y: servers.bottom + 5 };
    await drag(long, { x: long.x, y: servers.y + 90 });
    check(
      'layout: squeezed groups become the Echo sign',
      await a.eval(`!!document.querySelector('[data-compact="servers"]')`),
    );
    await openSmall('servers');
    check('layout: the sign opens the groups', await flyout('servers'));
    await savePage(a, process.env.ECHO_E2E_PAGE4);
    await mouse('mousePressed', (await rect('main')).x + 200, (await rect('main')).y + 100);
    await mouse('mouseReleased', (await rect('main')).x + 200, (await rect('main')).y + 100);
    await sleep(100);
    check('layout: a click elsewhere closes it', !(await flyout('servers')));

    await mode('servers', 'Boyut: Esnek');
    const chat = await rect('main');
    const bar = await rect('servers');
    await drag({ x: bar.x + 38, y: bar.y + 4 }, { x: chat.x + 300, y: chat.y + 10 });
    await sleep(200);
    const tops = await a.eval(
      `[...document.querySelectorAll('[data-slot="servers"] .grid > button')].map((x) => [x.offsetLeft, x.offsetTop])`,
    );
    check(
      'layout: groups in one row above the chat',
      tops.length >= 4 &&
        tops.every(([x, y], i) => y === tops[0][1] && (i === 0 || x > tops[i - 1][0])),
      JSON.stringify(tops),
    );
    await savePage(a, process.env.ECHO_E2E_PAGE5);
    const row = await rect('servers');
    await drag({ x: row.x + row.width / 2, y: row.y + 4 }, { x: 2, y: 300 });
    await mode('channels', 'Boyut: Esnek');
    await mode('members', 'Boyut: Esnek');
    await sleep(200);

    await sleep(400);
    await a.cdp('Page.reload');
    await a.until(`!!document.querySelector('[data-slot="main"]')?.offsetWidth`, 'started again');
    await prepare(a);
    check('layout: kept after a restart', (await rect('members')).y > (await rect('channels')).y);

    const strip = `document.querySelector('[data-slot="channels"] [data-dock-strip="channels"]')`;
    await a.eval(`${strip}.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
    await a.until(`!${strip}`, 'detached');
    check(
      'layout: a detached panel leaves no gap',
      !(await a.eval(`!!document.querySelector('[data-slot="channels"]')`)),
    );
    await a.eval(
      `(window.__host = window.open('', 'echo-panel-channels')).document.querySelector('[title="Yerine tak"]').click()`,
    );
    check(
      'layout: the button puts it back',
      await a.until(`!!${strip}`, 'docked').then(
        () => true,
        () => false,
      ),
    );

    await a.eval(
      `document.querySelector('[aria-label="Echo\\'yu kapat"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 60, clientY: 60 }))`,
    );
    check(
      'layout: quit in the menu',
      await a.until(`document.body.innerText.includes('Uygulamayı kapat')`, 'menu', 3000).then(
        () => true,
        () => false,
      ),
    );
    // The page goes away with the app, so there is no answer to wait for.
    void choose(a, 'Uygulamayı kapat').catch(() => undefined);
    await sleep(1500);
    check('layout: quit ends the app', a.proc.exitCode !== null || a.proc.signalCode !== null);
  },

  // Everybody can see who left a reaction.
  async reactions(a, b) {
    await inOneGroup(a, b);
    await say(a, 'tepki ver');
    await sees(b, 'tepki ver');
    for (const client of [a, b]) {
      await client.eval(`__menu('tepki ver')`);
      await client.until(`!!document.querySelector('[role=menu] [aria-label$="tepkisi"]')`, 'menu');
      await client.eval(`document.querySelector('[role=menu] [aria-label$="tepkisi"]').click()`);
    }
    const button = `document.querySelector('[data-reaction]')`;
    await a.until(`${button}?.textContent.includes('2')`, 'both reactions');
    await a.eval(`${button}.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))`);
    await a.until(`!!document.querySelector('[role=tooltip]')`, 'names');
    const names = await a.eval(`document.querySelector('[role=tooltip]').innerText`);
    check('reactions: both names', /Test A \(Sen\)/.test(names) && names.includes('Test B'), names);
    await savePage(a);
  },

  // Everybody sees the chosen state, but nobody sees that somebody is hiding.
  async presence(a, b) {
    await inOneGroup(a, b);
    for (const c of [a, b]) {
      await c.cdp('Emulation.setDeviceMetricsOverride', {
        width: 1600,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await c.eval('window.echoApi.overlay.open()');
    }
    const ofA = `[...document.querySelectorAll('[data-slot="members"] [data-presence]')].find((e) => e.parentElement.parentElement.innerText.includes('Test A'))?.dataset.presence`;
    const is = (c, mode) =>
      c.until(`${ofA} === '${mode}'`, mode, 5000).then(
        () => true,
        () => false,
      );
    const pick = async (label) => {
      await a.click('Durumunu değiştir');
      await choose(a, label);
    };
    check('presence: online at first', await is(b, 'online'));
    await pick('Uzakta');
    check('presence: away', await is(b, 'idle'));
    await pick('Meşgul (bildirim yok)');
    check('presence: busy', await is(b, 'busy'));
    await savePage(b);
    await a.cdp('Page.reload');
    await sleep(2500);
    check('presence: kept after a restart', (await is(b, 'busy')) && (await is(a, 'busy')));
    await prepare(a);
    await pick('Görünmez');
    check('presence: hidden from B', await is(b, 'invisible'));
    check(
      'presence: B is told "offline"',
      await b.eval(
        `document.querySelector('[data-slot="members"]').innerText.includes('Çevrimdışı — 1')`,
      ),
    );
    await pick('Çevrimiçi');
    check('presence: back', await is(b, 'online'));
  },

  // Only what every version can do. Run it with ECHO_E2E_OUT_B set to an older build.
  async versions(a, b) {
    await inOneGroup(a, b);
    await say(a, 'yeniden eskiye');
    check('versions: B is told to update', await sees(b, 'Okumak için Echo’yu güncelle'));
    await say(b, 'eskiden yeniye');
    check('versions: B may not write', await sees(b, 'Mesaj yazmak için Echo’yu güncelle'));
    check('versions: A gets nothing from it', !(await sees(a, 'eskiden yeniye', 1500)));
    const showsCipher = `document.body.innerText.includes('e2ee:')`;
    check('versions: B never shows a cipher', !(await b.eval(showsCipher)));
    await openMenu(b, 'Test A');
    await choose(b, 'Mesaj gönder');
    await b.until(`__messageBox()?.placeholder.includes('Test A')`, 'direct message');
    await say(b, 'özel eskiden');
    check('versions: no direct messages either', !(await sees(a, 'özel eskiden', 1500)));
  },

  // Roles are made and given by the owner, and allow what they say.
  /** Settings, everyday permissions, silencing and bans, seen from both sides. */
  async groupsettings(a, b) {
    await inOneGroup(a, b);
    for (const c of [a, b]) await c.eval('window.echoApi.overlay.open()');
    const dialog = `document.querySelector('[aria-label="Grup ayarları"]')`;
    const tab = async (name) => {
      await a.eval(
        `[...${dialog}.querySelectorAll('[role=tab]')].find((t) => t.innerText.trim() === ${q(name)}).click()`,
      );
      await sleep(250);
    };
    const save = async (name) => {
      if (!process.env.ECHO_E2E_SETTINGS) return;
      await savePage(a, `${process.env.ECHO_E2E_SETTINGS}-${name}.html`);
    };
    const pick = (label, value) =>
      a.eval(`(() => {
        const select = ${dialog}.querySelector('select[aria-label=${q(label)}]');
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, ${q(value)});
        select.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
    const toggle = (label) =>
      a.eval(`${dialog}.querySelector('[role=switch][aria-label=${q(label)}]').click()`);
    const until = (client, expression) =>
      client.until(expression, 'state', 5000).then(
        () => true,
        () => false,
      );
    const text = (value) => `document.body.innerText.includes(${q(value)})`;

    await openMenu(a, 'E2E');
    await choose(a, 'Grup ayarları');
    await a.until(`!!${dialog}`, 'dialog');
    await save('general');
    await a.eval(`__fill(${dialog}.querySelector('input'), 'Yeni Ad')`);
    await a.eval(`__fill(${dialog}.querySelector('textarea'), 'Cuma akşamı oyun')`);
    await sleep(100);
    await choose(a, 'Kaydet');
    check('settings: B sees the new name', await until(b, text('Yeni Ad')));
    check('settings: B sees the description', await until(b, text('Cuma akşamı oyun')));
    await pick('Yavaş mod', '5');
    check('settings: B is told about slow mode', await until(b, text('Yavaş mod açık')));
    await say(b, 'ilk yavaş');
    await sees(a, 'ilk yavaş');
    const start = Date.now();
    await say(b, 'ikinci yavaş');
    check('slow mode: the second message is late', await sees(a, 'ikinci yavaş', 9000));
    const waited = Date.now() - start;
    check('slow mode: by about five seconds', waited > 3000, `${waited} ms`);
    await pick('Yavaş mod', '0');

    await tab('Kanallar');
    await a.eval(`__fill(${dialog}.querySelector('[aria-label="Yeni kanalın adı"]'), 'duyuru')`);
    await sleep(100);
    await choose(a, 'Ekle');
    await a.until(`!!${dialog}.querySelector('[data-channel-row="duyuru"]')`, 'channel');
    await a.eval(
      `${dialog}.querySelector('[data-channel-row="duyuru"] [title="Yukarı taşı"]').click()`,
    );
    await save('channels');
    check(
      'channels: B sees the new order',
      await until(
        b,
        `document.body.innerText.indexOf('duyuru') > 0 && document.body.innerText.indexOf('duyuru') < document.body.innerText.indexOf('genel')`,
      ),
    );

    await tab('Davetler');
    await save('invites');
    await tab('Roller');
    await save('roles');
    await toggle('Görsel ve dosya gönder');
    check(
      'everyone: B loses the picture button',
      await until(b, `!document.querySelector('[title="Dosya veya görsel gönder"]')`),
    );
    await toggle('Davet et');
    await sleep(300);
    await openMenu(b, 'Yeni Ad');
    await sleep(200);
    check('everyone: B cannot copy the code', !(await b.eval(text('Davet kodunu kopyala'))));
    await b.eval(
      `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`,
    );
    await toggle('Sese katıl');
    await sleep(300);
    await sendRaw(b, 'voice.join', { channelId: 'x' });
    check('server: B may not join voice', await until(b, text('sese katılma yetkin yok')));
    await sendRaw(b, 'group.settings', { name: 'Ele geçirildi' });
    await sendRaw(b, 'role.everyone', { permissions: ['joinVoice'] });
    await sendRaw(b, 'bans.fetch', {});
    await sleep(500);
    check('server: B changes nothing', !(await a.eval(text('Ele geçirildi'))));

    await tab('Üyeler');
    await a.eval(`${dialog}.querySelector('[data-member="Test B"] button').click()`);
    await sleep(200);
    await save('members');
    await pick('Test B için susturma', '10');
    check(
      'silence: B has no text box',
      await until(b, `!!document.querySelector('[data-write-block]')`),
    );
    await savePage(b, process.env.ECHO_E2E_PAGE);
    await pick('Test B için susturma', '0');
    check('silence: lifted again', await until(b, `!document.querySelector('[data-write-block]')`));
    await choose(a, 'Yasakla');
    await sleep(200);
    await a.eval(
      `[...document.querySelectorAll('[role=dialog]')].at(-1).querySelector('button.bg-rose-600').click()`,
    );
    check('ban: B is out', await until(b, `!${text('Yeni Ad')} || ${text('çıkarıldın')}`));
    await tab('Yasaklılar');
    check('ban: listed for A', await until(a, `!!${dialog}.querySelector('[data-ban="Test B"]')`));
    await save('bans');
    await a.eval(`${dialog}.querySelector('[data-ban="Test B"] button').click()`);
    check('ban: can be lifted', await until(a, `!${dialog}.querySelector('[data-ban="Test B"]')`));
  },

  /** A member with the permission changes the picture; without it a changed app cannot either. */
  async memberphoto(a, b) {
    await inOneGroup(a, b);
    for (const c of [a, b]) await c.eval('window.echoApi.overlay.open()');
    const photos = `[...document.querySelectorAll('img')].map((i) => i.src).filter((s) => s.startsWith('data:image/webp'))`;
    const change = async (color) => {
      await b.eval(`(() => {
        const el = document.querySelector('button.h-12.ring-white');
        el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 50, clientY: 50 }));
      })()`);
      await choose(b, 'Fotoğrafı değiştir');
      await b.until(`!!document.querySelector('[aria-label="Grup fotoğrafı"] input')`, 'dialog');
      await b.eval(`(async () => {
        const canvas = new OffscreenCanvas(64, 64);
        const context = canvas.getContext('2d');
        context.fillStyle = ${q(color)};
        context.fillRect(0, 0, 64, 64);
        const files = new DataTransfer();
        files.items.add(new File([await canvas.convertToBlob()], 'x.png', { type: 'image/png' }));
        const input = document.querySelector('[aria-label="Grup fotoğrafı"] input');
        input.files = files.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
      await b.until(`!__button('Kaydet').disabled`, 'picture');
    };
    await a.eval(`(() => {
      window.__roles = null;
      __sockets.filter((s) => s.url.includes('/ws/group/')).at(-1).addEventListener('message', (e) => {
        const m = JSON.parse(e.data);
        if (m.d?.memberRoles) window.__roles = m.d.roles;
      });
    })()`);
    await sendRaw(a, 'role.save', { name: 'Foto', color: '#ff7a6b', permissions: ['changePhoto'] });
    await a.until(`window.__roles?.length === 1`, 'role');
    const roleId = await a.eval('window.__roles[0].id');
    const userId = await b.eval('window.echoApi.getIdentityState().then((s) => s.identity.userId)');
    await sendRaw(a, 'member.role', { userId, roleId, hasRole: true });
    await sleep(500);
    await change('#00aa44');
    await choose(b, 'Kaydet');
    const arrived = await a.until(`${photos}.length > 0`, 'picture at A').then(
      () => true,
      () => false,
    );
    check('member photo: the owner sees it', arrived);
    const first = await a.eval(`${photos}[0]`);

    const forgetAtA = async () => {
      await a.eval(
        `Object.keys(localStorage).filter((k) => k.startsWith('echo_group_photo_')).forEach((k) => localStorage.removeItem(k))`,
      );
      await a.cdp('Page.reload');
      await a.until(`!!window.__sockets?.length`, 'connected again', 15000);
      await sleep(2500);
    };

    // The one who set it lost the permission since; the picture is still the group's.
    const role = (hasRole) => sendRaw(a, 'member.role', { userId, roleId, hasRole });
    await role(false);
    await forgetAtA();
    check('member photo: still believed later', (await a.eval(`${photos}[0]`)) === first);
    await role(true);
    await sleep(500);
    await change('#aa0044');
    await sendRaw(a, 'member.role', { userId, roleId, hasRole: false });
    await sleep(500);
    await b.eval(`__button('Kaydet')?.click()`);
    await sleep(1200);
    check('member photo: refused without the permission', (await a.eval(`${photos}[0]`)) === first);
    await forgetAtA();
    check(
      'member photo: a refused one is not believed from B',
      (await a.eval(`${photos}.length`)) === 0,
    );
  },

  async roles(a, b) {
    await inOneGroup(a, b);
    for (const c of [a, b]) await c.eval('window.echoApi.overlay.open()');
    await say(a, 'silinecek');
    await sees(b, 'silinecek');
    const items = async (client, name) => {
      await openMenu(client, name);
      await sleep(200);
      const text = await client.eval(
        `[...document.querySelectorAll('[role=menu]')].map((m) => m.innerText).join()`,
      );
      await client.eval(
        `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`,
      );
      await sleep(100);
      return text;
    };
    check(
      'roles: B may not delete at first',
      !(await items(b, 'silinecek')).includes('Mesajı sil'),
    );
    check('roles: B sees no settings', !(await items(b, 'E2E')).includes('Grup ayarları'));

    await openMenu(a, 'E2E');
    await choose(a, 'Grup ayarları');
    await choose(a, 'Roller');
    await choose(a, 'Rol oluştur');
    await a.until(`!!document.querySelector('[aria-label="Grup ayarları"] input')`, 'editor');
    await a.eval(
      `__fill(document.querySelector('[aria-label="Grup ayarları"] input'), 'Moderatör')`,
    );
    await a.eval(
      `document.querySelector('[aria-label="Grup ayarları"] [aria-label="Mesajları yönet"]').click()`,
    );
    await sleep(100);
    await savePage(a);
    await choose(a, 'Kaydet');
    await a.until(`!!document.querySelector('[data-role="Moderatör"]')`, 'role');
    await choose(a, 'Üyeler');
    await a.until(`!!document.querySelector('[data-member="Test B"]')`, 'member');
    await a.eval(`document.querySelector('[data-member="Test B"] button').click()`);
    const chip = `document.querySelector('[data-member="Test B"] [data-role-chip]')`;
    await a.until(`!!${chip}`, 'chip');
    await a.eval(`${chip}.click()`);
    await a.until(`${chip}.getAttribute('aria-pressed') === 'true'`, 'given');
    await savePage(a, process.env.ECHO_E2E_SETTINGS);
    await a.eval(ESCAPE);
    await sleep(500);
    await b.eval(`[...document.querySelectorAll('span, div, button')]
      .filter((el) => el.textContent.trim() === 'Test B').at(-1).click()`);
    check(
      'roles: B sees the role on the profile card',
      await b.until(`document.body.innerText.includes('Moderatör')`, 'role').then(
        () => true,
        () => false,
      ),
    );
    await openMenu(b, 'silinecek');
    await b.until(`!!__button('Mesajı sil')`, 'delete');
    await b.eval(`__button('Mesajı sil').click()`);
    await confirmDelete(b);
    check(
      'roles: B may delete now',
      await a.until(`!document.body.innerText.includes('silinecek')`, 'deleted').then(
        () => true,
        () => false,
      ),
    );
    await sendRaw(b, 'role.save', { name: 'Hile', color: '#ffffff', permissions: ['manageRoles'] });
    check('roles: B may not make roles', await sees(b, 'yetki', 3000));
    check(
      'roles: and none was made',
      !(await a.eval(`!!document.querySelector('[title="Hile"]')`)),
    );
  },

  // After an update the changes are shown once.
  async whatsnew(a) {
    const isShown = `!!document.querySelector('[aria-label="Echo güncellendi"]')`;
    const reopen = async () => {
      await a.cdp('Page.reload');
      await sleep(1500);
      await a.until('!!window.echoApi && document.body.innerText !== undefined', 'page');
      await a.eval('window.echoApi.overlay.open()');
      await a.until(`!!document.querySelector('[title="Ayarlar"]')?.offsetParent`, 'panels open');
      await sleep(500);
    };
    check('whatsnew: not on a new installation', !(await a.eval(isShown)));
    await a.eval(`localStorage.setItem('echo_seen_version', '0.1.81')`);
    await reopen();
    check('whatsnew: shown after an update', await a.eval(isShown));
    check('whatsnew: names the version', await sees(a, 'v0.1.82', 1000));
    await savePage(a);
    await a.eval(`[...document.querySelectorAll('[role=dialog] button')].at(-1).click()`);
    await reopen();
    check('whatsnew: only once', !(await a.eval(isShown)));
  },

  // A message during a game: the panels are closed, so it is heard and shown beside the widget.
  async alerts(a, b) {
    await inOneGroup(a, b);
    const receive = async (text) => {
      const peak = a.peak(1500);
      await say(b, text);
      return peak;
    };
    const popup = (text) =>
      `[...document.querySelectorAll('[role=status]')].some((e) => e.innerText.includes(${q(text)}))`;
    await a.eval('window.echoApi.overlay.open()');
    await a.until(`!!document.querySelector('[title="Ayarlar"]')?.offsetParent`, 'panels open');
    const soft = await receive('sohbet açıkken');
    check('alerts: no popup while the chat is open', !(await a.eval(popup('sohbet açıkken'))));
    await a.eval('window.echoApi.overlay.close()');
    await a.until(`!document.querySelector('[title="Ayarlar"]').offsetParent`, 'panels closed');
    const loud = await receive('oyundayken geldi');
    check(
      'alerts: louder during a game',
      loud > soft * 2,
      `${soft.toFixed(3)} -> ${loud.toFixed(3)}`,
    );
    check(
      'alerts: message shown with its author',
      await a.eval(`${popup('oyundayken geldi')} && ${popup('Test B')}`),
    );
    const fits = await a.eval(`(() => {
      const box = document.querySelector('[role=status]').getBoundingClientRect();
      return { box: [box.left, box.top, box.right, box.bottom], window: [innerWidth, innerHeight] };
    })()`);
    const [left, top, right, bottom] = fits.box;
    check(
      'alerts: fits into the small window',
      left >= 0 && top >= 0 && right <= fits.window[0] && bottom <= fits.window[1],
      JSON.stringify(fits),
    );
    await savePage(a);
    await sleep(5500);
    check('alerts: gone after a few seconds', !(await a.eval(popup('oyundayken geldi'))));
  },

  async background(a, b) {
    await inOneGroup(a, b);
    await a.eval('window.__invite = null');
    await a.click('Grup Ekle veya Katıl');
    await a.until(`!!document.querySelector('input[placeholder="Örn: Oyun Ekibi"]')`, 'dialog');
    await a.eval(`__type('Örn: Oyun Ekibi', 'İkinci')`);
    await a.until('!!window.__invite', 'second group');
    await a.until(
      `document.querySelectorAll('button[title="İkinci"]').length === 1`,
      'second group shown',
    );
    await sleep(500);
    await say(b, 'arkada mısın');
    const label = `document.querySelector('button[title="E2E"]').ariaLabel`;
    check(
      'background: marked as unread',
      await a.until(`${label}.includes('okunmamış')`, 'unread').then(
        () => true,
        () => false,
      ),
    );
    await a.click('E2E');
    check('background: message is there', await sees(a, 'arkada mısın'));
    check('background: mark is gone', !(await a.eval(label)).includes('okunmamış'));
  },

  // Nothing has an X: Esc, a click beside it or the button that opened it close a window.
  async closing(a, b) {
    await inOneGroup(a, b);
    await a.eval('window.echoApi.overlay.open()');
    const { at, press } = mouseOf(a);
    const settings = `!!document.querySelector('[data-backdrop]')`;
    const filesButton = `!!document.querySelector('[data-opens-files]')`;
    const through = (on) => a.eval(`window.echoApi.overlay.setClickThrough(${on})`);
    for (const isThrough of [false, true]) {
      const mode = isThrough ? 'with clicks going behind' : 'normally';
      await through(isThrough);
      await sleep(300);
      await press('[title="Ayarlar"]');
      check(`closing: settings open (${mode})`, await a.eval(settings));
      await press('[data-backdrop] [role="tab"]:nth-child(2)');
      check('closing: a click inside keeps them', await a.eval(settings));
      await press('[title="Ayarlar"]');
      check('closing: the same place closes them', !(await a.eval(settings)));
      await press('[title="Ayarlar"]');
      await a.eval(ESCAPE);
      await sleep(200);
      check('closing: Esc too', !(await a.eval(settings)));
      await press('[title="Ayarlar"]');
      await at(5, 5);
      check('closing: and a click elsewhere', !(await a.eval(settings)));
    }
    await through(false);
    check('closing: no files button without files', !(await a.eval(filesButton)));
    const form = `!!document.querySelector('[placeholder="kanal-adı"]')`;
    await press('[title="Metin Kanalı Ekle"]');
    check('closing: channel form opens', await a.eval(form));
    await press('[title="Metin Kanalı Ekle"]');
    check('closing: and closes by its button', !(await a.eval(form)));
    await say(a, 'konu');
    await a.until(`!!__row('konu')`, 'message');
    const thread = `document.querySelectorAll('.chat-column > .panel').length === 2`;
    const toggle = async () => {
      await a.eval(`__row('konu').querySelector('[title="Alt Başlık Başlat"]').click()`);
      await sleep(250);
    };
    await toggle();
    check('closing: thread opens', await a.eval(thread));
    await a.eval('__messageBox().focus()');
    await at(700, 300);
    check('closing: writing in the chat keeps it', await a.eval(thread));
    await toggle();
    check('closing: its button closes it', !(await a.eval(thread)));
    await toggle();
    await a.eval(`document.querySelector('[title="Kapatmak için çift tıkla"]').dispatchEvent(
      new MouseEvent('dblclick', { bubbles: true }))`);
    await sleep(250);
    check('closing: so does its gray bar', !(await a.eval(thread)));
  },

  // Writing: emojis by name, answering with the keyboard, and room for a thread beside the chat.
  async writing(a, b) {
    await inOneGroup(a, b);
    await a.eval('window.echoApi.overlay.open()');
    await a.cdp('Emulation.setDeviceMetricsOverride', {
      width: 1920,
      height: 1000,
      deviceScaleFactor: 1,
      mobile: false,
    });
    const type = (text) => a.cdp('Input.insertText', { text });
    const press = async (key, code) => {
      const event = { key, code: key, windowsVirtualKeyCode: code };
      await a.cdp('Input.dispatchKeyEvent', { type: 'keyDown', ...event });
      await a.cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
      await sleep(150);
    };
    const options = `[...document.querySelectorAll('[aria-label="Emoji önerileri"] [role=option]')]`;
    await a.eval('__messageBox().focus()');
    await type('çok iyi :lau');
    await a.until(`${options}.length > 0`, 'suggestions');
    check(
      'writing: :lau offers laughing',
      (await a.eval(`${options}[0].innerText`)).includes('😆'),
    );
    await savePage(
      a,
      process.env.ECHO_E2E_SETTINGS && `${process.env.ECHO_E2E_SETTINGS}-emoji.html`,
    );
    await press('Enter', 13);
    check('writing: Enter puts it in', (await a.eval('__messageBox().value')) === 'çok iyi 😆 ');
    await type(':kahkaha');
    await a.until(`${options}.length > 0`, 'Turkish suggestions');
    await press('Escape', 27);
    check('writing: Escape closes the list', (await a.eval(`${options}.length`)) === 0);
    check(
      'writing: and keeps the text',
      (await a.eval('__messageBox().value')).endsWith(':kahkaha'),
    );
    await a.eval('__messageBox().form.requestSubmit()');
    check('writing: it arrives', await sees(b, 'çok iyi 😆'));

    await dropPicture(a);
    await a.until(`!!document.querySelector('img[alt^="resim"]')`, 'staged picture');
    await a.eval('__messageBox().form.requestSubmit()');
    const picture = `document.querySelector('[data-message-id] img[alt^="resim"]')`;
    await a.until(`${picture}?.naturalWidth > 0`, 'picture');
    const gap = await a.eval(`(() => { const p = ${picture}.getBoundingClientRect();
      const f = ${picture}.closest('button').getBoundingClientRect();
      return [f.width - p.width, f.height - p.height].map(Math.round).join(); })()`);
    check('writing: the frame fits the picture', gap === '0,0', gap);

    await a.eval('document.activeElement.blur()');
    await a.eval(`__row('çok iyi').querySelector('[title="Yanıtla"]').click()`);
    await sleep(200);
    const isWriting = 'document.activeElement === __messageBox()';
    check('writing: answering starts in the field', await a.eval(isWriting));
    await press('Escape', 27);
    await a.eval('document.activeElement.blur()');
    await a.eval(`[...__row('çok iyi').querySelectorAll('*')].filter((e) => e.textContent.includes('çok iyi')).at(-1).dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 }))`);
    await choose(a, 'Yanıtla');
    await sleep(300);
    check('writing: also from the menu', await a.eval(isWriting));

    const chatWidth = `Math.round(document.querySelector('.chat-column > .panel').getBoundingClientRect().width)`;
    const threadWidth = `Math.round(document.querySelectorAll('.chat-column > .panel')[1].getBoundingClientRect().width)`;
    const before = await a.eval(chatWidth);
    await a.eval(`__row('çok iyi').querySelector('[title="Alt Başlık Başlat"]').click()`);
    await a.until(`document.querySelectorAll('.chat-column > .panel').length === 2`, 'thread');
    const sizes = [await a.eval(chatWidth), await a.eval(threadWidth)];
    check('writing: a thread leaves the chat alone', sizes[0] === before, `${before} > ${sizes}`);
    check('writing: and has its own width', sizes[1] === 340, `${sizes[1]}`);
    await savePage(a);
    await a.cdp('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 720,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await sleep(300);
    const small = [await a.eval(chatWidth), await a.eval(threadWidth)];
    const inside = await a.eval('document.documentElement.scrollWidth <= innerWidth');
    check(
      'writing: both stay usable on a small screen',
      small[1] >= 240 && small[0] >= 340 && inside,
      `${small}`,
    );
  },

  // Echo opens and the first letter already lands in the message box.
  async firstletter(a, b) {
    await inOneGroup(a, b);
    const press = async (key, code, modifiers = 0) => {
      const text = modifiers ? {} : { text: key };
      await a.cdp('Input.dispatchKeyEvent', { type: 'keyDown', key, code, modifiers, ...text });
      await a.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key, code, modifiers });
      await sleep(60);
    };
    const box = () => a.eval('__messageBox()?.value ?? null');
    const reopen = async () => {
      await a.eval('window.echoApi.overlay.close()');
      await sleep(500);
      await a.eval('window.echoApi.overlay.open()');
      await sleep(500);
    };
    await reopen();
    await press('s', 'KeyS');
    await press('e', 'KeyE');
    await press('1', 'Digit1');
    check('firstletter: writing right after opening', (await box()) === 'se1', await box());
    await reopen();
    await press('a', 'KeyA');
    check('firstletter: a draft goes on at its end', (await box()) === 'se1a', await box());
    await a.eval('__messageBox().form.requestSubmit()');
    check('firstletter: it arrives', await sees(b, 'se1a'));

    await reopen();
    await press('c', 'KeyC', 2);
    check(
      'firstletter: Ctrl+C stays what it is',
      await a.eval('document.activeElement !== __messageBox()'),
    );
    await press('3', 'Digit3');
    check('firstletter: 3 still opens the inbox', (await box()) === null, String(await box()));
    await press('1', 'Digit1');
    await a.until('!!__messageBox()', 'chat');
    check('firstletter: and 1 the chat', (await box()) === '');

    await a.click('Ayarlar');
    await a.until(`!!document.querySelector('[role=dialog][aria-label="Ayarlar"]')`, 'settings');
    await press('x', 'KeyX');
    await press('3', 'Digit3');
    check('firstletter: nothing happens behind the settings', (await box()) === '', await box());
  },

  // Many files at once: nothing piles up over the panels, and one place has them all.
  async filelist(a, b) {
    await inOneGroup(a, b);
    await b.eval('window.echoApi.overlay.open()');
    const names = [1, 2, 3, 4, 5, 6].map((i) => `dosya-${i}.bin`);
    const source = join(downloads, 'kaynak');
    mkdirSync(source, { recursive: true });
    const files = names.map((name) => join(source, name));
    // Larger than what goes along with a message.
    for (const file of files) writeFileSync(file, randomBytes(12 * 1024 * 1024));
    const { result } = await b.cdp('Runtime.evaluate', {
      expression: `__messageBox().form.querySelector('input[type=file]')`,
    });
    check(
      'filelist: the button takes any files',
      await b.eval(
        `(({ accept, multiple }) => !accept && multiple)(__messageBox().form.querySelector('input[type=file]'))`,
      ),
    );
    await b.cdp('DOM.setFileInputFiles', { objectId: result.objectId, files });
    for (const name of names) await sees(b, name);
    await sleep(500);
    await b.eval('__messageBox().form.requestSubmit()');
    const get = `[...document.querySelectorAll('[title="Dosyayı iste ve indir"]')]`;
    await a.until(`${get}.length === 6`, 'six files');
    await skipFreeMinutes(b);
    const chatTop = `Math.round(document.querySelector('.chat-column').getBoundingClientRect().top)`;
    const top = await b.eval(chatTop);
    await a.eval(`${get}.forEach((el) => el.click())`);
    const asked = `document.querySelectorAll('[aria-label="Dosya isteği"]').length`;
    await b.until(`${asked} === 6`, 'six requests');
    await b.eval('__resetClock()');
    check('filelist: the panels stay in place', (await b.eval(chatTop)) === top, `${top}`);
    await savePage(b);
    await choose(b, 'Hepsini kabul et');
    check(
      'filelist: closes when all are answered',
      await b.until(`!document.querySelector('aside[aria-label="Dosyalar"]')`, 'closed').then(
        () => true,
        () => false,
      ),
    );
    const arrived = () => readdirSync(downloads).filter((n) => n.endsWith('.bin')).length;
    for (let i = 0; i < 60 && arrived() < 6; i++) await sleep(500);
    check('filelist: all arrive', arrived() === 6, `${arrived()}`);
    await a.eval('window.echoApi.overlay.open()');
    const { press } = mouseOf(a);
    const isShown = `!!document.querySelector('aside[aria-label="Dosyalar"]')`;
    await press('[data-opens-files]');
    check('filelist: the button in the corner opens them', await a.eval(isShown));
    const place = await a.eval(`(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect();
      const [button, list, chat] =
        [box('[data-opens-files]'), box('aside[aria-label="Dosyalar"]'), box('.chat-column')];
      return { below: list.top - button.bottom, right: list.right - button.right,
        corner: chat.right - button.right };
    })()`);
    check(
      'filelist: they hang from it, in the corner of the chat',
      Math.round(place.below) === 8 && Math.abs(place.right) <= 1 && place.corner < 40,
      JSON.stringify(place),
    );
    await press('[data-opens-files]');
    check('filelist: the button closes them', !(await a.eval(isShown)));
    await press('[data-opens-files]');
    await press('.chat-column');
    check('filelist: a click in the chat too', !(await a.eval(isShown)));
    await press('[data-opens-files]');
    const rows = `[...document.querySelectorAll('[data-transfer]')].length`;
    await a.until(`${rows} === 6`, 'list');
    check('filelist: A sees them under today', await sees(a, 'Bugün'));
    await savePage(
      a,
      process.env.ECHO_E2E_SETTINGS && `${process.env.ECHO_E2E_SETTINGS}-list.html`,
    );
    await a.click('Listeden kaldır (dosya silinmez)');
    await a.until(`${rows} === 5`, 'one less');
    check('filelist: off the list but still on the disk', arrived() === 6);
    await choose(a, 'Paylaştıkların');
    check('filelist: A shared none', (await a.eval(rows)) === 0);
    await press('.chat-column');
    await a.createGroup();
    await a.until(`!!__messageBox()`, 'second group');
    await sleep(500);
    check(
      'filelist: another group shows none of them',
      await a.eval(`!document.querySelector('[data-opens-files]')`),
    );
    await a.click('Ayarlar');
    await a.until(`!!document.querySelector('[role=dialog][aria-label="Ayarlar"]')`, 'settings');
    await choose(a, 'Dosyalar');
    await a.until(`${rows} === 5`, 'all files');
    check('filelist: the settings have all, with their group', await sees(a, 'Test B · E2E'));
  },

  // Reading further up, one press leads back to the newest message.
  async latest(a, b) {
    await inOneGroup(a, b);
    await a.eval('window.echoApi.overlay.open()');
    for (let i = 0; i < 25; i++) {
      await say(b, `satır ${i} ${'uzun bir mesaj '.repeat(30)}`);
      await sleep(230);
    }
    await sees(a, 'satır 24');
    await sleep(500);
    const button = `document.querySelector('[data-jump-to-latest]')`;
    const list = `document.querySelector('[data-message-id]').closest('.overflow-y-auto')`;
    const fromEnd = `Math.round(${list}.scrollHeight - ${list}.scrollTop - ${list}.clientHeight)`;
    check('latest: no button at the end', !(await a.eval(`!!${button}`)), await a.eval(fromEnd));
    const range = await a.eval(`${list}.scrollHeight - ${list}.clientHeight`);
    check('latest: there is something to scroll', range > 500, range);
    await a.eval(`void (${list}.scrollTop = 200)`);
    await a.until(`!!${button}`, 'button');
    check('latest: offered further up', (await a.eval(`${button}.innerText`)).includes('En yeni'));
    await say(b, 'yukarıdayken geldi');
    await a.until(`${button}?.innerText.includes('1 yeni mesaj')`, 'count');
    check('latest: counts what came, and stays put', (await a.eval(fromEnd)) > 60);
    await savePage(a);
    await a.eval(`${button}.click()`);
    await sleep(400);
    check('latest: leads to the end', (await a.eval(fromEnd)) < 5, await a.eval(fromEnd));
    check('latest: and is gone', !(await a.eval(`!!${button}`)));
  },

  // The message under the mouse stands out.
  async hover(a, b) {
    await inOneGroup(a, b);
    await a.eval('window.echoApi.overlay.open()');
    await say(b, 'üstüne gel');
    await say(b, 'bu değil');
    await sees(a, 'bu değil');
    const colors = () =>
      a.eval(
        `[...document.querySelectorAll('[data-message-id]')].slice(-2).map((m) => getComputedStyle(m).backgroundColor)`,
      );
    const [before] = await colors();
    const { x, y } = await a.eval(`(() => {
      const box = [...document.querySelectorAll('[data-message-id]')].at(-2).getBoundingClientRect();
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    })()`);
    await a.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await sleep(400);
    const [over, other] = await colors();
    check('hover: the message changes its colour', over !== before, `${before} > ${over}`);
    check('hover: the one below does not', other === before);
  },

  // Right after sharing nobody has to ask.
  async freefile(a, b) {
    await inOneGroup(a, b);
    const source = join(downloads, 'kaynak');
    mkdirSync(source, { recursive: true });
    const path = join(source, 'serbest.bin');
    writeFileSync(path, randomBytes(12 * 1024 * 1024));
    const { result } = await b.cdp('Runtime.evaluate', {
      expression: `__messageBox().form.querySelector('input[type=file]')`,
    });
    await b.cdp('DOM.setFileInputFiles', { objectId: result.objectId, files: [path] });
    await sees(b, 'serbest.bin');
    await sleep(500);
    await b.eval('__messageBox().form.requestSubmit()');
    await a.until(`!!document.querySelector('[title="Dosyayı iste ve indir"]')`, 'file card');
    await a.click('Dosyayı iste ve indir');
    const copy = join(downloads, 'serbest.bin');
    const isWhole = () => existsSync(copy) && readFileSync(copy).equals(readFileSync(path));
    for (let i = 0; i < 60 && !isWhole(); i++) await sleep(500);
    check('freefile: arrives without a question', isWhole());
    const asked = `document.querySelectorAll('[aria-label="Dosya isteği"]').length`;
    check('freefile: the owner was not asked', (await b.eval(asked)) === 0);
  },

  // Echo as an ordinary window, the edge of the settings and a widget that is switched off.
  async window(a, b) {
    await inOneGroup(a, b);
    const state = (c) => c.eval('window.echoApi.overlay.getState()');
    check('window: the overlay is the default', !(await state(a)).isAppWindow);
    await a.eval('window.echoApi.overlay.open()');
    await a.click('Ayarlar');
    const dialog = `document.querySelector('[role=dialog][aria-label="Ayarlar"]')`;
    await a.until(`!!${dialog}`, 'settings');
    const boxes = [];
    for (const i of [0, 1, 2, 3, 4, 5, 6]) {
      const box = await a.eval(`(async () => {
        const tab = ${dialog}.querySelectorAll('[role=tab]')[${i}];
        if (!tab) return null;
        tab.click();
        await new Promise((r) => setTimeout(r, 150));
        const { top, height } = ${dialog}.getBoundingClientRect();
        return { tab: tab.textContent, top: Math.round(top), height: Math.round(height) };
      })()`);
      if (box) boxes.push(box);
    }
    check(
      'window: the top of the settings stays in place',
      new Set(boxes.map((x) => x.top)).size === 1 && new Set(boxes.map((x) => x.height)).size > 1,
      JSON.stringify(boxes),
    );
    await choose(a, 'Pencere');
    await sees(a, 'Pencereye geç');
    await savePage(a, process.env.ECHO_E2E_SETTINGS);

    const taskbar = `[...document.querySelectorAll('label')].find((l) => l.innerText.includes('Görev çubuğunda göster')).querySelector('input')`;
    check('window: in the taskbar at first', await a.eval(`${taskbar}.checked`));
    await a.eval(`${taskbar}.click()`);
    await a.until(`!${taskbar}.checked`, 'taskbar switch');
    const stored = () =>
      JSON.parse(
        readFileSync(join(process.env.APPDATA, `Echo_${a.profile}`, 'overlay.json'), 'utf8'),
      );
    check('window: the choice is kept', stored().showInTaskbar === false);
    await a.eval(`${taskbar}.click()`);

    const toggle = `[...document.querySelectorAll('label')].find((l) => l.innerText.includes("Widget'ı göster")).querySelector('input').click()`;
    const badge = `(document.querySelector('.w-max')?.offsetHeight ?? -1)`;
    await a.eval(toggle);
    await a.eval('window.echoApi.overlay.close()');
    await a.until(`${badge} >= 0`, 'passive');
    await a.eval('__voiceButton().click()');
    await sleep(2000);
    check('window: a switched off widget shows nothing', (await a.eval(badge)) === 0);
    await a.eval('window.echoApi.overlay.open()');
    await sleep(500);
    await a.eval(toggle);
    await a.eval('window.echoApi.overlay.close()');
    check(
      'window: and is back when switched on',
      await a.until(`${badge} > 20`, 'widget').then(
        () => true,
        () => false,
      ),
    );

    const mode = async () => (await state(a)).mode;
    const clickTray = () => a.eval(`console.log('__E2E_TRAY_CLICK__')`);
    await clickTray();
    await clickTray();
    await sleep(900);
    check(
      'window: the icon beside the clock opens Echo, a double-click too',
      (await mode()) === 'open',
    );
    await clickTray();
    await sleep(900);
    check('window: and closes it again', (await mode()) === 'passive');

    // The same app started as an ordinary window.
    const c = new Client('C', 9790);
    const folder = join(process.env.APPDATA, `Echo_${c.profile}`);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'overlay.json'), JSON.stringify({ isAppWindow: true }));
    try {
      await c.start();
      await prepare(c);
      await c.createGroup();
      check('window: starts as an ordinary window', (await state(c)).isAppWindow);
      const size = await c.eval('({ w: innerWidth, h: innerHeight, outer: outerHeight })');
      check(
        'window: has its own size, and the page draws the title bar',
        size.w > 900 && size.outer < size.h + 20,
        JSON.stringify(size),
      );
      const bar = await c.eval(`(() => {
        const bar = document.querySelector('[data-title-bar]');
        const controls = navigator.windowControlsOverlay;
        return {
          height: bar?.offsetHeight,
          drags: bar && getComputedStyle(bar).webkitAppRegion,
          text: bar?.innerText,
          buttons: controls?.visible && innerWidth - controls.getTitlebarAreaRect().width,
          below: document.querySelector('[data-empty]').getBoundingClientRect().top,
        };
      })()`);
      check(
        'window: the bar moves the window and leaves room for the buttons of Windows',
        bar.height === 40 && bar.drags === 'drag' && bar.buttons > 80 && bar.below === 40,
        JSON.stringify(bar),
      );
      const slots = await c.eval(`(async () => {
        if (!document.querySelector('[data-slot=members]')) {
          [...document.querySelectorAll('button')].find((b) => /üye/i.test(b.title))?.click();
          await new Promise((r) => setTimeout(r, 400));
        }
        return [...document.querySelectorAll('[data-slot]')].map((slot) => {
          const { left, top, right, bottom } = slot.firstElementChild.getBoundingClientRect();
          return [slot.dataset.slot, left, right - left, top, innerHeight - bottom].map((x) =>
            typeof x === 'number' ? Math.round(x) : x,
          );
        });
      })()`);
      // The warning that another Echo holds the key lies above the panels.
      const start = await c.eval(`(() => {
        const notice = document.querySelector('[data-empty] .panel[role=status]');
        return 40 + (notice ? Math.round(notice.getBoundingClientRect().height) + 12 : 0);
      })()`);
      const widths = Object.fromEntries(slots.map(([id, , width]) => [id, width]));
      check(
        'window: panels over the whole height, the chat takes the rest',
        widths.servers === 76 &&
          widths.channels === 224 &&
          widths.members === 254 &&
          widths.main === size.w - 24 - 36 - 76 - 224 - 254 &&
          slots.every(([, , , top, below]) => top === start && below === 12),
        JSON.stringify({ start, slots }),
      );
      await c.click('Ayarlar');
      await c.until(`!!${dialog}`, 'settings');
      const backdrop = `document.querySelector('[data-backdrop]').getBoundingClientRect().top`;
      check('window: dialogs stay below the bar', (await c.eval(backdrop)) === 40);
      const under = await c.eval(`innerHeight - ${dialog}.getBoundingClientRect().bottom`);
      check('window: and end above the lower edge', under >= 16, under);
      await c.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
      const root = `document.querySelector('[data-empty]')`;
      check('window: opaque', await c.eval(`${root}.className.includes('bg-ink')`));
      await c.eval('window.echoApi.overlay.close()');
      await sleep(500);
      check(
        'window: the panels stay when it loses the focus',
        await c.eval('!!__voiceButton()?.offsetHeight'),
      );
      check('window: no widget', !(await c.eval(`!!document.querySelector('.w-max > *')`)));
      await savePage(c, process.env.ECHO_E2E_PAGE);
    } finally {
      c.stop();
    }
  },

  // Neither writing nor a call may keep Echo busy with drawing messages that did not change.
  async typing(a, b) {
    await inOneGroup(a, b);
    await a.cdp('Emulation.setDeviceMetricsOverride', {
      width: 1600,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await a.eval('window.echoApi.overlay.open()');
    for (let i = 0; i < 40; i++) {
      await Promise.all([a, b].map((c) => say(c, `Mesaj ${i} **kalın** ve emoji 😀 metni`)));
      await sleep(230);
    }
    await a.until(`document.querySelectorAll('[data-message-id]').length >= 80`, 'messages');
    await a.joinVoice();
    await b.joinVoice();
    await sleep(3000);
    await a.eval(
      `[...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'genel').click()`,
    );
    await sleep(1000);
    await a.cdp('Performance.enable');
    const busy = async () => {
      const { metrics } = await a.cdp('Performance.getMetrics');
      return metrics.find((m) => m.name === 'TaskDuration').value;
    };
    const before = await busy();
    await sleep(4000);
    const share = Math.round(((await busy()) - before) * 25);
    check('typing: a call leaves Echo time for other things', share < 40, `${share}% busy`);
    const median = await a.eval(`(async () => {
      const box = __messageBox();
      const times = [];
      for (let i = 1; i <= 25; i++) {
        const start = performance.now();
        __fill(box, 'deneme yazısı uzun metin böyle'.slice(0, i));
        await Promise.resolve();
        document.body.offsetHeight;
        times.push(performance.now() - start);
        await new Promise((done) => setTimeout(done, 40));
      }
      __fill(box, '');
      return times.sort((x, y) => x - y)[12];
    })()`);
    check('typing: a letter appears at once', median < 16, `${median.toFixed(1)} ms`);
  },

  // Everybody sees the same time, counted from the first person in the channel.
  async calltime(a, b) {
    await inOneGroup(a, b);
    const seconds = (c) =>
      c.eval(`(() => { const t = document.querySelector('[data-call-time]')?.textContent;
        return t ? t.split(':').reduce((sum, part) => sum * 60 + Number(part), 0) : null; })()`);
    await Promise.all([a, b].map((c) => c.eval('window.echoApi.overlay.open()')));
    check('calltime: nothing while the channel is empty', (await seconds(a)) === null);
    await a.joinVoice();
    await sleep(4000);
    const watching = await seconds(b);
    check('calltime: visible without joining', watching >= 3, `${watching}`);
    await b.joinVoice();
    await sleep(1500);
    const both = await Promise.all([a, b].map(seconds));
    check(
      'calltime: the same for a late comer',
      both[1] > watching && Math.abs(both[0] - both[1]) <= 1,
      `${both}`,
    );
    await savePage(a);
    await a.eval(`document.querySelector('[title="Bağlantıyı Kes"]').click()`);
    await sleep(2500);
    const after = await seconds(b);
    check('calltime: goes on when the first one leaves', after > both[1], `${after}`);
    await b.eval(`document.querySelector('[title="Bağlantıyı Kes"]').click()`);
    await sleep(2500);
    check('calltime: gone when nobody is left', (await seconds(a)) === null);
  },

  // A link to a playlist opens all of its songs. Reads a real page of YouTube.
  async playlist(a, b) {
    await inOneGroup(a, b);
    await a.joinVoice();
    await b.joinVoice();
    await a.eval(`document.querySelector('[data-stage]').dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, clientX: 300, clientY: 300 }))`);
    await a.until(`/Müzi/.test(document.querySelector('[role=menu]')?.innerText)`, 'menu');
    await a.eval(
      `[...document.querySelectorAll('[role=menu] button')].find((x) => /Müzi/.test(x.textContent)).click()`,
    );
    const press = (text) =>
      a.eval(
        `[...document.querySelectorAll('button')].find((x) => x.textContent.trim().startsWith('${text}') || x.title === '${text}').click()`,
      );
    await a.until(`document.body.innerText.includes('Birlikte Dinle')`, 'music window');
    await press('Şarkı / Video Ara');
    const field = `document.querySelector('input[placeholder*="liste linki"]')`;
    await a.until(`!!${field}`, 'search field');
    await a.eval(
      `__fill(${field}, 'https://www.youtube.com/playlist?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI')`,
    );
    await a.eval(`${field}.form.requestSubmit()`);
    await a.until(`!!document.querySelector('[data-playlist]')`, 'playlist', 20_000);
    const text = await a.eval(`document.querySelector('[data-playlist]').innerText`);
    const count = Number(/(\d+) şarkı/.exec(text)?.[1]);
    check('playlist: its songs are listed', count > 10, text.replaceAll('\n', ' '));
    await savePage(a);
    await press('Hepsini sıraya ekle');
    const queued = `document.body.innerText.includes('Kuyruk (${count - 1})')`;
    const isQueued = await a.until(queued, 'queue').then(
      () => true,
      () => false,
    );
    check('playlist: one plays and the others wait', isQueued);
    await press('Çalan Parça');
    await sleep(300);
    await press('Durdur & Sırayı Temizle');
    await sleep(500);
  },

  // Everybody in a voice channel gets the same share of the whole stage.
  async stage(a, b) {
    await inOneGroup(a, b);
    await a.cdp('Emulation.setDeviceMetricsOverride', {
      width: 1600,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await a.eval('window.echoApi.overlay.open()');
    const measure = `(() => {
      const stage = document.querySelector('[data-stage]').getBoundingClientRect();
      const tiles = [...document.querySelectorAll('[data-stage-tile]')].map((t) => t.getBoundingClientRect());
      const round = (box) => Math.round(box.width) + 'x' + Math.round(box.height);
      const area = tiles.reduce((sum, t) => sum + t.width * t.height, 0);
      return { stage: round(stage), tiles: tiles.map(round),
        filled: area / ((stage.width - 32) * (stage.height - 32)),
        inside: tiles.every((t) => t.bottom <= stage.bottom + 1 && t.right <= stage.right + 1) };
    })()`;
    const checkStage = async (count) => {
      await a.until(`document.querySelectorAll('[data-stage-tile]').length === ${count}`, 'tiles');
      await sleep(600);
      const { stage, tiles, filled, inside } = await a.eval(measure);
      const detail = `${stage}: ${tiles.join(', ')}`;
      check(`stage: ${count} fill it`, filled > 0.93 && inside, detail);
      check(`stage: ${count} are equal`, new Set(tiles).size === 1, detail);
      check(`stage: ${count}, as high as the screen allows`, Number(stage.split('x')[1]) > 700);
    };
    await a.joinVoice();
    await checkStage(1);
    await b.joinVoice();
    await checkStage(2);
    await savePage(a);
  },

  // The pictures of somebody else's profile open large; Esc goes back to the card.
  async profilepictures(a, b) {
    await inOneGroup(a, b);
    for (const c of [a, b]) await c.eval('window.echoApi.overlay.open()');
    await b.click('Ayarlar');
    await choose(b, 'Profil');
    await b.until(`!!document.querySelector('[data-image=avatar]')`, 'profile');
    for (const [kind, width, height] of [
      ['avatar', 300, 300],
      ['background', 600, 240],
    ])
      await b.eval(`(async () => {
        const canvas = new OffscreenCanvas(${width}, ${height});
        const context = canvas.getContext('2d');
        context.fillStyle = '#e07040';
        context.fillRect(0, 0, ${width}, ${height});
        const files = new DataTransfer();
        files.items.add(new File([await canvas.convertToBlob()], 'x.png', { type: 'image/png' }));
        const input = document.querySelector('[data-image=${kind}]');
        input.files = files.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 600));
      })()`);
    await choose(b, 'Kaydet');
    const { press } = mouseOf(a);
    await a.until(
      `!!document.querySelector('[data-slot=members] img[src^="blob:"]')`,
      'picture of B',
      25_000,
    );
    await a.eval(`(() => {
      const row = [...document.querySelectorAll('[data-slot=members] img[src^="blob:"]')].at(-1);
      row.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 700, clientY: 300 }));
    })()`);
    const card = `!!document.querySelector('[aria-label="Test B profili"]')`;
    await a.until(card, 'card');
    for (const [label, title, least] of [
      ['Profil fotoğrafını büyüt', 'Test B profil fotoğrafı', 400],
      ['Arka planı büyüt', 'Test B arka planı', 700],
    ]) {
      const picture = `document.querySelector('img[alt="${title}"]')`;
      await a.until(`!!document.querySelector('[title="${label}"]')`, label);
      await press(`[title="${label}"]`);
      await a.until(`${picture}?.naturalWidth > 0`, title);
      const width = await a.eval(`Math.round(${picture}.getBoundingClientRect().width)`);
      check(`profile pictures: ${title} opens large`, width >= least, `${width} px`);
      await savePage(a);
      await a.cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
      await sleep(200);
      check(
        `profile pictures: Esc closes only the picture`,
        !(await a.eval(`!!${picture}`)) && (await a.eval(card)),
      );
    }
  },

  // With a long history the edge of the chat must keep up with the pointer.
  async resizing(a, b) {
    await inOneGroup(a, b);
    await a.cdp('Emulation.setDeviceMetricsOverride', {
      width: 1920,
      height: 1080,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await a.eval('window.echoApi.overlay.open()');
    for (let i = 0; i < 8; i++) {
      await say(a, `Satır ${i} ${'uzun bir mesaj ve sarılması gereken metin '.repeat(5)}`);
      await sleep(260);
    }
    await a.until(`!!__row('Satır 7')`, 'messages');
    // Copies stand in for a history that would take minutes to write.
    await a.eval(`(() => {
      const rows = [...document.querySelectorAll('[data-message-id]')];
      const box = rows.at(-1).parentElement;
      for (let i = 0; i < 40; i++) for (const row of rows) box.append(row.cloneNode(true));
    })()`);
    await sleep(500);
    const result = await a.eval(`(async () => {
      const handle = document.querySelector('[data-resize="main-width"]');
      handle.setPointerCapture = () => {};
      const chat = document.querySelector('[data-slot=main]');
      const last = [...document.querySelectorAll('[data-message-id]')].at(-1);
      const list = last.closest('.overflow-y-auto');
      const fromEnd = () => Math.round(list.scrollHeight - list.scrollTop - list.clientHeight);
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      // A hidden window draws only a few frames a second, and the list follows with them.
      const settle = async () => {
        for (let i = 0; i < 30 && fromEnd() > 1; i++) await wait(100);
      };
      await settle();
      const box = handle.getBoundingClientRect();
      const y = box.y + 3;
      let x = box.x + 3;
      const fire = (type) => handle.dispatchEvent(new PointerEvent(type,
        { bubbles: true, button: 0, pointerId: 1, clientX: x, clientY: y }));
      const before = chat.offsetWidth;
      fire('pointerdown');
      const times = [];
      for (let i = 0; i < 40; i++) {
        x -= 5;
        const start = performance.now();
        fire('pointermove');
        await Promise.resolve();
        document.body.offsetHeight;
        times.push(performance.now() - start);
        await wait(16);
      }
      fire('pointerup');
      await wait(600);
      await settle();
      times.sort((p, q) => p - q);
      return { median: Math.round(times[20] * 10) / 10, before, after: chat.offsetWidth,
        fromEnd: fromEnd(), isOver: !('resizing' in document.documentElement.dataset) };
    })()`);
    console.log(`      ${JSON.stringify(result)}`);
    check('resizing: the chat follows', result.after < result.before - 100);
    check('resizing: without lag', result.median < 18, `${result.median} ms per step`);
    check('resizing: the last message stays in view', result.fromEnd <= 1, result.fromEnd);
    check('resizing: everything is laid out again afterwards', result.isOver);
  },

  // A large file goes straight to the disk of the other side, survives every interruption, and
  // only moves after its owner has agreed.
  async file(a, b) {
    await inOneGroup(a, b);
    const source = join(downloads, 'kaynak');
    mkdirSync(source, { recursive: true });
    const path = join(source, 'büyük.bin');
    const parts = openSync(path, 'w');
    for (let i = 0; i < FILE_MB; i++) writeSync(parts, randomBytes(1024 * 1024));
    closeSync(parts);
    const received = () => readdirSync(downloads).filter((n) => n !== 'kaynak');

    // Only a file that a person has picked has a path, so the browser picks it here.
    await b.eval(`(() => {
      const input = Object.assign(document.createElement('input'), { type: 'file', id: 'e2e' });
      document.body.append(input);
    })()`);
    const { result } = await b.cdp('Runtime.evaluate', {
      expression: `document.getElementById('e2e')`,
    });
    await b.cdp('DOM.setFileInputFiles', { objectId: result.objectId, files: [path] });
    const sharing = Date.now();
    await b.eval(`(() => {
      const input = document.getElementById('e2e');
      const data = new DataTransfer();
      data.items.add(input.files[0]);
      input.remove();
      let el = __messageBox();
      while (!el.className?.includes?.('panel relative')) el = el.parentElement;
      el.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
    })()`);
    await sees(b, 'büyük.bin');
    check('file: ready to send at once', Date.now() - sharing < 2000, `${Date.now() - sharing} ms`);
    await b.eval('__messageBox().form.requestSubmit()');

    const get = `document.querySelector('[title="Dosyayı iste ve indir"]')`;
    await a.until(`!!${get}`, 'file card');
    await skipFreeMinutes(b);
    await a.eval(`(() => { const el = ${get}; for (let i = 0; i < 50; i++) el.click(); })()`);
    const status = `document.querySelector('[data-download]')?.dataset.download`;
    const percent = `Number(/%(\\d+)/.exec(document.querySelector('[data-download]')?.innerText)?.[1] ?? 0)`;
    const isAsked = `document.querySelectorAll('[aria-label="Dosya isteği"]').length`;
    await a.until(`${status} === 'pending'`, 'waiting for the owner');
    await b.eval('__resetClock()');
    check('file: B is asked once', (await b.eval(isAsked)) === 1);
    check(
      'file: nothing arrives without consent',
      statSync(join(downloads, received()[0])).size === 0,
    );
    await savePage(b);
    await choose(b, 'Kabul et');

    const started = Date.now();
    await a.until(`${percent} >= 10`, 'first part', 60_000);
    await a.click('İndirmeyi duraklat');
    await a.until(`${status} === 'paused'`, 'paused');
    await sleep(500);
    const paused = await a.eval(percent);
    await sleep(1000);
    check(
      'file: pausing stops it',
      (await a.eval(percent)) === paused && paused < 100,
      `%${paused}`,
    );
    check(
      'file: the owner stops too',
      !(await b.eval(`document.body.innerText`)).includes('Gönderiliyor'),
    );
    await a.click('İndirmeye devam et');
    await a.until(`${percent} > ${paused}`, 'going on', 30_000);
    check('file: goes on from there without asking again', (await b.eval(isAsked)) === 0);

    // B's Echo starts again in the middle of it.
    await b.cdp('Page.reload');
    const before = await a.eval(percent);
    await a.until(`${status} !== 'running'`, 'interruption', 60_000);
    check('file: stops while the owner is away', before < 100, `%${before}`);
    await a.until(`${percent} > ${before + 2}`, 'going on after B', 60_000);
    // And then A's.
    await a.cdp('Page.reload');
    await a.until(`!!document.querySelector('[data-file]')`, 'message again', 30_000);
    const first = await a.eval(percent);
    check('file: continues after A restarts', first === 0 || first >= before, `%${first}`);
    check('file: one file for all of this', received().length === 1, received().join());
    const isDone = await sees(a, 'İndirildi', 300_000);
    check(`file: ${FILE_MB} MB arrive`, isDone, `${Date.now() - started} ms`);
    check('file: saved under its name', received().join() === 'büyük.bin', received().join());
    const hashOf = async (file) => {
      const hash = createHash('sha256');
      for await (const part of createReadStream(file)) hash.update(part);
      return hash.digest('hex');
    };
    const [sent, got] = await Promise.all([path, join(downloads, 'büyük.bin')].map(hashOf));
    check('file: unchanged', sent === got);

    await b.until(`!!document.querySelector('[data-file]')`, 'own message');
    // The helpers were lost when the page started again.
    await b.eval(`(${chatHooks})()`);
    await choose(b, 'Paylaşmayı bırak');
    check('file: no longer shared', await sees(b, 'Artık paylaşılmıyor'));
  },

  // The owner can say no, and stop at any time.
  async fileconsent(a, b) {
    await inOneGroup(a, b);
    const path = join(downloads, 'kaynak.bin');
    writeFileSync(path, randomBytes(150 * 1024 * 1024));
    await b.eval(
      `document.body.append(Object.assign(document.createElement('input'), { type: 'file', id: 'e2e' }))`,
    );
    const { result } = await b.cdp('Runtime.evaluate', {
      expression: `document.getElementById('e2e')`,
    });
    await b.cdp('DOM.setFileInputFiles', { objectId: result.objectId, files: [path] });
    await b.eval(`(() => {
      const data = new DataTransfer();
      data.items.add(document.getElementById('e2e').files[0]);
      let el = __messageBox();
      while (!el.className?.includes?.('panel relative')) el = el.parentElement;
      el.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
    })()`);
    await sees(b, 'kaynak.bin');
    await b.eval('__messageBox().form.requestSubmit()');
    await a.until(`!!document.querySelector('[title="Dosyayı iste ve indir"]')`, 'file card');
    await skipFreeMinutes(b);
    await a.click('Dosyayı iste ve indir');
    await b.until(`!!document.querySelector('[aria-label="Dosya isteği"]')`, 'request');
    await b.eval('__resetClock()');
    await choose(b, 'Reddet');
    check('consent: A learns about the no', await sees(a, 'Gönderen kabul etmedi'));
    const status = `document.querySelector('[data-download]')?.dataset.download`;
    const percent = `Number(/%(\\d+)/.exec(document.querySelector('[data-download]')?.innerText)?.[1] ?? 0)`;
    await b.click('İndirmesine izin ver');
    await a.until(`${percent} >= 5`, 'after a change of mind', 30_000);
    await b.click('Bu kişiye göndermeyi iptal et');
    await a.until(`${status} === 'denied'`, 'cancelled');
    const at = await a.eval(`document.querySelector('[data-download] div div').style.width`);
    check('consent: the owner stops it midway', at !== '100%', at);
    await savePage(a);
    // Without the permission not even an app that says yes gets a file across.
    const everyday = ['sendMessages', 'joinVoice'];
    await sendRaw(a, 'role.everyone', { permissions: everyday });
    await sleep(500);
    await b.click('İndirmesine izin ver');
    await sleep(3000);
    check('consent: the server keeps a yes back', (await a.eval(status)) === 'denied');
    await sendRaw(a, 'role.everyone', { permissions: [...everyday, 'sendFiles'] });
    await sleep(300);
    await b.click('Bu kişiye göndermeyi iptal et');
    await b.click('İndirmesine izin ver');
    await a.until(`${status} === 'running'`, 'allowed again', 20_000);
    check('consent: and lets it through again', true);
    await a.click('İndirmeyi iptal et ve yarım dosyayı sil');
    await a.until(`!!document.querySelector('[title="Dosyayı iste ve indir"]')`, 'card again');
    await sleep(500);
    const left = readdirSync(downloads).filter((n) => n.endsWith('.echo-part'));
    check('consent: the unfinished file is deleted', left.length === 0, left.join());
  },

  // A computer whose clock is ten minutes off can still sign in.
  async clock(a, b) {
    const shift = `{ const N = Date; const off = 600_000;
      window.Date = class extends N { constructor(...x) { x.length ? super(...x) : super(N.now() + off); }
      static now() { return N.now() + off; } }; }`;
    await b.cdp('Page.addScriptToEvaluateOnNewDocument', { source: shift });
    await b.cdp('Page.reload');
    await b.until(`!!document.querySelector('[title="Grup Ekle veya Katıl"]')`, 'main screen');
    await inOneGroup(a, b);
    await say(b, 'saatim yanlış');
    check('wrong clock: messages arrive', await sees(a, 'saatim yanlış'));
  },

  async image(a, b) {
    await inOneGroup(a, b);
    await dropPicture(b);
    await sleep(1500);
    await b.eval('__messageBox().form.requestSubmit()');
    for (const c of [a, b]) {
      const shown = `[...document.querySelectorAll('img')].some((i) => i.naturalWidth === 320)`;
      check(
        `image: ${c.name} sees it`,
        await c.until(shown, 'image').then(
          () => true,
          () => false,
        ),
      );
    }
  },

  // The window never leaves the app, and comes back when its page crashes.
  async outdated(a) {
    await prepare(a);
    await a.createGroup();
    await a.eval('window.echoApi.overlay.open()');
    const tell = (d) =>
      a.eval(`__sockets.filter((s) => s.url.includes('/ws/user')).at(-1).onmessage({
        data: JSON.stringify({ v: 1, t: 'app.update_available', d: ${q(d)} }),
      })`);
    const screen = `!!document.querySelector('[role=dialog][aria-label="Echo’yu güncelle"]')`;
    await tell({ version: '0.1.0' });
    await sleep(300);
    check('outdated: an optional update covers nothing', !(await a.eval(screen)));
    await tell({ version: '9.9.9', isRequired: true });
    check(
      'outdated: a required one covers the panels',
      await a.until(screen, 'screen').then(
        () => true,
        () => false,
      ),
    );
    await savePage(a);
  },

  async guards(a) {
    const isMain = `!!document.querySelector('[title="Grup Ekle veya Katıl"]')`;
    await a.eval(`location.href = 'file:///C:/Windows/win.ini'`);
    await sleep(1500);
    check('guards: other files do not replace the app', await a.eval(isMain));
    await a.cdp('Runtime.evaluate', { expression: 'window.__before = true' });
    a.cdp('Page.crash').catch(() => undefined);
    await sleep(3000);
    await a.connect();
    check(
      'guards: the app returns after a crash',
      await a.until(`${isMain} && !window.__before`, 'reloaded', 15_000).then(
        () => true,
        () => false,
      ),
    );
  },

  async stream(a, b) {
    await inOneGroup(a, b);
    const frames = `document.querySelectorAll('.ring-emerald-400, .border-emerald-400').length`;
    await a.joinVoice();
    const speaks = await a.until(`${frames} > 0`, 'speaking', 12_000).then(
      () => true,
      () => false,
    );
    let seen = 0;
    for (let i = 0; i < 20; i++) {
      seen += await b.eval(frames);
      await sleep(100);
    }
    check('stream: A is speaking', speaks);
    check('stream: no green frame for B outside the channel', seen === 0);
    await b.joinVoice();
    await sleep(1500);
    await a.until(
      `!!document.querySelector('[title*="Paylaş"], [aria-label*="Paylaş"]')`,
      'share button',
    );
    await a.eval(`document.querySelector('[title*="Paylaş"], [aria-label*="Paylaş"]').click()`);
    await a.until(`document.body.innerText.includes('Ekranını Paylaş')`, 'picker');
    await sleep(2500);
    await a.eval(
      `[...document.querySelectorAll('button')].filter((b) => /Yayını? ?Başlat|Paylaşımı Başlat|Başlat/.test(b.textContent)).at(-1).click()`,
    );
    check(
      'stream: A does not see the own screen again',
      await a.eval(`!document.querySelector('[data-own-stream] video')`),
    );
    const watch = `[...document.querySelectorAll('button')].find((b) => /İzle|Yayın/.test(b.title + b.textContent))`;
    await b.until(`!!${watch}`, 'watch button');
    await b.eval(`${watch}.click()`);
    const plays = `[...document.querySelectorAll('video')].some((v) => v.videoWidth > 0)`;
    check(
      'stream: B sees the picture',
      await b.until(plays, 'video').then(
        () => true,
        () => false,
      ),
    );

    const quality = `document.querySelector('[data-stream-quality]')?.innerText ?? ''`;
    await b.until(`/\\d+×\\d+ · \\d+ FPS/.test(${quality})`, 'quality', 8000).catch(() => null);
    const shown = await b.eval(quality);
    check('stream: size and frame rate on the picture', / · \d+ FPS$/.test(shown), shown);

    await dropSocket(a, '/ws/group/');
    await sleep(4000);
    check(
      'stream: announced again after a reconnect',
      await b.until(`!!${watch}`, 'watch again').then(
        () => true,
        () => false,
      ),
    );

    // The stream carries what A's computer plays, so B's own leave sound would come back.
    await b.eval(`${watch}.click()`);
    await b.until(plays, 'watching').catch(() => null);
    await sleep(1000);
    const live = `__peers.filter((p) => p.connectionState === 'connected').length`;
    check('stream: B is watching before leaving', (await b.eval(live)) >= 2);
    await b.click('Bağlantıyı Kes');
    await sleep(1500);
    check('stream: nothing goes on after B has left', (await b.eval(live)) === 0);
    const live2 = `[...document.querySelectorAll('button')].find((x) => x.textContent === 'CANLI')`;
    await b.until(`!!${live2}`, 'live sign');
    check('stream: B sees that A streams, but cannot open it', await b.eval(`${live2}.disabled`));
    const inviting = `[...document.querySelectorAll('button')].some((x) => x.textContent.trim() === 'İzle')`;
    check('stream: nor from the view of the channel', !(await b.eval(inviting)));
  },
  // Encrypted messages: keys reach everybody, and the server never sees what was written.
  async encrypted(a, b) {
    const code = await inOneGroup(a, b);
    const secret = `kedi${Date.now()}`;
    const first = await shareOneKey([a, b]);
    check('encrypted: both have the same key', first !== null);
    await a.eval('window.echoApi.overlay.open()');
    await b.eval('window.echoApi.overlay.open()');

    await say(a, `${secret} metin`);
    check('encrypted: B reads it', await sees(b, `${secret} metin`));
    check('encrypted: A reads it too', await sees(a, `${secret} metin`));
    await a.eval(`__row(${q(`${secret} metin`)}).querySelector('[title="Düzenle"]').click()`);
    await a.until(`!!document.querySelector('textarea')`, 'edit box');
    await a.eval(`__fill(document.querySelector('textarea'), ${q(`${secret} metin düzeltildi`)})`);
    await sleep(100);
    await choose(a, 'Kaydet');
    check('encrypted: B reads the edit', await sees(b, `${secret} metin düzeltildi`));

    await dropPicture(a);
    await a.until(`!!document.querySelector('img[alt^="resim"]')`, 'staged picture');
    await a.eval('__messageBox().form.requestSubmit()');
    const picture = `document.querySelector('[data-message-id] img[alt^="resim"]')`;
    check(
      'encrypted: B sees the picture',
      await b.until(`${picture}?.naturalWidth > 0 && ${picture}.src.startsWith('blob:')`, 'x').then(
        () => true,
        () => false,
      ),
    );

    await a.eval(`__row(${q(`${secret} metin`)}).querySelector('[title="Yanıtla"]').click()`);
    await sleep(200);
    await say(a, `${secret} yanıt`);
    await sees(b, `${secret} yanıt`);
    check(
      'encrypted: the quote is readable',
      await b.eval(`document.querySelector('[data-quote]').innerText.includes(${q(secret)})`),
    );

    await openTools(a, 'Anket');
    await a.until(`!!document.querySelector('[role=dialog]')`, 'dialog');
    const texts = [`${secret} soru`, `${secret} bir`, `${secret} iki`];
    for (const [n, text] of texts.entries()) {
      const field = `document.querySelectorAll('[role=dialog] input:not([type=checkbox])')[${n}]`;
      await a.eval(`__fill(${field}, ${q(text)})`);
      await sleep(50);
    }
    await choose(a, 'Paylaş');
    const card = `document.querySelector('[data-message-id] [aria-label="Anket: ${secret} soru"]')`;
    await b.until(`!!${card}`, 'poll');
    await b.eval(`${card}.querySelector('[data-answer="1"]').click()`);
    await sleep(100);
    await choose(b, 'Oy ver');
    await a.until(`${card}.innerText.includes('1 kişi')`, 'vote at A');
    check(
      'encrypted: the poll keeps its text after a vote',
      await a.eval(`${card}.innerText.includes(${q(`${secret} iki`)})`),
    );
    await savePage(b);

    await b.cdp('Page.reload');
    await b.until('!!window.__voiceButton?.()', 'started again');
    await prepare(b);
    check('encrypted: readable after a restart', await sees(b, `${secret} metin`));
    check(
      'encrypted: the pinned poll too',
      await b
        .until(`!!document.querySelector('[aria-label="Sabit anket: ${secret} soru"]')`, 'pinned')
        .then(
          () => true,
          () => false,
        ),
    );

    const c = new Client('C', 9790);
    try {
      await c.start();
      await prepare(c);
      await c.joinGroup(code);
      check('encrypted: a new member reads what came before', await sees(c, `${secret} metin`));
      check('encrypted: and has the same key', (await shareOneKey([a, b, c])) === first);

      await openMenu(c, 'E2E');
      await choose(c, 'Gruptan ayrıl');
      await sleep(300);
      await c.eval(
        `[...document.querySelectorAll('[role=dialog] button, .fixed button')].findLast((b) => /ayrıl/i.test(b.textContent)).click()`,
      );
      const second = await shareOneKey([a, b], first);
      check('encrypted: a new key once somebody has left', second !== null && second !== first);
      await say(a, `${secret} sonra`);
      check('encrypted: messages with the new key', await sees(b, `${secret} sonra`));
    } finally {
      c.stop();
    }

    await openMenu(a, 'Test B');
    await choose(a, 'Mesaj gönder');
    await a.until(`__messageBox()?.placeholder.includes('Test B')`, 'direct message');
    await say(a, `${secret} özel`);
    check('encrypted: A reads the direct message', await sees(a, `${secret} özel`));
    await b.click('Gelen kutusu (3)');
    check('encrypted: B sees its preview', await sees(b, `${secret} özel`));

    await sleep(1500);
    // Something that is stored readable shows that the search finds what is there.
    check('encrypted: a readable name is found on the server', isStored('Test B'));
    check('encrypted: what was written is not', !isStored(secret));
  },
};

await runScenarios(scenarios, import.meta.url, 9360);
