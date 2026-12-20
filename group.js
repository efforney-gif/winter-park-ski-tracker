// Winter Park Resort Multi-Group Ski Tracker & Group Chat Engine
// Supports creating/switching/deleting multiple groups, master & per-person tracking toggles,
// live movement on real Winter Park runs & lifts, lodge meetups, and per-group live chat.

window.WPGroup = (() => {
  const STORAGE_KEY = 'wp_ski_groups_v2';
  const MEMBER_COLORS = ['#ec4899', '#8b5cf6', '#06b6d4', '#10b981', '#f97316', '#eab308', '#f43f5e', '#3b82f6'];

  function makeInitials(name) {
    const parts = (name || 'SK').trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return (name || 'SK').slice(0, 2).toUpperCase();
  }

  function genGroupCode(name) {
    const words = ['POWDER', 'PARSENN', 'JANE', 'CIRQUE', 'ZEPHYR', 'ALPINE', 'GONDOLA', 'GLADE', 'SUMMIT'];
    const cleanWord = (name || '').replace(/[^a-zA-Z]/g, '').slice(0, 6).toUpperCase();
    const prefix = cleanWord.length >= 3 ? cleanWord : words[Math.floor(Math.random() * words.length)];
    const num = Math.floor(10 + Math.random() * 89);
    return `${prefix}-${num}`;
  }

  function generateRandomSkiCode() {
    const words = ['POWDER', 'PARSENN', 'JANE', 'CIRQUE', 'ZEPHYR', 'ALPINE', 'MOGUL', 'GLADE', 'SUMMIT'];
    const word = words[Math.floor(Math.random() * words.length)];
    const num = Math.floor(10 + Math.random() * 89);
    return `${word}-${num}`;
  }

  function normalizeCode(raw) {
    return String(raw || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
  }

  function nowTimeStr() {
    return new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }

  const DEMO_MEMBER_IDS = new Set(['maya', 'devon', 'carlos', 'hannah', 'tyler', 'priya']);

  function createDefaultGroups() {
    return [
      {
        id: 'grp-wp-crew',
        name: 'Winter Park Crew',
        code: 'WP-7429',
        masterEnabled: true,
        showTrails: true,
        meetupId: 'lunch-rock',
        unreadCount: 0,
        members: [
          {
            id: 'maya', name: 'Maya R.', initials: 'MR', color: '#ec4899', isDemo: true,
            trackingEnabled: true, routeId: 'parsenn-summit', stepIdx: 1, progress: 0.32,
            verticalFt: 8420, runsCount: 5
          },
          {
            id: 'devon', name: 'Devon K.', initials: 'DK', color: '#8b5cf6', isDemo: true,
            trackingEnabled: true, routeId: 'mary-jane-bumps', stepIdx: 1, progress: 0.58,
            verticalFt: 11250, runsCount: 7
          },
          {
            id: 'carlos', name: 'Carlos T.', initials: 'CT', color: '#06b6d4', isDemo: true,
            trackingEnabled: true, routeId: 'vasquez-escape', stepIdx: 0, progress: 0.45,
            verticalFt: 6890, runsCount: 5
          },
          {
            id: 'hannah', name: 'Hannah L.', initials: 'HL', color: '#10b981', isDemo: true,
            trackingEnabled: false, routeId: 'frontside-cruise', stepIdx: 1, progress: 0.22,
            verticalFt: 4310, runsCount: 3
          }
        ],
        messages: [
          {
            id: 'msg-1', senderId: 'maya', senderName: 'Maya R.', senderInitials: 'MR', senderColor: '#ec4899',
            isMe: false, text: "Parsenn Bowl is skiing super soft today! Zero wind up at 12,060'.",
            timeStr: '9:42 AM', location: { name: "Parry's Peek", lat: 39.8568, lng: -105.7745, x: 828, y: 210, elev: 11640 }
          },
          {
            id: 'msg-2', senderId: 'devon', senderName: 'Devon K.', senderInitials: 'DK', senderColor: '#8b5cf6',
            isMe: false, text: 'Grabbing a table at Lunch Rock around noon if everyone wants to meet up!',
            timeStr: '10:05 AM', location: { name: 'Lunch Rock', lat: 39.8648, lng: -105.7675, x: 560, y: 385, elev: 11200 }
          },
          {
            id: 'msg-3', senderId: 'carlos', senderName: 'Carlos T.', senderInitials: 'CT', senderColor: '#06b6d4',
            isMe: false, text: 'Wild Spur Express is basically walk-on (3m wait) over on Vasquez Ridge.',
            timeStr: '10:14 AM', location: null
          }
        ]
      },
      {
        id: 'grp-mj-moguls',
        name: 'Mary Jane Mogul Squad',
        code: 'MJ-2060',
        masterEnabled: true,
        showTrails: true,
        meetupId: 'mj-base',
        unreadCount: 1,
        members: [
          {
            id: 'tyler', name: 'Tyler B.', initials: 'TB', color: '#f97316', isDemo: true,
            trackingEnabled: true, routeId: 'mary-jane-bumps', stepIdx: 0, progress: 0.4,
            verticalFt: 13400, runsCount: 9
          },
          {
            id: 'priya', name: 'Priya N.', initials: 'PN', color: '#3b82f6', isDemo: true,
            trackingEnabled: true, routeId: 'eagle-wind-trees', stepIdx: 1, progress: 0.5,
            verticalFt: 9850, runsCount: 7
          }
        ],
        messages: [
          {
            id: 'msg-mj-1', senderId: 'tyler', senderName: 'Tyler B.', senderInitials: 'TB', senderColor: '#f97316',
            isMe: false, text: 'Lapping Challenger & Drunken Frenchman! Meet at C-Lot / MJ Base at 2pm.',
            timeStr: '10:18 AM', location: { name: 'Mary Jane Base', lat: 39.8758, lng: -105.7568, x: 525, y: 880, elev: 9450 }
          }
        ]
      }
    ];
  }

  const root = {
    groups: [],
    activeGroupId: null,
    hideDemoUsers: false,
    profile: {
      name: '',
      initials: 'ME',
      color: '#0284c7',
      skill: 'blue'
    }
  };

  // Backwards-compatible live facade reflecting the currently active group
  const state = {
    groups: [],
    activeGroupId: null,
    activeGroupName: '',
    hideDemoUsers: false,
    profile: root.profile,
    masterEnabled: true,
    showTrails: true,
    groupCode: 'WP-7429',
    meetupId: null,
    members: [],
    allMembersCount: 0,
    hiddenDemoCount: 0,
    messages: [],
    unreadCount: 0,
    totalUnreadOtherGroups: 0
  };

  let listeners = [];
  let timer = null;
  let lastTick = performance.now();
  let replyTimer = null;

  function onUpdate(fn) {
    listeners.push(fn);
  }

  function getActiveGroup() {
    return root.groups.find(g => g.id === root.activeGroupId) || root.groups[0] || null;
  }

  function isDemoMember(m) {
    return Boolean(m && (m.isDemo || DEMO_MEMBER_IDS.has(m.id)));
  }

  function syncFacade() {
    const g = getActiveGroup();
    const rawMembers = g ? g.members : [];
    const visibleMembers = root.hideDemoUsers
      ? rawMembers.filter(m => !isDemoMember(m))
      : rawMembers;

    state.groups = root.groups;
    state.activeGroupId = g ? g.id : null;
    state.activeGroupName = g ? g.name : '';
    state.hideDemoUsers = root.hideDemoUsers;
    state.profile = root.profile;
    state.masterEnabled = g ? g.masterEnabled : false;
    state.showTrails = g ? g.showTrails : true;
    state.groupCode = g ? g.code : '';
    state.meetupId = g ? g.meetupId : null;
    state.members = visibleMembers;
    state.allMembersCount = rawMembers.length;
    state.hiddenDemoCount = rawMembers.length - visibleMembers.length;
    state.messages = g ? g.messages : [];
    state.unreadCount = g ? (g.unreadCount || 0) : 0;
    state.totalUnreadOtherGroups = root.groups.reduce((acc, grp) => {
      return acc + (grp.id === state.activeGroupId ? 0 : (grp.unreadCount || 0));
    }, 0);
  }

  function emit() {
    syncFacade();
    listeners.forEach(fn => fn(state));
  }

  function interpolatePoints(pts, progress) {
    if (!pts || !pts.length) return [0, 0];
    if (pts.length === 1) return pts[0];
    const clamped = Math.max(0, Math.min(1, progress));
    const lens = [0];
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      lens.push(total);
    }
    const target = clamped * total;
    let idx = 0;
    while (idx < lens.length - 2 && lens[idx + 1] < target) idx++;
    const segLen = Math.max(0.00001, lens[idx + 1] - lens[idx]);
    const t = (target - lens[idx]) / segLen;
    const a = pts[idx];
    const b = pts[idx + 1] || a;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }

  function haversineMiles(lat1, lon1, lat2, lon2) {
    const R = 3958.8;
    const toRad = d => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function getMemberStep(member) {
    const route = window.WPData.SIM_ROUTES.find(r => r.id === member.routeId) || window.WPData.SIM_ROUTES[0];
    const idx = member.stepIdx % route.steps.length;
    return { route, step: route.steps[idx] };
  }

  function hydrateMemberPosition(member, appendTrail = false) {
    const { LIFTS, RUNS, DIFFICULTY } = window.WPData;
    const { step } = getMemberStep(member);

    if (step.kind === 'lift') {
      const lift = LIFTS.find(l => l.id === step.id) || LIFTS[0];
      const svgPos = interpolatePoints([lift.from, lift.to], member.progress);
      const gpsCoords = window.WPRealMap ? window.WPRealMap.getLiftGpsCoords(lift.id) : [[39.8862, -105.7632], [39.8748, -105.7720]];
      const gpsPos = interpolatePoints(gpsCoords, member.progress);

      member.x = svgPos[0];
      member.y = svgPos[1];
      member.lat = gpsPos[0];
      member.lng = gpsPos[1];
      member.elev = Math.round(lift.baseElev + (lift.topElev - lift.baseElev) * member.progress);
      member.speedMph = lift.name.includes('Express') || lift.id === 'gondola' ? 11 : 7;
      member.activity = 'lift';
      member.currentName = lift.name;
      member.currentDifficulty = null;
      member.territory = lift.territory;
      member.statusText = `On ${lift.name}`;
    } else {
      const run = RUNS.find(r => r.id === step.id) || RUNS[0];
      const svgPos = interpolatePoints(run.points, member.progress);
      const gpsCoords = window.WPRealMap ? window.WPRealMap.getRunGpsCoords(run) : [[39.8748, -105.7720], [39.8862, -105.7632]];
      const gpsPos = interpolatePoints(gpsCoords, member.progress);
      const diff = DIFFICULTY[run.difficulty] || DIFFICULTY.blue;

      const prevElev = member.elev || run.topElev;
      member.x = svgPos[0];
      member.y = svgPos[1];
      member.lat = gpsPos[0];
      member.lng = gpsPos[1];
      member.elev = Math.round(run.topElev - (run.topElev - run.bottomElev) * member.progress);
      if (appendTrail && member.elev < prevElev) {
        member.verticalFt += (prevElev - member.elev);
      }
      const envelope = Math.sin(Math.max(0.08, Math.min(0.92, member.progress)) * Math.PI);
      member.speedMph = Math.round(Math.max(8, diff.maxSpeedMph * (0.42 + 0.52 * envelope)));
      member.activity = 'ski';
      member.currentName = run.name;
      member.currentDifficulty = run.difficulty;
      member.territory = run.territory;
      member.statusText = `Skiing ${run.name}`;
    }

    if (appendTrail) {
      if (!Array.isArray(member.trailSvg)) member.trailSvg = [];
      if (!Array.isArray(member.trailGps)) member.trailGps = [];
      const lastSvg = member.trailSvg[member.trailSvg.length - 1];
      if (!lastSvg || Math.hypot(member.x - lastSvg[0], member.y - lastSvg[1]) > 4) {
        member.trailSvg.push([member.x, member.y]);
        if (member.trailSvg.length > 42) member.trailSvg.shift();
      }
      const lastGps = member.trailGps[member.trailGps.length - 1];
      if (!lastGps || Math.hypot(member.lat - lastGps[0], member.lng - lastGps[1]) > 0.00012) {
        member.trailGps.push([member.lat, member.lng]);
        if (member.trailGps.length > 42) member.trailGps.shift();
      }
    }
  }

  function tick() {
    const now = performance.now();
    const dt = Math.min(1.5, (now - lastTick) / 1000);
    lastTick = now;

    const g = getActiveGroup();
    if (!g || !g.masterEnabled) return;

    let anyMoved = false;
    g.members.forEach(member => {
      if (!member.trackingEnabled) return;
      if (root.hideDemoUsers && isDemoMember(member)) return;
      anyMoved = true;
      const { route, step } = getMemberStep(member);
      const stepDurationSec = step.kind === 'lift' ? 48 : 34;
      member.progress += dt / stepDurationSec;

      if (member.progress >= 1) {
        if (step.kind === 'run') member.runsCount += 1;
        member.progress = 0;
        member.stepIdx = (member.stepIdx + 1) % route.steps.length;
        member.trailSvg = [];
        member.trailGps = [];
      }
      member.lastUpdated = 'Live';
      hydrateMemberPosition(member, true);
    });

    if (anyMoved) emit();
  }

  function saveState() {
    try {
      const payload = {
        activeGroupId: root.activeGroupId,
        profile: root.profile,
        groups: root.groups.map(g => ({
          id: g.id,
          name: g.name,
          code: g.code,
          masterEnabled: g.masterEnabled,
          showTrails: g.showTrails,
          meetupId: g.meetupId,
          unreadCount: g.unreadCount || 0,
          members: g.members.map(m => ({
            id: m.id,
            name: m.name,
            initials: m.initials,
            color: m.color,
            skill: m.skill || 'blue',
            phone: m.phone || '',
            isDemo: isDemoMember(m),
            trackingEnabled: m.trackingEnabled,
            routeId: m.routeId,
            stepIdx: m.stepIdx,
            progress: m.progress,
            verticalFt: Math.round(m.verticalFt),
            runsCount: m.runsCount
          })),
          messages: (g.messages || []).slice(-60)
        }))
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (_) {}
  }

  function init() {
    let loaded = null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) loaded = JSON.parse(raw);
    } catch (_) {}

    if (loaded && loaded.profile) {
      root.profile = {
        name: loaded.profile.name || '',
        initials: loaded.profile.name ? makeInitials(loaded.profile.name) : 'ME',
        color: loaded.profile.color || '#0284c7',
        skill: loaded.profile.skill || 'blue'
      };
    }

    if (loaded && Array.isArray(loaded.groups) && loaded.groups.length) {
      root.groups = loaded.groups.map(g => ({
        ...g,
        unreadCount: g.unreadCount || 0,
        messages: Array.isArray(g.messages) ? g.messages : [],
        members: (g.members || []).map(m => ({
          ...m,
          skill: m.skill || 'blue',
          phone: m.phone || '',
          isDemo: isDemoMember(m),
          trailSvg: [],
          trailGps: [],
          lastUpdated: m.trackingEnabled ? 'Live' : 'Tracking Off'
        }))
      }));
      root.activeGroupId = loaded.activeGroupId || root.groups[0].id;
    } else {
      root.groups = createDefaultGroups().map(g => ({
        ...g,
        members: g.members.map(m => ({
          ...m,
          trailSvg: [],
          trailGps: [],
          lastUpdated: m.trackingEnabled ? 'Live' : 'Tracking Off'
        }))
      }));
      root.activeGroupId = root.groups[0].id;
    }

    root.groups.forEach(g => {
      g.members.forEach(m => hydrateMemberPosition(m, true));
    });

    if (timer) clearInterval(timer);
    lastTick = performance.now();
    timer = setInterval(tick, 750);
    emit();
  }

  // === PROFILE & SAFE-HUNT-STYLE JOIN/CREATE GROUP ACTIONS ===
  function updateProfile({ name, color, skill }) {
    const clean = (name !== undefined ? String(name).trim() : root.profile.name);
    root.profile = {
      name: clean,
      initials: clean ? makeInitials(clean) : 'ME',
      color: color || root.profile.color || '#0284c7',
      skill: skill || root.profile.skill || 'blue'
    };
    saveState();
    emit();
    return root.profile;
  }

  function joinOrConfigureGroup({ userName, userColor, userSkill, groupName, groupCode, mode = 'auto' }) {
    if (userName !== undefined || userColor !== undefined || userSkill !== undefined) {
      updateProfile({ name: userName, color: userColor, skill: userSkill });
    }

    const cleanName = (groupName || '').trim();
    const cleanCode = normalizeCode(groupCode) || genGroupCode(cleanName);

    // Edit current group in place when mode === 'edit'
    if (mode === 'edit') {
      const cur = getActiveGroup();
      if (cur) {
        if (cleanName) cur.name = cleanName;
        if (cleanCode) cur.code = cleanCode;
        saveState();
        emit();
        return { group: cur, action: 'updated' };
      }
    }

    // Check if a group with this exact code or name already exists
    const existingByCode = root.groups.find(g => normalizeCode(g.code) === cleanCode);
    if (existingByCode && mode !== 'create') {
      if (cleanName) existingByCode.name = cleanName;
      root.activeGroupId = existingByCode.id;
      saveState();
      emit();
      return { group: existingByCode, action: 'joined' };
    }

    // Create a brand new ski group with the user's entered name & code
    const finalName = cleanName || `Ski Group ${cleanCode}`;
    const newGroup = {
      id: 'grp-' + Date.now().toString(36),
      name: finalName,
      code: cleanCode,
      masterEnabled: true,
      showTrails: true,
      meetupId: null,
      unreadCount: 0,
      members: [],
      messages: [
        {
          id: 'sys-' + Date.now().toString(36),
          senderId: 'system',
          senderName: 'Group Ready',
          isSystem: true,
          text: `${root.profile.name || 'You'} opened "${finalName}" (Code: ${cleanCode})`,
          timeStr: nowTimeStr(),
          location: null
        }
      ]
    };

    root.groups.push(newGroup);
    root.activeGroupId = newGroup.id;
    saveState();
    emit();
    return { group: newGroup, action: 'created' };
  }

  // === MULTI-GROUP ACTIONS ===
  function createGroup({ name, code = '', initialRouteId = 'frontside-cruise', seedMemberName = '' }) {
    const clean = (name || '').trim();
    if (!clean) return null;
    const finalCode = normalizeCode(code) || genGroupCode(clean);
    const id = 'grp-' + Date.now().toString(36);
    const members = [];

    if (seedMemberName && seedMemberName.trim()) {
      const m = {
        id: 'skier-' + Date.now().toString(36),
        name: seedMemberName.trim(),
        initials: makeInitials(seedMemberName.trim()),
        color: MEMBER_COLORS[0],
        skill: 'blue',
        phone: '',
        isDemo: false,
        trackingEnabled: true,
        routeId: initialRouteId,
        stepIdx: 1,
        progress: 0.25,
        verticalFt: 0,
        runsCount: 0,
        trailSvg: [],
        trailGps: [],
        lastUpdated: 'Live'
      };
      hydrateMemberPosition(m, true);
      members.push(m);
    }

    const newGroup = {
      id,
      name: clean,
      code: finalCode,
      masterEnabled: true,
      showTrails: true,
      meetupId: null,
      unreadCount: 0,
      members,
      messages: [
        {
          id: 'sys-' + Date.now().toString(36),
          senderId: 'system',
          senderName: 'Group Created',
          senderInitials: 'WP',
          senderColor: '#0284c7',
          isSystem: true,
          text: `Created "${clean}" · Share invite code ${finalCode} with your ski crew!`,
          timeStr: nowTimeStr(),
          location: null
        }
      ]
    };

    root.groups.push(newGroup);
    root.activeGroupId = newGroup.id;
    saveState();
    emit();
    return newGroup;
  }

  function selectGroup(groupId) {
    const found = root.groups.find(g => g.id === groupId);
    if (!found) return null;
    root.activeGroupId = found.id;
    found.members.forEach(m => hydrateMemberPosition(m, true));
    saveState();
    emit();
    return found;
  }

  function deleteGroup(groupId) {
    if (root.groups.length <= 1) return false;
    const idx = root.groups.findIndex(g => g.id === groupId);
    if (idx === -1) return false;
    root.groups.splice(idx, 1);
    if (root.activeGroupId === groupId) {
      root.activeGroupId = root.groups[0].id;
    }
    saveState();
    emit();
    return true;
  }

  function joinGroupByCode(code, groupName = '') {
    const cleanCode = (code || '').trim().toUpperCase();
    if (!cleanCode) return null;
    const existing = root.groups.find(g => (g.code || '').toUpperCase() === cleanCode);
    if (existing) {
      root.activeGroupId = existing.id;
      saveState();
      emit();
      return { group: existing, created: false };
    }
    const name = (groupName || '').trim() || `Ski Group ${cleanCode}`;
    const newGroup = {
      id: 'grp-' + Date.now().toString(36),
      name,
      code: cleanCode,
      masterEnabled: true,
      showTrails: true,
      meetupId: null,
      unreadCount: 0,
      members: [],
      messages: [
        {
          id: 'sys-' + Date.now().toString(36),
          senderId: 'system',
          senderName: 'Group Joined',
          isSystem: true,
          text: `Joined "${name}" via invite link (${cleanCode})!`,
          timeStr: nowTimeStr(),
          location: null
        }
      ]
    };
    root.groups.push(newGroup);
    root.activeGroupId = newGroup.id;
    saveState();
    emit();
    return { group: newGroup, created: true };
  }

  // === TRACKING & MEMBER ACTIONS (ACTIVE GROUP) ===
  function setMasterEnabled(enabled) {
    const g = getActiveGroup();
    if (!g) return;
    g.masterEnabled = Boolean(enabled);
    lastTick = performance.now();
    saveState();
    emit();
  }

  function toggleMemberTracking(memberId, forceVal = null) {
    const g = getActiveGroup();
    if (!g) return null;
    const member = g.members.find(m => m.id === memberId);
    if (!member) return null;
    member.trackingEnabled = forceVal === null ? !member.trackingEnabled : Boolean(forceVal);
    member.lastUpdated = member.trackingEnabled ? 'Live' : 'Tracking Off';
    if (member.trackingEnabled) hydrateMemberPosition(member, true);
    saveState();
    emit();
    return member;
  }

  function setAllMembersTracking(enabled) {
    const g = getActiveGroup();
    if (!g) return;
    g.members.forEach(m => {
      m.trackingEnabled = Boolean(enabled);
      m.lastUpdated = m.trackingEnabled ? 'Live' : 'Tracking Off';
    });
    if (enabled && !g.masterEnabled) g.masterEnabled = true;
    saveState();
    emit();
  }

  function setShowTrails(enabled) {
    const g = getActiveGroup();
    if (!g) return;
    g.showTrails = Boolean(enabled);
    saveState();
    emit();
  }

  function addMember({ name, routeId = 'frontside-cruise', color = null, skill = 'blue', phone = '' }) {
    const g = getActiveGroup();
    const clean = (name || '').trim();
    if (!g || !clean) return null;
    const usedColors = new Set(g.members.map(m => m.color));
    const chosenColor = color || MEMBER_COLORS.find(c => !usedColors.has(c)) || MEMBER_COLORS[g.members.length % MEMBER_COLORS.length];

    const newMember = {
      id: 'skier-' + Date.now().toString(36),
      name: clean,
      initials: makeInitials(clean),
      color: chosenColor,
      skill: skill || 'blue',
      phone: (phone || '').trim(),
      isDemo: false,
      trackingEnabled: true,
      routeId,
      stepIdx: 1,
      progress: 0.15 + Math.random() * 0.45,
      verticalFt: 0,
      runsCount: 0,
      trailSvg: [],
      trailGps: [],
      lastUpdated: 'Live'
    };

    hydrateMemberPosition(newMember, true);
    g.members.push(newMember);
    if (!g.masterEnabled) g.masterEnabled = true;
    g.messages.push({
      id: 'sys-' + Date.now().toString(36),
      senderId: 'system',
      senderName: 'Crew Update',
      isSystem: true,
      text: `${clean} joined ${g.name} with live tracking ON.`,
      timeStr: nowTimeStr(),
      location: null
    });
    saveState();
    emit();
    return newMember;
  }

  function updateMember(memberId, { name, color, skill, phone, routeId }) {
    const g = getActiveGroup();
    if (!g) return null;
    const m = g.members.find(x => x.id === memberId);
    if (!m) return null;
    if (name && name.trim()) {
      m.name = name.trim();
      m.initials = makeInitials(m.name);
    }
    if (color) m.color = color;
    if (skill) m.skill = skill;
    if (phone !== undefined) m.phone = String(phone).trim();
    if (routeId) m.routeId = routeId;
    m.isDemo = false; // Once customized by user, treat as a real member
    saveState();
    emit();
    return m;
  }

  function removeMember(memberId) {
    const g = getActiveGroup();
    if (!g) return false;
    const idx = g.members.findIndex(m => m.id === memberId);
    if (idx === -1) return false;
    g.members.splice(idx, 1);
    saveState();
    emit();
    return true;
  }

  function setMeetup(landmarkId) {
    const g = getActiveGroup();
    if (!g) return;
    g.meetupId = landmarkId || null;
    if (landmarkId) {
      const lm = window.WPData.LANDMARKS.find(l => l.id === landmarkId);
      if (lm) {
        g.messages.push({
          id: 'meet-' + Date.now().toString(36),
          senderId: 'me',
          senderName: 'You',
          senderInitials: 'ME',
          senderColor: '#0284c7',
          isMe: true,
          text: `🚩 Set group meetup at ${lm.name} (${lm.elev.toLocaleString()}')`,
          timeStr: nowTimeStr(),
          location: { name: lm.name, lat: lm.gps[0], lng: lm.gps[1], x: lm.x, y: lm.y, elev: lm.elev }
        });
      }
    }
    saveState();
    emit();
  }

  // === GROUP CHAT ACTIONS ===
  function sendMessage(text, { location = null, chatVisible = true } = {}) {
    const g = getActiveGroup();
    const clean = (text || '').trim();
    if (!g || (!clean && !location)) return null;

    const msg = {
      id: 'msg-' + Date.now().toString(36),
      senderId: 'me',
      senderName: root.profile.name || 'You',
      senderInitials: root.profile.initials || 'ME',
      senderColor: root.profile.color || '#0284c7',
      isMe: true,
      text: clean,
      timeStr: nowTimeStr(),
      location
    };

    g.messages.push(msg);
    if (g.messages.length > 80) g.messages.shift();
    saveState();
    emit();

    // Contextual simulated crew reply if group has active members
    scheduleCrewReply(g.id, clean, chatVisible);
    return msg;
  }

  function scheduleCrewReply(groupId, userText, chatVisible) {
    if (root.hideDemoUsers) return;
    const grp = root.groups.find(g => g.id === groupId);
    if (!grp) return;
    const active = grp.members.filter(m => m.trackingEnabled && (!root.hideDemoUsers || !isDemoMember(m)));
    if (!active.length) return;

    const responder = active[Math.floor(Math.random() * active.length)];
    const lower = (userText || '').toLowerCase();

    let reply = `Copy that! I'm currently ${responder.statusText.toLowerCase()} (${responder.elev.toLocaleString()}').`;
    if (lower.includes('lunch') || lower.includes('meet') || lower.includes('sunspot') || lower.includes('coffee') || lower.includes('snoasis')) {
      reply = `Sounds great — finishing ${responder.currentName} now and I'll head over!`;
    } else if (lower.includes('line') || lower.includes('wait') || lower.includes('gondola')) {
      reply = `Lines look smooth over here! Check Wild Spur or Explorer if the base gets backed up.`;
    } else if (lower.includes('pin') || lower.includes('where') || lower.includes('location')) {
      reply = `Got your pin! Dropping mine from ${responder.currentName} right now.`;
    } else if (lower.includes('mary jane') || lower.includes('mogul') || lower.includes('parsenn')) {
      reply = `Count me in! Snow is holding up awesome up high today.`;
    }

    clearTimeout(replyTimer);
    replyTimer = setTimeout(() => {
      const targetGrp = root.groups.find(g => g.id === groupId);
      if (!targetGrp) return;
      targetGrp.messages.push({
        id: 'reply-' + Date.now().toString(36),
        senderId: responder.id,
        senderName: responder.name,
        senderInitials: responder.initials,
        senderColor: responder.color,
        isMe: false,
        text: reply,
        timeStr: nowTimeStr(),
        location: lower.includes('pin') || lower.includes('where') || lower.includes('location')
          ? { name: responder.currentName, lat: responder.lat, lng: responder.lng, x: responder.x, y: responder.y, elev: responder.elev }
          : null
      });
      if (targetGrp.id !== root.activeGroupId || !chatVisible) {
        targetGrp.unreadCount = (targetGrp.unreadCount || 0) + 1;
      }
      saveState();
      emit();
    }, 1700);
  }

  function markActiveChatRead() {
    const g = getActiveGroup();
    if (!g || !g.unreadCount) return;
    g.unreadCount = 0;
    saveState();
    emit();
  }

  function setHideDemoUsers(hide) {
    const next = Boolean(hide);
    if (root.hideDemoUsers === next) return;
    root.hideDemoUsers = next;
    emit();
  }

  function getActiveMembers() {
    const g = getActiveGroup();
    if (!g || !g.masterEnabled) return [];
    return g.members.filter(m => m.trackingEnabled && (!root.hideDemoUsers || !isDemoMember(m)));
  }

  function getDistanceFromPoint(member, lat, lng) {
    if (typeof member.lat !== 'number' || typeof lat !== 'number') return null;
    const mi = haversineMiles(member.lat, member.lng, lat, lng);
    if (mi < 0.2) return `${Math.round(mi * 5280)} ft`;
    return `${mi.toFixed(2)} mi`;
  }

  function getMeetupLandmark() {
    const g = getActiveGroup();
    if (!g || !g.meetupId) return null;
    return window.WPData.LANDMARKS.find(l => l.id === g.meetupId) || null;
  }

  return {
    state,
    MEMBER_COLORS,
    generateRandomSkiCode,
    init,
    onUpdate,
    updateProfile,
    joinOrConfigureGroup,
    createGroup,
    selectGroup,
    deleteGroup,
    joinGroupByCode,
    setMasterEnabled,
    toggleMemberTracking,
    setAllMembersTracking,
    setShowTrails,
    addMember,
    updateMember,
    removeMember,
    setMeetup,
    sendMessage,
    markActiveChatRead,
    setHideDemoUsers,
    getActiveMembers,
    getDistanceFromPoint,
    getMeetupLandmark
  };
})();
