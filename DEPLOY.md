# Distributing Winter Park Ski Tracker

Your app is packaged and ready to distribute to iPhone, Android, and desktop users with **zero build tools required**.

---

## Option 1 — Instant Public HTTPS Link (Fastest: ~30 Seconds, Free)
This is the best way to share with your ski group because **iPhone Safari** and **Android Chrome** require **HTTPS** for live mountain GPS and one-tap home-screen installation.

1. Open **[https://app.netlify.com/drop](https://app.netlify.com/drop)** in your browser.
2. Drag and drop the `dist\web` folder (or `dist\winter-park-ski-tracker-release.zip`) onto the page.
3. Netlify immediately gives you a live `https://...netlify.app` link!
4. Text or AirDrop that link (or use the in-app **📤 Share** button to send a **Group Invite Link** like `https://your-site.netlify.app/?join=WP-7429&group=Winter%20Park%20Crew`).
5. Anyone who opens the link can install it to their phone:
   - **iPhone (Safari):** Tap **Share (`⎋`) → Add to Home Screen → Add**
   - **Android (Chrome):** Tap **📱 Install App** (or **⋮ → Install app**)

---

## Option 2 — Free Permanent Hosting (GitHub Pages / Cloudflare Pages / Vercel)
- **Cloudflare Pages:** Create a free project → **Upload assets** → upload `dist\winter-park-ski-tracker-release.zip`.
- **GitHub Pages:** Push the contents of `dist\web` to a GitHub repo → **Settings → Pages → Deploy from branch (`main` / root)**. `.nojekyll` is already included.
- **Vercel:** Upload/connect the repo (`vercel.json` is already configured).

---

## Option 3 — Send Directly as a Zip Package
Share `dist\winter-park-ski-tracker-release.zip` via email, Google Drive, or USB. Recipients can unzip it and either upload it to any static host or open `index.html`.

To rebuild the release zip anytime after future edits, run:
```powershell
powershell -ExecutionPolicy Bypass -File .\package-release.ps1
```

---

## Option 4 — Apple App Store & Google Play Native Wrapper (Optional)
If you later want to publish native binaries to the Apple App Store or Google Play Store on a machine with Node.js + Xcode / Android Studio installed, `capacitor.config.json` is pre-configured:
```bash
npm init -y
npm install @capacitor/core @capacitor/cli @capacitor/ios @capacitor/android
npx cap add ios
npx cap add android
npx cap sync
```
