// Winter Park Ski Tracker — Real-Time Multi-Phone Group Sync Client (SSE + REST)
// Connects across iPhone, Android, and desktop browsers via the Render sync backend.

window.WPSync = (() => {
  const DEFAULT_CLOUD_SYNC_URL = 'https://winter-park-ski-sync.onrender.com';

  let apiBase = null; // '' for same-origin or DEFAULT_CLOUD_SYNC_URL
  let currentCode = null;
  let eventSource = null;
  let pollTimer = null;
  let status = { connected: false, mode: 'connecting', label: 'Connecting...' };

  let callbacks = {
    onState: null,
    onStatus: null
  };

  function setStatus(next) {
    status = { ...status, ...next };
    if (callbacks.onStatus) callbacks.onStatus(status);
  }

  async function detectApiBase() {
    if (apiBase !== null) return apiBase;

    // 1. Check same-origin first (works when served directly from node server.js / Render Web Service)
    if (location.protocol.startsWith('http')) {
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 2500);
        const res = await fetch('/api/health', { cache: 'no-store', signal: ctrl.signal });
        clearTimeout(t);
        if (res.ok) {
          const ct = res.headers.get('content-type') || '';
          if (ct.includes('application/json')) {
            apiBase = '';
            return apiBase;
          }
        }
      } catch (_) {}
    }

    // 2. Fallback to the Render live sync backend (works from static site & installed PWAs)
    apiBase = DEFAULT_CLOUD_SYNC_URL;
    return apiBase;
  }

  async function apiFetch(path, opts = {}) {
    const base = await detectApiBase();
    const res = await fetch(`${base}${path}`, {
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
      ...opts
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  function disconnect() {
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    currentCode = null;
  }

  // Resolve or create a live group on the server by Name OR Code
  async function resolveGroup({ name = '', code = '', forceCreate = false }) {
    try {
      const data = await apiFetch('/api/groups/resolve', {
        method: 'POST',
        body: JSON.stringify({ name, code, forceCreate })
      });
      setStatus({ connected: true, mode: 'cloud', label: 'Live Group Sync' });
      return data;
    } catch (_) {
      setStatus({ connected: false, mode: 'offline', label: 'Local Only (Waking Sync...)' });
      return null;
    }
  }

  async function connect(code) {
    const clean = String(code || '').trim().toUpperCase();
    if (!clean) return;
    if (currentCode === clean && (eventSource || pollTimer)) return;

    disconnect();
    currentCode = clean;
    const base = await detectApiBase();

    const pullState = async () => {
      if (currentCode !== clean) return;
      try {
        const data = await apiFetch(`/api/groups/${encodeURIComponent(clean)}/state`);
        setStatus({ connected: true, mode: 'cloud', label: 'Live Group Sync' });
        if (callbacks.onState) callbacks.onState(data);
      } catch (_) {
        setStatus({ connected: false, mode: 'reconnecting', label: 'Syncing...' });
      }
    };

    // Immediate state fetch
    pullState();

    // Open real-time SSE stream
    if (typeof EventSource !== 'undefined') {
      try {
        const es = new EventSource(`${base}/api/groups/${encodeURIComponent(clean)}/stream`);
        eventSource = es;
        es.addEventListener('state', (evt) => {
          try {
            const payload = JSON.parse(evt.data);
            setStatus({ connected: true, mode: 'cloud', label: 'Live Group Sync' });
            if (callbacks.onState) callbacks.onState(payload);
          } catch (_) {}
        });
        es.onerror = () => {
          setStatus({ connected: false, mode: 'reconnecting', label: 'Reconnecting...' });
        };
      } catch (_) {}
    }

    // 4-second safety-net poll in case SSE drops on mobile mountain towers
    pollTimer = setInterval(pullState, 4000);
  }

  async function publishMember(code, memberObj) {
    if (!code || !memberObj || !memberObj.id) return null;
    try {
      const data = await apiFetch(`/api/groups/${encodeURIComponent(code)}/member`, {
        method: 'POST',
        body: JSON.stringify(memberObj)
      });
      setStatus({ connected: true, mode: 'cloud', label: 'Live Group Sync' });
      if (callbacks.onState) callbacks.onState(data);
      return data;
    } catch (_) {
      return null;
    }
  }

  async function removeMember(code, memberId) {
    if (!code || !memberId) return null;
    try {
      const data = await apiFetch(`/api/groups/${encodeURIComponent(code)}/member-remove`, {
        method: 'POST',
        body: JSON.stringify({ id: memberId })
      });
      if (callbacks.onState) callbacks.onState(data);
      return data;
    } catch (_) {
      return null;
    }
  }

  async function sendChat(code, msgObj) {
    if (!code || !msgObj) return null;
    try {
      const data = await apiFetch(`/api/groups/${encodeURIComponent(code)}/chat`, {
        method: 'POST',
        body: JSON.stringify(msgObj)
      });
      if (callbacks.onState) callbacks.onState(data);
      return data;
    } catch (_) {
      return null;
    }
  }

  async function setMeetup(code, meetupId) {
    if (!code) return null;
    try {
      const data = await apiFetch(`/api/groups/${encodeURIComponent(code)}/meetup`, {
        method: 'POST',
        body: JSON.stringify({ meetupId: meetupId || null })
      });
      if (callbacks.onState) callbacks.onState(data);
      return data;
    } catch (_) {
      return null;
    }
  }

  async function renameGroup(code, name) {
    if (!code || !name) return null;
    try {
      const data = await apiFetch(`/api/groups/${encodeURIComponent(code)}/rename`, {
        method: 'POST',
        body: JSON.stringify({ name })
      });
      if (callbacks.onState) callbacks.onState(data);
      return data;
    } catch (_) {
      return null;
    }
  }

  function init(opts = {}) {
    callbacks = { ...callbacks, ...opts };
    detectApiBase();
  }

  return {
    init,
    resolveGroup,
    connect,
    disconnect,
    publishMember,
    removeMember,
    sendChat,
    setMeetup,
    renameGroup,
    getStatus: () => status
  };
})();
