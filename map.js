// Winter Park Resort Interactive Alpine Trail Map Engine (SVG + Pan/Zoom + Live Tracking)

window.WPMap = (() => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const W = 1600;
  const H = 1000;

  let container = null;
  let svg = null;
  let viewportGroup = null;
  let layers = {};

  // Camera state (pan/zoom in SVG coordinate space)
  const cam = {
    x: 0,       // translate X in screen px
    y: 0,       // translate Y in screen px
    scale: 1,
    minScale: 0.55,
    maxScale: 3.4,
    followUser: false
  };

  // Current map state
  const state = {
    activeTerritory: 'all',
    activeDifficulties: new Set(['green', 'blue', 'blue-black', 'black', 'double-black', 'park']),
    showContours: true,
    showWaitBadges: true,
    showGroomed: true,
    showBuddies: true,
    showTrack: true,
    selectedItem: null, // { kind: 'run'|'lift'|'landmark', id: string }
    theme: 'alpine'     // 'alpine' (bright snowy topo) or 'night' (dark mode topo)
  };

  let callbacks = {
    onSelectRun: null,
    onSelectLift: null,
    onSelectLandmark: null,
    onSelectMember: null,
    onZoomChange: null
  };

  // Drag / Pinch pointers
  let isDragging = false;
  let hasMoved = false;
  let dragStart = { x: 0, y: 0, camX: 0, camY: 0, clientX: 0, clientY: 0 };
  let activePointers = new Map();
  let lastPinchDist = null;
  let lastPinchMid = null;
  let animFrame = null;

  function el(tag, attrs = {}, parent = null) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, v);
    }
    if (parent) parent.appendChild(node);
    return node;
  }

  // Smooth quadratic Bezier SVG path through control points
  function pointsToSmoothPath(pts) {
    if (!pts || pts.length < 2) return '';
    if (pts.length === 2) {
      return `M ${pts[0][0]} ${pts[0][1]} L ${pts[1][0]} ${pts[1][1]}`;
    }
    let d = `M ${pts[0][0]} ${pts[0][1]}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const xc = (pts[i][0] + pts[i + 1][0]) / 2;
      const yc = (pts[i][1] + pts[i + 1][1]) / 2;
      d += ` Q ${pts[i][0]} ${pts[i][1]} ${xc} ${yc}`;
    }
    const last = pts[pts.length - 1];
    d += ` L ${last[0]} ${last[1]}`;
    return d;
  }

  function midpointOf(pts) {
    const idx = Math.floor((pts.length - 1) / 2);
    const a = pts[idx];
    const b = pts[Math.min(idx + 1, pts.length - 1)];
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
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

  function waitColors(tier) {
    if (tier === 'closed') return { bg: '#1e293b', border: '#64748b', text: '#94a3b8', dot: '#64748b' };
    if (tier === 'scheduled') return { bg: '#172554', border: '#60a5fa', text: '#bfdbfe', dot: '#60a5fa' };
    if (tier === 'hold') return { bg: '#334155', border: '#f59e0b', text: '#fde68a', dot: '#ef4444' };
    if (tier === 'open-noreport') return { bg: '#052e16', border: '#22c55e', text: '#86efac', dot: '#22c55e' };
    if (tier === 'low') return { bg: '#052e16', border: '#22c55e', text: '#86efac', dot: '#22c55e' };
    if (tier === 'med') return { bg: '#422006', border: '#f59e0b', text: '#fde68a', dot: '#f59e0b' };
    return { bg: '#450a0a', border: '#ef4444', text: '#fecaca', dot: '#ef4444' };
  }

  function init(containerEl, opts = {}) {
    container = containerEl;
    callbacks = { ...callbacks, ...opts };
    container.innerHTML = '';

    svg = el('svg', {
      class: 'wp-map-svg',
      viewBox: `0 0 ${W} ${H}`,
      preserveAspectRatio: 'xMidYMid slice',
      role: 'img',
      'aria-label': 'Interactive Winter Park Resort Ski Trail Map'
    }, container);

    buildDefs(svg);

    viewportGroup = el('g', { id: 'map-viewport' }, svg);

    // Ordered render layers (bottom to top)
    layers.terrain = el('g', { id: 'layer-terrain' }, viewportGroup);
    layers.contours = el('g', { id: 'layer-contours' }, viewportGroup);
    layers.trees = el('g', { id: 'layer-trees' }, viewportGroup);
    layers.territories = el('g', { id: 'layer-territories' }, viewportGroup);
    layers.runs = el('g', { id: 'layer-runs' }, viewportGroup);
    layers.lifts = el('g', { id: 'layer-lifts' }, viewportGroup);
    layers.track = el('g', { id: 'layer-track' }, viewportGroup);
    layers.landmarks = el('g', { id: 'layer-landmarks' }, viewportGroup);
    layers.waitBadges = el('g', { id: 'layer-wait-badges' }, viewportGroup);
    layers.buddies = el('g', { id: 'layer-buddies' }, viewportGroup);
    layers.user = el('g', { id: 'layer-user' }, viewportGroup);

    renderTerrain();
    renderContours();
    renderForests();
    renderTerritoryLabels();
    renderRuns();
    renderLifts();
    renderLandmarks();
    renderWaitBadges();
    initUserMarker();

    bindInteractions();
    fitToContainer();
    window.addEventListener('resize', () => fitToContainer(false));
  }

  function buildDefs(svgEl) {
    const defs = el('defs', {}, svgEl);

    // Alpine Sky Gradient
    const sky = el('linearGradient', { id: 'grad-sky', x1: '0', y1: '0', x2: '0', y2: '1' }, defs);
    el('stop', { offset: '0%', 'stop-color': '#1e3a5f', class: 'sky-stop-1' }, sky);
    el('stop', { offset: '45%', 'stop-color': '#60a5fa', class: 'sky-stop-2' }, sky);
    el('stop', { offset: '100%', 'stop-color': '#dbeafe', class: 'sky-stop-3' }, sky);

    // Snow Surface Gradient
    const snow = el('linearGradient', { id: 'grad-snow', x1: '0', y1: '0', x2: '0', y2: '1' }, defs);
    el('stop', { offset: '0%', 'stop-color': '#ffffff', class: 'snow-stop-1' }, snow);
    el('stop', { offset: '55%', 'stop-color': '#f1f5f9', class: 'snow-stop-2' }, snow);
    el('stop', { offset: '100%', 'stop-color': '#e2e8f0', class: 'snow-stop-3' }, snow);

    // Glacier Ridge Shadow Gradient
    const shade = el('linearGradient', { id: 'grad-ridge-shade', x1: '0', y1: '0', x2: '1', y2: '1' }, defs);
    el('stop', { offset: '0%', 'stop-color': '#93c5fd', 'stop-opacity': '0.35' }, shade);
    el('stop', { offset: '100%', 'stop-color': '#334155', 'stop-opacity': '0.12' }, shade);

    // Rock Cliff Gradient (Cirque / High Alpine)
    const rock = el('linearGradient', { id: 'grad-rock', x1: '0', y1: '0', x2: '0', y2: '1' }, defs);
    el('stop', { offset: '0%', 'stop-color': '#475569', 'stop-opacity': '0.52' }, rock);
    el('stop', { offset: '100%', 'stop-color': '#94a3b8', 'stop-opacity': '0.08' }, rock);

    // Soft Drop Shadow for Badges & Markers
    const shadow = el('filter', { id: 'badge-shadow', x: '-25%', y: '-25%', width: '150%', height: '150%' }, defs);
    el('feDropShadow', { dx: '0', dy: '2', stdDeviation: '2.5', 'flood-color': '#020617', 'flood-opacity': '0.45' }, shadow);

    // Glow for selected run / GPS track
    const glow = el('filter', { id: 'cyan-glow', x: '-30%', y: '-30%', width: '160%', height: '160%' }, defs);
    el('feGaussianBlur', { stdDeviation: '4', result: 'blur' }, glow);
    const merge = el('feMerge', {}, glow);
    el('feMergeNode', { in: 'blur' }, merge);
    el('feMergeNode', { in: 'SourceGraphic' }, merge);
  }

  function renderTerrain() {
    layers.terrain.innerHTML = '';

    // Sky backdrop
    el('rect', { x: -400, y: -300, width: W + 800, height: H + 600, fill: 'url(#grad-sky)', class: 'terrain-sky' }, layers.terrain);

    // Distant Continental Divide mountain silhouettes (James Peak / Berthoud Pass)
    el('path', {
      d: 'M -300 220 L 40 95 L 185 135 L 340 55 L 520 120 L 680 42 L 840 112 L 1030 62 L 1220 140 L 1430 78 L 1660 165 L 1950 220 L 1950 400 L -300 400 Z',
      fill: '#94a3b8',
      opacity: '0.32',
      class: 'terrain-far-peaks'
    }, layers.terrain);

    // Main Winter Park Resort Mountain Massif (Snow face)
    el('path', {
      d: `M -250 1080
          L -250 380
          L 90 250
          L 255 110
          L 390 190
          L 555 215
          L 755 112
          L 955 225
          L 1140 345
          L 1390 382
          L 1580 495
          L 1850 640
          L 1850 1080 Z`,
      fill: 'url(#grad-snow)',
      class: 'terrain-massif'
    }, layers.terrain);

    // Sculpted Alpine Ridges & Shaded Facets for realistic 3D relief
    const facets = [
      // The Cirque headwall rocky shadow
      { d: 'M 255 110 L 130 295 L 255 375 L 315 390 L 385 210 Z', fill: 'url(#grad-rock)' },
      // Parsenn Bowl east shadow slope
      { d: 'M 755 112 L 560 390 L 730 460 L 755 112 Z', fill: 'url(#grad-ridge-shade)' },
      // Mary Jane steep chute face
      { d: 'M 560 390 L 370 490 L 390 815 L 535 880 L 660 565 Z', fill: 'url(#grad-ridge-shade)', opacity: '0.7' },
      // Eagle Wind ridge shadow
      { d: 'M 305 385 L 120 550 L 215 700 L 370 500 Z', fill: 'url(#grad-ridge-shade)', opacity: '0.85' },
      // Winter Park frontside flank
      { d: 'M 930 470 L 740 450 L 840 620 L 890 910 L 960 925 Z', fill: 'url(#grad-ridge-shade)', opacity: '0.5' },
      // Vasquez Ridge flank
      { d: 'M 1390 382 L 1235 610 L 1295 805 L 1390 382 Z', fill: 'url(#grad-ridge-shade)', opacity: '0.65' },
      // Valley base floor
      { d: 'M -200 945 Q 520 895 960 940 Q 1340 885 1820 935 L 1820 1120 L -200 1120 Z', fill: '#cbd5e1', opacity: '0.45', class: 'terrain-valley' }
    ];

    facets.forEach(f => {
      el('path', {
        d: f.d,
        fill: f.fill,
        opacity: f.opacity || '1',
        class: f.class || 'terrain-facet'
      }, layers.terrain);
    });

    // Subtle ridge crest highlights
    const ridges = [
      'M 255 112 Q 490 260 560 390',
      'M 755 114 Q 845 290 932 475',
      'M 932 475 Q 1140 430 1388 405',
      'M 560 390 Q 430 435 305 390'
    ];
    ridges.forEach(d => {
      el('path', {
        d,
        fill: 'none',
        stroke: '#ffffff',
        'stroke-width': '3',
        'stroke-linecap': 'round',
        opacity: '0.75',
        class: 'terrain-ridge-line'
      }, layers.terrain);
    });
  }

  function renderContours() {
    layers.contours.innerHTML = '';
    const contourLines = [
      { elev: "12,000'", d: 'M 210 155 Q 260 132 308 162 M 700 152 Q 758 128 815 158', lx: 790, ly: 146 },
      { elev: "11,500'", d: 'M 165 245 Q 275 205 395 268 M 620 250 Q 765 215 910 265', lx: 885, ly: 248 },
      { elev: "11,000'", d: 'M 120 355 Q 340 315 565 360 Q 755 320 955 375', lx: 940, ly: 365 },
      { elev: "10,500'", d: 'M 95 480 Q 380 430 680 475 Q 960 445 1260 485 Q 1410 455 1525 505', lx: 1185, ly: 472 },
      { elev: "10,000'", d: 'M 80 615 Q 420 575 770 610 Q 1080 585 1530 630', lx: 1215, ly: 598 },
      { elev: "9,500'", d: 'M 140 765 Q 520 740 890 780 Q 1230 745 1510 785', lx: 705, ly: 760 }
    ];

    contourLines.forEach(c => {
      el('path', {
        d: c.d,
        fill: 'none',
        stroke: '#64748b',
        'stroke-width': '1.1',
        'stroke-dasharray': '5 5',
        opacity: '0.32',
        class: 'contour-line'
      }, layers.contours);

      const txt = el('text', {
        x: c.lx,
        y: c.ly,
        class: 'contour-label',
        'font-size': '10',
        fill: '#64748b',
        opacity: '0.68'
      }, layers.contours);
      txt.textContent = c.elev;
    });
  }

  function renderForests() {
    layers.trees.innerHTML = '';
    // Deterministic tree clusters below treeline (y > 410) for rich alpine atmosphere
    const groves = [
      // Eagle Wind glades
      [145, 515], [175, 545], [160, 610], [250, 520], [275, 585], [190, 650], [280, 460],
      // Mary Jane trees
      [350, 560], [365, 645], [410, 710], [490, 680], [540, 760], [635, 720], [670, 620],
      // Winter Park mid/lower trees
      [750, 670], [785, 795], [860, 725], [965, 790], [1030, 815], [1120, 620], [1185, 715],
      [1050, 560], [1195, 575], [1220, 665],
      // Vasquez Ridge glades
      [1265, 550], [1345, 665], [1445, 565], [1485, 665], [1420, 755], [1355, 745]
    ];

    groves.forEach(([gx, gy], idx) => {
      const count = 3 + (idx % 3);
      for (let i = 0; i < count; i++) {
        const ox = gx + ((i * 17 + idx * 7) % 28) - 14;
        const oy = gy + ((i * 13 + idx * 5) % 22) - 11;
        const s = 5.5 + ((idx + i) % 3) * 1.4;
        el('polygon', {
          points: `${ox},${oy - s * 1.4} ${ox - s},${oy + s * 0.6} ${ox + s},${oy + s * 0.6}`,
          fill: '#15803d',
          opacity: '0.20',
          class: 'tree-icon'
        }, layers.trees);
      }
    });
  }

  function renderTerritoryLabels() {
    layers.territories.innerHTML = '';
    const labels = [
      { id: 'the-cirque', name: 'THE CIRQUE', sub: "12,060'", x: 255, y: 185 },
      { id: 'eagle-wind', name: 'EAGLE WIND', sub: 'GLADES', x: 220, y: 445 },
      { id: 'parsenn-bowl', name: 'PARSENN BOWL', sub: "12,060' ALPINE", x: 760, y: 205 },
      { id: 'mary-jane', name: 'MARY JANE', sub: 'LEGENDARY BUMPS', x: 515, y: 515 },
      { id: 'winter-park', name: 'WINTER PARK', sub: 'FRONTSIDE', x: 965, y: 615 },
      { id: 'vasquez-ridge', name: 'VASQUEZ RIDGE', sub: "10,635'", x: 1395, y: 470 }
    ];

    labels.forEach(l => {
      const g = el('g', { class: 'territory-watermark', 'data-territory': l.id }, layers.territories);
      const t1 = el('text', {
        x: l.x,
        y: l.y,
        'text-anchor': 'middle',
        class: 'territory-title'
      }, g);
      t1.textContent = l.name;

      const t2 = el('text', {
        x: l.x,
        y: l.y + 15,
        'text-anchor': 'middle',
        class: 'territory-sub'
      }, g);
      t2.textContent = l.sub;
    });
  }

  function renderRuns() {
    layers.runs.innerHTML = '';
    const { RUNS, DIFFICULTY } = window.WPData;

    RUNS.forEach(run => {
      const diff = DIFFICULTY[run.difficulty];
      const closed = window.WPLiveFeed ? window.WPLiveFeed.isTrailClosed(run.name, run) : (run.liveStatus === 'closed');
      const pathD = pointsToSmoothPath(run.points);
      const g = el('g', {
        class: `map-run diff-${run.difficulty} ${closed ? 'run-closed' : 'run-open'}`,
        'data-run-id': run.id,
        'data-territory': run.territory,
        'data-difficulty': run.difficulty
      }, layers.runs);

      // Invisible wider hit target for effortless clicking/tapping
      el('path', {
        d: pathD,
        fill: 'none',
        stroke: 'transparent',
        'stroke-width': '16',
        class: 'run-hit'
      }, g);

      // Crisp white casing outline so every run color pops against contours & snow
      el('path', {
        d: pathD,
        fill: 'none',
        stroke: '#ffffff',
        'stroke-width': '6.4',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        opacity: '0.88',
        class: 'run-casing'
      }, g);

      // Official Run Color Stroke — OR Vivid RED (#dc2626) when CLOSED
      const runLineAttrs = {
        d: pathD,
        fill: 'none',
        stroke: closed ? '#dc2626' : (run.difficulty === 'blue-black' ? '#2563eb' : diff.color),
        'stroke-width': closed ? '4.0' : (run.difficulty === 'double-black' ? '3.8' : '3.4'),
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        class: 'run-stroke'
      };
      el('path', runLineAttrs, g);

      if (!closed && run.difficulty === 'blue-black') {
        el('path', {
          d: pathD,
          fill: 'none',
          stroke: '#0f172a',
          'stroke-width': '3.4',
          'stroke-dasharray': '7 7',
          'stroke-linecap': 'round',
          class: 'run-stroke-accent'
        }, g);
      }

      if (!closed && run.difficulty === 'double-black') {
        el('path', {
          d: pathD,
          fill: 'none',
          stroke: '#f8fafc',
          'stroke-width': '1.6',
          'stroke-dasharray': '4 6',
          'stroke-linecap': 'round',
          class: 'run-stroke-accent'
        }, g);
      }

      // Midpoint Run Label & Difficulty / Closed Badge
      const [mx, my] = midpointOf(run.points);
      const labelG = el('g', {
        class: 'run-label-group',
        transform: `translate(${mx}, ${my})`
      }, g);

      el('circle', {
        cx: 0,
        cy: 0,
        r: 7.5,
        fill: closed ? '#dc2626' : diff.color,
        stroke: '#ffffff',
        'stroke-width': '1.6'
      }, labelG);

      const sym = el('text', {
        x: 0,
        y: 3,
        'text-anchor': 'middle',
        fill: '#ffffff',
        'font-size': closed ? '8.5' : (run.difficulty.includes('double') || run.difficulty === 'blue-black' ? '6.5' : '8.5'),
        'font-weight': '800',
        'pointer-events': 'none'
      }, labelG);
      sym.textContent = closed ? '✕' : diff.symbol;

      // Groomed corduroy dot if groomed and open
      if (!closed && run.groomed) {
        const gDot = el('circle', {
          cx: 7.5,
          cy: -6.5,
          r: 3.1,
          fill: '#38bdf8',
          stroke: '#ffffff',
          'stroke-width': '1',
          class: 'groomed-dot'
        }, labelG);
        el('title', {}, gDot).textContent = 'Groomed overnight';
      }

      // Run name caption (red-tinted when closed)
      const nameTxt = el('text', {
        x: 11,
        y: 3.5,
        class: `run-name-text ${closed ? 'closed-run-label' : ''}`
      }, labelG);
      nameTxt.textContent = run.name;

      g.addEventListener('click', (ev) => {
        ev.stopPropagation();
        selectItem('run', run.id);
        if (callbacks.onSelectRun) callbacks.onSelectRun(run);
      });
    });

    applyFilters();
  }

  function renderLifts() {
    layers.lifts.innerHTML = '';
    const { LIFTS } = window.WPData;

    LIFTS.forEach(lift => {
      const [x1, y1] = lift.from;
      const [x2, y2] = lift.to;
      const isInactive = lift.status !== 'open';

      const g = el('g', {
        class: `map-lift ${isInactive ? 'lift-hold' : 'lift-open'}`,
        'data-lift-id': lift.id,
        'data-territory': lift.territory
      }, layers.lifts);

      // Hit target
      el('line', {
        x1, y1, x2, y2,
        stroke: 'transparent',
        'stroke-width': '16',
        class: 'lift-hit'
      }, g);

      // Outer white cable halo
      el('line', {
        x1, y1, x2, y2,
        stroke: '#ffffff',
        'stroke-width': '4.6',
        'stroke-linecap': 'round',
        opacity: '0.85'
      }, g);

      // Core lift cable
      el('line', {
        x1, y1, x2, y2,
        stroke: isInactive ? '#64748b' : '#dc2626',
        'stroke-width': '2.4',
        'stroke-linecap': 'round',
        class: 'lift-cable'
      }, g);

      // Moving chairs dashed overlay (ONLY animated when lift is open)
      if (!isInactive) {
        el('line', {
          x1, y1, x2, y2,
          stroke: '#fef2f2',
          'stroke-width': '2',
          'stroke-dasharray': '2 14',
          'stroke-linecap': 'round',
          class: 'lift-chairs-anim'
        }, g);
      }

      // Base & Summit Terminal Dots
      el('circle', { cx: x1, cy: y1, r: 4.5, fill: '#0f172a', stroke: '#ffffff', 'stroke-width': '1.8' }, g);
      el('circle', { cx: x2, cy: y2, r: 4.5, fill: isInactive ? '#64748b' : '#dc2626', stroke: '#ffffff', 'stroke-width': '1.8' }, g);

      // Lift Name angled softly alongside the cable
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      const angle = Math.atan2(y2 - y1, x2 - x1) * (180 / Math.PI);
      const readableAngle = angle < -90 || angle > 90 ? angle + 180 : angle;
      const lbl = el('text', {
        x: mx,
        y: my - 6,
        'text-anchor': 'middle',
        transform: `rotate(${readableAngle}, ${mx}, ${my})`,
        class: 'lift-cable-label'
      }, g);
      lbl.textContent = lift.name;

      g.addEventListener('click', (ev) => {
        ev.stopPropagation();
        selectItem('lift', lift.id);
        if (callbacks.onSelectLift) callbacks.onSelectLift(lift);
      });
    });
  }

  function renderWaitBadges() {
    layers.waitBadges.innerHTML = '';
    const { LIFTS } = window.WPData;

    LIFTS.forEach(lift => {
      const [bx, by] = lift.from;
      const tier = waitTier(lift);
      const colors = waitColors(tier);
      const label = tier === 'closed' ? 'CLOSED'
        : tier === 'scheduled' ? 'SCHED'
        : tier === 'hold' ? 'HOLD'
        : tier === 'open-noreport' ? 'OPEN'
        : `${lift.waitMin}m`;
      const pillW = tier === 'closed' ? 56 : (tier === 'hold' || tier === 'scheduled' || tier === 'open-noreport') ? 48 : (lift.waitMin >= 10 ? 44 : 38);

      const g = el('g', {
        class: `map-wait-badge tier-${tier}`,
        'data-lift-id': lift.id,
        'data-territory': lift.territory,
        transform: `translate(${bx}, ${by + 14})`,
        filter: 'url(#badge-shadow)'
      }, layers.waitBadges);

      el('rect', {
        x: -pillW / 2,
        y: -10,
        width: pillW,
        height: 20,
        rx: 10,
        fill: colors.bg,
        stroke: colors.border,
        'stroke-width': '1.6'
      }, g);

      // Status dot
      el('circle', {
        cx: -pillW / 2 + 8,
        cy: 0,
        r: 3,
        fill: colors.dot
      }, g);

      const txt = el('text', {
        x: 4,
        y: 3.5,
        'text-anchor': 'middle',
        fill: colors.text,
        'font-size': '10',
        'font-weight': '800',
        class: 'wait-badge-text'
      }, g);
      txt.textContent = label;

      g.addEventListener('click', (ev) => {
        ev.stopPropagation();
        selectItem('lift', lift.id);
        if (callbacks.onSelectLift) callbacks.onSelectLift(lift);
      });
    });

    layers.waitBadges.style.display = state.showWaitBadges ? '' : 'none';
  }

  function renderLandmarks() {
    layers.landmarks.innerHTML = '';
    const { LANDMARKS } = window.WPData;

    LANDMARKS.forEach(lm => {
      const g = el('g', {
        class: `map-landmark lm-${lm.type}`,
        transform: `translate(${lm.x}, ${lm.y})`
      }, layers.landmarks);

      if (lm.type === 'peak') {
        el('polygon', {
          points: '0,-9 -8,6 8,6',
          fill: '#0f172a',
          stroke: '#ffffff',
          'stroke-width': '1.8'
        }, g);
      } else if (lm.type === 'lodge') {
        el('rect', {
          x: -7, y: -7, width: 14, height: 14, rx: 3.5,
          fill: '#0369a1',
          stroke: '#ffffff',
          'stroke-width': '1.8'
        }, g);
        const icon = el('text', { x: 0, y: 3.5, 'text-anchor': 'middle', fill: '#ffffff', 'font-size': '9', 'font-weight': '800' }, g);
        icon.textContent = '⌂';
      } else if (lm.type === 'base') {
        el('rect', {
          x: -9, y: -7, width: 18, height: 14, rx: 4,
          fill: '#0f172a',
          stroke: '#38bdf8',
          'stroke-width': '1.8'
        }, g);
        const icon = el('text', { x: 0, y: 3.5, 'text-anchor': 'middle', fill: '#38bdf8', 'font-size': '8.5', 'font-weight': '800' }, g);
        icon.textContent = 'B';
      } else {
        el('circle', { r: 5, fill: '#16a34a', stroke: '#ffffff', 'stroke-width': '1.5' }, g);
      }

      const name = el('text', {
        x: 0,
        y: lm.type === 'peak' ? -13 : 20,
        'text-anchor': 'middle',
        class: 'landmark-name'
      }, g);
      name.textContent = `${lm.name} (${lm.elev.toLocaleString()}')`;

      g.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (callbacks.onSelectLandmark) callbacks.onSelectLandmark(lm);
      });
    });
  }

  function updateGroupMembers(groupState) {
    if (!layers.buddies) return;
    layers.buddies.innerHTML = '';

    const showGroup = state.showBuddies && groupState && groupState.masterEnabled;
    layers.buddies.style.display = showGroup ? '' : 'none';
    if (!showGroup) return;

    const activeMembers = groupState.members.filter(m => m.trackingEnabled && typeof m.x === 'number' && typeof m.y === 'number');

    // Per-member breadcrumb trails
    if (groupState.showTrails) {
      activeMembers.forEach(m => {
        if (m.trailSvg && m.trailSvg.length >= 2) {
          const d = m.trailSvg.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
          el('path', {
            d,
            fill: 'none',
            stroke: m.color,
            'stroke-width': '3.2',
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
            'stroke-dasharray': m.activity === 'lift' ? '5 5' : '',
            opacity: '0.78'
          }, layers.buddies);
        }
      });
    }

    // Group Meetup Beacon
    if (groupState.meetupId) {
      const lm = window.WPData.LANDMARKS.find(l => l.id === groupState.meetupId);
      if (lm) {
        const mg = el('g', { transform: `translate(${lm.x}, ${lm.y - 24})`, filter: 'url(#badge-shadow)' }, layers.buddies);
        el('rect', { x: -52, y: -11, width: 104, height: 22, rx: 11, fill: '#059669', stroke: '#a7f3d0', 'stroke-width': '1.6' }, mg);
        const mt = el('text', { x: 0, y: 3.5, 'text-anchor': 'middle', fill: '#ffffff', 'font-size': '9.5', 'font-weight': '800' }, mg);
        mt.textContent = `🚩 Meet: ${lm.name.split(' ')[0]}`;
      }
    }

    // Member avatar markers
    activeMembers.forEach(m => {
      const g = el('g', {
        class: 'map-buddy',
        transform: `translate(${m.x.toFixed(1)}, ${m.y.toFixed(1)})`,
        filter: 'url(#badge-shadow)',
        style: 'cursor:pointer;'
      }, layers.buddies);

      el('circle', { r: 15, fill: m.color, opacity: '0.24', class: 'gps-pulse-ring' }, g);
      el('circle', { r: 11, fill: m.color, stroke: '#ffffff', 'stroke-width': '2' }, g);
      const initials = el('text', {
        x: 0, y: 3.5, 'text-anchor': 'middle', fill: '#ffffff',
        'font-size': '8.5', 'font-weight': '800', 'pointer-events': 'none'
      }, g);
      initials.textContent = m.initials;

      const status = m.activity === 'lift' ? 'LIFT' : `${m.speedMph} mph`;
      const tip = el('text', {
        x: 15, y: 3.5, class: 'buddy-name-label'
      }, g);
      tip.textContent = `${m.name.split(' ')[0]} · ${status}`;

      g.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (callbacks.onSelectMember) callbacks.onSelectMember(m);
      });
    });
  }

  // Live User GPS Marker
  let userGroup = null;
  let userHalo = null;
  let userHeadingCone = null;
  let userSpeedPill = null;
  let userSpeedText = null;
  let trackSkiPath = null;
  let trackLiftPath = null;

  function initUserMarker() {
    layers.track.innerHTML = '';
    trackLiftPath = el('path', {
      d: '',
      fill: 'none',
      stroke: '#f59e0b',
      'stroke-width': '4',
      'stroke-dasharray': '7 6',
      'stroke-linecap': 'round',
      opacity: '0.9'
    }, layers.track);

    trackSkiPath = el('path', {
      d: '',
      fill: 'none',
      stroke: '#06b6d4',
      'stroke-width': '4.8',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      filter: 'url(#cyan-glow)'
    }, layers.track);

    layers.user.innerHTML = '';
    userGroup = el('g', {
      id: 'live-user-marker',
      transform: 'translate(955, 912)',
      style: 'display: none;'
    }, layers.user);

    // Pulsing GPS accuracy halo
    userHalo = el('circle', {
      r: 22,
      fill: '#06b6d4',
      opacity: '0.26',
      class: 'gps-pulse-ring'
    }, userGroup);

    // Directional heading cone
    userHeadingCone = el('path', {
      d: 'M 0 0 L -11 -28 A 30 30 0 0 1 11 -28 Z',
      fill: '#06b6d4',
      opacity: '0.42',
      transform: 'rotate(0)'
    }, userGroup);

    // Inner GPS beacon
    el('circle', { r: 9.5, fill: '#ffffff', filter: 'url(#badge-shadow)' }, userGroup);
    el('circle', { r: 6.5, fill: '#0284c7' }, userGroup);

    // Floating Speed / Activity Chip next to skier
    userSpeedPill = el('g', { transform: 'translate(16, -18)', filter: 'url(#badge-shadow)' }, userGroup);
    el('rect', { x: 0, y: -11, width: 68, height: 22, rx: 11, fill: '#0f172a', stroke: '#38bdf8', 'stroke-width': '1.6' }, userSpeedPill);
    userSpeedText = el('text', {
      x: 34, y: 3.5, 'text-anchor': 'middle', fill: '#f8fafc',
      'font-size': '10', 'font-weight': '800'
    }, userSpeedPill);
    userSpeedText.textContent = '0 mph';
  }

  function updateUserPosition({ x, y, headingDeg = 0, speedMph = 0, activity = 'idle', visible = true }) {
    if (!userGroup) return;
    userGroup.style.display = visible ? '' : 'none';
    if (!visible) return;

    userGroup.setAttribute('transform', `translate(${x.toFixed(1)}, ${y.toFixed(1)})`);
    userHeadingCone.setAttribute('transform', `rotate(${headingDeg.toFixed(1)})`);
    const label = activity === 'lift' ? 'LIFT' : `${Math.round(speedMph)} mph`;
    userSpeedText.textContent = label;

    const pillColor = activity === 'lift' ? '#f59e0b' : '#38bdf8';
    userSpeedPill.querySelector('rect').setAttribute('stroke', pillColor);
    userHalo.setAttribute('fill', pillColor);

    if (cam.followUser && !isDragging) {
      centerOn(x, y, Math.max(cam.scale, 1.85), false);
    }
  }

  function updateTrackSegments(segments) {
    // segments: array of { mode: 'ski'|'lift', points: [[x,y], ...] }
    if (!trackSkiPath || !trackLiftPath) return;
    let skiD = '';
    let liftD = '';
    segments.forEach(seg => {
      if (seg.points.length < 2) return;
      const d = seg.points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
      if (seg.mode === 'lift') liftD += ' ' + d;
      else skiD += ' ' + d;
    });
    trackSkiPath.setAttribute('d', skiD.trim());
    trackLiftPath.setAttribute('d', liftD.trim());
    layers.track.style.display = state.showTrack ? '' : 'none';
  }

  // Filtering & Visual Highlighting
  function applyFilters() {
    const runNodes = layers.runs.querySelectorAll('.map-run');
    runNodes.forEach(node => {
      const diff = node.getAttribute('data-difficulty');
      const terr = node.getAttribute('data-territory');
      const diffMatch = state.activeDifficulties.has(diff);
      const terrMatch = state.activeTerritory === 'all' || terr === state.activeTerritory;
      const visible = diffMatch && terrMatch;
      node.classList.toggle('dimmed', !visible);
      const isSelected = state.selectedItem?.kind === 'run' && state.selectedItem.id === node.getAttribute('data-run-id');
      node.classList.toggle('selected', isSelected);
    });

    const liftNodes = layers.lifts.querySelectorAll('.map-lift');
    liftNodes.forEach(node => {
      const terr = node.getAttribute('data-territory');
      const terrMatch = state.activeTerritory === 'all' || terr === state.activeTerritory;
      node.classList.toggle('dimmed', !terrMatch);
      const isSelected = state.selectedItem?.kind === 'lift' && state.selectedItem.id === node.getAttribute('data-lift-id');
      node.classList.toggle('selected', isSelected);
    });

    const badgeNodes = layers.waitBadges.querySelectorAll('.map-wait-badge');
    badgeNodes.forEach(node => {
      const terr = node.getAttribute('data-territory');
      const terrMatch = state.activeTerritory === 'all' || terr === state.activeTerritory;
      node.classList.toggle('dimmed', !terrMatch);
    });

    layers.contours.style.display = state.showContours ? '' : 'none';
    layers.waitBadges.style.display = state.showWaitBadges ? '' : 'none';
    layers.buddies.style.display = state.showBuddies ? '' : 'none';
    layers.track.style.display = state.showTrack ? '' : 'none';

    layers.runs.querySelectorAll('.groomed-dot').forEach(dot => {
      dot.style.display = state.showGroomed ? '' : 'none';
    });
  }

  function selectItem(kind, id) {
    state.selectedItem = kind && id ? { kind, id } : null;
    applyFilters();
  }

  function setTerritory(territoryId, animate = true) {
    state.activeTerritory = territoryId;
    applyFilters();
    const terr = window.WPData.TERRITORIES.find(t => t.id === territoryId);
    if (terr && terr.viewBox) {
      if (territoryId === 'all') {
        fitToContainer(animate);
      } else {
        centerOn(terr.viewBox.x, terr.viewBox.y, terr.viewBox.zoom, animate);
      }
    }
  }

  function toggleDifficulty(diffId) {
    if (state.activeDifficulties.has(diffId)) {
      if (state.activeDifficulties.size > 1) {
        state.activeDifficulties.delete(diffId);
      } else {
        // Clicking the last active filter restores all filters
        Object.keys(window.WPData.DIFFICULTY).forEach(k => state.activeDifficulties.add(k));
      }
    } else {
      state.activeDifficulties.add(diffId);
    }
    applyFilters();
    return new Set(state.activeDifficulties);
  }

  function setAllDifficulties() {
    Object.keys(window.WPData.DIFFICULTY).forEach(k => state.activeDifficulties.add(k));
    applyFilters();
    return new Set(state.activeDifficulties);
  }

  function setLayerOption(key, val) {
    if (key in state) {
      state[key] = val;
      applyFilters();
    }
  }

  function setTheme(themeName) {
    state.theme = themeName;
    if (container) container.classList.toggle('map-theme-night', themeName === 'night');
  }

  function setFollowUser(enabled) {
    cam.followUser = enabled;
  }

  // Pan & Zoom Math (in SVG viewBox coordinate space)
  function applyTransform() {
    viewportGroup.setAttribute('transform', `translate(${cam.x.toFixed(2)}, ${cam.y.toFixed(2)}) scale(${cam.scale.toFixed(4)})`);
    // Keep labels crisp and well-scaled
    svg.style.setProperty('--inv-scale', (1 / Math.sqrt(cam.scale)).toFixed(3));
    if (callbacks.onZoomChange) callbacks.onZoomChange(cam.scale);
  }

  function clampCamera() {
    const maxPanX = W * cam.scale * 0.65;
    const maxPanY = H * cam.scale * 0.65;
    cam.x = Math.max(-maxPanX, Math.min(W * 0.65, cam.x));
    cam.y = Math.max(-maxPanY, Math.min(H * 0.65, cam.y));
  }

  function fitToContainer(animate = false) {
    const targetScale = 1.0;
    const targetX = 0;
    const targetY = 0;
    if (animate) {
      animateCameraTo(targetX, targetY, targetScale);
    } else {
      cam.scale = targetScale;
      cam.x = targetX;
      cam.y = targetY;
      applyTransform();
    }
  }

  function centerOn(mapX, mapY, targetScale = cam.scale, animate = true) {
    const clampedScale = Math.max(cam.minScale, Math.min(cam.maxScale, targetScale));
    const targetX = W / 2 - mapX * clampedScale;
    const targetY = H / 2 - mapY * clampedScale;
    if (animate) {
      animateCameraTo(targetX, targetY, clampedScale);
    } else {
      cam.x = targetX;
      cam.y = targetY;
      cam.scale = clampedScale;
      clampCamera();
      applyTransform();
    }
  }

  function animateCameraTo(tx, ty, ts) {
    if (animFrame) cancelAnimationFrame(animFrame);
    const sx = cam.x, sy = cam.y, ss = cam.scale;
    const start = performance.now();
    const duration = 420;

    function step(now) {
      const t = Math.min(1, (now - start) / duration);
      const ease = 1 - Math.pow(1 - t, 3);
      cam.x = sx + (tx - sx) * ease;
      cam.y = sy + (ty - sy) * ease;
      cam.scale = ss + (ts - ss) * ease;
      clampCamera();
      applyTransform();
      if (t < 1) animFrame = requestAnimationFrame(step);
    }
    animFrame = requestAnimationFrame(step);
  }

  function zoomBy(factor, pivotSvgX = W / 2, pivotSvgY = H / 2) {
    const newScale = Math.max(cam.minScale, Math.min(cam.maxScale, cam.scale * factor));
    const ratio = newScale / cam.scale;
    cam.x = pivotSvgX - (pivotSvgX - cam.x) * ratio;
    cam.y = pivotSvgY - (pivotSvgY - cam.y) * ratio;
    cam.scale = newScale;
    clampCamera();
    applyTransform();
  }

  function screenToSvg(clientX, clientY) {
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: W / 2, y: H / 2 };
    const res = pt.matrixTransform(ctm.inverse());
    return { x: res.x, y: res.y };
  }

  function bindInteractions() {
    svg.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      const pivot = screenToSvg(ev.clientX, ev.clientY);
      const factor = ev.deltaY < 0 ? 1.16 : 0.86;
      zoomBy(factor, pivot.x, pivot.y);
    }, { passive: false });

    // Prevent native browser scroll/pinch hijacking on touch screens (iOS Safari & Android Chrome)
    svg.addEventListener('touchstart', (ev) => {
      if (ev.touches.length >= 2) ev.preventDefault();
    }, { passive: false });
    svg.addEventListener('touchmove', (ev) => {
      ev.preventDefault();
    }, { passive: false });

    svg.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      try { svg.setPointerCapture(ev.pointerId); } catch (_) {}
      activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });

      if (activePointers.size === 1) {
        isDragging = true;
        hasMoved = false;
        const p = screenToSvg(ev.clientX, ev.clientY);
        dragStart = { x: p.x, y: p.y, camX: cam.x, camY: cam.y, clientX: ev.clientX, clientY: ev.clientY };
      } else if (activePointers.size === 2) {
        isDragging = false;
        hasMoved = true;
        const pts = Array.from(activePointers.values());
        lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        lastPinchMid = screenToSvg((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
      }
    });

    svg.addEventListener('pointermove', (ev) => {
      if (!activePointers.has(ev.pointerId)) return;
      activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });

      if (activePointers.size === 1 && isDragging) {
        if (!hasMoved && Math.hypot(ev.clientX - dragStart.clientX, ev.clientY - dragStart.clientY) > 6) {
          hasMoved = true;
        }
        if (hasMoved) {
          const p = screenToSvg(ev.clientX, ev.clientY);
          cam.x = dragStart.camX + (p.x - dragStart.x);
          cam.y = dragStart.camY + (p.y - dragStart.y);
          clampCamera();
          applyTransform();
        }
      } else if (activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const midSvg = screenToSvg((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
        if (lastPinchMid) {
          cam.x += (midSvg.x - lastPinchMid.x);
          cam.y += (midSvg.y - lastPinchMid.y);
        }
        if (lastPinchDist && dist > 10) {
          zoomBy(dist / lastPinchDist, midSvg.x, midSvg.y);
        } else {
          clampCamera();
          applyTransform();
        }
        lastPinchDist = dist;
        lastPinchMid = midSvg;
      }
    });

    const endPointer = (ev) => {
      try { svg.releasePointerCapture(ev.pointerId); } catch (_) {}
      activePointers.delete(ev.pointerId);
      if (activePointers.size < 2) {
        lastPinchDist = null;
        lastPinchMid = null;
      }
      if (activePointers.size === 1) {
        // Seamlessly resume 1-finger pan after lifting second finger
        const rem = Array.from(activePointers.values())[0];
        const p = screenToSvg(rem.x, rem.y);
        isDragging = true;
        dragStart = { x: p.x, y: p.y, camX: cam.x, camY: cam.y, clientX: rem.x, clientY: rem.y };
      } else if (activePointers.size === 0) {
        isDragging = false;
      }
    };

    svg.addEventListener('pointerup', endPointer);
    svg.addEventListener('pointercancel', endPointer);

    svg.addEventListener('dblclick', (ev) => {
      const pivot = screenToSvg(ev.clientX, ev.clientY);
      zoomBy(1.45, pivot.x, pivot.y);
    });

    svg.addEventListener('click', () => {
      if (hasMoved) return;
      selectItem(null, null);
      if (callbacks.onSelectRun) callbacks.onSelectRun(null);
    });
  }

  function refreshLifts() {
    renderLifts();
    renderWaitBadges();
    applyFilters();
  }

  function refreshRuns() {
    renderRuns();
  }

  return {
    init,
    refreshLifts,
    refreshRuns,
    updateGroupMembers,
    updateUserPosition,
    updateTrackSegments,
    setTerritory,
    toggleDifficulty,
    setAllDifficulties,
    setLayerOption,
    setTheme,
    setFollowUser,
    selectItem,
    centerOn,
    fitToContainer,
    zoomIn: () => zoomBy(1.28),
    zoomOut: () => zoomBy(0.78),
    getState: () => state
  };
})();
