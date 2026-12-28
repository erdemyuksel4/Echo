# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project rules

@AGENTS.md

`AGENTS.md` (imported above) is binding: roles, stop-and-ask list, security rules, report format. Product design is in `ARCHITECTURE.md`, status in `docs/PROGRESS.md`, scope proposals go to `docs/CHANGE_REQUESTS.md`. Talk to the user in Turkish; code, comments and commit messages are English (Conventional Commits).

Echo is a Discord-like chat app (groups, text/voice channels, DM, media, screen share) for a small friend group, running on Cloudflare's Free plan.

## Commands

pnpm workspace, run from the repo root.

```powershell
pnpm install
pnpm dev                # wrangler dev (:8787) + electron-vite dev
pnpm dev:server
pnpm dev:desktop
pnpm dev:user2          # second desktop instance with an isolated profile
pnpm typecheck
pnpm lint
pnpm test               # Vitest in packages/shared and apps/server
pnpm format
pnpm build:exe          # Windows NSIS installer in apps/desktop/dist
pnpm build:linux
pnpm test:dual          # two windows from dist/win-unpacked (run build:exe first)
pnpm mobile:analyze     # flutter analyze in apps/mobile
pnpm mobile:test
```

Single test file, or single test by name:

```powershell
pnpm --filter @echo/shared exec vitest run src/__tests__/voice.test.ts
pnpm --filter @echo/server exec vitest run test/group.spec.ts -t "invalid signature"
```

The desktop app has a few unit tests (`apps/desktop/test`) for the account file, signing and the outbox; the rest is covered end to end. `pnpm test:chat` runs messages, invites, files and streams in two hidden Electron clients (`ECHO_E2E_SERVER` picks another local server, `ECHO_E2E_OUT_B` an older build for the second client). `pnpm test:voice` runs two hidden Electron clients against a local server (`pnpm dev:server` must be running) and measures what each one hears; set `ECHO_E2E_WAV` to a WAV file with speech.

**The desktop app talks to the production Worker by default**, even under `pnpm dev` (`apps/desktop/src/renderer/src/config.ts`). To use the local server:

```powershell
$env:VITE_SERVER_URL = 'http://localhost:8787'; pnpm dev
```

The mobile app hardcodes the production URL in `apps/mobile/lib/core/constants.dart`.

### Release and deploy

- `pnpm release` (patch) / `pnpm release:minor` bumps the version in the four `package.json` files, builds `EchoUpdater` (.NET 9) and the installer, gives the `next` entry in `apps/desktop/src/renderer/src/releaseNotes.json` its version, commits those files, tags, pushes `main` and the tag, and uploads a GitHub Release that installed clients auto-update to. `AGENTS.md` §8 asks for this after each finished feature or fix. It refuses to start outside `main`, with uncommitted changes outside `docs/`, when GitHub is ahead, when that `next` entry is missing (write one or more short Turkish lines about what users will notice; they see them once after the update), or when typecheck, lint or tests fail (`scripts/release-checks.mjs`). Afterwards the server tells open clients about the release, which needs `RELEASE_NOTIFY_SECRET` in `apps/server/.dev.vars`.
- Server changes do not ship with a release. Deploy with `pnpm --filter @echo/server run deploy` (the `run` matters: `pnpm deploy` is a pnpm built-in).
- `.github/workflows/release.yml` is manual (`workflow_dispatch`) only.

## Architecture

- `packages/shared`: Zod schemas, WebSocket event names, Ed25519 identity, E2EE and device-link crypto, safe Markdown renderer. Consumed as TypeScript source (no build step); everything is exported through `src/index.ts`.
- `apps/server`: Hono Worker (`src/index.ts`) plus two SQLite Durable Objects.
- `apps/desktop`: Electron (`main`, `preload`) and a React + Zustand + Tailwind renderer.
- `apps/mobile`: Flutter client with its own Dart copy of the protocol, models and crypto.
- `apps/updater`: small WPF app bundled into the Windows installer as `EchoUpdater.exe`.

### Server

The Worker validates HTTP requests and forwards them to a Durable Object over internal `http://do/internal/...` fetches.

- `GroupDO` (one per group, addressed by lowercased group id): members, channels, messages, threads, reactions, chunked attachments, invites, voice/screen-share signaling, music actions and the Discord bridge. Invite codes embed the group id, which is how join requests are routed.
- `UserDO` (one per user): group memberships and DMs, where the sender's object forwards each message to the recipient's. A single extra instance named `global-device-link` holds QR/code device-pairing sessions.

WebSockets use the hibernation API, so per-connection state lives in the socket attachment and in-memory maps must be rebuildable (see `ensureVoiceRoomsLoaded`). Schema changes are made in `initDatabase()` as `CREATE TABLE IF NOT EXISTS` plus guarded `ALTER TABLE` statements, because deployed objects already hold data. `GroupDO` has one `alarm()` shared by Discord polling and the 90-day retention cleanup.

Server tests run in plain Node with `cloudflare:workers` aliased to a stub class (`test/mocks/`): there is no Durable Object runtime or SQLite, so passing tests do not prove DO behavior. `live-integration.spec.ts` passes silently unless a server is listening on `127.0.0.1:8787` (or `TEST_SERVER_URL`).

### Protocol and auth

Messages use the envelope `{ v: 1, t, id?, d }`. Adding or changing an event touches, in order: `packages/shared/src/schemas/` (`protocol.ts` holds the event names), the `switch` in `GroupDO.webSocketMessage` (or `UserDO`), the desktop `services/websocket.ts` / `dmWebsocket.ts` and the matching store, and by hand the mobile `core/network/` and `models/models.dart`. Installed clients update at their own pace, so keep changes backward compatible.

Identity is a device-generated Ed25519 key. Signed payloads are pipe-delimited strings (`echo-auth|<target>|<ts>`, `echo-create-group|<name>|<ts>`, and similar) with a ±60 s timestamp window; signer and verifier must build the identical string. The group socket authenticates with its first `auth` message, the user socket (`/ws/user`) with query parameters. Not every HTTP route is signed (for example memberships, DM thread list and attachments), so do not copy an existing route as proof that `AGENTS.md` §7 is satisfied.

### Desktop

- The private key stays in the main process (`main/identity.ts`); the renderer asks for signatures over IPC.
- A new IPC call needs the handler in `main/`, the implementation and `EchoApi` type in `preload/index.ts`, **and** a manual update of `preload/index.d.ts`, which is what types `window.echoApi` for the renderer. The other `.d.ts` files beside sources, and `electron-vite.config.js` / `.d.ts`, are old emitted output; edit the `.ts`/`.tsx`.
- electron-vite looks for `electron.vite.config.*`, so the hyphenated `electron-vite.config.*` files are not picked up. Do not rely on settings in them (such as the `@renderer` alias).
- Renderer logic is split into singleton services (`services/`) that own sockets and WebRTC peers and write into Zustand stores (`stores/`); components read the stores. `websocket.ts` is the hub that dispatches group events to voice (`webrtc.ts`), screen share (`screenShare/transport.ts`), P2P file transfer and bots.
- Voice and screen share are P2P mesh over WebRTC; ICE servers come from `/api/turn`, falling back to STUN. Microphone noise suppression uses RNNoise in an AudioWorklet.
- Bots run client-side (`services/bots/`). Music playback uses a separate player window managed by `main/musicPlayer.ts`, which also receives the bot's WebRTC signaling.
- The CSP is a meta tag in `renderer/index.html`; new remote origins must be allowed there.

## Where the docs lag the code

`ARCHITECTURE.md` still lists mobile, bots, webhooks, threads and message encryption as out of scope; all have since been added in some form. `AGENTS.md` asks for an `i18n` dictionary, but none exists and Turkish UI strings are inline. Treat the code as the description of current behavior, and ask before changing an architectural decision.
