# İsim rengi ve yazı tipi, yazı biçimleri, anket

- **İsim stili:** Herkesin rengi önce kullanıcı kimliğinden rastgele çıkar ve herkeste aynı görünür. Ayarlar > Profil'den renk ve yazı tipi seçilir. Seçim grup sunucusunda üyenin yanında saklanır (`member.style`), iki cihazdan yenisi geçerlidir. Yazı tipleri Windows'ta hazır olanlardır, indirme yoktur.
- **Yazı biçimleri:** İç içe biçimler, başlık, küçük yazı, alıntı, madde. Yazı kutusunda "Aa" menüsü ve Ctrl+B/I/U. Görsellere spoiler (dosya adı `SPOILER_` ile başlar, Discord'daki gibi). Spoiler metni bildirimlerde ve alıntılarda gizlenir.
- **Anket:** Soru, 2-10 seçenek, süre (1 saat - 2 hafta), çoklu seçim, oyu geri alma, erken bitirme. Yalnızca grup kanallarında. Anket bir mesajdır; eski sürümler ve mobil, soruyu ve seçenekleri düz yazı olarak görür ama oy veremez.
- **Sunucu yükü:** Oy başına en fazla 10 satır yazılır ve gruba tek yayın gider. Süre sonu için alarm yoktur, istemci bitiş zamanına bakar.
- **Riskler:** Eski sunucu yeni olayları bilmez; sürümden önce sunucu canlıya alınmalı.
- **Test:** Şema, biçim ve sunucu birim testleri; `chat-e2e` içinde `polls` ve `styles` senaryoları.
