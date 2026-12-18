// Winter Park Resort Live Data Engine
// 1. Live Winter Park Weather (Summit 12,060' & Base 9,000') via Open-Meteo (free, CORS-enabled, no key)
// 2. Official Winter Park Resort MtnPowder Mountain Report Feed (resortId=5) when reachable via browser
// 3. Exact Colorado Mountain Time (America/Denver) operating schedule fallback (Weekdays 9a-4p, Weekends 8:30a-4p MT)
// 4. Explicit Live vs Demo mode switcher so after-hours testing is always honest and transparent

window.WPLiveFeed = (() => {
  const MODE_KEY = 'wp_ski_data_mode_v1';

  const state = {
    mode: 'live',            // 'live' | 'demo'
    source: 'schedule',      // 'mtnpowder' | 'schedule' | 'demo'
    sourceLabel: 'Live MT Schedule',
    weatherLive: false,
    isMountainOpen: false,
    mtTimeStr: '',
    nextOpenStr: '',
    lastFetchedStr: '',
    weather: {
      tempSummitF: null,
      tempBaseF: null,
      windMph: null,
      windDir: '',
      snow24hIn: null,
      baseDepthIn: null
    },
    runsSummary: {
      openCount: 0,
      closedCount: 0,
      totalCount: 0,
      feedTrailCount: 0,
      feedOpenCount: 0
    }
  };

  let listeners = [];
  let pollTimer = null;

  // Live trail status map keyed by normalized trail name (populated from MtnPowder feed)
  const liveTrailMap = new Map(); // normName -> { status: 'open'|'closed', groomed: bool, rawName: string }

  // Snapshot of demo lift waits & run statuses so Demo Mode can restore realistic open-day values
  const demoSnapshots = new Map();
  const demoRunClosedIds = new Set(['alpha-chutes', 'west-headwall', 'south-headwall', 'the-comb', 'hole-in-the-wall']);

  function onUpdate(fn) {
    listeners.push(fn);
  }

  function emit() {
    listeners.forEach(fn => fn(state));
  }

  function normName(str) {
    return (str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  function degToCompass(deg) {
    if (typeof deg !== 'number' || isNaN(deg)) return '';
    const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
    return dirs[Math.round(deg / 22.5) % 16];
  }

  // Exact Colorado Mountain Time (America/Denver) operating hours check
  function evaluateMountainSchedule() {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Denver',
      weekday: 'short',
      hour: 'numeric',
      minute: '2-digit',
      hour12: false
    }).formatToParts(now);

    const get = (type) => (parts.find(p => p.type === type) || {}).value || '';
    const weekday = get('weekday'); // Mon..Sun
    const hour = parseInt(get('hour'), 10) || 0;
    const minute = parseInt(get('minute'), 10) || 0;
    const minsOfDay = hour * 60 + minute;

    const isWeekend = weekday === 'Sat' || weekday === 'Sun';
    const openMins = isWeekend ? (8 * 60 + 30) : (9 * 60); // 8:30 AM Sat/Sun, 9:00 AM Mon-Fri
    const closeMins = 16 * 60; // 4:00 PM MT

    const isOpen = minsOfDay >= openMins && minsOfDay < closeMins;
    const displayTime = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Denver',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    }).format(now);

    state.mtTimeStr = `${displayTime} MT`;
    state.isMountainOpen = isOpen;

    if (isOpen) {
      state.nextOpenStr = 'Open until 4:00 PM MT';
    } else if (minsOfDay < openMins) {
      state.nextOpenStr = `Opens today at ${isWeekend ? '8:30 AM' : '9:00 AM'} MT`;
    } else {
      const tomorrowWeekend = weekday === 'Fri' || weekday === 'Sat';
      state.nextOpenStr = `Opens tomorrow at ${tomorrowWeekend ? '8:30 AM' : '9:00 AM'} MT`;
    }

    return { isOpen, isWeekend, displayTime };
  }

  // Fetch REAL live Winter Park weather (Base 9,000' & Parsenn Summit 12,060') from Open-Meteo
  async function fetchLiveWeather() {
    try {
      const url = 'https://api.open-meteo.com/v1/forecast?latitude=39.8868,39.8520&longitude=-105.7625,-105.7725&elevation=2743,3676&current=temperature_2m,wind_speed_10m,wind_direction_10m,snow_depth&daily=snowfall_sum&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timezone=America%2FDenver&forecast_days=2';
      const res = await fetch(url);
      if (!res.ok) return false;
      const data = await res.json();
      const arr = Array.isArray(data) ? data : [data];
      const baseData = arr[0];
      const summitData = arr[1] || arr[0];

      if (baseData && baseData.current) {
        state.weather.tempBaseF = Math.round(baseData.current.temperature_2m);
        const depthM = baseData.current.snow_depth;
        if (typeof depthM === 'number' && depthM > 0) {
          state.weather.baseDepthIn = Math.round(depthM * 39.3701);
        }
      }
      if (summitData && summitData.current) {
        state.weather.tempSummitF = Math.round(summitData.current.temperature_2m);
        state.weather.windMph = Math.round(summitData.current.wind_speed_10m);
        state.weather.windDir = degToCompass(summitData.current.wind_direction_10m);
      }
      if (summitData && summitData.daily && Array.isArray(summitData.daily.snowfall_sum)) {
        // snowfall_sum is returned in cm by Open-Meteo when precipitation_unit=inch isn't applied to snowfall, or inches; normalize safely
        const rawSnow = Number(summitData.daily.snowfall_sum[0] || 0);
        state.weather.snow24hIn = Math.round(rawSnow * 10) / 10;
      }

      // Apply live weather to WPData.RESORT_CONDITIONS
      const rc = window.WPData.RESORT_CONDITIONS;
      if (state.weather.tempSummitF !== null) rc.tempSummitF = state.weather.tempSummitF;
      if (state.weather.tempBaseF !== null) rc.tempBaseF = state.weather.tempBaseF;
      if (state.weather.windMph !== null) rc.windMph = state.weather.windMph;
      if (state.weather.windDir) rc.windDir = state.weather.windDir;
      if (state.weather.snow24hIn !== null) rc.snow24hIn = state.weather.snow24hIn;
      if (state.weather.baseDepthIn !== null) rc.baseDepthIn = state.weather.baseDepthIn;

      state.weatherLive = true;
      return true;
    } catch (_) {
      return false;
    }
  }

  // Try official Winter Park Resort MtnPowder Feed (resortId=5)
  async function fetchMtnPowderFeed() {
    const urls = [
      'https://mtnpowder.com/feed?resortId=5',
      'https://mtnpowder.com/feed/v3.json?resortId[]=5'
    ];

    for (const url of urls) {
      try {
        const res = await fetch(url, { mode: 'cors' });
        if (!res.ok) continue;
        const json = await res.json();
        if (json && applyMtnPowderData(json)) {
          state.source = 'mtnpowder';
          state.sourceLabel = 'Live Resort Feed';
          return true;
        }
      } catch (_) {
        // CORS or network block — fall back cleanly to Mountain Time live schedule
      }
    }
    return false;
  }

  function mapResortLiftStatus(rawStatus) {
    const s = String(rawStatus || '').toLowerCase();
    if (s.includes('open')) return 'open';
    if (s.includes('hold') || s.includes('delay') || s.includes('wind')) return 'hold';
    if (s.includes('sched') || s.includes('expect')) return 'scheduled';
    return 'closed';
  }

  function applyMtnPowderData(json) {
    // Handle both v1/v2 object and v3 { Resorts: [...] } formats
    const resort = Array.isArray(json.Resorts) ? json.Resorts[0] : json;
    if (!resort) return false;

    const areas = resort.MountainAreas || resort.Areas || [];
    const feedLifts = [];
    const feedTrails = [];

    areas.forEach(area => {
      (area.Lifts || []).forEach(l => feedLifts.push(l));
      (area.Trails || []).forEach(t => feedTrails.push(t));
    });

    if (!feedLifts.length) return false;

    // Update official snow report metrics if present
    const snow = resort.SnowReport || {};
    const rc = window.WPData.RESORT_CONDITIONS;
    const baseDepth = parseInt(snow.BaseArea?.BaseIn || snow.MidMountainArea?.BaseIn || snow.SummitArea?.BaseIn, 10);
    const snow24 = parseInt(snow.MidMountainArea?.Last24HoursIn || snow.BaseArea?.Last24HoursIn, 10);
    if (!isNaN(baseDepth) && baseDepth > 0) rc.baseDepthIn = baseDepth;
    if (!isNaN(snow24)) rc.snow24hIn = snow24;

    // Match each of our 15 Winter Park lifts against live MtnPowder feed
    let matchedCount = 0;
    window.WPData.LIFTS.forEach(lift => {
      const key = normName(lift.name).replace('express', '').replace('the', '');
      const match = feedLifts.find(fl => {
        const fk = normName(fl.Name || fl.name).replace('express', '').replace('the', '');
        if (!fk) return false;
        if (fk.includes(key) || key.includes(fk)) return true;
        if (lift.id === 'wild-spur' && fk.includes('pioneer')) return true;
        return false;
      });
      if (match) {
        matchedCount++;
        const st = mapResortLiftStatus(match.Status || match.status);
        lift.status = st;
        lift.statusNote = match.Hours || match.Status || '';
        const reportedWait = parseInt(match.WaitTimeInMinutes ?? match.WaitTime, 10);
        if (st === 'open') {
          lift.waitMin = !isNaN(reportedWait) ? reportedWait : null;
        } else {
          lift.waitMin = null;
          lift.holdReason = st === 'hold' ? (match.Status || 'Hold') : state.nextOpenStr;
        }
      }
    });

    // Store ALL live MtnPowder trail statuses for both curated RUNS and 140+ live OSM map runs
    liveTrailMap.clear();
    let feedOpenCount = 0;
    if (feedTrails.length) {
      feedTrails.forEach(ft => {
        const rawName = ft.Name || ft.name || '';
        const rk = normName(rawName);
        if (!rk) return;
        const st = mapResortLiftStatus(ft.Status || ft.status) === 'open' ? 'open' : 'closed';
        const groomed = Boolean(ft.Grooming && String(ft.Grooming).toLowerCase() !== 'none' && String(ft.Grooming).toLowerCase() !== 'false');
        if (st === 'open') feedOpenCount++;
        liveTrailMap.set(rk, { status: st, groomed, rawName });
      });

      const mountainOpenByLifts = window.WPData.LIFTS.some(l => l.status === 'open');
      window.WPData.RUNS.forEach(run => {
        const rk = normName(run.name);
        const match = liveTrailMap.get(rk);
        if (match) {
          run.groomed = match.groomed;
          run.liveStatus = match.status;
        } else {
          // If trail wasn't matched by exact name, respect whether lifts are open right now
          run.liveStatus = mountainOpenByLifts ? 'open' : 'closed';
        }
      });
    }

    recomputeRunsSummary(feedTrails.length, feedOpenCount);
    return matchedCount > 0;
  }

  function recomputeRunsSummary(feedTrailCount = 0, feedOpenCount = 0) {
    const runs = window.WPData.RUNS;
    const openCount = runs.filter(r => r.liveStatus !== 'closed').length;
    const closedCount = runs.length - openCount;
    state.runsSummary = {
      openCount,
      closedCount,
      totalCount: runs.length,
      feedTrailCount,
      feedOpenCount
    };
  }

  function applyLiveScheduleFallback() {
    const sched = evaluateMountainSchedule();
    state.source = 'schedule';
    state.sourceLabel = sched.isOpen ? 'Live MT Hours' : 'Mountain Closed';
    liveTrailMap.clear();

    window.WPData.LIFTS.forEach(lift => {
      if (!sched.isOpen) {
        lift.status = 'closed';
        lift.waitMin = null;
        lift.prevWaitMin = null;
        lift.holdReason = state.nextOpenStr;
      } else {
        if (lift.id === 'cirque-sled') {
          lift.status = 'scheduled';
          lift.waitMin = null;
          lift.holdReason = 'Weather / Patrol Dependent';
        } else {
          lift.status = 'open';
          const rep = window.WPLifts && window.WPLifts.getSnapshot().userReports.get(lift.id);
          lift.waitMin = rep ? rep.waitMin : null;
        }
      }
    });

    window.WPData.RUNS.forEach(run => {
      if (!sched.isOpen) {
        run.liveStatus = 'closed';
      } else {
        run.liveStatus = run.territory === 'the-cirque' ? 'closed' : 'open';
      }
    });

    recomputeRunsSummary(0, 0);
  }

  function applyDemoMode() {
    state.source = 'demo';
    state.sourceLabel = 'Demo Preview';
    liveTrailMap.clear();
    window.WPData.LIFTS.forEach(lift => {
      const snap = demoSnapshots.get(lift.id);
      if (snap) {
        lift.status = snap.status;
        lift.waitMin = snap.waitMin;
        lift.prevWaitMin = snap.prevWaitMin;
        lift.holdReason = snap.holdReason;
        lift.waitHistory = snap.waitHistory.slice();
      }
    });
    window.WPData.RUNS.forEach(run => {
      run.liveStatus = demoRunClosedIds.has(run.id) ? 'closed' : 'open';
    });
    recomputeRunsSummary(0, 0);
  }

  // Helper used by Real OSM Map & Illustrated Map to determine if any named run is currently closed
  function isTrailClosed(name, curatedRun = null) {
    if (curatedRun && curatedRun.liveStatus) {
      return curatedRun.liveStatus === 'closed';
    }
    const nk = normName(name);
    if (nk && liveTrailMap.has(nk)) {
      return liveTrailMap.get(nk).status === 'closed';
    }
    // Check curated RUNS list by name
    const matched = window.WPData.RUNS.find(r => normName(r.name) === nk);
    if (matched && matched.liveStatus) {
      return matched.liveStatus === 'closed';
    }
    // In Demo Mode, only Cirque/extreme chutes show closed; in Live Mode, follow overall mountain open state
    if (state.mode === 'demo') {
      return nk.includes('cirque') || nk.includes('headwall') || nk.includes('chute');
    }
    const anyLiftOpen = window.WPData.LIFTS.some(l => l.status === 'open');
    return !anyLiftOpen;
  }

  async function refreshLive() {
    evaluateMountainSchedule();
    await fetchLiveWeather();

    if (state.mode === 'demo') {
      applyDemoMode();
    } else {
      const gotFeed = await fetchMtnPowderFeed();
      if (!gotFeed) {
        applyLiveScheduleFallback();
      }
    }

    state.lastFetchedStr = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Denver',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    }).format(new Date()) + ' MT';

    emit();
    if (window.WPLifts) window.WPLifts.notifyExternalUpdate();
  }

  async function setMode(newMode) {
    state.mode = newMode === 'demo' ? 'demo' : 'live';
    try { localStorage.setItem(MODE_KEY, state.mode); } catch (_) {}
    await refreshLive();
  }

  function init() {
    // Save initial demo lift values before applying real live status
    window.WPData.LIFTS.forEach(l => {
      demoSnapshots.set(l.id, {
        status: l.status,
        waitMin: l.waitMin,
        prevWaitMin: l.prevWaitMin,
        holdReason: l.holdReason || '',
        waitHistory: (l.waitHistory || []).slice()
      });
    });

    try {
      const saved = localStorage.getItem(MODE_KEY);
      if (saved === 'demo' || saved === 'live') state.mode = saved;
    } catch (_) {}

    // Immediately evaluate Mountain Time synchronously so first paint is accurate (no fake open lifts at 5 AM!)
    evaluateMountainSchedule();
    if (state.mode === 'live') {
      applyLiveScheduleFallback();
    } else {
      applyDemoMode();
    }
    emit();

    // Fetch live Open-Meteo weather + attempt official MtnPowder resort feed
    refreshLive();

    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(refreshLive, 5 * 60 * 1000); // Refresh every 5 min
  }

  return {
    state,
    init,
    onUpdate,
    refreshLive,
    setMode,
    evaluateMountainSchedule,
    isTrailClosed
  };
})();
