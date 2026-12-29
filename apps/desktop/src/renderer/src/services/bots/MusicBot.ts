import { VoiceBot } from './VoiceBot';
import type { BotManifest, VoiceSignalData, MusicTrack } from '@echo/shared';
import { playlistIdOf } from '../playlistLink';
import { openPlaylist, queuePlaylist } from '../playlists';
import { wsService } from '../websocket';
import { iceServersService } from '../iceServers';
import { getSignedAuthHeaders } from '../signedFetch';
import { SERVER_HTTP_URL } from '../../config';
import { useVoiceStore } from '../../stores/useVoiceStore';
import { useMusicStore } from '../../stores/useMusicStore';
import { useAuthStore } from '../../stores/useAuthStore';

export class MusicBot extends VoiceBot {
  public override readonly manifest: BotManifest = {
    id: 'bot-music',
    name: 'Echo Müzik',
    description: 'Discord tarzı yüksek kaliteli WebRTC müzik botu',
    avatarUrl: '',
    type: 'music',
    capabilities: ['voice', 'chat_commands', 'audio_stream'],
    prefix: '!',
    color: '#8b5cf6',
    commands: [
      {
        name: 'play',
        description: 'Şarkı arar ve çalar veya sıraya ekler',
        usage: '!play <şarkı adı, YouTube şarkı veya liste linki>',
        aliases: ['p', 'çal', 'oynat'],
      },
      {
        name: 'pause',
        description: 'Çalan şarkıyı duraklatır',
        usage: '!pause',
        aliases: ['duraklat', 'beklet'],
      },
      {
        name: 'resume',
        description: 'Duraklatılan şarkıyı devam ettirir',
        usage: '!resume',
        aliases: ['devam'],
      },
      {
        name: 'skip',
        description: 'Sıradaki şarkıya geçer',
        usage: '!skip',
        aliases: ['s', 'next', 'atla', 'geç'],
      },
      {
        name: 'stop',
        description: 'Müziği tamamen durdurur ve sırayı temizler',
        usage: '!stop',
        aliases: ['durdur', 'kapat'],
      },
      {
        name: 'queue',
        description: 'Çalma kuyruğunu gösterir',
        usage: '!queue',
        aliases: ['q', 'kuyruk', 'sıra'],
      },
      {
        name: 'help',
        description: 'Kullanılabilir bot komutlarını listeler',
        usage: '!help',
        aliases: ['yardım', 'komutlar', 'h', 'müzik', 'music'],
      },
    ],
  };

  private audioCtx: AudioContext | null = null;
  private audioDestination: MediaStreamAudioDestinationNode | null = null;
  private unregisterBotSignalListener: (() => void) | null = null;

  constructor() {
    super();
    if (typeof window !== 'undefined' && window.echoApi?.music?.onBotSignal) {
      this.unregisterBotSignalListener = window.echoApi.music.onBotSignal(
        ({ toUserId, signal }) => {
          if (this.activeChannelId && this.isHostActive) {
            wsService.sendVoiceSignal(
              this.activeChannelId,
              toUserId,
              signal as VoiceSignalData,
              this.id,
            );
          }
        },
      );
    }
  }

  public override handleIncomingSignal(fromUserId: string, signal: VoiceSignalData): void {
    if (!this.isHostActive || !this.activeChannelId) return;

    if (window.echoApi?.music?.handleBotSignal) {
      const iceServers = iceServersService.getIceServers();
      void window.echoApi.music.handleBotSignal(fromUserId, signal, iceServers);
    }
  }

  public override handleUserLeft(userId: string): void {
    super.handleUserLeft(userId);
    if (window.echoApi?.music?.removeBotPeer) {
      void window.echoApi.music.removeBotPeer(userId);
    }
  }

  public initAudioPipeline(): MediaStreamTrack | null {
    try {
      if (!this.audioCtx || this.audioCtx.state === 'closed') {
        const AudioContextClass =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.audioCtx = new AudioContextClass();
      }
      if (!this.audioDestination) {
        this.audioDestination = this.audioCtx.createMediaStreamDestination();
      }
      const track = this.audioDestination.stream.getAudioTracks()[0] ?? null;
      this.setAudioTrack(track);
      return track;
    } catch (err) {
      console.warn('[MusicBot] Failed to initialize audio pipeline:', err);
      return null;
    }
  }

  public override async onCommand(
    command: string,
    args: string[],
    _rawText: string,
    context: { channelId: string; groupId: string },
  ): Promise<boolean> {
    const currentVoiceChannelId = useVoiceStore.getState().currentChannelId;
    if (!currentVoiceChannelId) {
      if (command === 'help') return this.postHelp(context.channelId);
      this.postNotice(context.channelId, '⚠️ Müzik için önce bir ses kanalına katıl.');
      return true;
    }

    switch (command) {
      case 'play': {
        const query = args.join(' ').trim();
        if (!query) {
          this.postNotice(
            context.channelId,
            '⚠️ Lütfen çalmak istediğiniz şarkının adını veya linkini yazın: `!play <şarkı>`',
          );
          return true;
        }

        this.postNotice(context.channelId, `🔍 **"${query}"** aranıyor...`);
        try {
          const listId = playlistIdOf(query);
          const playlist = listId ? await openPlaylist(listId) : null;
          if (playlist) {
            queuePlaylist(currentVoiceChannelId, playlist, false);
            this.postNotice(
              context.channelId,
              `🎶 **${playlist.title}** listesinden ${playlist.tracks.length} şarkı sıraya eklendi.`,
            );
            return true;
          }
          const res = await fetch(
            `${SERVER_HTTP_URL}/api/music/search?q=${encodeURIComponent(query)}`,
            { headers: await getSignedAuthHeaders('search') },
          );
          if (res.ok) {
            const data = (await res.json()) as { results: MusicTrack[] };
            const track = data.results?.[0];
            if (track) {
              const identity = useAuthStore.getState().identity;
              const fullTrack: MusicTrack = {
                ...track,
                addedByUserId: identity?.userId || 'unknown',
                addedByName: identity?.displayName || 'Kullanıcı',
              };

              const currentPlayback = useMusicStore
                .getState()
                .getChannelPlayback(currentVoiceChannelId);
              if (currentPlayback && currentPlayback.status === 'playing') {
                wsService.sendMusicAction({
                  action: 'queue_add',
                  channelId: currentVoiceChannelId,
                  track: fullTrack,
                });
                this.postNotice(context.channelId, `🎵 **${track.title}** sıraya eklendi.`);
              } else {
                wsService.sendMusicAction({
                  action: 'play',
                  channelId: currentVoiceChannelId,
                  track: fullTrack,
                });
                this.postNotice(context.channelId, `▶️ Şimdi çalıyor: **${track.title}**`);
              }
            } else {
              this.postNotice(context.channelId, `❌ **"${query}"** için sonuç bulunamadı.`);
            }
          } else {
            this.postNotice(context.channelId, `❌ Şarkı aranamadı (HTTP ${res.status}).`);
          }
        } catch {
          this.postNotice(context.channelId, '❌ Şarkı aranırken bir hata oluştu.');
        }
        return true;
      }

      case 'pause': {
        wsService.sendMusicAction({ action: 'pause', channelId: currentVoiceChannelId });
        this.postNotice(context.channelId, '⏸️ Müzik duraklatıldı.');
        return true;
      }

      case 'resume': {
        wsService.sendMusicAction({ action: 'resume', channelId: currentVoiceChannelId });
        this.postNotice(context.channelId, '▶️ Müzik devam ettiriliyor.');
        return true;
      }

      case 'skip': {
        wsService.sendMusicAction({ action: 'skip', channelId: currentVoiceChannelId });
        this.postNotice(context.channelId, '⏭️ Sıradaki şarkıya geçildi.');
        return true;
      }

      case 'stop': {
        wsService.sendMusicAction({ action: 'stop', channelId: currentVoiceChannelId });
        this.postNotice(context.channelId, '⏹️ Müzik durduruldu ve sıra temizlendi.');
        return true;
      }

      case 'queue': {
        const state = useMusicStore.getState().getChannelPlayback(currentVoiceChannelId);
        if (!state || (!state.currentTrack && state.queue.length === 0)) {
          this.postNotice(context.channelId, '📭 Çalma kuyruğu şu anda boş.');
          return true;
        }

        let msg = '📜 **Müzik Kuyruğu:**\n';
        if (state.currentTrack) {
          msg += `▶️ **Şimdi Çalıyor:** ${state.currentTrack.title} (${state.currentTrack.duration})\n`;
        }
        if (state.queue.length > 0) {
          msg += state.queue
            .slice(0, 5)
            .map((t, i) => `${i + 1}. ${t.title} (${t.duration})`)
            .join('\n');
          if (state.queue.length > 5) {
            msg += `\n...ve ${state.queue.length - 5} şarkı daha`;
          }
        }
        this.postNotice(context.channelId, msg);
        return true;
      }

      case 'help':
        return this.postHelp(context.channelId);

      default:
        return false;
    }
  }

  private postHelp(channelId: string): true {
    const lines = this.commands.map((cmd) => `• \`${cmd.usage}\` — ${cmd.description}`);
    this.postNotice(channelId, ['🤖 **Müzik komutları:**', ...lines].join('\n'));
    return true;
  }

  private postNotice(channelId: string, content: string): void {
    wsService.sendMessage(channelId, content);
  }

  public override destroy(): void {
    super.destroy();
    if (this.unregisterBotSignalListener) {
      this.unregisterBotSignalListener();
      this.unregisterBotSignalListener = null;
    }
    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      void this.audioCtx.close().catch(() => {});
    }
    this.audioCtx = null;
    this.audioDestination = null;
  }
}

export const musicBot = new MusicBot();
