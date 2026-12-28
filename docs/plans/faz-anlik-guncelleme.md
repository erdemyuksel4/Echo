# Anlık güncelleme ve "neler yeni" ekranı

- **Hedef:** Kimse eski sürümde kalmasın. 15 dakikalık kontrol döngüsü kalkar, sunucu yeni sürümü anında haber verir.
- **Patronun kararları:** Güncelleme boştayken kendiliğinden kurulur. `RELEASE_NOTIFY_SECRET` üretilip Cloudflare'e ve `.dev.vars` dosyasına eklenir.
- **Kontrol:** Açılışta, sunucu haber verince ve kopan bağlantı geri gelince (haber kaçmış olabilir). Başarısız indirme artan aralıkla yeniden denenir.
- **Boşta:** 1 dakika boyunca ses odası, izlenen yayın, açık ya da ayrılmış panel, yarım yazı, bekleyen mesaj ve paylaşılan dosya yok. Bir sürüm en çok bir kez kendiliğinden kurulur, başarısız kurulum döngüye girmez. Yalnızca Windows.
- **Neler yeni:** `releaseNotes.json`. Yeni işin notu `next` altına yazılır, `pnpm release` sürüm numarasını koyar, not yoksa durur. Ekran güncellemeden sonra bir kez çıkar.
- **Sunucu:** Haber son 7 günde bağlanan herkese gider (önce 48 saatti, uzun süre açık kalan uygulama atlanıyordu). Ek satır veya istek yok.
- **Riskler:** Kurulum oyundayken de olabilir, gerçek oyunda denenmedi.
