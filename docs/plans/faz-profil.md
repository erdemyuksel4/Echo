# Faz: Profiller, kendi tema renklerin, serbest kısayollar ve ses ayarları

Durum: **onaylandı (28.12.2026)**, hepsi tek yayında çıkacak. İstekler yan sohbetten aktarıldı.

## 1. Küçük düzeltmeler

- **Ping:** Hem `VoicePanel` hem `VoiceStageView` gösteriyor; yalnızca soldaki ses kutusunda kalır. Aynı bilginin iki kez yazdığı başka yerler de taranır (ses odası düğmeleri iki yerde olduğu için dahil).
- **Çıkış sesi:** Çıkan kişi kendi özel sesini duymaz. Diğerlerinde adı ses bitene kadar odada kalır ve yeşil çerçevesi yanar. Aynı çerçeve giriş sesinde de yanar, mikrofon kapalıyken de. Mikrofon yine hemen kesilir.

## 2. Kendi tema renklerin

- Ayarlar > Görünüm'e "Kendi temam": üç renk (arka plan, panel, vurgu). Hazır altı tema kalır.
- Diğer tonlar bu üç renkten üretilir (`packages/shared/src/themes.ts`). Yazı okunmaz hale gelirse ton otomatik düzeltilir (4,5:1, testli).

## 3. Ses ayarları

- Ses odasında tek "Ses düzeyleri" listesi: her kişi, müzik botu, izlenen yayın, bildirim sesleri, giriş/çıkış sesleri.
- Giriş/çıkış sesi mikrofon bağlantısından geldiği için o sırada kişinin ses düzeyi, giriş/çıkış ayarıyla çarpılır. Hepsi cihazda hatırlanır.

## 4. Serbest kısayollar ve oyunda bas-konuş

- Her tuş veya birleşim atanabilir: tek harf, yalnızca Alt, F tuşları, fare yan tuşları.
- Şu anki yöntem (`globalShortcut`) atanan tuşu diğer uygulamalardan alır: M atanırsa M hiçbir yerde yazılmaz. Yalnızca Alt gibi tuşları da kabul etmez.
- **Karar (Discord'daki gibi, tuş engellenmez):** .NET ile küçük yardımcı program (`EchoUpdater` gibi). Raw Input ile dinler, tuşu engellemez, bırakıldığını da bildirir; böylece bas-konuş oyunda da çalışır. Yalnızca atanan tuşları Echo'ya iletir, hiçbir tuşu kaydetmez. Kanca, oyuna müdahale, yönetici izni yok.
- Echo'da yazı yazarken tek tuşluk kısayollar çalışmaz. Başka uygulamada yazarken tuş hem yazılır hem kısayolu çalıştırır; atarken bunun uyarısı gösterilir.
- Yardımcı çalışmazsa Alt/Ctrl'li kısayollar eski yöntemle sürer. Alt+E'de eski yöntem kalır.

## 5. Profil kartı

- Ayarlar > Profil: ad, profil fotoğrafı, arka plan fotoğrafı, 200 karakter açıklama. Fotoğraflar GIF olabilir.
- Kişiye sol tıklayınca küçük kart açılır (sohbet, üyeler, ses odası, özel mesaj). Fotoğraf uygulamadaki her yerde harfin yerini alır. GIF yalnızca kartta ve üzerine gelince oynar.
- Sınırlar (varsayım): fotoğraf 256x256, GIF en fazla 1 MB; arka plan 600x240, GIF en fazla 2 MB.
- **Saklama:** Sunucuda tutulmaz. Kişi başına cihazda tek profil (IndexedDB); yenisi gelince eskisi silinir. Profil sahibinin imzasını taşır, alan taraf doğrular.
- **Aktarma:** Sunucu yalnızca küçük "profilim değişti" bilgisini iletir, dosyalar cihazdan cihaza gider (`p2pFileTransfer` altyapısı). Çevrimdışı kişinin profili, onda kayıtlı olan ortak bir üyeden alınabilir.
- **Silme:** Gruptan çıkınca, o gruptaki arkadaş olmayanların profilleri silinir. Çıkan kişi için diğer üyelerde de aynısı olur. Çevrimdışıyken çıkanlar sonraki bağlantıda temizlenir.
- **Arkadaş (patronun kararı):** Özel mesajlaşmada (DM) olan kişi. Birini DM'den silmek, onun profilinin ve yazışmanın bizden tamamen silinmesi demektir. Hâlâ ortak grupta olan kişinin profili, grup üyesi olduğu için durur.
- Silinen profil yalnızca güncel Echo'dan silinir; karşı tarafın kopyalamış olabileceği görsel geri alınamaz.

## Riskler

- Yardımcı program virüs programlarında uyarı çıkarabilir (imzasız). LoL/Vanguard tepkisi hakkında resmi bilgi yok, garanti verilemez.
- Yönetici olarak açılan oyunda tuşlar büyük olasılıkla gelmez.
- Doğrudan bağlantı kurulamayan iki kişide profil görselleri gelmeyebilir; harf görünür.

## Sıra ve test

Bütün bölümler bitince tek yayın.
tip kontrolü, lint, birim testleri, 2-3 istemciyle deneme, ses senaryoları. Bölüm 4 ayrıca gerçek klavye olaylarıyla.
