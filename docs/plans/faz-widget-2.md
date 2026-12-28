# Faz: Ayrılabilir widget'lar, sağ tık menüleri, sesler ve müzik botu

Durum: **onaylandı (28.12.2026)**. Üç yayın da tamam (ikinci ve üçüncü birlikte çıktı). Sonraki kararlar: ad "Echo" kaldı, ikon 2 numara Buz mavisi, tema renkleri ve atanabilir kısayollar eklendi, uzaktan kontrol ve ekrana çizim şimdilik kaldırıldı (aşağıdaki menü tablolarında da geçersiz), oyun içi bas-konuş ayrıca araştırılacak.

## Kararlar (patronun isteği)

- Müzik botunu odadaki herkes duyar.
- Her widget ve duruma özel sağ tık menüsü olur.
- Oyun içi bas-konuş, LoL'de hile sayılma riski varsa yapılmaz.
- Boş alanlara tıklayınca arkadaki uygulama tıklanabilir; ayarlardan açılıp kapanır.
- Grup fotoğrafı ve özel giriş/çıkış sesi (en fazla 3 sn) sunucuda saklanmaz.
- Bütün widget'lar ayrılabilir; gri çubuktan sürüklenir, çift tıkla yerine takılır, çarpı yoktur.

## Yayın 1: Hatalar ve hızlı düzeltmeler

### Müzik botu
Kodda bulunan nedenler:
1. `GroupDO.handleVoiceSignal`, bota giden sinyali müziği açan kişiye iletirken `targetBotId` alanını eklemiyor.
   İstemci (`websocket.ts`) bu alan olmadan sinyali bota vermiyor; dinleyici bağlantısı hiç kurulmuyor.
2. `main/musicPlayer.ts` `syncPlaybackStateInPage` betiğinde `as any` kalmış. Sayfada sözdizimi hatası verip
   hiç çalışmıyor (`vm.Script` ile doğrulandı). Şarkı bitince sıradakine geçme ve reklam algılama da bu betikte.
3. Teklif, oynatıcı hazır olmadan gelirse kayboluyor; şarkı değişince sayfa yenilendiği için bağlantılar siliniyor.

Çözüm: alanı sunucuda ekle (Zod şemasıyla); betikleri tip ifadesiz ayrı modüle taşı ve sözdizimi testi yaz;
teklifleri beklet, yeni sayfa yüklenince dinleyicilerin bağlantısını yeniden kur. Müziği açanın kendi ses ayarı
başkalarının duyduğu sesi değiştirmesin. `wrangler` dağıtımı gerekir.

### Metin kanalı
- Açılışta hep en altta; görseller geç yüklenince de altta kalır.
- Açılışta son 2 gün yüklenir (en fazla 100'erlik sayfalar). Daha eskisi yukarı kaydırınca gelir.
- Son görülen mesajdan sonra kırmızı çizgi ve "Yeni mesajlar". Son görülen mesaj kimliği cihazda saklanır.
  Kanaldan çıkınca veya mesaj gönderince çizgi kalkar. Özel mesajlarda da aynısı.

### Bildirim sesleri
Seste olduğun odada: yayın açma/kapama, bot katılma/ayrılma, kamera açma, sessize alma (yalnız kendin).
Dosya gerekmez, `sound.ts` üretir. Ayarlarda tek tek kapatılabilir. Aynı anda gelenler birleşir.

### Yayın ekranı
- Küçükken: tam ekran ve çarpı. Tam ekranken düğme yok; Esc veya çift tık çıkar.
- Kaydet, kontrol iste, çizim, ses düzeyi sağ tık menüsüne taşınır. Kayıt/kontrol sürerken küçük bir gösterge kalır.

### İkon
Seçilen ikon SVG'den 16-256 px `.ico` ve `.png` olarak üretilir, arka planı saydam, yazısız.

## Yayın 2: Widget'lar ve menüler

### Ayrılabilir widget'lar
- Sohbet penceresi altyapısı genelleştirilir: sunucular, kanallar, üyeler, sohbet, ses odası, yayın, gelen kutusu.
- Sürükleme yalnız gri çubuktan. Windows sürükleme alanı çift tıkı yuttuğu için çubuk JS ile sürüklenir, konum IPC ile
  ana sürece gider ve orada doğrulanır. Çarpı kalkar; çift tık veya sağ tık > "Yerine tak".
- Konum ve boyut widget başına hatırlanır. Ekran dışında kalırsa geri çekilir.
- Yayın widget'ı: "İzle" dedikten sonra başka görünüme geçince kendiliğinden küçük widget olur; geri dönünce yerine
  oturur. Elle de ayrılabilir. Bağlantı yeniden kurulmaz.

### Arkaya tıklama
Ayar: "Boş alanlara tıklayınca arkadaki uygulamaya geç". Açıkken yalnız panellerin üstü tıklanır
(`setIgnoreMouseEvents(true, { forward: true })`); karartma da kalkar, paneller açık kalır. Varsayılan açık.
Menü veya onay penceresi açıkken devre dışı.

### Sağ tık menüleri
Tek ortak bileşen; klavyeyle gezilir, ekran kenarına sığar, ayrı pencerelerde de çalışır.

| Yer | Öğeler |
|---|---|
| Mesaj | Yanıtla, Tepki ekle, Alt başlık aç, Metni kopyala, Düzenle*, Sil* |
| Görsel / GIF | Aç, Görseli kopyala, Kaydet, Bağlantıyı kopyala |
| Bağlantı | Tarayıcıda aç, Kopyala |
| Yazı kutusu | Kes, Kopyala, Yapıştır, Tümünü seç |
| Seçili metin | Kopyala, Alıntıla |
| Metin kanalı | Okundu say, Bildirimleri sustur, Yeniden adlandır*, Sil* |
| Ses kanalı | Katıl / Ayrıl, Yeniden adlandır*, Sil* |
| Kişi | Mesaj gönder, Bahset, Ses düzeyi, Sustur, Adı kopyala |
| Kendin | Mikrofon, Kulaklık, Kamera, Ayarlar |
| Müzik botu | Duraklat / Devam, Atla, Sıra, Ses düzeyi, Durdur |
| Ses odası | Mikrofon, Kulaklık, Kamera, Yayın aç, Müzik aç, Ayrıl |
| Yayın | Tam ekran, Kaydet, Kontrol iste, Çizim, Ses düzeyi, Ayır / Yerine tak, İzlemeyi bırak |
| Grup | Davet kodu, Okundu say, Sustur, Fotoğraf değiştir*, Ayrıl / Sil |
| Özel mesaj | Okundu say, Sustur |
| Gri çubuk / boş alan | Ayır / Yerine tak, Konumu sıfırla, Arkaya tıklama aç/kapat, Ayarlar |

`*` yalnız yetkisi olana görünür; yetkiyi yine sunucu denetler.

## Yayın 3: Grup fotoğrafı ve giriş/çıkış sesleri

### Giriş/çıkış sesi
- Ayarlar > Profil: ayrı ayrı giriş ve çıkış sesi seç, 3 sn'lik bölümü kırp, dinle, varsayılana dön.
- Ses yalnız kendi bilgisayarında durur, gürültü engellemeden sonra mikrofon yayınına karıştırılır. Sunucuya gitmez.
- Ses düzeyi eşitlenir. Mikrofon kapalıyken de çalar ama konuşma sızdırmaz.
- Çıkışta mikrofon hemen kesilir, bağlantı ses bitene kadar (en fazla 3 sn) açık kalır.
- Özel ses yoksa herkes için aynı varsayılan sesler. Uygulama çökerse çıkış sesi çalmaz.

### Grup fotoğrafı
- Yalnız grup sahibi değiştirir. İstemcide 256x256 WebP'ye küçültülür, en fazla 64 KB.
- Sahibin Ed25519 imzası, grup kimliği ve tarihiyle dağıtılır; alan herkes imzayı doğrular, en yenisi geçerlidir.
- Sunucu görüntüyü saklamaz, yalnız o an bağlı üyelere aktarır (boyut ve hız sınırıyla). Üyeler cihazında tutar;
  yeni gelen, bağlı bir üyeden ister. O an kimse bağlı değilse biri gelene kadar baş harf görünür.
- Yük: fotoğraf değişiminde üye sayısı kadar, katılımda en çok birkaç WebSocket mesajı; yazılan satır 0.

## Oyun içi bas-konuş: yapılmayacak
Tuşun basılı tutulduğunu oyundayken bilmek bütün tuşları dinlemeyi gerektirir. Riot, Vanguard için izin listesi
olmadığını yazıyor; bu yöntemin güvenli olduğunu söyleyen resmi bir kaynak bulunamadı. Ayrıca derleme isteyen ek paket
gerekir. Yerine öneri (onaya bağlı): Alt+E ile aynı Windows kısayol yöntemini kullanan, basınca mikrofonu açıp kapatan tuş.

## Riskler
- Üst üste çok saydam pencere oyunda kare hızını düşürebilir: açık pencere sayısına göre ölçülecek.
- Eski sürümler: yeni alanlar isteğe bağlı kalır. Müziği açan da dinleyen de güncel olmalı.
- Mobil uygulama bu fazda değişmez.

## Test
- Vitest: sinyal yönlendirme, betik sözdizimi, fotoğraf imzası/boyutu/yetkisi, okunmadı çizgisi, pencere sınırları.
- `pnpm test:voice` genişletilir: dinleyicinin bottan ve giriş sesinden gerçekten ses aldığı ölçülür.
- İki istemciyle elle: menüler, ayırma/takma, arkaya tıklama, yayın widget'ı.
- Her yayından önce typecheck, lint, test; ardından `pnpm release`.
