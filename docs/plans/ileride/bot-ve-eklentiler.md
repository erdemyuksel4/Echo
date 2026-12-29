# Bot ve eklenti planı

Durum: ertelendi, kesin değil (29.12.2026). Patron yeniden açmadan başlanmaz. Kod yazılmadı.

## Hedef

İsteyen kendi eklentisini veya botunu yazsın. Kod Echo'nun Cloudflare sunucusunda değil, kişinin bilgisayarında ya da kendi sunucusunda çalışsın.

## Üç tür

| Tür             | Nerede çalışır                         | Kim görür         | Örnek                            |
| --------------- | -------------------------------------- | ----------------- | -------------------------------- |
| Kişisel eklenti | Yükleyen herkesin kendi bilgisayarında | Yalnızca yükleyen | Her gün rastgele YouTube videosu |
| Grup botu       | Seçilen tek kişinin bilgisayarında     | Bütün grup        | Müzik, zar, hatırlatıcı          |
| Sunucu botu     | Sahibinin kendi sunucusunda, 7/24      | Bütün grup        | Haber, oyun sunucusu durumu      |

## Grup botu: herkes mi, tek kişi mi?

Tek kişi çalıştırır, sonucu diğerlerine iletir. Herkes aynı kodu yürütürse rastgele sonuç herkeste farklı çıkar, bot aynı mesajı kişi sayısı kadar atar ve yavaş bilgisayar geride kalır.

Müzik botu bugün böyle çalışıyor: sunucu çalan bilgisayarı seçiyor (`pickMusicHost`), o bilgisayar sesi diğerlerine gönderiyor. Bu, bütün botlara genelleştirilir.

- Sunucu botu yükleyip "bilgisayarımda çalışabilir" diyen çevrimiçi kişilerden birini seçer.
- O kişi çıkınca sıradaki devralır. Botun küçük durumu (en çok 32 KB) devretmek için saklanır.
- Kimse yoksa bot çevrimdışı görünür. Kesintisiz bot isteyen kendi sunucusunda çalıştırır.

## Uçtan uca şifreleme

En önemli karar bu. Mesajlar şifreli olduğu için botun mesaj okuması, çalıştığı bilgisayarın veya sunucunun okuması demektir.

- Bot varsayılan olarak yalnızca kendi komutlarını (`!zar 20`) alır. Komutu yazan kişinin Echo'su onu bota ayrıca şifreler.
- Bütün mesajları okumak ayrı bir izindir, kanal başına verilir ve kanalda herkese görünür.
- Bot kendi kimlik anahtarıyla üye olur, kimsenin anahtarını kullanmaz. Üye listesinde "Bot" yazar, roller ve yetkiler ona da uygulanır.

## Eklenti nasıl yazılır

Bir klasör: `echo.json` (ad, sürüm, komutlar, istenen izinler) ve tek bir JavaScript dosyası. Arayüzünü hazır parçalarla çizer (kart, liste, düğme, resim, video), kendi HTML'ini basamaz.

Kütüphanenin ilk hali küçük tutulur: `onCommand`, `sendMessage`, `showCard`, `storage`, `schedule`, `fetch`. Açılan her komut ileride de çalışmak zorundadır.

## Güvenlik

- Eklenti ayrı ve kapalı bir ortamda çalışır: Node, dosya sistemi, anahtarlar ve Echo'nun kendi kodu yok. Çekirdekle yalnızca denetlenmiş mesajlarla konuşur. Bugünkü sıkı Electron ayarları gevşetilmez.
- İzinler yüklerken tek tek sorulur: mesaj gönderme, mesaj okuma, belirli internet adresleri, ses odası.
- İnternet erişimi yalnızca `echo.json` içinde yazan adreslere olur.
- Yavaşlayan veya çöken eklenti durdurulur, Echo etkilenmez.
- Güncelleme yeni izin isterse kendiliğinden kurulmaz.
- Paket yazarın anahtarıyla imzalanır. İmza kimin yazdığını gösterir, zararsız olduğunu göstermez.

## Dağıtım

Başta yalnızca dosyayla veya bağlantıyla. Mağaza yok: denetim ve sorumluluk ister.

## Sunucuya yükü

Eklenti kodu Cloudflare'de çalışmaz. Bot mesajları normal mesaj sayılır, bu yüzden bota ayrı hız sınırı konur (ör. dakikada 20 mesaj) ve grup başına bot sayısı sınırlanır. Kesin sayılar başlarken hesaplanır.

## Aşamalar

1. **Kişisel eklentiler:** kapalı ortam, izin ekranı, küçük kütüphane, örnek "günün videosu". Sunucuda değişiklik gerekmez.
2. **Sunucu botu:** bot kimliği ve üyeliği, komutların bota şifrelenmesi, küçük bir Node kütüphanesi.
3. **Grup botu:** çalıştıracak kişinin seçimi ve devri. Müzik botu bu yapıya taşınır.
4. **Sesli botlar:** ses odasına ses gönderme.

## Riskler

- Kapalı ortamın kurulumu en zor ve en kritik iş. Yöntem (gizli sandbox penceresi veya iframe içinde Worker) başlamadan denenmeli.
- Botu çalıştıran kişi, botun çıktısını değiştirebilir. Para veya yetki dağıtan bot bu yüzden kişisel bilgisayarda güvenilir olmaz.
- YouTube gibi sitelerin kuralları ve anahtarları eklenti yazarının sorumluluğundadır. Eklentinin içine gömülen anahtarı indiren herkes görebilir.
- Mobil uygulama eklentileri çalıştırmaz, yalnızca bot mesajlarını gösterir.

## Başlamadan verilecek kararlar

1. Botlar bütün mesajları okuma iznini hiç alabilecek mi?
2. Bota kim yetki verir: yalnızca kurucu mu, "botları yönet" yetkisi olan herkes mi?
3. İlk aşama kişisel eklenti mi, sunucu botu mu?
