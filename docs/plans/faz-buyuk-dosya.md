# Büyük dosya gönderme planı

Durum: onaylandı (29.12.2026), yazıldı. 500 MB üstü dosyalar aktarma sunucusundan geçmez.

## Hedef

10 GB ve üstü dosyalar kişiden kişiye, belleği doldurmadan ve kaldığı yerden devam ederek gitsin.

## Davranış

1. Dosya sohbete eklenince hemen kart çıkar. Dosyanın tamamı önceden okunmaz.
2. Biri "İndir" deyince dosya sahibine istek gider: "Ayşe, film.mkv (10 GB) indirmek istiyor". Kabul veya reddeder.
3. Kabul kişi ve dosya başına bir kez verilir, devam ederken yeniden sorulmaz.
4. İki taraf da çevrimiçiyken aktarılır. Biri çıkınca durur, ikisi de gelince kendiliğinden devam eder. Echo veya bilgisayar yeniden başlasa da sürer.
5. İndiren duraklatabilir veya iptal edebilir. Sahibi istediği an tek kişiye ya da herkese göndermeyi iptal edebilir.
6. Aynı dosyanın tek indirmesi olur. Düğmeye tekrar basmak yenisini açmaz, var olanı sürdürür. İnmişse "Klasörde göster" çıkar.

## Yöntem

- **Paketler:** 4 MB'lık paketler. Her paketin özeti denetlenir, bozuk paket yeniden istenir. Bellekte aynı anda birkaç paket durur.
- **Diske yazma:** Ana süreç İndirilenler klasöründe tek bir `.echo-part` dosyasına yazar, bitince gerçek adını verir. İptalde yarım dosya silinir. Bir aydır ilerlemeyen yarım dosyalar için temizleme düğmesi çıkar, kendiliğinden silinmez.
- **Devam:** Hangi paketlerin tamam olduğu cihazda saklanır. Bağlanınca indiren yalnızca eksikleri ister.
- **Gönderen:** Dosyanın yolu ana süreçte saklanır. Dosya taşınmış veya değişmişse aktarım durur ve nedeni yazar.
- **Güvenlik:** Renderer dosya yolu veremez, yalnızca kullanıcının seçtiği dosyayı paylaşır. Gelen dosya adı temizlenir, dosya kendiliğinden açılmaz. Boş disk alanı baştan denetlenir. Kabul edilmemiş istek veri alamaz.
- **Sunucu:** Yalnızca istek, kabul ve bağlantı sinyallerini taşır. Dosya sunucuya yüklenmez, yeni tablo gerekmez.

## Dokunulacak yerler

`packages/shared` (sinyal şemaları), `apps/desktop/src/main` (dosya okuma/yazma, IPC), `preload`, `p2pFileTransfer.ts`, dosya kartı, istek penceresi, `updates.ts`.

## Riskler

- **TURN kotası:** Doğrudan bağlanamayan iki kişi arasında dosya Cloudflare TURN'den geçer. Ücretsiz kota ayda 1.000 GB ve sesle ortak. Öneri: 500 MB üstü dosyalar yalnızca doğrudan bağlantıyla gitsin; kurulamazsa nedeni yazılsın.
- Yeni aktarımı eski sürümler anlamaz, karta "güncelle" yazısı düşer.
- Aktarım yükleme hızını kullanır. Ses odasındayken yavaşlatılır, etkisi ölçülür.

## Test

- Birim: eksik paket hesabı, bozuk paket, onaysız istek, tekrar basma, ad temizleme.
- İki istemci: ortada kapatıp açma, sahibin iptali, duraklatma, iki kez "İndir".
- 3 GB'lık gerçek dosya: bellek kullanımı ve sonuç dosyasının özeti.

## Bu işte yok

Özel mesajda dosya, klasör gönderme, sahibi yokken başka birinden indirme.
