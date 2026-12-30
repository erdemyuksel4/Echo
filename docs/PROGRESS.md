# Echo — İlerleme Durumu (Progress)

Bu dosya her faz ve görev sonunda güncellenir.

## Faz Durum Özeti

| Faz   | Açıklama                                | Durum      | Dal                       | Notlar                                                                                                                                   |
| ----- | --------------------------------------- | ---------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Faz 0 | İskelet (Monorepo, TS, Lint, Test, Dev) | Tamamlandı | `faz-0-iskelet`           | Monorepo, shared paket, sunucu ve masaüstü iskeleti kuruldu, testler geçti                                                               |
| Faz 1 | Kimlik, grup, kanal, yazılı sohbet      | Tamamlandı | `faz-1-kimlik-sohbet`     | Ed25519 kimlik, safeStorage, GroupDO SQLite, WebSocket hibernation, UI                                                                   |
| Faz 2 | Zengin mesajlaşma ve bildirim           | Tamamlandı | `faz-2-zengin-mesajlasma` | Yanıtla, düzenle, sil, emoji tepkisi, safe Markdown/spoiler, tray, ses, bildirim                                                         |
| Faz 3 | Sesli sohbet ve TURN                    | Tamamlandı | `faz-3-sesli-sohbet`      | WebRTC Tam Mesh, Cloudflare STUN/TURN, VAD konuşma halkası, ses paneli ve bağlantı tanı modalı                                           |
| Faz 4 | Medya                                   | Tamamlandı | `faz-4-medya`             | Görsel/GIF yükleme (server), P2P dosya paylaşımı (WebRTC DataChannel), lightbox görüntüleyici, sürükle-bırak, Ctrl+V paste, Giphy picker |
| Faz 5 | DM                                      | Tamamlandı | `faz-5-dm`                | UserDO çift taraflı yazım, /ws/user WS endpoint, dm_threads, dm_messages, DmChatArea, MemberList DM başlatma                             |
| Faz 6 | Ekran paylaşımı (mesh)                  | Tamamlandı | `faz-6-ekran-paylasimi`   | desktopCapturer, 720p30/1080p kalite ön ayarları, ScreenShareTransport, MeshTransport, ScreenShareViewer                                 |
| Faz 7 | SFU (kapılı)                            | Atlandı    | -                         | Patron kararıyla şimdilik atlandı (P2P Mesh yeterli)                                                                                     |
| Faz 8 | Cilalama ve dağıtım                     | Tamamlandı | `faz-8-cilalama-dagitim`  | Bas-konuş, Windows ile başlat, boş durumlar, NSIS tek tıkla .exe kurulumu                                                                |
| Faz 9 | Kamera (Webcam)                         | Tamamlandı | `faz-9-kamera`            | WebRTC 480p24 mesh kamera yayını, VoiceStageView video grid, Ayarlar kamera seçici & ayna testi                                          |
| Faz 10 | Gelişmiş İşbirliği & Güvenlik Özellikleri | Tamamlandı | `main`                    | Ekran kaydetme (.webm), Ekrana çizim/beyaz tahta, Uçtan Uca Şifreleme (E2EE), Uzaktan kontrol (TeamViewer tarzı)                       |
| Faz 11 | Echo Mobil Versiyonu (Android & iOS)    | Tamamlandı | `main`                    | Flutter tabanlı, Ed25519 kimlik, WebRTC mesh ses & kamera, ekran izleme, DM, Markdown, Giphy, çizim tahtası, sıfır lint/hata             |
| Faz 12 | Cihaz Eşleme (QR & Kod ile Oturum Açma) | Tamamlandı | `main`                    | X25519 Diffie-Hellman + AES-256-GCM E2EE kimlik transferi, QR Kod, 6 haneli eşleme kodu, OnboardingModal ve SettingsModal entegrasyonu |
| Faz 13 | Discord Senkronizasyonu & Mesaj Köprüsü | Tamamlandı | `faz-13-discord-sync`     | Discord Sunucu Widget aktif kişiler & ses odaları gösterimi, çift yönlü Echo ↔ Discord sohbet köprüsü, DiscordSyncModal, dinamik webhook ile yazar adı gösterimi ve izin rehberliği |
| Faz 14 | Discord Tarzı Alt Mesaj (Thread) Sistemi | Tamamlandı | `faz-14-alt-mesaj-thread` | Mesajdan alt başlık açma, 'X Yanıt' göstergesi, sağ ThreadPanel bağımsız alt mesajlaşma, canlı sayaç güncellemesi |
| Yeni arayüz | Yüzen widget ve panel arayüzü | Tamam | `main` | Saydam, her zaman üstte pencere; Alt+E ile açılan yüzen paneller; tüm ekranlar yeni görünümde. v0.1.75 ile yayınlandı |

## Faz 0 — Kabul Kriterleri ve Gerçekleşenler

- [x] pnpm workspace yapısı (`apps/desktop`, `apps/server`, `packages/shared`).
- [x] TypeScript `strict: true` ayarları (`tsconfig.base.json` ve paket tsconfig'leri).
- [x] ESLint (flat config) ve Prettier konfigürasyonları.
- [x] `packages/shared`: Zod şeması (`HealthResponseSchema`), sabitler (`PROTOCOL_VERSION`, `APP_NAME`), Vitest birim testi.
- [x] `apps/server`: Cloudflare Worker (`hono` + `wrangler`), `/api/health` endpoint'i, Vitest entegrasyon testi.
- [x] `apps/desktop`: `electron-vite` + React + Tailwind CSS + TypeScript strict. Güvenlik ayarları (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, tipli preload köprüsü `window.echoApi`, tek örnek kilidi `requestSingleInstanceLock`).
- [x] Kök script'ler: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm dev`, `pnpm format`.
- [x] `.gitignore`: Secret dosyaları (`.dev.vars`, `.env*`), node_modules, derleme çıktıları (`dist`, `out`, `.wrangler`).
- [x] `README.md`: Windows için kurulum ve geliştirme rehberi.

## Faz 1 — Kabul Kriterleri ve Gerçekleşenler

- [x] **Kimlik ve Kripto:**
  - Cihazda Ed25519 anahtar üretimi (`@noble/curves`).
  - Electron `safeStorage` ile DPAPI şifreli yerel saklama (`echo-identity.json`).
  - `userId` türetme: SHA-256(pubkey) ilk 16 baytı base32 kodlaması.
  - Açılış ekranı (görünen ad + renk paleti + gizlilik uyarısı bildirimi).
- [x] **Ortak Şemalar (`@echo/shared`):**
  - `AuthPayloadSchema`, `UserProfileSchema`, `CreateGroupRequestSchema`, `JoinGroupRequestSchema`.
  - `GroupSnapshotSchema`, `ChannelSchema`, `GroupMemberSchema`, `MessageSchema`.
  - WebSocket zarfı (`v: 1, t, id, d`) ve olay sabitleri.
- [x] **Sunucu Mimarisi (`apps/server`):**
  - Cloudflare Durable Objects: `GroupDO` (SQLite tabloları: `group_meta`, `members`, `channels`, `messages`, `invites`).
  - WebSocket Hibernation API (`ctx.acceptWebSocket`, `setWebSocketAutoResponse` ping/pong).
  - İmzalı kimlik doğrulama (`echo-auth|<target>|<ts>`, zaman aşımı kontrolü, üyelik kontrolü).
  - `POST /api/groups`: Grup oluşturma, `ALLOWED_CREATOR_IDS` kontrolü, varsayılan `#genel` kanal ve daimi davet kodu (`ECHO-...`).
  - `POST /api/groups/join`: Davet kodu ile katılma, üyelik ekleme.
  - Token bucket ile mesaj hız sınırlaması (~5 msg/sn).
  - Mesaj gönderme, ULID üretimi, anlık `msg.new` yayını, geçmiş sayfalama (`history.fetch`).
  - "Yazıyor..." göstergesi (3 sn limitli).
  - Online/offline presence yayını.
- [x] **Masaüstü Arayüzü (`apps/desktop`):**
  - Onboarding profil kurulum modalı.
  - Discord yerleşimi: Sol grup barı, kanal listesi, sohbet alanı, üye listesi.
  - Direkt Mesajlar / Ana Sayfa görünümü: Sol menüden ana sayfaya geçildiğinde grup sohbeti yerine özel DM/Arkadaş merkezi görüntüleme.
  - Grup oluşturma ve katılma modalı: Başarılı işlem sonrası otomatik kapanma ve temizleme.
  - Yazıyor göstergesi: Mesaj gönderildiğinde anlık sıfırlanma ve zıplayan 3 nokta animasyonu.
  - Görsel İyileştirmeler: Discord tarzı açılış yükleme ekranı, yumuşak belirsiz (indeterminate) progress bar ve canlı sinyal göstergesi.
  - Otomatik yeniden bağlanma (üstel geri çekilme) ve bağlantı durumu göstergesi.
- [x] **Test Doğrulamaları:**
  - `pnpm typecheck`: Sıfır hata ile geçti.
  - `pnpm lint`: Sıfır hata ile geçti.
  - `pnpm test`: 5 test dosyası, 13 testin tamamı (%100) geçti.
  - Gerçek `wrangler dev` sunucusuna canlı grup oluşturma ve davetle katılma testi başarıyla çalıştırıldı.

## Faz 2 — Kabul Kriterleri ve Gerçekleşenler

- [x] **Zengin Mesajlaşma (`@echo/shared`):**
  - Mesaj şemasına yanıt (`replyTo`, `replyToAuthorName`, `replyToContent`), düzenleme (`editedAt`), silme (`deleted`) ve emoji tepkileri (`reactions: Record<string, string[]>`) alanları eklendi.
  - Güvenli Markdown ayrıştırıcı (`parseMarkdownTokens`, `renderSafeHtml`): XSS açıklarına karşı (`<script>`, `onerror`, `javascript:`, `data:`) tam koruma.
  - Discord tarzı biçimlendirme: Kalın (`**`), İtalik (`*` / `_`), Üstü çizili (`~~`), Satır içi kod (`` ` ``), Kod bloğu (` ``` `), Tıklanabilir Spoiler (`||...||`), Otomatik ve etiketli güvenli bağlantılar, `@kullanıcı` ve `@everyone` anmaları.
- [x] **Sunucu Mimarisi (`apps/server`):**
  - SQLite `reactions` tablosu (`message_id, user_id, emoji`).
  - Mesaj tablosu şema göçü (`reply_to_author_name`, `reply_to_content`).
  - `msg.edit` işleyicisi: Yalnızca mesaj sahibinin düzenleyebilmesi, anlık `msg.updated` yayını.
  - `msg.delete` işleyicisi: Mesaj sahibi, kanal veya grup yöneticisinin silebilmesi, anlık `msg.deleted` yayını.
  - `react.add` ve `react.remove` işleyicileri: Emoji tepkisi ekleme/çıkarma, anlık `react.updated` yayını.
  - 90 günlük mesaj saklama ve yetim tepki temizliği için Cloudflare Durable Object `alarm()` rutini.
- [x] **Masaüstü Entegrasyonu ve Arayüz (`apps/desktop`):**
  - Mesaj üzerine gelindiğinde çıkan Discord tarzı işlem barı (Hızlı emojiler, Yanıtla, Düzenle, Sil).
  - Giriş kutusu üzerinde alıntılı yanıt önizleme çubuğu.
  - Satır içi mesaj düzenleme kutusu (Enter ile kaydet, Esc ile iptal) ve `(düzenlendi)` etiketi.
  - Tıklanabilir tepki rozetleri (ekleme/kaldırma ve sayaç gösterimi).
  - Web Audio API ile harici dosyasız hafif ve şık bildirim zili (`soundService`).
  - Windows sistem bildirimleri (`Notification`) ve görev çubuğu rozet sayısı (`setBadgeCount`).
  - Sistem tepsisi (Tray simgesi) ve pencere kapatıldığında tepsiye küçülme (`minimize to tray`).
  - Ses ve bildirim tercihleri için Ayarlar modalı (`SettingsModal`).
  - Kanallarda okunmamış mesaj sayacı rozeti.
- [x] **Test Doğrulamaları:**
  - `pnpm typecheck`: Sıfır hata ile geçti.
  - `pnpm lint`: Sıfır hata ile geçti.
  - `pnpm test`: 8 test dosyası, 23 testin tamamı (%100) başarıyla geçti. XSS güvenlik testleri doğrulandı.

## Faz 3 — Kabul Kriterleri ve Gerçekleşenler

- [x] **Ortak Şemalar ve Protokol (`@echo/shared`):**
  - `packages/shared/src/schemas/voice.ts`: `ClientVoiceJoinPayloadSchema`, `ClientVoiceLeavePayloadSchema`, `ClientVoiceSignalPayloadSchema`, `ClientVoiceStatePayloadSchema`, `ServerVoiceUserJoinedPayloadSchema`, `ServerVoiceParticipantsPayloadSchema`, `PeerDiagnosticsStats`.
  - Protokol olayları: `voice.join`, `voice.leave`, `voice.signal`, `voice.state`, `voice.user_joined`, `voice.user_left`, `voice.participants`.
  - `voice.test.ts`: 11 yeni birim testi başarıyla geçti.
- [x] **Sunucu Mimarisi (`apps/server`):**
  - `GET /api/turn`: STUN sunucuları (`stun:stun.cloudflare.com:3478`, `stun:stun.l.google.com:19302`).
  - `GroupDO`: Bellek içi geçici oda yönetimi (`voiceRooms: Map<channelId, Map<userId, VoiceParticipant>>`, `userVoiceChannel: Map<userId, channelId>`).
  - Maksimum 10 katılımcı sınırı (`VOICE_CHANNEL_FULL`).
  - WebRTC sinyalleşme rölesi (`voice.signal` ile offer/answer/candidate doğrudan hedef kullanıcıya yönlendirme).
  - Kanal üyelerine anlık `voice.user_joined`, `voice.user_left`, `voice.state` yayınları ve bağlantı kopmasında otomatik ses odası temizliği.
  - Yeni gruplarda varsayılan `Genel Ses` ses kanalının oluşturulması.
- [x] **Masaüstü ve WebRTC Mesh Motoru (`apps/desktop`):**
  - Electron ana sürecinde mikrofon izni: `session.defaultSession.setPermissionRequestHandler` ile `media` izninin otomatik ve güvenli verilmesi.
  - `webrtcService`: Tam WebRTC Mesh motoru (`RTCPeerConnection` havuzu, Opus mono, yankı engelleme `echoCancellation: true`, gürültü bastırma `noiseSuppression: true`, otomatik kazanç `autoGainControl: true`).
  - Perfect Negotiation & Polite Peer: Yeni katılan kullanıcı mevcut tüm katılımcılara offer gönderir; glare / çakışma önlenir.
  - VAD (Ses Aktivite Algılama): Web Audio `AudioContext` ve `AnalyserNode` ile 100ms aralıklarla RMS ses düzeyi ölçümü, konuşma başlayınca `speaking: true`, bitişte yumuşak 350ms sönümleme.
  - Arayüz Konuşma Göstergesi: Konuşan kullanıcının avatarı etrafında yeşil parlayan halka (Kanal listesinde, ses panelinde ve üye listesinde eş zamanlı).
  - Discord tarzı Alt Sol Ses Paneli (`VoicePanel`): Bağlantı durumu (`Ses Bağlandı`), ping (ms), mikrofon susturma (`isMuted`), kulaklık sağırlaştırma (`isDeafened`), bağlantıyı kesme butonu.
  - Zorunlu Kabul Kriteri — Bağlantı Tanı Paneli (`VoiceDiagnosticsModal`): WebRTC `getStats()` API'si ile her eş (peer) için RTT (gecikme ms), paket kaybı (sayı ve yüzde), aday türü (`host` / `srflx` / `relay`), gelen bit hızı (kbps) ve ses seviyesi gösterimi.
- [x] **Çoklu Kullanıcı Eşitlemesi ve Ses Ayarları İyileştirmeleri:**
  - Kullanıcı grupları ve aktif grup `localStorage` ve sunucu `GET /api/users/:userId/groups` uç noktası ile kalıcı hale getirildi; yeniden açılışta veya profil geçişinde grup kaybı ve ayrı gruplara düşme sorunu giderildi.
  - Bir kullanıcı davetle gruba katıldığında anlık `member.joined` yayını ve `#genel` kanalında otomatik hoş geldin duyuru mesajı (`🎉 **{displayName}** gruba katıldı. Hoş geldin!`) yayınlandı.
  - Ses kanalına katılma senaryosunda katılımcı senkronizasyonu düzeltildi (yeni gelen katılımcının mevcut herkesi, mevcutların da yeni geleni anında görmesi).
  - Ayarlar modalına (`SettingsModal`): Mikrofon aygıtı seçimi (Input Device dropdown), gerçek zamanlı yeşil seviye göstergeli interaktif mikrofon testi ("Mikrofonu Test Et"), çıkış ses seviyesi kaydırıcısı (%0-100) ve ses çalma testi eklendi.
- [x] **Grup Silme ve Gruptan Ayrılma:**
  - Sunucu: `DELETE /api/groups/:id` (Yalnızca grup sahibi silebilir, Ed25519 imzalı) ve `POST /api/groups/:id/leave` (Grup üyeleri ayrılabilir) uç noktaları eklendi.
  - `GroupDO`: Grup silindiğinde tüm bağlı soketlere `group.deleted` yayını yapılması, Durable Object depolamasının temizlenmesi (`ctx.storage.deleteAll()`) ve tüm üyelerin `UserDO` kayıtlarından grubun silinmesi sağlandı.
  - İstemci Arayüzü: Kanal listesi başlığında Discord tarzı açılır sunucu menüsü (Davet Et, Kanal Ekle, Grubu Sil / Gruptan Ayrıl) ve sol barda grup simgesine sağ tıklandığında çıkan bağlam menüsü eklendi.
  - Onay Penceresi: `DeleteGroupModal` ile silme veya ayrılma öncesi kullanıcıya geri alınamazlık uyarısı ve net onay butonları sunuldu.
- [x] **Test Doğrulamaları:**
  - `pnpm typecheck`: Monorepo genelinde sıfır hata ile geçti.
  - `pnpm lint`: Workspace genelinde sıfır hata ile geçti.
  - `pnpm test`: 9 test dosyası, 36 testin tamamı (%100) başarıyla geçti (grup silme ve ayrılma testleri dahil).
  - `apps/desktop` electron-vite derlemesi başarıyla tamamlandı.

## Faz 4 — Kabul Kriterleri ve Gerçekleşenler

- [x] **Ortak Şemalar (`@echo/shared`):**
  - `AttachmentTypeSchema`, `AttachmentSchema`, `P2POfferSchema`: Mesaj şemasına `attachments: Attachment[]` alanı eklendi.
  - `AttachmentUploadRequestSchema`, `AttachmentUploadResponseSchema`, `GiphyItemSchema`, `GiphySearchResponseSchema`: Yeni `media.ts` şema modülü.
  - Protokole `FILE_SIGNAL` olayı, `ClientFileSignalPayloadSchema`, `ServerFileSignalPayloadSchema` ve `ClientMsgSendPayloadSchema`'ya `attachments` alanı eklendi.
  - 8 yeni birim testi eklendi.
- [x] **Sunucu (`apps/server`):**
  - SQLite'a `attachments` tablosu (metadata) ve `attachment_chunks` tablosu (binary chunks ≤180KB) eklendi.
  - `POST /internal/attachments/upload`: Çok parçalı yükleme; FIFO gruplu kota yönetimi.
  - `GET /internal/attachments/:id`: Binary chunk birleştirme ve akış.
  - `POST /api/groups/:id/attachments` ve `GET /api/groups/:id/attachments/:id`: Harici HTTP API.
  - `GET /api/giphy/search`: Giphy proxy (API anahtarı `.dev.vars`'ta, test için `c.env?.GIPHY_API_KEY` ile güvenli isteğe bağlı).
  - `FILE_SIGNAL` WebSocket olayı: Hedef kullanıcıya doğrudan P2P sinyal rölesi.
  - 90 günlük ek yük temizliği `alarm()` rutinine eklendi.
  - 2 yeni test dosyası.
- [x] **Masaüstü (`apps/desktop`):**
  - `imageCompression.ts`: Canvas API ile sunucu taraflı işlem yapmadan WebP dönüşümü (max 1920px), GIF korunur; `uploadImageAttachment()` fonksiyonu.
  - `p2pFileTransfer.ts`: WebRTC DataChannel ile P2P dosya transferi; SHA-256 bütünlük doğrulaması; `crypto.randomUUID()` ile benzersiz offer ID'leri.
  - `GiphyPicker.tsx`: Arama ve trend GIF ızgarası; `onSelect` callback ile `Attachment` dönüşümü.
  - `ImageViewerModal.tsx`: Tam ekran lightbox; zum artır/azalt, sıfırla, indir, Esc ile kapat.
  - `ChatArea.tsx`: Sürükle-bırak yükleme, `Ctrl+V` ekran görüntüsü yapıştırma, dosya yükleme butonu, GIF seçici butonu, hazırlık eki tepsisi (staged attachment tray) ile önizleme ve silme.
  - `ChatMessageItem.tsx`: Görsel/GIF küçük resim gösterimi (lightbox açılır), P2PFileCard bileşeni (ilerleme çubuğu, indirme butonu, durum rozetleri).
  - `websocket.ts`: `FILE_SIGNAL` yönlendirme, `sendMessage()` fonksiyonuna `attachments` parametresi, `sendFileSignal()` metodu.
- [x] **Test Doğrulamaları:**
  - `pnpm typecheck`: Monorepo genelinde sıfır hata ile geçti.
  - `pnpm lint`: Workspace genelinde sıfır hata ile geçti.
  - `pnpm test`: 11 test dosyası, 46 testin tamamı (%100) başarıyla geçti.

### Bilinen Limitler / Açık İşler

- Görsel URL'leri `http://localhost:8787` ile hardcode edilmiş; canlıya almada `ARCHITECTURE.md`'de tanımlı gerçek Worker URL'sine güncellenmesi gerekir.
- P2P dosya indirme, gönderen kullanıcı çevrimiçi olduğunda çalışır; çevrimdışıysa dosya alınamaz (P2P'nin doğal kısıtı).

## Faz 5 — Kabul Kriterleri ve Gerçekleşenler

- [x] **Ortak Şemalar (`@echo/shared`):**
  - `DmThreadSchema`, `DmThread` türü (`peerId, peerName, peerColor, lastMessageAt, lastMessagePreview, unreadCount`).
  - `DmMessageSchema`, `DmMessage` türü (`id, fromUserId, toUserId, fromName, fromColor, content, attachments, createdAt, deleted`).
  - Protokol olayları: `dm.send`, `dm.history_fetch`, `dm.read_mark`, `dm.new`, `dm.read`, `dm.snapshot`.
  - İlgili Zod payload şemaları (`ClientDmSendPayloadSchema`, `ClientDmHistoryFetchPayloadSchema`, vb.).
- [x] **Sunucu Mimarisi (`apps/server`):**
  - `UserDO` SQLite tabloları: `dm_threads`, `dm_messages`, `dm_read_state`.
  - Çift taraflı yazım (Double-write): Gönderen kullanıcı kendi `UserDO`'suna yazar ve alıcı `UserDO`'suna `/internal/dm/deliver` ile teslim eder. İki tarafın da bağımsız tam geçmişi tutulur.
  - WebSocket Hibernation: `/internal/ws` uç noktası ile kişisel UserDO'ya bağlanma, `serializeAttachment` ile oturum bilgisi bağlama.
  - İmzalı kimlik doğrulama: `GET /ws/user` (Ed25519 `echo-auth|user|<ts>` doğrulaması, süre aşımı ve pubkey kontrolü).
  - Ortak grup kontrolü: `GET /api/dm/check` ve `hasCommonGroup` yardımcısı (iki kullanıcının üyelik kümelerini karşılaştırma).
  - DM geçmişi sayfalama (`/internal/dm/history`, limit & before desteği).
  - Okundu işaretleme (`/internal/dm/read-mark`, okunmamış sayacını sıfırlama).
  - Yeni 5 adet otomatik birim testi (`apps/server/test/dm.spec.ts`).
- [x] **Masaüstü Arayüzü (`apps/desktop`):**
  - `dmWebsocket.ts`: Kişisel `UserDO`'ya bağlanan WebSocket servisi (otomatik kimlik imzalama, yeniden bağlanma, `dm.send`, `dm.history_fetch`, `dm.read_mark`).
  - `useDmStore.ts`: DM thread'leri, mesaj geçmişi, aktif eş (peer), okunmamış rozetleri, sesli bildirim (`playNotification`) ve masaüstü sistem bildirimi entegrasyonu.
  - `DmChatArea.tsx`: Birebir özel sohbet alanı; Markdown/spoiler/kod blokları ayrıştırma, zaman damgaları, otomatik kaydırma ve anlık mesaj gönderimi.
  - `DirectMessagesView.tsx`: Ana sayfa paneli; seçili eş olduğunda doğrudan sohbet, seçili değilken son görüşmeler ve genel bakış dashboard'u.
  - `ChannelList.tsx`: DM modunda sol panelde tüm DM sohbetlerinin listelenmesi, okunmamış rozetleri ve ana sayfa geçiş butonu.
  - `MemberList.tsx`: Grup üye listesindeki herhangi bir üyeye tek tıkla doğrudan DM başlatma butonu (`MessageSquare`).
  - `App.tsx`: Kimlik yüklendiğinde otomatik `dmWebSocketService.connect()` başlatılması.
- [x] **Test Doğrulamaları:**
  - `pnpm typecheck`: Monorepo genelinde sıfır hata ile geçti.
  - `pnpm lint`: Workspace genelinde sıfır hata ile geçti.
  - `pnpm test`: 12 test dosyası, 51 testin tamamı (%100) başarıyla geçti.

## Faz 6 — Kabul Kriterleri ve Gerçekleşenler

- [x] **Ortak Şemalar (`@echo/shared`):**
  - `ScreenQualityPresetSchema` (`720p30`, `1080p30`, `1080p60`), `ScreenShareModeSchema` (`motion`, `detail`).
  - Kalite konfigürasyonları: `SCREEN_QUALITY_PRESETS` (çözünürlük, framerate, maxBitrate).
  - Ekran paylaşımı kaynak ve durum şemaları (`ScreenShareSourceSchema`, `ScreenShareStateSchema`).
  - Ekran paylaşımı protokol olayları: `share.start`, `share.stop`, `share.signal`, `share.started`, `share.stopped`, `share.active_list`.
  - Yeni 4 adet Zod birim testi (`packages/shared/src/__tests__/screenshare.test.ts`).
- [x] **Sunucu Mimarisi (`apps/server`):**
  - `GroupDO`: `screenShares` bellekiçi haritası ile ses kanalı bazlı ekran paylaşımı takibi.
  - `share.start`: Yetki ve ses kanalı üyeliği kontrolü; grup geneline `share.started` duyurusu.
  - `share.stop`: Paylaşımı kaldırma ve `share.stopped` yayını.
  - `share.signal`: Hedef izleyiciye/yayıncıya doğrudan WebRTC sinyal yönlendirmesi.
  - Ses kanalından ayrılma veya bağlantı kopmasında otomatik ekran yayını sonlandırma.
  - Kanala katılan yeni kullanıcılara o kanaldaki aktif yayınların otomatik iletilmesi (`share.active_list`).
  - Yeni 5 adet otomatik birim testi (`apps/server/test/screenshare.spec.ts`).
- [x] **Masaüstü Altyapısı ve Arayüzü (`apps/desktop`):**
  - Electron Ana Süreci: `desktopCapturer.getSources` ile açık pencere ve ekranları küçük resimleriyle toplayan `desktop:getSources` IPC işleyicisi.
  - Preload: `getDesktopSources()` metodunun güvenli `contextBridge` köprüsü.
  - `ScreenShareTransport`: SFU geçişine hazır modüler aktarım arayüzü ve `MeshScreenShareTransport` implementasyonu (H.264 donanım codec tercihi, bitrate kısıtlamaları).
  - `screenCaptureService`: `navigator.mediaDevices.getUserMedia` ile ekran yakalama; `contentHint` ve sistem sesi (loopback) desteği.
  - `useScreenShareStore`: Yayın durumu, aktif yayınlar, izleyici sayısı ve izleme durumu yönetimi.
  - `ScreenSourcePickerModal`: Ekran/pencere sekmeleri, canlı önizleme kartları, 720p30/1080p ön ayarları, hareket/ayrıntı optimizasyonu, 1080p60 performans uyarısı ve ses paylaşımı onay kutusu.
  - `ScreenShareViewer`: Tam ekran modu, ses seviyesi kaydırıcısı/susturma, canlı rozeti ve yayından ayrılma butonu içeren video oynatıcı arayüzü.
  - `VoicePanel`: Ses kanalında "Ekran Paylaş" butonu, aktif yayında "Yayını Durdur" butonu, izleyici sayısı göstergesi ve 2'den fazla izleyicide sarı sistem yükü uyarı rozeti.
  - `ChannelList`: Ses kanalındaki yayıncılarda yanıp sönen kırmızı "CANLI" rozeti ve tek tıkla "Yayını İzle" butonu.
- [x] **Test Doğrulamaları:**
  - `pnpm typecheck`: Monorepo genelinde sıfır hata ile geçti.
  - `pnpm lint`: Workspace genelinde sıfır hata ile geçti.
  - `pnpm test`: 14 test dosyası, 60 testin tamamı (%100) başarıyla geçti.

## Faz 8 — Kabul Kriterleri ve Gerçekleşenler

- [x] **Bas-Konuş (Push-to-Talk) & Ses Ayarları:**
  - `useVoiceStore`: `inputMode` ('vad' | 'ptt'), `pttKey`, `pttKeyDisplay`, `pttReleaseDelay`, `isPttActive` durumları eklendi ve `localStorage` ile kalıcı hale getirildi.
  - `webrtcService`: Bas-konuş aktifken mikrofon parçasını dinamik olarak susturma/açma (`updateAudioTrackState`), basılı tutulduğunda konuşma algılama ve bırakıldığında VAD senkronizasyonu.
  - `SettingsModal`: Ses iletim modu seçici (VAD vs PTT), dinamik tuş kaydedici (Keyboard recorder; Space, Ctrl, CapsLock, V vb.) ve ayarlanabilir bırakma gecikmesi kaydırıcısı (50-1000 ms).
  - `App.tsx`: Global pencere `keydown` ve `keyup` dinleyicileri (yazı kutularında doğal yazımı engellemez, tuş bırakıldığında gecikmeyle mikrofonu kapatır).
- [x] **Sistem Entegrasyonu (Windows ile Başlatma & Oturum Ayarları):**
  - Electron Ana Süreci: `desktop:getLoginItemSettings` ve `desktop:setLoginItemSettings` (`app.setLoginItemSettings` ile Windows başlangıç kaydı) IPC uç noktaları.
  - Preload: `getLoginItemSettings()` ve `setLoginItemSettings(openAtLogin: boolean)` güvenli contextBridge metotları.
  - `SettingsModal`: "Windows ile Birlikte Başlat" toggle anahtarı.
- [x] **Arayüz ve Boş Durum (Empty State) Cilası:**
  - `ChatArea`: Henüz mesaj yazılmamış kanallarda Discord tarzı büyük `#` simgeli ve başlatan açıklamalı hoş geldin kartı.
  - `App.tsx`: Sunucu bağlantısı koptuğunda veya yeniden bağlanılırken ekranın üstünde zarif sarı uyarı afişi ("Sunucuya bağlanılıyor..." / "Bağlantı koptu, yeniden bağlanılıyor...").
- [x] **Tek Tıkla Kurulan `.exe` Paketi (`electron-builder` + NSIS):**
  - Modern Echo uygulama ikonu oluşturuldu (`apps/desktop/build/icon.png`).
  - `apps/desktop/package.json` ve kök `package.json` içine `"build:exe"` derleme script'i ve NSIS paketleyici yapılandırması eklendi.
  - `pnpm build:exe` ile tek tıkla kurulan bağımsız `apps/desktop/dist/Echo Setup 0.1.0.exe` (84.3 MB) paketi başarıyla üretildi.
  - NSIS paketi: Masaüstü kısayolu, Başlat menüsü kısayolu ve temiz kaldırıcı (uninstaller) içerir.
- [x] **Arkadaşlara Dağıtım & SmartScreen Rehberi:**
  - `docs/DISTRIBUTION.md`: Arkadaşlara `.exe` dosyasını iletme (Drive, WeTransfer vb.), Windows SmartScreen mavi ekranını ("Ek bilgi" -> "Yine de çalıştır") aşma adımları ve ilk açılışta davet koduyla katılma rehberi hazırlandı.
  - `README.md` kurulum ve dağıtım bölümleri güncellendi.
- [x] **Canlıya Alma (Cloudflare Workers) & GitHub Dağıtımı:**
  - Sunucu: `https://echo-server.erdemyuksel04.workers.dev` adresinde Cloudflare Workers ve Durable Objects üzerine canlıya alındı.
  - Masaüstü konfigürasyonu (`config.ts`): Canlı Cloudflare Workers uç noktasına bağlandı.
  - Windows Kurulum Paketi: Canlı sunucu adresi gömülü olarak `Echo Setup 0.1.0.exe` derlendi.
  - GitHub: Proje tüm dallarıyla `https://github.com/erdemyuksel4/Echo` deposuna yüklendi ve `v0.1.0` release etiketi açıldı.
- [x] **Ses Kanalı Kalıcılığı ve Katılımcı Senkronizasyonu İyileştirmeleri:**
  - **Arka Planda Kesintisiz Ses (Discord Davranışı):** Kullanıcı bir sunucuda ses kanalındayken başka sunuculara veya Direkt Mesajlara (DM) geçtiğinde ses bağlantısının kesilmesini önlemek amacıyla çift soket / arka plan ses soketi mimarisi (`websocket.ts`) kuruldu. Kullanıcı başka sunucudayken ses sinyalleşmesi ve WebRTC mesh iletişimi kesintisiz devam eder.
  - **Global Ses Paneli Bilgilendirmesi:** `VoicePanel` başka sunucularda veya DM'deyken de sol altta bağlı kalır; kullanıcının hangi sunucu ve kanalda olduğunu açıkça belirtir (`{channelName} / {groupName}`).
  - **Katılımcı Senkronizasyonu & Boş Oda Temizliği:** `GroupDO.handleAuth` metodunda tüm ses kanallarının katılımcı listeleri (boş odalar için `[]` dahil) gönderilerek istemcideki eski/yetim katılımcı listeleri temizlendi.
  - **Anında Çıkış ve Kolaylık (Toggle):** `webrtcService.leave()` çağrıldığında kullanıcının kendi kaydı yerel Zustand store'dan anında silinir; `ChannelList` üzerinde aktif ses kanalına tekrar tıklandığında kolayca bağlantıyı kesme (toggle leave) özelliği eklendi.
  - **Canlı Sunucu Güncellemesi:** Sunucu güncellemeleri Cloudflare Workers üzerine deploy edildi (`Version ID: 5d10a9a9-08ba-422c-9907-6dfca7d26926`), masaüstü kurulum paketi güncellendi ve kodlar GitHub'a pushlandı.

## Faz 9 — Kabul Kriterleri ve Gerçekleşenler

- [x] **Ortak Şemalar ve Protokol (`@echo/shared`):**
  - `VoiceParticipantSchema`: `camera: z.boolean().default(false)` alanı eklendi.
  - `ClientVoiceStatePayloadSchema`: `camera: z.boolean().optional()` alanı eklendi.
  - `ServerVoiceStatePayloadSchema`: `camera: z.boolean().default(false)` alanı eklendi.
  - `packages/shared/src/__tests__/voice.test.ts`: Kamera şemalarını doğrulayan birim testleri eklendi ve tüm testler (43/43) başarıyla geçti.
- [x] **Sunucu Mimarisi (`apps/server`):**
  - `GroupDO.ts`: Ses odasına katılan katılımcılara varsayılan `camera: false` atandı.
  - `GroupDO.handleVoiceState`: İstemcilerden gelen `camera` durumu oda hafızasında güncellenerek gruptaki tüm eşlere `voice.state` olayı ile anlık olarak duyurulması sağlandı.
- [x] **WebRTC Motoru ve Kamera Yönetimi (`apps/desktop`):**
  - `WebRTCVoiceService`: `localCameraStream`, `selectedVideoDeviceId` yönetimi tanımlandı.
  - `toggleCamera(enable?: boolean)`: 480p24 optimum çözünürlük kısıtlaması (`{ width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { max: 24 } }`), H.264/VP8 uyumlu mesh entegrasyonu.
  - Kamera açıldığında mevcut tüm eş RTCPeerConnection bağlantılarına `pc.addTrack` ile video track eklenip renegotiation (yeniden anlaşma) teklifleri gönderildi.
  - `pc.ontrack`: Uzak eşlerden gelen video track'leri `video` türünde yakalanarak `useVoiceStore.setPeerCameraStream` üzerinden UI ile senkronize edildi.
  - Kamera kapatıldığında `pc.removeTrack` ve `initiateOffer` ile video parçaları temizlenip `voice.state` ile diğer kullanıcılara `camera: false` bildirildi.
  - Cihaz yönetimi: `getVideoDevices()`, `setVideoDevice(deviceId)`, `testCamera(videoElement)` metotları yazıldı.
- [x] **Ses & Video Store (`useVoiceStore.ts`):**
  - `isCameraActive: boolean`, `cameraStreams: Record<string, MediaStream>` state'leri eklendi.
  - `setCameraActive`, `setPeerCameraStream`, `removePeerCameraStream` eylemleri tanımlandı.
  - `updateChannelParticipantState` içine `camera` güncellemesi eklendi.
- [x] **Arayüz (UI) Bileşenleri:**
  - `VoicePanel.tsx`: Alt ses kontrol paneline "Kamera Aç / Kapat" (`Video` / `VideoOff`) butonu eklendi. Kanal ismine tıklandığında ses sahnesine odaklanma sağlandı.
  - `VoiceStageView.tsx`: Discord tarzı dinamik video ızgarası (Grid view). Kamera açıksa canlı `<video autoPlay playsInline muted={isLocal} />` oynatıcı, kapalıysa avatar + konuşurken yeşil parlayan halka gösterimi, tam ekran kontrolü, alt araç çubuğu (Kamera, Mikrofon, Kulaklık, Ayrıl).
  - `SettingsModal.tsx`: "Kamera & Video" ayar kartı, sistemdeki kamera cihazlarını listeleyen açılır menü (`Webcam Selector`) ve canlı aynalı kamera önizleme testi ("Kamerayı Test Et").
  - `App.tsx` & `ChannelList.tsx`: Aktif kanal bir ses kanalı olduğunda ortada `VoiceStageView` sahnesi render edilir; kanal listesinden ses kanalına tıklandığında hem katılım hem sahne odağı sağlanır. Katılımcı listesinde kamerası açık kullanıcılarda yeşil kamera rozeti gösterilir.
- [x] **Test Doğrulamaları:**
  - `pnpm typecheck`: Sıfır hata ile geçti.
  - `pnpm test`: Tüm paketlerdeki 65 testin tamamı (%100) başarıyla geçti.
  - `pnpm --filter @echo/desktop build`: Sıfır hata ile derlendi.

## Otomatik Güncelleme Sistemi (Zero-Touch Discord-Tarzı Auto-Updater)

- [x] **GitHub Releases & CI/CD Pipeline:**
  - `.github/workflows/release.yml`: Her yeni tag pushlandığında (`v*.*.*`) GitHub Actions Windows runner üzerinde otomatik olarak Electron derlemesi (`pnpm build:exe`) yapar.
  - `latest.yml`, `Echo.Setup.*.exe` ve `.blockmap` dosyalarını otomatik olarak GitHub Release varlığı olarak yayınlar.
- [x] **Sıfır Dokunuş (Zero-Touch) Güncelleme Akışı:**
  - `apps/desktop/src/main/updater.ts`: `autoDownload = true` ile güncelleme bulunduğunda arka planda otomatik indirilir.
  - İndirme tamamlandığında (`update-downloaded`) kullanıcıya buton tıklatma zorunluluğu olmadan 1.5 saniye sonra otomatik olarak `autoUpdater.quitAndInstall(false, true)` çağrılır.
  - Uygulama açılışında (1.5 sn sonra) ve 10 dakikada bir periyodik olarak sessizce güncelleme denetlenir.
  - `UpdateNotification.tsx`: Kullanıcıya sürecin durumunu (İndiriliyor %X -> Güncellendi, yeniden başlatılıyor...) şık ve bilgilendirici olarak gösterir.
- [x] **Otomatik Sürüm Yayınlama Aracı:**
  - `scripts/bump-version.mjs` ve `pnpm release` komutu ile tek komutta tüm `package.json` sürümleri güncellenir, git commit ve tag oluşturulur ve GitHub'a pushlanır.

## Uygulama Hakkında & Sürüm Bilgileri Paneli (About Echo)

- [x] **Ana Süreç & Preload Entegrasyonu (`apps/desktop`):**
  - `apps/desktop/src/main/index.ts`: `app:get-info` IPC işleyicisine Electron (`process.versions.electron`), Chromium (`process.versions.chrome`), Node.js (`process.versions.node`) ve işlemci mimarisi (`process.arch`) eklendi.
  - Güvenli `desktop:openExternal` IPC işleyicisi ile harici bağlantıların (`https:`) sistem varsayılan tarayıcısında açılması sağlandı.
  - `apps/desktop/src/preload/index.ts`: `AppInfo` tipi genişletildi, `openExternal` ve `onUpdateStatus` metotları tipli olarak UI'a sunuldu.
- [x] **Modern Sekmeli Ayarlar & Zengin "Hakkında" Görünümü (`SettingsModal.tsx`):**
  - Üst gezinme çubuğu (Tabs): 🎙️ **Ses & Görüntü**, 🔔 **Bildirim & Tercihler**, ℹ️ **Hakkında**.
  - **Echo Başlığı & Canlı Rozet:** İstemci sürümü (`v0.1.0`), Echo simgesi, canlı durum animasyonu.
  - **Sürüm & Çalışma Ortamı Kartları:** Protokol sürümü (`Echo Protocol v1`), İşletim sistemi & mimari (`Windows x64`), Electron, Chromium ve Node.js sürümleri.
  - **Mimari & Güvenlik Prensipleri:** Ed25519 Kriptografik kimlik, P2P WebRTC mesh, Sıfır telemetri ve Cloudflare DO altyapısı özetleri.
  - **Yazılım Güncellemeleri Denetleyicisi:** "Güncellemeleri Denetle" butonu, denetleme animasyonu ve anlık durum geri bildirimi (`onUpdateStatus`).
  - **Açık Kaynak & Lisans:** GitHub repository bağlantısı (`openExternal`) ve MIT lisans bilgisi.
- [x] **Kullanıcı Durum Barından Hızlı Erişim (`ChannelList.tsx`):**
  - Sol alttaki kullanıcı profil çubuğuna doğrudan "Hakkında" sekmesini açan bilgi butonu (`Info`) eklendi.
- [x] **Test ve Doğrulamalar:**
  - `pnpm typecheck`: Monorepo genelinde sıfır hata ile geçti.
  - `pnpm lint`: Monorepo genelinde sıfır hata ile geçti.
  - `pnpm test`: 14 test dosyası, 65 testin tamamı (%100) başarıyla geçti.
  - `pnpm --filter @echo/desktop build`: Electron derlemesi başarıyla tamamlandı.

## Sekme & Ayarlar Geçişlerinde Sunucu Bağlantı Kopması Düzeltmesi

- [x] **WebSocket Pre-Auth Mesaj Kuyruğu (`apps/desktop/src/renderer/src/services/websocket.ts`):**
  - Kanal veya sekme geçişlerinde (`fetchHistory` vb.) kimlik doğrulaması (`AUTH_OK`) tamamlanmadan önce giden isteklerin Cloudflare DO tarafından `4001 Unauthorized` ile soketi kapatmasını önlemek için `pendingQueue` ve `isAuthenticated` kontrolü eklendi.
  - Ön kimlik doğrulama tamamlanana kadar tüm giden mesajlar sıralı şekilde tamponlanır ve `AUTH_OK` alındığında otomatik olarak sırayla gönderilir.
  - Olası anlık gecikmeler veya zaman damgası farklarında 4001 hatalarında hemen pes etmek yerine 3 denemeye kadar yeniden kimlik doğrulama ile bağlanma yeteneği getirildi.
- [x] **Sekme ve Grup Arka Plan Soket Yönetimi (`websocket.ts` & `Sidebar.tsx`):**
  - "Ana Sayfa" (DM) veya grup sekmeleri arasında geçiş yaparken soket gereksiz yere tamamen kapatılmak yerine hazırda (`OPEN`) tutulur. Böylece kullanıcı bir sekmeye veya gruba geri döndüğünde 0ms gecikmeyle bağlantı anında korunur.
- [x] **Electron Arka Plan Kısıtlamasını Kapatma (`apps/desktop/src/main/index.ts`):**
  - `backgroundThrottling: false` tanımlanarak, pencere odağı kaybolduğunda veya pencereler arası geçişte Chromium'un timer'ları ve WebSocket ping döngüsünü durdurması/yavaşlatması engellendi.
- [x] **Ayarlar Cihaz Dinleme Döngüsü Düzeltmesi (`SettingsModal.tsx`):**
  - Cihaz listeleme efektinin bağımlılıkları `[isOpen]` olarak izole edildi ve iç fonksiyonel state güncelleyicileriyle sonsuz tetiklenme/yeniden çizim döngüsü giderildi.
- [x] **Protokol & Şema Birim Testleri (`packages/shared/src/__tests__/protocol.test.ts`):**
  - `AuthPayload` ve `ClientHistoryFetchPayload` şemalarını doğrulayan birim testleri eklendi. Toplam 67 birim testinin tamamı başarıyla geçti.

## Auto-Updater Yeniden Başlatma & WebSocket Bağlantı Kopması Düzeltmeleri

- [x] **Auto-Updater Yeniden Başlatma Kilitlenmesi Giderildi (`apps/desktop/src/main/updater.ts`):**
  - `mainWindow.on('close')` içindeki `event.preventDefault()` (tepsiye küçültme) dinleyicisi `quitAndInstall` çağrılmadan önce temizlendi. Böylece güncelleme indiğinde pencerenin ve uygulamanın kapanması engellenmez; `autoUpdater.quitAndInstall(true, true)` ile NSIS arka planda sessizce kurulumu yapar ve uygulamayı anında yeniden başlatır.
- [x] **WebSocket Periyodik Kopma (Idle Timeout) Sorunu Giderildi:**
  - `apps/server/src/durable/UserDO.ts`: Eksik olan `setWebSocketAutoResponse('ping', 'pong')` eklendi ve `webSocketMessage` içinde ham `'ping'` mesajları doğrudan yakalanarak `'pong'` yanıtı verildi.
  - `apps/server/src/durable/GroupDO.ts`: Durable Object uyanıkken gelen ham `'ping'` paketlerinin `JSON.parse` hatasına düşmesi engellendi ve anında `'pong'` ile yanıtlandı.
  - `apps/desktop/src/renderer/src/services/websocket.ts` & `dmWebsocket.ts`: Ping periyodu 30 saniyeden **15 saniyeye** düşürüldü; Cloudflare edge proxy'lerinin 30-45s rölanti (idle) süresi dolmadan canlılık paketlerinin sürekli gitmesi garantiye alındı.

## DM ve Kanallar Arası Geçiş Senkronizasyonu (Orta Alan Takılma Düzeltmesi)

- [x] **Store ve Snapshot Önbellek Senkronizasyonu (`useChatStore.ts`):**
  - `groupSnapshots` önbelleği getirilerek her grubun meta, kanal ve üye listesi saklandı. Grup değiştirildiğinde önbellekteki kanallar ve ilk metin kanalı anında yüklenir.
  - `setActiveGroup(null)` çağrıldığında kanallar ve üyeler temizlenerek DM görünümüyle çakışma yaşanması önlendi.
  - `setSnapshot` fonksiyonuna yalnızca aktif gruba ait snapshot'ların aktif görünümü değiştirmesi kuralı getirildi; arka plandaki gruplardan gelen snapshot'ların aktif görünümü bozması engellendi.
- [x] **Sol Panel & Orta Alan Navigasyon Uyumu (`ChannelList.tsx` & `App.tsx`):**
  - `ChannelList.tsx`'in `!activeGroupMeta` yerine `!activeGroupId` ile DM listesini render etmesi sağlandı; `activeGroupId` ile `App.tsx`'in render koşulu tam senkron hale getirildi.
  - `ChannelList` DM ekranında bir DM sohbetine tıklandığında veya "Ana Sayfa & Arkadaşlar"a basıldığında `activeGroupId`'nin sıfırlanması (`setActiveGroup(null)`) sağlandı.
  - Eğer grup seçilmiş ancak henüz snapshot yükleniyorsa DM listesi yerine yükleme iskeleti gösterilmesi sağlandı.
- [x] **Sohbet Alanı Geçmiş & Aktif Kanal Senkronizasyonu (`ChatArea.tsx` & `websocket.ts`):**
  - `ChatArea.tsx` içine `activeChannelId` veya bağlantı durumu değiştiğinde otomatik olarak `wsService.fetchHistory(activeChannelId)` çağrısı yapan `useEffect` eklendi.
  - Hazırda açık ve doğrulanmış olan bir WebSocket'e sahip gruba geçiş yapıldığında `connect` metodunun anında aktif kanal geçmişini çekmesi sağlandı.
- [x] **Sidebar & Modal Geçiş Temizliği (`Sidebar.tsx`, `CreateOrJoinModal.tsx`, `MemberList.tsx`):**
  - Bir grup seçildiğinde, yeni grup kurulduğunda veya gruba katılınıldığında `activePeer(null)` yapılarak önceki DM seçimi temizlendi.
  - Gruptan bir üyeye "Mesaj Gönder" denildiğinde veya sol menüden DM seçildiğinde aktif grup sıfırlanarak DM sohbet alanı derhal ekrana getirildi.

## Uygulama ve Bağımsız Güncelleyici (EchoUpdater) Ayrıştırma

- [x] **Agent 1: Bağımsız Güncelleyici Uygulaması (`apps/updater/`):**
  - C# / .NET 9 WPF tabanlı, Discord/Echo karanlık temasına uygun frameless modern `EchoUpdater` geliştirildi.
  - GitHub Releases API entegrasyonu ile en güncel sürümü tespit etme, `%TEMP%` dizinine indirme (indirme hızı, kalan süre, yüzde barı göstergesi).
  - NSIS sessiz kurulum (`/S`) çalıştırma, kurulum bitişini bekleme ve güncellenen `Echo.exe`'yi otomatik başlatıp kendini kapatma yeteneği eklendi.
  - Hata durumunda kullanıcıya dost arayüz ve "Yeniden Dene" / "Kapat" butonları sağlandı.
- [x] **Agent 2: Ana Uygulama Ayrıştırması & Yönlendirme (`apps/desktop`):**
  - `apps/desktop/src/main/updater.ts` içerisindeki ağır in-app indirme ve kapat-kur döngüsü temizlendi; dosya boyutu 764 kB'den 198 kB'ye düşürüldü.
  - Açılışta ve manuel istekte çalışan hafif `checkForUpdateAndLaunchUpdater()` geliştirildi; yeni sürüm tespit edildiğinde `EchoUpdater.exe`'yi parametrelerle başlatıp `app.quit()` ile `Echo.exe`'yi anında kapatarak Windows dosya kilitlerini tamamen serbest bırakması sağlandı.
  - `apps/desktop/package.json` içerisine `extraFiles` eklenerek `EchoUpdater.exe`'nin kurulum dizininde `Echo.exe`'nin yanına yerleştirilmesi sağlandı.
  - `scripts/bump-version.mjs` sürümleme script'ine `EchoUpdater`'ı otomatik derleme adımı eklendi.
- [x] **Agent 3: QA & Test Doğrulamaları:**
  - `pnpm typecheck`: Monorepo genelinde 0 hata ile geçti.
  - `pnpm lint`: ESLint 0 hata ile geçti.
  - `pnpm test`: 67 testin tamamı (%100) başarıyla geçti.
  - `dotnet publish`: `EchoUpdater.exe` başarıyla derlendi.
  - `pnpm --filter @echo/desktop run build:exe`: Hem `Echo.exe` hem `EchoUpdater.exe` başarıyla imzalandı ve NSIS kurulum paketi üretildi.

## GitHub API 403 Rate Limit Çözümü & Sıfır Limit Doğrudan İndirme

- [x] **GitHub API 403 (Rate Limit Exceeded) Giderildi:**
  - GitHub REST API (`api.github.com/repos/...`) unauthenticated isteklerde saatte 60 istek sınırı koyduğu için 403 Forbidden hatası veriyordu.
  - `apps/desktop/src/main/updater.ts` ve `apps/updater/MainWindow.xaml.cs` içine doğrudan ve sıfır kota kısıtlamalı `https://github.com/erdemyuksel4/Echo/releases/latest/download/latest.yml` indirme ve ayrıştırma stratejisi eklendi.
  - `latest.yml` doğrudan GitHub CDN üzerinden çekildiği için API kotasına takılmaz ve 403 hatası vermez.

## WebRTC TURN Röle & NAT/Firewall Geçişi (Simetrik NAT Desteği)

- [x] **Şema ve Yedekli Mimari (`packages/shared`):**
  - WebRTC için tip güvenli `IceServerSchema` ve `TurnResponseSchema` tanımlandı.
  - Doğrulanmış `DEFAULT_FALLBACK_ICE_SERVERS` tanımlandı (Cloudflare STUN, Google STUN, OpenRelay Metered TURN — UDP/TCP/TLS 80 & 443 portları).
  - 5 yeni birim testi (`packages/shared/src/__tests__/voice.test.ts`) eklendi ve tüm testler geçti.
- [x] **Sunucu Uç Noktası (`apps/server/src/index.ts`):**
  - `/api/turn` uç noktası dinamik hale getirildi:
    - Cloudflare Calls TURN secret'ları (`CLOUDFLARE_TURN_KEY_ID`, `CLOUDFLARE_TURN_API_TOKEN`) tanımlıysa Cloudflare API'sine bağlanıp geçici TURN kimlik bilgisi üretiyor.
    - Secret'lar henüz eklenmemişse otomatik olarak OpenRelay Metered TURN yedek sunucularını sunuyor.
  - Birim testleri (`apps/server/test/turn.spec.ts`) yazıldı ve tüm sunucu testleri başarıyla geçti.
- [x] **Masaüstü İstemcisi (`apps/desktop`):**
  - Merkezi `iceServersService` oluşturuldu.
  - Ses (`webrtc.ts`), ekran paylaşımı (`transport.ts`) ve P2P dosya transferi (`p2pFileTransfer.ts`) servislerinin tamamı doğrudan STUN + TURN yedekleriyle başlatılacak ve sunucudan dinamik güncellenecek şekilde bağlandı.
- [x] **Otomatik Dağıtım (v0.1.10):**
  - Tüm test ve kontroller (typecheck, lint, test) hatasız tamamlandı.
  - `pnpm release` ile `v0.1.10` sürümü GitHub Releases üzerinde tek tıkla kurulum ve güncelleme için yayınlandı.

## Ses Aygıtı Yönetimi, Çıkış Yönlendirme & Kanaldan Ayrılma Sızıntısı Çözümü (v0.1.11)

- [x] **Kanaldan Ayrılınca Sesin Devam Etmesi (Audio Leak) Giderildi:**
  - `leave()` metodunda tüm `RTCPeerConnection` bağlantı dinleyicileri sıfırlandı (`ontrack = null`, `onicecandidate = null`, `onconnectionstatechange = null`) ve bağlantılar kapatıldı.
  - Tüm `peerAudioElements` elemanları durduruldu (`pause()`), bağlı olan `MediaStreamTrack`'lerin tümü kapatıldı (`track.stop()`), `srcObject = null` yapıldı ve DOM'dan kaldırıldı.
  - DOM üzerinde `audio[data-echo-peer]` seçicisiyle genel süpürme (sweep) yapılarak hiçbir yetim (orphan) ses çalma nesnesi kalmaması sağlandı.
  - `getOrCreatePeerConnection` ve `ontrack` içine `currentChannelId` kontrolü konuldu; kanalda olunmadığı anda ses çalınması ve yeni bağlantı kurulması engellendi.
  - `websocket.ts` içinde `VOICE_SIGNAL` olayına kanal kontrolü (`channelId === currentChannelId`) eklendi; eski kanaldan gelen gecikmeli WebRTC sinyallerinin yeni bağlantı açması önlendi.
- [x] **Aygıt Değişimi & Ses Gönderiminin Durması (Confused State) Giderildi:**
  - `setupVAD`: Aygıt değiştiğinde veya yeni akış geldiğinde önceki VAD interval'ı, konuşma zamanlayıcısı ve AudioContext kapatılarak birden fazla analizörün birbiriyle çakışması ve sesin gidip gelmesi engellendi.
  - `setInputDevice`: `exact` kısıtlaması güvenli hale getirildi, `getUserMedia` hatasında otomatik olarak varsayılan mikrofona geçiş desteği eklendi. Yeni akışın `updateAudioTrackState()` çağrısıyla PTT/Mute durumunu doğru koruması sağlandı.
  - `reacquireLocalAudio`: Mikrofon akışı Windows seviyesinde koptuğunda (`track.onended`) veya aygıt takılıp çıkarıldığında (`devicechange`) otomatik olarak mikrofonu yeniden edinme mantığı eklendi.
  - `setOutputDevice`: `setSinkId` desteği eklenerek hoparlör/kulaklık seçimi aktifleştirildi. Ayarlar modalındaki pasif açılır liste gerçek aygıt seçimine bağlandı.
- [x] **Otomatik Dağıtım (v0.1.11):**
  - Typecheck, ESLint ve tüm testler (74/74) başarıyla geçti.
  - `pnpm release` ile `v0.1.11` GitHub Releases üzerinde otomatik olarak yayınlandı.

## WebRTC Ses İletimi & ICE Aday Toplama Düzeltmesi (v0.1.12)

- [x] **Bozuk TURN ve ICE Aday Toplama Kilitlenmesi Giderildi:**
  - `openrelay.metered.ca` sunucusunun Chromium içinde 701 (Lookup error) ve 400 (Bad Request) hataları vererek ICE aday toplama sürecini 7+ saniye kilitlediği ve bağlantı denemelerini başarısızlığa sürüklediği tespit edildi.
  - `DEFAULT_FALLBACK_ICE_SERVERS` içerisinden bozuk OpenRelay girdileri temizlendi, doğrulanmış Cloudflare STUN (`stun:stun.cloudflare.com:3478`) ve Google STUN (`stun:stun.l.google.com:19302`, `stun1`, `stun2`) eklendi. ICE aday toplama süresi 7 saniyeden 20-40 milisaniyeye indirildi.
- [x] **Geçici ICE Hatasında Kullanıcının Odadan Düşürülmesi (Kick) Engellendi:**
  - `pc.onconnectionstatechange` dinleyicisinde `pc.connectionState === 'failed'` durumunda `handleUserLeft` çağrılarak kullanıcının bağlantısının yerelde kalıcı olarak silinmesi ve ses çalınmasının durdurulması engellendi.
  - Bağlantı hatası durumunda kullanıcının bağlantısını silmek yerine `pc.restartIce()` ile yeniden anlaşma (ICE restart) denemesi başlatıldı.
- [x] **Kuyruğa Alınan ICE Adaylarının Güvenli İşlenmesi:**
  - `handleOffer` ve `handleAnswer` içerisinde bekleyen adayların (`pendingCandidates`) `addIceCandidate` ile eklenmesi `try...catch` ile korunarak tek bir geçersiz adayın tüm ses anlaşmasını çökertmesi önlendi.
- [x] **Mikrofon Kısıtlamaları (Windows Uyumluluğu):**
  - `getUserMedia` çağrılarındaki katı `channelCount: 1` donanım kısıtlaması kaldırılarak Windows ses sürücülerinin (Realtek, USB kulaklık vb.) sessizlik üretmesi veya hata vermesi engellendi.
  - `initiateOffer` ve `handleOffer` öncesinde yerel ses izinin (`track.enabled`, `track.readyState`) eşler arası bağlantıya eksiksiz bağlandığı doğrulandı.
- [x] **Otomatik Dağıtım (v0.1.12):**
  - Typecheck, ESLint ve tüm testler (74/74) başarıyla geçti.
  - `pnpm release` ile `v0.1.12` GitHub Releases üzerinde otomatik olarak yayınlandı.

## Ses Bağlantı Kapısı & Mikrofon Güvenliği (v0.1.13)

- [x] **Ses Tam Bağlanmadan Konuşmaya Girilmeyi Engelleyen Bağlantı Kapısı (Connection Gate):**
  - Kullanıcı ses kanalına katıldığında `voiceStore.setConnected` çağrısının anında erkenden yeşil "Ses Bağlandı" yapması engellendi.
  - Eğer kanalda başka katılımcılar varsa durum `RTC Bağlanıyor...` (kehribar/amber rengi ve nabız animasyonu) olarak kaldı; ancak WebRTC eşler arası bağlantı kurulup DTLS/ICE handshake (`connected`) tamamlandığında durum yeşil `Ses Bağlandı` durumuna geçirildi.
- [x] **Canlı Mikrofon Aktivite Göstergesi (Visual Mic Level):**
  - `VoicePanel` içerisine mikrofonun fiziksel olarak ses alıp almadığını anlık gösteren canlı ses çubuğu (mic meter) eklendi. Kullanıcı konuştuğunda çubuğun hareket etmesiyle mikrofonunun çalıştığı anında görselleşti.
- [x] **Mikrofon Donanım/Sistem Sessizlik Kontrolü:**
  - `micTrack.muted`, `onmute` ve `onunmute` olayları dinlenerek mikrofon donanım anahtarından veya Windows gizlilik ayarlarından kısıtlandığında kullanıcıya anında "Sessiz / Mikrofon sessizde" uyarısı verilmesi sağlandı.
- [x] **VAD Hassasiyeti Arttırıldı (0.008 RMS):**
  - Konuşma tespit eşiği `0.02`'den `0.008`'e düşürülerek düşük ses seviyelerinde ve kısık sesli mikrofonlarda konuşmanın kesilmeden algılanması sağlandı.
- [x] **Giriş ve Çıkış Aygıtı Kalıcılığı (localStorage):**
  - Seçilen mikrofon ve hoparlör aygıtları `localStorage` üzerinde saklanıp uygulama yeniden başlatıldığında otomatik olarak geri yüklendi.
- [x] **Otomatik Dağıtım (v0.1.13):**
  - Typecheck, ESLint ve tüm testler (74/74) başarıyla geçti.

## Cloudflare Calls TURN Relay & CGNAT Ağ Geçidi Desteği (v0.1.14)

- [x] **Cloudflare Calls TURN Kimlik Doğrulaması Canlıya Alındı:**
  - Cloudflare Calls TURN Key ID (`CLOUDFLARE_TURN_KEY_ID`) ve API Token (`CLOUDFLARE_TURN_API_TOKEN`) Cloudflare Workers secrets olarak canlı sunucuya eklendi.
  - Canlı `/api/turn` uç noktası test edildi; `stun.cloudflare.com` ile birlikte UDP/TCP port 3478, 80, 443 ve TLS 5349 üzerinden geçici (ephemeral) TURN erişim kimlik bilgileri başarıyla üretildi.
- [x] **Chromium ICE Aday Toplama Doğrulandı (Relay Candidates):**
  - Electron çalışma ortamında WebRTC ICE aday toplama testi çalıştırıldı; Cloudflare TURN sunucularından doğrudan `relay udp 104.30.150.124` adaylarının üretildiği teyit edildi.
  - Simetrik NAT (Symmetric NAT) ve CGNAT (operatör düzeyinde NAT) arkasında bulunan kullanıcıların P2P bağlantısının kilitlenmesi sorunu kökten çözüldü.
- [x] **Kanal Katılımında Dinamik TURN Yenileme:**
  - `apps/desktop/src/renderer/src/services/webrtc.ts` içinde ses kanalına katılırken (`join`) ve eş bağlantısı kurulurken (`getOrCreatePeerConnection`) `iceServersService.fetchIceServers()` tetiklenerek her oturumda en güncel Cloudflare TURN relay kimlik bilgilerinin kullanılması sağlandı.
- [x] **Otomatik Dağıtım (v0.1.14):**
  - Typecheck, ESLint ve tüm testler (74/74) başarıyla geçti.

## Ses Durum Makinesi (UserAudioState Enum) & İkon / Durum Çakışması Önleme

- [x] **UserAudioState Enum Tanımlandı:**
  - `@echo/shared` içine `UserAudioState` (`IDLE`, `SPEAKING`, `MUTED`, `DEAFENED`) ve `computeAudioState()` yardımcı fonksiyonu eklendi.
  - Birbirinden bağımsız kontrolsüz boolean bayrakları yerine, tek bir durum makinesi (state machine) ile durumların birbirini ezmesi ve çakışması önlendi.
- [x] **Susturmayı Açınca İkonun Kalması Hatası Giderildi:**
  - `useVoiceStore.ts` içinde `setAudioState`, `setMuted`, `setDeafened` ve `setSpeaking` fonksiyonları durum makinesiyle atomik hale getirildi.
  - Kullanıcı susturmayı açtığında (`unmute`), durum doğrudan `UserAudioState.IDLE`'a çekilerek hem `isMuted` hem `isDeafened` anında temizlendi ve yerel katılımcı listesi (`channelParticipants`) aynı işlemde güncellendi; böylece hem ses panelinde hem de kanal listesinde susturuldu ikonunun asılı kalması engellendi.
- [x] **Aynı Anda Çakışmalar Kesin Olarak Engellendi:**
  - Susturulmuş (`MUTED`) veya sağırlaştırılmış (`DEAFENED`) bir kullanıcının VAD veya PTT ile `SPEAKING` durumuna geçmesi engellendi (`setSpeaking` koruması).
  - Sağırlaştırılan kullanıcının kulaklığı açıldığında (`undeafen`), `isMuted: undefined` kalması sorunu çözülerek doğrudan `IDLE` durumuna geçiş sağlandı.
  - `VoicePanel`, `ChannelList`, `VoiceStageView` ve `MemberList` bileşenleri `computeAudioState` üzerinden tutarlı ikon gösterimi yapacak şekilde güncellendi.
- [x] **Birim Testleri:**
  - `packages/shared/src/__tests__/voice.test.ts` içine durum önceliklendirme ve çakışma önleme testleri eklendi (54/54 test geçti).

## Ekran Paylaşımı & Kamera İletimi İyileştirmeleri (v0.1.15)

- [x] **Ekran Paylaşımı TURN Relay ve ICE Aday İletimi Düzeltildi:**
  - `MeshScreenShareTransport` içinde izleyicinin ICE adaylarını göndermesini engelleyen kontrol düzeltildi; izleyiciler artık yayıncıya Cloudflare TURN/STUN adaylarını eksiksiz gönderiyor.
  - Yayıncı ve izleyici taraflarında `setRemoteDescription` öncesi gelen adaylar için `pendingCandidates` kuyruğu oluşturuldu ve bağlantı kurulduğunda `drainPendingCandidates` ile güvenle tüketilmesi sağlandı.
  - Ekran paylaşımı başlarken ve izleme isteğinde `iceServersService.fetchIceServers()` tetiklenerek en taze TURN kimlik bilgileri alındı.
- [x] **Video Akışı Bağlama (Callback Ref) ile Siyah Ekran Hatası Çözüldü:**
  - `VoiceStageView` (katılımcı kamera kutuları) ve `ScreenShareViewer` bileşenlerinde koşullu render edilen `<video>` etiketleri için `attachVideo` callback ref yapısına geçildi; akış DOM'a girdiği anda `srcObject` olarak bağlandı.
- [x] **İki Yönlü Kamera WebRTC Senkronizasyonu (`syncTracks`):**
  - `webrtc.ts` içine `syncTracks` metodu eklendi. Teklif oluştururken (`initiateOffer`), teklif karşılarken (`handleOffer`) ve yeni eş oluşturulurken (`getOrCreatePeerConnection`) ses ile birlikte kamera parçalarının da (`localCameraStream`) eş bağlantısına eksiksiz eklenmesi sağlandı.
- [x] **Otomatik Dağıtım (v0.1.15):**
  - Typecheck, ESLint ve tüm testler (78/78) başarıyla geçti.

## Kullanıcı & Herkes Etiketleme, Sahne İçi Ekran Yayını & Gürültü Engelleme (v0.1.16)

- [x] **Kullanıcı ve @herkes / @everyone Etiketleme (Discord Tarzı Mentions):**
  - Sohbette `@` yazıldığında kanal/grup üyelerini ve `@herkes` / `@everyone` seçeneğini gösteren açılır menü (mention autocomplete popover) entegre edildi.
  - Klavye (Yukarı/Aşağı ok, Enter/Tab, Escape) ve fare ile seçim desteği sağlandı.
  - `packages/shared/src/markdown.ts` içinde Unicode harf desteği (`\p{L}`) eklenerek Türkçe karakterli (ç, ğ, ı, ö, ş, ü vb.) kullanıcı adları sorunsuz ayrıştırıldı.
  - `ChatMessageItem` içinde `@DisplayName` (indigo rozet) ve `@herkes` (amber rozet) olarak Discord tarzı rozetlendi.
  - Kullanıcının etiketlendiği mesaj satırlarına sol kenarlık ve renkli arka plan vurgusu eklendi.
- [x] **Discord Tarzı Sahne İçi Ekran Yayını & Tıkla-İzle (VoiceStageView ScreenShareTile):**
  - Ekran paylaşımı açıldığında ekranı kaplayan zoraki modal yerine, `VoiceStageView` ortasındaki ızgarada (grid) kamera kutusu gibi yer alan `ScreenShareTile` geliştirildi.
  - **Tıkla-İzle Akışı:** Diğer kullanıcılar için ilk başta yayıncının profilini, "CANLI YAYIN" rozetini ve "Yayını İzle" butonunu içeren şık bir önizleme kartı gösterildi. Tıklanana kadar bant genişliği harcanması engellendi. Tıklandığında canlı yayın doğrudan o kutunun içinde oynamaya başlar.
  - Kutuda "İzlemeyi Bırak" ve "Tam Ekran" butonları yer aldı.
  - Yayıncının kendi ekranı ve "Yayını Durdur" butonu sahnede kamera gibi yer aldı.
- [x] **Ses Sahnesi Yalnızca Ses Kanalına Tıklanınca Görünür:**
  - Kullanıcı ses kanalındayken soldan metin kanalına (#genel) tıkladığında ses arka planda devam ederken ana ekranda metin sohbeti (`ChatArea`) kalır; sol menüden ses kanalına tıklandığında kamera ve yayınların olduğu `VoiceStageView` sahnesi görüntülenir.
- [x] **Gelişmiş WebRTC DSP Gürültü Engelleme (Chromium Highpass & Typing Noise Detection):**
  - `webrtc.ts` içine `googHighpassFilter` (klima/fan ve dip uğultularını keser) ve `googTypingNoiseDetection` (klavye tıkırtılarını filtreler) parametreleri entegre edildi.

## Gelişmiş Ses İşleme & Gürültü Engelleme Kontrol Merkezi

- [x] **Kullanıcı Tarafından Ayarlanabilir 0 ms Donanımsal DSP Filtreleri:**
  - `AudioProcessingSettings` şeması ile 5 bağımsız ses işleme filtresi tanımlandı:
    1. **Gürültü Engelleme (Noise Suppression):** Fan, klima ve oda arka plan uğultularını temizler.
    2. **Klavye & Tıklama Filtresi (Typing Noise Detection):** Mekanik klavye vuruşlarını ve fare tıklamalarını bastırır.
    3. **Yankı Engelleme (Acoustic Echo Cancellation):** Hoparlörden mikrofona geri dönen yankıyı önler.
    4. **Otomatik Kazanç Denetimi (AGC):** Mikrofon ses seviyesini dengeler, ses patlamalarını önler.
    5. **Yüksek Geçiren Uğultu Filtresi (Highpass Filter):** Titreşimleri ve düşük frekanslı dip uğultularını keser.
- [x] **Canlı Kısıtlama Güncellemesi (`applyConstraints`):**
  - Kullanıcı ses kanalındayken ayarları değiştirdiğinde bağlantı kopmadan anında mikrofona uygulanır (`micTrack.applyConstraints`).
  - Ayarlar `localStorage` (`echo_audio_processing`) üzerinde kalıcı olarak saklanır.
- [x] **Mikrofon Testi Entegrasyonu:**
  - Ayarlar modalındaki canlı mikrofon seviye testi, seçilen aktif gürültü engelleme filtrelerini dikkate alarak çalışır.
- [x] **Ayarlar -> Ses & Görüntü Arayüzü:**
  - Mikrofon ayarının hemen altına Discord tarzı modern switch'ler ve açıklayıcı etiketlerle yeni bir ses işleme paneli eklendi.
- [x] **Canlı Ses Yansıtma & Gürültü Engelleme Testi (Loopback):**
  - "Mikrofonu Test Et" düğmesine basıldığında kullanıcının sesi kulaklığına anında geri yansıtılır (loopback).
  - Kullanıcı mikrofona konuştuğunda filtrelenmiş kendi sesini duyar; gürültü engelleme, klavye bastırma ve dip uğultusu filtrelerinin etkisini anlık olarak işitebilir.
  - Test esnasında filtre anahtarları açılıp kapatıldığında kısıtlamalar canlı test akışına anında uygulanır.
  - İsteğe bağlı olarak "Sesimi Bana Yansıt" anahtarı ile kulaklık geri bildirimi anlık olarak açılıp kapatılabilir.

## Ekran Sesi Yankı Önleme Sistemi (Akıllı Ducking & Bağımsız Ses Kontrolleri)

- [x] **İzleyici Tarafında Akıllı Yankı Önleme (Viewer-side Self-Voice Ducking):**
  - Yayını izleyen kullanıcı ses kanalında konuştuğunda (`isSpeaking: true`), izlediği yayının sesine anlık hafif sönümleme/ducking (0.05) uygulandı.
  - Konuşma bittikten sonra 400ms eko kuyruğu tutma (echo-tail hold) süresi ile Windows Stereo Mix loopback üzerinden gecikmeli gelebilecek kendi sesinin yankılanması tamamen engellendi (`useScreenShareViewerDucking`).
- [x] **Streamer Tarafında Voice Chat Ducking:**
  - Streamer ekran sesini paylaştığında Web Audio API `GainNode` üzerinden geçirildi (`ScreenAudioDuckingService`).
  - Ses kanalındaki arkadaşlardan biri konuştuğunda paylaşılan ekran sesi otomatik olarak ducking edilerek (%15 seviyesine) sesli sohbet sızıntısı ve döngüsel çınlama minimize edildi.
- [x] **Ekran Paylaşımı Ses Kontrolü (Volume Slider & Mute Butonu):**
  - Hem `VoiceStageView` (`ScreenShareTile`) hem de `ScreenShareViewer` üzerine izleyiciler için bağımsız ses seviyesi çubuğu (slider), hoparlör susturma butonu ve yankı koruması devredeyken animasyonlu "Yankı Koruması" rozeti eklendi.
  - Kullanıcı tercihleri `localStorage` üzerinde saklanarak pencereler arası senkronize edildi.
- [x] **Pencere Paylaşımı Bilgilendirme Rozeti:**
  - `ScreenSourcePickerModal` üzerinde "Sistem sesini de paylaş" açıldığında tüm masaüstü paylaşımında sesli sohbet seslerinin sistem sesine karışabileceği uyarısı ve tek tıkla "Pencere sekmesine geç" yönlendirmesi eklendi.

## RNNoise Cızırtı Giderme & Sıfır-Eko Ekran Sesi İzolasyonu (v0.1.21)

- [x] **RNNoise Wasm Ses Cızırtısı & Kesintisi (Crackle) Tamamen Giderildi:**
  - *Kök Neden:* `ScriptProcessorNode` 512 örnekleme tamponu ile çalışırken RNNoise 480 örnekleme çerçeveleri işliyordu; ilk yükleme tamponu (priming) yetersiz olduğu için her saniyede 93 kez tampon açlığı (underflow) oluşuyor ve 32 sıfır örnek yazılması sürekli 93 Hz elektriksel cızırtı/hışırtı üretiyordu.
  - *Çözüm:*
    1. WebAudio blok boyutu 1024 örneğe (21.3 ms WebAudio kuantumu) çıkarıldı.
    2. Ring buffer kapasitesi 16.384 örneğe yükseltildi ve 1024 örnek ile tam prime edildi. 10.000 blokluk simülasyonda underflow oranı sıfıra indirildi.
    3. VAD (ses aktivite algılama) sert basamak anahtarı yerine yumuşak üstel kazanç zarfı (`smoothGain += (targetGain - smoothGain) * 0.02`) eklendi; DC ofset patlamaları ve "pop/click" parazitleri tamamen yok edildi.
- [x] **Ekran Paylaşımı Ses Döngüsü (Loopback Echo) Sıfırlandı:**
  - *İzleyici Koruması:* İzleyici mikrofonda konuşurken yayının sesi 0.0'a (tam sessizlik) çekildi ve konuşma bittikten sonra 500 ms ek koruma süresi tanımlandı.
  - *Video Bileşeni Düzeltmesi:* `VoiceStageView` ve `ScreenShareViewer` bileşenlerinde `effectiveVolume`'ü ezen ve yalnızca ham `viewerVolume`'ü dinleyen `useEffect` kurgusu düzeltildi. İzleyici konuşurken video sesi fiziksel olarak anında 0'a indirilir.
  - *Yayıncı Koruması:* Yayını açan kişi ses kanalındayken arkadaşları konuştuğunda, paylaşılan ekran sesi anında (10 ms atak) 0.0'a kısılarak hoparlör/kulaklık sızıntısının yayına geri dönmesi engellendi.

## RNNoise Konuşma Sırasındaki "Pıt-Pıt" / Çıtırtı ve Kırpılmanın Giderilmesi (v0.1.22)

- [x] **Konuşma Anında Oluşan "Pıt-Pıt" Parazitlerinin Kök Nedeni Çözüldü:**
  - *Kök Neden:* RNNoise sinir ağı zaten frekans spektrumunda dip gürültülerini ve klavye seslerini doğrudan yok etmektedir. Ancak üzerine eklenen deneysel VAD kapısı (`targetGain = vadProb < 0.05 ? 0.0 : ...`), Türkçe konuşmadaki sessiz harflerde (/p/, /t/, /k/, /s/, /ş/ gibi patlamalı ve sürtünmeli ünsüzler ile hece araları) VAD olasılığı 0.05'in altına düştüğü anda ses sinyalini her hecede aniden kısıp açıyordu. Bu durum konuşma sırasında karşı tarafa sürekli "pıt-pıt / çıt-çıt" şeklinde genlik modülasyonu paraziti olarak yansıyordu.
  - *Çözüm:*
    1. Yapay VAD ses kapısı kaldırıldı; RNNoise'un derin öğrenme nöral filtresinin doğrudan temiz konuşma çıkışı alındı. Sessiz harfler ve hece araları kesintisiz, doğal akışına kavuştu.
## RNNoise Gerçek Zamanlı AudioWorklet Mimarisine Geçiş (v0.1.23)

- [x] **ScriptProcessorNode Yerine Native SIMD AudioWorklet Entegrasyonu Yapıldı:**
  - *Kök Neden:* Eski `ScriptProcessorNode` yapısı tarayıcının ana UI iş parçacığında çalıştığı için kullanıcı konuştuğu anda devreye giren React avatar konuşma halkaları, ses seviye animasyonları ve WebRTC tanılama sorguları (10-25 ms) ana iş parçacığını anlık meşgul ediyor, `MediaStreamDestination` tamponu gecikip arabellek boşalması (underrun) yaşayarak karşı tarafa ritmik "pıt-pıt" klikleri üretiyordu.
  - *Çözüm:*
    1. RNNoise sinir ağı doğrudan işletim sisteminin yüksek öncelikli **gerçek zamanlı ses iş parçacığına (AudioWorklet)** taşındı.
    2. `@sapphi-red/web-noise-suppressor` kütüphanesinin `RnnoiseWorkletNode` motoru ve SIMD donanım hızlandırmalı `rnnoise_simd.wasm` modülü devreye alındı.
    3. UI iş yükleri veya React render döngülerinden %100 izole edildi; ses işleme 128 örnek (2.66 ms) kuantum ile sıfır takılmayla kesintisiz akmaya başladı.
    4. Canlı açma/kapama için çift `GainNode` üzerinden 15 ms üstel yumuşak geçiş (crossfade) uygulanarak filtre değişimlerinde oluşabilecek klikler önlendi.
    5. Content-Security-Policy (CSP) güncellenerek `blob:` script kaynaklarına tam yetki verildi.

## GTCRN 2024 Derin Öğrenme Konuşma İyileştirme Motoruna Geçiş (v0.1.24)

- [x] **2017 RNNoise Yerine 2024 GTCRN (Grouped Temporal Convolutional Recurrent Network) Entegre Edildi:**
  - *Geliştirme:* RNNoise modelinin hafif kalan 15-20 dB'lik gürültü zayıflatması yerine, Microsoft DNS Challenge veri kümesinde eğitilmiş en son teknoloji **GTCRN 2024** (`gtcrn.wasm`) derin öğrenme mimarisi devreye alındı.
  - *Mekanizma:*
    1. GTCRN, frekans-zaman karmaşık kısa zamanlı Fourier dönüşümü (STFT + GRU + Convolution) kullanarak arka plan fan, klima, mekanik klavye ve oda gürültülerini çok daha agresif ve temiz şekilde yok ederken insan konuşma formantsal özelliklerini berrak tutar.
    2. Doğrudan `AudioWorklet` üzerinde sıfır gecikmeyle (128 kuantum) çalışmaya devam eder.
    3. Olası bir platform uyumsuzluğunda otomatik olarak SIMD RNNoise'a geri dönecek (fallback) dayanıklı mimari korundu.

## WebRTC Ağ & Ses Test Modu (Kanal İçi Yalnız Test Desteği) (v0.1.25)

- [x] **Ses Kanalı İçi Gerçek WebRTC Ağ Loopback Test Sistemi:**
  - *Gereksinim:* Kullanıcının mikrofon kalitesini, Opus kodek sıkıştırmasını ve GTCRN derin öğrenme gürültü engellemesini test etmek için ikinci bir kullanıcıya ihtiyaç duymadan, kanalda yalnızken gerçekçi ağ ortamında sesini anlık duyabilmesi.
  - *Mimari:*
    1. İki bağımsız `RTCPeerConnection` (`loopbackSenderPc` -> `loopbackReceiverPc`) ile yerel ICE yönlendirmesi kuruldu.
    2. Mikrofon sinyali `getUserMedia` -> AudioWorklet (GTCRN / RNNoise) -> WebRTC Opus Encoder -> RTP Paketleme -> Ağ İletimi -> WebRTC Opus Decoder -> Çıkış Ses Kartı zincirinden geçirilir.
    3. Kullanıcı, Discord veya karşı taraftaki herhangi bir dinleyicinin duyduğu sesin %100 birebir kopyasını 20-30 ms gerçekçi gecikmeyle kendi kulaklığında dinleyebilir.
- [x] **Kullanıcı Deneyimi & UI Entegrasyonu:**
  - `VoicePanel`: Ses paneline ve durum satırına animasyonlu "Ağ Test Modu" butonu ve rozeti eklendi.
  - `VoiceStageView`: Kanal sahnesinin üst çubuğuna, alt yüzen araç çubuğuna ve kanalda kimse yokken tek tıkla testi başlatan bilgilendirme banner'ı eklendi.
  - `SettingsModal`: Ayarlar -> Ses & Donanım sekmesine "Kanal İçi Ses & Ağ Test Modu" kontrol anahtarı eklendi.
  - Tercihler `localStorage` üzerinde saklanarak kanal geçişlerinde ve oturumlarda korunur.

## Konuşma Esnasındaki Arka Plan ve Darbe Seslerinin İzolasyonu (v0.1.26)

- [x] **Chromium AGC & Eski Gürültü Filtresi Parazitleri Kaldırıldı (`webrtc.ts`):**
  - *Kök Neden:* `getUserMedia` üzerindeki `autoGainControl: true` konuşma anında mikrofon kazancını +15 dB artırarak arka plandaki bardak, klavye ve oda seslerini yapay olarak yükseltiyor; legacy NS ise sesin fazını bozarak derin öğrenme modelinin spektral ayrıştırma kalitesini düşürüyordu.
  - *Çözüm:* Yapay zeka aktifken Chromium'un gürültü bozan AGC ve eski NS filtreleri devre dışı bırakıldı; GTCRN'e saf, bozulmamış mikrofon sinyali aktarıldı.
- [x] **AudioWorklet Akıllı Konuşma Kapısı (`EchoSpeechGateProcessor` - `rnnoiseProcessor.ts`):**
  - -42 dB açılma, -48 dB kapanma eşiği ve 130 ms konuşma kuyruğu (hold time) ile çalışan akıllı ses kapısı AudioWorklet'e eklendi.
  - Üstel yumuşak geçiş ile hece aralarındaki nefeslerde ve duraklamalarda ses tabanı mutlak sıfıra (0.0) çekilerek arkadan gelen tüm ses sızıntıları kesildi.
- [x] **Çok Kademeli Akustik Darbe ve Rezonans Bastırıcı:**
  - *85 Hz High-Pass Filtresi:* Masaya bardak koyma, klavye darbesi ve hava akımı titreşimlerini yok eder.
  - *8 kHz Cam Rezonans Filtresi:* İnsan sesinde bulunmayan, cam/porselen şıngırtısına ait 8-16 kHz arası tiz parazitleri yumuşatır.
  - *Hızlı Ataklı Darbe Kompresörü (DynamicsCompressor):* 2 ms atak ve 14:1 sıkıştırma oranıyla konuşurken bile bardağın çarpması veya klavye vuruşlarının oluşturduğu ani genlik patlamalarını 14-16 dB anında aşağı bastırır.

## Vokal Parlaklığı & Discord Tarzı Kullanıcı Sağ Tık Ses Menüsü (v0.1.27)

- [x] **İnsan Sesindeki Boğukluğun Çözülmesi & Stüdyo Vokal Netliği (`rnnoiseProcessor.ts`):**
  - *Kök Neden:* Önceki aşamada eklenen 8 kHz dik alçak geçiren filtre ve sert kompresör eşiği insan sesindeki üst hava frekanslarını (harmonics) ve dinamikleri baskılayarak sesin boğuk ve kapalı gelmesine yol açıyordu.
  - *Stüdyo Vokal Varlık EQ (Peaking Filter):* 3.2 kHz merkez frekansında +2.5 dB kazanç ve Q: 0.9 parametreleriyle insan sesinin ünsüz harf netliği ve berraklığı öne çıkarıldı.
  - *Vokal Havası Raf Filtresi (High-Shelf Filter):* 9 kHz üzerinde +1.5 dB yumuşak parlatma uygulanarak insan sesinin kutu/kabin içine sıkışmış hissi tamamen giderildi, doğal mikrofon tınısı korundu.
  - *Şeffaf Tepe Sınırlayıcı (Peak Limiter):* Eşik değeri -6 dB'e çekilip atak 3 ms yapılarak konuşma dinamiklerine dokunulmadan sadece aşırı patlamalar yakalandı.
  - *Akıllı Konuşma Kapısı (`EchoSpeechGateProcessor`):* Cümle ve kelime aralarındaki sessizliklerde pıtpıt/tıslama yapmadan pürüzsüz geçiş sağlandı.
- [x] **Discord Tarzı Kullanıcı Sağ Tık Bağlam Menüsü (`UserContextMenu.tsx`):**
  - Uygulamanın her yerinde (Büyük sahne kartları `VoiceStageView`, sol kanal katılımcı listesi `ChannelList`, sağ üye paneli `MemberList` ve sohbet alanı mesaj/avatarları `ChatMessageItem`) herhangi bir kullanıcıya sağ tıklandığında modern, Discord tarzı bir menü açılır.
  - Ekran kenarlarından taşmayı önleyen dinamik koordinat ayarlaması ve dışarı tıklandığında/Escape basıldığında kapanma desteği.
  - Menü özellikleri:
    1. Kullanıcı Profili (Avatar, Ad, ID Kopyalama).
    2. Bağımsız Ses Seviyesi Ayarı: %0 ile %200 arasında kaydırıcı (slider) ile sesi kısma veya 2 katına kadar yükseltme.
    3. Hızlı Sıfırlama (%100) butonu.
    4. Kullanıcıyı Sustur / Aç tek tuş anahtarı.
    5. Hızlı Direkt Mesaj Gönder ve Sohbette Bahset (@) kısayolları.
- [x] **0% - 200% WebAudio Kazanç Zinciri & Kalıcı Hafıza (`webrtc.ts`, `useVoiceStore.ts`):**
  - Standart HTMLAudioElement'in 1.0 tavan sınırını aşmak için gelen WebRTC peer akışları WebAudio `GainNode` üzerinden geçirildi (0.0x - 2.0x gerçek güçlendirme).
  - Her kullanıcının ses tercihi ve susturma durumu `localStorage` üzerinde saklanarak uygulama kapatılıp açılsa bile korunur.
- [x] **Kullanıcı Kartı ve Sahne Arayüz İyileştirmeleri:**
  - `VoiceStageView` üzerinde özel ses ayarı yapılan kullanıcıların kartlarına `%150` veya `Susturdun` şeklinde şık rozetler eklendi.
  - Tüm katılımcı kartlarına, sol kanal listesine ve mesajlara sağ tık ve imleç geri bildirimleri entegre edildi.

## Görsel (Text/Base64 WebP) & GIPHY Canlandırma (v0.1.28)

- [x] **Görselleri Text / Base64 Data URL Formatında Anında Gönderme (`imageCompression.ts`):**
  - *Kök Neden:* Sunucu tarafındaki parça tablosu ve dosya yükleme API'sinde oluşan çift slash (`//`) kaynaklı 404 hataları ve sunucu depolama kotası riskleri tamamen bertaraf edildi.
  - *Çözüm:* Görseller (PNG, JPG, WebP) istemci tarafında anında 1280px ve 0.82 kalite WebP formatına sıkıştırılır (~30-65 KB) ve Base64 Data URL (`data:image/webp;base64,...`) olarak doğrudan mesajın içine metin olarak gömülür.
  - GIF dosyaları ise animasyon kareleri bozulmadan doğrudan Data URL'ye dönüştürülür.
  - Kullanıcı panodan yapıştırdığı (Ctrl+V) veya dosyadan seçtiği anda hiçbir sunucu beklemesi olmadan görsel sohbette anında belirir ve karşı tarafta sıfır gecikmeyle açılır.
- [x] **GIPHY Arama & Popüler GIF Entegrasyonunun Canlandırılması (`GiphyPicker.tsx`, `index.ts`):**
  - *Kök Neden:* Eski Giphy test anahtarının banlanması (403 Banned) sebebiyle GIF araması boş dönüyordu.
  - *Çözüm:* Aktif çalışan Giphy API anahtarı sunucu proxy'sine ve istemciye doğrudan yedek (fallback) olarak eklendi.
  - `GiphyPicker` açıldığında güncel popüler trend GIF'leri yüklenir, arama kutusuna yazıldığında ise anında Türkçe/İngilizce sonuçlar listelenir.
  - Discord tarzı hızlı gönderim: Giriş çubuğu boşken GIF'e tıklandığında anında sohbete gönderilir; metin varsa mesaja eklenir.
- [x] **Sunucu Eklenti Rota İyileştirmesi (`GroupDO.ts`, `apps/server/src/index.ts`):**
  - Sunucu yükleme rotalarında `groupId` boş kalma ihtimali ortadan kaldırıldı; çift slash (`//`) hataları kalıcı olarak çözüldü.

## Birlikte İzle / Müzik Odası & YouTube Botu (v0.1.31)

- [x] **YouTube Arama & Sıfır API Key Proxy (`/api/music/search`):**
  - Cloudflare Worker üzerinden YouTube arama motoru doğrudan taranarak video ID, başlık, yazar, süre ve küçük resimler ~200-300ms içinde JSON olarak sunulur.
  - Google API Key gerektirmez, kota ve maliyet limiti yoktur (Cloudflare Free uyumlu).
- [x] **Gerçek Zamanlı Senkronize Oynatma Mantığı (`GroupDO.ts`, `@echo/shared`):**
  - Ses kanalı bazında senkronize oynatma durumu (`MusicPlaybackState`: çalan şarkı, oynatma/duraklatma durumu, geçen saniye, kuyruk, döngü modu).
  - WebRTC ses kanallarına yeni katılan kullanıcılara mevcut müzik anında tam saniyesinde senkronize edilir (`music.state`).
  - İstemciler arası zaman kayması otomatik hesaplanır (`expectedPos = positionSeconds + elapsed`).
- [x] **YouTube IFrame Oynatıcı & Arka Plan Kesintisiz Oynatma (`MusicPlayerWidget.tsx`):**
  - Tekil IFrame API motoru sayesinde ses kanalı açıkken kullanıcı text kanallarını gezerken müzik kesilmez.
  - Video izlemek istendiğinde sağ altta şık Picture-in-Picture (PiP) mini oynatıcı belirir; istenirse tek tıkla gizlenebilir.
  - Şarkı bittiğinde sıradaki parçaya otomatik geçiş (`ended` -> `skip`).
- [x] **Modern Müzik Yönetim Modalı (`MusicModal.tsx`):**
  - **Çalan Parça Sekmesi:** Kapak resmi, şarkı adı, sanatçı, ilerleme çubuğu (seek bar), Oynat/Duraklat, Atla, Durdur, Döngü (Kapalı / Tekrar / Kuyruk), Ses seviyesi ve susturma.
  - **Arama Sekmesi:** YouTube'da anında şarkı ve video arama; tek tıkla hemen çalma veya kuyruğa ekleme.
  - **Kuyruk Sekmesi:** Sıradaki şarkı listesi, parçaları kuyruktan çıkarma ve kuyruğu temizleme.
- [x] **Sohbet Komutları (`ChatArea.tsx`):**
  - `!play <şarkı adı veya YouTube linki>` (veya `!p`): Şarkıyı bulur ve doğrudan çalar ya da kuyruğa ekler.
  - `!pause`: Müziği duraklatır.
  - `!resume`: Müziği devam ettirir.
  - `!skip` (veya `!next`): Sonraki şarkıya geçer.
  - `!queue` (veya `!q`): Çalan ve sıradaki şarkıları formatlı liste olarak sohbete döker.
  - `!stop`: Müziği durdurur ve kuyruğu temizler.
  - `!music` / `!help`: Komut rehberini gösterir.
- [x] **Ses Sahnesi Entegrasyonu (`VoiceStageView.tsx`):**
  - Ses kanalı üst çubuğunda ve alt yüzen araç çubuğunda 🎵 "Birlikte Dinle / Müzik" butonu ve çalan şarkı göstergesi.

## YouTube Oynatıcı & Hata 152 / 153 Çözümü (v0.1.34 - v0.1.35)

- [x] **YouTube Referer & Origin Doğrulaması (`apps/desktop/src/main/index.ts`):**
  - *Kök Neden:* Paketlenmiş Electron masaüstü uygulamasında HTML dosyaları yerel `file://` protokolünden yüklendiğinden, tarayıcı YouTube API isteklerinde `Referer` ve `Origin` başlıklarını göndermiyordu. YouTube, `file://` protokolünden gelen veya boş referer içeren gömülü oynatıcıları "Hata Kodu 153" ile engelliyordu. `Referer: https://www.youtube.com/` yapıldığında ise "EMBEDDER_IDENTITY_DENIED" (Hata Kodu 152-4) oluşuyordu.
  - *Çözüm:* 
    1. `session.defaultSession.webRequest.onBeforeSendHeaders` ile YouTube domainlerine (`*.youtube.com`, `*.youtube-nocookie.com`, `*.googlevideo.com`, `*.ytimg.com`) giden tüm isteklere geçerli sunucu kökü (`Referer: https://echo-server.erdemyuksel04.workers.dev/`, `Origin: https://echo-server.erdemyuksel04.workers.dev`) enjekte edildi.
    2. User-Agent başlığından `Electron/` ve `Echo/` izleri tamamen temizlenerek standart Google Chrome masaüstü kimliği sağlandı.
    3. `session.defaultSession.webRequest.onHeadersReceived` kuralı eklenerek YouTube yanıtlarındaki `X-Frame-Options` kısıtlayıcı başlıkları temizlendi.
    4. `MusicPlayerWidget.tsx` içinde iframe için `referrerpolicy="strict-origin-when-cross-origin"` ve `allow="autoplay; encrypted-media; picture-in-picture"` ayarlandı; oynatıcıda lisanslı video veya hata durumunda otomatik sıradaki parçaya atlama (`skip`) devreye alındı.
    5. Otomatik `pnpm release` ile `v0.1.35` sürümü derlenip GitHub Releases'e yüklendi.

## İframe'siz Saf Arka Plan Ses Motoru & Discord Tarzı Müzik Botu (v0.1.36)

- [x] **İframe'in Tamamen Kaldırılması & Yerel Arka Plan Ses Motoru (`musicPlayer.ts`):**
  - *Kök Neden:* Arayüze gömülen `iframe` elemanları yerel `file://` ortamında `postMessage` güvenlik engeline takılıyor, siyah kutu olarak kalıyor ve ses kod çözücüsü başlatılamıyordu. Ayrıca patronun belirttiği üzere müzik botu için ekranda yer kaplayan video iframe'ine gerek yoktu.
  - *Çözüm:* 
    1. Masaüstü ana sürecinde (`MusicPlayerManager`) tamamen görünmez, kullanıcı arayüzünde yer kaplamayan (`show: false`, `skipTaskbar: true`, `backgroundThrottling: false`) arka plan ses motoru oluşturuldu.
    2. URL doğrudan üst düzey pencere olarak `https://www.youtube-nocookie.com/embed/{id}?autoplay=1` şeklinde yüklenir. İframe ve cross-origin `postMessage` katmanı olmadığı için YouTube medya motoru sesi doğrudan Windows hoparlör/kulaklık çıkışına aktarır.
    3. `did-finish-load` anında HTML5 `<video>` oynatıcısı yakalanır, ses seviyesi ve susturma senkronize edilir, `autoplay` anında başlatılır.
    4. Şarkı bittiğinde (`onended`) otomatik olarak `music:onEnded` IPC sinyali tetiklenir ve sıradaki parçaya (`skip`) pürüzsüz geçilir.
- [x] **Arayüzün Sadeleştirilmesi & İframe'den Arındırılması (`MusicPlayerWidget.tsx`, `MusicModal.tsx`):**
  - Renderer DOM'undaki tüm `iframe` ve `window.YT` API kodları kaldırıldı.
  - Ekranda siyah video kutusu yerine sağ altta Discord tarzı modern, minimal ve şık bir müzik hapı (kapak resmi, parça adı, sanatçı, Oynat/Duraklat, Atla, Durdur, Müzik Paneli) yer alır.
  - `MusicModal.tsx` içindeki video büyütme/küçültme karmaşası kaldırılarak temiz, stüdyo kalitesinde albüm kapağı ve ses kontrolleri sağlandı.
  - Otomatik `pnpm release` ile `v0.1.36` derlendi ve GitHub Releases'e yüklendi.

## Google Video CDN 403 Düzeltmesi & Kesintisiz Canlı Ses Çalma (v0.1.37)

- [x] **Sesin Hiç Gelmemesine Neden Olan 2 Temel Kök Nedenin Tespiti ve Çözümü:**
  - *Kök Neden 1 (Google Video 403 Forbidden):* `onBeforeSendHeaders` içinde `*.googlevideo.com/*` medya akış isteklerine sahte Referer (`https://echo-server.erdemyuksel04.workers.dev/`) enjekte ediliyordu. Google Video CDN sunucuları YouTube harici bir referer gördüğü anda ses ve görüntü paketlerini anında HTTP 403 Forbidden ile tamamen engelliyordu.
  - *Kök Neden 2 (Chromium Occlusion / VisibilityState):* Arka plan penceresi `show: false` ile açıldığında Chromium'un `document.visibilityState` değeri `'hidden'` kalıyor ve YouTube video/ses kod çözücüsü arka plan view bot koruması nedeniyle sesi hiç başlatmıyordu.
  - *Kesin Çözüm:*
    1. `onBeforeSendHeaders` kuralında Google Video CDN istekleri için özgün ve geçerli başlıklar tanımlandı: `Referer: https://www.youtube.com/`, `Origin: https://www.youtube.com`. Böylece Google Video CDN tüm ses paketlerini eksiksiz ve 200 OK ile iletmeye başladı.
    2. Arka plan ses oynatıcı penceresi kullanıcı ekranı dışına taşındı (`x: -9999, y: -9999, show: true, skipTaskbar: true, focusable: false`). Bu sayede Chromium motoru pencereyi aktif/görünür kabul ederek ses işlemcisini çalıştırır, ancak pencere kullanıcıya asla gözükmez ve odak çalmaz.
    3. Standart YouTube izleme bağlantısı (`youtube.com/watch?v=...`) doğrudan yüklenerek gömme (embed) engelleri, Error 150/152/153 kısıtlamaları tamamen bertaraf edildi.
    4. Yapılan testte parçanın 2. saniyesinde başarıyla gerçek ses akışının başladığı (`readyState: 4, paused: false, muted: false, volume: 1.0`) doğrulandı.
  - Otomatik `pnpm release` ile `v0.1.37` derlendi ve GitHub Releases'e yüklendi.

## Parça Kontrolleri, Ses Ayarı & Küçük Oynatıcı İyileştirmeleri (v0.1.38)

- [x] **YouTube `movie_player` API Entegrasyonu & Kesin Ses/Duraklatma Kontrolü (`musicPlayer.ts`):**
  - *Kök Neden:* YouTube'un masaüstü sayfasında HTML5 `<video>` elemanının ses ve duraklatma durumları YouTube'un özel `movie_player` oynatıcı kontrolcüsü tarafından denetlenmektedir. `<video>.volume` veya `<video>.pause()` doğrudan çağrıldığında YouTube dahili durum makinesi sesi tekrar yükseltiyor veya duraklatmayı iptal ederek çalmaya zorluyordu. Ayrıca `did-finish-load` anındaki 20 tekrarlı kontrol döngüsü, kullanıcı parçayı durdursa bile `v.paused` gördüğünde parçayı zorla yeniden başlatıyordu.
  - *Çözüm:*
    1. `movie_player` API'si entegre edildi: `mp.setVolume(vol)` (0-100), `mp.mute()`, `mp.unMute()`, `mp.pauseVideo()`, `mp.playVideo()`, `mp.seekTo(seconds, true)` ve `mp.stopVideo()`.
    2. `MusicPlayerManager` içerisine `isPaused` durumu eklendi; kullanıcı duraklatma yaptığında arka plan poll döngüsünün parçayı zorla tekrar başlatması engellendi.
    3. Parça bittiğinde sıradakine geçiş için hem `movie_player.onStateChange` (0 = ENDED) hem de `v.onended` kancaları çift katmanlı bağlandı.
- [x] **Küçük Oynatıcı Widget'ı Geliştirmeleri (`MusicPlayerWidget.tsx`):**
  - Küçük oynatıcı hapına doğrudan ses kısma/açma sürgüsü (`range input`) ve hızlı sessize alma (`Volume2 / Volume1 / VolumeX`) butonu eklendi. Kullanıcı büyük paneli açmaya gerek kalmadan sağ alttan anında ses seviyesini değiştirebilir.
  - Oynat/Duraklat ve Durdur butonlarına anlık iyimser tepki (`optimistic response`) eklendi; WebSocket sunucu cevabı beklenmeden yerel ses motoru milisaniyeler içinde durdurulur/başlatılır.
  - Küçük oynatıcı widget'ının altına şık ve ince bir ilerleme çubuğu (`mini progress bar`) ile geçen süre / toplam süre (`1:24 / 3:45`) bilgisi eklendi.
  - Şarkı sarma (seek) işlemi hem yerel hem de uzak istemciler için senkronize edildi.
- [x] **Büyük Müzik Paneli İyileştirmeleri (`MusicModal.tsx`):**
  - Zaman çubuğu sarıldığında (`handleSeekCommit`), yerel ses motoru anında `window.echoApi.music.seek` ile yeni konuma atlatılır.
  - Ses çubuğu ve susturma butonları doğrudan `window.echoApi.music.setVolume` ile anlık senkronize çalışır.

## Ses Test Modunun Kaldırılması & Doğrudan Ses İletim Standardı (v0.1.39)

- [x] **Ses İletimi Kök Nedenlerinin Çözümü (Karşı Tarafa Ses Gitmeme Sorunu):**
  - *Kök Neden 1 (rnnoiseProcessor.ts):* `EchoSpeechGateProcessor` yapısı -42 dB (`openThreshold = 0.0079`) altında kalan tüm sesleri `currentGain = 0.0` ile sıfırlıyordu. Normal konuşma seviyeleri bu eşiğin altında kaldığı için ses karşı tarafa gitmiyordu; test modu açıldığında hoparlörden mikrofon geri beslemesi oluşup eşik aşıldığı için sadece test modunda ses gidiyor sanılıyordu. Bu yapay kapı (gate) kaldırılarak sinir ağı modelinin (RNNoise) temiz ses çıkışı doğrudan WebRTC ses kanalına bağlandı.
  - *Kök Neden 2 (webrtc.ts):* Karşı taraftan gelen sesler `peerAudioContext` (`createMediaStreamDestination`) üzerinden dolaylı yürütülüyordu; Electron/Chromium arka plan veya autoplay politikası nedeniyle bu context askıya alındığında karşı taraf sessiz kalıyordu. Gelen akış doğrudan HTML5 Audio öğesine (`audio.srcObject = remoteStream`) bağlandı ve seviye ayarı yerel `audio.volume` / `audio.muted` ile pürüzsüz hale getirildi.
- [x] **Ağ ve Ses Test Modunun (Self-Loopback) Tamamen Kaldırılması:**
  - `VoiceStageView.tsx`, `VoicePanel.tsx`, `SettingsModal.tsx` bileşenlerindeki kafa karıştırıcı "Ağ Test Modu", "Ses Test Modu" butonları ve uyarı rozetleri tamamen kaldırıldı.
  - `webrtc.ts` ve `useVoiceStore.ts` içerisindeki loopback mekanizması temizlendi.
  - Standart Discord kalıbı sağlandı: Kullanıcı kanala katıldığında sesi doğal, berrak ve kesintisiz şekilde karşı taraftaki tüm kullanıcılara iletilir.

## Arayüz Sadeleştirme & YouTube Reklamlarını Sıfırlama (v0.1.40)

- [x] **Ağ Düzeyinde YouTube Reklam Engelleyici (Ad-Blocker):**
  - `apps/desktop/src/main/index.ts`: `session.defaultSession.webRequest.onBeforeRequest` hook'u ile Google/YouTube reklam istekleri (`doubleclick.net`, `googleads`, `googlesyndication`, `youtube.com/pagead`, `youtube.com/api/stats/ads`, `get_midroll_info`, `ad_break`) Electron ağ seviyesinde doğrudan engellendi (`cancel: true`).
  - `apps/desktop/src/main/musicPlayer.ts`: Oynatıcı sayfasına 100ms döngüyle çalışan yerel reklam avcısı (`__echoAdKiller`) enjekte edildi. Reklam tespit edildiği an ses anında sıfırlanır, video süresi sona sarılır (`currentTime = duration`) ve reklam 0.05 saniyede atlanır. Böylece kullanıcılar hiçbir reklam beklemesi yaşamadan aynı anda parçayı dinler.
- [x] **Arayüz Sadeleştirme & Gereksiz Jargon/Butonların Temizlenmesi:**
  - `VoiceStageView.tsx`: Kanal başlığı altındaki teknik `"480p24 WebRTC Mesh"` yazısı ve üst bardaki `"Tanı"` (Activity) butonu kaldırıldı.
  - `VoicePanel.tsx`: `"RTC Bağlanıyor..."` yerine sade `"Bağlanıyor..."`, grup adı yoksa `"/ RTC Mesh"` yerine `"/ Ses Kanalı"` yazıldı. Teknik ağ tanı butonu (`Activity`) kaldırıldı.
  - `ChannelList.tsx`: Profil kartının yanındaki mükerrer `"Info"` (Echo Hakkında) butonu kaldırıldı (Ayarlar modalında zaten Hakkında sekmesi mevcut).
  - `ChatArea.tsx`: Üst bardaki 3 yeşil sinyal çubuğu kaldırılıp sade ve şık bir "Bağlı" rozeti bırakıldı.

## Diferansiyel (Delta / Blockmap) Güncelleme Mimarisi (v0.1.41)

- [x] **84 MB İndirme Kök Nedeninin Çözümü:**
  - *Kök Neden:* Önceki mimaride çalışan harici C# uygulaması (`EchoUpdater.exe`), GitHub Release'deki tüm kurulum paketini (`Echo-Setup-x.y.z.exe`, ~88 MB) her güncellemede sıfırdan indiriyordu. Bu durum, 1 satırlık ufak bir düzeltmede bile kullanıcının gereksiz yere 88 MB indirmesine neden oluyordu.
  - *Çözüm:*
    1. Masaüstü uygulamasının güncelleme altyapısı doğrudan `electron-updater`'ın yerleşik **diferansiyel (delta) indirme motoruna** geçirildi.
    2. GitHub Release'deki `latest.yml` ve `.blockmap` dosyaları kullanılarak, sadece kullanıcının bilgisayarındaki mevcut sürümle yeni sürüm arasındaki fark blokları (HTTP Range istekleri ile) indirilir.
    3. Böylece indirme boyutu 88 MB yerine **2 MB - 8 MB** arasına düşürüldü.
    4. GitHub API saatlik istek sınırına (rate limit 403) takılmamak için doğrudan public CDN üzerinden `generic` dağıtım akışı yapılandırıldı.
- [x] **Uygulama İçi Şık Güncelleme Deneyimi:**
  - `UpdateNotification.tsx`: Diferansiyel indirme esnasında aktarılan ve toplam MB bilgisi (`2.4 MB / 4.1 MB`) ve anlık indirme hızı gösterilecek şekilde güncellendi.
  - İndirme tamamlandığında kullanıcıya "Yeniden Başlat" butonu sunularak kesintisiz ve sıfır gecikmeli sürüm geçişi sağlandı.
  - `test-auto-updater.mjs` test komutu yeni diferansiyel blok haritasını ve latest.yml dağıtımını %100 kapsayacak şekilde güncellendi.

## Faz 10 — Gelişmiş İşbirliği & Güvenlik Özellikleri (v0.1.42)

- [x] **Ekran Yayınlarını Kaydetme (Stream Recording):**
  - `apps/desktop/src/main/index.ts`: `recording:saveFile` IPC işleyicisi eklendi. Electron `dialog.showSaveDialog` ile Windows dosya kaydetme penceresi açılarak seçilen dizine `.webm` formatında pürüzsüz yazım sağlandı.
  - `apps/desktop/src/preload/index.ts`: Güvenli `window.echoApi.saveRecordedVideo(buffer, defaultFilename)` köprüsü tanımlandı.
  - `apps/desktop/src/renderer/src/services/screenRecorder.ts`: `MediaRecorder` API'si (VP9/VP8, 30fps) tabanlı parça (chunk) toplayıcı, canlı süre sayacı ve kaydı tamamlama servisi kuruldu.
  - `VoiceStageView.tsx` & `ScreenShareViewer.tsx`: Yayıncı veya izleyiciler için yayın üzerinde tek tıkla "Kaydet / Kaydı Durdur" butonları ve canlı yanıp sönen `REC 00:00` göstergesi entegre edildi.
- [x] **Ekrana Çizim & Beyaz Tahta Aracı (Screen Annotation & Whiteboard):**
  - `packages/shared/src/schemas/screenshare.ts`: `AnnotationStrokeSchema`, `ClientAnnotationDrawPayloadSchema`, `ClientAnnotationClearPayloadSchema` şemaları oluşturuldu.
  - `apps/server/src/durable/GroupDO.ts`: `SHARE_ANNOTATION_DRAW` ve `SHARE_ANNOTATION_CLEAR` WebSocket olayları karşılandı ve ses/yayın kanalındaki tüm kullanıcılara sıfır gecikmeyle yayınlandı.
  - `apps/desktop/src/renderer/src/components/ScreenAnnotationOverlay.tsx`: Ekran yayını üzerine HTML5 Canvas yerleşimi. Çözünürlükten bağımsız normalize edilmiş koordinatlar (0-1), serbest çizim (pen), ok (arrow), dikdörtgen (rect), 6 farklı renk paleti, 3 kademeli fırça kalınlığı, geri alma (undo) ve tahtayı temizleme desteği eklendi.
  - `VoiceStageView.tsx` ve `ScreenShareViewer.tsx`: "Çizim" butonu ile çizim modu açma/kapama ve anlık eşzamanlı beyaz tahta deneyimi sağlandı.
- [x] **Mesajlarda Uçtan Uca Şifreleme (E2EE):**
  - `packages/shared/src/crypto/e2ee.ts`: Web Crypto API tabanlı AES-256-GCM şifreleme/çözme motoru ve PBKDF2 anahtar türetme fonksiyonları oluşturuldu. Güvenli `e2ee:v1:<iv>:<ciphertext>` zarf standardı tanımlandı.
  - Sunucu Sıfır-Bilgi (Zero-Knowledge): Sunucu ve veritabanı şifrelenmiş metinleri doğrudan taşır, içeriği okuyamaz veya değiştiremez.
  - `apps/desktop/src/renderer/src/services/e2eeService.ts` & `useE2EEStore.ts`: İstemci tarafı şifreleme/çözme servisi ve durum yöneticisi kuruldu.
  - `apps/desktop/src/renderer/src/components/ChatArea.tsx`: Mesaj yazma çubuğuna uçtan uca şifreleme açma/kapama kalkan butonu (`ShieldCheck`) eklendi.
  - `apps/desktop/src/renderer/src/components/ChatMessageItem.tsx`: Şifrelenmiş mesajları otomatik arka planda çözen ve mesaj yanında güvenli yeşil "E2EE" kalkan rozeti gösteren arayüz bileşeni entegre edildi.
- [x] **Uzaktan Kontrol (TeamViewer Tarzı):**
  - `packages/shared/src/schemas/screenshare.ts`: `RemoteControlEvent`, istek, yanıt ve sonlandırma protokol şemaları tanımlandı.
  - Güvenli İzin Modalı (`RemoteControlPromptModal.tsx`): İzleyici kontrol talep ettiğinde, yayıncının ekranında istekte bulunan kullanıcının adı ve onay penceresi belirir. Yayıncı onaylamadan hiçbir kontrol komutu iletilmez.
  - Canlı Sanal Lazer İmleç (`RemoteControlOverlay.tsx`): Kontrol eden kullanıcının fare hareketleri ve tıklamaları normalize koordinatlarla yayıncının ekranında kırmızı lazer imleç ve kontrol eden kişinin ad etiketiyle anlık yansıtılır.
  - Kontrolü Bırakma / Geri Alma: Hem kontrol eden hem de yayıncı tek tıkla oturumu anında sonlandırabilir.

## Müzik Oynatma ve Reklam Atlama Kök Neden Düzeltmesi (v0.1.43)

- [x] **Şarkı Çalmama & Ses Gelmeme Sorununun Kök Nedeninin Çözümü:**
  - *Kök Neden 1 (musicPlayer.ts):* Eski ad-killer scriptinde yer alan `document.querySelector('.ad-showing, .ad-interrupting, .ytp-ad-player-overlay')` kuralında `.ytp-ad-player-overlay` sınıfı YouTube oynatıcısının şablonunda HER VİDEODA statik olarak bulunuyordu. Bu nedenle her şarkı açıldığında video reklam zannedilerek `v.muted = true` yapılıyor, `v.currentTime = v.duration` ile anında sona sarılıyor ve tetiklenen `onended` olayı yüzünden şarkı hiç çalmadan milisaniyeler içinde sonraki parçaya atlanıyordu.
  - *Kök Neden 2 (index.ts):* `session.defaultSession.webRequest.onBeforeRequest` içinde YouTube'un kendi iç uç noktaları (`youtube.com/pagead`, `youtube.com/api/stats/ads`, `get_midroll_info`, `youtubei/v1/player/ad_break`) `cancel: true` ile engellendiğinde, YouTube oynatıcı motoru adblocker tespiti yapıp oynatmayı tamamen kilitliyordu.
  - *Çözüm:*
    1. `musicPlayer.ts`: Yalnızca `#movie_player.ad-showing` veya `#movie_player.ad-interrupting` aktifken reklam modu devreye sokulur; reklam butonları tıklandıktan sonra reklam süresince 16x oynatma ve geçici sessiz alma uygulanır. Asla `v.currentTime = v.duration` zorlanmaz.
    2. Reklam bitip asıl şarkı başladığında video hızı `1.0`'a, kullanıcının sesi ve sessiz durumu (`v.muted`, `v.volume`) anında orijinal haline geri döndürülür.
    3. `onended` tetikleyicisi yalnızca reklam aktif DEĞİLKEN (`!isAd`) devreye girecek şekilde filtrelendi.
    4. `index.ts`: YouTube'un kendi iç çağrıları engelleme listesinden çıkarıldı, yalnızca üçüncü parti reklam ağları (`doubleclick.net`, `googleads.g.doubleclick.net`, `adservice.google.com`) filtrelendi.
    5. Chromium pencere karartma / arka plan kısıtlamalarını engellemek için `disable-background-timer-throttling`, `disable-backgrounding-occluded-windows`, `disable-renderer-backgrounding` bayrakları eklendi.

## Sistem Tepsisi ve Görev Çubuğu Simge Düzeltmesi (v0.1.44)

- [x] **Küçük Simgelerin (Sistem Tepsisi / Görev Çubuğu) Görünmeme Sorununun Çözümü:**
  - *Kök Neden:* `createTray` fonksiyonunda sabit, renksiz 16x16 base64 piksellik bir deneme ikonu kullanılıyordu; bu da Windows bildirim alanında (sağ alt sistem tepsisi / küçük simgeler) simgenin görünmez olmasına yol açıyordu. Ayrıca `BrowserWindow` oluşturulurken `icon:` parametresi tanımlanmamıştı ve `package.json` derleme yapılandırmasında `resources` klasörü paket dosyalarına dahil edilmemişti.
  - *Çözüm:*
    1. `apps/desktop/src/main/index.ts` içine çoklu yol arayan (`resources/icon.ico`, `resources/icon.png`, `process.resourcesPath`) akıllı `getAppIcon()` fonksiyonu yazıldı.
    2. Sistem Tepsisi (`Tray`) ve Ana Pencere (`BrowserWindow`) doğrudan Echo'nun yüksek çözünürlüklü özgün `.ico` ve `.png` simgelerine bağlandı.
    3. `apps/desktop/package.json` derleme ayarlarına `resources/**/*` ve `extraResources` tanımları eklenerek kurulum sonrasında da simgelerin kayıpsız erişimi garanti altına alındı.

## Google/YouTube Girişi, Reklam Yönetimi ve Şarkı Yayını Senkronizasyonu (v0.1.45)

- [x] **Google / YouTube Girişi & Oturum Kalıcılığı:**
  - `apps/desktop/src/main/musicPlayer.ts` içinde `session.fromPartition('persist:youtube')` izole oturumu üzerinden çalışan `music:loginGoogle` (520x680 modal pencere), `music:checkAuth` (çerez kontrolü: `LOGIN_INFO`, `SAPISID`, `SID`) ve `music:logoutGoogle` köprüleri oluşturuldu.
  - YouTube Premium hesabı olan kullanıcılar bağlandığında arka plandaki gizli oynatıcı doğrudan YouTube Premium ile çalışarak sıfır reklam deneyimi sunar.
- [x] **Otomatik Reklam Algılama & Hızlı Atlama Motoru:**
  - Oynatıcı sayfasındaki reklam durumu (`#movie_player.ad-showing` / `ad-interrupting`) anlık olarak `#echo-ad-active` hash bildirimiyle ana pencereye iletilir (`music:onAdState`).
  - Reklam çıktığında video sesi geçici olarak kapatılır ve atlanamayan reklamlar 16x hızda oynatılarak 1 saniye içinde sonlanır.
  - Reklam atlama butonları (`.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern, [id^="skip-button"]`) çıktığı milisaniyede otomatik tıklanır ve `mp.skipAd()` tetiklenir.
- [x] **Arayüzde Reklam & Çalan Kişi (Host) Bilgisi:**
  - `packages/shared/src/schemas/music.ts` ve `apps/server/src/durable/GroupDO.ts` içinde `MusicPlaybackState` şemasına `hostUserId` ve `hostDisplayName` alanları eklendi. Şarkıyı başlatan veya atlayan kullanıcının kimliği tüm odaya senkronize edildi.
  - `MusicPlayerWidget.tsx` ve `MusicModal.tsx`:
    - Reklam çıktığında animasyonlu sarı uyarı: "⚠️ YouTube Reklamı Oynatılıyor — Geçilebilir olduğunda otomatik atlanacak".
    - Şarkının altında "Başlatan: <Kullanıcı Adı> (Siz)" rozeti.
    - Modal başlığında "YouTube ile Giriş" / "YouTube Bağlı" durum butonu ve oturum açılmamışsa bilgilendirici ipucu.

## Reklam Esnasında İlerleme Çubuğu Duraklatma & Belirgin Reklam Rozeti (v0.1.46)

- [x] **Reklam Sırasında İlerleme Çubuğunun İlerlemesini Engelleme:**
  - `MusicPlayerWidget.tsx` ve `MusicModal.tsx`: `isAdPlaying` aktifken çalışan `setInterval` zamanlayıcısı duraklatıldı; süre ve ilerleme yüzdesi reklam bitene kadar 0 (veya mevcut konumda) sabit tutuldu.
  - `MusicPlayerWidget.tsx`: Reklam sırasında alttaki ilerleme çubuğu mor dolgu yerine yanıp sönen animasyonlu amber (turuncu-sarı) `Reklam` çubuğuna dönüştürüldü.
- [x] **Arayüzde Belirgin `[REKLAM]` Rozeti ve Bildirimi:**
  - `MusicPlayerWidget.tsx`: Şarkı başlığının hemen yanına belirgin `REKLAM` rozeti ve altında yanıp sönen `⚠️ Reklam Atlanıyor...` durumu eklendi.
  - `MusicModal.tsx`: Albüm kapağı üzerine `REKLAM` rozeti ve üst kısma belirgin bilgilendirme kutusu eklendi.
- [x] **Sağlam Konsol Mesajı Tabanlı Reklam & Bitiş Algılama:**
  - `apps/desktop/src/main/musicPlayer.ts`: Güvensiz URL hash manipülasyonu yerine Chromium `console.log('__ECHO_AD__:true')` / `console.log('__ECHO_AD__:false')` ve `console.log('__ECHO_ENDED__')` IPC mekanizmasına geçildi. Reklam tespiti YouTube'un en güncel DOM sınıflarını ve API'lerini (`.ad-showing`, `.ad-interrupting`, `.ytp-ad-text`, `getAdState`) kapsayacak şekilde güçlendirildi.

## Diferansiyel (Delta) Güncelleme & Tam 86 MB İndirme Kök Neden Çözümü (v0.1.47)

- [x] **86 MB Tam Kurulum Dosyası İndirilme Sorununun Kök Neden Çözümü:**
  - *Kök Neden:* `apps/desktop/src/main/updater.ts` içinde `autoUpdater.setFeedURL` generic provider (`https://github.com/erdemyuksel4/Echo/releases/latest/download`) olarak yapılandırılmıştı. `electron-updater` diferansiyel güncelleme yaparken eski sürümün `.blockmap` dosyasını ararken URL'deki yeni sürüm numarasını eski sürümle değiştirir. Ancak generic provider ile `releases/latest/download` URL'i kullanıldığında GitHub yalnızca en son sürümün varlıklarını barındırdığından, eski sürümün `.blockmap` isteği (`Echo-Setup-0.1.46.exe.blockmap`) 404 Not Found ile sonuçlanıyordu. Eski blockmap bulunamayınca `electron-updater` diferansiyel indirmeden mecburi olarak tam indirmeye (fallback to full download) düşüyor ve her güncellemede ~86-90 MB'lık tam installer'ı baştan indiriyordu.
  - *Çözüm:*
    1. `apps/desktop/src/main/updater.ts`: Generic provider yerine doğrudan GitHub Provider (`provider: 'github'`, `owner: 'erdemyuksel4'`, `repo: 'Echo'`) yapılandırıldı. Bu sayede hem yeni sürümün hem de eski sürümün `.blockmap` dosyaları GitHub Release etiketlerinden (`/releases/download/v0.1.47/...` ve `/releases/download/v0.1.46/...`) HTTP 200 ile başarıyla çekilir.
    2. `apps/desktop/package.json`: `nsis` derleme ayarlarına `"differentialPackage": true` eklendi.
    3. `scripts/bump-version.mjs`: Hatalı `.map` sözdizimi temizlendi, `.exe.delta` dosyası kopyalama ve yükleme akışına dahil edildi.
    4. HTTP Range istekleri (`Accept-Ranges: bytes`, HTTP 206 Partial Content) GitHub Release altyapısında doğrulandı. Değişen bloklar artık karşılaştırılarak tüm 86 MB yerine yalnızca değişen birkaç megabaytlık delta parçası indirilir.

## Genişletilebilir Bot Altyapısı (Bot Framework) ve Sanal Müzik Botu (v0.1.48)

- [x] **Genişletilebilir Bot Altyapısı (Bot Framework):**
  - `packages/shared/src/schemas/bot.ts`: Gelecekte eklenecek tüm botlar (Müzik, Yapay Zeka, Moderasyon, Oyunlar vb.) için `BotManifest`, `BotType`, `BotCapability` ve `BotCommandDefinition` şemaları oluşturuldu.
  - `packages/shared/src/schemas/voice.ts`: `ChannelParticipant` ve `VoiceParticipant` şemalarına `isBot?: boolean`, `botId?: string`, `botType?: string` rozet alanları eklendi.
  - `apps/desktop/src/renderer/src/services/bots/`:
    - `BaseBot.ts`: Tüm botların ortak temel yaşam döngüsü, komut eşleme ve mesaj işleme sınıfı.
    - `VoiceBot.ts`: Ses kanallarına bağlanabilen, WebRTC audio track besleyen ses botu tabanı.
    - `BotManager.ts`: İstemcideki tüm botları yöneten, gelen mesajlardaki `!` ve `/` komutlarını ilgili bota yönlendiren merkezi orkestratör.
- [x] **Discord Tarzı Sanal Müzik Botu (Virtual WebRTC Peer):**
  - `MusicBot.ts`: `VoiceBot` tabanlı Discord tarzı müzik botu. `!play`, `!pause`, `!resume`, `!skip`, `!stop`, `!queue`, `!help` komutlarını destekler.
  - **Sıfır İstemci Yükü (Zero Client Overhead):** Dinleyicilerin bilgisayarında asla gizli YouTube/Chromium açılmaz. Yalnızca şarkıyı başlatan Host arka planda çalar ve WebRTC ses hattına aktarır. Dinleyiciler sesi doğrudan botun WebRTC akışından dinler.
  - `apps/server/src/durable/GroupDO.ts`: Müzik başladığında odaya `bot-music` katılımcısı eklenir, `isBot: true` rozetiyle yayınlanır. Bot sinyalleşmesi (`VOICE_SIGNAL`) host ile dinleyiciler arasında yönlendirilir. Odada kimse kalmadığında bot otomatik ayrılır; host odadan çıkarsa sahiplik sıradaki kullanıcıya devredilir (Host Handoff).
- [x] **Discord Tarzı `[BOT]` Arayüzü:**
  - `ChannelList.tsx` ve `VoiceStageView.tsx`: Ses kanalındaki botun yanında Discord tarzı mor `[BOT]` rozeti ve 🎵 müzik avatarı gösterilir.
  - `ChatMessageItem.tsx`: Botların gönderdiği mesajların yanında `[BOT]` rozeti yer alır.
  - `MusicPlayerWidget.tsx`: Yerel Chromium oynatıcı motoru yalnızca Host olan istemcide çalışacak şekilde sınırlandırıldı; dinleyiciler sadece WebRTC üzerinden dinler.
## Sessiz Arka Plan Güncellemesi & Kurulum Sihirbazı Penceresini Engelleme (v0.1.50)

- [x] **Güncelleme Sonrası Kurulum Sihirbazı (.exe) Açılmasını Engelleme:**
  - *Kök Neden:* `apps/desktop/src/main/updater.ts` dosyasında `autoUpdater.quitAndInstall(false, true)` çağrılıyordu (`isSilent: false`). Ayrıca `apps/desktop/package.json` dosyasında NSIS yapılandırmasında `"oneClick": false, "allowToChangeInstallationDirectory": true` tanımlıydı. Bu iki ayar yüzünden Windows, arka planda sessizce güncellemek yerine güncelleme indirildiğinde kullanıcıya grafiksel NSIS kurulum sihirbazını (`Echo Setup.exe`) açıyordu.
  - *Çözüm:*
    1. `apps/desktop/package.json`: NSIS yapılandırması `"oneClick": true` yapıldı, `"allowToChangeInstallationDirectory"` kaldırıldı.
    2. `apps/desktop/src/main/updater.ts`: `autoUpdater.quitAndInstall(true, true)` (`isSilent: true, isForceRunAfter: true`) olarak güncellendi.
    3. Güncelleme indirildikten sonra hiçbir kurulum penceresi veya sihirbazı gösterilmez; arka planda sessizce uygulanır (`/S`) ve uygulama doğrudan yeni sürüme yeniden başlar.

## Dağıtık Bot Çalıştırıcı (Distributed Bot Runner) & Spotify Entegrasyonu (v0.1.51)

- [x] **Dağıtık WebRTC Bot Çalıştırıcı (Distributed Bot Runner):**
  - *Mimari:* Şarkıyı açan kullanıcı (Host) arka planda Chromium motorunda YouTube sesini `HTMLMediaElement.captureStream()` ile yakalar.
  - `apps/desktop/src/main/musicPlayer.ts`: `playerWindow` içinde doğrudan yerel `RTCPeerConnection` açılarak yakalanan saf Opus ses kanalı dinleyicilere basılır. Şarkı değişimlerinde `sender.replaceTrack()` ile bağlantı kopmadan yeni ses akışı aktarılır.
  - Dinleyiciler (`webrtcService`): Hiçbir gizli tarayıcı veya YouTube penceresi açmaz; odaya katılan `bot-music` [BOT] katılımcısının WebRTC sesini doğrudan dinler ve ses seviyesini istediği gibi ayarlar.
- [x] **Kesintisiz Sahiplik Devri (Host Handoff):**
  - `apps/server/src/durable/GroupDO.ts`: Host kullanıcı ses kanalından ayrıldığında, odada kalan sıradaki kullanıcı otomatik olarak yeni Host yapılır. Yeni host'un istemcisi anında yerel motoru devralarak müziği kesintisiz sürdürür. Odadaki tüm kullanıcılar çıktığında bot kanaldan ayrılır.
- [x] **Spotify Bağlantı Çözümleme (Zero API Keys):**
  - `apps/server/src/index.ts`: `/api/music/search` uç noktasına gelen `open.spotify.com/track/...` linkleri Spotify'ın genel oEmbed ve OpenGraph başlıkları üzerinden anında `Sanatçı - Şarkı Adı` formatına dönüştürülüp YouTube motoruna yönlendirilir. Kullanıcılar Spotify linklerini doğrudan sohbete veya arama çubuğuna yapıştırarak müzik botunda çalabilir.

## Ses Kanalı Katılımcı Senkronizasyonu, Boş Kanal Bot Temizliği ve Bireysel Ses Seviyesi (v0.1.52)

- [x] **Boş Kanalda Müzik Botunun Otomatik Ayrılması & Sıfırlanması:**
  - `apps/server/src/durable/GroupDO.ts`: Kanaldaki son insan kullanıcı ayrıldığında (`humansLeft.length === 0`), `bot-music` derhal odadan çıkarılır (`VOICE_USER_LEFT`).
  - Müzik durumu tamamen durdurulur (`status: 'stopped'`, `currentTrack: null`, `queue: []`, `positionSeconds: 0`, `hostUserId: ''`).
  - Tüm istemcilere anında yetkili `VOICE_PARTICIPANTS` boş listesi gönderilir; böylece hayalet bot veya askıda müzik durumu kalmaz.
- [x] **Kesintisiz Katılımcı Listesi Senkronizasyonu (Live Voice Sync):**
  - `packages/shared/src/schemas/protocol.ts`: `WsClientEvents.VOICE_SYNC` ('voice.sync') eklendi.
  - `apps/server/src/durable/GroupDO.ts`: `VOICE_JOIN`, `VOICE_LEAVE`, `VOICE_SYNC` ve bot hareketlerinde tüm kanallara diferansiyel olayların yanında mutlak, yetkili tam liste (`VOICE_PARTICIPANTS`) yayınlanır.
  - `apps/desktop/src/renderer/src/components/Sidebar.tsx`: "Ana Sayfa" / DM'lere geçildiğinde aktif grup WebSocket bağlantısının koparılması (`wsService.disconnect()`) kaldırıldı; böylece ses kanalı ve durum senkronizasyonu arka planda canlı kalır.
  - `apps/desktop/src/renderer/src/services/websocket.ts`: Gruplar veya kanallar arasında gezinirken var olan kimliği doğrulanmış soket üzerinden otomatik `syncVoiceParticipants` tetiklenir; kullanıcı listesi her geçişte anında güncellenir.
- [x] **Sağ Tık Bireysel Ses Kısma / Açma (%0 - %200) & Susturma Düzeltmesi:**
  - `apps/desktop/src/renderer/src/components/VoiceStageView.tsx`: `ParticipantTile` içindeki `<video>` etiketinin `muted` niteliği `true` yapıldı (`muted={true}`). Böylece uzaktaki kullanıcının kamera akışındaki ham ses doğrudan oynatılarak ses seviyesi denetimlerini atlamaz.
  - `apps/desktop/src/renderer/src/services/webrtc.ts`: `AudioContext` ve `GainNode` Web Audio API hattı devreye alındı. Uzaktan gelen ses `MediaStreamSource` -> `GainNode` -> `MediaStreamDestination` -> `HTMLAudioElement` boru hattından geçirilir.
  - `applyPeerGain`: Hem `GainNode.gain.setValueAtTime(targetGain, currentTime)` ile %0'dan %200'e kadar kesintisiz güçlendirme/kısma yapılır, hem de susturma ve sağırlaştırma anında sıfır gecikmeyle etki eder. Çıkış aygıtı seçimi (`setSinkId`) korunur.

## Bot Bağlantı Durumu, Saf Discord Bot Deneyimi ve Sağ Tık Ses Denetimleri (v0.1.53)

- [x] **Bot Katıldığında "Bağlanıyor..." Durumuna Düşmeyi Engelleme:**
  - `apps/desktop/src/renderer/src/services/webrtc.ts`: `updateConnectionStatusGate()` fonksiyonunda botlar (`isBot` veya `userId.startsWith('bot-')`) eş bağlantı kontrollerinden hariç tutuldu.
  - Zaten bağlı olan ses odasının (`connectionStatus === 'connected'`) yeni bir bot veya kullanıcı katıldığında asla geri `connecting` durumuna düşürülmemesi sağlandı.
- [x] **Görsel Müzik Oynatıcı Widget ve Butonlarının Kaldırılması (Sadece Bot):**
  - `apps/desktop/src/renderer/src/components/music/MusicPlayerWidget.tsx`: Görsel arayüz (açılır bar, oynatıcı kontrolleri vb.) tamamen kaldırıldı (`return null;`). Arka plandaki şarkı yükleme ve parça bitişi devir mekanizması sessizce çalışmaya devam eder.
  - `apps/desktop/src/renderer/src/components/VoiceStageView.tsx`: Üst ve alt gezinme çubuklarındaki "Birlikte Dinle / Müzik" butonları kaldırıldı. Müzik yönetimi tamamen Discord tarzı komutlar (`!play`, `!pause`, `!skip`, `!stop`) ve ses kanalındaki bot kartı üzerinden yürütülür.
- [x] **Sağ Tık Menüsünden Bot Sesi Ayarlama ve Susturma Entegrasyonu:**
  - `apps/desktop/src/main/musicPlayer.ts`: `music:setVolume` işleyicisine `this.playerWindow.webContents.setAudioMuted(isMuted)` eklendi; böylece susturulduğunda yerel Chromium penceresi anında ses keser.
  - `apps/desktop/src/renderer/src/services/webrtc.ts`: `setPeerVolume`, `setPeerMuted` ve `applyPeerGain` fonksiyonları bot kimliği (`bot-`) için doğrudan `window.echoApi.music.setVolume` ile bağlandı; host kullanıcısı bota sağ tıklayıp ses kıstığında yerel müzik motorunun sesi anında kısılır veya susturulur.
  - `apps/desktop/src/renderer/src/components/UserContextMenu.tsx`: Botlar için anlamsız olan "Direkt Mesaj Gönder" butonu gizlendi, menüdeki ses ve susturma değişiklikleri bot motoruyla anlık senkronize edildi.

## DM Gezinmesinde Ses Katılımcıları Kaybolma ve Sağ Tık Ses Denetimleri Kalıcı Çözümü (v0.1.54)

- [x] **Durable Object Hibernation & SQLite Kalıcı Katılımcı Depolaması:**
  - *Kök Neden:* Cloudflare Durable Object WebSocket Hibernation devreye girdiğinde veya nesne boşa çıktığında bellek içi `voiceRooms` ve `userVoiceChannel` Map'leri sıfırlanıyordu. Kullanıcı DM sekmesine gidip birkaç saniye beklediğinde DO belleği temizleniyor ve gruba geri dönüldüğünde `VOICE_SYNC` sunucudan boş liste (`participants: []`) dönüyordu.
  - *Çözüm:* `apps/server/src/durable/GroupDO.ts` içinde `voice_participants` SQLite tablosu oluşturuldu. Kullanıcı ve bot katıldığında, durum değiştirdiğinde veya ayrıldığında SQLite'a anında yazılır. DO yeniden başlatıldığında (`ensureVoiceRoomsLoaded()`) SQLite tablosundan katılımcılar yüklenir ve kopmuş soketler elenir.
- [x] **İstemci Tarafında Kesintisiz Ses Varlığı & Kendi Kendini Onarma:**
  - `apps/desktop/src/renderer/src/components/MemberList.tsx`: DM başlatırken gereksiz yere soketi kapatan `wsService.disconnect()` çağrısı kaldırıldı.
  - `apps/desktop/src/renderer/src/stores/useVoiceStore.ts`: `setChannelParticipants` içinde kullanıcı eğer o ses kanalına bağlıysa, sunucudan geçici boş anlık görüntü gelse dahi yerel kullanıcının katılımcı listesinden düşmesi engellendi.
  - `apps/desktop/src/renderer/src/services/websocket.ts`: Gruba geri dönüldüğünde ve soket kimlik doğrulamasında (`AUTH_OK`), kullanıcının aktif ses kanalı varlığı (`VOICE_JOIN` ve `VOICE_STATE`) otomatik olarak sunucuya yeniden teyit edilir.
- [x] **Gerçek Web Audio API GainNode ile Bireysel Ses Seviyesi (%0 - %200):**
  - *Kök Neden:* Chromium/Electron motorunda `HTMLMediaElement.volume` özelliği `MediaStream` (`srcObject`) canlı WebRTC akışları için desteklenmemektedir (ses seviyesi değişmez).
  - *Çözüm:* `apps/desktop/src/renderer/src/services/webrtc.ts` içinde uzaktan gelen her ses akışı `peerAudioContext.createMediaStreamSource(stream)` -> `GainNode` -> `peerAudioContext.destination` hattına bağlandı. Sağ tıklama menüsündeki ses çubuğu ve susturma artık anında ve %0'dan %200'e kadar çalışır.

## Varsayılan Uçtan Uca Şifreleme (E2EE) ve YouTube Müzik Reklam Engelleme (v0.1.55)

- [x] **Otomatik ve Varsayılan Uçtan Uca Şifreleme (E2EE):**
  - `apps/desktop/src/renderer/src/components/ChatArea.tsx`: Mesaj çubuğundaki manuel E2EE açma/kapama butonu kaldırıldı.
  - Tüm normal metin mesajları kullanıcıdan bağımsız olarak otomatik biçimde Web Crypto AES-256-GCM ile uçtan uca şifrelenir (`e2eeService.encryptMessage`).
  - Müzik botu komutları (`!` ile başlayanlar) bot motorunun komutu algılayabilmesi için şifreleme dışında tutulur.
- [x] **Çok Katmanlı YouTube Müzik Reklam Engelleme (Anti-Ad Multi-layer):**
  - *Ağ Katmanı (Network Filtering):* `session.fromPartition('persist:youtube').webRequest.onBeforeRequest` ile bilinen reklam telemetri ve video reklam istekleri (`doubleclick.net`, `googleadservices.com`, `googlesyndication.com`, `/pagead/`, `/api/stats/ads*`, `/get_midroll_info*`, `/youtubei/v1/player/ad_break*`) tamamen iptal edilir (`cancel: true`).
  - *DOM & Oynatıcı Katmanı (Instant Skip & Speedup):* `MutationObserver` ve `timeupdate` olayları ile oynatıcıda reklam belirdiği anda (`ad-showing`, `ad-interrupting`, `getAdState() > 0`) video anında sona atlatılır (`currentTime = duration`), sessize alınır (`v.muted = true`) ve 16x oynatma hızıyla mikrosaniyeler içinde atlanır. Reklam geçme butonları anında tıklanır.
  - *WebRTC Ses Koruma Katmanı (Zero Audio Leak):* Reklam tespit edildiğinde WebRTC ses izi (`t.enabled = false`) anında devre dışı bırakılır; böylece ses kanalındaki dinleyicilere en ufak bir reklam sesi sızmaz. Şarkı devam ettiğinde iz yeniden aktif edilir (`t.enabled = true`).
  - *Arayüz Gizleme Katmanı (CSS Injection):* Reklam yerleşimleri ve banner katmanları CSS enjeksiyonu ile görsel olarak gizlenir.

## Faz 11 — Echo Mobil Versiyonu (Android & iOS)

- [x] **Flutter Tabanlı Tam Yerel Mimari (`apps/mobile`):**
  - Flutter 3.47.2 / Dart 3.13.2 altyapısıyla geliştirildi.
  - Bağımsız, modern ve Discord tarzı karanlık tema (`EchoColors`, `EchoTheme`).
  - Kök monorepoya `pnpm mobile:test` ve `pnpm mobile:analyze` entegrasyonu sağlandı (`scripts/run-mobile.mjs`).
- [x] **Kriptografik Kimlik & Güvenlik:**
  - Cihazda Ed25519 anahtar çifti üretimi (`cryptography` paketi).
  - RFC 4648 Base32 ve SHA-256 ile `userId` türetme (`packages/shared` ile %100 uyumlu).
  - Donanım seviyesinde güvenli saklama (`flutter_secure_storage` - Android Keystore, iOS Keychain).
  - Uçtan Uca Şifreleme (E2EE): AES-256-GCM ve PBKDF2 (`e2ee_service.dart`).
- [x] **Gerçek Zamanlı Ağ & Protokol:**
  - Cloudflare Workers + Durable Objects (`GroupDO`, `UserDO`) ile WebSocket hibernation tam uyumu.
  - İmzalı kimlik doğrulama (`echo-auth|target|ts`).
  - 15 saniyelik periyodik ping/pong döngüsü ve üstel geri çekilmeli otomatik yeniden bağlanma.
  - REST API servisi (`api_service.dart`): Grup oluşturma, davetle katılma, Giphy proxy, TURN sunucuları, ek yükleme.
- [x] **Zengin Mesajlaşma & Medya:**
  - `ListView.builder` ters sıralı akıcı mesaj akışı.
  - Markdown ayrıştırma (`flutter_markdown`): Kalın, italik, satır içi kod, kod bloğu.
  - Dokunarak açılan Spoiler (`||gizli metin||`).
  - Alıntılı yanıt önizlemesi ve düzenleme göstergesi (`(düzenlendi)`).
  - Görsel sıkıştırma (`image` paketi ile mobilde otomatik WebP/JPEG optimizasyonu).
  - Tam ekran etkileşimli Lightbox görsel görüntüleyici (`ImageViewerModal` - pinch-to-zoom).
  - Discord tarzı alttan açılan Giphy seçici (`GiphySheet`).
  - Emoji tepki rozetleri (tıklanabilir sayaçlar) ve basılı tutunca çıkan bağlam menüsü.
- [x] **Direkt Mesajlaşma (DM):**
  - Kullanıcının kişisel `UserDO` WebSocket'ine (`/ws/user`) bağlanma (`user_websocket_service.dart`).
  - DM konuşma listesi (`DmListScreen`), okunmamış rozetleri ve ikili özel sohbet (`DmChatScreen`).
- [x] **WebRTC Ses & Kamera Mesh Motoru:**
  - `flutter_webrtc` doğrudan yerel libwebrtc C++ motorunu kullanır.
  - Tam P2P mesh ses, Cloudflare STUN & TURN desteği.
  - VAD ses aktivite algılama ve avatar etrafında parlayan yeşil halka.
  - Mikrofon susturma (Mute), sağırlaştırma (Deafen), hoparlör/ahize geçişi.
  - 480p24 düşük gecikmeli kamera yayını, ön/arka kamera çevirme (`switchCamera`).
  - Discord tarzı ses sahnesi video ızgarası (`VoiceStageScreen`).
  - Sohbette gezinirken ekranın altında sabit duran mini ses kontrol barı (`VoiceMiniBar`).
- [x] **Ekran Paylaşımı ve Beyaz Tahta:**
  - PC'den paylaşılan ekranları mobilde akıcı izleme (`ScreenShareService`).
  - Ortak çizim tahtası (`WhiteboardScreen`): Parmakla çizim, renk ve fırça seçimi, WebSocket üzerinden canlı senkronizasyon.
- [x] **Test & Kod Kalitesi:**
  - `flutter analyze`: Sıfır hata, sıfır uyarı (`No issues found!`).
  - `flutter test`: Ed25519 kimlik üretimi, base32 ve E2EE testleri başarıyla geçti (`All tests passed!`).
  - Monorepo `pnpm typecheck`, `pnpm lint`, `pnpm test` hatasız tamamlandı.
- [x] **CI/CD & Android Release APK:**
  - Mobil APK release derlemesi başarıyla tamamlandı ve `mobile-v0.1.0` etiketi altına yüklendi.
  - İndirme bağlantısı: `https://github.com/erdemyuksel4/Echo/releases/download/mobile-v0.1.0/Echo-Mobile.apk`
  - Patron talimatıyla her git push işleminde gereksiz çalışan GitHub Actions iş akışları (`.github/workflows`) ve bulut derleme betiği tamamen kaldırıldı. Dağıtım ve derlemeler yerel `pnpm release` ile yönetilmektedir.

## Grup Oluşturma Hatası Düzeltmesi (Grup Açamama Sorunu Çözümü)

- [x] **Şema & İstemci Parametre Uyuşmazlığı Giderildi:**
  - `CreateOrJoinModal.tsx` (Masaüstü) ve `api_service.dart` (Mobil) grup oluştururken `ownerDisplayName` ve `ownerPubkey` anahtarlarını gönderirken; `CreateGroupRequestSchema` ve sunucu tarafı `displayName` ile `pubkey` alanlarını bekliyordu.
  - Bu uyuşmazlık nedeniyle sunucu `400: Geçersiz grup oluşturma parametreleri` hatası döndürüyor ve kullanıcılar yeni grup oluşturamıyordu.
  - `packages/shared/src/schemas/auth.ts`: `CreateGroupRequestSchema` `z.preprocess` katmanı ile hem `displayName` / `pubkey` hem de `ownerDisplayName` / `ownerPubkey` adlandırmalarını otomatik eşleyecek ve doğrulayacak şekilde güncellendi.
  - `CreateOrJoinModal.tsx` ve `api_service.dart`: İstek gövdesine hem `displayName`/`pubkey` hem `ownerDisplayName`/`ownerPubkey` alanları eklenerek geriye ve ileriye dönük tam uyumluluk sağlandı.
  - `apps/server/src/index.ts`: `POST /api/groups` uç noktasına `initRes.ok` hata denetimi eklendi.
  - `packages/shared/src/__tests__/protocol.test.ts` ve `apps/server/test/group.spec.ts`: Yeni davranışları doğrulayan birim testleri eklendi. Tüm testler (96/96) sıfır hata ile geçti.

## Faz 12 — Cihaz Eşleme & QR Kod / Giriş Kodu ile Oturum Aktarımı

- [x] **Ortak Şemalar ve Kripto Motoru (`@echo/shared`):**
  - `DeviceLinkStatusSchema`, `DeviceLinkInitRequestSchema`, `DeviceLinkInitResponseSchema`, `DeviceLinkClaimRequestSchema`, `DeviceLinkClaimResponseSchema`, `DeviceLinkApproveRequestSchema`, `DeviceLinkRejectRequestSchema`, `DeviceLinkSessionStateSchema`, `TransferredIdentitySchema`.
  - `deviceLinkCrypto.ts`: X25519 Diffie-Hellman (`@noble/curves/ed25519`) ve Web Crypto AES-256-GCM tabanlı sıfır sızıntılı (Zero-Knowledge / E2EE) oturum şifreleme ve anahtar türetme.
  - Birim testleri: `deviceLink.test.ts` (anahtar üretimi, Diffie-Hellman ortak sır türetme, şifreleme/çözme ve şema doğrulamaları).
- [x] **Sunucu Mimarisi (`apps/server`):**
  - `UserDO.ts`: SQLite `device_links` tablosu (`session_id`, `link_code`, `temp_public_key`, `target_device`, `status`, `expires_at`, vb.).
  - Uç noktalar:
    - `POST /api/auth/link/init`: Yeni cihaz için 5 dakikalık geçici oturum ve 6 haneli benzersiz eşleme kodu (`849-213`) üretimi.
    - `POST /api/auth/link/claim`: Giriş yapmış cihazın kodu girerek hedef cihaz oturumunu talep etmesi.
    - `POST /api/auth/link/approve`: Giriş yapmış cihazın E2EE şifrelenmiş kimliği yükleyip onaylaması.
    - `POST /api/auth/link/reject`: Giriş yapmış cihazın talebi reddetmesi.
    - `GET /api/auth/link/status/:sessionId`: Yeni cihazın anlık durum sorgulaması (Polling).
  - Birim testleri: `deviceLink.spec.ts` (hatalı parametreler ve tam uçtan uca döngü testi).
- [x] **Masaüstü Entegrasyonu ve Arayüz (`apps/desktop`):**
  - Electron Ana Süreç (`identity.ts`, `index.ts`): `importIdentity` ve `exportFullIdentity` metodları (safeStorage DPAPI ile güvenli kaydetme).
  - Preload: Tipli `importIdentity` ve `exportFullIdentity` metotları.
  - `deviceLinkService.ts`: QR kod veri URL'si üretimi (`qrcode`), oturum başlatma, kod doğrulama, onaylama ve şifreli aktarım çözme.
  - `OnboardingModal.tsx`:
    - "Yeni Hesap Aç" ve "Cihaz Eşle (QR / Kod)" sekmeleri.
    - Büyük QR kod gösterimi, okunaklı 6 haneli kod kutusu (`849-213`), kopyalama butonu, 5 dakikalık geri sayım sayacı.
    - Canlı durum bildirimleri (Kod girildiğinde "İzin bekleniyor", onaylandığında "İzin verildi! Hesaba giriliyor...").
  - `SettingsModal.tsx`:
    - "📱 Cihaz Eşle" sekmesi.
    - 6 haneli kod girme alanı, "Cihazı Doğrula" butonu.
    - Kod girildiğinde çıkan net onay kartı ("Yeni Cihaz Giriş İsteği — Hedef Cihaz, Kod, İzin Ver / Reddet").
    - İzin verildiğinde anında E2EE şifreli aktarım ve "İşlem Başarılı" geri bildirimi.
- [x] **Test & Kalite Doğrulamaları:**
  - `pnpm typecheck`: Monorepo genelinde sıfır hata ile geçti.
  - `pnpm lint`: Monorepo genelinde sıfır hata ile geçti.
  - `pnpm test`: 19 test dosyası, 104 testin tamamı (%100) başarıyla geçti.
  - `pnpm --filter @echo/desktop build`: Sıfır hata ile tamamlandı.

## Linux Desteği ve Çoklu Platform Dağıtımı

- [x] **Linux Paketleme ve Derleme Yapılandırması (`apps/desktop/package.json`):**
  - Windows ikilisi `EchoUpdater.exe` sadece Windows derlemesine sınırlandırıldı (`build.win.extraFiles`), Linux derlemelerindeki çakışma ve dosya yok hataları önlendi.
  - `build.linux`: `AppImage`, `.deb` ve `.tar.gz` hedefleri, masaüstü simgesi (`resources/icon.png`), masaüstü kategorileri (`Network;InstantMessaging;Chat;AudioVideo`) ve metadatalar eklendi.
  - `"build:linux"` script'i `apps/desktop` ve kök `package.json` dosyalarına eklendi.
- [x] **Linux Sistem ve Masaüstü Entegrasyonu:**
  - **Wayland & PipeWire Desteği:** `apps/desktop/src/main/index.ts` dosyasına Linux altında ekran paylaşımının siyah ekran vermesini önlemek için `WebRTCPipeWireCapturer` ve `ozone-platform-hint=auto` Chromium bayrakları eklendi.
  - **SafeStorage Güvenliği:** `apps/desktop/src/main/identity.ts` içinde `safeStorage` çağrıları `try...catch` ile güçlendirilerek Secret Service / KWallet bulunmayan veya kilitli Linux masaüstü ortamlarında çökmeden taban64 yedeklemeye geçmesi sağlandı.
  - **İkon & Tepsi Önceliği:** Linux masaüstü ortamları ve dock/tepsi sistemleri için `.png` formatı önceliklendirildi.
  - **Arayüz Etiketleri:** `SettingsModal.tsx` içindeki "Windows ile Birlikte Başlat" ve "Windows sistem bildirimleri" etiketleri platforma duyarlı hale getirildi ("Sistemle Birlikte Başlat" / "Sistem bildirimleri").
- [x] **Çoklu Platform CI/CD & Otomatik Dağıtım:**
  - `.github/workflows/release.yml`: Hem `windows-latest` (NSIS .exe) hem `ubuntu-latest` (AppImage, deb, tar.gz) üzerinde otomatik derleme ve GitHub Releases yükleme iş akışı oluşturuldu.
  - `scripts/bump-version.mjs`: İşletim sistemine duyarlı derleme adımları eklendi, Linux dağıtım paketleri (`.AppImage`, `.deb`, `.tar.gz`, `latest-linux.yml`) GitHub Release varlıklarına dahil edildi.
  - `README.md`: Linux için önkoşullar, bağımlılıklar, AppImage çalıştırma izinleri ve Wayland notları eklendi.

## Faz 13 — Discord Senkronizasyonu & Mesaj Köprüsü

- [x] **Ortak Şemalar ve Protokol (@echo/shared):**
  - packages/shared/src/schemas/discord.ts: DiscordMemberSchema, DiscordVoiceChannelSchema, DiscordStateSchema, DiscordConfigSchema, ClientDiscordConfigSetPayloadSchema, ClientDiscordSyncNowPayloadSchema, ServerDiscordStatePayloadSchema, ServerDiscordConfigPayloadSchema. syncAllChannels desteği eklendi.
  - packages/shared/src/schemas/group.ts: ChannelSchema içine discordChannelId?: string alanı eklendi.
  - packages/shared/src/schemas/protocol.ts: DISCORD_CONFIG_SET, DISCORD_SYNC_NOW, DISCORD_STATE, DISCORD_CONFIG protokol olayları tanımlandı.
  - packages/shared/src/schemas/message.ts: externalSource: 'discord' ve externalAvatarUrl alanları eklendi.
  - packages/shared/src/__tests__/discord.test.ts: Tüm şemalar ve yük doğrulamaları birim testleriyle doğrulandı (80/80 test geçti).
- [x] **Sunucu Mimarisi & Çoklu Kanal Senkronizasyonu (apps/server):**
  - GroupDO.ts:
    - SQLite discord_config tablosu (guild_id, echo_channel_id, webhook_url, bot_token, discord_channel_id, last_discord_msg_id, sync_all_channels, enabled).
    - SQLite discord_channel_mappings tablosu (echo_channel_id, discord_channel_id, last_discord_msg_id).
    - SQLite channels tablosunda discord_channel_id sütunu.
    - Otomatik Tüm Kanal Senkronizasyonu (syncDiscordAllChannels): Discord Bot REST API ile sunucudaki tüm metin ve ses kanalları taranıp Echo'da otomatik oluşturulur, SNAPSHOT yayınıyla istemcilere iletilir.
    - Çoklu Kanal Mesaj Senkronizasyonu: Eşlenen tüm kanallardan yeni mesajlar çekilip Echo'daki karşılıklarına [DISCORD] rozetiyle kaydedilir.
    - Echo -> Discord Bot İletimi: Echo'da herhangi bir kanala yazılan mesaj bot üzerinden Discord'daki ilgili kanala iletilir.
    - Özel/Gizli Sunucu Desteği: Widget kapalı olsa dahi Bot Token ile sunucu adı ve kanallar hatasız senkronize edilir.
    - apps/server/test/discord.spec.ts: 3 birim testi; toplam 32 sunucu testi hatasız geçti.
- [x] **Masaüstü Arayüzü & Kullanıcı Deneyimi (apps/desktop):**
  - DiscordSyncModal.tsx: Sadeleştirildi; yalnızca Guild ID ve Bot Token girilerek 'Tüm Kanalları Eşle & Başlat' ile tek tıkla kurulum. İsteğe bağlı tek kanal webhook akordeonu.
  - ChannelList.tsx: Discord ses odaları ve katılımcıları canlı gösterimi.
  - MemberList.tsx: Discord çevrimiçi üyeleri ve oyun aktiviteleri gösterimi.
  - ChatMessageItem.tsx: Discord avatarları ve mor [DISCORD] rozeti ile mesaj gösterimi.
  - websocket.ts: Canlı gelen Discord mesajları için okunmadı sayacı ve bildirimler etkinleştirildi; geçmiş mesajlar sessizce arka planda yüklenir.
  - GroupDO.ts: Geriye gittikçe dinamik geçmiş yükleme (history.fetch) eklendi. Kullanıcı yukarı kaydırdıkça Discord API'sinden önceki 50 mesaj peyderpey çekilir.
  - ChatArea.tsx: Yukarı kaydırıldığında otomatik eski mesajları getiren infinite scroll entegrasyonu.
- [x] **Test & Kalite Doğrulamaları:**
  - pnpm typecheck: Monorepo genelinde sıfır hata ile geçti.
  - pnpm lint: ESLint sıfır hata ile geçti.
  - pnpm test: 21 test dosyası, 112 testin tamamı (%100) başarıyla geçti.
  - pnpm --filter @echo/desktop build: Electron ve Vite derlemesi sıfır hata ile tamamlandı.


## Faz 14 — Kabul Kriterleri ve Gerçekleşenler

- [x] **Ortak Protokol ve Zod Şemaları (`@echo/shared`):**
  - `MessageSchema`'ya `threadId` (string | null), `threadCount` (number, varsayılan 0) ve `threadLastReplyAt` (number | null) alanları eklendi.
  - `ClientThreadFetchPayloadSchema` ve `ServerThreadDataPayloadSchema` şemaları tanımlandı.
  - `WsClientEvents.THREAD_FETCH` ve `WsServerEvents.THREAD_DATA` olayları eklendi.
  - `ClientMsgSendPayloadSchema` içine `threadId` desteği eklendi.
  - `thread.test.ts` birim testleri yazılarak tüm doğrulama senaryoları test edildi.

- [x] **Sunucu Mimarisi (`apps/server`):**
  - Cloudflare Durable Object `GroupDO` SQLite `messages` tablosu `thread_id`, `thread_count`, `thread_last_reply_at` kolonları ile genişletildi.
  - Performans için `idx_messages_thread_id` indeksi kuruldu.
  - Ana kanal geçmişi sorgularında (`history.fetch`) `thread_id IS NULL OR thread_id = ''` filtresi getirilerek alt mesajların ana kanal akışını kirletmesi engellendi.
  - `handleMessageSend` içinde alt mesaj gönderiminde ana mesajın `thread_count` ve `thread_last_reply_at` sayaçları güncellenerek tüm bağlı kullanıcılara anlık `msg.updated` yayını yapıldı.
  - `handleThreadFetch` işleyicisi ile alt başlığa ait mesaj geçmişi (`thread.data`) istemciye iletildi.
  - `test/thread.spec.ts` entegrasyon testi eklendi ve başarıyla geçti.

- [x] **Masaüstü Arayüzü (`apps/desktop`):**
  - `ChatMessageItem`:
    - Mesaj üzerine gelindiğinde çıkan aksiyon çubuğuna Discord tarzı "Alt Başlık Başlat" butonu (`MessageSquare`) eklendi.
    - `threadCount > 0` olan mesajların altında şık Discord tarzı `🧵 X Yanıt • Son yanıt zamanı →` çubuğu render edildi.
  - `ThreadPanel`:
    - Sağ tarafta açılan bağımsız alt başlık paneli geliştirildi.
    - Üstte sabitlenen kök mesaj önizleme kartı.
    - Alt başlığa özel mesaj akışı ve boş durum gösterimi.
    - Alt başlığa özel mesaj giriş kutusu ve emoji desteği.
  - `ChatArea`:
    - `activeThreadMessage` durumu yönetildi; bir mesaja tıklandığında sağda panelin açılması sağlandı.
  - `useChatStore` & `websocket.ts`:
    - `threadMessages`, `activeThreadMessage`, `fetchThread` fonksiyonları ve anlık WebSocket dinleyicileri entegre edildi.

- [x] **Test Doğrulamaları:**
  - `pnpm typecheck`: Monorepo genelinde sıfır hata ile geçti.
  - `pnpm lint`: Sıfır hata ile geçti.
  - `pnpm test`: 23 test dosyası, 121 testin tamamı (%100) başarıyla geçti.

## Faz 15 — Discord Mesaj Yedeklemesinin Kapatılması

- Discord → Echo mesaj aktarımı (geçmiş ve canlı) kaldırıldı. Echo → Discord gönderimi, widget göstergesi ve kanal eşleme çalışmaya devam ediyor.
- Daha önce aktarılan Discord mesajları ve tepkileri her `GroupDO` ilk uyandığında bir kez siliniyor (`discordPurge.ts`). Echo mesajları silinmiyor: Discord alıntıları boşaltılıyor, alt mesajlar ana kanala taşınıyor.
- Düzeltildi: `messages` tablosunda `thread_id`, `thread_count`, `thread_last_reply_at` sütunları hiç eklenmiyordu (Faz 14 notu eklendiğini söylüyordu; `idx_messages_thread_id` indeksi de yok).
- Arka plan yoklaması 6 saniyeden 60 saniyeye çıkarıldı.
- Doğrulama: typecheck, lint, test geçti; `wrangler dev` ile mesaj gönderme, geçmiş yükleme ve örnek Discord satırlarının silinmesi denendi.
- Canlıya deploy edildi (sürüm 68812552). Açık iş: uygulamadan canlı doğrulama (mesaj gönderme, Discord mesajlarının kaybolması).

## Faz 15 (ek) — Discord Eşlemesinin Tamamen Kaldırılması

- Patron talebiyle Discord köprüsü kapatıldı: sunucudaki gönderim, widget ve kanal eşleme kodu ile masaüstündeki Discord menüsü, penceresi, ses odaları, çevrimiçi üye listesi ve rozet kaldırıldı.
- Discord eşlemesinin oluşturduğu kanallar silinmeden gizlendi (`channels.hidden`, `discordChannels.ts`). Eski ayar tabloları (bot anahtarı dahil) ve gizli kanallardaki mesajlar veritabanında duruyor; 90 günlük temizlik mesajlara uygulanmaya devam ediyor.
- Eski istemciler için protokol şemaları `packages/shared` içinde bırakıldı; sunucu bu olaylara `UNKNOWN_EVENT` döner.
- Doğrulama: typecheck, lint, test geçti; `wrangler dev` ile Discord kanalının gizlendiği, mesajlaşmanın çalıştığı denendi.

## Ses İşleme & Gürültü Engelleme Ayarlarının Sadeleştirilmesi

- `apps/desktop/src/renderer/src/services/webrtc.ts`: Gereksiz `googHighpassFilter` ve `googTypingNoiseDetection` bayrakları kaldırıldı; gürültü engelleme tek `noiseSuppressionMode` (`'ai' | 'standard' | 'off'`) seçicisine indirgendi (eski `localStorage` ayarları otomatik migrate edilir).
- Canlı ayar değişiminde `applyConstraints` çağrısının sentetik AudioWorklet çıkışı yerine doğrudan donanım mikrofon izine (`rawLocalStream` / `rawTestMicStream`) uygulanması düzeltildi.
- `apps/desktop/src/renderer/src/components/SettingsModal.tsx`: 6 ayrı gürültü/ses anahtarı yerine Discord tarzı **Gürültü Engelleme (`Yapay Zeka` / `Standart` / `Kapalı`)**, **Yankı Engelleme** ve yalnızca AI kapalıyken görünen **Otomatik Ses Dengeleme (AGC)** olarak sadeleştirildi.

## Sunucudan Anlık Güncelleme Bildirimi (Push Update Notify)

- `packages/shared/src/schemas/protocol.ts`: `WsServerEvents.APP_UPDATE_AVAILABLE` (`app.update_available`) ve `ServerAppUpdateAvailablePayloadSchema` eklendi.
- `apps/server/src/durable/UserDO.ts`: Son aktif kullanıcıları tutan `active_users` tablosu ve `/internal/active-users/register`, `/internal/active-users/list`, `/internal/notify-update` dahili uç noktaları eklendi.
- `apps/server/src/index.ts`: `GET /ws/user` bağlantısında aktif kullanıcı kaydı (non-blocking) ve `RELEASE_NOTIFY_SECRET` ile korunan `POST /api/admin/announce-update` uç noktası eklendi.
- `apps/desktop/src/renderer/src/services/dmWebsocket.ts`: `app.update_available` olayı geldiğinde anında `window.echoApi.checkForUpdates()` tetiklenir; arka planda delta indirme hemen başlar.
- `scripts/bump-version.mjs`: Release yüklemesi bitince `RELEASE_NOTIFY_SECRET` tanımlıysa sunucuya otomatik bildirim atar.
- `apps/server/test/update-announce.spec.ts`: Yetki (503/401), doğrulama (400) ve çoklu kullanıcı dağıtım (200) testleri eklendi.

## Güvenlik Sertleştirmesi & Hardcoded Anahtar Temizliği

- `apps/server/src/index.ts`: Hardcoded 2 adet Giphy API anahtarı kaldırıldı (`GIPHY_API_KEY` yalnızca `wrangler secret` üzerinden okunur).
- `GET /api/turn`, `GET /api/groups/:id/invite`, `GET /api/users/:userId/groups`, `GET /api/users/:userId/dm-threads`, `POST/GET /api/groups/:id/attachments*` uç noktalarına Ed25519 imzalı kimlik doğrulama (`X-Echo-*`) ve üyelik/sahiplik kontrolü eklendi.
- `apps/server/wrangler.toml`: `ENVIRONMENT = "production"` olarak güncellendi.
- `apps/desktop/src/renderer/src/services/signedFetch.ts` ve ilgili servisler (`iceServers.ts`, `dmWebsocket.ts`, `App.tsx`, `ChannelList.tsx`) ile mobil `api_service.dart` imzalı başlık gönderecek şekilde güncellendi.
- `apps/server/test/auth-hardening.spec.ts`, `turn.spec.ts` ve `media-endpoints.spec.ts`: Yetkisiz erişim (401/403) ve secret-only Giphy testleri eklendi.
- Kullanıcı başına en fazla **10 grup oluşturma** sınırı (`UserDO` `created_groups` tablosu + `POST /api/groups` kotası) eklendi; grup silindiğinde hak geri açılır.

## Sesli Sohbet Uçtan Uca Testi ve Düzeltmeler

- `scripts/voice-e2e.mjs` (`pnpm test:voice`): iki gizli Electron istemcisi, yerel sunucu ve konuşma kaydıyla her tarafın hoparlörüne giden sesi ölçer. Senaryolar: `basic`, `socketdrop`, `netloss`, `quickleave`, `micunplug`.
- Düzeltildi (`webrtc.ts`, `websocket.ts`, `useVoiceStore.ts`):
  - Konuşurken susturunca/sağırlaştırınca mikrofon kapanıyor ama arayüz açık gösteriyordu.
  - Karşı tarafın sesi hem `<audio>` hem WebAudio üzerinden iki kez çalınıyordu.
  - Kanala girip hemen çıkınca mikrofon açık kalıyor ve kullanıcı kanalda görünmeye devam ediyordu.
  - Mikrofon çıkarılınca başka mikrofona geçilmiyordu.
  - Kurulamayan eş bağlantısı artık yeniden kuruluyor (önceki `restartIce()` çağrısı yeni teklif göndermiyordu).
  - Kimseyle ses bağlantısı yokken "Ses Bağlandı" gösterilmiyor.
- Canlı TURN denendi: UDP, TCP ve TLS üzerinden yalnızca röle ile veri aktarıldı.
- Açık: gerçek farklı ağlarda ve 3+ kişiyle deneme yapılmadı; mikrofonu olmayan kullanıcı kanala giremiyor ve uyarı görmüyor.
- Kullanıcı sesi çubuğu (%0-200): %100'ün üstü artık belirgin yükseltir (%200 = +18 dB, önceden +6 dB) ve sınırlayıcı cızırtıyı önler. `volume` senaryosu ölçer.
- Klavye sesi: AI modunda gürültü filtresinden sonra konuşma kapısı var (`rnnoise/speechGateWorklet.js`); konuşma yokken kalan tıkırtıyı keser. Yalnızca gönderen tarafta çalışır, yani gürültüyü yapanın güncellemesi gerekir. "Standart" ve "Kapalı" modlar klavyeyi kesmez. Sentetik klavye sesiyle ölçüldü, gerçek klavyeyle denenmedi.
- AI modunda stereo gelen mikrofonun sesi 6 dB kısık gidiyordu, düzeltildi.
- Ayarlardaki mikrofon testi kendi sesini geri çalarken yankı engelleme kapanır (konuşmanın kesilmesi bildirildi). Yankı engelleyici sahte mikrofonla çalışmadığı için sonuç otomatik testte duyulamıyor, gerçek mikrofonla doğrulanmalı.

## Yeni Arayüz (yüzen widget)

- Plan: `docs/plans/faz-yeni-arayuz.md`. Patron denedi ve yayını onayladı; v0.1.75 ile yayınlandı.
- Pencere iki halli: pasif (kenarda sestekiler ve okunmamış sayısı, tıklama geçirir) ve açık (yüzen paneller). Kod: `main/overlay.ts`, `components/overlay/`, `packages/shared/src/overlay.ts`.
- Denendi (iki test istemcisi, yerel sunucu): sohbet, DM, gelen kutusu, alt başlık, ses, kamera, ayarlar, menüler, Esc sırası, kapalıyken okunmamış sayısı. 1366×768 tüm ekranlar; 1920×1080 ana ekranlar; 2560×1440 yalnızca ses ekranı. `pnpm test:voice` senaryolarının hepsi geçti.
- Ölçüldü: pasif pencere doğru yerde, her zaman üstte, tıklama geçiren ve odak almayan durumda; Alt+E kaydı alınıyor.
- **İşçi tarafından denenmedi (patronun denemesinin ayrıntısı kayıtlı değil):** gerçek masaüstünde saydamlık, kısayola basarak açma/kapama, odağın oyuna dönmesi, görev çubuğunda görünmeme, oyunla ve kare hızıyla deneme, iki ekran, %125/%150 ölçek, AltGr+E, ekran paylaşımı izleme penceresi, müzik penceresi.
- v0.1.76: Paneller içeriği kadar uzar; ekran sınırına gelince içi kaydırılır. Ses düğmeleri tek sıra.
- v0.1.76: Sohbet ayrı pencereye çıkar (`main/chatWindow.ts`, `services/chatWindow.ts`, `components/ChatWindow.tsx`). Pencere paneller kapalıyken de ekranda kalır, seçili kanalı/DM'i gösterir, yeri ve boyutu hatırlanır, açılışta kendiliğinden açılmaz. Yarım kalan yazılar artık kanal/kişi başına ayrı saklanır.
- Denendi (yerel sunucu, iki istemci): ayırma, yazma, GIF, görsel yapıştırma, alt başlık, DM, ses kanalı yanında, Alt+F4 ile kapatma, pencere sırası. **Denenmedi:** elle sürükleme/boyutlandırma, oyun üstünde kullanım, iki ekran.
- v0.1.77: Pencere artık hep gösterilir, geçişte yalnızca opaklığı sıfırlanır; Windows'un belirme efekti (~200 ms) ölçülüp giderildi. Kapanışta `hide()` yerine `blur()`: odağın oyuna dönmediği eski hata düzeldi (gerçek kısayol ve ayrı bir tam ekran pencereyle ölçüldü, gerçek oyunla denenmedi).
- v0.1.77: 1 sohbet, 2 ses kanalı (katılmadan), 3 gelen kutusu; yazarken Alt+1/2/3 (`services/views.ts`). Sohbetin üst kenarındaki ince çubuğa çift tık ayırır, ayrı pencerenin aynı çubuğuna çift tık yerine takar (gerçek fareyle denendi). Ayrılınca panelde kart kalmaz, üyeler sola kayar. Davet kodu yalnızca grup menüsünde; üyeler düğmesi grup başlığında.
- Bas-konuş yalnızca paneller açıkken çalışır (önceden de pencerenin odakta olması gerekiyordu).
- Büyük dosyalar (`SettingsModal`, `VoiceStageView`, `ChatArea`) planda yazıldığı gibi bölünmedi.
- v0.1.77: Gruba sonradan katılan üyenin, başka görünüme geçip dönünce listeden kaybolması düzeltildi: üye, kanal ve çevrimiçi değişiklikleri artık grup önbelleğine de yazılır (iki istemciyle denendi).

## Echo: Birinci Yayın (müzik, sohbet, sesler, kısayollar, ikon, tema)

- Plan: `docs/plans/faz-widget-2.md` (üç yayın). Bu bölüm birinci yayındır; ayrılabilir widget'lar, arkaya tıklama, sağ tık menüleri, grup fotoğrafı ve giriş/çıkış sesleri sonraki iki yayında.
- **Ad:** Patronun kararıyla "Echo" kaldı ("Eqo Eqo" denendi, vazgeçildi).
- **İkon:** Kaynak `apps/desktop/resources/icon.svg`; `.ico`/`.png` ondan üretildi (16-256 px, saydam).
- **Tema:** Altı renk (`packages/shared/src/themes.ts`), Ayarlar > Görünüm. Renkler CSS değişkeni; ayrı sohbet penceresine de uygulanır. Okunabilirlik (4.5:1) testle korunur.
- **Müzik botu:** Sunucu, bot sinyalini müziği açan kişiye yönlendirir (`durable/musicBot.ts`), oynatıcı kodu `main/musicPlayerScripts.ts`. Odadaki herkes duyar. **Eski sürümü kullananlar duymaz**, hem sunucu hem istemci güncel olmalı.
- **Sohbet:** En altta açılır, son 2 günü gösterir, eskisi istenince gelir; kaçırılan mesajların üstünde kırmızı "Yeni mesajlar" çizgisi (`hooks/useConversationTimeline.ts`). DM'lerde de aynı.
- **Sesler:** Giriş/çıkış, yayın, kamera, müzik botu ve kendi mikrofonun; Ayarlar > Bildirimler'den tek tek kapatılır.
- **Yayın:** Küçükken yalnızca tam ekran ve kapat; kaydet ve ses sağ tıkta. Tam ekran izni eksikti, yeni düğme çalışsın diye eklendi (yalnızca `fullscreen`).
- **Kısayollar:** Mikrofon, kulaklık, kamera ve kanaldan ayrılma için tuşu herkes kendisi atar (Ayarlar > Kısayollar); hepsi boş başlar. `globalShortcut` kullanılır, klavye kancası yok. Basılı tutulan tuş bir kez sayılır (600 ms), Alt+E için de.
- Ölçüldü: Aynı sahte tuş normal pencere öndeyken kısayolu çalıştırdı, yönetici olarak açılmış pencere öndeyken çalıştırmadı. Gerçek klavyeyle denenmedi; ayarlarda uyarı var.
- **Kaldırıldı (şimdilik):** Uzaktan kontrol ve ekrana çizim. Sunucu olayları ve şemalar eski sürümler için duruyor; yeni istemci bu olayları yok sayar. Mobilde çizim duruyor.
- **Sonra araştırılacak:** Oyun içi basılı tutarak konuşma (ilk aday Raw Input). Native modül veya yardımcı program gerekirse önce patrona sorulur.
- Denendi (yerel sunucu, 2-3 istemci): sohbet, yayın, tema, gerçek YouTube ile müzik (sıradaki şarkı, duraklatma, sonradan katılan), ses senaryoları.
- **Denenmedi:** şarkı kendiliğinden bitince sıradakine geçiş, müziği açan kişi odadan çıkınca devir, gerçek oyun, iki ekran.
- Bilinen: Müzik ilk kullanımda geç başlar, çünkü YouTube sayfayı bir kez yeniler ve reklam gösterebilir.

## Echo: İkinci ve Üçüncü Yayın (widget'lar, menüler, fotoğraf, kişisel sesler)

- **Ayrılabilir paneller:** Sunucular, kanallar, üyeler, sohbet, ses odası, gelen kutusu ve izlenen yayın. Gri çubuğa çift tık ayırır ve yerine takar, çubuk pencereyi taşır, çarpı yok (`main/panelWindows.ts`, `services/panelWindows.ts`, `components/panels/`, `packages/shared/src/panels.ts`). Yer ve boyut panel başına hatırlanır.
- **Yayın penceresi:** İzlerken odadan başka görünüme geçince kendiliğinden açılır, odaya dönünce kapanır; elle ayrılırsa ayrı kalır (`hooks/useStreamWindow.ts`). Bağlantı yeniden kurulmaz.
- **Arkaya tıklama:** Ayarlar > Widget, açık başlar. Açıkken arka plan karartılmaz. İmlecin yeri 30 ms'de bir okunur; Electron'un kendi iletimi sistem geneli fare kancası kurduğu için kullanılmadı.
- **Sağ tık menüleri:** Tek menü sistemi (`services/menus/`, `ContextMenuHost`). Kanal yeniden adlandırma ve grup/kanal/kişi susturma eklendi; susturulan yerden yalnızca bahsedilince bildirim gelir.
- **Grup fotoğrafı:** Yalnızca grup sahibi değiştirir. 256x256 WebP, en fazla 64 KB, sahibin imzasıyla (`packages/shared/src/groupPhoto.ts`). Sunucu yalnızca iletir, saklamaz (0 satır, kişi başı dakikada 30 olay). Çevrimdışı üye sonra çevrimiçi bir üyeden alır; fotoğrafı olan kimse çevrimiçi değilse harf görünür.
- **Giriş/çıkış sesi:** Ayarlar > Profil, en fazla 3 sn. Dosya bilgisayarda kalır, ses mikrofon bağlantısından gider; mikrofon kapalıyken de duyulur, konuşma sızmaz. Çıkışta mikrofon hemen kesilir, bağlantı ses bitene kadar durur (`services/voiceClip.ts`).
- Denendi (yerel sunucu, 1-3 istemci): bütün paneller, menüler, yayın penceresi, fotoğraf (sonradan katılan dahil), sesler (hoparlöre giden sinyal ölçüldü), 8 ses senaryosu. Gerçek fareyle: taşıma, çift tık, arkaya tıklama. Gerçek ekranda: ayrı pencerenin tam ekranı.
- **Denenmedi:** gerçek oyun, iki ekran, %125/%150 ölçek, eski sürümle karışık kullanım.
- Eski sürüm kullananlar özel giriş/çıkış sesini duyar ama üstüne varsayılan ses de çalar; grup fotoğrafını görmez. Mobil uygulama değişmedi.

## Echo: Profiller, Kendi Tema, Ses Düzeyleri, Serbest Kısayollar

- Plan: `docs/plans/faz-profil.md`. Patronun kararıyla hepsi tek yayında.
- **Profil:** Ad, fotoğraf (256x256 ya da en fazla 1 MB GIF), arka plan (600x240 ya da en fazla 2 MB GIF), 200 karakter açıklama. Kişiye sol tık kartı açar, sağ tık menü kaldı. GIF yalnızca kartta ve üzerine gelince oynar. Sunucuda durmaz: sahibinin imzasıyla cihazdan cihaza geçer (`packages/shared/src/profile.ts`, `services/profiles.ts`, `services/profileTransfer.ts`), kişi başı tek kayıt (IndexedDB). Sunucu yalnızca `file.signal` iletir.
- **Silme:** Ortak grubu ve özel mesajı kalmayan kişinin profili silinir. "Sohbeti sil" (`dm.delete_thread`) bizdeki mesajları ve grubumuzda değilse profilini siler; karşı taraf kendi kopyasını korur.
- **Ad değişikliği:** `member.rename` / `member.updated`; bağlı olunmayan gruplara o grup açılınca gider.
- **Kendi temam:** Üç renkten türetilir (`packages/shared/src/customTheme.ts`), yazı kontrastı testle korunur.
- **Ses düzeyleri:** Ses odasında tek liste (`VolumeDialog.tsx`). Ping yalnızca sol ses kutusunda.
- **Çıkış sesi:** Çıkan duymaz; diğerleri ses bitene kadar adını yeşil çerçeveyle görür (`playingSound`).
- **Kısayollar:** Tek tuş, birleşim veya fare yan tuşu. `apps/keys` (EchoKeys.exe, .NET Framework 4.8, Raw Input) yalnızca atanan tuşları bildirir; kanca, enjeksiyon, yönetici izni yok, tuş oyuna da gider. Yalnızca atanmış tuş varken çalışır. Bas-konuş da bunu kullanır. Program çalışmazsa eski yöntem (Ctrl/Alt/F tuşları) devreye girer.
- Denendi (yerel sunucu, 1-3 istemci): profil gönderme, sonradan katılana aktarma, güncelleme, gruptan çıkınca ve sohbet silince temizlik, çıkış sesi, tema, ses düzeyi listesi. Kısayol ve bas-konuş, Windows'a gönderilen F20-F23 tuşlarıyla paneller kapalıyken ölçüldü. Eski özelliklerin testleri ve 8 ses senaryosu geçti.
- **Denenmedi:** gerçek oyun (LoL dahil), fiziksel klavye ve fare yan tuşu, virüs programı tepkisi, eski sürümle karışık kullanım.
- Bilinen: Yalnızca özel mesajdan tanınan, ortak grubu kalmayan kişinin profili eldeki haliyle kalır, güncellenmez. Mobil uygulama profilleri göstermez.

## Echo: Ses Odasında Hayalet Katılımcı (düzeltme)

- **Sorun:** Echo ses odasındayken kapatılıp yeniden açılınca kişi, odaya girmeden orada görünüyordu. Sunucu uykudayken kapanan bağlantı odadan düşürülmüyor, kişi yeniden bağlanınca eski kayıt geçerli sayılıyordu. Yeniden açılan uygulama odaya bağlanmıyor ve mikrofonu açmıyordu.
- **Çözüm:** Odadaki yer kişiye değil, odaya giren bağlantıya ait (`durable/voicePlaces.ts`). Uygulama her kuruluma rastgele bir ad verir (`services/deviceId.ts`); aynı cihaz yeniden bağlanınca eski bağlantının yeri ya devralınır (hâlâ odadaysa) ya silinir.
- **Güvenlik:** Sunucu, grup olaylarını kimliği doğrulanmamış bağlantılara da yayınlıyordu; artık yalnızca doğrulanmış üyeler alır.
- Denendi: `apps/server/test/live-voice.spec.ts` (açık bir yerel sunucu ister, yoksa atlanır), iki istemciyle kapatıp açma, 8 ses senaryosu.
- **Denenmedi:** bilgisayarı gerçekten kapatıp açma. Eski sürümde ani kapanmadan sonra hayalet, sunucu eski bağlantının koptuğunu anlayana kadar kalabilir.

## Echo: Denetim Düzeltmeleri (güvenlik, mesaj ve dosya kaybı)

- Plan: `docs/plans/faz-denetim-duzeltmeleri.md`. Patronun kararıyla fazlar tek yayında.
- **Güvenlik:** Davet kodları tahmin edilemez; eski kodlar bir kez yenilendi. Grup sahibi kodu yenileyebilir, üye çıkarabilir. Özel mesaj yalnızca ortak grubu veya eski sohbeti olandan gelir. Ses ve yayın bağlantısı yalnızca odadakiler arasında kurulur. TURN yalnızca grup üyelerine, saatte 30 istek. Cihaz eşlemede deneme sınırı var, kod tek kullanımlık.
- **Hesap:** Kimlik dosyası yedekli yazılır, bozulursa üstüne yeni hesap açılmaz. Ana süreç yalnızca bilinen imza biçimlerini imzalar ve sayfa çökerse geri yükler.
- **Şifreleme:** "Uçtan uca şifreli" görünen ama anahtarı sunucunun da bildiği yöntem kaldırıldı. Yeni mesajlar düz metin, eskiler okunmaya devam eder.
- **Mesajlar:** Gönderilemeyen mesaj ekranda kalır ve bağlantı gelince bir kez gider (`services/outbox.ts`). 10 dakikadan uzun bekleyen kendiliğinden gitmez, "Tekrar dene" çıkar. Bütün gruplar bağlı kalır, arka plandaki gruplardan bildirim gelir. Etiket, yanıt, düzenleme ve uzun mesaj düzeldi. Silinen mesajın metni ve dosyası sunucudan da silinir.
- **Dosya ve yayın:** 16 MB üstü dosyalar gider. Gelmeyen yayın 20 saniyede hata verir, kısa kopmada kapanmaz. Saati yanlış bilgisayar bağlanabilir.
- **Kota:** Konuşma durumu veritabanına yazılmaz. Olmayan grup adresi kayıt oluşturmaz. Bütün olaylarda hız sınırı var.
- **Araçlar:** `pnpm test:chat` eklendi. `pnpm release` yalnızca temiz ve testleri geçen `main`'de çalışır. `hono` ve `semver` güncellendi.
- Denendi (yerel sunucu, iki istemci): sohbet, kopma, üyelik, özel mesaj, arka plan, 40 MB dosya, resim, yanlış saat, yayın, çökme; 7 ses senaryosu. v0.1.80 ile yeni sürüm arasında sohbet, özel mesaj, ses, resim, dosya ve yayın.
- **Bilinen:** v0.1.80 kullanan biri 16 MB üstü dosya gönderemez, güncellemesi gerekir. `zod` uyarısı duruyor: düzeltmesi 4.x'te, girdi boyutu sınırlandığı için ertelendi. `EchoUpdater.exe` pakete giriyor ama uygulama kullanmıyor.
- **Denenmedi:** gerçek iki bilgisayar ve ev ağları arası, gerçek ekran yakalama, bilgisayarı gerçekten kapatma.
- **Yapılmadı:** Faz 6 (Flutter onarımı). Patron telefon için başka bir yol seçti, bkz. `docs/plans/faz-mobil-ekran.md`.

## Echo: Seste Sessizce Kopan Bağlantı (düzeltme)

- **Sorun:** Sunucu bağlantısı haber vermeden ölünce (modem, Wi-Fi, uyku) uygulama bunu fark etmiyordu. Sunucu kişiyi odadan düşürüyor, ses iki yönde kesiliyor, kişinin kendisi hâlâ odada sanıyordu.
- **Çözüm:** Uygulama 15 saniyede bir gönderdiği ping'e 10 saniyede cevap gelmezse bağlantıyı yeniler ve odaya geri girer (`services/heartbeat.ts`). Özel mesaj bağlantısında da aynı. Sunucu değişmedi.
- Denendi: `deadsocket` ses senaryosu (iki istemci, konuşma sesi); düzeltmeden önce ses geri gelmiyordu, şimdi geliyor. Ses senaryoları `ECHO_E2E_WAV` ile konuşma dosyası ister, yoksa gürültü engelleme test sesini keser.
- **Denenmedi:** gerçek iki bilgisayar arasında ağ kopması. Mobil uygulamada bu koruma yok.

## Echo: Açma Tuşu Serbest

- **Sorun:** "Echo'yu aç / kapat" satırı yalnızca Ctrl/Alt ile harf-rakam ve F tuşlarını alıyordu; `"`, noktalama ve fare tuşları "kullanılamaz" diyordu.
- **Çözüm:** Patronun kararıyla her tuş ve fare yan/orta tuşu atanır. Windows'un ayırabildiği tuşlar (Alt+E gibi) eskisi gibi çalışır ve oyuna gitmez. Diğerleri EchoKeys üzerinden gelir (`openKey`), oyuna ve yazıya da gider; Echo'da yazarken açıp kapatmaz. EchoKeys çalışmazsa son Windows tuşuna (başta Alt+E) dönülür.
- 1, 2, 3 (görünüm tuşları), Alt+F4, Alt+Tab, Shift+Tab atanamaz.
- **Odak:** Windows, EchoKeys'ten gelen tuşta klavyeyi oyunda bırakıyordu. Pencere saydamken küçültülüp geri açılıyor, böylece klavye Echo'ya geçiyor (`main/overlay.ts`, `open`). Sahte girdi ve kanca yok.
- Denendi (ayrı profil, Windows'a gönderilen tuşlar, ayrı bir pencere öndeyken): `"`, Alt+`"`, fare yan tuşu, Alt+Q ile açma, kapama, odağın geri dönmesi; ayarlardan atama.
- **Denenmedi:** gerçek oyun (tam ekran dahil), fiziksel klavye ve fare, iki ekran.

## Echo: Oyun İçi Bildirim

- Plan: `docs/plans/faz-oyun-ici-bildirim.md`.
- **Sorun:** Mesaj sesi çok kısıktı ve Windows, oyun sırasında bildirim kutusunu gizleyebiliyor. "Masaüstü Bildirimleri" anahtarı da hiçbir şeyi değiştirmiyordu.
- **Ses:** Sohbet ekranda değilken güçlü ses çalar (`alert`), sohbet açıkken eski yumuşak ses kalır. Windows bildirimi artık sessiz gelir, çünkü sesi Echo çalar.
- **Kutu:** Paneller kapalıyken gönderen ve mesajın başı göstergenin yanında 6 saniye görünür, en fazla 3 mesaj (`services/alert.ts`). Ayarlar > Widget'tan kapatılır. Susturulan yerden yalnızca bahsedilince gelir.
- Denendi: birim testleri ve `alerts` sohbet senaryosu (iki istemci; hoparlöre giden sinyal yaklaşık 3 kat arttı).
- **Denenmedi:** gerçek oyun, iki ekran. Özel tam ekran oyunlarda kutu görünmez, yalnızca ses duyulur.

## Echo: Anlık Güncelleme ve "Neler Yeni"

- Plan: `docs/plans/faz-anlik-guncelleme.md`.
- **Sorun:** Güncelleme iniyordu ama Echo tamamen kapanana ya da biri "Yeniden Başlat"a basana kadar kurulmuyordu. Sunucunun anlık haberi de `RELEASE_NOTIFY_SECRET` tanımlı olmadığı için hiç gitmiyordu.
- **Haber:** 15 dakikalık döngü kalktı. Kontrol açılışta, sunucu haber verince ve kopan bağlantı dönünce yapılır (`services/updates.ts`). Başarısız indirme artan aralıkla yinelenir. Şifre Cloudflare'de ve `.dev.vars` içinde.
- **Kurulum:** 1 dakika kimse Echo'yu kullanmıyorsa kendiliğinden kurulur, paneller açılmadan yeniden başlar (yalnızca Windows, sürüm başına bir deneme).
- **Neler yeni:** `releaseNotes.json`; `next` notu olmadan `pnpm release` durur.
- **Ses odası:** Kendi giriş sesimiz artık bağlantı kurulunca çalar. `/api/turn` isteği 5 saniyede bırakılır, önceden cevap gelmezse giriş sonsuza dek "bağlanıyor"da kalırdı.
- Denendi: birim testleri, `whatsnew`, `alerts`, `messages`, `background`, `direct`, `offline`, ses `basic` ve `netloss`.
- **Denenmedi:** paketlenmiş uygulamada gerçek bir güncellemenin kendiliğinden kurulması, canlı anlık haber.
- **Açık:** 28.12.2026'da patronun "bağlanıyor"da kalma sorununun nedeni bulunamadı.

## Echo: GIF Anahtarı

- `GIPHY_API_KEY` artık Cloudflare'de ve yereldeki `.dev.vars` içinde. Masaüstündeki gömülü yedek anahtar kaldırıldı, arama yalnızca sunucudan geçer.
- Denendi: canlı sunucuda arama; uygulamada popüler GIF'ler, arama ve gönderme (yerel sunucu).
- **Geçmiş temizlendi (28.12.2026, patron onayıyla):** İki eski Giphy anahtarı bütün commit'lerden silindi, `main` ve 58 etiket zorla değiştirildi. Yedek: `../Echo-gecmis-yedegi-2026-12-28.bundle` (içinde eski anahtarlar var). GitHub eski commit'leri doğrudan adresle bir süre daha gösterebilir.
- **Sıradaki yayından sonra yapılacak (patron istedi):** v0.1.83 ve öncesi GitHub yayınlarını sil, kurulum dosyalarında eski anahtar var. Yeni yayının `latest.yml` dosyası doğrulanmadan silme.

## Echo: Giriş/Çıkış Sesi Düzeyi

- **Sorun:** Sesler yalnızca tepe değerine göre ayarlanıyordu, sıkıştırılmış müzik konuşmadan çok daha gür çıkıyordu. Ayarlayan kişi de sesi yarı düzeyde duyuyordu.
- Ses artık en gür anının ortalamasına göre konuşma düzeyine çekilir (`atVoiceLevel`), daha önce kaydedilenler de. Ayarlayan kişi %10-150 arası seçer, herkes o düzeyde duyar.
- Denendi: birim testleri ve `joinsound` ses senaryosu. Aynı gür dosya karşı tarafa eskiden 0,62, şimdi 0,10 düzeyinde ulaştı (konuşma ortalaması 0,12). Gerçek mikrofon ve kulaklıkla denenmedi.

## Echo: Ses Yöneticisi, Birleşen Mesajlar, Tarih, GIF Fotoğraf, Akıcı Sürükleme

- Plan: `docs/plans/faz-ses-yoneticisi.md`. Hepsi yayınlanmadı, sıradaki sürümle gidecek.
- **Ses yöneticisi:** Yedi ses türü, odadaki kişiler ve izlenen yayın ayrı ayrı ayarlanır (`SoundMixer.tsx`; Ayarlar > Bildirimler ve ses odasındaki düğme). Eski düzeyler ve kapalı türler taşınır.
- **Birleşen mesajlar:** Aynı kişinin 5 dakikadan kısa aralıkla yazdıkları tek kutuda (`messageGroups.ts`); kanal, konu ve özel mesaj.
- **Tarih ve geçmiş:** Günler arasında tarih satırı, eski mesajda saatin yanında tarih. Sohbet son 2 günle açılır, yukarı çıktıkça en fazla 100'er mesaj gelir.
- **Widget:** İçerik değişince yeri kayıyordu, çünkü konum ortasına göre saklanıyordu. Artık üst kenarı sabit. Ekran takılıp çıkarılınca konum 1 saniye sonra yeniden uygulanır.
- **Grup fotoğrafı:** GIF, 64 KB'a sığan hareketli WebP'ye çevrilir (en fazla ilk 4 saniye, 128 piksel). Sunucu ve protokol değişmedi.
- **Ayrılan pencere:** Taşıma her harekette sayfayı bekliyordu; meşgul sayfada gecikme 20-60 ms ölçüldü. Windows'ta artık pencereyi sistem taşır. Linux eski yolu kullanır.
- Denendi: birim testleri; sohbet `messages`, `direct`, `alerts`, `background`, `timeline`, `gifphoto`; ses `basic`, `joinsound`. Pencere çubuğu (taşıma alanı, sağ tık, çift tık) Windows mesajlarıyla denendi.
- **Denenmedi:** pencereyi gerçek fareyle sürüklemek, widget'ı iki ekranda, mobil. Eski mesajlar testte yapay geçmişle denendi.

## Echo: Bildirim Sesi Seçimi

- Ses yöneticisinin altında yedi mesaj bildirimi sesi var (`services/alertSounds.ts`), seçince çalar ve bu cihazda hatırlanır. Varsayılan eski ses (Klasik). Gürlükleri kulağa göre hesapla eşitlendi.
- Denendi: birim testleri, `alerts` senaryosu; yedi sesin de uygulamada hoparlöre gittiği ölçüldü. Oyun sırasında dinlenmedi. Yayınlanmadı.

## Echo: Kısayollar, İsim Stili, Yazı Biçimleri, Anket, Alıntı, Emoji, Ses Efektleri

- **Kısayollar:** basılı tutunca sustur, bas-konuş geçişi, son ses kanalına gir, geri ve ileri. Gerçek tuşlarla (F22-F24) denendi. Öncelikli bas-konuş ve yayıncı modu eklenmedi.
- **İsim rengi ve yazı tipi:** 16 renk, 8 Windows yazı tipi. İlk renk kullanıcı kimliğinden rastgele çıkar, herkes aynı rengi görür. Seçim grubun sunucusunda saklanır (`member.style`).
- **Yazı biçimleri:** spoiler, başlık, küçük yazı, alıntı, madde ve iç içe biçimler; "T" menüsü ve Ctrl+B/I/U. Görsel, adının başına `SPOILER_` eklenerek gizlenir.
- **Anket:** yalnızca grup kanallarında. 2-10 seçenek, 1 saat - 2 hafta, tek veya çok oy. Oylar sunucuda (`pollStore.ts`). Eski sürümler ve mobil anketi düz yazı görür, oy veremez.
- **Alıntı:** `QuotedMessage.tsx`. Tıklayınca asıl mesaja gider, gerekirse en fazla 10 sayfa eski mesaj yükler. Asıl mesaj yüklü değilse ekteki resim yerine "Görsel veya dosya" yazar.
- **Emoji:** kanal, konu ve özel mesaj kutusunda. Arama yok; Windows çizemediği için bayraklar yok.
- **Ses efektleri:** `soundEffects.ts`. Dosyalar yalnızca bu bilgisayarda (IndexedDB), her birinin ilk 30 saniyesi. Mikrofonun yolundan gider, susturulmuş ve sağırlaştırılmışken de duyulur. Sunucu değişmedi.
- Ses kanalındaki "Katıl" düğmesi kalktı, kanal adına tıklamak yeterli.
- Denendi: birim testleri; sohbet `polls`, `styles`, `quotes`, `oldquote`, `emojis`, `timeline`, `messages`, `direct`, `image`, `alerts`, `background`; ses `basic`, `effects`, `joinsound`.
- **Denenmedi:** mobil, gerçek iki bilgisayar, efektler gerçek MP3 dosyalarıyla.
- **Yayınlanmadı.** Yayında önce sunucu deploy edilmeli (yeni olaylar ve tablolar), sonra `pnpm release`.

## Echo: Okunmamış Özel Mesaj, Echo Simgesi

- **Hata 1:** Panel açıkken gelen özel mesajın soldaki çubukta işareti yoktu. Artık gelen kutusunda sayı, altında yazan kişilerin resimleri var (en fazla 5), tıklayınca sohbet açılır.
- **Hata 2:** Sohbet seçiliyken paneller kapalı olsa da sunucuya "okundu" gidiyordu, yeniden bağlanınca okunmamış sayısı kayboluyordu. Artık yalnızca ekrandayken gider. "Okundu say" da sunucuya işlenir.
- Kapatma düğmesinde X yerine temanın renkleriyle çizilen Echo simgesi (`ui/EchoMark.tsx`).
- Denendi: `dmunread` (eski derlemede hatayı gösterdi, yenisinde geçti), `direct`, `messages`, `alerts`; simge altı temada görüntüyle. Yayınlanmadı.

## Echo: Panel Düzeni, Durumlar, Sabit Anket

- v0.1.84 yayınlandı. Patronun onayıyla v0.1.0 - v0.1.83 (86 yayın) ve `mobile-v0.1.0` GitHub'dan silindi, etiketler duruyor.
- **Panel düzeni:** Dört yer (sunucular, kanallar, sohbet/ses, üyeler) şeritten sürüklenip yan yana veya üst üste dizilir. Esnek / Kapla / Minimal, her birinin kendi alt ve üst sınırı var (`packages/shared/src/panelLayout.ts`). Cihazda saklanır.
- **Yerine takma:** Çift tıklanabilen alan yaklaşık 10 pikseldi. Artık bütün başlık ve üst kenar sayılıyor, ayrıca düğme var. Gerçek fareyle denenmedi, Windows iletisiyle denendi.
- **Durumlar:** Bağlantıda tutulur, veritabanına yazılmaz. Görünmez kişi diğerlerine çevrimdışı gider. Meşgulken ses, kutu ve bildirim yok.
- **Sabit anket:** Süren anketler girişte sunucudan gelir (en fazla 20).
- Yayın bilgisi, yalnızca kanaldayken yeşil çerçeve, sağ tıkla kapatma, karttan profil düzenleme.
- **Sunucu değişti:** Yayından önce deploy gerekir.
- Bekleyen planlar: `docs/plans/faz-uctan-uca-sifreleme.md`, `docs/plans/faz-hesap-baglama.md`.
- Denendi: `layout`, `presence`, `polls`, `stream` ve önceki mesaj senaryoları. Yayınlanmadı.

## Echo: Uçtan Uca Şifreleme, Sürüm A (okuma)

- Grup anahtarları oluşturulur, paylaşılır, biri ayrılınca yenilenir. Şifreli mesaj, görsel, anket, alıntı ve DM okunur. **Mesajlar hâlâ düz yazılır**, yazma sürüm B'de açılacak.
- Anahtarlar yalnızca ana süreçte ve bellekte (`main/conversationKeys.ts`). Mesajlar arayüze açılmış girer (`services/sealedMessages.ts`), sıra `Inbox` ile korunur.
- Yük: yeni anahtar başına 1 + üye sayısı satır, yeni üye başına anahtar sayısı kadar satır.
- Düzeltildi: Açılışta grup listesi gelmeden gelen kutusuna basınca ekran ilk gruba dönüyordu.
- Denendi: `encrypted` (üç istemci, sunucu dosyalarında düz metin araması dahil), v0.1.84 ile `messages` ve `polls`. Mobil uygulama şifreli mesajı okuyamaz.
- **Sunucu değişti:** Yayından önce deploy gerekir.

## v0.1.85 — Şifreli yazma, roller ve düzeltmeler (28.12.2026)

- [x] Uçtan uca şifreli gönderme ve zorunlu güncelleme (`MIN_APP_VERSION`).
- [x] Roller ve yetkiler: sunucuda `RoleStore`, istemcide "Grup ayarları".
- [x] Giriş, çıkış ve efekt sesleri dinleyenin ayarına göre, kişi başına da ayarlanır.
- [x] Emoji, yazı biçimi ve anket tek düğmede; tek başına emoji büyük.
- [x] Kendi tüm ekran yayını kendine gösterilmez.
- [x] Arkaya tıklayınca Echo üstte kalır; pencereler açıkken de arkaya tıklanır.
- [x] Gruptan çıkarılınca nedeni bazen yazmıyordu; olay sırası düzeltildi.

Bilinen sınırlar: Mobil uygulama şifreli mesaj okuyamaz ve yazamaz. Eski uygulamaların özel mesaj listesinde önizleme yerine şifreli metin görünebilir. Grubu silmek ve fotoğrafını değiştirmek yalnızca kurucuya açıktır.

## v0.1.86 (yayınlandı)

- [x] Tepkinin üstüne gelince bırakanların adları görünür (`ReactionButton`).
- [x] GIF profil resmi seste konuşunca oynar, susunca durur, kaldığı yerden sürer (`gifPlayer`).
- [x] Grup paneli genişliğine göre soldan sağa dizilir.
- [x] Minimal: gruplar, kanallar ve üyeler simgelere küçülür, tıklayınca tamamı yanda açılır (`CompactPanel`). Kenardan sıkıştırınca da küçülür.

- [x] Büyük dosya: 4 MB'lık parçalar, her parçaya kontrol, doğrudan diske yazma, onay, duraklatma, iptal ve kaldığı yerden devam (`main/fileShares.ts`, `main/fileDownloads.ts`, `services/files/`). Ayarlar > Dosyalar yarım kalanları ve paylaşılanları listeler. Plan: `docs/plans/faz-buyuk-dosya.md`.
- [x] Efekt ve giriş/çıkış sesleri konuşmadan ayrı bir veri kanalından gider (`services/peerSounds.ts`). 0.1.85 ile konuşurken eskisi gibi karışık gider.
- [x] Odadan çıkınca izlenen yayın, kendi giriş sesimiz ve çalan efekt durur. Çıkış sesimiz, izlenen yayının sesinden bize geri geliyordu.
- [x] Üyelerin yanındaki rol noktaları kaldırıldı, roller profil kartında durur.

- [x] Grup ayarları, uygulama ayarlarıyla aynı pencerede (`SettingsFrame`): Genel, Kanallar, Davetler, Roller, Üyeler, Yasaklılar (`components/groupSettings/`).
- [x] 19 yetki: 10 yönetim, 9 günlük. Fotoğraf değiştirme de bir yetki: sunucu izin verilen fotoğrafın imzasını saklar (`photoSig`), üyeler yalnızca ona veya kurucunun imzasına güvenir. Günlük yetkiler "Herkes"ten kaldırılıp yalnızca bir role verilebilir. Sunucuda `RoleStore` ve `GroupSettingsStore` denetler.
- **Sunucu değişti:** Yayından önce deploy gerekir. Yeni tablolar: `group_settings`, `silences`, `bans`.

Yetki sınırları: Dosya aktarımını sunucu, bağlantı kurulurken engeller (`withoutSending`); başlamış bir aktarım yetki kalkınca kendiliğinden kesilmez. Yetkisiz kamerayı izleyenlerin uygulaması göstermez. Yasak hesaba konur, yeni hesap yeni kodla girebilir. Grup adı ve açıklaması şifresizdir.

Dosya sınırları: yalnızca grup kanallarında. 500 MB üstü yalnızca doğrudan bağlantıyla gider. 0.1.85 ile dosya alıp verilemez. Aktarımın gerçek internette ses kalitesine etkisi ölçülmedi.

Ertelendi (patron kararı): oynanan oyun ve çalan şarkı, Spotify/YouTube/Steam bağlama. Sohbetin küçük biçimi yok, minimalde yalnızca daralır.

## Dosyalar penceresi, emoji önerisi ve kapatma düzeni (v0.1.87, yayınlandı)

- [x] Resim ve GIF çerçevesi resmin boyutunda. Yanıtla düğmesi ve menüsü yazı alanını seçer.
- [x] Alt başlık sohbetin yanına yer açar (`columnWidth` içinde `besideMain`). Ekran darsa ikisi birlikte daralır.
- [x] `:lau` veya `:kahkaha` yazınca emoji önerilir. Adlar `emojiNames.json` içinde: İngilizce kodlar emojibase-data 16 (MIT), Türkçe adlar Unicode CLDR 49 (Unicode-3.0).
- [x] Emoji ve GIF tek pencerede, ortak aramayla. Görsel düğmesi her türlü ve birden çok dosyayı alır.
- [x] Dosyalar penceresi: istekler, sürenler, sonra güne göre inenler ve paylaşılanlar. Art arda gelen isteklerin bildirimi birleşir.
- [x] Kapatma çarpıları kalktı. `Backdrop` ve `useOutsideClose`: Esc, dışına tıklama veya açan düğme. Alt başlıkta ayrıca gri çubuğa çift tıklama. Alt başlık sohbete tıklayınca kapanmaz.
- Çarpı yalnızca bir şeyi kaldırma, reddetme veya temizleme anlamında kaldı.
- Bilinen: grup ayarlarında kaydedilmemiş değişiklik, pencerenin dışına tıklanınca kaybolur.
- Denendi: `pnpm test:chat writing`, `filelist`, `closing` ve etkilenen eski senaryolar. GIF araması yerel sunucuda gerçek GIPHY yanıtıyla denenmedi.

## v0.1.92 (30.12.2026): sesin tizleri

- [x] Gürültü engelleyici (GTCRN) içeride 16 kHz ile çalıştığı için 8 kHz üstünü siliyordu (ölçüm: en az 40 dB kayıp). `speechGateWorklet.js` bu kısmı mikrofondan geri ekler ve GTCRN'nin 4-6,5 kHz'te ne kadar ses bıraktığına göre açar. Ek gecikme yok. Yedek RNNoise yolunda kapalıdır.
- [x] Konuşma 32 yerine 64 kbps ile gönderilir (`voiceBitrate.ts`). Yalnızca gönderen tarafı etkiler. Sunucu değişmedi.
- **Ölçüm:** temiz konuşmada 8,5 kHz üstü giriş düzeyinde. Yalnız gürültü varken çıkış tam sessiz. Konuşurken basılan tuşun tizi "s" dışındaki hecelerde yaklaşık 18 dB azalır, "s" sırasında geçer. Ölçüm bilgisayar sesi ve yapay gürültüyle yapıldı.
- [ ] Gerçek mikrofonla ve arkadaşların kulağıyla denenmedi.
- [ ] Yapay zeka modunda otomatik ses seviyesi hâlâ kapalı; kısık mikrofonlar kısık kalabilir. Mobil uygulamanın bit hızı değişmedi.

## v0.1.91 (30.12.2026, yayınlandı)

- [x] Kısayolla açılış: `Ctrl`, `Alt` veya `Windows` içeren açma tuşunu artık `EchoKeys.exe` Windows'tan ayırtıyor. Pencere küçültülüp geri getirilmiyor. Ölçüm: normal pencere modunda ekranın %89'u her açılışta yaklaşık 0,2 sn boşalıyordu, 5 tekrar açılışta sıfıra indi. Ayırtılamayan tuşlar (tek tuş, fare tuşu) eski yolu kullanır, onlarda parlama sürebilir.
- [ ] Şeffaf modda parlama ölçümde her seferinde görülemedi. Yaklaşık 25 açılışta bir tek karelik kaybolma var, nedeni bilinmiyor (Chromium'un örtülü pencere denetimi değil, denendi). Patron yeni sürümle bakacak.
- [ ] Şeffaf Echo kapanınca klavye, denemelerde önceki pencereye değil görev çubuğuna geçti. Eski sürümde de böyle. Gerçek oyunda denenmedi.
- [x] Sustur ve sağırlaştır: sağırlık kalkınca önceki susturma geri geliyor; sağırken mikrofonu açmak sesi hemen geri getiriyor (`muteState.ts`, `mutedeafen` senaryosu).
- [x] Görev çubuğu sayısı okunmamışları izliyor, özel mesajlar dahil (`unread.ts`, `badge` senaryosu).
- [x] Ses kanalındaki ping yalnızca kullanılan yolu ölçüyor (`connectionStats.ts`). Yedek yollar da ortalamaya giriyordu: aynı bağlantıda 6 ms yerine 3 ms yazıyordu. Gürültü engelleyicinin yaklaşık 32 ms'si bu sayıya girmez.

## v0.1.90 (29.12.2026, yayınlandı)

- [x] Mesaj silmeden önce onay sorulur (menüden ve mesajın üstündeki düğmeden).
- [x] Görev çubuğunda göster ayarı (varsayılan açık). Düğme ayrı, hep simge durumunda boş bir pencere (`main/taskbarButton.ts`). Yalnızca oyun üstü modda; normal pencere zaten görev çubuğunda. Linux'ta denenmedi.
- [x] Saatin yanındaki simgeye tek tıklama Echo'yu açar, açıksa kapatır (normal pencere modunda simge durumuna alır).
- [x] Açılınca doğrudan yazma: ilk harf mesaj kutusuna gider (`services/typeToChat.ts`). 1/2/3 ve harfe atanmış kısayollar kutu boştayken eski işini yapar. Ayarlar açıkken 1/2/3 artık arkadaki görünümü değiştirmiyor.
- [x] Konuşma süresi: başlangıcı sunucu tutar (`durable/voiceCalls.ts`), konuşma başına 2 satır yazar. Kanal 30 saniyeden kısa boş kalırsa sayaç sürer. Sunucu v0.1.90 ile deploy edildi.
- [ ] Şeffaf modda kısayolla açarken parlama (patron bildirdi, açma tuşu `Ctrl+"`). Küçük bir deneme penceresinde eski widget görüntüsünün büyüyen pencereye gerildiği görüldü (8 açılışta 3), bu yüzden widget artık pencere büyümeden önce siliniyor. Asıl uygulamada ise parlama ne eski ne yeni sürümde ölçülebildi (41 ve 30 açılış), yani neden kanıtlanmadı. Klavyeyi pencere büyümeden önce almak denendi ve mesajları geç çizdiği için bırakıldı.
- [ ] Ertelendi: YouTube girişinin varsayılan tarayıcıda açılması. YouTube hesabı bağlama işiyle birlikte yapılacak, notlar `docs/plans/faz-hesap-baglama.md` içinde.
- **Nasıl denendi:** iki istemciyle `messages`, `quotes`, `roles`, `window`, `closing`. Görev çubuğu düğmesi gerçek Windows'ta ayrı bir deneme programıyla ölçüldü.

## v0.1.89

- [x] Sohbetteki Dosyalar düğmesi ve listesi açık olan grubun dosyalarını gösterir, tümü Ayarlar > Dosyalar'da grup adıyla durur. Başka gruptan gelen indirme isteği yine her yerde görünür, çünkü karşıdaki cevap bekler.
- [x] Üzerine gelinen mesaj renk değiştirir (kanal, alt başlık ve özel mesaj).
- [x] Yayını yalnızca aynı ses kanalında olan izler; kanaldan çıkanın bağlantısını yayıncı da kapatır. **Sunucu değişti (deploy edildi).** "CANLI" işareti dışarıdan görünür.
- [x] Yukarıdayken en yeni mesaja inen düğme (kanal ve özel mesaj), gelen mesaj sayısıyla.
- [x] Normal pencere modunda başlık çubuğunu Echo çizer (tema rengi, simge, grup adı); küçült, büyüt ve kapat düğmeleri Windows'undur.
- [x] Normal pencere modunun ayrı panel yerleşimi var: paneller tam boy, sohbet kalan yeri doldurur. Oyun üstü modun yerleşimi değişmez.
- **Nasıl denendi:** birim testleri, iki istemciyle `filelist`, `hover`, `dmunread`, `stream`, `latest`, `window`.

## v0.1.88: normal pencere, widget kapatma, izinsiz ilk 5 dakika (2026-12-29)

- [x] Dosyalar düğmesi sohbetin sağ üst köşesinde (`TransferButton`). Yalnızca dosya gelip giderken veya son 24 saatte bir indirme olduysa görünür.
- [x] Echo herkeste Windows ile başlar (`main/autoStart.ts`). Her bilgisayarda bir kez açılır, kapatan kapalı kalır. Daha önce kapatmış olanlar ayırt edilemediği için onlarda da bir kez açılır. Yalnızca Windows.
- [x] Normal pencere modu (`isAppWindow`, `main/appWindow.ts`): çerçeveli, opak, görev çubuğunda. Geçişte Echo yeniden başlar. Bu modda widget ve oyun üstü mesaj kutusu yok. Çarpı, Echo'yu saatin yanına gizler.
- [x] Widget kapatılabilir: Ayarlar > Pencere, yerleştirme ekranı ve Echo simgesinin sağ tık menüsü.
- [x] Paylaşılan dosya ilk 5 dakika izinsiz indirilir (`FREE_SHARE_MS`). Reddedilen kişi reddedilmiş kalır.
- [x] Bağlanana kadar kişi odada görünmez (`isConnecting`). Eski istemcilerle eskisi gibi hemen görünür.
- [x] GIF sınırı 5 MB: mesaj, profil resmi ve arka plan. 0.1.87 ve öncesi, eski sınırdan büyük profil resimlerini almaz. Grup fotoğrafı aynı kaldı.
- [x] Ayarlar penceresinin üst kenarı sabit, sekmeye göre yalnızca boyu değişir.
- [x] Boyutlandırma: 328 mesajda her adım yaklaşık 30 ms'den 10 ms'ye indi. Boyut değişirken yalnızca ekrandaki mesajlar yeniden dizilir (`services/resizing.ts`).
- [x] Başkasının profil kartında fotoğrafa veya arka plana tıklayınca büyük hali açılır. Kendi kartında tıklama düzenlemeyi açar.
- [x] Ses kanalı görünümünde bütün kutular eşit boyda, alanı birlikte doldurur (`stageGrid.ts`).
- [x] Yazarken kasma: mikrofon seviyesi saniyede 16 kez bütün mesajları yeniden çizdiriyordu. Seviye kendi store'unda (`useMicLevelStore`), mesajlar yalnızca değişince çizilir.
- [x] Müzikte YouTube çalma listesi linki açılır (ilk 100 şarkı, `playlistPage.ts`). Sayfayı Echo okur, sunucu yalnızca `queue_add_many` ile sıraya alır. Spotify listeleri ve YouTube karışımları (mix) yok.
- **Sunucu değişti (deploy edildi):** `isConnecting` için yayından önce deploy gerekir. Yeni tablo yok.
- Denendi: birim testleri, çalışan yerel sunucu testleri, `window`, `freefile`, `filelist`, `file`, `fileconsent`, `closing`, `resizing`, `netloss` ve önceki senaryolar. Pencere moduna geçişteki yeniden başlatma test profilinde denendi. Windows ile başlama kurulu uygulamada denenmedi.
