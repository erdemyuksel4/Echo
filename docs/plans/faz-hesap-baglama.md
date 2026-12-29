# Spotify ve YouTube hesabı bağlama planı

Durum: **ertelendi** (patron, 29.12.2026: "ileride YouTube'u bağlayınca bu cloud işine gireriz"). Başlamak için patronun hesapları gerekiyor (AGENTS.md §3).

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

## YouTube girişi hakkında notlar (29.12.2026)

- İstek: "YouTube ile Giriş" Echo'nun penceresinde değil, kişinin varsayılan tarayıcısında açılsın.
- Bugün giriş `main/musicPlayer.ts` içindeki `openGoogleLoginWindow` ile `persist:youtube` oturumunda yapılıyor. Şarkıları çalan gizli pencere ve `openPlaylist` aynı oturumu kullanıyor. Tarayıcıdaki oturum buraya geçmez, bu yüzden yalnızca bağlantıyı tarayıcıda açmak işe yaramaz.
- Google masaüstü uygulamaları için sistem tarayıcısı, `127.0.0.1` dönüş adresi ve PKCE istiyor, gömülü pencerede OAuth'a izin vermiyor (developers.google.com/identity/protocols/oauth2/native-app).
- Onaylanmamış uygulama 100 kişiyle sınırlı ve uyarı ekranı gösteriyor. "Testing" durumunda izin ve yenileme jetonu 7 günde düşüyor (support.google.com/cloud/answer/7454865 ve 15549945).
- Doğrulanacak: `youtube.readonly` hassas izin sayılıyor mu (Cloud Console gösterir). Jetonun youtube.com sayfasında oturum açtığına dair bir bilgi bulunamadı, bu yüzden Premium ile reklamsız çalma büyük ihtimalle bu yolla olmaz.
- Karar bekleyen: Premium için içerideki giriş de kalsın mı, yoksa yalnızca tarayıcıdan bağlama mı olsun.
- İlk adım: patron Google Cloud'da proje ve "Desktop app" türünde OAuth istemcisi açar, YouTube Data API v3'ü etkinleştirir.
