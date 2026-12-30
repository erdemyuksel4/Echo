// End-to-end voice test: two real Electron clients, a local Echo server and spoken audio.
//
//   pnpm dev:server                          (in another terminal)
//   pnpm test:voice                          (builds, then runs every scenario)
//   node scripts/voice-e2e.mjs basic         (one scenario, no build)
//
// Audibility is measured on the signal each client sends to its speakers, not on
// connection states. The clients run hidden, muted and at low priority, one pair at a time,
// so the test can run while the computer is in use.
import { readFileSync, writeFileSync } from 'node:fs';
import { check, runScenarios, sleep } from './e2e-client.mjs';

const SILENT = 0.001;

async function checkBothHear(a, b, label, timeout) {
  const [ta, tb] = await Promise.all([a.hears(timeout), b.hears(timeout)]);
  check(`${label}: A hears B`, ta !== null, ta === null ? 'silent' : `${ta} ms`);
  check(`${label}: B hears A`, tb !== null, tb === null ? 'silent' : `${tb} ms`);
}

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

/** Moves a slider in the menu of a person. */
async function setSlider(client, name, label, percent) {
  await client.eval(`[...document.querySelectorAll('span, div')]
    .filter((el) => el.textContent.trim() === '${name}').at(-1)
    .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 200, clientY: 200 }))`);
  const slider = `[...document.querySelectorAll('[role=menu] input[type=range]')]
    .find((el) => el.closest('label, div').textContent.includes('${label}'))`;
  await client.until(`!!${slider}`, label);
  await client.eval(`(() => {
    const el = ${slider};
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '${percent}');
    el.dispatchEvent(new Event('input', { bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  })()`);
}

const ESCAPE = `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`;

const scenarios = {
  async basic(a, b) {
    await a.joinVoice();
    await sleep(1500);
    await b.joinVoice();
    await checkBothHear(a, b, 'join');
    const doubled = await a.eval(
      `[...document.querySelectorAll('audio[data-echo-peer]')].some((el) => !el.muted)`,
    );
    check('playback: each peer is played once', !doubled);
    for (const client of [a, b]) {
      const target = await client.eval(`(async () => {
        const reports = await Promise.all(__peers.map((p) => p.getStats()));
        const sent = reports.flatMap((r) => [...r.values()])
          .filter((s) => s.type === 'outbound-rtp' && s.kind === 'audio');
        return Math.max(...sent.map((s) => s.targetBitrate ?? 0));
      })()`);
      check(`bitrate: ${client.name} sends with 64 kbit/s`, target === 64_000, `${target}`);
    }

    await a.click('Mikrofonu Kapat');
    await sleep(700);
    const muted = await b.peak();
    check('mute: B stops hearing A', muted < SILENT, muted.toFixed(5));
    await a.click('Mikrofonu Aç');
    check('unmute: B hears A again', (await b.hears()) !== null);

    await a.click('Sağırlaştır');
    await sleep(500);
    const deaf = await a.peak();
    check('deafen: A hears nothing', deaf < SILENT, deaf.toFixed(5));
    await a.click('Sağırlaştırmayı Kaldır');
    await checkBothHear(a, b, 'undeafen');

    await b.click('Bağlantıyı Kes');
    await sleep(1000);
    check('leave: A closed the connection', (await a.livePeers()).length === 0);
    await b.joinVoice();
    await checkBothHear(a, b, 'rejoin');
  },

  // Muting and deafening one after the other must not leave the microphone or the sound behind.
  async mutedeafen(a, b) {
    await a.joinVoice();
    await sleep(1500);
    await b.joinVoice();
    await checkBothHear(a, b, 'join');

    await a.click('Sağırlaştır');
    await sleep(300);
    await a.click('Mikrofonu Aç');
    await checkBothHear(a, b, 'microphone on while deafened');

    await a.click('Mikrofonu Kapat');
    await sleep(300);
    await a.click('Sağırlaştır');
    await sleep(300);
    await a.click('Sağırlaştırmayı Kaldır');
    check('undeafen: A hears B again', (await a.hears()) !== null);
    await sleep(500);
    const still = await b.peak();
    check('undeafen: A is still muted', still < SILENT, still.toFixed(5));
    await a.click('Mikrofonu Aç');
    await checkBothHear(a, b, 'microphone on again');
  },

  // The signaling socket drops (Wi-Fi blip, server deploy) while both stay in the channel.
  async socketdrop(a, b) {
    await a.joinVoice();
    await sleep(1500);
    await b.joinVoice();
    await checkBothHear(a, b, 'join');
    // First the server notices the drop at once, then it still believes the old socket is alive.
    for (const [name, client, serverNotices] of [
      ['A', a, true],
      ['B', b, false],
    ]) {
      await client.eval(`(() => {
        const socket = __sockets.filter((s) => s.url.includes('/ws/group/')).at(-1);
        if (${serverNotices}) socket.close();
        socket.onclose(new CloseEvent('close', { code: 1006 }));
      })()`);
      await sleep(4000);
      await checkBothHear(a, b, `after ${name}'s socket reconnects`, 10_000);
      console.log('      peers', await a.livePeers(), await b.livePeers());
    }
  },

  // The connection dies without a word (router change, sleep): the server drops B from the channel
  // while B's app still sees an open socket. It has to notice by itself and come back.
  async deadsocket(a, b) {
    await a.joinVoice();
    await sleep(1500);
    await b.joinVoice();
    await checkBothHear(a, b, 'join');
    await b.eval(`(() => {
      const socket = __sockets.filter((s) => s.url.includes('/ws/group/')).at(-1);
      socket.onclose = null;
      socket.onmessage = null;
      socket.send = () => {};
      WebSocket.prototype.close.call(socket);
      Object.defineProperty(socket, 'readyState', { value: WebSocket.OPEN });
    })()`);
    await sleep(3000);
    const silent = await a.peak();
    check('dead socket: the server dropped B', silent < SILENT, silent.toFixed(5));
    await checkBothHear(a, b, 'after B notices', 50_000);
    const badge = await a.eval('__voiceButton().textContent');
    check('dead socket: A sees B again', badge.includes('2/10'), badge);
  },

  // The first connection attempt cannot succeed; once the network allows it, voice must start.
  async netloss(a, b) {
    await Promise.all([a, b].map((c) => c.eval('window.__blockIce = true')));
    await a.joinVoice();
    await sleep(1500);
    await b.joinVoice();
    const early = await b.peak(4000);
    check('blocked network: no join sound yet', early < SILENT, early.toFixed(5));
    const failed = `__peers.some((p) => p.connectionState === 'failed' || p.signalingState === 'closed')`;
    await Promise.all([a, b].map((c) => c.until(failed, 'connection failure', 45_000)));
    const status = await b.eval(`document.body.innerText.includes('Ses Bağlandı')`);
    check('blocked network: not shown as connected', !status);
    const people = (c) => c.eval('__voiceButton().textContent');
    const [seenByA, seenByB] = await Promise.all([a, b].map(people));
    check('blocked network: A does not see B yet', seenByA.includes('1/10'), seenByA);
    check('blocked network: B is not shown to themself', seenByB.includes('1/10'), seenByB);
    await Promise.all([a, b].map((c) => c.eval('window.__blockIce = false')));
    await checkBothHear(a, b, 'after network returns', 40_000);
    const both = await Promise.all([a, b].map(people));
    check(
      'blocked network: both are shown now',
      both.every((text) => text.includes('2/10')),
      both.join(' | '),
    );
  },

  // The per-user volume slider must make a clear difference, also above 100%.
  async volume(a, b) {
    await a.joinVoice();
    await sleep(1500);
    await b.joinVoice();
    await checkBothHear(a, b, 'join');
    await b.eval(`[...document.querySelectorAll('span, div')]
      .filter((el) => el.textContent.trim() === 'Test A').at(-1)
      .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 200, clientY: 200 }))`);
    await b.until(`!!document.querySelector('input[type="range"][max="200"]')`, 'volume slider');
    const levels = {};
    for (const percent of [100, 200, 50]) {
      await b.eval(`(() => {
        const el = document.querySelector('input[type="range"][max="200"]');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '${percent}');
        el.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
      await sleep(300);
      // One full loop of the speech file, so every setting is measured on the same words
      levels[percent] = await b.eval('__loudness(13800)');
      const { rms, max } = levels[percent];
      console.log(
        `      %${percent}: rms ${(20 * Math.log10(rms)).toFixed(1)} dB, max ${max.toFixed(2)}`,
      );
    }
    const db = (x, y) => 20 * Math.log10(levels[x].rms / levels[y].rms);
    // A voice that already peaks near full scale cannot get much louder without clipping
    const minBoost = levels[100].max < 0.5 ? 12 : 0;
    check(
      `volume: 200% is over ${minBoost} dB louder than 100%`,
      db(200, 100) > minBoost,
      `${db(200, 100).toFixed(1)} dB`,
    );
    check('volume: 50% is quieter than 100%', db(50, 100) < -4.5, `${db(50, 100).toFixed(1)} dB`);
    check('volume: 200% does not clip', levels[200].max < 1, levels[200].max.toFixed(2));
  },

  // A moving picture plays while its owner talks, pauses, and goes on from the same place.
  async gifpicture(a, b) {
    if (!process.env.ECHO_E2E_GIF) return console.log('SKIP gifpicture: set ECHO_E2E_GIF to a GIF');
    const gif = readFileSync(process.env.ECHO_E2E_GIF).toString('base64');
    await b.eval('window.echoApi.overlay.open()');
    await b.click('Ayarlar');
    await b.until(
      `!![...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Profil')`,
      'settings',
    );
    await b.eval(
      `[...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Profil').click()`,
    );
    await b.until(`!!document.querySelector('[data-image=avatar]')`, 'profile');
    await b.eval(`(() => {
      const bytes = Uint8Array.from(atob(${JSON.stringify(gif)}), (c) => c.charCodeAt(0));
      const files = new DataTransfer();
      files.items.add(new File([bytes], 'x.gif', { type: 'image/gif' }));
      const input = document.querySelector('[data-image=avatar]');
      input.files = files.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await sleep(500);
    await b.eval(
      `[...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Kaydet').click()`,
    );
    await a.joinVoice();
    await b.joinVoice();
    await a.hears();
    const canvas = `document.querySelector('[data-slot="channels"] canvas[data-playing]')`;
    await a.until(`!!${canvas}`, 'the picture of B', 20000);
    // The color of the corner tells the pictures of the test GIF apart.
    const look = () =>
      a.eval(`[...${canvas}.getContext('2d').getImageData(2, 96, 1, 1).data].join()`);
    const watch = async (ms) => {
      const seen = [];
      for (const end = Date.now() + ms; Date.now() < end; await sleep(60)) {
        const now = await look();
        if (seen.at(-1) !== now) seen.push(now);
      }
      return seen;
    };
    await a.until(`${canvas}.dataset.playing === 'true'`, 'talking', 20000);
    check('gif: plays while talking', (await watch(1500)).length > 3);
    await b.click('Mikrofonu Kapat');
    await a.until(`${canvas}.dataset.playing === 'false'`, 'silence', 5000);
    await sleep(400);
    const paused = await watch(1200);
    check('gif: pauses in silence', paused.length === 1, paused.join(' | '));
    await b.click('Mikrofonu Aç');
    await a.until(`${canvas}.dataset.playing === 'true'`, 'talking again', 20000);
    const goesOn = await watch(1000);
    const red = (color) => Number(color.split(',')[0]);
    const step = (red(goesOn[1] ?? '999') - red(paused[0]) + 240) % 240;
    check(
      'gif: goes on from there',
      step > 0 && step <= 70,
      `${paused[0]} > ${goesOn.join(' | ')}`,
    );
  },

  // Somebody's own join sound must not be louder than people talking, however loud the file is.
  async joinsound(a, b) {
    await a.joinVoice();
    await sleep(1500);
    await b.joinVoice();
    await a.hears();
    // One full loop of the speech file. The average counts: single syllables are far louder.
    const speech = (await a.eval('__loudness(13800)')).rms;
    const heard = {};
    for (const level of [1, 0.5]) {
      // The listener decides how loud this person's sounds are.
      if (level < 1) await setSlider(a, 'Test B', 'Giriş ve çıkış sesi', level * 100);
      await b.click('Bağlantıyı Kes');
      await b.eval(`(() => {
        const samples = Int16Array.from({ length: 48000 }, (_, i) => (i % 48 < 24 ? 19660 : -19660));
        const text = Array.from(new Uint8Array(samples.buffer), (c) => String.fromCharCode(c));
        localStorage.setItem('echo_voice_sound_join', btoa(text.join('')));
      })()`);
      // Settings are read once, so start again like after closing Echo
      await b.cdp('Page.reload');
      await sleep(1500);
      await b.eval('window.echoApi.overlay.open()');
      const isKept = `localStorage.getItem('echo_voice_sound_join') !== null`;
      check('join sound: kept over the restart', await b.eval(isKept));
      await b.until('!!__voiceButton()', 'group');
      await sleep(1500);
      // Only the sound may be measured, so mute before the microphone is even connected
      await b.joinVoice();
      await b.until(`!!document.querySelector('[title="Mikrofonu Kapat"]')`, 'voice panel');
      await b.click('Mikrofonu Kapat');
      heard[level] = await a.peak(6000);
      const rest = await a.peak(2000);
      check('join sound: nothing else is measured', rest < SILENT, rest.toFixed(5));
    }
    const ratio = heard[1] / speech;
    const detail = `speech ${speech.toFixed(3)}, sound ${heard[1].toFixed(3)}`;
    check('join sound: arrives', heard[1] > SILENT, detail);
    check('join sound: about as loud as speech', ratio > 0.5 && ratio < 1.6, detail);
    check(
      'join sound: follows the level of the listener',
      heard[0.5] < heard[1] * 0.7,
      heard[0.5].toFixed(3),
    );
  },

  // Prints how loud the microphone file arrives. ECHO_E2E_NS picks the noise suppression mode.
  async level(a, b) {
    await a.joinVoice();
    await sleep(1500);
    await b.joinVoice();
    await b.until('__taps.length > 0', 'remote audio');
    await sleep(4000);
    const { rms, max } = await b.eval('__loudness(13800)');
    const level = `rms ${(20 * Math.log10(rms)).toFixed(1)} dB, max ${max.toFixed(3)}`;
    check('level: received', Number.isFinite(rms), level);
  },

  // The microphone test in the settings can play your own voice back. The echo canceller would
  // then cut it, so it must be off, but only then. (It has no effect on the fake microphone, so
  // this checks the microphone setup and not the resulting sound.)
  async mictest(a) {
    const button = (text) =>
      `[...document.querySelectorAll('button')].find((b) => b.textContent.includes('${text}'))`;
    const checkTest = async (loopback, label) => {
      await a.until(
        `__mics.at(-1)?.readyState === 'live' &&
         document.querySelector('[data-echo-test-mic]')?.muted === ${!loopback}`,
        label,
      );
      const canceller = await a.eval('__mics.at(-1).getSettings().echoCancellation');
      check(
        `mic test, ${label}: echo canceller ${loopback ? 'off' : 'on'}`,
        canceller === !loopback,
      );
      const live = await a.eval(`__mics.filter((t) => t.readyState === 'live').length`);
      check(`mic test, ${label}: one microphone open`, live === 1, live);
      await a.eval(`(() => {
        const ctx = new AudioContext();
        const analyser = ctx.createAnalyser();
        const { srcObject } = document.querySelector('[data-echo-test-mic]');
        ctx.createMediaStreamSource(srcObject).connect(analyser);
        __taps.push({ ctx, analyser });
      })()`);
      check(`mic test, ${label}: voice arrives`, (await a.hears()) !== null);
    };
    await a.click('Ayarlar');
    await sleep(500);
    if (!(await a.eval(`!!${button('Mikrofonu Test Et')}`)))
      await a.eval(`${button('Ses')}.click()`);
    await a.until(`!!${button('Mikrofonu Test Et')}`, 'microphone test button');
    await a.eval(`${button('Mikrofonu Test Et')}.click()`);
    await checkTest(true, 'playback on');
    await a.eval(`(() => {
      let row = [...document.querySelectorAll('div')]
        .filter((d) => d.textContent.trim().startsWith('Sesimi Bana Yansıt')).at(-1);
      while (!row.querySelector('button')) row = row.parentElement;
      row.querySelector('button').click();
    })()`);
    await checkTest(false, 'playback off');
    await a.eval(`${button('Testi Durdur')}.click()`);
    await sleep(500);
    const live = await a.eval(`__mics.filter((t) => t.readyState === 'live').length`);
    check('mic test, stopped: microphone released', live === 0, live);
  },

  // Sound effects from the own computer, heard by the others also while muted or deafened.
  async effects(a, b) {
    await a.joinVoice();
    await sleep(1500);
    await b.joinVoice();
    await checkBothHear(a, b, 'join');
    await a.eval('window.echoApi.overlay.open()');
    await a.click('Mikrofonu Kapat');
    await a.click('Ses Efektleri');
    await a.until(`document.body.innerText.includes('Henüz efektin yok')`, 'empty list');
    await a.eval(`(() => {
      const wav = (seconds) => {
        const count = seconds * 24000;
        const view = new DataView(new ArrayBuffer(44 + count * 2));
        [...'RIFF____WAVEfmt '].forEach((c, i) => view.setUint8(i, c.charCodeAt(0)));
        [...'data'].forEach((c, i) => view.setUint8(36 + i, c.charCodeAt(0)));
        view.setUint32(4, 36 + count * 2, true);
        view.setUint32(16, 16, true);
        view.setUint16(20, 1, true);
        view.setUint16(22, 1, true);
        view.setUint32(24, 24000, true);
        view.setUint32(28, 48000, true);
        view.setUint16(32, 2, true);
        view.setUint16(34, 16, true);
        view.setUint32(40, count * 2, true);
        for (let i = 0; i < count; i++) view.setInt16(44 + i * 2, i % 48 < 24 ? 12000 : -12000, true);
        return view;
      };
      const data = new DataTransfer();
      data.items.add(new File([wav(2)], 'kisa.wav'));
      data.items.add(new File([wav(20)], 'uzun.wav'));
      data.items.add(new File(['bozuk'], 'bozuk.mp3'));
      const input = document.querySelector('[aria-label="Ses efektleri"] input[type=file]');
      input.files = data.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    const count = `document.querySelectorAll('[data-effect]').length`;
    await a.until(`${count} === 2`, 'two effects');
    check(
      'effects: a broken file is named',
      await a.eval(`document.body.innerText.includes('bozuk.mp3')`),
    );
    const press = (name) =>
      a.eval(
        `[...document.querySelectorAll('[data-effect]')].find((e) => e.textContent === '${name}').click()`,
      );
    const before = await b.peak(1500);
    check('effects: silent before', before < SILENT, before.toFixed(5));
    await press('kisa');
    check('effects: B hears it while A is muted', (await b.hears(3000)) !== null);
    await sleep(3500);
    const after = await b.peak(1500);
    check('effects: silent when it is over', after < SILENT, after.toFixed(5));
    await press('uzun');
    check('effects: B hears the long one', (await b.hears(3000)) !== null);
    await savePage(a);
    await press('uzun');
    await sleep(1200);
    const stopped = await b.peak(1500);
    check('effects: a second press stops it', stopped < SILENT, stopped.toFixed(5));
    await a.eval(ESCAPE);
    await a.click('Sağırlaştır');
    await a.click('Ses Efektleri');
    await a.until(`${count} === 2`, 'effects again');
    await press('kisa');
    check('effects: B hears it while A is deafened', (await b.hears(3000)) !== null);
    await sleep(3000);
    await a.eval(ESCAPE);
    await a.click('Sağırlaştırmayı Kaldır');
    const stillMuted = await b.peak(1500);
    check('effects: still muted after undeafening', stillMuted < SILENT, stillMuted.toFixed(5));
    await a.click('Mikrofonu Aç');
    check('effects: the microphone still works', (await b.hears()) !== null);
    await a.cdp('Page.reload');
    await a.until('!!__voiceButton()', 'group');
    await a.eval('window.echoApi.overlay.open()');
    await a.joinVoice();
    await a.until(`!!document.querySelector('[title="Ses Efektleri"]')`, 'voice panel');
    await a.click('Ses Efektleri');
    check(
      'effects: kept after a restart',
      await a.until(`${count} === 2`, 'kept').then(
        () => true,
        () => false,
      ),
    );
  },

  // Turning effects down must not touch the voice of the person who plays them.
  /** Somebody who may do so takes another person out of the voice channel. */
  async voicekick(a, b) {
    await a.joinVoice();
    await sleep(1500);
    await b.joinVoice();
    await checkBothHear(a, b, 'join');
    await a.eval('window.echoApi.overlay.open()');
    const pickItem = (client, name, item) =>
      client.eval(`(async () => {
        const row = [...document.querySelectorAll('span, div, button')]
          .filter((el) => el.textContent.trim() === ${JSON.stringify(name)}).at(-1);
        row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 50, clientY: 50 }));
        await new Promise((r) => setTimeout(r, 250));
        const found = [...document.querySelectorAll('[role=menu] button, [role=menuitem]')]
          .find((el) => el.textContent.trim() === ${JSON.stringify(item)});
        found?.click();
        return Boolean(found);
      })()`);
    await b.eval('window.echoApi.overlay.open()');
    await sleep(500);
    check('voice kick: not offered to B', !(await pickItem(b, 'Test A', 'Sesten çıkar')));
    check('voice kick: offered to A', await pickItem(a, 'Test B', 'Sesten çıkar'));
    await sleep(1500);
    check('voice kick: A has no connection left', (await a.livePeers()).length === 0);
    check('voice kick: B neither', (await b.livePeers()).length === 0);
    check(
      'voice kick: B is told why',
      await b.eval(`document.body.innerText.includes('seni ses kanalından çıkardı')`),
    );
    await b.joinVoice();
    await checkBothHear(a, b, 'rejoin');
  },

  /** Taking the permission away hides a camera that is already sending. */
  async camerapermission(a, b) {
    await a.joinVoice();
    await sleep(1500);
    await b.joinVoice();
    await checkBothHear(a, b, 'join');
    for (const c of [a, b]) await c.eval('window.echoApi.overlay.open()');
    await b.until(
      `!!document.querySelector('[title="Kamera Aç"], [aria-label="Kamera Aç"]')`,
      'camera',
    );
    await b.eval(`document.querySelector('[title="Kamera Aç"], [aria-label="Kamera Aç"]').click()`);
    await a.eval(
      `[...document.querySelectorAll('span, button')].filter((el) => el.textContent.trim() === 'Genel Ses').at(-1).click()`,
    );
    const isShown = `[...document.querySelectorAll('video')].some((v) => v.videoWidth > 0)`;
    const until = (expression) =>
      a.until(expression, 'camera state', 10_000).then(
        () => true,
        () => false,
      );
    const allow = (permissions) =>
      a.eval(
        `__sockets.filter((s) => s.url.includes('/ws/group/')).at(-1).send(${JSON.stringify(JSON.stringify({ v: 1, t: 'role.everyone', d: { permissions } }))})`,
      );
    check('camera: A sees B', await until(isShown));
    await allow(['joinVoice', 'sendMessages']);
    check('camera: hidden without the permission', await until(`!${isShown}`));
    check('camera: voice goes on', (await a.hears()) !== null);
    await allow(['joinVoice', 'sendMessages', 'useCamera']);
    check('camera: back with it', await until(isShown));
  },

  async effectlevel(a, b) {
    await a.joinVoice();
    await sleep(1500);
    await b.joinVoice();
    await checkBothHear(a, b, 'join');
    const speech = (await b.eval('__loudness(13800)')).rms;
    await setSlider(b, 'Test A', 'Ses efektleri', 0);
    await a.eval('window.echoApi.overlay.open()');
    await a.until(`!!document.querySelector('[title="Ses Efektleri"]')`, 'voice panel');
    await a.click('Ses Efektleri');
    await a.eval(`(() => {
      const count = 28 * 24000;
      const view = new DataView(new ArrayBuffer(44 + count * 2));
      [...'RIFF____WAVEfmt '].forEach((c, i) => view.setUint8(i, c.charCodeAt(0)));
      [...'data'].forEach((c, i) => view.setUint8(36 + i, c.charCodeAt(0)));
      view.setUint32(4, 36 + count * 2, true);
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true);
      view.setUint16(22, 1, true);
      view.setUint32(24, 24000, true);
      view.setUint32(28, 48000, true);
      view.setUint16(32, 2, true);
      view.setUint16(34, 16, true);
      view.setUint32(40, count * 2, true);
      for (let i = 0; i < count; i++) view.setInt16(44 + i * 2, i % 48 < 24 ? 12000 : -12000, true);
      const data = new DataTransfer();
      data.items.add(new File([view], 'ton.wav'));
      const input = document.querySelector('[aria-label="Ses efektleri"] input[type=file]');
      input.files = data.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await a.until(`!!document.querySelector('[data-effect]')`, 'effect');
    await a.eval(`document.querySelector('[data-effect]').click()`);
    await sleep(500);
    const during = (await b.eval('__loudness(13800)')).rms;
    const ratio = during / speech;
    check('effect level: the voice stays as loud', ratio > 0.8 && ratio < 1.25, ratio.toFixed(2));
    await a.eval(ESCAPE);
    await a.click('Mikrofonu Kapat');
    await sleep(500);
    const muted = await b.peak(2000);
    check('effect level: the effect itself is silent', muted < SILENT, muted.toFixed(5));
    await setSlider(b, 'Test A', 'Ses efektleri', 100);
    const heard = await b.peak(2000);
    check('effect level: it comes back at once', heard > SILENT, heard.toFixed(3));
    await a.click('Bağlantıyı Kes');
    await sleep(700);
    const own = await a.peak(1500);
    check('effect level: our own effect ends when we leave', own < SILENT, own.toFixed(5));
  },

  // Leaving before the microphone is ready must not leave a ghost in the channel.
  async quickleave(a, b) {
    await a.joinVoice();
    await a.until(`!!document.querySelector('[title="Bağlantıyı Kes"]')`, 'voice panel');
    await a.click('Bağlantıyı Kes');
    await sleep(3000);
    const live = await a.eval(`__mics.filter((t) => t.readyState === 'live').length`);
    check('quick leave: microphone released', live === 0, `${live} live tracks`);
    const badge = await b.eval('__voiceButton().textContent');
    check('quick leave: no ghost participant', badge === 'Genel Ses', badge);
  },

  // The microphone is unplugged while in the channel; the default one takes over.
  async micunplug(a, b) {
    await a.joinVoice();
    await sleep(1500);
    await b.joinVoice();
    await checkBothHear(a, b, 'join');
    await a.eval(`(() => {
      const mic = __mics.at(-1);
      mic.stop();
      mic.dispatchEvent(new Event('ended'));
      navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
    })()`);
    await sleep(2500);
    check('mic unplugged: B hears A again', (await b.hears(10_000)) !== null);
  },
};

const inOneGroup = (scenario) => async (a, b) => {
  await b.joinGroup(await a.createGroup());
  await scenario(a, b);
};

await runScenarios(
  Object.fromEntries(Object.entries(scenarios).map(([name, run]) => [name, inOneGroup(run)])),
  import.meta.url,
  9340,
);
