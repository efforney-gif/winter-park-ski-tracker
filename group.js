// Winter Park Resort Multi-Group Ski Tracker & Group Chat Engine (Real Users Only — No Simulator/Demo Bots)

window.WPGroup = (() => {
  const STORAGE_KEY = 'wp_ski_groups_v2';
  const LEGACY_DEMO_IDS = new Set(['maya', 'devon', 'carlos', 'hannah', 'tyler', 'priya']);
  const LEGACY_DEMO_MSG_IDS = new Set(['msg-1', 'msg-2', 'msg-3', 'msg-mj-1']);
  const MEMBER_COLORS = ['#ec4899', '#8b5cf6', '#06b6d4', '#10b981', '#f97316', '#eab308', '#f43f5e', '#3b82f6'];

  function makeInitials(name) {
    const parts = (name || 'SK').trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return (name || 'SK').slice(0, 2).toUpperCase();
  }

  function generateRandomSkiCode() {
    const words = ['POWDER', 'PARSENN', 'JANE', 'CIRQUE', 'ZEPHYR', 'ALPINE', 'MOGUL', 'GLADE', 'SUMMIT'];
    const word = words[Math.floor(Math.random() * words.length)];
    const num = Math.floor(10 + Math.random() * 89);
    return `${word}-${num}`;
  }

  function genGroupCode(name) {
    const cleanWord = (name || '').replace(/[^a-zA-Z]/g, '').slice(0, 6).toUpperCase();
    if (cleanWord.length >= 3) {
      return `${cleanWord}-${Math.floor(10 + Math.random() * 89)}`;
    }
    return generateRandomSkiCode();
  }

  function normalizeCode(raw) {
    return String(raw || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
  }

  function nowTimeStr() {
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

  function createDefaultGroups() {
    return [
      {
        id: 'grp-wp-crew',
        name: 'Winter Park Crew',
        code: 'WP-7429',
        masterEnabled: true,
        showTrails: true,
        meetupId: null,
        unreadCount: 0,
        members: [],
        messages: []
      }
    ];
  }

  const root = {
    groups: [],
    activeGroupId: null,
    profile: {
      name: '',
      initials: 'ME',
      color: '#0284c7',
      skill: 'blue'
    }
  };

  const state = {
    groups: [],
    activeGroupId: null,
    activeGroupName: '',
    profile: root.profile,
    masterEnabled: true,
    showTrails: true,
    groupCode: 'WP-7429',
    meetupId: null,
    members: [],
    messages: [],
    unreadCount: 0,
    totalUnreadOtherGroups: 0
  };

  let listeners = [];

  function onUpdate(fn) {
    listeners.push(fn);
  }

  function getActiveGroup() {
    return root.groups.find(g => g.id === root.activeGroupId) || root.groups[0] || null;
  }

  function syncFacade() {
    const g = getActiveGroup();
    state.groups = root.groups;
    state.activeGroupId = g ? g.id : null;
    state.activeGroupName = g ? g.name : '';
    state.profile = root.profile;
    state.masterEnabled = g ? g.masterEnabled : false;
    state.showTrails = g ? g.showTrails : true;
    state.groupCode = g ? g.code : '';
    state.meetupId = g ? g.meetupId : null;
    state.members = g ? g.members : [];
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
            trackingEnabled: m.trackingEnabled,
            lat: typeof m.lat === 'number' ? m.lat : null,
            lng: typeof m.lng === 'number' ? m.lng : null,
            x: typeof m.x === 'number' ? m.x : null,
            y: typeof m.y === 'number' ? m.y : null,
            elev: typeof m.elev === 'number' ? m.elev : null,
            speedMph: typeof m.speedMph === 'number' ? m.speedMph : 0,
            verticalFt: Math.round(m.verticalFt || 0),
            runsCount: m.runsCount || 0,
            statusText: m.statusText || 'Waiting for live GPS'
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
      // Purge any legacy demo members & demo starter messages cleanly
      root.groups = loaded.groups.map(g => ({
        ...g,
        unreadCount: g.unreadCount || 0,
        messages: (Array.isArray(g.messages) ? g.messages : []).filter(
          msg => !LEGACY_DEMO_MSG_IDS.has(msg.id) && !LEGACY_DEMO_IDS.has(msg.senderId)
        ),
        members: (g.members || [])
          .filter(m => !m.isDemo && !LEGACY_DEMO_IDS.has(m.id))
          .map(m => ({
            ...m,
            skill: m.skill || 'blue',
            phone: m.phone || '',
            lat: typeof m.lat === 'number' ? m.lat : null,
            lng: typeof m.lng === 'number' ? m.lng : null,
            x: typeof m.x === 'number' ? m.x : null,
            y: typeof m.y === 'number' ? m.y : null,
            trailSvg: [],
            trailGps: [],
            statusText: m.trackingEnabled
              ? (typeof m.lat === 'number' ? (m.statusText || 'Live GPS') : 'Waiting for live GPS')
              : 'Tracking Off'
          }))
      }));
      root.activeGroupId = loaded.activeGroupId || root.groups[0].id;
      saveState();
    } else {
      root.groups = createDefaultGroups();
      root.activeGroupId = root.groups[0].id;
    }

    emit();
  }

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

    const existingByCode = root.groups.find(g => normalizeCode(g.code) === cleanCode);
    if (existingByCode && mode !== 'create') {
      if (cleanName) existingByCode.name = cleanName;
      root.activeGroupId = existingByCode.id;
      saveState();
      emit();
      return { group: existingByCode, action: 'joined' };
    }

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

  function createGroup({ name, code = '', seedMemberName = '' }) {
    const clean = (name || '').trim();
    if (!clean) return null;
    const finalCode = normalizeCode(code) || genGroupCode(clean);
    const id = 'grp-' + Date.now().toString(36);
    const members = [];

    if (seedMemberName && seedMemberName.trim()) {
      members.push({
        id: 'skier-' + Date.now().toString(36),
        name: seedMemberName.trim(),
        initials: makeInitials(seedMemberName.trim()),
        color: MEMBER_COLORS[0],
        skill: 'blue',
        phone: '',
        trackingEnabled: true,
        lat: null,
        lng: null,
        x: null,
        y: null,
        elev: null,
        speedMph: 0,
        verticalFt: 0,
        runsCount: 0,
        trailSvg: [],
        trailGps: [],
        statusText: 'Waiting for live GPS'
      });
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
    const cleanCode = normalizeCode(code);
    if (!cleanCode) return null;
    const existing = root.groups.find(g => normalizeCode(g.code) === cleanCode);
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

  function setMasterEnabled(enabled) {
    const g = getActiveGroup();
    if (!g) return;
    g.masterEnabled = Boolean(enabled);
    saveState();
    emit();
  }

  function toggleMemberTracking(memberId, forceVal = null) {
    const g = getActiveGroup();
    if (!g) return null;
    const member = g.members.find(m => m.id === memberId);
    if (!member) return null;
    member.trackingEnabled = forceVal === null ? !member.trackingEnabled : Boolean(forceVal);
    member.statusText = member.trackingEnabled
      ? (typeof member.lat === 'number' ? 'Live GPS' : 'Waiting for live GPS')
      : 'Tracking Off';
    saveState();
    emit();
    return member;
  }

  function setAllMembersTracking(enabled) {
    const g = getActiveGroup();
    if (!g) return;
    g.members.forEach(m => {
      m.trackingEnabled = Boolean(enabled);
      m.statusText = m.trackingEnabled
        ? (typeof m.lat === 'number' ? 'Live GPS' : 'Waiting for live GPS')
        : 'Tracking Off';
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

  function addMember({ name, color = null, skill = 'blue', phone = '' }) {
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
      trackingEnabled: true,
      lat: null,
      lng: null,
      x: null,
      y: null,
      elev: null,
      speedMph: 0,
      verticalFt: 0,
      runsCount: 0,
      trailSvg: [],
      trailGps: [],
      statusText: 'Waiting for live GPS'
    };

    g.members.push(newMember);
    if (!g.masterEnabled) g.masterEnabled = true;
    g.messages.push({
      id: 'sys-' + Date.now().toString(36),
      senderId: 'system',
      senderName: 'Crew Update',
      isSystem: true,
      text: `${clean} added to ${g.name}.`,
      timeStr: nowTimeStr(),
      location: null
    });
    saveState();
    emit();
    return newMember;
  }

  function updateMember(memberId, { name, color, skill, phone }) {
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
          senderName: root.profile.name || 'You',
          senderInitials: root.profile.initials || 'ME',
          senderColor: root.profile.color || '#0284c7',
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

  function sendMessage(text, { location = null } = {}) {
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
    return msg;
  }

  function markActiveChatRead() {
    const g = getActiveGroup();
    if (!g || !g.unreadCount) return;
    g.unreadCount = 0;
    saveState();
    emit();
  }

  function getActiveMembers() {
    const g = getActiveGroup();
    if (!g || !g.masterEnabled) return [];
    return g.members.filter(m => m.trackingEnabled && typeof m.lat === 'number' && typeof m.lng === 'number');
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
    getActiveMembers,
    getDistanceFromPoint,
    getMeetupLandmark
  };
})();
