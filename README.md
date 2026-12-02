# Zoomix Studio — استوديو زوميكس

تطبيق متكامل باللغتين العربية والإنجليزية لتسجيل الشاشة وصناعة الشروحات الاحترافية، مع زوم ديناميكي وحركة ثلاثية الأبعاد 3D، و5 انتقالات زوم خاصة بـ Zoomix عند القص أو البداية والنهاية، وطبقات نصوص وأسهم ومربعات تمييز، والتحكم المتقدم في الصوت والموسيقى الخلفية، وتخصيص المؤشر وتصدير الفيديو بدون علامة مائية — قابل للتشغيل عبر الويب/PWA أو كبرامج سطح مكتب أصلية لنظامي Windows وmacOS.

---

## التشغيل السريع محلياً (Windows / macOS / Linux)

### المتطلبات
- **Node.js 18+** (أو **Bun**) — https://nodejs.org
- لبناء تطبيق سطح المكتب الأصلي عبر **Tauri**: يلزم تثبيت **Rust** (`rustup`).

### على نظام Windows
1. فك ضغط المشروع أو استنسخه عبر `git clone`.
2. انقر نقراً مزدوجاً على **`start-windows.bat`** للتشغيل الفوري على `http://127.0.0.1:3000` (أو فتح النسخة المكتبية المجمّعة تلقائياً إن وُجدت).

### على نظام macOS أو Linux
```bash
chmod +x start-mac-linux.sh
./start-mac-linux.sh
```

---

## البناء والتوزيع على GitHub (GitHub Actions)

المشروع مجهّز بملف بناء آلي جاهز في:
- **`.github/workflows/build-desktop.yml`**

يقوم هذا المسار ببناء مثبّتات **Zoomix Studio** تلقائياً لنظامي التشغيل:
- **Windows**: ملفات `.exe` (NSIS Installer) و`.msi`
- **macOS (Universal Apple Silicon + Intel)**: ملف `.dmg`

### خطوات البناء عبر GitHub:
1. ارفع المشروع إلى مستودع GitHub:
   ```bash
   git init
   git add .
   git commit -m "Initial Zoomix Studio release"
   git branch -M main
   git remote add origin https://github.com/<USERNAME>/<REPO>.git
   git push -u origin main
   ```
2. **لبناء نسخة اختبارية يدوياً (Workflow Dispatch)**:
   - افتح تبويب **Actions** في المستودع على GitHub.
   - اختر **Build Desktop Installers (Windows & macOS)** ثم اضغط **Run workflow**.
   - بعد اكتمال البناء، حمّل الحزم من قسم **Artifacts** أسفل التشغيل.
3. **لإصدار نسخة رسمية في Releases**:
   - أنشئ وسماً يبدأ بـ `v` وارفعه إلى GitHub:
     ```bash
     git tag v1.0.0
     git push origin v1.0.0
     ```
   - سيتم إنشاء مسودة إصدار (Draft Release) تلقائياً مرفقة بملفات التثبيت لنظامي Windows وmacOS.

---

## بناء نسخة سطح المكتب محلياً

### 1. البناء عبر Tauri (Windows / macOS / Linux)
```bash
npm install
npm run tauri:build
```

### 2. البناء السريع عبر Electron (Windows .exe)
1. تأكد من تثبيت **Node.js 18+** على جهازك.
2. انقر نقراً مزدوجاً على **`build-exe-windows.bat`**.
3. بعد الانتهاء سيُفتح مجلد `desktop\dist-exe` وفيه:
   - نسخة محمولة جاهزة للتشغيل فوراً (`Zoomix Studio 1.0.0.exe`).
   - ملف تثبيت قياسي (`Zoomix Studio Setup 1.0.0.exe`).

---

## ملاحظات الأمان قبل النشر
- تأكد دائماً من عدم رفع أي ملفات مفاتيح خاصة أو بيانات خدمة مثل `service-account.json` أو `.env` (مُدرجة تلقائياً في `.gitignore`).
- يتم جلب وإدارة مفاتيح التفعيل عبر Firebase Firestore فقط.
