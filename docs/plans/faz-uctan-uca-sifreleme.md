# Uçtan uca şifreleme planı

Durum: patron 28.12.2026'da onayladı. Sürüm A ve B birlikte v0.1.85 ile yayınlanıyor; eski sürümler `MIN_APP_VERSION` ile yazamaz.

## Hedef

Mesaj metni, dosyalar, anketler ve alıntılar yalnızca konuşmadaki cihazlarda açılsın. Sunucu ve Cloudflare yalnızca şifreli veri görsün. Anahtar hiçbir zaman sunucuya açık gitmesin (eski yöntemin hatası buydu, sunucu anahtarı hesaplayabiliyordu).

## Yöntem

1. Her kişi, cihazındaki Ed25519 anahtarından bir X25519 anahtarı türetir (`@noble/curves`, zaten kurulu). Özel anahtar ana süreçten çıkmaz.
2. **DM:** İki kişinin ortak sırrından (X25519 + HKDF) AES-256-GCM anahtarı.
3. **Grup:** Rastgele bir grup anahtarı. Sahibinin veya bir üyenin cihazı onu her üyeye ayrı ayrı şifreleyip sunucuya bırakır. Biri çıkınca veya çıkarılınca yeni anahtar üretilir.
4. Mesajın kimden, hangi kanala, hangi sürüm anahtarla yazıldığı şifrelemeye bağlanır; sunucu mesajı başka yere taşıyamaz.
5. **Kişi doğrulama:** `userId` açık anahtarın özetidir, istemci bunu denetler. Böylece sunucu araya kendi anahtarını koyamaz.

## Değişecek davranışlar

- Sunucunun metni okumasını gerektiren özellikler eklenemez (Discord köprüsü zaten kaldırılmıştı). Anket soruları şifrelenir, oy sayımı sunucuda kalır.
- Gruba yeni giren, katılmadan önceki mesajları ancak bir üye eski anahtarları ona iletirse okur. Önerilen: iletilsin (Discord'daki gibi geçmiş görünür).
- Mobil uygulama ve eski masaüstü sürümleri şifreli mesajı okuyamaz.
- Eski mesajlar sunucuda düz metin kalır, 90 günde silinir.
- Sunucu şunları görmeye devam eder: kim, ne zaman, hangi kanala, ne büyüklükte yazdı; adlar, tepkiler ve oy sayıları.
- Kimliğini kaybeden kişi eski mesajlarını açamaz.

## Yayın sırası

1. Sürüm A: şifreli mesajı okuyabilir, henüz düz yazar.
2. Herkes A'ya geçince sürüm B: her mesajı şifreli yazar, düz metne geri dönmez. Anahtar yoksa mesaj gitmez ve nedeni yazılır.

## Dosyalar

`packages/shared/src/crypto/`, `main/identity.ts`, `preload/`, `services/{messageText,websocket,dmWebsocket}.ts`, `GroupDO.ts`, `UserDO.ts` (yalnızca şifreli anahtar paketlerini saklar), mobil sonra.

## Riskler ve test

- En büyük risk: anahtar ulaşmayınca mesajların okunamaması. Çevrimdışı üye, yeni üye, çıkarılan üye, iki cihaz ve yeniden kurulum ayrı ayrı test edilir.
- Test: birim testleri (değiştirilmiş, taşınmış, yanlış anahtarlı mesaj açılmamalı), iki ve üç istemcili senaryolar, sunucu veritabanında düz metin arama.

## Sürüm A'da kesinleşenler

- **Biçim:** `e2ee:v2:<anahtar>:<IV + şifreli gövde>` (`packages/shared/src/sealedFormat.ts`). Gövdede metin, dosya bilgileri, anket metni ve alıntı var (`schemas/sealed.ts`).
- **Grup anahtarının kimliği** anahtarın özetidir, sunucu başka anahtar veremez. Paketler (`KeyStore`, `keys.*` olayları) her üyeye ayrı şifrelenir.
- **Dosyalar** kendi anahtarıyla şifrelenip yüklenir, anahtar adresin `#key=` kısmında ve yalnızca şifreli gövdededir.
- **DM** mesajı iki tarafın açık anahtarını taşır, ikisi de kullanıcı kimliğiyle doğrulanır.

## Sürüm B'de yapılanlar

- Gönderme, düzenleme, anket ve alıntı şifreli (`services/sealing.ts`). Anahtar yoksa mesaj gitmez ve nedeni yazar.
- Görseller şifreli dosya olarak yüklenir; anahtarı mesajın içindedir.
- Gruba yeni giren, çevrimiçi kimse anahtarı vermezse yeni anahtar üretir (`keys.fetch` içinde `needsNew`). Eski mesajları, anahtarı bilen biri gelince açılır.
- Ortak grubu kalmayan kişinin açık anahtarı sunucudan alınır ve `userId` ile doğrulanır.
- En yüksek anahtar numarası cihazda durur (`key-epochs.json`); daha eskisiyle yazılmaz.
- 30.12.2026'dan sonra düz gelen mesajın yanında açık kilit görünür.
- `MIN_APP_VERSION` altındaki uygulamalar yazamaz, şifreli metin yerine "güncelle" yazısını görür. Mobil uygulama sürüm bildirmediği için o da yazamaz.

## Bilinen sınırlar

- Üye listesini sunucu tutar. Ele geçirilmiş bir sunucu sahte üye ekleyip anahtar isteyebilir; bu kişi üye listesinde görünür. Kapatmak için güvenlik kodu karşılaştırma gerekir.
- Grup anahtarını bilen bir üye, sunucuyla birlikte başka üyenin adına mesaj uydurabilir (mesajlar ayrıca imzalanmıyor).
- Geçmişe dönük gizlilik yok: hesabın özel anahtarı çalınırsa eski mesajlar da açılabilir.
- Sunucu aynı şifreli mesajı aynı kanalda tekrar gösterebilir.
