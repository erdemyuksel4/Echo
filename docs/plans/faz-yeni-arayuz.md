# Faz: Yeni Arayüz (yüzen widget)

Durum: **onaylandı, kod tamam; gerçek masaüstünde ve oyunda deneme bekliyor**

## Hedef

Masaüstü uygulamasının tüm ekranları patronun verdiği referans görseldeki dile geçer; eski lacivert, ince çizgili görünüm kalkar. Uygulamanın arkasında zemin yoktur: paneller doğrudan masaüstünün üzerinde yüzer. Küçük hali her zaman diğer uygulamaların üstünde, ekran kenarında bir widget gibi durur; kısayolla Steam arayüzü gibi tam haline açılır. Sohbet, ses ve yayın özellikleri aynı kalır.

## Görsel dil

| Öğe | Karar |
| --- | --- |
| Zemin | Yok; pencere saydam, paneller arası boşluktan masaüstü görünür |
| Panel | `#2e2f35`, 24 px köşe, yumuşak gölge, paneller arası 12 px boşluk |
| Panel başlığı | `#1f2024`, kalın ve büyük başlık |
| İç kart | `#383a40`, 14 px köşe |
| Ana düğme | `#7289da`, tam yuvarlak (hap) |
| İkincil düğme, rozet | `#2b2c31`, tam yuvarlak |
| Vurgu renkleri | Mercan, mor, yeşil, sarı, mavi (avatar, grup simgesi, durum) |
| Ayraç | Çizgi yerine ton farkı ve boşluk |

Düğme üzerindeki yazıların kontrastı okunabilirlik için ölçülür (en az 4.5:1); gerekirse mavi tonu biraz koyulaştırılır. Discord logosu veya görselleri kopyalanmaz.

## Pencerenin halleri

| Hal | İçerik | Fare ve klavye |
| --- | --- | --- |
| Pasif | Ekran kenarında yalnızca sestekilerin avatarı ve adı, konuşanda yeşil; altında okunmamış sayısı | Tıklamalar alttaki oyuna/uygulamaya geçer, odak almaz |
| Açık | Hafif karartılmış ekranın üzerinde yüzen paneller: gruplar, kanallar, sohbet, üyeler, ses ayarları | Klavye ve fare Echo'dadır; oyun arkada çalışmaya devam eder |

- İki hal de her zaman üsttedir. Üzerine gelince açılan ses kartı ve tıklayarak açma kalktı.
- Açma/kapama kısayolu: varsayılan **Alt+E**, ayarlardan değiştirilir. Aynı kısayol veya Esc kapatır; Esc önce açık olan pencereyi/menüyü kapatır. Shift+Tab, Steam ile çakıştığı için kullanılmaz.
- Kısayol başka bir uygulamadaysa kayıt başarısız olur; kullanıcı uyarılır ve yeni kısayol seçmesi istenir.
- Kısayol çalışmasa da erişim kaybolmasın diye tepsi menüsünde "Echo'yu aç", "Ayarlar" ve "Çıkış" bulunur; tepsiye çift tıklama da açar.
- Widget'ın kenarı ve yüksekliği açık haldeyken sürüklenerek ayarlanır, yeri hatırlanır, ekran dışında kalırsa geri alınır.
- Seste değilken pasif halde yalnızca okunmamış sayısı görünür; o da yoksa ekranda hiçbir şey görünmez.
- Pencere çerçevesi ve görev çubuğu simgesi yoktur. Windows ile başlatma ayarı zaten var; bu yolla açılınca sessizce pasif halde başlar.
- İlk kurulum ve karşılama ekranı açık halde gelir ve kısayolu tanıtır.

## Oyunlar ve hile korumaları

- Echo ayrı ve sıradan bir penceredir. Oyuna kod eklenmez, oyun belleği okunmaz, oyuna yapay tuş/fare girdisi gönderilmez.
- Kısayol işletim sisteminin normal kaydıyla alınır (`globalShortcut`); klavye dinleyicisi (hook) kurulmaz.
- Echo ekran kaydından, Görev Yöneticisi'nden veya hile korumalarından **gizlenmez**. "Uygulama gibi görünmemesi" yalnızca görünüm hissidir.
- Hiçbir hile koruması için garanti verilemez.

## Pencere yaklaşımları

1. **Hal değiştiren tek pencere (öneri).** Ses bağlantısı ve sohbet verisi zaten bu pencerede yaşıyor; hal değişince hiçbir bağlantı kopmaz.
2. **Ana pencere + ayrı widget penceresi.** İkisi aynı anda görünebilir, ama tüm ses ve sohbet durumunun iki pencere arasında sürekli eşlenmesi gerekir.

Electron belgesinden doğrulananlar (uygulamada henüz denenmedi):

- Pasif hal: `setIgnoreMouseEvents(true)`, `setFocusable(false)`, `showInactive()`. Görev çubuğu: `setSkipTaskbar(true)`.
- `globalShortcut.register()` kısayol alınamazsa `false` döner.
- Saydam pencere kenarından boyutlandırılamaz. Açık halde pencere bulunduğu ekranı kaplar, paneller onun içinde yer alır; bu yüzden pencere boyutlandırmaya gerek kalmaz.

## Yaklaşımlar (görünüm)

1. **Yalnızca renk paletini değiştirmek.** Hızlı, ama yerleşim aynı kalır; referansa benzemez.
2. **Ortak parça seti + ekran ekran geçiş (öneri).** Renkler tek yerde tanımlanır; Panel, Kart, Düğme, Avatar, Pencere parçaları bir kez yazılır ve her ekran bunlara taşınır. Mantık koduna dokunulmaz.
3. **Arayüzü sıfırdan yazmak.** En serbest yol, ama ses, yayın ve sohbet davranışlarını bozma riski yüksek.

## Adımlar ve dosyalar

Yollar `apps/desktop/` altındadır.

1. **Temel:** `tailwind.config.js`, `src/renderer/src/index.css`, yeni `components/ui/` parçaları.
   Pencere: `src/main/index.ts`, `src/preload/index.ts`, `src/preload/index.d.ts` (saydam çerçevesiz pencere, hal değiştirme, kısayol, tepsi menüsü). İlk iş, hal değiştirme, tıklama geçirme ve odak davranışını küçük bir denemeyle doğrulamak.
   Yeni `components/widget/` (pasif widget) ve ayarlarda kısayol seçimi.
2. **Ana ekran:** `App.tsx`, `Sidebar`, `ChannelList`, `VoicePanel`, `MemberList`. Ses kanalı kartında katılımcı avatarları ve "Katıl" düğmesi bulunur.
3. **Sohbet:** `ChatArea`, `ChatMessageItem`, `DmChatArea`, `ThreadPanel`, `GiphyPicker`.
4. **Ana sayfa:** `DirectMessagesView` gelen kutusuna dönüşür: okunmamış DM'ler ve "Tümünü temizle".
5. **Ses ve yayın:** `VoiceStageView`, `ScreenShareViewer`, `ScreenSourcePickerModal`, çizim ve uzaktan kontrol katmanları.
6. **Pencereler:** ayarlar, karşılama, grup ekleme/silme, müzik, tanılama, güncelleme bildirimi, sağ tık menüleri.

Dokunulan büyük dosyalar (`SettingsModal` 1389, `VoiceStageView` 895, `ChatArea` 831 satır) görünüm parçalarına bölünür.

## Kapsam dışı

- Mobil uygulama ve `EchoUpdater` penceresi (ayrı iş).
- Sunucu değişikliği. Bu yüzden grup simgelerinde "5 çevrimiçi" sayısı ve bütün gruplardan bahsetmeleri toplayan gelen kutusu yoktur: istemci yalnızca açık olan grubun canlı verisini alıyor.
- YouTube/Google giriş penceresi (içeriği Google'a ait).

## Riskler

- Özel (exclusive) tam ekran oyunlarda widget görünmeyebilir veya açılınca oyun simge durumuna inebilir; oyun "kenarlıksız pencere" modunda olmalı. Oyunla denenmeden kesin değil.
- Açık haldeyken oyun durmaz; çevrimiçi oyunda karakter savunmasız kalır.
- Alt+E, kayıtlı olduğu sürece başka uygulamalarda çalışmaz (bazılarında menü kısayoludur). Türkçe klavyede AltGr+E ile (€) çakışmadığı denenecek.
- Hep üstte duran saydam pencerenin oyun kare hızına etkisi ölçülecek.
- Linux'ta Wayland her zaman üstte özelliğini desteklemiyor; orada widget normal pencere gibi davranır. Genel kısayol da masaüstünün iznine bağlıdır.
- `backgroundThrottling` kapalı olduğundan küçük halde gereksiz çizim yapılmamasına dikkat edilir.
- Küçük ekranlarda (1366×768) üye paneli gizlenip düğmeyle açılacak.
- Gölge ve geçişler oyun sırasında ekran kartını yormamalı: bulanıklık (`backdrop-blur`) ve sürekli animasyon kullanılmaz.
- Masaüstünün arayüz testi yok; hatalar elle denemeyle yakalanır.

## Test

- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm test:voice`.
- Her ekranın 1366×768, 1920×1080 ve 2560×1440 ekran görüntüsü.
- Elle: hal geçişlerinde sesin kopmaması, pasif halde tıklamanın alttaki uygulamaya geçmesi, kapatınca odağın oyuna dönmesi, kısayol çakışması, iki ekran, %125/%150 ölçek, kenarlıksız oyun.
- Elle: mesaj, DM, alt mesaj, dosya/GIF, ses kanalı, kamera, ekran paylaşımı, müzik, ayarlar.
- Çalışma `faz-yeni-arayuz` dalında yapılır; hepsi bitince tek sürüm olarak yayınlanır, yarım görünüm kullanıcılara gitmez.
