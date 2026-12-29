# Değişiklik Talepleri (Change Requests)

Mimariyi değiştirmeyi veya ARCHITECTURE.md kapsamına yeni bir şey eklemeyi öneren talepler burada toplanır.
Patron onaylamadan uygulanmaz.

## Oyun içi basılı tutarak konuşma (onaylandı 28.12.2026, bkz. plans/faz-profil.md)

- **Neden ayrı parça gerekiyor:** Electron'un `globalShortcut`'ı tuşa basıldığını bildirir, bırakıldığını bildirmez.
- **Öneri:** .NET ile küçük yardımcı program (EchoUpdater gibi). Windows Raw Input (`RIDEV_INPUTSINK`) ile arka planda dinler, yalnızca atanan tuşun basıldı/bırakıldı bilgisini Echo'ya iletir. Klavye kancası, oyuna müdahale ve yönetici izni yok.
- **Önerilmeyen:** `uiohook-napi` ve benzerleri; native modüldür ve sistem geneli klavye kancası kurar.
- **Doğrulanmadı:** Yönetici olarak açılan oyunda çalışması (büyük olasılıkla çalışmaz), Vanguard'ın tepkisi (resmi bilgi bulunamadı).

---

## Bilinen Hatalar (Faz 4 Medya — Düşük Öncelik)

- **Görsel yükleme hatası:** `uploadImageAttachment()` çağrısı hata veriyor. Muhtemel neden: `wrangler dev` çalışmıyor olabilir veya `/api/groups/:id/attachments` endpoint CORS/auth sorunu yaşıyor. Faz 8 cilalama aşamasında incelenecek.
- **Giphy — "sonuç bulunamadı":** `/api/giphy/search` proxy'si `GIPHY_API_KEY` ortam değişkeni olmadan fallback public key'i dönemiyor veya Giphy isteği hata alıyor. Faz 8'de debug edilecek.

---

## Tasarım atölyesi (ertelendi, kesin değil — 29.12.2026)

- Hazır modüllerle kod yazmadan arayüz tasarlama, belirli sınıflar için sınırlı CSS, dosyayla paylaşım. JS eklentisi yok.
- Plan: `docs/plans/ileride/tasarim-atolyesi.md`. Patron yeniden açmadan başlanmaz.

---

## Bot ve eklenti yazma (ertelendi, kesin değil — 29.12.2026)

- Kişisel eklenti, tek kişinin bilgisayarında çalışan grup botu ve kendi sunucusunda çalışan bot.
- Plan: `docs/plans/ileride/bot-ve-eklentiler.md`. Patron yeniden açmadan başlanmaz.
