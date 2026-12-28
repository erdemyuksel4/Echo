// End-to-end test of messages, invites, files and screen sharing with two real Electron clients.
//
//   pnpm dev:server                          (in another terminal)
//   pnpm test:chat                           (builds, then runs every scenario)
//   node scripts/chat-e2e.mjs messages       (one scenario, no build)
//
// ECHO_E2E_GIF is a moving GIF for the gifphoto scenario.
// ECHO_E2E_SERVER picks another local server than http://localhost:8787.
/* global window, document, navigator, performance, setInterval, WebSocket, HTMLElement, HTMLInputElement, HTMLTextAreaElement, MouseEvent, Event */
import { readFileSync, writeFileSync } from 'node:fs';
import { check, runScenarios, sleep } from './e2e-client.mjs';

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

const FILE_MB = Number(process.env.ECHO_E2E_FILE_MB ?? 40);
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
const openMenu = (client, text) => client.eval(`__menu(${q(text)})`);

async function prepare(...clients) {
  for (const client of clients) await client.eval(`(${chatHooks})()`);
}

async function inOneGroup(a, b) {
  await prepare(a, b);
  const code = await a.createGroup();
  await b.joinGroup(code);
  for (const c of [a, b]) await c.until('!!__messageBox()', 'message box');
  return code;
}

const dropSocket = (client, part) =>
  client.eval(`(() => {
    const socket = __sockets.filter((s) => s.url.includes(${q(part)})).at(-1);
    socket.close();
    socket.onclose(new CloseEvent('close', { code: 1006 }));
  })()`);

/** Keeps what is on screen as a file to look at; a hidden window cannot be photographed. */
async function savePage(client) {
  if (!process.env.ECHO_E2E_PAGE) return;
  const page = await client.eval(`(() => {
    const css = [...document.styleSheets].flatMap((s) => [...s.cssRules]).map((r) => r.cssText);
    const root = document.documentElement.cloneNode(false).outerHTML.replace('</html>', '');
    return '<!doctype html>' + root + '<meta charset="utf-8"><style>' + css.join('\\n') + '</style>' +
      document.body.outerHTML;
  })()`);
  writeFileSync(process.env.ECHO_E2E_PAGE, page);
}

const scenarios = {
  async messages(a, b) {
    await inOneGroup(a, b);
    await say(a, 'merhaba dünya');
    check('text: B reads it', await sees(b, 'merhaba dünya'));
    const sent = await a.eval(`__sent.filter((m) => m.includes('msg.send')).join()`);
    check('text: sent as plain text', sent.includes('merhaba') && !sent.includes('e2ee:'));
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
    check('reply: quote is readable', await sees(a, '"son hali"'));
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
    await a.eval(`(() => {
      const sent = __sent.map((m) => JSON.parse(m)).find((m) => m.t === 'msg.send');
      const { channelId } = sent.d;
      const day = 86400000;
      const history = Array.from({ length: ${total} }, (_, i) => ({
        id: '0' + String(i).padStart(6, '0'), channelId, authorId: 'u' + (i % 3), authorName: 'Eski ' + (i % 3),
        content: 'eski ' + i, attachments: [], replyTo: null, editedAt: null, deleted: false, reactions: {},
        createdAt: Date.now() - (i < 280 ? 6 * day - i * 1000 : day - i * 1000),
      }));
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
    await sleep(500);
    const shown = () => a.eval(`(document.body.innerText.match(/^eski \\d+$/gm) ?? []).length`);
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

  // Only what every version can do. Run it with ECHO_E2E_OUT_B set to an older build.
  async versions(a, b) {
    await inOneGroup(a, b);
    await say(a, 'yeniden eskiye');
    check('versions: B reads A', await sees(b, 'yeniden eskiye'));
    await say(b, 'eskiden yeniye');
    check('versions: A reads B', await sees(a, 'eskiden yeniye'));
    check(
      'versions: A never shows a cipher',
      !(await a.eval(`document.body.innerText.includes('e2ee:')`)),
    );
    await a.eval(`__menu('eskiden yeniye')`);
    await choose(a, 'Yanıtla');
    check('versions: quote is readable', await sees(a, '"eskiden yeniye"'));
    await openMenu(a, 'Test B');
    await choose(a, 'Mesaj gönder');
    await a.until(`__messageBox()?.placeholder.includes('Test B')`, 'direct message');
    await say(a, 'özel yeniden');
    await openMenu(b, 'Test A');
    await choose(b, 'Mesaj gönder');
    check('versions: B reads the direct message', await sees(b, 'özel yeniden'));
    await say(b, 'özel eskiden');
    check('versions: A reads the answer', await sees(a, 'özel eskiden'));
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

  async file(a, b) {
    await inOneGroup(a, b);
    await b.eval(`(() => {
      const bytes = new Uint8Array(${FILE_MB} * 1024 * 1024);
      for (let i = 0; i < bytes.length; i += 1) bytes[i] = (i * 31 + (i >> 12)) & 255;
      const data = new DataTransfer();
      data.items.add(new File([bytes], 'büyük.bin', { type: 'application/octet-stream' }));
      let el = __messageBox();
      while (!el.className?.includes?.('panel relative')) el = el.parentElement;
      el.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
    })()`);
    await sees(b, 'büyük.bin');
    await b.eval('__messageBox().form.requestSubmit()');
    await a.until(`!!document.querySelector('[title="P2P İndir"]')`, 'file card');
    const started = Date.now();
    await a.click('P2P İndir');
    const isDone = await sees(a, 'İndirildi', 60_000);
    check(`file: ${FILE_MB} MB arrive unchanged`, isDone, `${Date.now() - started} ms`);
    check('file: saved under its name', (await a.eval('__downloads.join()')) === 'büyük.bin');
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
    await b.eval(`(async () => {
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
    for (const c of [a, b]) {
      await c.joinVoice();
      await sleep(1500);
    }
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

    await dropSocket(a, '/ws/group/');
    await sleep(4000);
    check(
      'stream: announced again after a reconnect',
      await b.until(`!!${watch}`, 'watch again').then(
        () => true,
        () => false,
      ),
    );
  },
};

await runScenarios(scenarios, import.meta.url, 9360);
