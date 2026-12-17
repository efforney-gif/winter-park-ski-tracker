# Winter Park Ski Tracker (Winter Park Resort, CO)

An interactive, offline-capable web app for tracking your ski day across **Winter Park Resort, Colorado** — complete with an interactive mountain trail map, official run difficulty colors, real-time lift line waits, and live GPS + on-mountain simulation tracking.

## Features

- **Interactive Winter Park Trail Maps (3 Switchable Views)**:
  - **🗺 Winter Park Ski Map (Default)**: Real geographic Leaflet map of Winter Park Resort, CO using **OpenTopoMap** terrain contours + live **OpenSnowMap Ski Pistes** overlay + live **OpenStreetMap Overpass API** interactive trails & lifts across all 6 territories (**Winter Park**, **Mary Jane**, **Parsenn Bowl**, **Vasquez Ridge**, **Eagle Wind**, and **The Cirque**).
  - **🛰 Satellite + Pistes**: Real aerial satellite imagery of Winter Park & Mary Jane layered with live ski pistes, clickable runs, and lift wait badges.
  - **🏔 Illustrated Trail Map**: Offline-capable stylized alpine vector map for zero-signal mountain use.
  - 42 authentic named trails rendered in official North American run colors: **Green Circle**, **Blue Square**, **Blue-Black**, **Black Diamond**, **Double Black Diamond**, and **Terrain Park (Orange)**.
  - Smooth pan, scroll-wheel zoom, pinch-to-zoom, territory quick-jump, Alpine Daylight / Night Topo theme toggle, elevation contours, groomed run markers, and ski crew buddy pins.
- **Live Skier Tracking & Telemetry**:
  - **Live GPS Mode**: Uses `navigator.geolocation.watchPosition` mapped onto Winter Park Resort's WGS84 bounds (`39.845°N–39.894°N`, `-105.792°W–-105.736°W`).
  - **On-Mountain Simulator Mode**: Test live ski tracking from anywhere with 5 Winter Park circuits or click any run/lift to ski it immediately.
  - Real-time speed, max speed, elevation, vertical feet skied, distance, live elevation chart, auto-logged run history, `localStorage` persistence, and **GPX 1.1 export**.
- **Real-Time Lift Line Waits**:
  - Live color-coded wait badges pinned directly to all 15 lifts on the mountain map (`0–5m` green, `6–11m` amber, `12m+` red, `HOLD` slate).
  - Dedicated **Lift Waits** dashboard with wait trends, sparklines, **"Beat the Crowds"** alternate lift suggestions, and a **crowdsource wait reporter**.

## Loading & Installing on iPhone and Android

This app is a full **Progressive Web App (PWA)** with iOS/Android PNG icons, an offline-capable Service Worker (`sw.js`), Screen Wake Lock, and safe-area notch support.

### Option A — Free Instant HTTPS Hosting (Recommended for Real GPS + Offline Install)
Because iOS Safari and Android Chrome require **HTTPS** for live GPS (`navigator.geolocation`) and home-screen PWA installation:
1. Drag and drop this entire folder onto **[Netlify Drop](https://app.netlify.com/drop)**, **Cloudflare Pages**, or **GitHub Pages** to get a free `https://...` URL in under a minute.
2. **On iPhone (Safari)**: Open your HTTPS link in **Safari** → tap **Share (⎋)** → tap **Add to Home Screen** → **Add**.
3. **On Android (Chrome / Edge)**: Open your HTTPS link in **Chrome** → tap the **📱 Install App** button in the header (or Chrome's **⋮ → Install app**).

### Option B — Quick Preview Over Local Wi-Fi (Same Network)
```powershell
powershell -ExecutionPolicy Bypass -File .\serve.ps1 -Lan
```
It will print your PC's local Wi-Fi URL (e.g. `http://192.168.1.x:8080/`) to open on your phone's browser.

### Option C — Local Desktop Preview
```powershell
powershell -ExecutionPolicy Bypass -File .\serve.ps1
```
Then open `http://localhost:8080`.
