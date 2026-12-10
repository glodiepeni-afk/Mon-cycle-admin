/*
 * Mon Cycle — serveur unique : comptes utilisateurs + collecte des appareils
 * Hébergement : Render (Web Service) ou tout hébergeur Node. Zéro dépendance.
 *
 * Démarrage local :  ADMIN_KEY=ma-cle PORT=8080 node server.js
 * Sur Render :       variable d'environnement ADMIN_KEY + Start command `node server.js`
 *
 * API comptes (compatible avec l'application Mon Cycle) :
 *   POST /accounts  {action:'signup',name,username,password}  -> {token,username,name,supportId}
 *   POST /accounts  {action:'login',username,password}        -> {token,username,name,supportId}
 *   POST /accounts  {action:'logout',token}
 *   POST /accounts  {action:'me',token}                       -> {username,name,supportId} ou 401
 *   GET    /users?key=CLE            — liste des comptes (protégé)
 *   DELETE /users?username=X&key=CLE — supprime un compte (protégé)
 *
 * API appareils :
 *   POST /devices                            — enregistre un rapport d'appareil (public)
 *   GET    /devices?key=CLE                  — liste (protégé)
 *   DELETE /devices?deviceId=X&key=CLE       — supprime (protégé)
 *   GET  /                                   — état du service
 *
 * Stockage : mémoire + fichiers /tmp (effacés au redéploiement sur le plan gratuit de
 * Render). Les appareils se ré-inscrivent toutes les 12 h ; les comptes utilisateurs
 * doivent être recréés par les utilisatrices si le stockage est effacé.
 */
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');

const PORT = process.env.PORT || 8080;
const ADMIN_KEY = process.env.ADMIN_KEY || '';
const DEVICES_FILE = '/tmp/mon-cycle-devices.json';
const ACCOUNTS_FILE = '/tmp/mon-cycle-accounts.json';

/* ===== Stockage ===== */
const devices = new Map();
try { for (const d of JSON.parse(fs.readFileSync(DEVICES_FILE, 'utf8') || '[]')) if (d && d.deviceId) devices.set(d.deviceId, d); } catch (e) {}

const users = new Map();   // username -> {username,name,salt,hash,createdAt,supportId}
const tokens = new Map();  // token -> {username,issuedAt}
try {
  const a = JSON.parse(fs.readFileSync(ACCOUNTS_FILE, 'utf8') || '{}');
  for (const u of a.users || []) if (u && u.username) users.set(u.username, u);
  for (const t of a.tokens || []) if (t && t.token && t.username) tokens.set(t.token, t);
} catch (e) {}

function saveDevices() { try { fs.writeFileSync(DEVICES_FILE, JSON.stringify([...devices.values()])); } catch (e) {} }
function saveAccounts() { try { fs.writeFileSync(ACCOUNTS_FILE, JSON.stringify({ users: [...users.values()], tokens: [...tokens.values()] })); } catch (e) {} }

/* ===== Outils ===== */
function json(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Key',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS'
  });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', c => { raw += c; if (raw.length > 65536) { reject(new Error('payload trop grand')); req.destroy(); } });
    req.on('end', () => resolve(raw));
    req.on('error', reject);
  });
}
function adminKeyOf(req, url) { return url.searchParams.get('key') || req.headers['x-admin-key'] || ''; }
function hashPassword(pw, salt) { return crypto.scryptSync(String(pw), salt, 32).toString('hex'); }
function constantEq(a, b) { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); }
function newSupportId() { return 'MC-' + crypto.randomBytes(3).toString('hex').toUpperCase() + '-' + crypto.randomInt(100, 1000); }
function issueToken(username) { const t = crypto.randomBytes(24).toString('hex'); tokens.set(t, { username, issuedAt: new Date().toISOString() }); saveAccounts(); return t; }
function publicUser(u) { return { username: u.username, name: u.name, createdAt: u.createdAt || null, supportId: u.supportId || null }; }

/* ===== Comptes ===== */
async function handleAccounts(req, res) {
  let body;
  try { body = JSON.parse(await readBody(req)); } catch (e) { return json(res, 400, { error: 'JSON invalide' }); }
  const action = body && body.action;

  if (action === 'signup') {
    const name = String(body.name || '').trim();
    const username = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!name) return json(res, 400, { error: 'Indique ton prénom.' });
    if (!/^[a-z0-9_]{3,20}$/.test(username)) return json(res, 400, { error: 'Identifiant invalide (lettres, chiffres, _ — 3 à 20 caractères).' });
    if (password.length < 6) return json(res, 400, { error: 'Mot de passe : 6 caractères minimum.' });
    if (users.has(username)) return json(res, 409, { error: 'Cet identifiant est déjà pris. Choisis-en un autre.' });
    const salt = crypto.randomBytes(16).toString('hex');
    const u = { username, name, salt, hash: hashPassword(password, salt), createdAt: new Date().toISOString(), supportId: newSupportId() };
    users.set(username, u); saveAccounts();
    return json(res, 200, { token: issueToken(username), username, name, supportId: u.supportId });
  }

  if (action === 'login') {
    const username = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');
    const u = users.get(username);
    if (!u) return json(res, 401, { error: 'Identifiant ou mot de passe incorrect.' });
    if (!constantEq(hashPassword(password, u.salt), u.hash)) return json(res, 401, { error: 'Identifiant ou mot de passe incorrect.' });
    return json(res, 200, { token: issueToken(username), username, name: u.name, supportId: u.supportId });
  }

  if (action === 'logout') {
    if (body.token && tokens.has(body.token)) { tokens.delete(body.token); saveAccounts(); }
    return json(res, 200, { ok: true });
  }

  if (action === 'me') {
    const s = body.token && tokens.get(body.token);
    if (!s) return json(res, 401, { error: 'Session expirée ou invalide.' });
    const u = users.get(s.username);
    if (!u) return json(res, 401, { error: 'Compte introuvable.' });
    return json(res, 200, { username: u.username, name: u.name, supportId: u.supportId });
  }

  return json(res, 400, { error: 'Action inconnue' });
}

/* ===== Serveur ===== */
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const route = url.pathname.replace(/\/+$/, '') || '/';

    if (req.method === 'OPTIONS') return json(res, 200, { ok: true });

    if (route === '/' || route === '/health') {
      return json(res, 200, {
        service: 'Mon Cycle — comptes & collecte',
        users: users.size, devices: devices.size,
        adminKeyConfigured: !!ADMIN_KEY,
        time: new Date().toISOString()
      });
    }

    if (route === '/accounts' || route === '/.netlify/functions/accounts') {
      if (req.method !== 'POST') return json(res, 405, { error: 'Méthode non autorisée' });
      return await handleAccounts(req, res);
    }

    if (route === '/devices' || route === '/.netlify/functions/devices') {
      if (req.method === 'POST') {
        let body;
        try { body = JSON.parse(await readBody(req)); } catch (e) { return json(res, 400, { error: 'JSON invalide' }); }
        if (!body || body.type !== 'mon-cycle-device-report' || !body.deviceId) return json(res, 400, { error: 'Rapport d\'appareil invalide' });
        devices.set(body.deviceId, { ...body, serverReceivedAt: new Date().toISOString() });
        saveDevices();
        return json(res, 200, { ok: true, deviceId: body.deviceId, total: devices.size });
      }

      if (!ADMIN_KEY) return json(res, 503, { error: 'ADMIN_KEY non configuree sur le serveur (Render > Environment > Environment Variables)' });
      if (!constantEq(adminKeyOf(req, url), ADMIN_KEY)) return json(res, 401, { error: 'Cle admin invalide' });

      if (req.method === 'DELETE') {
        const id = url.searchParams.get('deviceId');
        if (!id) return json(res, 400, { error: 'deviceId requis' });
        devices.delete(id); saveDevices();
        return json(res, 200, { ok: true, total: devices.size });
      }
      const list = [...devices.values()].sort((a, b) => String(b.lastSeen || '').localeCompare(String(a.lastSeen || '')));
      return json(res, 200, { devices: list, count: list.length });
    }

    if (route === '/users') {
      if (!ADMIN_KEY) return json(res, 503, { error: 'ADMIN_KEY non configuree sur le serveur' });
      if (!constantEq(adminKeyOf(req, url), ADMIN_KEY)) return json(res, 401, { error: 'Cle admin invalide' });
      if (req.method === 'DELETE') {
        const un = String(url.searchParams.get('username') || '').toLowerCase();
        if (!un) return json(res, 400, { error: 'username requis' });
        if (!users.has(un)) return json(res, 404, { error: 'Compte introuvable' });
        users.delete(un);
        for (const [t, s] of [...tokens]) if (s.username === un) tokens.delete(t);
        saveAccounts();
        return json(res, 200, { ok: true, total: users.size });
      }
      const list = [...users.values()].map(publicUser).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      return json(res, 200, { users: list, count: list.length });
    }

    json(res, 404, { error: 'Route inconnue' });
  } catch (e) {
    try { json(res, 500, { error: 'Erreur serveur : ' + (e.message || 'inconnue') }); } catch (x) {}
  }
});

server.listen(PORT, () => console.log(`Mon Cycle (comptes & collecte) : écoute sur le port ${PORT}`));
