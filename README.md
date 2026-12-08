# FrameBoost AI

Videoning kadr tezligini (FPS) oshiradigan va tasvir sifatini yaxshilaydigan veb-platforma.
Loyiha **HTML, CSS va Vanilla JavaScript** asosida qurilgan. Backend, Docker yoki GPU talab qilinmaydi.

## Ishga tushirish (VS Code)

1. Loyiha papkasida terminalda bir marta: `npm install` (FFmpeg fayllarini `vendor/ffmpeg` ga nusxalaydi).
2. Papkani VS Code’da oching: `File → Open Folder → frameboost-ai`.
3. Tavsiya etilgan kengaytmani o‘rnating: **Live Server** (`ritwickdey.liveserver`). VS Code shuni taklif qiladi.
4. `index.html` faylini oching va pastki o‘ng burchakdagi **Go Live** tugmasini bosing.
5. Brauzer `http://127.0.0.1:5500` manzilida sahifani ochadi.

Live Server o‘rniga terminalda ham ishga tushirish mumkin (Python 3 kerak):

```bash
python -m http.server 5500
```

Keyin brauzerda `http://localhost:5500` ni oching.

> `index.html` ni to‘g‘ridan-to‘g‘ri (`file://`) ochish ham ishlaydi, lekin Live Server bilan ishlash qulayroq.

## Talablar

- Zamonaviy brauzer: Chrome, Edge yoki Firefox (WebAssembly va `requestVideoFrameCallback` qo‘llab-quvvatlanishi kerak).
- Node.js (LTS): faqat bir marta `npm install` uchun. Qayta ishlash paytida internet shart emas.

## Loyiha tuzilishi

```
frameboost-ai/
├── index.html          # Sahifa tuzilishi
├── css/
│   ├── base.css        # Dizayn o‘zgaruvchilari, tipografiya, tugmalar, layout
│   └── components.css  # Kartalar, yuklash, rejimlar, progress, natija, responsive
├── js/
│   ├── mp4-probe.js    # MP4/MOV konteyneridan aniq FPS o‘qish
│   ├── media.js        # Davomiylik, o‘lcham, FPS taxmini, formatlash
│   ├── processor.js    # Sozlamalar tekshiruvi, FFmpeg filtrlari, qayta ishlash, bekor qilish
│   ├── app.js          # Yuklash, sozlamalar, progress bosqichlari
│   └── compare.js      # Original va yangi videoni sinxron solishtirish
├── .vscode/            # VS Code tavsiyalari
├── package.json
├── scripts/
│   └── vendor-ffmpeg.mjs   # FFmpeg fayllarini vendor/ffmpeg ga nusxalaydi
├── vendor/ffmpeg/      # npm install dan keyin paydo bo‘ladi
└── README.md
```

## Qanday ishlaydi

1. **Yuklash.** MP4, MOV yoki WebM fayl (300 MB gacha) sudrab tashlanadi yoki tanlanadi. Fayl serverga yuborilmaydi.
2. **Tahlil.** Davomiylik va o‘lcham brauzerning video elementidan olinadi.
   - MP4/MOV uchun FPS fayl ichidagi `stts` jadvalidan **aniq** o‘qiladi.
   - WebM va fragmentli MP4 uchun FPS video qisqa ijro etilib **taxminan** o‘lchanadi.
3. **Rejim.** FPS Booster, Quality Enhancer yoki Combined.
4. **Qayta ishlash.** FFmpeg (WebAssembly) bitta buyruq bilan videoni qayta kodlaydi. Progress FFmpeg’dan real vaqtda olinadi va bekor qilish mumkin.
5. **Natija.** Original va yangi video sinxron solishtiriladi, yangi MP4 yuklab olinadi.

## Texnologik izoh (muhim)

Texnik topshiriqda RIFE va Real-ESRGAN neyron modellari ko‘zda tutilgan. Ular **PyTorch va GPU** talab qiladi, shuning uchun statik sayt brauzerida ishlamaydi. Shu sababli loyihada:

| Funksiya | Hozirgi amalga oshirish |
|---|---|
| FPS oshirish | FFmpeg `minterpolate` (harakat kompensatsiyali interpolyatsiya, AI emas) |
| Shovqinni kamaytirish | `hqdn3d` filtri |
| Aniqlashtirish | `unsharp` filtri |
| Siqish artefaktlari | `hqdn3d` (kuchliroq sozlama) |
| Kattalashtirish (2×, 720p, 1080p) | `scale` filtri, `lanczos` algoritmi |
| Audio | Saqlanadi, AAC formatida qayta kodlanadi |

Neyron modellarni qo‘shish uchun keyingi bosqichda alohida Python/FastAPI backend (RIFE, Real-ESRGAN, GPU worker) yaratish kerak. Frontend `processor.js` dagi `startProcessing` chaqiruvi orqali uni ulashi mumkin.

## Cheklovlar

- Maksimal fayl hajmi: **300 MB** (`js/media.js` dagi `MAX_MB`).
- Brauzer xotirasi cheklangan: uzun videolar va 1080p dan yuqori chiqish juda sekin bo‘ladi.
- 120 FPS va 2× kattalashtirish eng og‘ir rejimlar hisoblanadi.
- Qayta ishlash vaqtida sahifani yopmang: jarayon brauzer ichida bajariladi.
- Natija videosi faqat xotirada saqlanadi. Sahifani yopganda yoki yangi video yuklaganda u o‘chadi, serverda hech narsa saqlanmaydi.

## Sinov qo‘llanmasi

Har bir funksiyani haqiqiy videoda tekshiring:

1. **Yuklash.** MP4, MOV, WebM fayllarini yuklang. Noto‘g‘ri format (masalan `.txt`) xato xabarini ko‘rsatishi kerak.
2. **FPS aniqlash.** MP4 uchun FPS aniq chiqishi kerak (masalan 30 FPS). WebM uchun `≈` belgisi bilan taxminiy qiymat chiqadi.
3. **FPS Booster.** 30 FPS videoda 60 FPS ni tanlang, qayta ishlang, natijada FPS 60 bo‘lishi kerak.
4. **Quality Enhancer.** 480p videoni 1080p ga o‘tkazing, bir nechta sifat amallarini yoqing.
5. **Combined.** FPS va o‘lchamni birga tanlang.
6. **Tekshiruv xatolari.** Manba FPS dan kichik yoki teng FPS tanlansa, boshlash tugmasi o‘chiq bo‘lib, sabab ko‘rsatilishi kerak.
7. **Bekor qilish.** Jarayon paytida “Bekor qilish” tugmasini bosing; sahifa qotib qolmasligi kerak.
8. **Ovoz.** Natijada audio saqlanganini tekshiring (“Ovoz” tugmasi bilan).
9. **Responsive.** Sahifani telefon kengligida (DevTools, 390px) ochib tekshiring.
10. **Konsol.** DevTools Console’da qizil xatolar bo‘lmasligi kerak. `vendor/ffmpeg` yo‘q bo‘lsa, `npm install` kerak degan xabar chiqadi.

## Litsenziya va uchinchi tomon komponentlari

- FFmpeg.wasm (`@ffmpeg/ffmpeg`, `@ffmpeg/util`, `@ffmpeg/core`) — ularning litsenziyalarini o‘z loyihangiz uchun tekshiring. `@ffmpeg/core` GPL bo‘lishi mumkin (libx264 uchun).
- RIFE va Real-ESRGAN modellari — ularning litsenziyalari alohida tekshirilishi kerak (agar keyinchalik qo‘shilsa).
