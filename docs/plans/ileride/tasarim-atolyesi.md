# Tasarım atölyesi planı

Durum: ertelendi, kesin değil (29.12.2026). Patron yeniden açmadan başlanmaz. Kod yazılmadı.

## Hedef

Herkes Echo'nun görünümünü kod yazmadan, hazır modülleri seçip düzenleyerek kursun. İsteyen, belirli sınıflar için kısa CSS yazsın. Tasarım tek dosya olarak paylaşılsın. JS eklentisi yok.

## Ne görünecek

Echo'nun kendisi açıkken sağda bir düzenleme paneli açılır. Bir modüle tıklayınca ayarları gelir, değişiklik anında görünür. Geri al, varsayılana dön ve kaydet vardır.

- **Modüller:** gruplar, kanallar, ses paneli, kullanıcı kartı, sohbet, mesaj, yazma alanı, alt başlık, üyeler, widget.
- **Her modülde:** hazır görünümler (ör. mesaj: kart, sıkışık, balon), renk, köşe, boşluk, yazı boyutu, saydamlık, arka plan resmi, göster/gizle.
- **Düğmeler:** yazma alanı ve kullanıcı kartındaki düğmelerin sırası ve görünürlüğü.
- **Yerleşim:** bugünkü sürükleme ve boyutlandırma aynen kullanılır.
- **CSS (gelişmiş):** her modülün altında kapalı duran bir alan.

## CSS'in sınırları

- Yalnızca bizim verdiğimiz sabit sınıflar: ör. `.echo-message`, `.echo-message-name`, `.echo-channel`, `.echo-composer`, `.echo-button`. İçerideki Tailwind sınıfları adres sayılmaz, bu yüzden güncellemede tasarımlar bozulmaz.
- İzinli özellik listesi: renk, kenarlık, köşe, gölge, boşluk, yazı, saydamlık, geçiş, arka plan geçişi. Listede olmayan satır uygulanmaz ve nedeni yazılır.
- `url()`, `@import`, `@font-face`, `content` ve `position: fixed` yok. Bugünkü içerik politikası her https resmine izin verdiği için `url()`, tasarımı yazana kimin ne zaman Echo açtığını bildirebilirdi. Arka plan resmi dosyadan seçilir ve tasarımın içine gömülür.
- CSS metin olarak eklenmez. Ayrıştırılır, denetlenir ve kurallar yeniden yazılır.

## Korunan bölümler

Tasarım bunlara uygulanmaz: dosya isteği ve izin pencereleri, grup silme, giriş ve cihaz eşleme, güncelleme, tasarım atölyesinin kendisi. Tasarım yüzünden Echo kullanılamaz olursa gizlenemeyen bir kısayol ve tepsi menüsündeki "Varsayılan görünüm" geri döndürür.

## Yöntem

- `packages/shared`: sürüm numaralı `Design` şeması (zod) ve eski sürümü yeniye çeviren okuyucu. Bilinmeyen alan atılır, bozuk dosya reddedilir.
- Renkler bugünkü tema değişkenlerini (`--ink`, `--panel`, `--accent`...) kullanır. Yeni değişkenler köşe, boşluk ve yazı için eklenir.
- Tasarım cihazda saklanır, sunucuya gitmez. Paylaşım `.echo-tema` dosyasıyla olur, en çok 2 MB.
- Yeni bağımlılık gerekmiyor: CSS'i tarayıcının kendi `CSSStyleSheet` nesnesi ayrıştırır.

## Aşamalar

1. **Temel:** sabit sınıflar, `Design` şeması, renk/köşe/boşluk/yazı ayarları, atölye paneli, kaydet ve geri al.
2. **Modüller:** hazır görünümler, düğme sırası, göster/gizle, arka plan resmi.
3. **CSS ve paylaşım:** CSS alanı, dışa ve içe aktarma, içe almadan önce önizleme.

Her aşama tek başına yayınlanabilir.

## Riskler

- Bileşenlerde doğrudan yazılmış 500'den fazla durum rengi ve beyaz/siyah kullanımı var. Açık renkli temada okunmayan yazı çıkabilir. İlk aşamada yalnızca seçilen modüllerin renkleri değişkene çevrilir, okunurluk düşükse atölye uyarır.
- Sabit sınıflar bir söz olur: adları sonradan değiştirilemez. Bu yüzden az sayıda sınıfla başlanır.
- Kötü tasarım düğmeyi yanıltıcı gösterebilir. Korunan bölümler ve izinli özellik listesi bunu sınırlar, tamamen yok etmez.

## Test

- Birim: şema, eski sürümden çevirme, CSS denetimi (yasak özellik, `url()`, kaçışlı yazım, sınıf dışı seçici).
- İki istemci: tasarımı dışa aktar, diğerinde içe al, yeniden başlat, varsayılana dön; ayrı penceredeki panelde de uygulanması.
- Ekran görüntüsü: koyu, açık ve yüksek karşıtlıklı üç örnek tasarım.
