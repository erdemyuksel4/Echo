import React, { useState, useEffect } from 'react';
import {
  Music,
  Search,
  Play,
  Pause,
  SkipForward,
  Square,
  Repeat,
  Volume2,
  VolumeX,
  ListPlus,
  Trash2,
  Loader2,
  Radio,
  CheckCircle,
  LogIn,
  AlertCircle,
} from 'lucide-react';
import type { MusicTrack, PlaylistContent } from '@echo/shared';
import { useMusicStore } from '../../stores/useMusicStore';
import { useVoiceStore } from '../../stores/useVoiceStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { wsService } from '../../services/websocket';
import { getSignedAuthHeaders } from '../../services/signedFetch';
import { serverNow } from '../../services/serverClock';
import { webrtcService } from '../../services/webrtc';
import { SERVER_HTTP_URL } from '../../config';
import { Backdrop } from '../ui/Backdrop';
import { playlistIdOf } from '../../services/playlistLink';
import { openPlaylist, queuePlaylist } from '../../services/playlists';
import { PlaylistHeader } from './PlaylistHeader';

const MUSIC_BOT_ID = 'bot-music';

export const MusicModal: React.FC = () => {
  const { currentChannelId, peerVolumes, peerMuted } = useVoiceStore();
  const volume = Math.round((peerVolumes[MUSIC_BOT_ID] ?? 1) * 100);
  const isMuted = Boolean(peerMuted[MUSIC_BOT_ID]);
  const setVolume = (percent: number): void =>
    webrtcService.setPeerVolume(MUSIC_BOT_ID, percent / 100);
  const toggleMute = (): void => webrtcService.setPeerMuted(MUSIC_BOT_ID, !isMuted);
  const { identity } = useAuthStore();
  const { isPanelOpen, setPanelOpen, isAdPlaying, setIsAdPlaying } = useMusicStore();

  const playbackState = useMusicStore((state) =>
    currentChannelId ? (state.playbackStates[currentChannelId] ?? null) : null,
  );

  const [activeTab, setActiveTab] = useState<'player' | 'search' | 'queue'>('player');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<MusicTrack[]>([]);
  const [playlist, setPlaylist] = useState<PlaylistContent | null>(null);
  const [problem, setProblem] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [seekTime, setSeekTime] = useState<number | null>(null);

  const currentTrack = playbackState?.currentTrack;
  const status = playbackState?.status ?? 'stopped';
  const queue = playbackState?.queue ?? [];
  const loopMode = playbackState?.loopMode ?? 'off';
  const durationSec = currentTrack?.durationSeconds || 180;

  // Real-time ticking playback position
  const [currentPosition, setCurrentPosition] = useState(playbackState?.positionSeconds ?? 0);
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  useEffect(() => {
    if (!window.echoApi?.music) return;
    void window.echoApi.music.checkAuth().then((res) => setIsLoggedIn(res.isLoggedIn));
    const cleanupAuth = window.echoApi.music.onAuthChange((res) => setIsLoggedIn(res.isLoggedIn));
    const cleanupAd = window.echoApi.music.onAdState((data) => setIsAdPlaying(data.isAd));
    return () => {
      cleanupAuth();
      cleanupAd();
    };
  }, [setIsAdPlaying]);

  useEffect(() => {
    if (status !== 'playing' || isAdPlaying) {
      if (!isAdPlaying) {
        setCurrentPosition(playbackState?.positionSeconds ?? 0);
      }
      return;
    }

    const interval = setInterval(() => {
      const elapsed = (serverNow() - (playbackState?.lastUpdatedTimestamp ?? serverNow())) / 1000;
      const pos = Math.min(durationSec, (playbackState?.positionSeconds ?? 0) + elapsed);
      setCurrentPosition(pos);
    }, 500);

    return () => clearInterval(interval);
  }, [
    status,
    isAdPlaying,
    playbackState?.positionSeconds,
    playbackState?.lastUpdatedTimestamp,
    durationSec,
  ]);

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!searchQuery.trim()) return;

    setIsSearching(true);
    setPlaylist(null);
    setProblem('');
    try {
      const listId = playlistIdOf(searchQuery);
      const opened = listId ? await openPlaylist(listId) : null;
      if (opened) {
        setPlaylist(opened);
        setSearchResults(
          opened.tracks.map((track) => ({ ...track, addedByUserId: '', addedByName: '' })),
        );
        return;
      }
      if (listId) setProblem('Bu liste açılamadı. Gizliyse önce "YouTube ile Giriş" yap.');
      const res = await fetch(
        `${SERVER_HTTP_URL}/api/music/search?q=${encodeURIComponent(searchQuery.trim())}`,
        { headers: await getSignedAuthHeaders('search') },
      );
      if (res.ok) {
        const data = (await res.json()) as { results: MusicTrack[] };
        setSearchResults(data.results || []);
      }
    } catch (err) {
      console.warn('Music search error:', err);
    } finally {
      setIsSearching(false);
    }
  };

  const handlePlayNow = (track: MusicTrack) => {
    if (!currentChannelId || !identity) return;
    const fullTrack: MusicTrack = {
      ...track,
      addedByUserId: identity.userId,
      addedByName: identity.displayName,
    };
    wsService.sendMusicAction({
      action: 'play',
      channelId: currentChannelId,
      track: fullTrack,
    });
    setActiveTab('player');
  };

  const handleAddToQueue = (track: MusicTrack) => {
    if (!currentChannelId || !identity) return;
    const fullTrack: MusicTrack = {
      ...track,
      addedByUserId: identity.userId,
      addedByName: identity.displayName,
    };
    wsService.sendMusicAction({
      action: 'queue_add',
      channelId: currentChannelId,
      track: fullTrack,
    });
  };

  const handleTogglePlayPause = () => {
    if (!currentChannelId) return;
    if (status === 'playing') {
      void window.echoApi?.music?.pause();
      wsService.sendMusicAction({ action: 'pause', channelId: currentChannelId });
    } else if (status === 'paused') {
      void window.echoApi?.music?.resume();
      wsService.sendMusicAction({ action: 'resume', channelId: currentChannelId });
    } else if (currentTrack) {
      void window.echoApi?.music?.resume();
      wsService.sendMusicAction({ action: 'play', channelId: currentChannelId });
    }
  };

  const handleSkip = () => {
    if (!currentChannelId) return;
    wsService.sendMusicAction({ action: 'skip', channelId: currentChannelId });
  };

  const handleStop = () => {
    if (!currentChannelId) return;
    void window.echoApi?.music?.stop();
    wsService.sendMusicAction({ action: 'stop', channelId: currentChannelId });
  };

  const handleToggleLoop = () => {
    if (!currentChannelId) return;
    const nextMode = loopMode === 'off' ? 'all' : loopMode === 'all' ? 'single' : 'off';
    wsService.sendMusicAction({ action: 'loop_mode', channelId: currentChannelId, mode: nextMode });
  };

  const handleRemoveQueueItem = (trackId: string) => {
    if (!currentChannelId) return;
    wsService.sendMusicAction({ action: 'queue_remove', channelId: currentChannelId, trackId });
  };

  const handleSeekCommit = (newPos: number) => {
    if (!currentChannelId) return;
    setSeekTime(null);
    setCurrentPosition(newPos);
    void window.echoApi?.music?.seek(newPos);
    wsService.sendMusicAction({
      action: 'seek',
      channelId: currentChannelId,
      positionSeconds: newPos,
    });
  };

  const formatSeconds = (sec: number) => {
    const s = Math.floor(sec);
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${m}:${rem < 10 ? '0' : ''}${rem}`;
  };

  if (!isPanelOpen) return null;

  return (
    <Backdrop onClose={() => setPanelOpen(false)}>
      <div className="w-full max-w-xl rounded-2xl border border-line bg-panel shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5 bg-panel">
          <div className="flex items-center gap-2.5 text-accent-soft">
            <Radio className="h-5 w-5 animate-pulse text-accent-soft" />
            <h2 className="text-sm font-semibold text-white tracking-wide">
              Birlikte Dinle & İzle (YouTube)
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {/* Google / YouTube Login Status */}
            {isLoggedIn ? (
              <button
                type="button"
                onClick={() => void window.echoApi.music.logoutGoogle()}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 px-2.5 py-1 text-xs font-semibold border border-emerald-500/30 transition cursor-pointer"
                title="YouTube hesabınız bağlı. Çıkış yapmak için tıklayın."
              >
                <CheckCircle className="h-3.5 w-3.5" />
                <span>YouTube Bağlı</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void window.echoApi.music.loginGoogle()}
                className="flex items-center gap-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white px-2.5 py-1 text-xs font-semibold shadow transition cursor-pointer"
                title="YouTube Premium hesabınızla giriş yaparak şarkıları tamamen reklamsız dinleyin"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>YouTube ile Giriş</span>
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-line px-5 bg-card">
          <button
            onClick={() => setActiveTab('player')}
            className={`py-2.5 px-4 text-xs font-semibold border-b-2 transition ${
              activeTab === 'player'
                ? 'border-accent text-white'
                : 'border-transparent text-fg-mute hover:text-fg'
            }`}
          >
            Çalan Parça
          </button>
          <button
            onClick={() => setActiveTab('search')}
            className={`py-2.5 px-4 text-xs font-semibold border-b-2 transition flex items-center gap-1.5 ${
              activeTab === 'search'
                ? 'border-accent text-white'
                : 'border-transparent text-fg-mute hover:text-fg'
            }`}
          >
            <Search className="h-3.5 w-3.5" />
            Şarkı / Video Ara
          </button>
          <button
            onClick={() => setActiveTab('queue')}
            className={`py-2.5 px-4 text-xs font-semibold border-b-2 transition flex items-center gap-1.5 ${
              activeTab === 'queue'
                ? 'border-accent text-white'
                : 'border-transparent text-fg-mute hover:text-fg'
            }`}
          >
            Kuyruk ({queue.length})
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 flex-1 min-h-[340px] flex flex-col justify-between">
          {/* TAB 1: PLAYER */}
          {activeTab === 'player' && (
            <div className="flex flex-col items-center justify-center flex-1 py-2">
              {currentTrack ? (
                <div className="w-full flex flex-col items-center">
                  {/* Thumbnail / Art */}
                  <div className="relative group w-48 h-28 md:w-64 md:h-36 rounded-xl overflow-hidden shadow-2xl border border-line bg-black mb-4 cursor-pointer">
                    <img
                      src={currentTrack.thumbnailUrl}
                      alt={currentTrack.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    {isAdPlaying && (
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-amber-500 text-ink font-semibold text-[11px] tracking-wide animate-pulse z-10 shadow-lg">
                        REKLAM
                      </span>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex items-end p-2.5 pointer-events-none">
                      <span className="text-[11px] text-accent-soft font-mono">
                        Ekleyen: {currentTrack.addedByName}
                      </span>
                    </div>
                  </div>

                  {/* Title & Author */}
                  <h3 className="text-sm font-semibold text-white text-center line-clamp-1 max-w-md px-2">
                    {currentTrack.title}
                  </h3>
                  <p className="text-xs text-fg-mute text-center mb-2">{currentTrack.author}</p>

                  {/* Host badge */}
                  {playbackState?.hostDisplayName && (
                    <div className="flex items-center gap-1.5 text-[12px] text-accent-soft mb-2 bg-accent/25 px-2.5 py-1 rounded-full border border-accent/20">
                      <span>Başlatan:</span>
                      <span className="font-semibold text-white">
                        {playbackState.hostDisplayName}
                      </span>
                      {playbackState.hostUserId === identity?.userId && (
                        <span className="text-[11px] text-accent-soft font-normal">(Siz)</span>
                      )}
                    </div>
                  )}

                  {/* Ad notification banner */}
                  {isAdPlaying && (
                    <div className="w-full max-w-md mb-3 px-3 py-2.5 rounded-xl bg-amber-500/20 border border-amber-500/50 flex items-center justify-center gap-2 text-amber-300 text-xs font-semibold animate-pulse shadow-lg shadow-amber-950/40">
                      <AlertCircle className="h-4 w-4 shrink-0 text-amber-400" />
                      <span>
                        YouTube Reklamı Oynatılıyor — Süre duraklatıldı, otomatik atlanıyor
                      </span>
                    </div>
                  )}

                  {/* Progress Slider */}
                  <div className="w-full max-w-md px-2 flex items-center gap-2 mb-4">
                    <span className="text-[11px] font-mono text-fg-mute w-10 text-right">
                      {formatSeconds(seekTime !== null ? seekTime : currentPosition)}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={durationSec}
                      value={seekTime !== null ? seekTime : Math.min(durationSec, currentPosition)}
                      onChange={(e) => setSeekTime(Number(e.target.value))}
                      onMouseUp={(e) =>
                        handleSeekCommit(Number((e.target as HTMLInputElement).value))
                      }
                      onTouchEnd={(e) =>
                        handleSeekCommit(Number((e.target as HTMLInputElement).value))
                      }
                      className="flex-1 h-1.5 bg-raised rounded-lg appearance-none cursor-pointer accent-accent-hi"
                    />
                    <span className="text-[11px] font-mono text-fg-mute w-10">
                      {currentTrack.duration || formatSeconds(durationSec)}
                    </span>
                  </div>

                  {/* Controls */}
                  <div className="flex items-center gap-4">
                    <button
                      onClick={handleToggleLoop}
                      className={`p-2 rounded-lg transition ${
                        loopMode !== 'off'
                          ? 'text-accent-soft bg-accent/25'
                          : 'text-fg-mute hover:text-white'
                      }`}
                      title={
                        loopMode === 'all'
                          ? 'Tümünü Tekrarla'
                          : loopMode === 'single'
                            ? 'Tek Parçayı Tekrarla'
                            : 'Tekrar Kapalı'
                      }
                    >
                      <Repeat className="h-4 w-4" />
                      {loopMode === 'single' && (
                        <span className="text-[10px] absolute font-semibold ml-3 -mt-2">1</span>
                      )}
                    </button>

                    <button
                      onClick={handleTogglePlayPause}
                      className="h-11 w-11 rounded-full bg-accent hover:bg-accent-hi text-white flex items-center justify-center shadow-lg transition active:scale-95"
                    >
                      {status === 'playing' ? (
                        <Pause className="h-5 w-5 fill-current" />
                      ) : (
                        <Play className="h-5 w-5 ml-0.5 fill-current" />
                      )}
                    </button>

                    <button
                      onClick={handleSkip}
                      className="p-2 text-fg-mute hover:text-white rounded-lg hover:bg-raised transition"
                      title="Sıradakine Geç"
                    >
                      <SkipForward className="h-5 w-5" />
                    </button>

                    <button
                      onClick={handleStop}
                      className="p-2 text-fg-mute hover:text-rose-400 rounded-lg hover:bg-raised transition"
                      title="Durdur & Sırayı Temizle"
                    >
                      <Square className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center text-center p-6">
                  <div className="h-16 w-16 rounded-full bg-card flex items-center justify-center text-fg-faint mb-3">
                    <Music className="h-8 w-8 text-accent-soft" />
                  </div>
                  <h4 className="text-sm font-semibold text-white mb-1">Şu an müzik çalmıyor</h4>
                  <p className="text-xs text-fg-mute max-w-xs mb-4">
                    YouTube'dan şarkı aratıp hemen çalabilir veya sıraya ekleyebilirsiniz.
                  </p>
                  <button
                    onClick={() => setActiveTab('search')}
                    className="px-4 py-2 rounded-full bg-accent hover:bg-accent-hi text-white text-xs font-semibold shadow transition mb-3"
                  >
                    Şarkı Ara
                  </button>
                  {!isLoggedIn && (
                    <button
                      type="button"
                      onClick={() => void window.echoApi.music.loginGoogle()}
                      className="text-[12px] text-fg-mute hover:text-white flex items-center gap-1.5 transition"
                    >
                      <LogIn className="h-3 w-3 text-red-400" />
                      <span>YouTube Premium ile tamamen reklamsız dinlemek için giriş yapın</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: SEARCH */}
          {activeTab === 'search' && (
            <div className="flex flex-col flex-1 gap-3">
              <form onSubmit={handleSearch} className="relative flex items-center gap-2">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Şarkı adı yaz ya da YouTube şarkı veya liste linki yapıştır..."
                  autoFocus
                  className="w-full rounded-xl bg-ink border border-line px-4 py-2.5 text-xs text-white placeholder-fg-faint focus:border-accent focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isSearching || !searchQuery.trim()}
                  className="px-4 py-2.5 bg-accent hover:bg-accent-hi disabled:opacity-50 text-white rounded-full text-xs font-semibold flex items-center gap-1.5 transition"
                >
                  {isSearching ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Search className="h-3.5 w-3.5" />
                  )}
                  Ara
                </button>
              </form>

              {problem && !isSearching && <p className="text-xs text-amber-300">{problem}</p>}
              {playlist && !isSearching && (
                <PlaylistHeader
                  playlist={playlist}
                  onAdd={(playNow) => {
                    if (currentChannelId) queuePlaylist(currentChannelId, playlist, playNow);
                    setActiveTab(playNow ? 'player' : 'queue');
                  }}
                />
              )}

              {/* Search Results List */}
              <div className="flex-1 overflow-y-auto max-h-64 space-y-2 pr-1">
                {isSearching ? (
                  <div className="flex items-center justify-center h-40 text-fg-mute text-xs gap-2">
                    <Loader2 className="h-4 w-4 animate-spin text-accent-soft" />
                    <span>YouTube'da aranıyor...</span>
                  </div>
                ) : searchResults.length === 0 ? (
                  <div className="flex items-center justify-center h-40 text-fg-faint text-xs">
                    {searchQuery
                      ? 'Sonuç bulunamadı.'
                      : 'Aramak için bir şarkı veya YouTube linki girin.'}
                  </div>
                ) : (
                  searchResults.map((track) => (
                    <div
                      key={track.id}
                      className="flex items-center justify-between p-2 rounded-xl bg-panel hover:bg-raised border border-line transition gap-3"
                    >
                      <img
                        src={track.thumbnailUrl}
                        alt={track.title}
                        className="w-16 h-10 object-cover rounded-lg bg-black flex-shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <h5 className="text-xs font-semibold text-white truncate">{track.title}</h5>
                        <p className="text-[11px] text-fg-mute truncate">
                          {track.author} {track.duration ? `• ${track.duration}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => handlePlayNow(track)}
                          className="px-2.5 py-1.5 rounded-full bg-accent hover:bg-accent-hi text-white text-[12px] font-medium flex items-center gap-1 transition"
                          title="Hemen Çal"
                        >
                          <Play className="h-3 w-3 fill-current" />
                          Çal
                        </button>
                        <button
                          onClick={() => handleAddToQueue(track)}
                          className="p-1.5 rounded-lg text-fg-mute hover:text-white hover:bg-raised-hi transition"
                          title="Sıraya Ekle"
                        >
                          <ListPlus className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* TAB 3: QUEUE */}
          {activeTab === 'queue' && (
            <div className="flex flex-col flex-1 gap-2">
              <div className="flex items-center justify-between text-xs text-fg-mute mb-1">
                <span>Sıradaki Parçalar ({queue.length})</span>
                {queue.length > 0 && (
                  <button
                    onClick={() => {
                      if (currentChannelId) {
                        wsService.sendMusicAction({ action: 'stop', channelId: currentChannelId });
                      }
                    }}
                    className="text-[12px] text-rose-400 hover:underline"
                  >
                    Kuyruğu Temizle
                  </button>
                )}
              </div>

              <div className="flex-1 overflow-y-auto max-h-64 space-y-2 pr-1">
                {queue.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-40 text-fg-faint text-xs">
                    <p>Kuyrukta şarkı bulunmuyor.</p>
                    <button
                      onClick={() => setActiveTab('search')}
                      className="mt-2 text-accent-soft hover:underline"
                    >
                      Aramadan şarkı ekle
                    </button>
                  </div>
                ) : (
                  queue.map((track, idx) => (
                    <div
                      key={`${track.id}-${idx}`}
                      className="flex items-center justify-between p-2 rounded-xl bg-panel border border-line gap-3"
                    >
                      <span className="text-xs font-mono text-fg-faint w-4 text-center">
                        {idx + 1}
                      </span>
                      <img
                        src={track.thumbnailUrl}
                        alt={track.title}
                        className="w-12 h-8 object-cover rounded bg-black flex-shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <h5 className="text-xs font-semibold text-white truncate">{track.title}</h5>
                        <span className="text-[11px] text-fg-mute">
                          {track.author} • {track.addedByName}
                        </span>
                      </div>
                      <button
                        onClick={() => handleRemoveQueueItem(track.id)}
                        className="p-1.5 text-fg-faint hover:text-rose-400 rounded transition"
                        title="Kaldır"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Bottom Audio / Volume Bar */}
          <div className="mt-4 pt-3 border-t border-line flex items-center justify-between text-xs text-fg-mute">
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  toggleMute();
                  void window.echoApi?.music?.setVolume(volume, !isMuted);
                }}
                className="p-1 hover:text-white transition"
                title={isMuted ? 'Sesi Aç' : 'Sesi Kapat'}
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="h-4 w-4 text-rose-400" />
                ) : (
                  <Volume2 className="h-4 w-4 text-fg-soft" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={100}
                value={isMuted ? 0 : volume}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (isMuted) toggleMute();
                  setVolume(val);
                  void window.echoApi?.music?.setVolume(val, false);
                }}
                className="w-24 h-1 bg-raised rounded-lg appearance-none cursor-pointer accent-accent-hi"
              />
              <span className="text-[11px] font-mono w-6">{isMuted ? '0%' : `${volume}%`}</span>
            </div>

            <span className="text-[11px] text-fg-faint">Kişisel Ses Seviyesi</span>
          </div>
        </div>
      </div>
    </Backdrop>
  );
};
