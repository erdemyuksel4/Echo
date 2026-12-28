# Faz: Denetim düzeltmeleri (güvenlik ve hatalar)

Durum: **onaylandı (28.12.2026)**. Patronun kararı: bütün fazlar bitince tek yayın. Aşağıdaki üç kararda öneriler geçerli.

v0.1.80 taramasında bulunan sorunların sıralı düzeltme planı. **[D]** yerel sunucuda veya tarayıcıda denenip doğrulandı, **[K]** yalnızca koddan görüldü. [K] olanlar düzeltilmeden önce yeniden üretilir; üretilemezse düzeltilmez, raporda belirtilir.

Düzeltmelerin çoğu yeni karar değildir: `ARCHITECTURE.md` zaten yazılı mesajda uçtan uca şifreleme olmadığını, DM için ortak grup gerektiğini, davetin iptal edilebildiğini ve TURN bilgisinin yaklaşık 1 saatlik olduğunu söylüyor. Kod bu kararlardan sapmış.

## 3 karar (öneriler geçerli)

1. **Sahte şifreleme.** Öneri: yeni mesajlarda kaldır, "uçtan uca şifreli" ifadelerini sil. Eski mesajlar okunmaya devam eder. Diğer seçenek gerçek şifrelemedir: ayrı ve büyük bir iştir, mimari değişir, yeni katılan geçmişi okuyamaz.
2. **Davet kodları.** Öneri: bütün grupların kodu bir kez yenilensin, sahibi için "Kodu yenile" ve "Gruptan çıkar" eklensin. Sonucu: daha önce paylaşılmış kodlar çalışmaz, yenisini göndermek gerekir. Üyeler etkilenmez.
3. **DM kuralı.** Öneri: ortak grubu olanlar **veya** önceden yazışmış olanlar yazışabilsin. Mimari yalnızca ortak grup diyor; harfiyen uygulanırsa gruptan ayrılan arkadaşla eski sohbet kilitlenir.

## Her fazda geçerli kurallar

- Hepsi tek dalda (`faz-denetim`), en sonda tek yayın. Önce sunucu deploy edilir, sonra masaüstü yayınlanır.
- Sunucu, kurulu v0.1.80 istemcileriyle çalışmaya devam eder. Yeni şema alanları isteğe bağlıdır.
- Sıra: önce hatayı gösteren test, sonra düzeltme. Saf mantık `packages/shared` içinde veya küçük sunucu dosyalarında birim testli; Durable Object davranışı `live-voice.spec.ts` gibi yerel sunucu testleriyle. Yeni bağımlılık eklenmez.
- Her faz sonunda: tip kontrolü, lint, testler, iki istemciyle elle deneme, `docs/PROGRESS.md`.

## Faz 0: Eldeki işi bitir

`faz-denetim`, `fix-ses-hayaleti` dalının üstüne kurulur ve onunla birlikte yayınlanır. O dal şunları içeriyor, planda tekrar edilmez:

- [D] Doğrulanmamış bağlantıya grup mesajı gitmesi
- [K] Ses odasında hayalet kişi

Yayından önce, dışarıdan dinleme denemesi bu dalda tekrarlanır.

## Faz 1: Güvenlik ve hesap kaybı

| İş | Nasıl | Dosyalar |
|---|---|---|
| [D] Tahmin edilebilen davet | Rastgele gizli parça (`crypto.getRandomValues`, en az 80 bit), tek seferlik geçiş (`data_migrations`), yenileme ve süre kontrolü. Yalnızca sahip yeniler. | `GroupDO.ts`, yeni `durable/invites.ts`, `services/invite.ts` |
| Gruptan çıkarma (karar 2) | Üyelik silinir, bağlantıları kapanır, kod aynı anda yenilenir | `GroupDO.ts`, `UserDO.ts`, üye menüsü |
| [D] Yabancıdan DM | Kural alıcının `UserDO`'sunda uygulanır; gönderen, alıcı kabul ettikten sonra kaydeder. Kişi başı hız sınırı. | `UserDO.ts`, yeni `durable/dmPolicy.ts` |
| [D] Kanalda olmayanın ses bağlantısı | Sunucu, gönderen ile hedef aynı ses kanalında değilse iletmez; istemci de kanalda olmayanın teklifini reddeder. Müzik botu yolu korunur. | `musicBot.ts`, `GroupDO.ts`, `webrtc.ts` |
| [K] Yayın izleme isteği | Önce kimin izleyebilmesi gerektiği mevcut arayüzden doğrulanır, sonra aynı kontrol eklenir | `GroupDO.ts`, `screenShare/transport.ts` |
| [K] TURN'ü herkesin alabilmesi | En az bir gruba üye olma şartı ve kişi başı sınır. Süre 24 saatten kısaltılır; önce Cloudflare dokümanından, süresi dolan bilginin süren görüşmeyi kesip kesmediği doğrulanır. Bilgiler konsola yazılmaz. | `index.ts`, `iceServers.ts`, `webrtc.ts` |
| [K] Cihaz eşleme | Güvenli rastgele kod, adres başına deneme sınırı, kod tek kullanımlık, şifreli paket alındığında silinir | `UserDO.ts`, `index.ts` |
| [K] Açık uçlar | `/api/dm/check` kaldırılır (hiçbir istemci kullanmıyor, kimlerin ortak grubu olduğunu sızdırıyor). Giphy ve müzik aramasını v0.1.80 imzasız çağırıyor: şimdi hız sınırı konur ve yeni istemci imza gönderir, imza herkes güncellenince zorunlu olur. | `index.ts` |
| [K] Hesap kaybı | Kimlik dosyası geçici dosya + yeniden adlandırma ile yazılır, yedeği tutulur. Dosya bozuksa yeni hesap ekranı değil, kurtarma ekranı çıkar; var olan kimliğin üstüne yazılmaz. | `main/identity.ts`, `OnboardingModal.tsx` |

**Kabul:** Ayrılan veya çıkarılan kişi eski kodla giremez. Ortak grubu ve geçmişi olmayan kişinin DM'i reddedilir. Kanal dışından gelen ses teklifi hedefe ulaşmaz. Bozuk kimlik dosyası eski hesabı silmez.

## Faz 2: Sohbet

1. **Şifrelemeyi kaldır (karar 1).** Yeni mesaj düz metin gider; `e2eeService` yalnızca eski mesajı okur. Rozet, DM başlığı ve Ayarlar'daki ifadeler kalkar, yerine "mesajlar sunucuda saklanır" bilgisi gelir. (`ChatArea`, `ChatMessageItem`, `DmChatArea`, `SettingsModal`)
2. **Buna bağlı hatalar:**
   - [D] Uzun mesaj: gerçek sınır 4000 karakter olur; kutuda sayaç görünür, sınır aşılınca gönderme kapanır.
   - [K] Bahsetme ve bildirim: tek ortak fonksiyon (`packages/shared`), `@herkes` ve `@everyone` birlikte. Eski istemciden gelen şifreli mesaj önce çözülür.
   - [K] Düzenleme kutusu, yanıt önizlemesi ve metin içindeki GIF/resim bağlantıları okunur metinle çalışır.
3. **[K] Kaybolan mesaj:** Her mesaj istemci numarasıyla gider ve sunucu onaylayana kadar "gönderiliyor" görünür. Bağlantı yoksa bekler, reddedilirse "gönderilemedi, tekrar dene" çıkar. Sunucu aynı numarayı ikinci kez kaydetmez (yeni sütun, ek satır yazımı yok). DM'de de aynısı.
4. **[K] Sunucu hataları görünür olur:** hız sınırı ve ret mesajları kullanıcıya gösterilir.
5. **[K] Alt başlıklar:** silinen yanıt hemen kaybolur, sayaç düşer.
6. **[K] Çevrimdışıyken kaçan değişiklikler:** yeniden bağlanınca silinenler temizlenir, 100'den fazla kaçan mesajda boşluk kalmaz.
7. **[D] Kod bloğu** satır ortasında da tanınır; `__x__` biçimlenir.

**Kabul:** 4000 karakterlik Türkçe mesaj gider. Bağlantı kesikken yazılan mesaj bağlanınca bir kez ulaşır. Bahsedilen kişi okunur bildirim alır. Eski şifreli mesajlar okunur.

## Faz 3: Dosya, DM ve bağlantı

- **[D] 16 MB üstü dosya:** `profileTransfer.ts`'deki akış kontrolü örnek alınır: parça gönderilmeden sonraki okunmaz, bitiş işareti son parçadan sonra gider. Aktarımlar kişi + numara ile ayrılır; aynı dosyayı iki kişi indirebilir. Zaman aşımı ve bağlantı kapatma eklenir. Eski istemciyle uyum için mesaj biçimi değişmez.
- **[D] DM ikinci cihaz:** mesaj ve okundu bilgisi gönderenin bütün cihazlarına gider.
- **[K] DM eksikleri:** yeniden bağlanınca açık sohbet tazelenir, kişi adı yerine kimlik numarası görünmez, teslim hatası yutulmaz.
- **[D] Yanlış saat:** istemci, sunucu saatine göre farkı hesaplayıp imzayı onunla atar. Deneme sayacı bağlantı açılınca değil, giriş kabul edilince sıfırlanır.
- **[D] Silinmiş grup:** olmayan gruba bağlanan `4003` ile kapatılır (eski istemci de bu kodda durur). Sunucuda olmayan grup, liste başarıyla alındıysa kenar çubuğundan kalkar.
- **[K] Arka plandaki gruplar:** bütün gruplardan bildirim ve okunmamış sayısı gelir. Kodlamadan önce bağlantı/istek hesabı rapora yazılır.

**Kabul:** 30, 60 ve 200 MB dosya bozulmadan iner. Saati 5 dakika yanlış olan bilgisayar bağlanır. Silinen grup sürekli yeniden deneme yapmaz.

## Faz 4: Ses, yayın ve Electron sağlamlığı

- [K] Ses: dolu kanala geçerken eski kanaldan düşme, silinen kanalda kalan kişiler, silinen "Genel Ses" kanalının geri gelmesi, kanalda olmayanın müzik yönetmesi, sıra uzunluğu sınırı, tekrar katılanın yeniden karşılanması.
- [K] Yayın: açılmayan yayında zaman aşımı ve hata mesajı, kısa kopmada izleyicinin düşürülmemesi, sunucu uykusundan sonra sonradan gelenin yayını görmesi.
- [K] Ana pencere: `will-navigate` ve yeni pencere engeli, çöken arayüzde pencerenin yeniden yüklenmesi (görünmez pencere tıklamaları engellemesin), IPC gönderen kontrolü, YouTube oturumunda izin reddi.
- [K] Kimlik: özel anahtarın arayüze verilmesi (`identity:exportFull`) kalkar; cihaz eşleme şifrelemesi ana süreçte yapılır. `safeStorage` yoksa düz metin saklama kullanıcıya bildirilir.

**Kabul:** 8 ses senaryosu geçer. Arayüz süreci elle öldürülünce uygulama geri gelir. Pencereye bırakılan dosya sayfayı değiştirmez.

## Faz 5: Kota, temizlik ve araçlar

- [K] Konuşma durumu SQLite'a yazılmaz (yalnızca susturma, sağırlaştırma, kamera). En büyük gereksiz yazım kaynağı bu; önce/sonra satır sayısı ölçülür.
- [K] Var olmayan gruba istek tablo ve günlük alarm oluşturmaz; silinen grubun alarmı kalkar.
- [K] Ek dosyada bildirilen boyut değil, gerçek boyut sayılır. Bütün olaylara hız sınırı. Bozuk zarf (`null`) hata fırlatmaz.
- [K] Silinen mesajın içeriği ve ekleri sunucudan da silinir.
- Paketler: `hono` ve `semver` güncellenir. Yüksek seviyeli `zod` açığının düzeltmesi 4.x'te, projede 3.x var. Önce bizi etkileyip etkilemediğine bakılır; hemen alınacak önlem, ayrıştırmadan önce mesaj boyutu sınırıdır. Büyük sürüm geçişi gerekirse ayrı iş olur.
- `pnpm release`: `main` dışında veya beklenmeyen değişiklik varken durur; testler geçmeden yayınlamaz.
- [K] Küçükler: grup kurma sınırının hata anında açık kalması, üyeliğin grubun kendisinden doğrulanması, imza isteğinin yalnızca bilinen biçimleri imzalaması, geçersiz hex girdisi, `http` bağlantıya tıklayınca sessiz kalma, ses kanalından çıkarken 300 ms'lik zamanlayıcı yarışı, sunucu sağlık bilgisindeki sabit sürüm numarası.
- Güncelleme günlüğüne boyut sınırı, repodaki `apps/updater/obj/` çıktısının takipten çıkarılması. `EchoUpdater.exe`'nin hâlâ kullanılıp kullanılmadığı araştırılır; kaldırma ayrıca sorulur.

**Kabul:** 10 dakikalık sesli görüşmede konuşma kaynaklı satır yazımı 0. `pnpm audit --prod`'da `hono` ve `semver` uyarısı kalmaz, `zod` için karar raporda yazılıdır.

## Faz 6: Mobil

Masaüstü ve sunucu oturduktan sonra. Mobil şu an protokolün gerisinde:

- [D] DM bağlantısı imzayı adres parametresinde göndermediği için reddediliyor.
- [K] Ses mesajları yanlış alan adlarıyla gidiyor (`isMuted`; `channelId` eksik), resim yükleme biçimi uyuşmuyor, gelen DM bazen yanlış kişiye yazılıyor, eski şifreli mesajlar çözülmüyor.
- Protokol örnekleri `packages/shared`'dan üretilip Dart testlerinde kullanılır; uyumsuzluk bir daha sessizce oluşmaz.

**Kabul:** Gerçek telefonda grup sohbeti, DM, resim ve sesli kanal çalışır. Bunun için patronun telefonu gerekir.

## Bu planda olmayanlar

- **Kod imzası sertifikası:** ücretli. Ücretsiz önlem: GitHub hesabında iki adımlı doğrulama (patron kontrol eder).
- **DM'lerin 90 gün sonra silinmesi:** mimaride açık değil ve veri siler, ayrıca sorulur.
- **`i18n` sözlüğü ve büyük dosyaların bölünmesi:** hata değil. Dokunulan bölümler küçük dosyalara ayrılır, toplu taşıma yapılmaz.

## Riskler

- **Karışık sürüm:** Arkadaşlar farklı zamanda güncellenir. Her fazda v0.1.80 istemcisi yeni sunucuyla denenir.
- **Ses kontrolleri:** Fazla sıkı kontrol görüşmeyi bozabilir. Faz 1'deki ses değişikliği, 8 ses senaryosu geçmeden yayınlanmaz.
- **Geri dönüş:** Şema değişiklikleri yalnızca ekleme olduğu için önceki sunucu sürümü geri yüklenebilir. İki istisna geri alınamaz: yenilenen davet kodları ve silinen mesaj içeriği.
- **Aynı klasörde iki oturum:** Faz 0 bitmeden başlanmaz.
