// Winter Park Resort Live GPS Ski Telemetry Tracker (Real Geolocation Only)

window.WPTracker = (() => {
  const STORAGE_KEY = 'wp_ski_tracker_session_v1';

  const state = {
    isRunning: false,
    isPaused: false,
    mode: 'gps',
    gpsStatus: 'ready',  // 'ready' | 'watching' | 'outside-resort' | 'denied' | 'unsupported'
    hasRealGpsFix: false,
    distanceFromMountainMi: 0,

    // Live GPS telemetry
    x: 955,
    y: 912,
    lat: 39.8868,
    lng: -105.7625,
    accuracyM: null,
    headingDeg: 0,
    speedMph: 0,
    maxSpeedMph: 0,
    elevationFt: 9000,
    verticalSkiedFt: 0,
    distanceMi: 0,
    elapsedSec: 0,
    activity: 'idle',    // 'idle' | 'lift' | 'ski' | 'approach'
    currentEntity: null, // { kind: 'run'|'lift'|'approach', id, name, difficulty? }

    // History & Tracks
    trackSegments: [],     // [{ mode: 'ski'|'lift', points: [[x,y]] }]
    gpsTrackSegments: [],  // [{ mode: 'ski'|'lift', latlngs: [[lat,lng]] }]
    gpxPoints: [],         // [{ lat, lng, eleMeters, timeISO }]
    elevHistory: [],       // [{ t, elev, mode }]
    runLog: [],            // [{ kind, id, name, difficulty, verticalFt, maxSpeedMph, distanceMi, timeStr }]
    runsCount: 0,
    liftsCount: 0
  };

  let gpsWatchId = null;
  let clockTimer = null;
  let sessionStartMs = null;
  let accumulatedElapsedSec = 0;
  let lastGpsPoint = null;
  let activeRunTracker = null; // tracks current run/lift segment for auto-logging
  let listeners = [];

  function onUpdate(fn) {
    listeners.push(fn);
  }

  function emit() {
    listeners.forEach(fn => fn(state));
  }

  function formatNowTime() {
    return new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }

  function haversineMiles(lat1, lon1, lat2, lon2) {
    const R = 3958.8;
    const toRad = d => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function recordPointToHistory() {
    state.elevHistory.push({
      t: state.elapsedSec,
      elev: state.elevationFt,
      mode: state.activity
    });
    if (state.elevHistory.length > 320) {
      state.elevHistory.shift();
    }
    state.gpxPoints.push({
      lat: Number(state.lat.toFixed(6)),
      lng: Number(state.lng.toFixed(6)),
      eleMeters: Number((state.elevationFt * 0.3048).toFixed(1)),
      timeISO: new Date().toISOString()
    });
  }

  function detectNearestFeature(mx, my, activity) {
    let best = null;
    let bestDist = Infinity;
    if (activity === 'lift') {
      window.WPData.LIFTS.forEach(l => {
        const cx = (l.from[0] + l.to[0]) / 2;
        const cy = (l.from[1] + l.to[1]) / 2;
        const d = Math.hypot(mx - cx, my - cy);
        if (d < bestDist) {
          bestDist = d;
          best = { kind: 'lift', id: l.id, name: l.name, territory: l.territory };
        }
      });
    } else {
      window.WPData.RUNS.forEach(r => {
        r.points.forEach(([px, py]) => {
          const d = Math.hypot(mx - px, my - py);
          if (d < bestDist) {
            bestDist = d;
            best = { kind: 'run', id: r.id, name: r.name, difficulty: r.difficulty, territory: r.territory };
          }
        });
      });
    }
    return best;
  }

  function maybeLogCompletedSegment(nextEntity) {
    if (!activeRunTracker) {
      if (nextEntity && (nextEntity.kind === 'run' || nextEntity.kind === 'lift')) {
        activeRunTracker = {
          entity: nextEntity,
          startElev: state.elevationFt,
          maxSpeed: state.speedMph,
          distMi: 0
        };
      }
      return;
    }

    // Update current segment stats
    if (state.speedMph > activeRunTracker.maxSpeed) {
      activeRunTracker.maxSpeed = state.speedMph;
    }

    // When transitioning from a run to a lift (or lift to a run) with meaningful vertical (> 120 ft), log it
    if (nextEntity && nextEntity.kind !== activeRunTracker.entity.kind && (nextEntity.kind === 'run' || nextEntity.kind === 'lift')) {
      const vert = Math.abs(activeRunTracker.startElev - state.elevationFt);
      if (vert >= 120) {
        const ent = activeRunTracker.entity;
        if (ent.kind === 'run') {
          state.runsCount += 1;
          state.runLog.unshift({
            kind: 'run',
            id: ent.id,
            name: ent.name,
            difficulty: ent.difficulty || 'blue',
            verticalFt: Math.round(vert),
            maxSpeedMph: Math.round(activeRunTracker.maxSpeed),
            distanceMi: Number(activeRunTracker.distMi.toFixed(2)),
            timeStr: formatNowTime()
          });
        } else {
          state.liftsCount += 1;
          state.runLog.unshift({
            kind: 'lift',
            id: ent.id,
            name: ent.name,
            verticalFt: Math.round(vert),
            timeStr: formatNowTime()
          });
        }
        saveSession();
      }
      activeRunTracker = {
        entity: nextEntity,
        startElev: state.elevationFt,
        maxSpeed: state.speedMph,
        distMi: 0
      };
    }
  }

  function startClock() {
    stopClock();
    sessionStartMs = Date.now();
    clockTimer = setInterval(() => {
      if (state.isRunning && !state.isPaused) {
        state.elapsedSec = accumulatedElapsedSec + (Date.now() - sessionStartMs) / 1000;
        emit();
      }
    }, 1000);
  }

  function stopClock() {
    if (clockTimer) {
      clearInterval(clockTimer);
      clockTimer = null;
    }
    if (sessionStartMs) {
      accumulatedElapsedSec += (Date.now() - sessionStartMs) / 1000;
      sessionStartMs = null;
    }
  }

  // Real Browser Geolocation API Tracking (up to 2 miles from Winter Park mountain boundary)
  function startRealGps() {
    stopGps();
    state.mode = 'gps';
    state.isRunning = true;
    state.isPaused = false;
    state.hasRealGpsFix = false;

    if (!('geolocation' in navigator)) {
      state.gpsStatus = 'unsupported';
      emit();
      return;
    }

    state.gpsStatus = 'watching';
    startClock();
    emit();

    gpsWatchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (state.isPaused) return;
        const { latitude, longitude, altitude, speed, heading, accuracy } = pos.coords;
        const projected = window.WPData.gpsToMap(latitude, longitude);
        state.distanceFromMountainMi = projected.distanceFromMountainMi;
        state.accuracyM = typeof accuracy === 'number' && !isNaN(accuracy) ? Math.round(accuracy) : null;

        if (!projected.inBounds) {
          state.gpsStatus = 'outside-resort';
          state.hasRealGpsFix = false;
          state.lat = latitude;
          state.lng = longitude;
          emit();
          return;
        }

        state.gpsStatus = 'watching';
        state.hasRealGpsFix = true;
        state.lat = latitude;
        state.lng = longitude;
        state.x = projected.x;
        state.y = projected.y;
        state.headingDeg = typeof heading === 'number' && !isNaN(heading) ? heading : state.headingDeg;
        const mph = typeof speed === 'number' && !isNaN(speed) ? speed * 2.23694 : 0;
        state.speedMph = mph;
        if (mph > state.maxSpeedMph) state.maxSpeedMph = mph;

        const elevFt = typeof altitude === 'number' && !isNaN(altitude)
          ? Math.round(altitude * 3.28084)
          : (projected.onMountain ? window.WPData.estimateElevation(projected.x, projected.y) : 9000);

        if (lastGpsPoint) {
          const dMi = haversineMiles(lastGpsPoint.lat, lastGpsPoint.lng, latitude, longitude);
          if (dMi < 0.5) {
            state.distanceMi += dMi;
            if (activeRunTracker) activeRunTracker.distMi += dMi;
          }
          const elevDelta = lastGpsPoint.elevFt - elevFt;
          if (!projected.onMountain) {
            state.activity = 'approach';
          } else if (elevDelta > 0 && elevDelta < 300) {
            state.verticalSkiedFt += elevDelta;
            state.activity = 'ski';
          } else if (elevDelta < -10) {
            state.activity = 'lift';
          }
        } else {
          state.activity = projected.onMountain ? 'ski' : 'approach';
        }

        state.elevationFt = elevFt;
        lastGpsPoint = { lat: latitude, lng: longitude, elevFt };

        if (projected.onMountain) {
          state.currentEntity = detectNearestFeature(projected.x, projected.y, state.activity);
          maybeLogCompletedSegment(state.currentEntity);
        } else {
          state.currentEntity = {
            kind: 'approach',
            id: 'near-mountain',
            name: `Near Winter Park (${projected.distanceFromMountainMi.toFixed(2)} mi away)`
          };
        }

        const segMode = state.activity === 'lift' ? 'lift' : 'ski';
        if (!state.trackSegments.length || state.trackSegments[state.trackSegments.length - 1].mode !== segMode) {
          state.trackSegments.push({ mode: segMode, points: [[projected.x, projected.y]] });
          state.gpsTrackSegments.push({ mode: segMode, latlngs: [[latitude, longitude]] });
        } else {
          state.trackSegments[state.trackSegments.length - 1].points.push([projected.x, projected.y]);
          state.gpsTrackSegments[state.gpsTrackSegments.length - 1].latlngs.push([latitude, longitude]);
        }

        recordPointToHistory();
        saveSession();
        emit();
      },
      (err) => {
        state.gpsStatus = err.code === 1 ? 'denied' : 'outside-resort';
        state.hasRealGpsFix = false;
        emit();
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 12000 }
    );
  }

  function stopGps() {
    if (gpsWatchId !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(gpsWatchId);
      gpsWatchId = null;
    }
  }

  function togglePause() {
    if (!state.isRunning) return;
    state.isPaused = !state.isPaused;
    if (state.isPaused) {
      stopClock();
    } else {
      startClock();
    }
    emit();
  }

  function stopTrackingKeepLog() {
    stopGps();
    stopClock();
    state.isRunning = false;
    state.isPaused = false;
    state.hasRealGpsFix = false;
    state.speedMph = 0;
    state.activity = 'idle';
    state.currentEntity = null;
    lastGpsPoint = null;
    activeRunTracker = null;
    saveSession();
    emit();
  }

  function stopAndReset() {
    stopGps();
    stopClock();
    accumulatedElapsedSec = 0;
    state.isRunning = false;
    state.isPaused = false;
    state.hasRealGpsFix = false;
    state.gpsStatus = 'ready';
    state.distanceFromMountainMi = 0;
    state.speedMph = 0;
    state.maxSpeedMph = 0;
    state.elevationFt = 9000;
    state.verticalSkiedFt = 0;
    state.distanceMi = 0;
    state.elapsedSec = 0;
    state.activity = 'idle';
    state.currentEntity = null;
    state.trackSegments = [];
    state.gpsTrackSegments = [];
    state.gpxPoints = [];
    state.elevHistory = [];
    state.runLog = [];
    state.runsCount = 0;
    state.liftsCount = 0;
    lastGpsPoint = null;
    activeRunTracker = null;
    try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
    emit();
  }

  function saveSession() {
    try {
      const payload = {
        verticalSkiedFt: state.verticalSkiedFt,
        distanceMi: state.distanceMi,
        maxSpeedMph: state.maxSpeedMph,
        runsCount: state.runsCount,
        liftsCount: state.liftsCount,
        runLog: state.runLog.slice(0, 40)
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (_) {}
  }

  function loadSession() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved && typeof saved.verticalSkiedFt === 'number') {
        state.verticalSkiedFt = saved.verticalSkiedFt;
        state.distanceMi = saved.distanceMi || 0;
        state.maxSpeedMph = saved.maxSpeedMph || 0;
        state.runsCount = saved.runsCount || 0;
        state.liftsCount = saved.liftsCount || 0;
        state.runLog = Array.isArray(saved.runLog) ? saved.runLog : [];
      }
    } catch (_) {}
  }

  function exportGPX() {
    const pts = state.gpxPoints.length ? state.gpxPoints : [
      { lat: 39.8868, lng: -105.7625, eleMeters: 2743.2, timeISO: new Date().toISOString() }
    ];
    const trkpts = pts.map(p =>
      `      <trkpt lat="${p.lat}" lon="${p.lng}"><ele>${p.eleMeters}</ele><time>${p.timeISO}</time></trkpt>`
    ).join('\n');

    const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Winter Park Ski Tracker" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>Winter Park Resort, CO Ski Session</name>
    <time>${new Date().toISOString()}</time>
  </metadata>
  <trk>
    <name>Winter Park Day (${Math.round(state.verticalSkiedFt).toLocaleString()} ft vert)</name>
    <type>AlpineSkiing</type>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>`;

    const blob = new Blob([gpx], { type: 'application/gpx+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `winter-park-ski-${new Date().toISOString().slice(0, 10)}.gpx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function drawElevationChart(canvas) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 300;
    const h = canvas.clientHeight || 88;
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;
    [0.15, 0.5, 0.85].forEach(frac => {
      const y = h * frac;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    });

    ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
    ctx.font = '10px system-ui, sans-serif';
    ctx.fillText("12,060'", 4, 12);
    ctx.fillText("9,000'", 4, h - 4);

    const pts = state.elevHistory;
    if (pts.length < 2) {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.font = '11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Start Live GPS tracking to chart elevation', w / 2, h / 2 + 4);
      ctx.textAlign = 'left';
      return;
    }

    const minE = 8900;
    const maxE = 12150;
    const toX = (i) => 42 + ((w - 48) * i) / Math.max(1, pts.length - 1);
    const toY = (e) => h - 8 - ((e - minE) / (maxE - minE)) * (h - 18);

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(56, 189, 248, 0.35)');
    grad.addColorStop(1, 'rgba(56, 189, 248, 0.02)');

    ctx.beginPath();
    ctx.moveTo(toX(0), h - 6);
    pts.forEach((p, i) => ctx.lineTo(toX(i), toY(p.elev)));
    ctx.lineTo(toX(pts.length - 1), h - 6);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.lineWidth = 2.2;
    for (let i = 1; i < pts.length; i++) {
      ctx.beginPath();
      ctx.moveTo(toX(i - 1), toY(pts[i - 1].elev));
      ctx.lineTo(toX(i), toY(pts[i].elev));
      ctx.strokeStyle = pts[i].mode === 'lift' ? '#f59e0b' : '#38bdf8';
      ctx.stroke();
    }

    const last = pts[pts.length - 1];
    ctx.beginPath();
    ctx.arc(toX(pts.length - 1), toY(last.elev), 3.6, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  }

  loadSession();

  return {
    state,
    onUpdate,
    startRealGps,
    togglePause,
    stopTrackingKeepLog,
    stopAndReset,
    exportGPX,
    drawElevationChart
  };
})();
