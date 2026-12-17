// Winter Park Ski Tracker — GPS Permissions & Pre-Tracking Settings Snapshot Manager
// Manages in-app GPS hardware lifecycle, Screen Wake Lock, Group sharing elevation,
// and automatic restoration of previous app settings when tracking is turned OFF.
// Note: iOS and Android OS security policies prohibit web/native apps from silently
// altering system-level OS location settings for this or other apps; this module
// handles all sanctioned app-level controls and provides clear OS guidance.

window.WPPermissions = (() => {
  const SNAPSHOT_KEY = 'wp_ski_perm_snapshot_v1';
  const PREFS_KEY = 'wp_ski_perm_prefs_v1';

  const state = {
    browserGeoPerm: 'prompt', // 'granted' | 'prompt' | 'denied' | 'unsupported'
    trackingArmed: false,
    gpsHardwareActive: false,
    wakeLockActive: false,
    lastRestoreSummary: null,
    snapshot: null,           // Saved pre-tracking settings to restore on stop
    prefs: {
      autoEnableGroup: true,
      keepScreenAwake: true,
      autoRestoreOnStop: true
    }
  };

  let listeners = [];
  let permStatusObj = null;

  function onUpdate(fn) {
    listeners.push(fn);
  }

  function emit() {
    listeners.forEach(fn => fn(state));
  }

  function savePrefs() {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(state.prefs)); } catch (_) {}
  }

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        state.prefs = { ...state.prefs, ...parsed };
      }
      const snapRaw = localStorage.getItem(SNAPSHOT_KEY);
      if (snapRaw) state.snapshot = JSON.parse(snapRaw);
    } catch (_) {}
  }

  function saveSnapshot() {
    try {
      if (state.snapshot) localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(state.snapshot));
      else localStorage.removeItem(SNAPSHOT_KEY);
    } catch (_) {}
  }

  async function queryBrowserPermission() {
    if (!('geolocation' in navigator)) {
      state.browserGeoPerm = 'unsupported';
      emit();
      return state.browserGeoPerm;
    }
    if (navigator.permissions && navigator.permissions.query) {
      try {
        permStatusObj = await navigator.permissions.query({ name: 'geolocation' });
        state.browserGeoPerm = permStatusObj.state;
        permStatusObj.onchange = () => {
          state.browserGeoPerm = permStatusObj.state;
          emit();
        };
      } catch (_) {
        // Safari older versions may not support permissions.query for geolocation
        state.browserGeoPerm = 'prompt';
      }
    }
    emit();
    return state.browserGeoPerm;
  }

  // Called when user turns Tracking ON:
  // 1. Snapshots previous app settings so they can be cleanly restored later
  // 2. Activates GPS watch, Wake Lock, and (if enabled) Group location sharing
  async function activateForTracking({ currentFollowUser = false } = {}) {
    if (!state.snapshot) {
      state.snapshot = {
        savedAt: new Date().toISOString(),
        prevGroupMaster: window.WPGroup ? window.WPGroup.state.masterEnabled : true,
        prevFollowUser: Boolean(currentFollowUser),
        prevBrowserGeoPerm: state.browserGeoPerm
      };
      saveSnapshot();
    }

    state.trackingArmed = true;
    state.gpsHardwareActive = true;
    state.lastRestoreSummary = null;

    // Auto-enable Group location sharing while skiing if configured
    if (state.prefs.autoEnableGroup && window.WPGroup && !window.WPGroup.state.masterEnabled) {
      window.WPGroup.setMasterEnabled(true);
    }

    // Acquire Screen Wake Lock so GPS keeps streaming smoothly on iOS/Android
    if (state.prefs.keepScreenAwake && window.WPPwa) {
      state.wakeLockActive = await window.WPPwa.acquireWakeLock();
    }

    await queryBrowserPermission();
    emit();
    return state.snapshot;
  }

  // Called when user turns Tracking OFF:
  // 1. Immediately stops all GPS hardware access & releases Screen Wake Lock
  // 2. Restores all snapshotted app settings back to their previous values
  async function deactivateAndRestore() {
    state.trackingArmed = false;
    state.gpsHardwareActive = false;

    if (window.WPPwa) {
      await window.WPPwa.releaseWakeLock();
      state.wakeLockActive = false;
    }

    const restored = [];
    let restoredFollowUser = null;

    if (state.prefs.autoRestoreOnStop && state.snapshot) {
      const snap = state.snapshot;

      if (window.WPGroup && window.WPGroup.state.masterEnabled !== snap.prevGroupMaster) {
        window.WPGroup.setMasterEnabled(snap.prevGroupMaster);
        restored.push(`Group sharing → ${snap.prevGroupMaster ? 'ON' : 'OFF'}`);
      }

      restoredFollowUser = snap.prevFollowUser;
      restored.push('GPS hardware watch stopped');
      restored.push('Screen Wake Lock released');

      state.snapshot = null;
      saveSnapshot();
    } else {
      restored.push('GPS hardware watch stopped');
      restored.push('Screen Wake Lock released');
      state.snapshot = null;
      saveSnapshot();
    }

    state.lastRestoreSummary = restored.join(' · ');
    await queryBrowserPermission();
    emit();

    return {
      restored,
      restoredFollowUser
    };
  }

  function setPref(key, value) {
    if (key in state.prefs) {
      state.prefs[key] = Boolean(value);
      savePrefs();
      emit();
    }
  }

  function init() {
    loadPrefs();
    queryBrowserPermission();
  }

  return {
    state,
    init,
    onUpdate,
    queryBrowserPermission,
    activateForTracking,
    deactivateAndRestore,
    setPref
  };
})();
