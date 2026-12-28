// Shared by the end-to-end tests: a real Electron client that runs hidden, muted and at low
// priority, and is controlled through the DevTools protocol.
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
export const AUDIBLE = 0.01;
export const SERVER_URL = process.env.ECHO_E2E_SERVER ?? 'http://localhost:8787';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
    // The app's own sounds have an output as well; the person is the loudest one.
    const heard = new Map();
    const end = Date.now() + ms;
    while (Date.now() < end) {
      for (const { ctx, analyser } of window.__taps) {
        // A closed output keeps showing the last thing it played.
        if (ctx.state !== 'running') continue;
        const tap = heard.get(analyser) ?? { sum: 0, count: 0, max: 0 };
        heard.set(analyser, tap);
        const buf = new Float32Array(analyser.fftSize);
        analyser.getFloatTimeDomainData(buf);
        for (const v of buf) {
          tap.sum += v * v;
          tap.max = Math.max(tap.max, Math.abs(v));
        }
        tap.count += buf.length;
      }
      await new Promise((r) => setTimeout(r, 40));
    }
    const { sum, count, max } = [...heard.values()].sort((x, y) => y.sum - x.sum)[0];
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

export class Client {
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
    // Another build for B, relative to apps/desktop, checks that two versions work together
    if (this.name === 'B' && process.env.ECHO_E2E_OUT_B)
      env.ECHO_E2E_OUT = process.env.ECHO_E2E_OUT_B;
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

    await this.connect();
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

  /** Attaches to the page of the running app. */
  async connect() {
    this.ws?.close();
    const target = await poll(
      async () => {
        const list = await fetch(`http://127.0.0.1:${this.port}/json`).then((r) => r.json());
        return list.find((t) => t.type === 'page' && t.url.includes('index.html'));
      },
      30_000,
      `${this.name}: window did not open`,
    );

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
      throw new Error(
        `${this.name}: ${r.exceptionDetails.exception?.description ?? 'eval failed'}`,
      );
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
    await this.until(
      `!!document.querySelector('input[placeholder="Örn: ECHO-XXXX-XXXX"]')`,
      'dialog',
    );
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

export async function poll(fn, timeout, message) {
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
export function check(name, ok, detail = '') {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail === '' ? '' : `  (${detail})`}`);
}

async function runScenario(name, run, firstPort) {
  const clients = [new Client('A', firstPort), new Client('B', firstPort + 1)];
  try {
    await Promise.all(clients.map((c) => c.start()));
    await run(...clients);
  } catch (err) {
    check(name, false, err.message);
  } finally {
    if (results.includes(false) || process.env.ECHO_E2E_LOGS) {
      for (const c of clients) {
        const lines = c.logs.slice(-25);
        console.log(`--- ${c.name} console\n${lines.map((l) => l.slice(0, 220)).join('\n')}`);
      }
    }
    clients.forEach((c) => c.stop());
  }
}

/** Runs the scenario named on the command line, or builds once and runs each in its own process. */
export async function runScenarios(scenarios, script, firstPort) {
  const names = Object.keys(scenarios);
  const name = process.argv[2];
  if (name) {
    if (!scenarios[name]) throw new Error(`Unknown scenario. Use: ${names.join(', ')}`);
    if (!existsSync(mainEntry))
      throw new Error('Test build missing, run without a scenario first.');
    await runScenario(name, scenarios[name], firstPort + names.indexOf(name) * 2);
    process.exit(results.length > 0 && results.every(Boolean) ? 0 : 1);
  }

  const build = spawnSync('pnpm', ['exec', 'electron-vite', 'build', '--outDir', 'out-e2e'], {
    cwd: desktopDir,
    env: { ...process.env, VITE_SERVER_URL: SERVER_URL },
    stdio: 'inherit',
    shell: true,
    windowsHide: true,
  });
  if (build.status !== 0) process.exit(1);
  let failed = false;
  for (const next of names) {
    console.log(`\n== ${next}`);
    const run = spawnSync(process.execPath, [fileURLToPath(script), next], {
      stdio: 'inherit',
      windowsHide: true,
    });
    failed ||= run.status !== 0;
  }
  process.exit(failed ? 1 : 0);
}
