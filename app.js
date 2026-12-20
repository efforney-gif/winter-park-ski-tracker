// Winter Park Ski Tracker — Main UI Controller

(() => {
  const { DIFFICULTY, TERRITORIES, RESORT_CONDITIONS, LIFTS, RUNS, LANDMARKS, SIM_ROUTES } = window.WPData;

  let activeTab = 'track';
  let activeGroupSubTab = 'roster'; // 'roster' | 'chat'
  let lastChatRenderKey = '';
  let activeMapMode = 'real-topo'; // 'real-topo' | 'real-sat' | 'illustrated'
  let liftTerritoryFilter = 'all';
  let liftSort = 'wait-asc';
  let runTerritoryFilter = 'all';
  let runDiffFilter = 'all';
  let runStatusFilter = 'all';
  let mapTheme = 'alpine';
  let followUser = false;
  let toastTimer = null;

  // DOM Cache
  const $ = (id) => document.getElementById(id);

  function showToast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }

  function formatDuration(sec) {
    const s = Math.floor(sec);
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(rem)}` : `${pad(mins)}:${pad(rem)}`;
  }

  function territoryName(id) {
    const t = TERRITORIES.find(x => x.id === id);
    return t ? t.shortName : id;
  }

  function diffBadgeHtml(diffId, withLabel = false) {
    const d = DIFFICULTY[diffId] || DIFFICULTY.blue;
    return `<span class="diff-badge ${d.id}" title="${d.label}">${d.symbol}${withLabel ? ` ${d.shortLabel}` : ''}</span>`;
  }

  // === INITIALIZE APP ===
  function boot() {
    renderHeaderConditions();
    renderTerritoryBar();
    renderDifficultyBar();
    populateRouteSelect();
    populateFilterSelects();

    window.WPMap.init($('map-container'), {
      onSelectRun: (run) => run ? openRunInspector(run) : closeInspector(),
      onSelectLift: (lift) => openLiftInspector(lift),
      onSelectLandmark: (lm) => openLandmarkInspector(lm),
      onSelectMember: (m) => openMemberInspector(m)
    });

    const realOk = window.WPRealMap && window.WPRealMap.init($('real-map-container'), {
      onSelectRun: (run) => run ? openRunInspector(run) : closeInspector(),
      onSelectLift: (lift) => openLiftInspector(lift),
      onSelectLandmark: (lm) => openLandmarkInspector(lm),
      onSelectMember: (m) => openMemberInspector(m),
      onOsmLoaded: ({ runCount, liftCount }) => {
        showToast(`Loaded ${runCount} real Winter Park runs & ${liftCount} lifts`);
      }
    });

    if (realOk) {
      setMapMode('real-topo');
    } else {
      setMapMode('illustrated');
    }

    bindTabs();
    bindTrackerControls();
    bindLiftControls();
    bindGroupControls();
    bindRunControls();
    bindMapControls();
    bindSearch();
    bindPwaControls();
    bindPermissionControls();
    bindShareControls();

    // Handle shared Group Invite Links (?join=WP-7429&group=Winter+Park+Crew)
    const params = new URLSearchParams(window.location.search);
    const joinCode = params.get('join');
    const joinGroupName = params.get('group') || '';
    if (joinCode && window.WPGroup) {
      const res = window.WPGroup.joinGroupByCode(joinCode, joinGroupName);
      if (res && res.group) {
        switchTab('group');
        showToast(`Joined "${res.group.name}" (${res.group.code})!`);
      }
    }

    // Handle Android Home Screen Shortcut deep links (?tab=lifts|group|track|runs)
    const urlTab = params.get('tab');
    if (urlTab && ['track', 'lifts', 'group', 'runs'].includes(urlTab)) {
      switchTab(urlTab);
    }

    // Subscribe to Live Tracker updates
    window.WPTracker.onUpdate(renderTrackerUI);
    // Subscribe to Live Lift Wait updates
    window.WPLifts.onUpdate((snap) => {
      renderLiftsUI(snap);
      renderHeaderConditions();
      window.WPMap.refreshLifts();
      if (window.WPRealMap) window.WPRealMap.refreshLifts();
    });
    // Subscribe to Multi-Person Group Tracking updates
    if (window.WPGroup) {
      window.WPGroup.onUpdate((gState) => {
        renderGroupUI(gState);
        window.WPMap.updateGroupMembers(gState);
        if (window.WPRealMap) window.WPRealMap.updateGroupMembers(gState);
      });
      window.WPGroup.init();
    }
    // Subscribe to Live Winter Park Resort Feed, Open-Meteo Weather & Mountain Time Schedule
    if (window.WPLiveFeed) {
      window.WPLiveFeed.onUpdate(() => {
        renderHeaderConditions();
        renderLiftsUI(window.WPLifts.getSnapshot());
        renderRunsDirectory();
        window.WPMap.refreshLifts();
        window.WPMap.refreshRuns();
        if (window.WPRealMap) {
          window.WPRealMap.refreshLifts();
          window.WPRealMap.refreshRuns();
        }
      });
      window.WPLiveFeed.init();
    }

    // Initial renders
    renderTrackerUI(window.WPTracker.state);
    renderLiftsUI(window.WPLifts.getSnapshot());
    renderRunsDirectory();
  }

  function renderHeaderConditions() {
    const summary = window.WPLifts.getSummary();
    const lf = window.WPLiveFeed ? window.WPLiveFeed.state : null;

    $('cond-snow').textContent = `${RESORT_CONDITIONS.snow24hIn}" / 24h`;
    $('cond-base').textContent = `${RESORT_CONDITIONS.baseDepthIn}"`;
    const windStr = RESORT_CONDITIONS.windMph !== null ? ` · ${RESORT_CONDITIONS.windMph}mph ${RESORT_CONDITIONS.windDir || ''}` : '';
    $('cond-temp').textContent = `${RESORT_CONDITIONS.tempSummitF}°F Summit${windStr}`;
    $('cond-lifts').textContent = `${summary.openCount}/${summary.totalCount} Open`;

    const runsEl = $('cond-runs');
    if (runsEl) {
      const rs = lf && lf.runsSummary ? lf.runsSummary : { openCount: 0, totalCount: RUNS.length };
      if (rs.feedTrailCount > 0) {
        runsEl.textContent = `${rs.feedOpenCount}/${rs.feedTrailCount} Open`;
      } else {
        runsEl.textContent = `${rs.openCount}/${rs.totalCount} Open`;
      }
    }

    const waitStr = summary.openCount === 0
      ? 'Closed'
      : summary.avgWait === null ? 'Open' : `${summary.avgWait}m Avg Wait`;
    $('cond-avg-wait').textContent = waitStr;

    const tabPill = $('tab-lifts-pill');
    if (tabPill) {
      tabPill.textContent = summary.openCount === 0 ? 'Closed' : (summary.avgWait === null ? 'Open' : `${summary.avgWait}m`);
    }

    const dot = $('live-status-dot');
    const sub = $('live-header-sub');
    if (lf && dot && sub) {
      dot.className = 'live-dot ' + (lf.mode === 'demo' ? 'demo' : (summary.openCount === 0 ? 'closed' : ''));
      if (lf.mode === 'demo') {
        sub.textContent = `DEMO MODE · Simulated Peak Day (${lf.mtTimeStr})`;
      } else if (summary.openCount === 0) {
        sub.textContent = `Winter Park Closed · ${lf.mtTimeStr} · ${lf.nextOpenStr}`;
      } else {
        sub.textContent = `${lf.sourceLabel}${lf.weatherLive ? ' + Live Weather' : ''} · ${lf.mtTimeStr}`;
      }
    }
  }

  function renderTerritoryBar() {
    const bar = $('territory-bar');
    bar.innerHTML = TERRITORIES.map(t => `
      <button class="terr-pill ${t.id === 'all' ? 'active' : ''}" data-territory="${t.id}">
        ${t.shortName}
      </button>
    `).join('');

    bar.querySelectorAll('.terr-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        const tid = btn.getAttribute('data-territory');
        bar.querySelectorAll('.terr-pill').forEach(b => b.classList.toggle('active', b === btn));
        window.WPMap.setTerritory(tid, true);
        if (window.WPRealMap) window.WPRealMap.setTerritory(tid);
      });
    });
  }

  function renderDifficultyBar() {
    const bar = $('difficulty-bar');
    const items = Object.values(DIFFICULTY);
    bar.innerHTML = items.map(d => `
      <button class="diff-pill" data-diff="${d.id}" title="Filter ${d.label} runs">
        <span class="diff-swatch ${d.id}"></span>
        <span>${d.shortLabel}</span>
      </button>
    `).join('') + `<button class="diff-pill" id="btn-diff-all" title="Show all run colors">All Colors</button>`;

    const syncActive = (activeSet) => {
      bar.querySelectorAll('.diff-pill[data-diff]').forEach(btn => {
        const id = btn.getAttribute('data-diff');
        btn.classList.toggle('inactive', !activeSet.has(id));
      });
    };

    bar.querySelectorAll('.diff-pill[data-diff]').forEach(btn => {
      btn.addEventListener('click', () => {
        const activeSet = window.WPMap.toggleDifficulty(btn.getAttribute('data-diff'));
        if (window.WPRealMap) window.WPRealMap.setDifficulties(activeSet);
        syncActive(activeSet);
      });
    });

    $('btn-diff-all').addEventListener('click', () => {
      const activeSet = window.WPMap.setAllDifficulties();
      if (window.WPRealMap) window.WPRealMap.setDifficulties(activeSet);
      syncActive(activeSet);
    });
  }

  function populateRouteSelect() {
    const html = window.WPData.SIM_ROUTES.map(r => `
      <option value="${r.id}">${r.name} — ${r.badge}</option>
    `).join('');
    $('sim-route-select').innerHTML = html;
    const memberRouteSel = $('new-member-route');
    if (memberRouteSel) memberRouteSel.innerHTML = html;
  }

  function populateFilterSelects() {
    const terrOptions = TERRITORIES.map(t => `<option value="${t.id}">${t.name}</option>`).join('');
    $('lift-territory-filter').innerHTML = terrOptions;
    $('run-territory-filter').innerHTML = terrOptions;

    const diffOptions = `<option value="all">All Run Colors</option>` +
      Object.values(DIFFICULTY).map(d => `<option value="${d.id}">${d.symbol} ${d.shortLabel} (${d.label})</option>`).join('');
    $('run-diff-filter').innerHTML = diffOptions;
  }

  // === SIDEBAR TABS & MINIMIZE CONTROLS ===
  function refreshMapSizes() {
    if (window.WPRealMap) {
      window.WPRealMap.invalidateSize();
      setTimeout(() => window.WPRealMap.invalidateSize(), 260);
    }
  }

  function syncMobileDrawerLabel() {
    const lbl = $('drawer-toggle-label');
    const sb = $('sidebar');
    if (lbl && sb) {
      lbl.textContent = sb.classList.contains('collapsed') ? '⌃ Expand Info Panel' : '⌄ Minimize Panel';
    }
  }

  function bindTabs() {
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        switchTab(btn.getAttribute('data-tab'));
      });
    });

    const sb = $('sidebar');
    const drawerBtn = $('mobile-drawer-btn');
    const minSidebarBtn = $('btn-minimize-sidebar');
    const expandSidebarBtn = $('btn-expand-sidebar');

    // Mobile drawer tap toggle
    if (drawerBtn && sb) {
      drawerBtn.addEventListener('click', () => {
        sb.classList.toggle('collapsed');
        syncMobileDrawerLabel();
        refreshMapSizes();
      });
    }

    // Mobile touch swipe down/up on drawer handle bar to minimize/expand
    const handleBar = $('sidebar-handle-bar');
    if (handleBar && sb) {
      let touchStartY = null;
      handleBar.addEventListener('touchstart', (ev) => {
        if (ev.touches.length === 1) touchStartY = ev.touches[0].clientY;
      }, { passive: true });
      handleBar.addEventListener('touchend', (ev) => {
        if (touchStartY === null || !ev.changedTouches.length) return;
        const dy = ev.changedTouches[0].clientY - touchStartY;
        touchStartY = null;
        if (dy > 28) {
          sb.classList.add('collapsed');
          syncMobileDrawerLabel();
          refreshMapSizes();
        } else if (dy < -28) {
          sb.classList.remove('collapsed');
          syncMobileDrawerLabel();
          refreshMapSizes();
        }
      }, { passive: true });
    }

    // Desktop sidebar minimize / expand
    if (minSidebarBtn && expandSidebarBtn && sb) {
      minSidebarBtn.addEventListener('click', () => {
        sb.classList.add('desktop-minimized');
        expandSidebarBtn.classList.add('show');
        refreshMapSizes();
      });
      expandSidebarBtn.addEventListener('click', () => {
        sb.classList.remove('desktop-minimized');
        expandSidebarBtn.classList.remove('show');
        refreshMapSizes();
      });
    }

    // Top Header Minimize / Restore
    const topHeader = $('top-header');
    const minHeaderBtn = $('btn-minimize-header');
    const restoreHeaderBtn = $('btn-restore-header');
    if (topHeader && minHeaderBtn && restoreHeaderBtn) {
      minHeaderBtn.addEventListener('click', () => {
        topHeader.classList.add('minimized');
        restoreHeaderBtn.classList.add('show');
        refreshMapSizes();
      });
      restoreHeaderBtn.addEventListener('click', () => {
        topHeader.classList.remove('minimized');
        restoreHeaderBtn.classList.remove('show');
        refreshMapSizes();
      });
    }

    // Floating Map Filters Collapse / Expand (default collapsed on compact phone screens so map is wide open!)
    const filtersWrap = $('map-filters-collapsible');
    const toggleFiltersBtn = $('btn-toggle-map-filters');
    if (filtersWrap && toggleFiltersBtn) {
      const syncFiltersBtn = () => {
        const isCollapsed = filtersWrap.classList.contains('collapsed');
        toggleFiltersBtn.textContent = isCollapsed ? '🎛 Filters' : '⌃ Hide Filters';
      };
      if (window.innerWidth <= 768) {
        filtersWrap.classList.add('collapsed');
      }
      syncFiltersBtn();
      toggleFiltersBtn.addEventListener('click', () => {
        filtersWrap.classList.toggle('collapsed');
        syncFiltersBtn();
      });
    }
  }

  function switchTab(tabId) {
    activeTab = tabId;
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.getAttribute('data-tab') === tabId));
    document.querySelectorAll('.tab-pane').forEach(p => p.classList.toggle('active', p.id === `pane-${tabId}`));
    $('sidebar').classList.remove('collapsed');
    $('sidebar').classList.remove('desktop-minimized');
    const expBtn = $('btn-expand-sidebar');
    if (expBtn) expBtn.classList.remove('show');
    syncMobileDrawerLabel();
    refreshMapSizes();
    if (tabId === 'group' && activeGroupSubTab === 'chat' && window.WPGroup) {
      window.WPGroup.markActiveChatRead();
    }
  }

  // === TRACKER CONTROLS & RENDERING ===
  function bindTrackerControls() {
    $('mode-sim-btn').addEventListener('click', () => {
      $('mode-sim-btn').classList.add('active');
      $('mode-gps-btn').classList.remove('active');
      $('sim-controls-wrap').style.display = '';
      $('gps-banner').classList.remove('show');
      if (window.WPGroup) window.WPGroup.setHideDemoUsers(false);
      if (window.WPTracker.state.isRunning) {
        window.WPTracker.startSimulation($('sim-route-select').value);
      }
    });

    $('mode-gps-btn').addEventListener('click', async () => {
      $('mode-gps-btn').classList.add('active');
      $('mode-sim-btn').classList.remove('active');
      $('sim-controls-wrap').style.display = 'none';
      if (window.WPGroup) window.WPGroup.setHideDemoUsers(true);
      closeInspector();
      if (window.WPPermissions) {
        await window.WPPermissions.activateForTracking({ currentFollowUser: followUser });
      }
      window.WPTracker.startRealGps();
      showToast('Live GPS active — demo users removed from map');
    });

    $('btn-switch-sim').addEventListener('click', () => {
      $('mode-sim-btn').click();
      window.WPTracker.startSimulation($('sim-route-select').value);
      showToast('Switched to Winter Park On-Mountain Simulator');
    });

    $('sim-route-select').addEventListener('change', (e) => {
      if (window.WPTracker.state.isRunning && window.WPTracker.state.mode === 'sim') {
        window.WPTracker.startSimulation(e.target.value);
      }
    });

    $('btn-track-main').addEventListener('click', async () => {
      const st = window.WPTracker.state;
      if (!st.isRunning) {
        if (window.WPPermissions) {
          await window.WPPermissions.activateForTracking({ currentFollowUser: followUser });
        }
        const isGps = $('mode-gps-btn').classList.contains('active');
        if (isGps) {
          window.WPTracker.startRealGps();
          showToast('Live GPS tracking ON — permissions & wake lock active');
        } else {
          window.WPTracker.startSimulation($('sim-route-select').value);
          showToast('Tracking ON — saved previous settings snapshot');
        }
      } else {
        window.WPTracker.togglePause();
      }
    });

    $('btn-track-stop').addEventListener('click', async () => {
      window.WPTracker.stopTrackingKeepLog();
      if (window.WPPermissions) {
        const res = await window.WPPermissions.deactivateAndRestore();
        if (typeof res.restoredFollowUser === 'boolean') {
          followUser = res.restoredFollowUser;
          window.WPMap.setFollowUser(followUser);
          if (window.WPRealMap) window.WPRealMap.setFollowUser(followUser);
          $('ctrl-follow').classList.toggle('active', followUser);
        }
      }
      showToast('Tracking OFF — GPS stopped & previous settings restored');
    });

    $('btn-track-reset').addEventListener('click', async () => {
      window.WPTracker.stopAndReset();
      if (window.WPPermissions && window.WPPermissions.state.trackingArmed) {
        await window.WPPermissions.deactivateAndRestore();
      }
      window.WPMap.updateUserPosition({ visible: false });
      window.WPMap.updateTrackSegments([]);
      if (window.WPRealMap) {
        window.WPRealMap.updateUserPosition({ visible: false });
        window.WPRealMap.updateTrackGpsSegments([]);
      }
      showToast('Session cleared & GPS settings restored');
    });

    $('btn-export-gpx').addEventListener('click', () => {
      window.WPTracker.exportGPX();
      showToast('Exported Winter Park GPX track');
    });

    document.querySelectorAll('.speed-pills .mini-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        const spd = Number(btn.getAttribute('data-speed'));
        window.WPTracker.setSimSpeed(spd);
        document.querySelectorAll('.speed-pills .mini-pill').forEach(b => b.classList.toggle('active', b === btn));
      });
    });
  }

  function renderTrackerUI(st) {
    // Update Start / Pause / Off Buttons
    const mainBtn = $('btn-track-main');
    const stopBtn = $('btn-track-stop');
    if (!st.isRunning) {
      mainBtn.textContent = '▶ Start Ski Tracking';
      mainBtn.classList.remove('paused');
      if (stopBtn) stopBtn.style.display = 'none';
    } else if (st.isPaused) {
      mainBtn.textContent = '▶ Resume';
      mainBtn.classList.add('paused');
      if (stopBtn) stopBtn.style.display = '';
    } else {
      mainBtn.textContent = '⏸ Pause';
      mainBtn.classList.remove('paused');
      if (stopBtn) stopBtn.style.display = '';
    }

    // GPS Banner if outside 2-mile Winter Park tracking radius or permission denied
    const banner = $('gps-banner');
    if (st.mode === 'gps' && (st.gpsStatus === 'outside-resort' || st.gpsStatus === 'denied' || st.gpsStatus === 'unsupported')) {
      const distText = typeof st.distanceFromMountainMi === 'number' && st.distanceFromMountainMi > 0
        ? `${st.distanceFromMountainMi.toFixed(1)} mi from Winter Park`
        : `${st.lat.toFixed(3)}°, ${st.lng.toFixed(3)}°`;
      const msg = st.gpsStatus === 'denied'
        ? 'Location permission was denied. Enable GPS on the mountain or try the live simulator.'
        : st.gpsStatus === 'unsupported'
        ? 'Browser geolocation is unavailable here.'
        : `You are ${distText} — live tracking works on Winter Park Resort and up to 2 miles from the mountain.`;
      $('gps-banner-msg').textContent = msg;
      banner.classList.add('show');
    } else {
      banner.classList.remove('show');
    }

    // Live Activity Banner
    const actBadge = $('activity-badge');
    const actName = $('activity-name');
    actBadge.className = 'activity-badge ' + (st.activity === 'ski' ? 'ski' : st.activity === 'lift' ? 'lift' : '');
    if (!st.isRunning) {
      actBadge.textContent = 'STANDBY';
      actName.innerHTML = 'Ready at Winter Park Base';
    } else if (st.currentEntity?.kind === 'approach') {
      actBadge.textContent = 'WITHIN 2 MI';
      actName.innerHTML = `<span>📍 ${st.currentEntity.name}</span>`;
    } else if (st.currentEntity?.kind === 'run') {
      actBadge.textContent = 'SKIING';
      actName.innerHTML = `${diffBadgeHtml(st.currentEntity.difficulty)} <span>${st.currentEntity.name}</span>`;
    } else if (st.currentEntity?.kind === 'lift') {
      actBadge.textContent = 'ON LIFT';
      actName.innerHTML = `<span class="diff-badge lift-tag">↑</span> <span>${st.currentEntity.name}</span>`;
    } else {
      actBadge.textContent = 'TRACKING';
      actName.innerHTML = 'Winter Park Resort';
    }

    // Telemetry Metrics
    $('stat-speed').textContent = Math.round(st.speedMph);
    $('stat-max-speed').textContent = Math.round(st.maxSpeedMph);
    $('stat-elev').textContent = st.elevationFt.toLocaleString();
    $('stat-vert').textContent = Math.round(st.verticalSkiedFt).toLocaleString();
    $('stat-dist').textContent = st.distanceMi.toFixed(2);
    $('stat-time').textContent = formatDuration(st.elapsedSec);
    $('stat-runs-summary').textContent = `${st.runsCount} runs · ${st.liftsCount} lifts`;

    // Sync BOTH Map Views (Illustrated SVG + Real Winter Park Leaflet Map)
    // In Live GPS mode, only show the user beacon once a real in-bounds Winter Park GPS fix is received
    const showUserMarker = st.isRunning && (st.mode === 'sim' || st.hasRealGpsFix);
    window.WPMap.updateUserPosition({
      x: st.x,
      y: st.y,
      headingDeg: st.headingDeg,
      speedMph: st.speedMph,
      activity: st.activity,
      visible: showUserMarker
    });
    window.WPMap.updateTrackSegments(st.trackSegments);

    if (window.WPRealMap) {
      window.WPRealMap.updateUserPosition({
        lat: st.lat,
        lng: st.lng,
        speedMph: st.speedMph,
        activity: st.activity,
        visible: showUserMarker
      });
      window.WPRealMap.updateTrackGpsSegments(st.gpsTrackSegments);
    }

    // Draw Elevation Profile Sparkline
    window.WPTracker.drawElevationChart($('elev-canvas'));

    // Run Log
    const logEl = $('run-log-list');
    if (!st.runLog.length) {
      logEl.innerHTML = `<div class="empty-state">Completed runs & lift rides will appear here automatically.</div>`;
    } else {
      logEl.innerHTML = st.runLog.slice(0, 20).map(item => `
        <div class="log-item">
          <div class="log-left">
            ${item.kind === 'run' ? diffBadgeHtml(item.difficulty) : `<span class="diff-badge lift-tag">↑</span>`}
            <span class="log-name">${item.name}</span>
          </div>
          <div class="log-meta">
            ${item.kind === 'run' ? `-${item.verticalFt.toLocaleString()}' · ${item.maxSpeedMph} mph` : `+${item.verticalFt.toLocaleString()}'`} · ${item.timeStr}
          </div>
        </div>
      `).join('');
    }
  }

  // === LIFT LINE WAITS UI ===
  function bindLiftControls() {
    $('lift-territory-filter').addEventListener('change', (e) => {
      liftTerritoryFilter = e.target.value;
      renderLiftsUI(window.WPLifts.getSnapshot());
    });

    $('lift-sort-select').addEventListener('change', (e) => {
      liftSort = e.target.value;
      renderLiftsUI(window.WPLifts.getSnapshot());
    });

    $('btn-refresh-waits').addEventListener('click', async () => {
      if (window.WPLiveFeed && window.WPLiveFeed.state.mode === 'live') {
        await window.WPLiveFeed.refreshLive();
        showToast('Refreshed live Winter Park weather & lift status');
      } else {
        window.WPLifts.simulateQueueTick();
        showToast('Refreshed Demo Mode lift waits');
      }
    });

    const btnLive = $('btn-data-live');
    const btnDemo = $('btn-data-demo');
    if (btnLive && btnDemo && window.WPLiveFeed) {
      btnLive.addEventListener('click', async () => {
        await window.WPLiveFeed.setMode('live');
        showToast('Switched to Live Winter Park status & weather');
      });
      btnDemo.addEventListener('click', async () => {
        await window.WPLiveFeed.setMode('demo');
        showToast('Switched to Demo Mode (simulated open ski day)');
      });
    }
  }

  function renderLiftsUI(snap) {
    const { lifts, summary, userReports } = snap;
    const lf = window.WPLiveFeed ? window.WPLiveFeed.state : null;

    if (lf) {
      const btnLive = $('btn-data-live');
      const btnDemo = $('btn-data-demo');
      if (btnLive) btnLive.classList.toggle('active', lf.mode === 'live');
      if (btnDemo) btnDemo.classList.toggle('active', lf.mode === 'demo');

      const titleEl = $('live-feed-title');
      const subEl = $('live-feed-sub');
      const bannerEl = $('mountain-hours-banner');
      if (titleEl) {
        titleEl.textContent = lf.mode === 'demo' ? 'Demo Mode (Simulated Day)' : lf.sourceLabel;
      }
      if (subEl) {
        subEl.textContent = `${lf.mtTimeStr}${lf.weatherLive ? ' · Live Open-Meteo Weather' : ''}${lf.lastFetchedStr ? ` · Synced ${lf.lastFetchedStr}` : ''}`;
      }
      if (bannerEl) {
        if (lf.mode === 'demo') {
          bannerEl.className = 'hours-banner demo';
          bannerEl.textContent = `Showing simulated peak-day lift waits for testing. Switch to 🟢 Live for real Winter Park operating status (${lf.nextOpenStr}).`;
        } else if (summary.openCount === 0) {
          bannerEl.className = 'hours-banner closed';
          bannerEl.textContent = `🌙 All lifts are currently CLOSED (${lf.mtTimeStr}). ${lf.nextOpenStr}. Tap 🧪 Demo above to preview an open ski day.`;
        } else {
          bannerEl.className = 'hours-banner';
          bannerEl.textContent = lf.source === 'mtnpowder'
            ? `✅ Synced with Winter Park Resort mountain feed (${lf.nextOpenStr}). Tap Report on any lift to share live wait times.`
            : `✅ Within Winter Park operating hours (${lf.nextOpenStr}). Wait times are skier-reported—tap Report on any lift to share a line wait.`;
        }
      }
    }

    $('lifts-open-val').textContent = `${summary.openCount}/${summary.totalCount}`;
    $('lifts-open-val').style.color = summary.openCount === 0 ? '#94a3b8' : '#86efac';
    $('lifts-avg-val').textContent = summary.avgWait === null ? '--' : `${summary.avgWait}m`;
    $('lifts-shortest-val').textContent = summary.shortest ? `${summary.shortest.waitMin}m` : '--';

    // Beat the Crowds tips
    const tipsWrap = $('crowd-tips-wrap');
    if (summary.openCount === 0) {
      tipsWrap.innerHTML = `<div class="empty-state">Lifts are currently closed. Crowd tips appear during open hours or in Demo Mode.</div>`;
    } else if (summary.tips.length) {
      tipsWrap.innerHTML = summary.tips.map(t => `
        <div class="crowd-tip" data-alt-lift="${t.alt.id}">
          <div>
            Skip <strong>${t.busy.name}</strong> (${t.busy.waitMin}m) → Take <strong>${t.alt.name}</strong> (${t.alt.waitMin}m)
          </div>
          <span class="save-pill">Save ${t.savedMin}m</span>
        </div>
      `).join('');
      tipsWrap.querySelectorAll('.crowd-tip').forEach(card => {
        card.addEventListener('click', () => {
          const lift = LIFTS.find(l => l.id === card.getAttribute('data-alt-lift'));
          if (lift) focusLift(lift);
        });
      });
    } else {
      tipsWrap.innerHTML = `<div class="empty-state">No long lift lines reported right now!</div>`;
    }

    // Filter & Sort Lifts
    const waitOrderVal = (l) => {
      if (l.status === 'closed') return 9999;
      if (l.status === 'hold') return 9990;
      if (l.status === 'scheduled') return 9980;
      return typeof l.waitMin === 'number' ? l.waitMin : 500;
    };

    let list = lifts.filter(l => liftTerritoryFilter === 'all' || l.territory === liftTerritoryFilter);
    if (liftSort === 'wait-asc') {
      list.sort((a, b) => waitOrderVal(a) - waitOrderVal(b));
    } else if (liftSort === 'wait-desc') {
      list.sort((a, b) => (b.status === 'open' && typeof b.waitMin === 'number' ? b.waitMin : -1) - (a.status === 'open' && typeof a.waitMin === 'number' ? a.waitMin : -1));
    } else {
      list.sort((a, b) => a.name.localeCompare(b.name));
    }

    const listEl = $('lift-list');
    listEl.innerHTML = list.map(lift => {
      const tier = window.WPLifts.getWaitTier(lift);
      const trend = window.WPLifts.getTrend(lift);
      const trendIcon = trend === 'up' ? '↑' : trend === 'down' ? '↓' : '→';
      const waitText = tier === 'closed' ? 'CLOSED'
        : tier === 'scheduled' ? 'SCHEDULED'
        : tier === 'hold' ? 'WIND HOLD'
        : tier === 'open-noreport' ? 'OPEN · No wait'
        : `${lift.waitMin} min ${trendIcon}`;
      const reported = userReports.has(lift.id);
      const spark = tier === 'low' || tier === 'med' || tier === 'high'
        ? window.WPLifts.renderSparklineSvg(lift.waitHistory, tier)
        : '';

      return `
        <div class="lift-card" data-lift-id="${lift.id}">
          <div class="lift-card-top">
            <div>
              <div class="lift-name">${lift.name}</div>
              <div class="lift-sub">${lift.type} · ${territoryName(lift.territory)}${reported ? ' · <strong style="color:#38bdf8">Skier Verified</strong>' : ''}</div>
            </div>
            <span class="wait-chip ${tier}">${waitText}</span>
          </div>
          <div class="lift-card-bottom">
            <div class="lift-specs">${lift.status === 'closed' ? (lift.holdReason || 'Closed after hours') : `${lift.vertical.toLocaleString()}' vert · ${lift.rideTimeMin}m ride`}</div>
            <div style="display:flex;align-items:center;gap:8px;">
              ${spark}
              ${lift.status === 'open' ? `<button class="report-btn" data-report-toggle="${lift.id}">Report</button>` : ''}
            </div>
          </div>
          <div class="report-picker" id="report-picker-${lift.id}">
            <button class="report-opt" data-lift="${lift.id}" data-min="1">1m</button>
            <button class="report-opt" data-lift="${lift.id}" data-min="5">5m</button>
            <button class="report-opt" data-lift="${lift.id}" data-min="10">10m</button>
            <button class="report-opt" data-lift="${lift.id}" data-min="15">15m</button>
            <button class="report-opt" data-lift="${lift.id}" data-min="20">20m+</button>
          </div>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('.lift-card').forEach(card => {
      card.addEventListener('click', (ev) => {
        if (ev.target.closest('button')) return;
        const lift = LIFTS.find(l => l.id === card.getAttribute('data-lift-id'));
        if (lift) focusLift(lift);
      });
    });

    listEl.querySelectorAll('[data-report-toggle]').forEach(btn => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const id = btn.getAttribute('data-report-toggle');
        const picker = $(`report-picker-${id}`);
        if (picker) picker.classList.toggle('open');
      });
    });

    listEl.querySelectorAll('.report-opt').forEach(opt => {
      opt.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const id = opt.getAttribute('data-lift');
        const mins = Number(opt.getAttribute('data-min'));
        const updated = window.WPLifts.reportWait(id, mins);
        if (updated) {
          showToast(`Reported ${mins} min wait at ${updated.name}`);
        }
      });
    });
  }

  // === MULTI-GROUP TRACKING & GROUP CHAT UI ===
  function switchGroupSubTab(subTab) {
    activeGroupSubTab = subTab;
    $('subtab-roster-btn').classList.toggle('active', subTab === 'roster');
    $('subtab-chat-btn').classList.toggle('active', subTab === 'chat');
    $('group-view-roster').classList.toggle('active', subTab === 'roster');
    $('group-view-chat').classList.toggle('active', subTab === 'chat');
    if (subTab === 'chat' && window.WPGroup) {
      window.WPGroup.markActiveChatRead();
      const box = $('chat-messages');
      if (box) box.scrollTop = box.scrollHeight;
    }
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function bindGroupControls() {
    if (!window.WPGroup) return;

    // Multi-Group Switcher & Creation
    $('group-switcher-select').addEventListener('change', (e) => {
      const selected = window.WPGroup.selectGroup(e.target.value);
      if (selected) {
        lastChatRenderKey = '';
        if (activeGroupSubTab === 'chat') window.WPGroup.markActiveChatRead();
        showToast(`Switched to "${selected.name}"`);
      }
    });

    const createForm = $('create-group-form');
    $('btn-toggle-new-group').addEventListener('click', () => {
      createForm.classList.toggle('open');
      if (createForm.classList.contains('open')) {
        const codeInput = $('new-group-code');
        if (codeInput && !codeInput.value) codeInput.value = window.WPGroup.generateRandomSkiCode();
        $('new-group-name').focus();
      }
    });

    const randNewGrpBtn = $('btn-new-group-rand-code');
    if (randNewGrpBtn) {
      randNewGrpBtn.addEventListener('click', () => {
        $('new-group-code').value = window.WPGroup.generateRandomSkiCode();
      });
    }

    $('btn-cancel-new-group').addEventListener('click', () => {
      createForm.classList.remove('open');
      createForm.reset();
    });

    createForm.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const name = $('new-group-name').value.trim();
      const code = $('new-group-code') ? $('new-group-code').value.trim() : '';
      const firstFriend = $('new-group-first-member').value.trim();
      if (!name) return;
      const created = window.WPGroup.createGroup({ name, code, seedMemberName: firstFriend });
      createForm.classList.remove('open');
      createForm.reset();
      if (created) {
        lastChatRenderKey = '';
        showToast(`Created group "${created.name}" (${created.code})`);
      }
    });

    // SafeHunt-style Group & User Profile Modal
    const gpModal = $('group-profile-modal');
    const gpForm = $('group-profile-form');
    const gpClose = $('btn-close-gp-modal');
    const gpEditBtn = $('gp-action-edit');
    const gpCreateBtn = $('gp-action-create');
    let gpModalMode = 'edit'; // 'edit' | 'create'
    let gpSelectedColor = '#0284c7';

    const syncGpSwatches = (hex) => {
      gpSelectedColor = hex || '#0284c7';
      document.querySelectorAll('#gp-color-swatches .color-swatch').forEach(sw => {
        sw.classList.toggle('active', sw.getAttribute('data-color') === gpSelectedColor);
      });
    };

    document.querySelectorAll('#gp-color-swatches .color-swatch').forEach(sw => {
      sw.addEventListener('click', () => syncGpSwatches(sw.getAttribute('data-color')));
    });

    const setGpMode = (mode) => {
      gpModalMode = mode;
      if (gpEditBtn) gpEditBtn.classList.toggle('active', mode === 'edit');
      if (gpCreateBtn) gpCreateBtn.classList.toggle('active', mode === 'create');
      if (mode === 'create') {
        $('gp-group-name').value = '';
        $('gp-group-code').value = window.WPGroup.generateRandomSkiCode();
      } else {
        $('gp-group-name').value = window.WPGroup.state.activeGroupName || '';
        $('gp-group-code').value = window.WPGroup.state.groupCode || '';
      }
    };

    if (gpEditBtn) gpEditBtn.addEventListener('click', () => setGpMode('edit'));
    if (gpCreateBtn) gpCreateBtn.addEventListener('click', () => setGpMode('create'));

    const openGroupProfileModal = (initialMode = 'edit') => {
      const gState = window.WPGroup.state;
      $('gp-user-name').value = gState.profile?.name || '';
      syncGpSwatches(gState.profile?.color || '#0284c7');
      setGpMode(initialMode);
      $('gp-start-gps-check').checked = false;
      gpModal.classList.add('open');
      $('gp-user-name').focus();
    };

    ['btn-group-profile-pill', 'btn-open-group-modal', 'btn-edit-my-profile'].forEach(id => {
      const btn = $(id);
      if (btn) btn.addEventListener('click', () => openGroupProfileModal('edit'));
    });

    const gpRandBtn = $('gp-random-code-btn');
    if (gpRandBtn) {
      gpRandBtn.addEventListener('click', () => {
        $('gp-group-code').value = window.WPGroup.generateRandomSkiCode();
      });
    }

    if (gpClose) gpClose.addEventListener('click', () => gpModal.classList.remove('open'));
    if (gpModal) {
      gpModal.addEventListener('click', (ev) => {
        if (ev.target === gpModal) gpModal.classList.remove('open');
      });
    }

    if (gpForm) {
      gpForm.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const userName = $('gp-user-name').value.trim();
        const groupName = $('gp-group-name').value.trim();
        const groupCode = $('gp-group-code').value.trim();
        const startGps = $('gp-start-gps-check').checked;
        if (!userName || !groupName) return;

        const res = window.WPGroup.joinOrConfigureGroup({
          userName,
          userColor: gpSelectedColor,
          groupName,
          groupCode,
          mode: gpModalMode
        });

        gpModal.classList.remove('open');
        lastChatRenderKey = '';

        if (startGps) {
          $('mode-gps-btn').click();
        }
        if (res && res.group) {
          const verb = res.action === 'created' ? 'Created' : res.action === 'joined' ? 'Joined' : 'Updated';
          showToast(`${verb} "${res.group.name}" (${res.group.code}) as ${userName}`);
        }
      });
    }

    $('btn-delete-group').addEventListener('click', () => {
      const gState = window.WPGroup.state;
      if (gState.groups.length <= 1) {
        showToast('At least one ski group must remain');
        return;
      }
      const deletedName = gState.activeGroupName;
      if (window.WPGroup.deleteGroup(gState.activeGroupId)) {
        lastChatRenderKey = '';
        showToast(`Deleted group "${deletedName}"`);
      }
    });

    // Sub-tabs: Roster vs Group Chat
    $('subtab-roster-btn').addEventListener('click', () => switchGroupSubTab('roster'));
    $('subtab-chat-btn').addEventListener('click', () => switchGroupSubTab('chat'));

    // Group Chat Composer & Quick Replies
    $('chat-form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const input = $('chat-input');
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      window.WPGroup.sendMessage(text, { chatVisible: activeTab === 'group' && activeGroupSubTab === 'chat' });
    });

    $('btn-chat-share-pin').addEventListener('click', () => {
      const st = window.WPTracker.state;
      const locName = st.currentEntity ? st.currentEntity.name : 'Winter Park Base';
      window.WPGroup.sendMessage(`📍 Dropped my live pin at ${locName} (${st.elevationFt.toLocaleString()}')`, {
        chatVisible: activeTab === 'group' && activeGroupSubTab === 'chat',
        location: {
          name: locName,
          lat: st.lat,
          lng: st.lng,
          x: st.x,
          y: st.y,
          elev: st.elevationFt
        }
      });
      showToast(`Shared your pin (${locName}) with ${window.WPGroup.state.activeGroupName}`);
    });

    document.querySelectorAll('[data-quick-msg]').forEach(btn => {
      btn.addEventListener('click', () => {
        const msg = btn.getAttribute('data-quick-msg');
        window.WPGroup.sendMessage(msg, { chatVisible: activeTab === 'group' && activeGroupSubTab === 'chat' });
      });
    });

    // Tracking Toggles
    $('group-master-toggle').addEventListener('change', (e) => {
      const enabled = e.target.checked;
      window.WPGroup.setMasterEnabled(enabled);
      const layerCheck = $('layer-buddies');
      if (layerCheck) layerCheck.checked = enabled;
      showToast(enabled ? 'Group tracking turned ON' : 'Group tracking turned OFF');
    });

    $('group-trails-toggle').addEventListener('change', (e) => {
      window.WPGroup.setShowTrails(e.target.checked);
    });

    $('btn-group-all-on').addEventListener('click', () => {
      window.WPGroup.setAllMembersTracking(true);
      showToast('All group members tracking ON');
    });

    $('btn-group-all-off').addEventListener('click', () => {
      window.WPGroup.setAllMembersTracking(false);
      showToast('All group members tracking OFF');
    });

    $('btn-copy-group-code').addEventListener('click', () => {
      const code = window.WPGroup.state.groupCode;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).catch(() => {});
      }
      showToast(`Group code ${code} copied — share with your ski crew!`);
    });

    $('group-meetup-select').addEventListener('change', (e) => {
      const lmId = e.target.value || null;
      window.WPGroup.setMeetup(lmId);
      if (lmId) {
        const lm = LANDMARKS.find(l => l.id === lmId);
        if (lm) {
          window.WPMap.centerOn(lm.x, lm.y, 1.9, true);
          if (window.WPRealMap && lm.gps) window.WPRealMap.focusPoint(lm.gps[0], lm.gps[1], 15);
          showToast(`Group meetup set at ${lm.name}`);
        }
      } else {
        showToast('Group meetup cleared');
      }
    });

    $('btn-clear-meetup').addEventListener('click', () => {
      $('group-meetup-select').value = '';
      window.WPGroup.setMeetup(null);
      showToast('Group meetup cleared');
    });

    const addForm = $('add-member-form');
    let selectedMemberColor = '#ec4899';

    const syncMemberSwatches = (hex) => {
      selectedMemberColor = hex || '#ec4899';
      document.querySelectorAll('#member-color-swatches .color-swatch').forEach(sw => {
        sw.classList.toggle('active', sw.getAttribute('data-color') === selectedMemberColor);
      });
    };

    document.querySelectorAll('#member-color-swatches .color-swatch').forEach(sw => {
      sw.addEventListener('click', () => syncMemberSwatches(sw.getAttribute('data-color')));
    });

    const resetMemberForm = () => {
      addForm.reset();
      $('edit-member-id').value = '';
      $('member-form-title').textContent = 'Add Individual User to Group';
      $('btn-submit-member').textContent = 'Save User & Track';
      syncMemberSwatches('#ec4899');
    };

    $('btn-toggle-add-member').addEventListener('click', () => {
      const opening = !addForm.classList.contains('open');
      if (opening) {
        resetMemberForm();
        addForm.classList.add('open');
        $('new-member-name').focus();
      } else {
        addForm.classList.remove('open');
      }
    });

    $('btn-cancel-add-member').addEventListener('click', () => {
      addForm.classList.remove('open');
      resetMemberForm();
    });

    addForm.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const editId = $('edit-member-id').value.trim();
      const name = $('new-member-name').value.trim();
      const skill = $('new-member-skill') ? $('new-member-skill').value : 'blue';
      const phone = $('new-member-phone') ? $('new-member-phone').value.trim() : '';
      const routeId = $('new-member-route').value;
      if (!name) return;

      if (editId) {
        const updated = window.WPGroup.updateMember(editId, {
          name,
          color: selectedMemberColor,
          skill,
          phone,
          routeId
        });
        addForm.classList.remove('open');
        resetMemberForm();
        if (updated) showToast(`Updated user "${updated.name}"`);
      } else {
        const added = window.WPGroup.addMember({
          name,
          color: selectedMemberColor,
          skill,
          phone,
          routeId
        });
        addForm.classList.remove('open');
        resetMemberForm();
        if (added) {
          focusMember(added);
          showToast(`Added ${added.name} to ${window.WPGroup.state.activeGroupName} (tracking ON)`);
        }
      }
    });

    // Helper exposed internally for editing existing members
    window._wpOpenEditMember = (member) => {
      if (!member) return;
      $('edit-member-id').value = member.id;
      $('member-form-title').textContent = `Edit User: ${member.name}`;
      $('btn-submit-member').textContent = 'Update User';
      $('new-member-name').value = member.name || '';
      if ($('new-member-skill')) $('new-member-skill').value = member.skill || 'blue';
      if ($('new-member-phone')) $('new-member-phone').value = member.phone || '';
      if ($('new-member-route') && member.routeId) $('new-member-route').value = member.routeId;
      syncMemberSwatches(member.color || '#ec4899');
      addForm.classList.add('open');
      addForm.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      $('new-member-name').focus();
    };
  }

  function renderGroupUI(gState) {
    // Sync Top Header Group/Profile Pill (SafeHunt Style) & Your Profile Card
    const prof = gState.profile || { name: '', initials: 'ME', color: '#0284c7' };
    const headerDot = $('header-profile-dot');
    const headerPillText = $('header-group-pill-text');
    if (headerDot) headerDot.style.background = prof.color || '#0284c7';
    if (headerPillText) {
      const displayName = prof.name ? prof.name : 'Set Name';
      headerPillText.textContent = `${gState.activeGroupName || gState.groupCode} · ${displayName}`;
    }

    const myAv = $('my-profile-avatar');
    const myName = $('my-profile-name');
    const myMeta = $('my-profile-meta');
    if (myAv) {
      myAv.style.background = prof.color || '#0284c7';
      myAv.textContent = prof.initials || 'ME';
    }
    if (myName) {
      myName.textContent = prof.name ? `${prof.name} (You)` : 'Your Profile (Tap Edit to enter your name)';
    }
    if (myMeta) {
      myMeta.textContent = `Group: ${gState.activeGroupName} (${gState.groupCode})`;
    }

    // Sync Multi-Group Dropdown
    const switcher = $('group-switcher-select');
    if (switcher) {
      const desiredHtml = gState.groups.map(grp => {
        const visMembers = gState.hideDemoUsers
          ? grp.members.filter(m => !m.isDemo)
          : grp.members;
        const liveCnt = grp.masterEnabled ? visMembers.filter(m => m.trackingEnabled).length : 0;
        const unreadTag = grp.unreadCount ? ` · 💬${grp.unreadCount}` : '';
        return `<option value="${grp.id}" ${grp.id === gState.activeGroupId ? 'selected' : ''}>${escapeHtml(grp.name)} (${liveCnt}/${visMembers.length}${unreadTag})</option>`;
      }).join('');
      if (switcher.innerHTML !== desiredHtml) switcher.innerHTML = desiredHtml;
      switcher.value = gState.activeGroupId;
    }

    const delBtn = $('btn-delete-group');
    if (delBtn) delBtn.style.opacity = gState.groups.length <= 1 ? '0.4' : '1';

    const total = gState.members.length;
    const activeCount = gState.masterEnabled
      ? gState.members.filter(m => m.trackingEnabled).length
      : 0;

    $('group-master-toggle').checked = gState.masterEnabled;
    $('group-trails-toggle').checked = gState.showTrails;
    $('group-meetup-select').value = gState.meetupId || '';
    $('btn-clear-meetup').style.display = gState.meetupId ? '' : 'none';
    $('btn-copy-group-code').textContent = gState.groupCode;

    const pill = $('tab-group-pill');
    const totalUnread = (gState.unreadCount || 0) + (gState.totalUnreadOtherGroups || 0);
    if (pill) {
      pill.textContent = totalUnread > 0 ? `💬${totalUnread}` : (gState.masterEnabled ? `${activeCount}/${total}` : 'OFF');
    }

    const chatUnreadPill = $('chat-unread-pill');
    if (chatUnreadPill) {
      chatUnreadPill.style.display = gState.unreadCount > 0 ? 'inline-block' : 'none';
      chatUnreadPill.textContent = gState.unreadCount;
    }

    $('group-master-sub').textContent = !gState.masterEnabled
      ? 'Group tracking paused — map pins hidden'
      : gState.hideDemoUsers && total === 0
      ? 'Live GPS mode — demo skiers removed'
      : `${activeCount} of ${total} skiers sharing live location`;

    // Render Group Chat Thread (only when messages or active group changed so scroll stays steady)
    renderGroupChat(gState);

    const myLat = window.WPTracker.state.lat;
    const myLng = window.WPTracker.state.lng;
    const meetupLm = window.WPGroup.getMeetupLandmark();

    const listEl = $('group-member-list');
    if (!total) {
      listEl.innerHTML = gState.hideDemoUsers
        ? `<div class="empty-state">Demo skiers are removed in <strong>Live GPS</strong> mode. Tap <strong>＋ Add Person</strong> or <strong>📤 Share</strong> to invite real skiers to this group.</div>`
        : `<div class="empty-state">No skiers in your group yet. Click "＋ Add Person" to invite someone.</div>`;
      return;
    }

    listEl.innerHTML = gState.members.map(m => {
      const isLive = gState.masterEnabled && m.trackingEnabled;
      const distYou = isLive ? window.WPGroup.getDistanceFromPoint(m, myLat, myLng) : null;
      const distMeet = isLive && meetupLm && meetupLm.gps
        ? window.WPGroup.getDistanceFromPoint(m, meetupLm.gps[0], meetupLm.gps[1])
        : null;
      const statusBadge = !isLive
        ? '<span style="color:#64748b;">Tracking Off</span>'
        : m.activity === 'ski'
        ? `${diffBadgeHtml(m.currentDifficulty)} <span>${m.currentName} · ${m.speedMph} mph</span>`
        : `<span class="diff-badge lift-tag">↑</span> <span>${m.currentName}</span>`;

      return `
        <div class="member-card ${isLive ? '' : 'tracking-off'}" data-member-id="${m.id}">
          <div class="member-top">
            <div class="member-id" data-locate-member="${m.id}">
              <div class="member-avatar" style="background:${m.color};">${m.initials}</div>
              <div style="min-width:0;">
                <div class="member-name">
                  <span>${m.name}</span>
                  ${isLive ? `<span style="font-size:10px;color:#86efac;font-weight:700;">● LIVE</span>` : `<span style="font-size:10px;color:#64748b;font-weight:700;">OFF</span>`}
                </div>
                <div class="member-status" style="display:flex;align-items:center;gap:5px;">
                  ${statusBadge}
                </div>
              </div>
            </div>
            <label class="switch sm" title="Toggle tracking for ${m.name}">
              <input type="checkbox" data-member-toggle="${m.id}" ${m.trackingEnabled ? 'checked' : ''} />
              <span class="switch-slider"></span>
            </label>
          </div>
          <div class="member-bottom">
            <div>
              ${isLive
                ? `${m.elev.toLocaleString()}' · ${Math.round(m.verticalFt).toLocaleString()}' vert${m.phone ? ` · 📞 ${escapeHtml(m.phone)}` : distMeet ? ` · 🚩 ${distMeet}` : distYou ? ` · ${distYou} away` : ''}`
                : `${Math.round(m.verticalFt).toLocaleString()}' vert today${m.phone ? ` · 📞 ${escapeHtml(m.phone)}` : ' · Location hidden'}`}
            </div>
            <div class="member-actions">
              <button class="icon-xs-btn" data-edit-member="${m.id}" title="Edit user info">✎</button>
              ${isLive ? `<button class="icon-xs-btn" data-locate-btn="${m.id}">📍 Locate</button>` : ''}
              <button class="icon-xs-btn danger" data-remove-member="${m.id}" title="Remove from group">✕</button>
            </div>
          </div>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('[data-member-toggle]').forEach(inp => {
      inp.addEventListener('change', (ev) => {
        ev.stopPropagation();
        const id = inp.getAttribute('data-member-toggle');
        const updated = window.WPGroup.toggleMemberTracking(id, inp.checked);
        if (updated) {
          showToast(`${updated.name}: tracking ${updated.trackingEnabled ? 'ON' : 'OFF'}`);
        }
      });
    });

    listEl.querySelectorAll('[data-locate-member], [data-locate-btn]').forEach(el => {
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const id = el.getAttribute('data-locate-member') || el.getAttribute('data-locate-btn');
        const m = window.WPGroup.state.members.find(x => x.id === id);
        if (m) focusMember(m);
      });
    });

    listEl.querySelectorAll('[data-edit-member]').forEach(btn => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const id = btn.getAttribute('data-edit-member');
        const m = window.WPGroup.state.members.find(x => x.id === id);
        if (m && window._wpOpenEditMember) window._wpOpenEditMember(m);
      });
    });

    listEl.querySelectorAll('[data-remove-member]').forEach(btn => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const id = btn.getAttribute('data-remove-member');
        const m = window.WPGroup.state.members.find(x => x.id === id);
        if (m && window.WPGroup.removeMember(id)) {
          showToast(`Removed ${m.name} from group`);
        }
      });
    });
  }

  function renderGroupChat(gState) {
    const msgs = gState.messages || [];
    const lastId = msgs.length ? msgs[msgs.length - 1].id : 'empty';
    const key = `${gState.activeGroupId}:${msgs.length}:${lastId}`;
    if (key === lastChatRenderKey) return;
    lastChatRenderKey = key;

    const box = $('chat-messages');
    if (!box) return;

    if (!msgs.length) {
      box.innerHTML = `<div class="empty-state">No messages in ${escapeHtml(gState.activeGroupName)} yet. Say hi or share your mountain pin!</div>`;
      return;
    }

    box.innerHTML = msgs.map((msg, idx) => {
      if (msg.isSystem) {
        return `<div class="chat-row system"><div class="chat-system-pill">${escapeHtml(msg.text)} · ${escapeHtml(msg.timeStr)}</div></div>`;
      }
      const locHtml = msg.location ? `
        <div class="chat-loc-card" data-chat-loc-idx="${idx}">
          <span>📍 <strong>${escapeHtml(msg.location.name)}</strong>${msg.location.elev ? ` (${msg.location.elev.toLocaleString()}')` : ''}</span>
          <span style="color:#7dd3fc;font-weight:800;">View →</span>
        </div>` : '';

      return `
        <div class="chat-row ${msg.isMe ? 'me' : ''}">
          <div class="chat-avatar" style="background:${msg.senderColor || '#0284c7'};">${escapeHtml(msg.senderInitials || 'SK')}</div>
          <div class="chat-bubble">
            <div class="chat-meta">
              <span>${escapeHtml(msg.senderName)}</span>
              <span>${escapeHtml(msg.timeStr)}</span>
            </div>
            <div>${escapeHtml(msg.text)}</div>
            ${locHtml}
          </div>
        </div>
      `;
    }).join('');

    box.querySelectorAll('[data-chat-loc-idx]').forEach(el => {
      el.addEventListener('click', () => {
        const msg = msgs[Number(el.getAttribute('data-chat-loc-idx'))];
        if (!msg || !msg.location) return;
        const loc = msg.location;
        if (typeof loc.x === 'number' && typeof loc.y === 'number') {
          window.WPMap.centerOn(loc.x, loc.y, 2.0, true);
        }
        if (window.WPRealMap && typeof loc.lat === 'number' && typeof loc.lng === 'number') {
          window.WPRealMap.focusPoint(loc.lat, loc.lng, 15);
        }
        showToast(`Centered map on ${loc.name}`);
      });
    });

    box.scrollTop = box.scrollHeight;
  }

  function focusMember(member) {
    if (!window.WPGroup.state.masterEnabled || !member.trackingEnabled) {
      showToast(`${member.name} has tracking turned OFF`);
      openMemberInspector(member);
      return;
    }
    window.WPMap.centerOn(member.x, member.y, 2.0, true);
    if (window.WPRealMap && typeof member.lat === 'number') {
      window.WPRealMap.focusPoint(member.lat, member.lng, 15);
    }
    openMemberInspector(member);
  }

  function openMemberInspector(member) {
    const live = window.WPGroup.state.masterEnabled && member.trackingEnabled;
    const dist = live ? window.WPGroup.getDistanceFromPoint(member, window.WPTracker.state.lat, window.WPTracker.state.lng) : '--';
    const card = $('inspector-card');
    card.innerHTML = `
      <div class="inspector-head">
        <div style="display:flex;align-items:center;gap:9px;">
          <div class="member-avatar" style="background:${member.color};width:34px;height:34px;">${member.initials}</div>
          <div>
            <div class="inspector-title">${member.name}</div>
            <div class="lift-sub">${live ? `${member.statusText} · ${territoryName(member.territory)}` : 'Location sharing paused'}</div>
          </div>
        </div>
        <button class="close-x" id="insp-close">×</button>
      </div>
      <div class="inspector-grid">
        <div class="insp-metric"><span>Speed</span><strong>${live ? member.speedMph + ' mph' : '--'}</strong></div>
        <div class="insp-metric"><span>Elevation</span><strong>${live ? member.elev.toLocaleString() + "'" : '--'}</strong></div>
        <div class="insp-metric"><span>From You</span><strong>${dist || '--'}</strong></div>
      </div>
      <div class="lift-sub" style="margin-bottom:10px;">
        Vertical today: <strong>${Math.round(member.verticalFt).toLocaleString()}'</strong> · ${member.runsCount} runs logged
      </div>
      <div class="inspector-actions">
        <button class="btn-primary" id="insp-toggle-member">${member.trackingEnabled ? '⏸ Turn Tracking Off' : '▶ Turn Tracking On'}</button>
        <button class="btn-secondary" id="insp-open-group">Group Tab</button>
      </div>
    `;
    card.classList.add('open');

    $('insp-close').addEventListener('click', closeInspector);
    $('insp-toggle-member').addEventListener('click', () => {
      const updated = window.WPGroup.toggleMemberTracking(member.id);
      if (updated) {
        openMemberInspector(updated);
        showToast(`${updated.name}: tracking ${updated.trackingEnabled ? 'ON' : 'OFF'}`);
      }
    });
    $('insp-open-group').addEventListener('click', () => {
      switchTab('group');
      closeInspector();
    });
  }

  // === RUNS DIRECTORY TAB ===
  function bindRunControls() {
    $('run-territory-filter').addEventListener('change', (e) => {
      runTerritoryFilter = e.target.value;
      renderRunsDirectory();
    });

    $('run-diff-filter').addEventListener('change', (e) => {
      runDiffFilter = e.target.value;
      renderRunsDirectory();
    });

    const stSel = $('run-status-filter');
    if (stSel) {
      stSel.addEventListener('change', (e) => {
        runStatusFilter = e.target.value;
        renderRunsDirectory();
      });
    }
  }

  function renderRunsDirectory() {
    const isClosedRun = (r) => window.WPLiveFeed ? window.WPLiveFeed.isTrailClosed(r.name, r) : (r.liveStatus === 'closed');
    const openTotal = RUNS.filter(r => !isClosedRun(r)).length;
    const closedTotal = RUNS.length - openTotal;
    const groomedOpen = RUNS.filter(r => !isClosedRun(r) && r.groomed).length;

    const openValEl = $('runs-open-val');
    const closedValEl = $('runs-closed-val');
    const groomedValEl = $('runs-groomed-val');
    if (openValEl) openValEl.textContent = openTotal;
    if (closedValEl) closedValEl.textContent = closedTotal;
    if (groomedValEl) groomedValEl.textContent = groomedOpen;

    const filtered = RUNS.filter(r => {
      const closed = isClosedRun(r);
      const tOk = runTerritoryFilter === 'all' || r.territory === runTerritoryFilter;
      const dOk = runDiffFilter === 'all' || r.difficulty === runDiffFilter;
      const sOk = runStatusFilter === 'all' || (runStatusFilter === 'open' ? !closed : closed);
      return tOk && dOk && sOk;
    });

    $('runs-count-label').textContent = `${filtered.length} runs`;
    const listEl = $('runs-list');
    if (!filtered.length) {
      listEl.innerHTML = `<div class="empty-state">No runs match your current filter.</div>`;
      return;
    }

    listEl.innerHTML = filtered.map(run => {
      const closed = isClosedRun(run);
      return `
      <div class="run-card ${closed ? 'is-closed' : ''}" data-run-id="${run.id}">
        <div class="run-card-info">
          ${diffBadgeHtml(run.difficulty)}
          <div style="min-width:0;">
            <div class="run-card-title">${run.name}</div>
            <div class="run-card-sub">${territoryName(run.territory)} · ${(run.topElev - run.bottomElev).toLocaleString()}' vert · ${run.lengthMi} mi</div>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:5px;flex-shrink:0;">
          ${!closed && run.groomed ? '<span class="groomed-pill">Groomed</span>' : ''}
          <span class="run-status-pill ${closed ? 'closed' : 'open'}">${closed ? 'CLOSED' : 'OPEN'}</span>
        </div>
      </div>
    `;
    }).join('');

    listEl.querySelectorAll('.run-card').forEach(card => {
      card.addEventListener('click', () => {
        const run = RUNS.find(r => r.id === card.getAttribute('data-run-id'));
        if (run) focusRun(run);
      });
    });
  }

  // === MAP MODE SWITCHER & FOCUS ===
  function setMapMode(mode) {
    activeMapMode = mode;
    const isReal = mode !== 'illustrated';
    $('real-map-container').classList.toggle('active', isReal);
    $('map-container').classList.toggle('active', !isReal);

    document.querySelectorAll('.mode-pill').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-map-mode') === mode);
    });

    if (isReal && window.WPRealMap) {
      window.WPRealMap.setBaseStyle(mode === 'real-sat' ? 'satellite' : (mapTheme === 'night' ? 'dark' : 'topo'));
      window.WPRealMap.invalidateSize();
    }
  }

  function focusRun(run) {
    if (run.points && run.points.length) {
      const mid = run.points[Math.floor(run.points.length / 2)];
      window.WPMap.selectItem('run', run.id);
      window.WPMap.centerOn(mid[0], mid[1], 2.0, true);
    }
    if (window.WPRealMap) window.WPRealMap.focusRun(run);
    openRunInspector(run);
  }

  function focusLift(lift) {
    const mx = (lift.from[0] + lift.to[0]) / 2;
    const my = (lift.from[1] + lift.to[1]) / 2;
    window.WPMap.selectItem('lift', lift.id);
    window.WPMap.centerOn(mx, my, 2.0, true);
    if (window.WPRealMap) window.WPRealMap.focusLift(lift);
    openLiftInspector(lift);
  }

  function openRunInspector(run) {
    const d = DIFFICULTY[run.difficulty];
    const lift = LIFTS.find(l => l.id === run.liftId);
    const closed = window.WPLiveFeed ? window.WPLiveFeed.isTrailClosed(run.name, run) : (run.liveStatus === 'closed');
    const card = $('inspector-card');
    card.innerHTML = `
      <div class="inspector-head">
        <div>
          <div class="inspector-title">
            ${diffBadgeHtml(run.difficulty)}
            <span>${run.name}</span>
            <span class="run-status-pill ${closed ? 'closed' : 'open'}">${closed ? 'CLOSED' : 'OPEN'}</span>
          </div>
          <div class="lift-sub">${territoryName(run.territory)} · ${d.label}${!closed && run.groomed ? ' · Groomed Corduroy' : closed ? ' · Currently Closed (Shown Red on Map)' : ' · Natural / Ungroomed'}</div>
        </div>
        <button class="close-x" id="insp-close">×</button>
      </div>
      <div class="inspector-grid">
        <div class="insp-metric"><span>Status</span><strong style="color:${closed ? '#f87171' : '#86efac'}">${closed ? 'CLOSED' : 'OPEN'}</strong></div>
        <div class="insp-metric"><span>Vertical</span><strong>${(run.topElev - run.bottomElev).toLocaleString()}'</strong></div>
        <div class="insp-metric"><span>Length</span><strong>${run.lengthMi} mi</strong></div>
      </div>
      <div class="lift-sub" style="margin-bottom:10px;">
        Accessed via <strong>${lift ? lift.name : 'Resort Lift'}</strong> ${lift && lift.status === 'open' && typeof lift.waitMin === 'number' ? `(${lift.waitMin}m line)` : lift && lift.status === 'closed' ? '(Closed)' : ''} · ${run.topElev.toLocaleString()}' → ${run.bottomElev.toLocaleString()}'
      </div>
      <div class="inspector-actions">
        <button class="btn-primary" id="insp-ski-run">${closed ? '⛷ Simulate Run' : '⛷ Ski This Run'}</button>
        ${lift ? `<button class="btn-secondary" id="insp-view-lift">Lift Info</button>` : ''}
      </div>
    `;
    card.classList.add('open');

    $('insp-close').addEventListener('click', closeInspector);
    $('insp-ski-run').addEventListener('click', () => {
      $('mode-sim-btn').classList.add('active');
      $('mode-gps-btn').classList.remove('active');
      $('sim-controls-wrap').style.display = '';
      window.WPTracker.skiSingleRun(run);
      switchTab('track');
      showToast(`Skiing ${run.name} (${d.shortLabel})`);
    });
    if (lift && $('insp-view-lift')) {
      $('insp-view-lift').addEventListener('click', () => focusLift(lift));
    }
  }

  function openLiftInspector(lift) {
    const tier = window.WPLifts.getWaitTier(lift);
    const card = $('inspector-card');
    const waitDisplay = tier === 'closed' ? 'CLOSED'
      : tier === 'scheduled' ? 'SCHEDULED'
      : tier === 'hold' ? 'WIND HOLD'
      : tier === 'open-noreport' ? 'OPEN'
      : `${lift.waitMin} min`;
    const waitColor = tier === 'closed' ? '#94a3b8'
      : tier === 'scheduled' ? '#93c5fd'
      : tier === 'low' || tier === 'open-noreport' ? '#86efac'
      : tier === 'med' || tier === 'hold' ? '#fde68a'
      : '#fca5a5';
    card.innerHTML = `
      <div class="inspector-head">
        <div>
          <div class="inspector-title"><span class="diff-badge lift-tag">↑</span> <span>${lift.name}</span></div>
          <div class="lift-sub">${lift.type} · ${territoryName(lift.territory)}</div>
        </div>
        <button class="close-x" id="insp-close">×</button>
      </div>
      <div class="inspector-grid">
        <div class="insp-metric"><span>Status / Wait</span><strong style="color:${waitColor}">${waitDisplay}</strong></div>
        <div class="insp-metric"><span>Vertical</span><strong>${lift.vertical.toLocaleString()}'</strong></div>
        <div class="insp-metric"><span>Ride Time</span><strong>${lift.rideTimeMin} min</strong></div>
      </div>
      <div class="lift-sub" style="margin-bottom:10px;">
        ${lift.status !== 'open' ? `Status: ${lift.holdReason || 'Currently Closed'}` : `Elevation: ${lift.baseElev.toLocaleString()}' → ${lift.topElev.toLocaleString()}' · ${lift.capacityPerHr.toLocaleString()}/hr`}
      </div>
      <div class="inspector-actions">
        <button class="btn-primary" id="insp-ride-lift">${lift.status === 'open' ? '🚡 Ride & Ski (Sim)' : '⛷ Simulate Lift & Run'}</button>
        ${lift.status === 'open' ? '<button class="btn-secondary" id="insp-report-lift">Report Wait</button>' : ''}
      </div>
    `;
    card.classList.add('open');

    $('insp-close').addEventListener('click', closeInspector);
    $('insp-ride-lift').addEventListener('click', () => {
      window.WPTracker.rideSingleLift(lift.id);
      switchTab('track');
      showToast(`Simulating ${lift.name}`);
    });
    if ($('insp-report-lift')) {
      $('insp-report-lift').addEventListener('click', () => {
        switchTab('lifts');
        const picker = $(`report-picker-${lift.id}`);
        if (picker) {
          picker.classList.add('open');
          picker.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
    }
  }

  function openLandmarkInspector(lm) {
    const card = $('inspector-card');
    card.innerHTML = `
      <div class="inspector-head">
        <div>
          <div class="inspector-title">🏔 <span>${lm.name}</span></div>
          <div class="lift-sub">${lm.elev.toLocaleString()}' elevation</div>
        </div>
        <button class="close-x" id="insp-close">×</button>
      </div>
      <div class="lift-sub" style="margin-bottom:10px;">${lm.note}</div>
    `;
    card.classList.add('open');
    $('insp-close').addEventListener('click', closeInspector);
  }

  function closeInspector() {
    $('inspector-card').classList.remove('open');
    window.WPMap.selectItem(null, null);
  }

  // === MAP CONTROLS & LAYERS ===
  function bindMapControls() {
    document.querySelectorAll('.mode-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        setMapMode(btn.getAttribute('data-map-mode'));
      });
    });

    $('ctrl-zoom-in').addEventListener('click', () => {
      if (activeMapMode === 'illustrated') window.WPMap.zoomIn();
      else if (window.WPRealMap) window.WPRealMap.zoomIn();
    });
    $('ctrl-zoom-out').addEventListener('click', () => {
      if (activeMapMode === 'illustrated') window.WPMap.zoomOut();
      else if (window.WPRealMap) window.WPRealMap.zoomOut();
    });
    $('ctrl-reset-view').addEventListener('click', () => {
      window.WPMap.setTerritory('all', true);
      if (window.WPRealMap) window.WPRealMap.fitFullMountain();
      document.querySelectorAll('.terr-pill').forEach(b => b.classList.toggle('active', b.getAttribute('data-territory') === 'all'));
    });

    $('ctrl-follow').addEventListener('click', () => {
      followUser = !followUser;
      window.WPMap.setFollowUser(followUser);
      if (window.WPRealMap) window.WPRealMap.setFollowUser(followUser);
      $('ctrl-follow').classList.toggle('active', followUser);
      showToast(followUser ? 'Camera locked to your skier location' : 'Free map pan enabled');
    });

    $('ctrl-theme').addEventListener('click', () => {
      mapTheme = mapTheme === 'alpine' ? 'night' : 'alpine';
      window.WPMap.setTheme(mapTheme);
      if (activeMapMode === 'real-topo' && window.WPRealMap) {
        window.WPRealMap.setBaseStyle(mapTheme === 'night' ? 'dark' : 'topo');
      }
      $('ctrl-theme').classList.toggle('active', mapTheme === 'night');
      showToast(mapTheme === 'night' ? 'Night Topo map enabled' : 'Alpine Daylight map enabled');
    });

    $('ctrl-layers').addEventListener('click', (ev) => {
      ev.stopPropagation();
      $('layer-menu').classList.toggle('open');
    });

    document.addEventListener('click', (ev) => {
      if (!ev.target.closest('#layer-menu') && !ev.target.closest('#ctrl-layers')) {
        $('layer-menu').classList.remove('open');
      }
    });

    const bindings = [
      ['layer-waits', 'showWaitBadges'],
      ['layer-groomed', 'showGroomed'],
      ['layer-contours', 'showContours'],
      ['layer-track', 'showTrack'],
      ['layer-buddies', 'showBuddies']
    ];
    bindings.forEach(([inputId, key]) => {
      $(inputId).addEventListener('change', (e) => {
        window.WPMap.setLayerOption(key, e.target.checked);
        if (window.WPRealMap) window.WPRealMap.setLayerOption(key, e.target.checked);
        if (key === 'showBuddies' && window.WPGroup) {
          window.WPGroup.setMasterEnabled(e.target.checked);
        }
      });
    });
  }

  // === GLOBAL SEARCH (RUNS, LIFTS, LANDMARKS) ===
  function bindSearch() {
    const input = $('global-search');
    const dd = $('search-dropdown');

    input.addEventListener('input', () => {
      const q = input.value.trim().toLowerCase();
      if (!q) {
        dd.classList.remove('open');
        return;
      }

      const matches = [];
      RUNS.forEach(r => {
        if (r.name.toLowerCase().includes(q) || territoryName(r.territory).toLowerCase().includes(q)) {
          matches.push({ kind: 'run', item: r, score: r.name.toLowerCase().startsWith(q) ? 2 : 1 });
        }
      });
      LIFTS.forEach(l => {
        if (l.name.toLowerCase().includes(q) || l.type.toLowerCase().includes(q)) {
          matches.push({ kind: 'lift', item: l, score: l.name.toLowerCase().startsWith(q) ? 2 : 1 });
        }
      });
      LANDMARKS.forEach(lm => {
        if (lm.name.toLowerCase().includes(q)) {
          matches.push({ kind: 'landmark', item: lm, score: 1 });
        }
      });
      if (window.WPGroup) {
        window.WPGroup.state.members.forEach(m => {
          if (m.name.toLowerCase().includes(q)) {
            matches.push({ kind: 'member', item: m, score: 2 });
          }
        });
      }

      matches.sort((a, b) => b.score - a.score);
      const top = matches.slice(0, 10);

      if (!top.length) {
        dd.innerHTML = `<div class="empty-state">No Winter Park runs or lifts match "${q}"</div>`;
      } else {
        dd.innerHTML = top.map((m, i) => {
          if (m.kind === 'run') {
            return `<div class="search-item" data-idx="${i}">
              <div style="display:flex;align-items:center;gap:8px;">${diffBadgeHtml(m.item.difficulty)} <strong>${m.item.name}</strong></div>
              <small>${territoryName(m.item.territory)}</small>
            </div>`;
          }
          if (m.kind === 'lift') {
            return `<div class="search-item" data-idx="${i}">
              <div style="display:flex;align-items:center;gap:8px;"><span class="diff-badge lift-tag">↑</span> <strong>${m.item.name}</strong></div>
              <small>${m.item.status === 'hold' ? 'HOLD' : m.item.waitMin + 'm wait'}</small>
            </div>`;
          }
          if (m.kind === 'member') {
            return `<div class="search-item" data-idx="${i}">
              <div style="display:flex;align-items:center;gap:8px;"><span class="diff-badge" style="background:${m.item.color};">${m.item.initials}</span> <strong>${m.item.name}</strong></div>
              <small>${m.item.trackingEnabled ? m.item.statusText : 'Tracking Off'}</small>
            </div>`;
          }
          return `<div class="search-item" data-idx="${i}">
            <div>🏔 <strong>${m.item.name}</strong></div>
            <small>${m.item.elev.toLocaleString()}'</small>
          </div>`;
        }).join('');

        dd.querySelectorAll('.search-item').forEach(row => {
          row.addEventListener('click', () => {
            const m = top[Number(row.getAttribute('data-idx'))];
            dd.classList.remove('open');
            input.value = '';
            if (m.kind === 'run') focusRun(m.item);
            else if (m.kind === 'lift') focusLift(m.item);
            else if (m.kind === 'member') focusMember(m.item);
            else {
              window.WPMap.centerOn(m.item.x, m.item.y, 2.0, true);
              if (window.WPRealMap && m.item.gps) window.WPRealMap.focusPoint(m.item.gps[0], m.item.gps[1], 15);
              openLandmarkInspector(m.item);
            }
          });
        });
      }

      dd.classList.add('open');
    });

    document.addEventListener('click', (ev) => {
      if (!ev.target.closest('.search-wrap')) dd.classList.remove('open');
    });
  }

  // === PWA INSTALL (iPHONE & ANDROID) CONTROLS ===
  function bindPwaControls() {
    const modal = $('install-modal');
    const installBtn = $('btn-install-app');
    const closeBtn = $('btn-close-install');
    const nativeBox = $('native-install-banner');
    const nativeBtn = $('btn-trigger-native-install');
    const statusSub = $('install-status-sub');
    const iosCard = $('card-ios');
    const androidCard = $('card-android');

    const syncPwaUi = (status) => {
      if (status.isStandalone) {
        if (installBtn) installBtn.style.display = 'none';
        if (statusSub) statusSub.textContent = 'Installed & running in full-screen app mode';
      } else {
        if (installBtn) installBtn.style.display = '';
      }

      if (nativeBox) {
        nativeBox.style.display = status.canNativeInstall ? 'flex' : 'none';
      }
      if (iosCard) iosCard.classList.toggle('highlighted', status.isIOS);
      if (androidCard) androidCard.classList.toggle('highlighted', status.isAndroid);
    };

    if (window.WPPwa) {
      window.WPPwa.init(syncPwaUi);
    }

    if (installBtn) {
      installBtn.addEventListener('click', () => {
        const status = window.WPPwa ? window.WPPwa.getStatus() : {};
        syncPwaUi(status);
        modal.classList.add('open');
      });
    }

    if (closeBtn) {
      closeBtn.addEventListener('click', () => modal.classList.remove('open'));
    }

    if (modal) {
      modal.addEventListener('click', (ev) => {
        if (ev.target === modal) modal.classList.remove('open');
      });
    }

    if (nativeBtn) {
      nativeBtn.addEventListener('click', async () => {
        if (!window.WPPwa) return;
        const res = await window.WPPwa.promptAndroidInstall();
        if (res.outcome === 'accepted') {
          modal.classList.remove('open');
          showToast('Winter Park Ski Tracker installed to your home screen!');
        }
      });
    }
  }

  // === GPS PERMISSIONS & AUTO-RESTORE LIFECYCLE UI ===
  function bindPermissionControls() {
    if (!window.WPPermissions) return;

    const prefGroup = $('pref-auto-group');
    const prefWake = $('pref-wake-lock');
    const prefRestore = $('pref-auto-restore');
    const guideModal = $('gps-guide-modal');

    const renderPermUi = (pState) => {
      const pill = $('perm-status-pill');
      const browserLbl = $('perm-browser-state');
      const restoreNote = $('perm-restore-note');

      if (pill) {
        if (pState.browserGeoPerm === 'denied') {
          pill.className = 'perm-pill denied';
          pill.textContent = 'GPS BLOCKED';
        } else if (pState.trackingArmed) {
          pill.className = 'perm-pill active';
          pill.textContent = pState.wakeLockActive ? 'GPS ACTIVE · AWAKE' : 'GPS ACTIVE';
        } else {
          pill.className = 'perm-pill standby';
          pill.textContent = 'GPS STANDBY';
        }
      }

      if (browserLbl) {
        const mapLabel = {
          granted: 'Allowed (Granted)',
          prompt: 'Ask Every Time',
          denied: 'Blocked in OS/Browser',
          unsupported: 'Unavailable'
        };
        browserLbl.textContent = mapLabel[pState.browserGeoPerm] || 'Ask Every Time';
      }

      if (prefGroup) prefGroup.checked = pState.prefs.autoEnableGroup;
      if (prefWake) prefWake.checked = pState.prefs.keepScreenAwake;
      if (prefRestore) prefRestore.checked = pState.prefs.autoRestoreOnStop;

      if (restoreNote) {
        if (pState.lastRestoreSummary && !pState.trackingArmed) {
          restoreNote.textContent = `✓ Restored: ${pState.lastRestoreSummary}`;
          restoreNote.classList.add('show');
        } else {
          restoreNote.classList.remove('show');
        }
      }
    };

    window.WPPermissions.onUpdate(renderPermUi);
    window.WPPermissions.init();

    if (prefGroup) prefGroup.addEventListener('change', (e) => window.WPPermissions.setPref('autoEnableGroup', e.target.checked));
    if (prefWake) prefWake.addEventListener('change', (e) => window.WPPermissions.setPref('keepScreenAwake', e.target.checked));
    if (prefRestore) prefRestore.addEventListener('change', (e) => window.WPPermissions.setPref('autoRestoreOnStop', e.target.checked));

    const openGuide = $('btn-open-gps-guide');
    const closeGuide = $('btn-close-gps-guide');
    if (openGuide && guideModal) {
      openGuide.addEventListener('click', () => guideModal.classList.add('open'));
    }
    if (closeGuide && guideModal) {
      closeGuide.addEventListener('click', () => guideModal.classList.remove('open'));
    }
    if (guideModal) {
      guideModal.addEventListener('click', (ev) => {
        if (ev.target === guideModal) guideModal.classList.remove('open');
      });
    }
  }

  // === SHARE & DISTRIBUTE APP CONTROLS ===
  function buildShareInviteUrl() {
    const base = `${window.location.origin}${window.location.pathname}`;
    if (!window.WPGroup || !window.WPGroup.state.groupCode) return base;
    const params = new URLSearchParams({
      join: window.WPGroup.state.groupCode,
      group: window.WPGroup.state.activeGroupName || 'Winter Park Crew'
    });
    return `${base}?${params.toString()}`;
  }

  function bindShareControls() {
    const modal = $('share-modal');
    const openBtn = $('btn-share-app');
    const closeBtn = $('btn-close-share');
    const urlInput = $('share-url-input');
    const qrImg = $('share-qr-img');
    const nativeBtn = $('btn-native-share');
    const copyUrlBtn = $('btn-copy-share-url');
    const copyMsgBtn = $('btn-copy-share-msg');
    const localNote = $('share-localhost-note');

    const refreshShareModal = () => {
      const url = buildShareInviteUrl();
      if (urlInput) urlInput.value = url;
      if (qrImg) {
        qrImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&margin=6&data=${encodeURIComponent(url)}`;
      }
      const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1' || location.protocol === 'file:';
      if (localNote) localNote.style.display = isLocal ? 'block' : 'none';
      const sub = $('share-modal-sub');
      if (sub && window.WPGroup) {
        sub.textContent = `Invite link auto-joins "${window.WPGroup.state.activeGroupName}" (${window.WPGroup.state.groupCode})`;
      }
    };

    const copyText = (text, label) => {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => showToast(label)).catch(() => showToast(label));
      } else {
        showToast(label);
      }
    };

    if (openBtn && modal) {
      openBtn.addEventListener('click', () => {
        refreshShareModal();
        modal.classList.add('open');
      });
    }
    if (closeBtn && modal) {
      closeBtn.addEventListener('click', () => modal.classList.remove('open'));
    }
    if (modal) {
      modal.addEventListener('click', (ev) => {
        if (ev.target === modal) modal.classList.remove('open');
      });
    }

    if (nativeBtn) {
      nativeBtn.addEventListener('click', async () => {
        const url = buildShareInviteUrl();
        const grpName = window.WPGroup ? window.WPGroup.state.activeGroupName : 'Winter Park Crew';
        const code = window.WPGroup ? window.WPGroup.state.groupCode : '';
        const text = `Join "${grpName}" on Winter Park Ski Tracker (Live trail map, run colors, lift waits & group chat). Group code: ${code}`;

        if (navigator.share) {
          try {
            await navigator.share({ title: 'Winter Park Ski Tracker', text, url });
            showToast('Shared invite!');
            return;
          } catch (_) {}
        }
        copyText(`${text}\n${url}`, 'Copied share invite to clipboard!');
      });
    }

    if (copyUrlBtn) {
      copyUrlBtn.addEventListener('click', () => {
        copyText(buildShareInviteUrl(), 'Invite link copied to clipboard!');
      });
    }

    if (copyMsgBtn) {
      copyMsgBtn.addEventListener('click', () => {
        const url = buildShareInviteUrl();
        const grpName = window.WPGroup ? window.WPGroup.state.activeGroupName : 'Winter Park Crew';
        const code = window.WPGroup ? window.WPGroup.state.groupCode : '';
        const msg = `⛷ Join our Winter Park ski group "${grpName}"!\nLive mountain map, run colors, lift waits & group chat:\n${url}\n(Code: ${code} · Open in Safari/Chrome and tap Add to Home Screen)`;
        copyText(msg, 'Ready-to-send crew invite message copied!');
      });
    }
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
