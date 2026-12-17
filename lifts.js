// Winter Park Resort Live Lift Line Wait Engine & Crowdsource Queue Reporter

window.WPLifts = (() => {
  let listeners = [];
  let timer = null;
  let liveTickEnabled = true;
  let lastRefreshTime = new Date();
  const userReports = new Map(); // liftId -> { waitMin, timestamp }

  function onUpdate(fn) {
    listeners.push(fn);
  }

  function emit() {
    listeners.forEach(fn => fn(getSnapshot()));
  }

  function getWaitTier(lift) {
    if (lift.status === 'closed') return 'closed';
    if (lift.status === 'scheduled') return 'scheduled';
    if (lift.status === 'hold') return 'hold';
    if (lift.waitMin === null || lift.waitMin === undefined) return 'open-noreport';
    if (lift.waitMin <= 5) return 'low';
    if (lift.waitMin <= 11) return 'med';
    return 'high';
  }

  function getTrend(lift) {
    if (lift.status !== 'open' || lift.waitMin === null || lift.prevWaitMin === null || lift.prevWaitMin === undefined) return 'flat';
    const diff = lift.waitMin - lift.prevWaitMin;
    if (diff >= 1) return 'up';
    if (diff <= -1) return 'down';
    return 'flat';
  }

  function getSummary() {
    const lifts = window.WPData.LIFTS;
    const openLifts = lifts.filter(l => l.status === 'open');
    const waitedLifts = openLifts.filter(l => typeof l.waitMin === 'number');
    const avgWait = waitedLifts.length
      ? Math.round(waitedLifts.reduce((sum, l) => sum + l.waitMin, 0) / waitedLifts.length)
      : null;
    const sorted = [...waitedLifts].sort((a, b) => a.waitMin - b.waitMin);
    const shortest = sorted[0] || null;
    const busiest = sorted[sorted.length - 1] || null;

    // Build smart "Beat the Crowds" tips for open lifts with 9+ min wait
    const tips = waitedLifts
      .filter(l => l.waitMin >= 9 && l.alternativeLiftId)
      .map(l => {
        const alt = waitedLifts.find(x => x.id === l.alternativeLiftId);
        if (!alt || alt.waitMin >= l.waitMin - 2) return null;
        return {
          busy: l,
          alt,
          savedMin: l.waitMin - alt.waitMin
        };
      })
      .filter(Boolean)
      .sort((a, b) => b.savedMin - a.savedMin)
      .slice(0, 2);

    return {
      totalCount: lifts.length,
      openCount: openLifts.length,
      closedCount: lifts.filter(l => l.status === 'closed').length,
      holdCount: lifts.filter(l => l.status === 'hold').length,
      avgWait,
      shortest,
      busiest,
      tips,
      lastRefreshTime
    };
  }

  function getSnapshot() {
    return {
      lifts: window.WPData.LIFTS,
      summary: getSummary(),
      userReports,
      liveTickEnabled
    };
  }

  // Only fluctuate simulated wait times when explicitly in Demo Mode
  function simulateQueueTick() {
    if (window.WPLiveFeed && window.WPLiveFeed.state.mode !== 'demo') return;
    window.WPData.LIFTS.forEach(lift => {
      if (lift.status !== 'open' || typeof lift.waitMin !== 'number') return;
      const rep = userReports.get(lift.id);
      if (rep && (Date.now() - rep.timestamp) < 60000) return;

      lift.prevWaitMin = lift.waitMin;
      const maxCap = lift.id === 'panoramic' || lift.id === 'gondola' ? 20
        : lift.id === 'super-gauge' || lift.id === 'olympia' ? 15
        : 10;
      const minCap = lift.id === 'gondola' || lift.id === 'panoramic' ? 4 : 1;
      const delta = Math.floor(Math.random() * 5) - 2;
      lift.waitMin = Math.max(minCap, Math.min(maxCap, lift.waitMin + delta));
      lift.waitHistory.push(lift.waitMin);
      if (lift.waitHistory.length > 10) lift.waitHistory.shift();
    });
    lastRefreshTime = new Date();
    emit();
  }

  function notifyExternalUpdate() {
    lastRefreshTime = new Date();
    emit();
  }

  // Crowdsource Skier Wait Report
  function reportWait(liftId, reportedMin) {
    const lift = window.WPData.LIFTS.find(l => l.id === liftId);
    if (!lift) return null;
    lift.prevWaitMin = lift.waitMin;
    if (lift.status === 'hold') lift.status = 'open';
    lift.waitMin = Math.max(0, Math.min(35, Math.round(reportedMin)));
    lift.waitHistory.push(lift.waitMin);
    if (lift.waitHistory.length > 10) lift.waitHistory.shift();

    userReports.set(liftId, {
      waitMin: lift.waitMin,
      timestamp: Date.now()
    });
    lastRefreshTime = new Date();
    emit();
    return lift;
  }

  // Toggle Wind Hold (useful for mountain ops / testing)
  function toggleHold(liftId) {
    const lift = window.WPData.LIFTS.find(l => l.id === liftId);
    if (!lift) return;
    if (lift.status === 'hold') {
      lift.status = 'open';
      lift.waitMin = lift.waitMin || 6;
    } else {
      lift.status = 'hold';
      lift.holdReason = lift.holdReason || 'Temporary Wind Hold';
    }
    emit();
  }

  function startAutoRefresh(intervalMs = 15000) {
    if (timer) clearInterval(timer);
    liveTickEnabled = true;
    timer = setInterval(() => {
      if (liveTickEnabled) simulateQueueTick();
    }, intervalMs);
  }

  function setLiveTick(enabled) {
    liveTickEnabled = enabled;
    emit();
  }

  // Generate inline SVG sparkline string for lift cards
  function renderSparklineSvg(history, tier) {
    if (!history || history.length < 2) return '';
    const w = 68, h = 22;
    const maxV = Math.max(12, ...history);
    const pts = history.map((v, i) => {
      const x = (i / (history.length - 1)) * (w - 4) + 2;
      const y = h - 3 - (v / maxV) * (h - 6);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
    const stroke = tier === 'low' ? '#22c55e' : tier === 'med' ? '#f59e0b' : tier === 'high' ? '#ef4444' : '#64748b';
    return `<svg class="wait-sparkline" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">
      <polyline fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${pts}" />
    </svg>`;
  }

  startAutoRefresh();

  return {
    onUpdate,
    getSnapshot,
    getWaitTier,
    getTrend,
    getSummary,
    simulateQueueTick,
    notifyExternalUpdate,
    reportWait,
    toggleHold,
    setLiveTick,
    renderSparklineSvg
  };
})();
