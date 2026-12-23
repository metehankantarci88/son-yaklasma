# Son Yaklaşma — proje notları

Tarayıcıda çalışan, yandan görünüşlü 2B uçuş oyunu. Oyuncu LTZA'dan kalkar, 7 halkadan geçer ve LTZB pist 09'a iner. Kütüphane ve derleme adımı yok: düz HTML + CSS + tek bir JS dosyası, `<canvas>` üzerinde çiziliyor.

## Çalıştırma
- En kolayı: `index.html` dosyasına çift tıkla.
- Yerel sunucu ile: `npx serve .` ya da `python -m http.server 8000`, sonra `http://localhost:8000`.

## Dosyalar
- `index.html` — brifing, rapor ve duraklatma kartları, dokunmatik düğmeler, canvas.
- `style.css` — kartlar ve düğmeler. Renkler `:root` içinde token olarak tanımlı.
- `game.js` — tüm oyun. `/* ---------- Bölüm ---------- */` yorumlarıyla bölümlere ayrılmış:
  - **World**: `terrain(x)`, `ground(x)`, pistler (`RWA`, `RWB`), `AIM` (PAPI / teker koyma noktası), su seviyesi.
  - **Aircraft**: `AC` sabitleri (kütle, kanat alanı, CD0, K, itki), V-hızları, halkalar (`RING_X`, `RING_OFF`).
  - **Aerodynamics**: `aero(p)` → hücum açısı, CL/CD, taşıma, sürükleme, stall.
  - **Simulation step**: `step(dt)` yer ve hava fiziği; `touchdown()`, `crash()`, `finish()`.
  - **Warnings**: STALL, PULL UP, GEAR, VFE, VLE.
  - **Camera / Scenery / HUD**: çizim. HUD gerçek PFD düzenini taklit eder (hız ve irtifa şeritleri, VSI, yapay ufuk, PAPI, sistem paneli).
  - **Input / Flow / Loop**: klavye ve dokunmatik, oyun durumu (`brief`, `fly`, `paused`, `crashed`, `done`), `requestAnimationFrame` döngüsü (kare başına 4 alt adım).

## Kurallar
- Arayüz metinleri Türkçe. Avionik uyarı etiketleri gerçek kokpitlerdeki gibi İngilizce (STALL, PULL UP, GEAR...).
- Fizik SI birimleriyle (m, m/s, N) hesaplanır. Ekranda havacılık birimleri gösterilir: kt, ft, fpm, NM (`KT`, `FT`, `FPM`, `NM` sabitleri).
- `P.y` tekerin yere değdiği noktanın yüksekliğidir. Uçak bu noktanın etrafında döner.
- Uçak küçük ölçekte görünmez olmasın diye en az `plScale()` ölçeğiyle çizilir. Bu yüzden uçağa bağlı efektlerde `plK()` çarpanı kullanılır.
- Renkler kesit haritası (sectional chart) esinli: rota ve halkalar eflatun, meydanlar mavi, arazi yükseklik bantları.
- Font: B612 / B612 Mono (Airbus kokpit ekranları için tasarlanmış font).

## Test
Otomatik test yok. Değişiklikten sonra oyunu açıp kalkış, halkalar ve iniş akışını dene. Tarayıcı konsolunda hata olmamalı.
