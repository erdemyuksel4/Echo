# Faz 15 — Discord'dan mesaj yedeklemeyi kapatma ve kayıtlı kopyaları silme

Durum: **onaylandı, uygulandı ve deploy edildi** (2026-12-01).

## Hedef

1. Discord'dan gelen hiçbir mesaj artık Echo'ya kaydedilmesin.
2. Daha önce Discord'dan kaydedilmiş kopyalar canlı sunucudan kalıcı olarak silinsin.

## Kapsam

Kapanan (yalnızca Discord → Echo):
- Geçmiş aktarımı (`fetchDiscordChannelHistory`) ve canlı mesaj çekme (`syncDiscordMessages`).

Açık kalan:
- Echo → Discord mesaj gönderimi.
- Discord çevrimiçi üyeler / ses odaları göstergesi ve kanal eşleme.
- Discord ayarları (sunucu kimliği, bot anahtarı).

## Silinecekler (geri alınamaz)

| Veri | İşlem |
| --- | --- |
| `external_source = 'discord'` olan mesajlar (silinmiş işaretliler dahil) | Satır silinir; yazar adı, avatar adresi, metin ve Discord ek bağlantıları satırla gider |
| Bu mesajlara verilen tepkiler (Echo kullanıcılarınınkiler dahil) | Silinir |
| Bir Discord mesajına verilmiş Echo yanıtlarındaki alıntı (yazar adı + ilk 100 karakter) | Alıntı ve bağlantı boşaltılır, yanıtın kendisi kalır |
| Bir Discord mesajının altına yazılmış Echo alt mesajları | Silinmez, ana kanala taşınır |

Discord ekleri yalnızca `cdn.discordapp.com` bağlantısı olarak tutuluyor; `attachments` tablosunda silinecek dosya yok.

Bot'un düz mesaj olarak Discord'a gönderdiği (webhook başarısız olduğunda) metinler geri içeri alınmış olabilir. Bu kopyalar da `discord` işaretli olduğu için silinir; asıl Echo mesajı kalır.

Dokunulmayacaklar: Echo'da yazılan mesajlar (Discord'a gönderilmiş olanlar dahil, bunlar işaretlenmiyor), DM'ler, kanallar (Discord'dan oluşturulanlar dahil), üyeler, yüklenen dosyalar, Discord sunucusundaki mesajlar.

## Önce düzeltilmesi gereken hata

`messages` tablosunda `thread_id`, `thread_count`, `thread_last_reply_at` sütunlarını ekleyen kod yok (Faz 14, commit `143be05`). Kod bu sütunlara yazıyor ve okuyor; bu haliyle mesaj gönderme ve geçmiş yükleme sunucuda hata vermeli. Koddan görülüyor, henüz çalıştırılarak doğrulanmadı. Canlıdaki sürümün bu kodu içerip içermediği de bilinmiyor. Deploy'dan önce üç sütun korumalı `ALTER TABLE` ile eklenecek.

## Dokunulacak dosyalar

- `apps/server/src/durable/discordPurge.ts` (yeni): silme mantığı, tek işlem (transaction) içinde, tekrar çalışması zararsız.
- `apps/server/src/durable/GroupDO.ts`: eksik sütunlar, açılışta silme çağrısı, mesaj çekme kodunun kaldırılması, 6 saniyelik yoklamanın 60 saniyeye çıkarılması (artık yalnızca çevrimiçi göstergesi için).
- `apps/server/test/`: silme mantığı için gerçek SQLite (`node:sqlite`) ile test.
- `apps/desktop/.../DiscordSyncModal.tsx`: "Discord mesajları Echo'ya gelir" diyen metinler.
- `docs/PROGRESS.md`.

## Silme canlıda nasıl çalışacak

Durable Object'ler tek tek listelenemez. Her grup nesnesi deploy sonrası ilk uyandığında (bağlantı veya en geç 24 saatlik alarm) kendi Discord satırlarını siler ve silinen sayıyı loglar.

## Riskler

- Silme geri alınamaz; yedek alınmayacak.
- Uzun süredir uyumayan bir grupta silme 24 saate kadar gecikebilir.
- `pnpm release` her şeyi (`git add .`) commit'ler; henüz commit edilmemiş `CLAUDE.md` de sürüme girer.

## Test

1. `pnpm typecheck`, `pnpm lint`, `pnpm test`.
2. `wrangler dev` ile yerel çalıştırma: mesaj gönderme, geçmiş yükleme, örnek Discord satırlarının silinmesi.
3. Deploy sonrası `wrangler tail` logu ve uygulamadan kontrol.

## Ek (2026-12-01): eşlemenin tamamen kaldırılması

Patron talebi: "discordla eşleme özelliği sonucu olan her şeyi pasifleştir, discord öncesi gibi olsun". Bu, yukarıdaki "Açık kalan" listesini geçersiz kılar. Hiçbir veri silinmez; Discord'un oluşturduğu kanallar gizlenir.
