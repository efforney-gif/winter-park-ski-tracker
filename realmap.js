// Real Geographic Winter Park Resort, CO Ski Map Engine
// Uses Leaflet + OpenTopoMap / Esri Satellite + Live OpenSnowMap Ski Pistes Overlay
// + Live OpenStreetMap Overpass API vector trails & lifts (with instant built-in fallback)

window.WPRealMap = (() => {
  let map = null;
  let initialized = false;
  let baseLayers = {};
  let activeBaseStyle = 'topo'; // 'topo' | 'satellite' | 'dark'
  let pistesTileLayer = null;

  // Leaflet Layer Groups
  let osmRunsGroup = null;
  let osmLiftsGroup = null;
  let waitBadgesGroup = null;
  let landmarksGroup = null;
  let buddiesGroup = null;
  let buddyTrailsGroup = null;
  let meetupMarker = null;
  const buddyMarkers = new Map(); // memberId -> L.Marker
  let trackGroup = null;
  let userMarker = null;
  let skiTrackLine = null;
  let liftTrackLine = null;

  // Cached real OSM geometries loaded from Overpass API
  const osmRunsById = new Map();
  const osmRunsByName = new Map();
  const osmLiftsByMatch = new Map();
  let osmLoaded = false;

  const state = {
    activeTerritory: 'all',
    activeDifficulties: new Set(['green', 'blue', 'blue-black', 'black', 'double-black', 'park']),
    showWaitBadges: true,
    showBuddies: true,
    showTrack: true,
    showPistes: true,
    followUser: false
  };

  let callbacks = {
    onSelectRun: null,
    onSelectLift: null,
    onSelectLandmark: null,
    onSelectMember: null,
    onOsmLoaded: null
  };

  function normName(str) {
    return (str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  function mapOsmDifficulty(tags) {
    if (tags['piste:type'] === 'snow_park') return 'park';
    const d = (tags['piste:difficulty'] || '').toLowerCase();
    if (d === 'novice' || d === 'easy') return 'green';
    if (d === 'intermediate') return 'blue';
    if (d === 'advanced') return 'black';
    if (d === 'expert' || d === 'freeride' || d === 'extreme') return 'double-black';
    return 'blue';
  }

  function waitTier(lift) {
    if (lift.status === 'closed') return 'closed';
    if (lift.status === 'scheduled') return 'scheduled';
    if (lift.status === 'hold') return 'hold';
    if (lift.waitMin === null || lift.waitMin === undefined) return 'open-noreport';
    if (lift.waitMin <= 5) return 'low';
    if (lift.waitMin <= 11) return 'med';
    return 'high';
  }

  function init(containerEl, opts = {}) {
    if (typeof window.L === 'undefined') {
      return false;
    }
    callbacks = { ...callbacks, ...opts };

    map = L.map(containerEl, {
      center: [39.8695, -105.7695],
      zoom: 14,
      minZoom: 11,
      maxZoom: 18,
      zoomControl: false,
      attributionControl: true,
      dragging: true,
      touchZoom: true,
      scrollWheelZoom: true,
      doubleClickZoom: true,
      boxZoom: true,
      inertia: true,
      bounceAtZoomLimits: false
    });

    // Base Layers
    baseLayers.topo = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
      maxZoom: 17,
      attribution: '&copy; OpenTopoMap &copy; OSM'
    });

    baseLayers.satellite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 18,
      attribution: '&copy; Esri World Imagery'
    });

    baseLayers.dark = L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      maxZoom: 18,
      attribution: '&copy; CARTO &copy; OSM'
    });

    // Real OpenSnowMap Ski Pistes Overlay (renders real Winter Park trails, run colors, lifts)
    pistesTileLayer = L.tileLayer('https://tiles.opensnowmap.org/pistes/{z}/{x}/{y}.png', {
      maxZoom: 18,
      minZoom: 11,
      opacity: 0.94,
      attribution: 'Ski Pistes &copy; <a href="https://www.opensnowmap.org/" target="_blank">OpenSnowMap</a>'
    });

    baseLayers.topo.addTo(map);
    pistesTileLayer.addTo(map);

    osmRunsGroup = L.layerGroup().addTo(map);
    osmLiftsGroup = L.layerGroup().addTo(map);
    trackGroup = L.layerGroup().addTo(map);
    buddyTrailsGroup = L.layerGroup().addTo(map);
    landmarksGroup = L.layerGroup().addTo(map);
    buddiesGroup = L.layerGroup().addTo(map);
    waitBadgesGroup = L.layerGroup().addTo(map);

    skiTrackLine = L.polyline([], {
      color: '#06b6d4',
      weight: 5,
      opacity: 0.95,
      lineJoin: 'round'
    }).addTo(trackGroup);

    liftTrackLine = L.polyline([], {
      color: '#f59e0b',
      weight: 4,
      dashArray: '8 8',
      opacity: 0.9
    }).addTo(trackGroup);

    renderTrackingZoneBoundary();
    renderOsmRuns();
    renderFallbackLifts();
    renderLandmarks();
    renderWaitBadges();
    initUserMarker();

    map.on('click', () => {
      if (callbacks.onSelectRun) callbacks.onSelectRun(null);
    });

    initialized = true;

    // Fetch live surveyed Winter Park ski runs & lifts from OpenStreetMap Overpass API
    loadLiveWinterParkOSM();

    return true;
  }

  // Draw a subtle dashed 2-mile tracking coverage perimeter around Winter Park Resort
  function renderTrackingZoneBoundary() {
    if (!map || !window.WPData || !window.WPData.GPS_BOUNDS) return;
    const b = window.WPData.GPS_BOUNDS;
    const miles = b.maxTrackRadiusMiles || 2.0;
    // At ~39.87 deg N: 1 deg lat ≈ 69.0 mi, 1 deg lng ≈ 52.95 mi
    const dLat = miles / 69.0;
    const dLng = miles / 52.95;
    const outerBounds = [
      [b.southLat - dLat, b.westLng - dLng],
      [b.northLat + dLat, b.eastLng + dLng]
    ];
    const zoneRect = L.rectangle(outerBounds, {
      color: '#38bdf8',
      weight: 1.6,
      dashArray: '8 8',
      fillColor: '#38bdf8',
      fillOpacity: 0.03,
      interactive: false
    });
    zoneRect.addTo(map);
  }

  function renderFallbackLifts() {
    osmLiftsGroup.clearLayers();
    const { LIFTS, LIFT_GPS } = window.WPData;

    LIFTS.forEach(lift => {
      const osm = osmLiftsByMatch.get(lift.id);
      const coords = osm ? osm.latlngs : (LIFT_GPS[lift.id] ? [LIFT_GPS[lift.id].from, LIFT_GPS[lift.id].to] : null);
      if (!coords) return;

      const isInactive = lift.status !== 'open';
      const line = L.polyline(coords, {
        color: isInactive ? '#64748b' : '#dc2626',
        weight: 3,
        dashArray: isInactive ? '4 6' : '8 5',
        opacity: isInactive ? 0.65 : 0.85
      });

      const tipStatus = lift.status === 'closed' ? 'CLOSED'
        : lift.status === 'hold' ? 'HOLD'
        : lift.status === 'scheduled' ? 'SCHEDULED'
        : typeof lift.waitMin === 'number' ? `${lift.waitMin}m wait` : 'OPEN';
      line.bindTooltip(`${lift.name} (${tipStatus})`, { sticky: true });
      line.on('click', (ev) => {
        L.DomEvent.stopPropagation(ev);
        if (callbacks.onSelectLift) callbacks.onSelectLift(lift);
      });
      line.addTo(osmLiftsGroup);
    });
  }

  function renderWaitBadges() {
    if (!waitBadgesGroup) return;
    waitBadgesGroup.clearLayers();
    if (!state.showWaitBadges) return;

    const { LIFTS, LIFT_GPS } = window.WPData;
    LIFTS.forEach(lift => {
      if (state.activeTerritory !== 'all' && lift.territory !== state.activeTerritory) return;
      const osm = osmLiftsByMatch.get(lift.id);
      const baseCoord = osm ? osm.baseLatLng : (LIFT_GPS[lift.id] ? LIFT_GPS[lift.id].from : null);
      if (!baseCoord) return;

      const tier = waitTier(lift);
      const label = tier === 'closed' ? 'CLOSED'
        : tier === 'scheduled' ? 'SCHED'
        : tier === 'hold' ? 'HOLD'
        : tier === 'open-noreport' ? 'OPEN'
        : `${lift.waitMin}m`;
      const icon = L.divIcon({
        className: 'lf-wait-icon-wrap',
        html: `<div class="lf-wait-pill tier-${tier}" title="${lift.name}">
          <span class="lf-wait-dot"></span>
          <span class="lf-wait-min">${label}</span>
          <span class="lf-wait-name">${lift.name.replace(' Express', '')}</span>
        </div>`,
        iconSize: null,
        iconAnchor: [24, 12]
      });

      const marker = L.marker(baseCoord, { icon, zIndexOffset: 500 });
      marker.on('click', (ev) => {
        L.DomEvent.stopPropagation(ev);
        if (callbacks.onSelectLift) callbacks.onSelectLift(lift);
      });
      marker.addTo(waitBadgesGroup);
    });
  }

  function renderLandmarks() {
    if (!landmarksGroup) return;
    landmarksGroup.clearLayers();
    window.WPData.LANDMARKS.forEach(lm => {
      if (!lm.gps) return;
      const emoji = lm.type === 'peak' ? '▲' : lm.type === 'lodge' ? '⌂' : lm.type === 'base' ? 'B' : '●';
      const icon = L.divIcon({
        className: 'lf-lm-wrap',
        html: `<div class="lf-lm-chip lm-${lm.type}">
          <span class="lf-lm-sym">${emoji}</span>
          <span>${lm.name} (${lm.elev.toLocaleString()}')</span>
        </div>`,
        iconSize: null,
        iconAnchor: [55, 11]
      });
      const marker = L.marker(lm.gps, { icon, zIndexOffset: 200 });
      marker.on('click', (ev) => {
        L.DomEvent.stopPropagation(ev);
        if (callbacks.onSelectLandmark) callbacks.onSelectLandmark(lm);
      });
      marker.addTo(landmarksGroup);
    });
  }

  function updateGroupMembers(groupState) {
    if (!initialized || !buddiesGroup || !buddyTrailsGroup) return;

    const showGroup = state.showBuddies && groupState && groupState.masterEnabled;
    const activeMembers = showGroup ? groupState.members.filter(m => {
      if (!m.trackingEnabled || typeof m.lat !== 'number') return false;
      if (window.WPData && window.WPData.distanceToMountainMiles) {
        return window.WPData.distanceToMountainMiles(m.lat, m.lng) <= (window.WPData.GPS_BOUNDS.maxTrackRadiusMiles || 2.0);
      }
      return true;
    }) : [];
    const activeIds = new Set(activeMembers.map(m => m.id));

    // Remove markers for members turned OFF or deleted
    buddyMarkers.forEach((marker, id) => {
      if (!activeIds.has(id)) {
        buddiesGroup.removeLayer(marker);
        buddyMarkers.delete(id);
      }
    });

    // Update or create markers in-place (smooth zero-flicker tracking)
    activeMembers.forEach(m => {
      const statusChip = m.activity === 'lift' ? 'LIFT' : `${m.speedMph} mph`;
      const html = `<div class="lf-buddy-cluster">
        <div class="lf-buddy-pin" style="background:${m.color};">
          <span class="lf-buddy-ring" style="border-color:${m.color};"></span>
          <span>${m.initials}</span>
        </div>
        <div class="lf-buddy-tag" style="border-color:${m.color};">
          <strong>${m.name.split(' ')[0]}</strong> <span>${statusChip}</span>
        </div>
      </div>`;

      if (buddyMarkers.has(m.id)) {
        const existing = buddyMarkers.get(m.id);
        existing.setLatLng([m.lat, m.lng]);
        const el = existing.getElement();
        if (el) {
          const tagSpan = el.querySelector('.lf-buddy-tag span');
          if (tagSpan) tagSpan.textContent = statusChip;
        }
        existing._wpMember = m;
      } else {
        const icon = L.divIcon({
          className: 'lf-buddy-wrap',
          html,
          iconSize: [26, 26],
          iconAnchor: [13, 13]
        });
        const marker = L.marker([m.lat, m.lng], { icon, zIndexOffset: 650 });
        marker._wpMember = m;
        marker.on('click', (ev) => {
          L.DomEvent.stopPropagation(ev);
          if (callbacks.onSelectMember) callbacks.onSelectMember(marker._wpMember);
        });
        marker.addTo(buddiesGroup);
        buddyMarkers.set(m.id, marker);
      }
    });

    // Per-member breadcrumb trails
    buddyTrailsGroup.clearLayers();
    if (showGroup && groupState.showTrails) {
      activeMembers.forEach(m => {
        if (m.trailGps && m.trailGps.length >= 2) {
          L.polyline(m.trailGps, {
            color: m.color,
            weight: 3.2,
            opacity: 0.78,
            dashArray: m.activity === 'lift' ? '5 6' : null
          }).addTo(buddyTrailsGroup);
        }
      });
    }

    // Group Meetup Rendezvous Pin
    const meetupLm = groupState && groupState.meetupId
      ? window.WPData.LANDMARKS.find(l => l.id === groupState.meetupId)
      : null;

    if (meetupLm && meetupLm.gps && showGroup) {
      const mIcon = L.divIcon({
        className: 'lf-meetup-wrap',
        html: `<div class="lf-meetup-pin">🚩 Meet: ${meetupLm.name}</div>`,
        iconSize: null,
        iconAnchor: [60, 14]
      });
      if (!meetupMarker) {
        meetupMarker = L.marker(meetupLm.gps, { icon: mIcon, zIndexOffset: 800 }).addTo(map);
      } else {
        meetupMarker.setLatLng(meetupLm.gps);
        meetupMarker.setIcon(mIcon);
        if (!map.hasLayer(meetupMarker)) meetupMarker.addTo(map);
      }
    } else if (meetupMarker && map.hasLayer(meetupMarker)) {
      map.removeLayer(meetupMarker);
    }
  }

  function initUserMarker() {
    const icon = L.divIcon({
      className: 'lf-user-wrap',
      html: `<div class="lf-user-beacon" id="lf-user-beacon">
        <div class="lf-user-pulse"></div>
        <div class="lf-user-dot"></div>
        <div class="lf-user-speed" id="lf-user-speed">0 mph</div>
      </div>`,
      iconSize: [22, 22],
      iconAnchor: [11, 11]
    });
    userMarker = L.marker([39.8862, -105.7632], { icon, zIndexOffset: 1000 });
  }

  // Query live OpenStreetMap Overpass API for exact Winter Park ski runs & lifts
  async function loadLiveWinterParkOSM() {
    const bbox = '39.835,-105.815,39.898,-105.735';
    const query = `[out:json][timeout:18];(way["piste:type"~"downhill|snow_park"](${bbox});way["aerialway"~"chair_lift|gondola|drag_lift|platter|magic_carpet|mixed_lift"](${bbox}););out body geom;`;
    const endpoints = [
      'https://overpass-api.de/api/interpreter',
      'https://overpass.kumi.systems/api/interpreter'
    ];

    for (const url of endpoints) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'data=' + encodeURIComponent(query)
        });
        if (!res.ok) continue;
        const json = await res.json();
        if (json && Array.isArray(json.elements) && json.elements.length > 0) {
          ingestOsmElements(json.elements);
          return;
        }
      } catch (_) {
        // Try next mirror or rely on OpenSnowMap tiles + built-in fallback
      }
    }
  }

  function ingestOsmElements(elements) {
    const { LIFTS, RUNS } = window.WPData;
    osmRunsById.clear();
    osmRunsByName.clear();
    osmLiftsByMatch.clear();

    const rawRuns = [];
    const rawLifts = [];

    elements.forEach(el => {
      if (!el.geometry || el.geometry.length < 2) return;
      const tags = el.tags || {};
      const latlngs = el.geometry.map(pt => [pt.lat, pt.lon]);

      if (tags.aerialway) {
        rawLifts.push({ id: `osm-lift-${el.id}`, name: tags.name || 'Winter Park Lift', tags, latlngs });
      } else if (tags['piste:type']) {
        const diff = mapOsmDifficulty(tags);
        rawRuns.push({
          id: `osm-run-${el.id}`,
          name: tags.name || tags['piste:name'] || 'Winter Park Trail',
          difficulty: diff,
          groomed: tags['piste:grooming'] === 'classic' || tags['piste:grooming'] === 'classic+skating' || tags['piste:grooming'] === 'backcountry' ? tags['piste:grooming'] !== 'backcountry' : (diff === 'green' || diff === 'blue'),
          tags,
          latlngs
        });
      }
    });

    // Match real OSM lifts to our 15 named Winter Park lifts (for accurate wait badge anchors)
    LIFTS.forEach(lift => {
      const key = normName(lift.name).replace('express', '').replace('the', '');
      const match = rawLifts.find(rl => {
        const rk = normName(rl.name).replace('express', '').replace('the', '');
        if (!rk) return false;
        if (rk.includes(key) || key.includes(rk)) return true;
        if (lift.id === 'wild-spur' && rk.includes('pioneer')) return true;
        if (lift.id === 'explorer' && rk.includes('eskimo')) return true;
        return false;
      });
      if (match) {
        // Ensure base terminal is the northern/lower end (higher latitude on Winter Park slopes)
        const first = match.latlngs[0];
        const last = match.latlngs[match.latlngs.length - 1];
        const baseLatLng = first[0] >= last[0] ? first : last;
        const ordered = first[0] >= last[0] ? match.latlngs : [...match.latlngs].reverse();
        osmLiftsByMatch.set(lift.id, { latlngs: ordered, baseLatLng });
      }
    });

    // Store real OSM runs for interactive clickable overlays & accurate GPS simulation
    rawRuns.forEach(rr => {
      osmRunsById.set(rr.id, rr);
      const nk = normName(rr.name);
      if (nk && !osmRunsByName.has(nk)) {
        osmRunsByName.set(nk, rr);
      }
    });

    // Link our curated RUNS dataset to exact OSM GPS polylines when names match
    RUNS.forEach(run => {
      const nk = normName(run.name);
      const match = osmRunsByName.get(nk);
      if (match) {
        // Ensure downhill order (south/higher summit -> north/lower base on Winter Park)
        const first = match.latlngs[0];
        const last = match.latlngs[match.latlngs.length - 1];
        run.gpsPoints = first[0] <= last[0] ? match.latlngs : [...match.latlngs].reverse();
      }
    });

    osmLoaded = true;
    renderOsmRuns();
    renderFallbackLifts();
    renderWaitBadges();

    if (callbacks.onOsmLoaded) {
      callbacks.onOsmLoaded({ runCount: rawRuns.length, liftCount: rawLifts.length });
    }
  }

  function renderOsmRuns() {
    if (!osmRunsGroup) return;
    osmRunsGroup.clearLayers();
    const { DIFFICULTY, RUNS } = window.WPData;

    // If Overpass hasn't finished yet, immediately render our 42 curated runs using derived GPS paths
    // so open/closed RED run colors appear instantaneously on load!
    if (!osmLoaded || osmRunsById.size === 0) {
      RUNS.forEach(run => {
        const visible = state.activeDifficulties.has(run.difficulty) &&
          (state.activeTerritory === 'all' || run.territory === state.activeTerritory);
        const diff = DIFFICULTY[run.difficulty] || DIFFICULTY.blue;
        const closed = window.WPLiveFeed ? window.WPLiveFeed.isTrailClosed(run.name, run) : false;
        const coords = getRunGpsCoords(run);

        const line = L.polyline(coords, {
          color: closed ? '#dc2626' : diff.color,
          weight: visible ? (closed ? 4.2 : 3.5) : 1.5,
          opacity: visible ? (closed ? 0.92 : 0.84) : 0.12,
          dashArray: !closed && run.difficulty === 'double-black' ? '6 4' : null
        });

        if (visible) {
          line.bindTooltip(
            closed ? `⛔ ${run.name} — CLOSED` : `${diff.symbol} ${run.name} (${diff.shortLabel} · Open)`,
            { sticky: true }
          );
        }

        line.on('click', (ev) => {
          L.DomEvent.stopPropagation(ev);
          if (callbacks.onSelectRun) callbacks.onSelectRun(run);
        });
        line.addTo(osmRunsGroup);
      });
      return;
    }

    osmRunsById.forEach(rr => {
      const visible = state.activeDifficulties.has(rr.difficulty);
      const diff = DIFFICULTY[rr.difficulty] || DIFFICULTY.blue;
      const nk = normName(rr.name);
      const matched = RUNS.find(r => normName(r.name) === nk);
      const closed = window.WPLiveFeed ? window.WPLiveFeed.isTrailClosed(rr.name, matched || null) : false;

      const line = L.polyline(rr.latlngs, {
        color: closed ? '#dc2626' : diff.color,
        weight: visible ? (closed ? 4.2 : 3.6) : 1.5,
        opacity: visible ? (closed ? 0.92 : 0.85) : 0.12,
        dashArray: !closed && rr.difficulty === 'double-black' ? '6 4' : null
      });

      if (visible) {
        line.bindTooltip(
          closed ? `⛔ ${rr.name} — CLOSED` : `${diff.symbol} ${rr.name} (${diff.shortLabel} · Open)`,
          { sticky: true }
        );
      }

      line.on('click', (ev) => {
        L.DomEvent.stopPropagation(ev);
        if (matched) {
          if (callbacks.onSelectRun) callbacks.onSelectRun(matched);
        } else {
          const first = rr.latlngs[0];
          const last = rr.latlngs[rr.latlngs.length - 1];
          const synthRun = {
            id: rr.id,
            name: rr.name,
            territory: 'winter-park',
            difficulty: rr.difficulty,
            liftId: null,
            topElev: 11050,
            bottomElev: 9850,
            lengthMi: Number((computePathMiles(rr.latlngs)).toFixed(2)) || 0.8,
            avgPitchPct: rr.difficulty === 'green' ? 14 : rr.difficulty === 'blue' ? 23 : rr.difficulty === 'black' ? 36 : 46,
            groomed: rr.groomed,
            liveStatus: closed ? 'closed' : 'open',
            gpsPoints: first[0] <= last[0] ? rr.latlngs : [...rr.latlngs].reverse()
          };
          if (callbacks.onSelectRun) callbacks.onSelectRun(synthRun);
        }
      });

      line.addTo(osmRunsGroup);
    });
  }

  function computePathMiles(latlngs) {
    let total = 0;
    for (let i = 1; i < latlngs.length; i++) {
      const [lat1, lon1] = latlngs[i - 1];
      const [lat2, lon2] = latlngs[i];
      const R = 3958.8;
      const toRad = d => d * Math.PI / 180;
      const dLat = toRad(lat2 - lat1);
      const dLon = toRad(lon2 - lon1);
      const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
      total += 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }
    return total;
  }

  // Provide real GPS coordinates for any curated lift or run (for accurate tracking on the real map)
  function getLiftGpsCoords(liftId) {
    const osm = osmLiftsByMatch.get(liftId);
    if (osm && osm.latlngs.length >= 2) return osm.latlngs;
    const fb = window.WPData.LIFT_GPS[liftId];
    return fb ? [fb.from, fb.to] : [[39.8862, -105.7632], [39.8748, -105.7720]];
  }

  function getRunGpsCoords(run) {
    if (run.gpsPoints && run.gpsPoints.length >= 2) return run.gpsPoints;
    // Derive realistic curved downhill GPS path from the lift that serves this run
    const liftCoords = getLiftGpsCoords(run.liftId || 'gondola');
    const top = liftCoords[liftCoords.length - 1];
    const bot = liftCoords[0];
    // Deterministic slight lateral offset per run so parallel runs spread naturally
    let hash = 0;
    for (let i = 0; i < run.id.length; i++) hash = ((hash << 5) - hash) + run.id.charCodeAt(i);
    const offsetLng = ((hash % 9) - 4) * 0.00055;
    const mid1 = [
      top[0] + (bot[0] - top[0]) * 0.33,
      top[1] + (bot[1] - top[1]) * 0.33 + offsetLng
    ];
    const mid2 = [
      top[0] + (bot[0] - top[0]) * 0.68,
      top[1] + (bot[1] - top[1]) * 0.68 + offsetLng * 1.15
    ];
    return [top, mid1, mid2, bot];
  }

  // Public API matching WPMap so app.js drives both seamlessly
  function setBaseStyle(styleName) {
    if (!initialized || !baseLayers[styleName]) return;
    Object.values(baseLayers).forEach(layer => {
      if (map.hasLayer(layer)) map.removeLayer(layer);
    });
    baseLayers[styleName].addTo(map);
    if (pistesTileLayer && state.showPistes) {
      pistesTileLayer.bringToFront();
    }
    activeBaseStyle = styleName;
  }

  function setTerritory(territoryId) {
    state.activeTerritory = territoryId;
    renderWaitBadges();
    renderOsmRuns();
    if (!initialized) return;
    const terr = window.WPData.TERRITORIES.find(t => t.id === territoryId);
    if (terr && terr.gpsCenter) {
      map.flyTo(terr.gpsCenter, terr.gpsZoom || 14, { duration: 0.65 });
    }
  }

  function setDifficulties(diffSet) {
    state.activeDifficulties = new Set(diffSet);
    renderOsmRuns();
  }

  function setLayerOption(key, val) {
    if (key in state) {
      state[key] = val;
      if (key === 'showWaitBadges') renderWaitBadges();
      if (key === 'showBuddies' && window.WPGroup) updateGroupMembers(window.WPGroup.state);
      if (key === 'showTrack' && trackGroup) {
        if (val) trackGroup.addTo(map);
        else map.removeLayer(trackGroup);
      }
    }
  }

  function setFollowUser(enabled) {
    state.followUser = enabled;
  }

  function updateUserPosition({ lat, lng, speedMph = 0, activity = 'idle', visible = true }) {
    if (!initialized || !userMarker) return;
    if (!visible) {
      if (map.hasLayer(userMarker)) map.removeLayer(userMarker);
      return;
    }
    userMarker.setLatLng([lat, lng]);
    if (!map.hasLayer(userMarker)) userMarker.addTo(map);

    const spdEl = document.getElementById('lf-user-speed');
    if (spdEl) {
      spdEl.textContent = activity === 'lift' ? 'LIFT' : `${Math.round(speedMph)} mph`;
      spdEl.style.borderColor = activity === 'lift' ? '#f59e0b' : '#38bdf8';
    }

    if (state.followUser) {
      map.panTo([lat, lng], { animate: false });
    }
  }

  function updateTrackGpsSegments(gpsSegments) {
    if (!initialized || !skiTrackLine || !liftTrackLine) return;
    const skiMulti = [];
    const liftMulti = [];
    gpsSegments.forEach(seg => {
      if (!seg.latlngs || seg.latlngs.length < 2) return;
      if (seg.mode === 'lift') liftMulti.push(seg.latlngs);
      else skiMulti.push(seg.latlngs);
    });
    skiTrackLine.setLatLngs(skiMulti);
    liftTrackLine.setLatLngs(liftMulti);
  }

  function focusLift(lift) {
    if (!initialized) return;
    const coords = getLiftGpsCoords(lift.id);
    const mid = coords[Math.floor(coords.length / 2)];
    map.flyTo(mid, 15, { duration: 0.6 });
  }

  function focusRun(run) {
    if (!initialized) return;
    const coords = getRunGpsCoords(run);
    const mid = coords[Math.floor(coords.length / 2)];
    map.flyTo(mid, 15, { duration: 0.6 });
  }

  function focusPoint(lat, lng, zoom = 15) {
    if (!initialized) return;
    map.flyTo([lat, lng], zoom, { duration: 0.6 });
  }

  function invalidateSize() {
    if (initialized && map) {
      setTimeout(() => map.invalidateSize(), 60);
    }
  }

  return {
    init,
    isInitialized: () => initialized,
    setBaseStyle,
    setTerritory,
    setDifficulties,
    setLayerOption,
    setFollowUser,
    refreshLifts: () => { renderFallbackLifts(); renderWaitBadges(); },
    refreshRuns: () => { renderOsmRuns(); },
    updateGroupMembers,
    updateUserPosition,
    updateTrackGpsSegments,
    getLiftGpsCoords,
    getRunGpsCoords,
    focusLift,
    focusRun,
    focusPoint,
    zoomIn: () => initialized && map.zoomIn(),
    zoomOut: () => initialized && map.zoomOut(),
    fitFullMountain: () => initialized && map.flyTo([39.8695, -105.7695], 14, { duration: 0.6 }),
    invalidateSize
  };
})();
