// End-to-end voice test: two real Electron clients, a local Echo server and spoken audio.
//
//   pnpm dev:server                          (in another terminal)
//   pnpm test:voice                          (builds, then runs every scenario)
//   node scripts/voice-e2e.mjs basic         (one scenario, no build)
//
// Audibility is measured on the signal each client sends to its speakers, not on
// connection states. The clients run hidden, muted and at low priority, one pair at a time,
// so the test can run while the computer is in use.
/* global window, document, navigator, fetch, Event, WebSocket, HTMLInputElement, AudioNode, AudioDestinationNode, GainNode */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { constants, setPriority } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const desktopDir = join(root, 'apps', 'desktop');
const electronPath = createRequire(join(desktopDir, 'package.json'))('electron');
const outDir = process.env.ECHO_E2E_OUT ?? 'out-e2e';
const mainEntry = join(desktopDir, outDir, 'main', 'index.js');
const hiddenEntry = join(root, 'scripts', 'voice-e2e-main.mjs');
const speechFile = process.env.ECHO_E2E_WAV;
const AUDIBLE = 0.01;
const SILENT = 0.001;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Runs in the page before the app: records peers, sockets and the speaker signal.
function pageHooks() {
  window.__peers = [];
  window.__sockets = [];
  window.__mics = [];
  window.__taps = [];
  window.__invite = null;

  const NativePeer = window.RTCPeerConnection;
  window.RTCPeerConnection = class extends NativePeer {
    constructor(...args) {
      super(...args);
      window.__peers.push(this);
    }
  };
  const NativeSocket = window.WebSocket;
  window.WebSocket = class extends NativeSocket {
    constructor(...args) {
      super(...args);
      window.__sockets.push(this);
    }
    send(data) {
      // Point every ICE candidate at an unroutable address to simulate a blocked network
      const blocked = window.__blockIce && String(data).includes('voice.signal');
      super.send(
        blocked
          ? data.replace(/(candidate:\S+ \d \S+ \d+ )\S+ \d+( typ)/g, '$1192.0.2.1 9$2')
          : data,
      );
    }
  };
  const nativeConnect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (target, ...rest) {
    if (target instanceof AudioDestinationNode && this instanceof GainNode) {
      const analyser = this.context.createAnalyser();
      analyser.fftSize = 2048;
      nativeConnect.call(this, analyser);
      window.__taps.push({ ctx: this.context, analyser });
    }
    return nativeConnect.call(this, target, ...rest);
  };
  const media = navigator.mediaDevices;
  const nativeGum = media.getUserMedia.bind(media);
  media.getUserMedia = async (constraints) => {
    const stream = await nativeGum(constraints);
    window.__mics.push(...stream.getAudioTracks());
    return stream;
  };
  const nativeFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const res = await nativeFetch(input, init);
    if (String(input).endsWith('/api/groups') && init?.method === 'POST') {
      window.__invite = (await res.clone().json()).inviteCode ?? null;
    }
    return res;
  };

  window.__speakerLevel = () => {
    let peak = 0;
    for (const { ctx, analyser } of window.__taps) {
      if (ctx.state !== 'running') continue;
      const buf = new Float32Array(analyser.fftSize);
      analyser.getFloatTimeDomainData(buf);
      peak = Math.max(peak, Math.sqrt(buf.reduce((s, v) => s + v * v, 0) / buf.length));
    }
    return peak;
  };
  // Average level and highest sample over a period, i.e. how loud it is and whether it clips
  window.__loudness = async (ms) => {
    let sum = 0;
    let count = 0;
    let max = 0;
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const { analyser } = window.__taps.at(-1);
      const buf = new Float32Array(analyser.fftSize);
      analyser.getFloatTimeDomainData(buf);
      for (const v of buf) {
        sum += v * v;
        max = Math.max(max, Math.abs(v));
      }
      count += buf.length;
      await new Promise((r) => setTimeout(r, 40));
    }
    return { rms: Math.sqrt(sum / count), max };
  };
  window.__type = (placeholder, value) => {
    const el = document.querySelector(`input[placeholder="${placeholder}"]`);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    setTimeout(() => el.form.requestSubmit(), 50);
  };
  window.__voiceButton = () =>
    [...document.querySelectorAll('button')].find((b) => b.textContent.startsWith('Genel Ses'));
}

class Client {
  constructor(name, port) {
    this.name = name;
    this.port = port;
    this.profile = `e2e-${process.pid}-${name}`;
    this.nextId = 1;
    this.pending = new Map();
    this.logs = [];
  }

  async start() {
    const env = { ...process.env, ECHO_PROFILE: this.profile };
    delete env.ELECTRON_RENDERER_URL;
    delete env.ELECTRON_RUN_AS_NODE;
    const args = [
      hiddenEntry,
      `--remote-debugging-port=${this.port}`,
      '--mute-audio',
      '--disable-gpu',
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
    ];
    if (speechFile) args.push(`--use-file-for-fake-audio-capture=${speechFile}`);
    this.proc = spawn(electronPath, args, { env, stdio: 'ignore', windowsHide: true });
    setPriority(this.proc.pid, constants.priority.PRIORITY_BELOW_NORMAL);

    const target = await poll(async () => {
      const list = await fetch(`http://127.0.0.1:${this.port}/json`).then((r) => r.json());
      return list.find((t) => t.type === 'page' && t.url.includes('index.html'));
    }, 30_000, `${this.name}: window did not open`);

    this.ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r) => (this.ws.onopen = r));
    this.ws.onmessage = ({ data }) => {
      const msg = JSON.parse(data);
      if (msg.method === 'Runtime.consoleAPICalled') {
        this.logs.push(msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
      }
      this.pending.get(msg.id)?.(msg);
      this.pending.delete(msg.id);
    };
    await this.cdp('Runtime.enable');
    await this.cdp('Page.enable');
    await this.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(${pageHooks})()` });
    if (process.env.ECHO_E2E_NS) {
      const settings = JSON.stringify({ noiseSuppressionMode: process.env.ECHO_E2E_NS });
      await this.cdp('Page.addScriptToEvaluateOnNewDocument', {
        source: `localStorage.setItem('echo_audio_processing', ${JSON.stringify(settings)})`,
      });
    }
    await this.cdp('Page.reload');
    await this.until(`!!document.querySelector('input[placeholder="Örn: Erdem"]')`, 'onboarding');
    await this.eval(`__type('Örn: Erdem', 'Test ${this.name}')`);
    // The main screen is already rendered behind the onboarding dialog, so wait for that to go.
    await this.until(
      `!document.querySelector('input[placeholder="Örn: Erdem"]') &&
       !!document.querySelector('[title="Grup Ekle veya Katıl"]')`,
      'main screen',
    );
  }

  cdp(method, params = {}) {
    const id = this.nextId++;
    return new Promise((res, rej) => {
      this.pending.set(id, (m) => (m.error ? rej(new Error(m.error.message)) : res(m.result)));
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const r = await this.cdp('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    });
    if (r.exceptionDetails) {
      throw new Error(`${this.name}: ${r.exceptionDetails.exception?.description ?? 'eval failed'}`);
    }
    return r.result.value;
  }

  until(expression, label, timeout = 15_000) {
    return poll(() => this.eval(expression), timeout, `${this.name}: timed out: ${label}`);
  }

  click(title) {
    return this.eval(`document.querySelector('[title="${title}"]').click()`);
  }

  async createGroup() {
    await this.click('Grup Ekle veya Katıl');
    await this.until(`!!document.querySelector('input[placeholder="Örn: Oyun Ekibi"]')`, 'dialog');
    await this.eval(`__type('Örn: Oyun Ekibi', 'E2E')`);
    await this.until(`!!__voiceButton()`, 'group');
    return this.eval('window.__invite');
  }

  async joinGroup(code) {
    await this.click('Grup Ekle veya Katıl');
    await sleep(200);
    await this.eval(
      `[...document.querySelectorAll('button')].find((b) => b.textContent === 'Davetle Katıl').click()`,
    );
    await this.until(`!!document.querySelector('input[placeholder="Örn: ECHO-XXXX-XXXX"]')`, 'dialog');
    await this.eval(`__type('Örn: ECHO-XXXX-XXXX', ${JSON.stringify(code)})`);
    await this.until(`!!__voiceButton()`, 'group');
  }

  joinVoice() {
    return this.eval('__voiceButton().click()');
  }

  livePeers() {
    return this.eval(
      `__peers.filter((p) => p.signalingState !== 'closed').map((p) => p.connectionState)`,
    );
  }

  /** Time until this client's speakers carry sound, or null when they stay silent. */
  async hears(timeout = 15_000) {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      if ((await this.eval('__speakerLevel()')) > AUDIBLE) return Date.now() - started;
      await sleep(50);
    }
    return null;
  }

  /** Loudest speaker level over a window long enough to span pauses in the speech. */
  async peak(ms = 3000) {
    let peak = 0;
    const end = Date.now() + ms;
    while (Date.now() < end) {
      peak = Math.max(peak, await this.eval('__speakerLevel()'));
      await sleep(40);
    }
    return peak;
  }

  stop() {
    this.ws?.close();
    if (this.proc?.pid) {
      if (process.platform === 'win32') {
        spawnSync('taskkill', ['/PID', String(this.proc.pid), '/T', '/F'], {
          stdio: 'ignore',
          windowsHide: true,
        });
      } else {
        this.proc.kill('SIGKILL');
      }
    }
    // The profile name contains our pid, so this only ever removes what this run created.
    if (process.env.APPDATA) {
      rmSync(join(process.env.APPDATA, `Echo_${this.profile}`), {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 200,
      });
    }
  }
}

async function poll(fn, timeout, message) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const value = await Promise.resolve()
      .then(fn)
      .catch(() => null);
    if (value) return value;
    await sleep(150);
  }
  throw new Error(message);
}

const results = [];
function check(name, ok, detail = '') {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail === '' ? '' : `  (${detail})`}`);
}

async function checkBothHear(a, b, label, timeout) {
  const [ta, tb] = await Promise.all([a.hears(timeout), b.hears(timeout)]);
  check(`${label}: A hears B`, ta !== null, ta === null ? 'silent' : `${ta} ms`);
  check(`${label}: B hears A`, tb !== null, tb === null ? 'silent' : `${tb} ms`);
}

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

  // The signaling socket drops (Wi-Fi blip, server deploy) while both stay in the channel.
  async socketdrop(a, b) {
    await a.joinVoice();
    await sleep(1500);
    await b.joinVoice();
    await checkBothHear(a, b, 'join');
    // First the server notices the drop at once, then it still believes the old socket is alive.
    for (const [name, client, serverNotices] of [['A', a, true], ['B', b, false]]) {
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

  // The first connection attempt cannot succeed; once the network allows it, voice must start.
  async netloss(a, b) {
    await Promise.all([a, b].map((c) => c.eval('window.__blockIce = true')));
    await a.joinVoice();
    await sleep(1500);
    await b.joinVoice();
    const failed = `__peers.some((p) => p.connectionState === 'failed' || p.signalingState === 'closed')`;
    await Promise.all([a, b].map((c) => c.until(failed, 'connection failure', 45_000)));
    const status = await b.eval(`document.body.innerText.includes('Ses Bağlandı')`);
    check('blocked network: not shown as connected', !status);
    await Promise.all([a, b].map((c) => c.eval('window.__blockIce = false')));
    await checkBothHear(a, b, 'after network returns', 40_000);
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
      console.log(`      %${percent}: rms ${(20 * Math.log10(rms)).toFixed(1)} dB, max ${max.toFixed(2)}`);
    }
    const db = (x, y) => 20 * Math.log10(levels[x].rms / levels[y].rms);
    // A voice that already peaks near full scale cannot get much louder without clipping
    const minBoost = levels[100].max < 0.5 ? 12 : 0;
    check(`volume: 200% is over ${minBoost} dB louder than 100%`, db(200, 100) > minBoost, `${db(200, 100).toFixed(1)} dB`);
    check('volume: 50% is quieter than 100%', db(50, 100) < -4.5, `${db(50, 100).toFixed(1)} dB`);
    check('volume: 200% does not clip', levels[200].max < 1, levels[200].max.toFixed(2));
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
      check(`mic test, ${label}: echo canceller ${loopback ? 'off' : 'on'}`, canceller === !loopback);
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
    if (!(await a.eval(`!!${button('Mikrofonu Test Et')}`))) await a.eval(`${button('Ses')}.click()`);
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

async function runScenario(name) {
  const index = Object.keys(scenarios).indexOf(name);
  const clients = [new Client('A', 9340 + index * 2), new Client('B', 9341 + index * 2)];
  const [a, b] = clients;
  try {
    await Promise.all(clients.map((c) => c.start()));
    await b.joinGroup(await a.createGroup());
    await scenarios[name](a, b);
  } catch (err) {
    check(name, false, err.message);
  } finally {
    if (results.includes(false) || process.env.ECHO_E2E_LOGS) {
      for (const c of clients) {
        const lines = c.logs.filter((l) => !l.includes('iceServers')).slice(-25);
        console.log(`--- ${c.name} console\n${lines.map((l) => l.slice(0, 220)).join('\n')}`);
      }
    }
    clients.forEach((c) => c.stop());
  }
}

const name = process.argv[2];
if (name) {
  if (!scenarios[name]) throw new Error(`Unknown scenario. Use: ${Object.keys(scenarios).join(', ')}`);
  if (!existsSync(mainEntry)) throw new Error('Test build missing, run "pnpm test:voice" first.');
  await runScenario(name);
  process.exit(results.length > 0 && results.every(Boolean) ? 0 : 1);
}

// No scenario given: build once, then run every scenario in its own process.
const build = spawnSync('pnpm', ['exec', 'electron-vite', 'build', '--outDir', 'out-e2e'], {
  cwd: desktopDir,
  env: { ...process.env, VITE_SERVER_URL: 'http://localhost:8787' },
  stdio: 'inherit',
  shell: true,
  windowsHide: true,
});
if (build.status !== 0) process.exit(1);
let failed = false;
for (const next of Object.keys(scenarios)) {
  console.log(`\n== ${next}`);
  const run = spawnSync(process.execPath, [fileURLToPath(import.meta.url), next], {
    stdio: 'inherit',
    windowsHide: true,
  });
  failed ||= run.status !== 0;
}
process.exit(failed ? 1 : 0);
