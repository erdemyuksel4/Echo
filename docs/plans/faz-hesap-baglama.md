# Spotify ve YouTube hesabı bağlama planı

Durum: patronun kararını ve hesaplarını bekliyor (AGENTS.md §3: yeni hesap ve dış servis).

## Hedef

Ayarlar > Bağlantılar'da "Spotify bağla" ve "YouTube bağla". Giriş, kişinin kendi tarayıcısında açılır; Echo içinde giriş sayfası açılmaz.

## Yöntem

OAuth 2.0 + PKCE. Ana süreç yalnızca giriş sürerken `127.0.0.1` üzerinde bir adres dinler, tarayıcı oraya döner. Jetonlar cihazda `safeStorage` ile saklanır, sunucumuza gitmez. Yalnızca okuma izni istenir. "Bağlantıyı kes" jetonları siler.

## Bilinen sınırlar (28.12.2026'da arandı)

- Spotify geliştirme modu: uygulama sahibinin Premium hesabı gerekir ve bir uygulamaya en fazla 5 kişi eklenebilir. Temmuz 2026'da geliştirici başına uygulama sayısı 25'e çıktı, kota ortak. 5'ten fazla kişi için ikinci uygulama gerekebilir; buna izin verildiği doğrulanmadı.
- YouTube: doğrulanmamış Google uygulaması uyarı ekranı gösterir, 100 kişiyle sınırlıdır. "Testing" durumunda giriş 7 günde düşer. `youtube.readonly` izninin koşulları resmi sayfadan henüz doğrulanmadı.
- YouTube'un "şu an ne izliyorum" bilgisi veren bir izni bilinmiyor, doğrulanacak. Listeler ve abonelikler okunabilir.

## Karar bekleyen

Bağlayınca ne olsun: (a) profilde "şu an dinliyor", (b) kendi listelerini müzik botunda açmak, (c) ikisi.

## Patronun yapacağı

Spotify Developer ve Google Cloud'da birer uygulama açıp istemci kimliğini vermek. İstemci kimliği gizli değildir; gizli anahtar gerekiyorsa sohbete yazılmaz.
