// Winter Park Resort Live GPS & Ski Telemetry Tracker + On-Mountain Simulator

window.WPTracker = (() => {
  const STORAGE_KEY = 'wp_ski_tracker_session_v1';

  const state = {
    isRunning: false,
    isPaused: false,
    mode: 'sim',         // 'sim' | 'gps'
    simSpeed: 4,         // 1x, 4x, 8x
    activeRouteId: 'frontside-cruise',
    gpsStatus: 'ready',  // 'ready' | 'watching' | 'outside-resort' | 'denied' | 'unsupported'
    hasRealGpsFix: false,
    distanceFromMountainMi: 0,

    // Live telemetry
    x: 955,
    y: 912,
    lat: 39.8868,
    lng: -105.7625,
    headingDeg: 0,
    speedMph: 0,
    maxSpeedMph: 0,
    elevationFt: 9000,
    verticalSkiedFt: 0,
    distanceMi: 0,
    elapsedSec: 0,
    activity: 'idle',    // 'idle' | 'lift' | 'ski'
    currentEntity: null, // { kind: 'run'|'lift', id, name, difficulty? }

    // History & Tracks
    trackSegments: [],     // [{ mode: 'ski'|'lift', points: [[x,y]] }]
    gpsTrackSegments: [],  // [{ mode: 'ski'|'lift', latlngs: [[lat,lng]] }]
    gpxPoints: [],         // [{ lat, lng, eleMeters, timeISO }]
    elevHistory: [],     // [{ t, elev, mode }]
    runLog: [],          // [{ kind, id, name, difficulty, verticalFt, maxSpeedMph, distanceMi, timeStr }]
    runsCount: 0,
    liftsCount: 0
  };

  // Internal Simulator Cursors
  let simQueue = [];
  let simStepIdx = 0;
  let simPolyline = [];
  let simSegmentLengths = [];
  let simTotalLen = 0;
  let simGpsPolyline = [];
  let simGpsLengths = [];
  let simGpsTotalLen = 0;
  let simProgress = 0; // 0..1 along current polyline
  let simStepMaxSpeed = 0;
  let lastTickTs = null;
  let rafId = null;
  let gpsWatchId = null;
  let lastGpsPoint = null;
  let listeners = [];

  function onUpdate(fn) {
    listeners.push(fn);
  }

  function emit() {
    listeners.forEach(fn => fn(state));
  }

  // Build dense interpolated polyline for smooth skiing/lift riding
  function densifyPoints(pts, samplesPerSeg = 14) {
    if (!pts || pts.length < 2) return pts || [];
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(pts.length - 1, i + 2)];
      for (let s = 0; s < samplesPerSeg; s++) {
        const t = s / samplesPerSeg;
        const t2 = t * t;
        const t3 = t2 * t;
        // Catmull-Rom spline interpolation
        const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
        const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
        out.push([x, y]);
      }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }

  function computePolylineMetrics(poly) {
    const lens = [0];
    let total = 0;
    for (let i = 1; i < poly.length; i++) {
      total += Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]);
      lens.push(total);
    }
    return { lens, total };
  }

  function samplePolyline(poly, lens, total, progress) {
    const targetDist = Math.max(0, Math.min(1, progress)) * total;
    let idx = 0;
    while (idx < lens.length - 2 && lens[idx + 1] < targetDist) {
      idx++;
    }
    const segLen = Math.max(0.0001, lens[idx + 1] - lens[idx]);
    const localT = (targetDist - lens[idx]) / segLen;
    const a = poly[idx];
    const b = poly[idx + 1] || a;
    const x = a[0] + (b[0] - a[0]) * localT;
    const y = a[1] + (b[1] - a[1]) * localT;
    // Heading in SVG degrees where 0 = Up (North/Summit)
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const headingDeg = (Math.atan2(dy, dx) * 180 / Math.PI) + 90;
    return { x, y, headingDeg };
  }

  function prepareSimStep(step) {
    const { LIFTS, RUNS } = window.WPData;
    simProgress = 0;
    simStepMaxSpeed = 0;

    if (step.kind === 'lift') {
      const lift = LIFTS.find(l => l.id === step.id);
      if (!lift) return false;
      simPolyline = densifyPoints([lift.from, lift.to], 16);
      const metrics = computePolylineMetrics(simPolyline);
      simSegmentLengths = metrics.lens;
      simTotalLen = metrics.total;

      const gpsRaw = window.WPRealMap ? window.WPRealMap.getLiftGpsCoords(lift.id) : [window.WPData.mapToGps(lift.from[0], lift.from[1])];
      simGpsPolyline = densifyPoints(gpsRaw, 14);
      const gpsMetrics = computePolylineMetrics(simGpsPolyline);
      simGpsLengths = gpsMetrics.lens;
      simGpsTotalLen = gpsMetrics.total;

      state.activity = 'lift';
      state.currentEntity = {
        kind: 'lift',
        id: lift.id,
        name: lift.name,
        territory: lift.territory,
        baseElev: lift.baseElev,
        topElev: lift.topElev,
        vertical: lift.vertical,
        rideTimeMin: lift.rideTimeMin
      };
      state.trackSegments.push({ mode: 'lift', points: [[lift.from[0], lift.from[1]]] });
      state.gpsTrackSegments.push({ mode: 'lift', latlngs: [[simGpsPolyline[0][0], simGpsPolyline[0][1]]] });
      return true;
    } else {
      const run = step.runObj || RUNS.find(r => r.id === step.id);
      if (!run) return false;
      const svgPts = run.points && run.points.length >= 2 ? run.points : [[930, 482], [952, 910]];
      simPolyline = densifyPoints(svgPts, 14);
      const metrics = computePolylineMetrics(simPolyline);
      simSegmentLengths = metrics.lens;
      simTotalLen = metrics.total;

      const gpsRaw = window.WPRealMap ? window.WPRealMap.getRunGpsCoords(run) : svgPts.map(p => { const g = window.WPData.mapToGps(p[0], p[1]); return [g.lat, g.lng]; });
      simGpsPolyline = densifyPoints(gpsRaw, 12);
      const gpsMetrics = computePolylineMetrics(simGpsPolyline);
      simGpsLengths = gpsMetrics.lens;
      simGpsTotalLen = gpsMetrics.total;

      state.activity = 'ski';
      state.currentEntity = {
        kind: 'run',
        id: run.id,
        name: run.name,
        territory: run.territory,
        difficulty: run.difficulty,
        topElev: run.topElev,
        bottomElev: run.bottomElev,
        vertical: run.topElev - run.bottomElev,
        lengthMi: run.lengthMi
      };
      state.trackSegments.push({ mode: 'ski', points: [[svgPts[0][0], svgPts[0][1]]] });
      state.gpsTrackSegments.push({ mode: 'ski', latlngs: [[simGpsPolyline[0][0], simGpsPolyline[0][1]]] });
      return true;
    }
  }

  function formatNowTime() {
    return new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }

  function recordCompletedStep(entity) {
    if (!entity) return;
    if (entity.kind === 'run') {
      state.runsCount += 1;
      state.runLog.unshift({
        kind: 'run',
        id: entity.id,
        name: entity.name,
        difficulty: entity.difficulty,
        verticalFt: entity.vertical,
        maxSpeedMph: Math.round(simStepMaxSpeed),
        distanceMi: entity.lengthMi,
        timeStr: formatNowTime()
      });
    } else {
      state.liftsCount += 1;
      state.runLog.unshift({
        kind: 'lift',
        id: entity.id,
        name: entity.name,
        verticalFt: entity.vertical,
        timeStr: formatNowTime()
      });
    }
    saveSession();
  }

  function startSimulation(routeId = state.activeRouteId, customSteps = null) {
    stopGps();
    state.mode = 'sim';
    state.activeRouteId = routeId;

    if (customSteps && customSteps.length) {
      simQueue = customSteps.slice();
    } else {
      const route = window.WPData.SIM_ROUTES.find(r => r.id === routeId) || window.WPData.SIM_ROUTES[0];
      simQueue = route.steps.slice();
    }

    simStepIdx = 0;
    state.isRunning = true;
    state.isPaused = false;

    if (prepareSimStep(simQueue[0])) {
      const p0 = simPolyline[0];
      state.x = p0[0];
      state.y = p0[1];
      if (simGpsPolyline.length) {
        state.lat = simGpsPolyline[0][0];
        state.lng = simGpsPolyline[0][1];
      } else {
        const gps = window.WPData.mapToGps(state.x, state.y);
        state.lat = gps.lat;
        state.lng = gps.lng;
      }
      state.elevationFt = state.currentEntity.kind === 'lift' ? state.currentEntity.baseElev : state.currentEntity.topElev;
      recordPointToHistory();
    }

    lastTickTs = performance.now();
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(simLoop);
    emit();
  }

  // Launch immediate single run (curated runId OR custom real OSM run object)
  function skiSingleRun(runIdOrObj) {
    const run = typeof runIdOrObj === 'string'
      ? window.WPData.RUNS.find(r => r.id === runIdOrObj)
      : runIdOrObj;
    if (!run) return;
    const steps = [{ kind: 'run', id: run.id, runObj: run }];
    if (run.liftId) {
      steps.push({ kind: 'lift', id: run.liftId });
      steps.push({ kind: 'run', id: run.id, runObj: run });
    }
    startSimulation(state.activeRouteId, steps);
  }

  function rideSingleLift(liftId) {
    const lift = window.WPData.LIFTS.find(l => l.id === liftId);
    if (!lift) return;
    const matchingRun = window.WPData.RUNS.find(r => r.liftId === liftId);
    const steps = [{ kind: 'lift', id: lift.id }];
    if (matchingRun) steps.push({ kind: 'run', id: matchingRun.id });
    startSimulation(state.activeRouteId, steps);
  }

  let historySampleAccum = 0;

  function simLoop(now) {
    if (!state.isRunning) return;
    const rawDt = Math.min(0.1, (now - lastTickTs) / 1000);
    lastTickTs = now;

    if (!state.isPaused && state.mode === 'sim') {
      const dt = rawDt * state.simSpeed;
      state.elapsedSec += rawDt;

      const ent = state.currentEntity;
      if (ent) {
        // Duration scaled so 1x feels briskly observable (~28s per lift, ~22s per run)
        const baseDurSec = ent.kind === 'lift' ? 32 : 24;
        const deltaProg = dt / baseDurSec;
        const prevElev = state.elevationFt;

        simProgress += deltaProg;

        // Compute realistic dynamic speed
        if (ent.kind === 'lift') {
          const liftSpeed = ent.id === 'gondola' || ent.name.includes('Express') ? 11.2 : 6.4;
          state.speedMph = liftSpeed + Math.sin(now / 1200) * 0.4;
          state.elevationFt = Math.round(ent.baseElev + (ent.topElev - ent.baseElev) * Math.min(1, simProgress));
          state.distanceMi += (liftSpeed / 3600) * (dt * 12);
        } else {
          const diffObj = window.WPData.DIFFICULTY[ent.difficulty] || window.WPData.DIFFICULTY.blue;
          // Natural speed profile: accelerate out of gate, carve turns mid-run, slow near lift base
          const envelope = Math.sin(Math.min(1, simProgress) * Math.PI);
          const carveMod = 0.82 + 0.18 * Math.sin(simProgress * Math.PI * 10);
          const targetSpd = Math.max(6, diffObj.maxSpeedMph * (0.35 + 0.65 * envelope) * carveMod);
          state.speedMph = targetSpd;
          if (targetSpd > simStepMaxSpeed) simStepMaxSpeed = targetSpd;
          if (targetSpd > state.maxSpeedMph) state.maxSpeedMph = targetSpd;

          state.elevationFt = Math.round(ent.topElev - (ent.topElev - ent.bottomElev) * Math.min(1, simProgress));
          const drop = Math.max(0, prevElev - state.elevationFt);
          state.verticalSkiedFt += drop;
          state.distanceMi += ent.lengthMi * Math.min(deltaProg, 1);
        }

        const sample = samplePolyline(simPolyline, simSegmentLengths, simTotalLen, simProgress);
        // Subtle natural carving lateral sway while skiing
        let sx = sample.x;
        let sy = sample.y;
        if (ent.kind === 'ski' || ent.kind === 'run') {
          const sway = Math.sin(simProgress * Math.PI * 14) * 2.6;
          const rad = (sample.headingDeg * Math.PI) / 180;
          sx += Math.cos(rad) * sway;
          sy += Math.sin(rad) * sway;
        }

        state.x = sx;
        state.y = sy;
        state.headingDeg = sample.headingDeg;

        // Sample matching real GPS polyline for Real Winter Park Ski Map & GPX
        if (simGpsPolyline.length >= 2) {
          const gpsSample = samplePolyline(simGpsPolyline, simGpsLengths, simGpsTotalLen, simProgress);
          state.lat = gpsSample.x;
          state.lng = gpsSample.y;
        } else {
          const gps = window.WPData.mapToGps(sx, sy);
          state.lat = gps.lat;
          state.lng = gps.lng;
        }

        // Append to active map track segment (SVG + Real GPS)
        const curSeg = state.trackSegments[state.trackSegments.length - 1];
        if (curSeg) {
          const lastPt = curSeg.points[curSeg.points.length - 1];
          if (!lastPt || Math.hypot(sx - lastPt[0], sy - lastPt[1]) > 3.2) {
            curSeg.points.push([sx, sy]);
          }
        }
        const curGpsSeg = state.gpsTrackSegments[state.gpsTrackSegments.length - 1];
        if (curGpsSeg) {
          const lastGps = curGpsSeg.latlngs[curGpsSeg.latlngs.length - 1];
          if (!lastGps || Math.hypot(state.lat - lastGps[0], state.lng - lastGps[1]) > 0.00008) {
            curGpsSeg.latlngs.push([state.lat, state.lng]);
          }
        }

        historySampleAccum += rawDt;
        if (historySampleAccum >= 0.35) {
          historySampleAccum = 0;
          recordPointToHistory();
        }

        // Advance to next step when finished
        if (simProgress >= 1) {
          recordCompletedStep(ent);
          simStepIdx = (simStepIdx + 1) % simQueue.length;
          prepareSimStep(simQueue[simStepIdx]);
        }
      }

      emit();
    }

    rafId = requestAnimationFrame(simLoop);
  }

  function recordPointToHistory() {
    state.elevHistory.push({
      t: state.elapsedSec,
      elev: state.elevationFt,
      mode: state.activity
    });
    if (state.elevHistory.length > 260) {
      state.elevHistory.shift();
    }
    state.gpxPoints.push({
      lat: Number(state.lat.toFixed(6)),
      lng: Number(state.lng.toFixed(6)),
      eleMeters: Number((state.elevationFt * 0.3048).toFixed(1)),
      timeISO: new Date().toISOString()
    });
  }

  // Real Browser Geolocation API Tracking
  function startRealGps() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    const wasSim = state.mode === 'sim';
    state.mode = 'gps';
    state.isRunning = true;
    state.isPaused = false;
    state.hasRealGpsFix = false;

    // Clear any leftover Mountain Sim tracks, marker position & simulated speed when entering Live GPS mode
    if (wasSim) {
      state.trackSegments = [];
      state.gpsTrackSegments = [];
      state.gpxPoints = [];
      state.elevHistory = [];
      state.speedMph = 0;
      state.activity = 'idle';
      state.currentEntity = null;
      lastGpsPoint = null;
    }

    if (!('geolocation' in navigator)) {
      state.gpsStatus = 'unsupported';
      emit();
      return;
    }

    state.gpsStatus = 'watching';
    emit();

    let timerStart = Date.now();
    gpsWatchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (state.isPaused) return;
        const { latitude, longitude, altitude, speed, heading } = pos.coords;
        const projected = window.WPData.gpsToMap(latitude, longitude);
        state.distanceFromMountainMi = projected.distanceFromMountainMi;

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
          if (dMi < 0.5) state.distanceMi += dMi;
          const elevDelta = lastGpsPoint.elevFt - elevFt;
          if (!projected.onMountain) {
            state.activity = 'ski';
          } else if (elevDelta > 0 && elevDelta < 300) {
            state.verticalSkiedFt += elevDelta;
            state.activity = 'ski';
          } else if (elevDelta < -10) {
            state.activity = 'lift';
          }
        } else {
          state.activity = 'ski';
        }

        state.elevationFt = elevFt;
        state.elapsedSec = (Date.now() - timerStart) / 1000;
        lastGpsPoint = { lat: latitude, lng: longitude, elevFt };

        // Detect nearest Winter Park run/lift when on-mountain, or show exact distance within the 2-mile radius
        if (projected.onMountain) {
          state.currentEntity = detectNearestFeature(projected.x, projected.y, state.activity);
        } else {
          state.currentEntity = {
            kind: 'approach',
            id: 'near-mountain',
            name: `Near Winter Park (${projected.distanceFromMountainMi.toFixed(2)} mi away)`
          };
        }

        if (!state.trackSegments.length || state.trackSegments[state.trackSegments.length - 1].mode !== state.activity) {
          state.trackSegments.push({ mode: state.activity, points: [[projected.x, projected.y]] });
          state.gpsTrackSegments.push({ mode: state.activity, latlngs: [[latitude, longitude]] });
        } else {
          state.trackSegments[state.trackSegments.length - 1].points.push([projected.x, projected.y]);
          state.gpsTrackSegments[state.gpsTrackSegments.length - 1].latlngs.push([latitude, longitude]);
        }

        recordPointToHistory();
        emit();
      },
      (err) => {
        state.gpsStatus = err.code === 1 ? 'denied' : 'outside-resort';
        emit();
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 10000 }
    );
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

  function haversineMiles(lat1, lon1, lat2, lon2) {
    const R = 3958.8;
    const toRad = d => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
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
    if (!state.isPaused) lastTickTs = performance.now();
    emit();
  }

  function stopTrackingKeepLog() {
    stopGps();
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    state.isRunning = false;
    state.isPaused = false;
    state.hasRealGpsFix = false;
    state.speedMph = 0;
    state.activity = 'idle';
    state.currentEntity = null;
    lastGpsPoint = null;
    saveSession();
    emit();
  }

  function stopAndReset() {
    stopGps();
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    state.isRunning = false;
    state.isPaused = false;
    state.hasRealGpsFix = false;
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
    try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
    emit();
  }

  function setSimSpeed(mult) {
    state.simSpeed = mult;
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

  // Export valid GPX 1.1 Track for Strava / Slopes / Garmin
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

  // Render Live Elevation Profile Canvas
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

    // Subtle grid lines (9k, 10.5k, 12k)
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
      ctx.fillText('Start tracking to chart live elevation', w / 2, h / 2 + 4);
      ctx.textAlign = 'left';
      return;
    }

    const minE = 8900;
    const maxE = 12150;
    const toX = (i) => 42 + ((w - 48) * i) / Math.max(1, pts.length - 1);
    const toY = (e) => h - 8 - ((e - minE) / (maxE - minE)) * (h - 18);

    // Fill area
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

    // Stroke color-coded segments (amber = lift, cyan = ski)
    ctx.lineWidth = 2.2;
    for (let i = 1; i < pts.length; i++) {
      ctx.beginPath();
      ctx.moveTo(toX(i - 1), toY(pts[i - 1].elev));
      ctx.lineTo(toX(i), toY(pts[i].elev));
      ctx.strokeStyle = pts[i].mode === 'lift' ? '#f59e0b' : '#38bdf8';
      ctx.stroke();
    }

    // Current dot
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
    startSimulation,
    skiSingleRun,
    rideSingleLift,
    startRealGps,
    togglePause,
    stopTrackingKeepLog,
    stopAndReset,
    setSimSpeed,
    exportGPX,
    drawElevationChart
  };
})();
