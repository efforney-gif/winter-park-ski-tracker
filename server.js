// Winter Park Ski Tracker — Real-Time Multi-Phone Group Sync Server (Zero Dependencies)
// Supports joining existing groups by EITHER Group Name OR Group Code,
// live GPS location broadcasting (SSE + REST), per-user tracking ON/OFF,
// lodge meetups, and real-time Group Chat across iPhone & Android devices.

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 8080);
const STATIC_DIR = __dirname;
const MAX_MEMBER_AGE_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_MESSAGES = 100;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

// Map<code, { code, name, nameKey, meetupId, members: Map<id, Member>, messages: Array, clients: Set<res>, updatedAt }>
const groupsByCode = new Map();
// Map<normalizedNameKey, code> so entering an existing Group Name on a new phone finds the exact live group!
const codeByNameKey = new Map();

function normalizeCode(raw) {
  return String(raw || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
}

function normalizeNameKey(raw) {
  return String(raw || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 48);
}

function generateCodeFromName(name) {
  const words = ['POWDER', 'PARSENN', 'JANE', 'CIRQUE', 'ZEPHYR', 'ALPINE', 'SUMMIT'];
  const clean = String(name || '').replace(/[^a-zA-Z]/g, '').slice(0, 6).toUpperCase();
  const prefix = clean.length >= 3 ? clean : words[Math.floor(Math.random() * words.length)];
  const num = Math.floor(10 + Math.random() * 89);
  return `${prefix}-${num}`;
}

function getOrCreateGroup(code, name = '') {
  const cleanCode = normalizeCode(code) || generateCodeFromName(name);
  let group = groupsByCode.get(cleanCode);
  if (!group) {
    const cleanName = String(name || '').trim().slice(0, 40) || `Ski Group ${cleanCode}`;
    const nameKey = normalizeNameKey(cleanName);
    group = {
      code: cleanCode,
      name: cleanName,
      nameKey,
      meetupId: null,
      members: new Map(),
      messages: [],
      clients: new Set(),
      updatedAt: Date.now()
    };
    groupsByCode.set(cleanCode, group);
    if (nameKey && !codeByNameKey.has(nameKey)) {
      codeByNameKey.set(nameKey, cleanCode);
    }
  } else if (name && String(name).trim()) {
    const nextName = String(name).trim().slice(0, 40);
    const nextKey = normalizeNameKey(nextName);
    if (group.nameKey && codeByNameKey.get(group.nameKey) === group.code) {
      codeByNameKey.delete(group.nameKey);
    }
    group.name = nextName;
    group.nameKey = nextKey;
    if (nextKey) codeByNameKey.set(nextKey, group.code);
    group.updatedAt = Date.now();
  }
  return group;
}

function resolveGroup({ name = '', code = '', forceCreate = false } = {}) {
  const cleanName = String(name || '').trim().slice(0, 40);
  const nameKey = normalizeNameKey(cleanName);
  const cleanCode = normalizeCode(code);

  if (!forceCreate) {
    // 1. Match by exact Group Name first when name is supplied (handles Phone B typing an existing group name!)
    if (nameKey && codeByNameKey.has(nameKey)) {
      const matchedCode = codeByNameKey.get(nameKey);
      const existingByName = groupsByCode.get(matchedCode);
      if (existingByName) return { group: existingByName, matched: 'name' };
    }
    // 2. Match by Group Code
    if (cleanCode && groupsByCode.has(cleanCode)) {
      const existingByCode = groupsByCode.get(cleanCode);
      if (cleanName && existingByCode.name.startsWith('Ski Group ')) {
        getOrCreateGroup(cleanCode, cleanName);
      }
      return { group: existingByCode, matched: 'code' };
    }
  }

  // 3. Create new group
  let finalCode = cleanCode || generateCodeFromName(cleanName);
  if (forceCreate && groupsByCode.has(finalCode)) {
    finalCode = generateCodeFromName(cleanName);
  }
  const created = getOrCreateGroup(finalCode, cleanName || `Ski Group ${finalCode}`);
  return { group: created, matched: 'created' };
}

function pruneStaleMembers(group) {
  const cutoff = Date.now() - MAX_MEMBER_AGE_MS;
  for (const [id, m] of group.members.entries()) {
    if (m.updatedAt && m.updatedAt < cutoff) {
      group.members.delete(id);
    }
  }
}

function buildPayload(group) {
  pruneStaleMembers(group);
  return {
    code: group.code,
    name: group.name,
    meetupId: group.meetupId || null,
    serverTime: Date.now(),
    members: Array.from(group.members.values()),
    messages: group.messages.slice(-MAX_MESSAGES)
  };
}

function broadcastGroup(group) {
  const payload = JSON.stringify(buildPayload(group));
  const frame = `event: state\ndata: ${payload}\n\n`;
  for (const res of Array.from(group.clients)) {
    try {
      res.write(frame);
    } catch {
      group.clients.delete(res);
    }
  }
}

function corsHeaders(extra = {}) {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    ...extra
  };
}

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, corsHeaders({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  }));
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > 64 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try { resolve(JSON.parse(raw)); }
      catch (err) { reject(err); }
    });
    req.on('error', reject);
  });
}

function serveStatic(req, res, pathname) {
  const safePath = pathname === '/' ? '/index.html' : pathname;
  const resolved = path.normalize(path.join(STATIC_DIR, safePath));
  if (!resolved.startsWith(STATIC_DIR) || path.basename(resolved) === 'server.js') {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(resolved, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, corsHeaders({
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' || ext === '.js' || ext === '.css' ? 'no-cache' : 'public, max-age=3600',
      'Permissions-Policy': 'geolocation=(self), screen-wake-lock=(self)'
    }));
    fs.createReadStream(resolved).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders());
    res.end();
    return;
  }

  if (pathname === '/api/health' && req.method === 'GET') {
    return sendJson(res, 200, { ok: true, groupsCount: groupsByCode.size, serverTime: Date.now() });
  }

  // Resolve or create a group by Name OR Code (lets new phones join an existing group just by typing its name!)
  if (pathname === '/api/groups/resolve' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const { group, matched } = resolveGroup({
        name: body.name || '',
        code: body.code || '',
        forceCreate: Boolean(body.forceCreate)
      });
      return sendJson(res, 200, { ok: true, matched, ...buildPayload(group) });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  const groupMatch = pathname.match(/^\/api\/groups\/([^/]+)\/(state|stream|member|member-remove|chat|meetup|rename)$/);
  if (groupMatch) {
    const rawCode = decodeURIComponent(groupMatch[1]);
    const action = groupMatch[2];
    const code = normalizeCode(rawCode);
    if (!code) return sendJson(res, 400, { error: 'Invalid group code' });

    const group = getOrCreateGroup(code);

    if (action === 'state' && req.method === 'GET') {
      return sendJson(res, 200, buildPayload(group));
    }

    if (action === 'stream' && req.method === 'GET') {
      res.writeHead(200, corsHeaders({
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive'
      }));
      res.write('retry: 3000\n');
      res.write(`event: state\ndata: ${JSON.stringify(buildPayload(group))}\n\n`);
      group.clients.add(res);

      const hb = setInterval(() => {
        try { res.write(`: ping ${Date.now()}\n\n`); }
        catch { clearInterval(hb); group.clients.delete(res); }
      }, 20000);

      req.on('close', () => {
        clearInterval(hb);
        group.clients.delete(res);
      });
      return;
    }

    if (action === 'rename' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        if (body.name && String(body.name).trim()) {
          getOrCreateGroup(code, String(body.name).trim());
          broadcastGroup(group);
        }
        return sendJson(res, 200, { ok: true, ...buildPayload(group) });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    if (action === 'member' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const id = String(body.id || '').trim().slice(0, 64);
        if (!id) return sendJson(res, 400, { error: 'Missing member id' });

        if (body.groupName && String(body.groupName).trim() && group.name.startsWith('Ski Group ')) {
          getOrCreateGroup(code, String(body.groupName).trim());
        }

        const trackingEnabled = body.trackingEnabled !== false;
        const lat = Number(body.lat);
        const lng = Number(body.lng);
        const hasCoords = trackingEnabled && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

        const existing = group.members.get(id) || {};
        const name = String(body.name || existing.name || 'Skier').trim().slice(0, 32) || 'Skier';
        const parts = name.split(/\s+/);
        const initials = parts.length >= 2 ? (parts[0][0] + parts[1][0]).toUpperCase() : name.slice(0, 2).toUpperCase();

        const record = {
          id,
          name,
          initials,
          color: /^#[0-9a-fA-F]{6}$/.test(body.color || '') ? body.color : (existing.color || '#0284c7'),
          skill: String(body.skill || existing.skill || 'blue').slice(0, 16),
          phone: body.phone !== undefined ? String(body.phone).trim().slice(0, 28) : (existing.phone || ''),
          trackingEnabled,
          lat: hasCoords ? lat : null,
          lng: hasCoords ? lng : null,
          elev: hasCoords && Number.isFinite(Number(body.elev)) ? Math.round(Number(body.elev)) : null,
          speedMph: hasCoords && Number.isFinite(Number(body.speedMph)) ? Math.round(Number(body.speedMph)) : 0,
          statusText: trackingEnabled
            ? (hasCoords ? String(body.statusText || 'Live GPS').slice(0, 64) : 'Waiting for live GPS')
            : 'Tracking Off',
          updatedAt: Date.now()
        };

        group.members.set(id, record);
        group.updatedAt = Date.now();
        broadcastGroup(group);
        return sendJson(res, 200, { ok: true, ...buildPayload(group) });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    if (action === 'member-remove' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const id = String(body.id || '').trim();
        if (id) {
          group.members.delete(id);
          broadcastGroup(group);
        }
        return sendJson(res, 200, { ok: true, ...buildPayload(group) });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    if (action === 'chat' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const text = String(body.text || '').trim().slice(0, 320);
        if (!text && !body.location) return sendJson(res, 400, { error: 'Empty message' });
        const msg = {
          id: String(body.id || ('msg-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6))),
          senderId: String(body.senderId || 'skier').slice(0, 64),
          senderName: String(body.senderName || 'Skier').trim().slice(0, 32),
          senderInitials: String(body.senderInitials || 'SK').slice(0, 3),
          senderColor: /^#[0-9a-fA-F]{6}$/.test(body.senderColor || '') ? body.senderColor : '#0284c7',
          text,
          timeStr: String(body.timeStr || new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })),
          location: body.location && typeof body.location === 'object' ? body.location : null,
          createdAt: Date.now()
        };
        if (!group.messages.some(m => m.id === msg.id)) {
          group.messages.push(msg);
          if (group.messages.length > MAX_MESSAGES) group.messages.shift();
        }
        broadcastGroup(group);
        return sendJson(res, 200, { ok: true, ...buildPayload(group) });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    if (action === 'meetup' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        group.meetupId = body.meetupId ? String(body.meetupId).slice(0, 32) : null;
        broadcastGroup(group);
        return sendJson(res, 200, { ok: true, ...buildPayload(group) });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }
  }

  return serveStatic(req, res, pathname);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Winter Park Ski Tracker live sync server listening on port ${PORT}`);
});
