# Oyun içi bildirim

- **Hedef:** Oyundayken gelen mesaj duyulsun ve görülsün. Patronun seçimi: daha güçlü ses, oyunun üstünde kısa süreli kutu, çalışmayan "Masaüstü Bildirimleri" ayarının düzeltilmesi.
- **Ses:** Sohbet ekranda değilken yeni, güçlü bir ses çalar. Sohbet açıkken eski yumuşak ses kalır.
- **Kutu:** Var olan göstergede (`OverlayWidget`) gönderen ve mesajın başı 6 saniye görünür, en fazla 3 mesaj. Tıklamaları engellemez. Ayarlar > Widget'tan kapatılır.
- **Dosyalar:** `services/alert.ts`, `services/sound.ts`, `services/messageAlerts.ts`, `stores/useAlertSettingsStore.ts`, `stores/useMessagePopupStore.ts`, `OverlayWidget.tsx`, `OverlaySettings.tsx`, `SettingsModal.tsx`, `useDmStore.ts`.
- **Riskler:** Yayın yapanın ekranında mesaj görünür (kapatma ayarı var). Özel tam ekran oyunlarda hiçbir pencere görünmez, orada yalnızca ses işler.
- **Test:** Birim testleri, `chat-e2e` içinde `alerts` senaryosu (iki istemci, hoparlöre giden sinyal ölçülür).
