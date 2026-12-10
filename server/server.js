/*
 * Mon Cycle — serveur de collecte des rapports d'appareils
 * Hébergement : Render (Web Service) ou tout hébergeur Node.
 * Zéro dépendance : Node seul suffit.
 *
 * Démarrage local :  ADMIN_KEY=ma-cle PORT=8080 node server.js
 * Sur Render :       variable d'environnement ADMIN_KEY + Start command `node server.js`
 *
 * API :
 *   POST /devices                  — enregistre un rapport d'appareil (public, appelé par l'application)
 *   GET  /devices?key=CLE          — liste tous les appareils (protégé)
 *   DELETE /devices?deviceId=X&key=CLE — supprime un appareil (protégé)
 *   GET /                          — état du service
 *
 * Stockage : mémoire + fichier /tmp/mon-cycle-devices.json (effacé au redéploiement sur
 * l'hébergement gratuit de Render). Les appareils se ré-inscrivent d'eux-mêmes toutes les
 * 12 heures : le registre se reconstitue automatiquement.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 8080;
const ADMIN_KEY = process.env.ADMIN_KEY || '';
const SAVE_FILE = '/tmp/mon-cycle-devices.json';

const devices = new Map();
try {
  for (const d of JSON.parse(fs.readFileSync(SAVE_FILE, 'utf8') || '[]')) {
    if (d && d.deviceId) devices.set(d.deviceId, d);
  }
} catch (e) {}

function save() {
  try { fs.writeFileSync(SAVE_FILE, JSON.stringify([...devices.values()])); } catch (e) {}
}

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

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const route = url.pathname.replace(/\/+$/, '') || '/';

  if (req.method === 'OPTIONS') return json(res, 200, { ok: true });

  if (route === '/' || route === '/health') {
    return json(res, 200, {
      service: 'Mon Cycle — collecte des appareils',
      devices: devices.size,
      adminKeyConfigured: !!ADMIN_KEY,
      time: new Date().toISOString()
    });
  }

  if (route === '/devices' || route === '/.netlify/functions/devices') {
    if (req.method === 'POST') {
      let body;
      try { body = JSON.parse(await readBody(req)); } catch (e) { return json(res, 400, { error: 'JSON invalide' }); }
      if (!body || body.type !== 'mon-cycle-device-report' || !body.deviceId) {
        return json(res, 400, { error: 'Rapport d\'appareil invalide' });
      }
      devices.set(body.deviceId, { ...body, serverReceivedAt: new Date().toISOString() });
      save();
      return json(res, 200, { ok: true, deviceId: body.deviceId, total: devices.size });
    }

    const key = url.searchParams.get('key') || req.headers['x-admin-key'] || '';
    if (!ADMIN_KEY) return json(res, 503, { error: 'ADMIN_KEY non configuree sur le serveur (Render > Environment > Environment Variables)' });
    if (key !== ADMIN_KEY) return json(res, 401, { error: 'Cle admin invalide' });

    if (req.method === 'DELETE') {
      const id = url.searchParams.get('deviceId');
      if (!id) return json(res, 400, { error: 'deviceId requis' });
      devices.delete(id);
      save();
      return json(res, 200, { ok: true, total: devices.size });
    }

    const list = [...devices.values()].sort((a, b) => String(b.lastSeen || '').localeCompare(String(a.lastSeen || '')));
    return json(res, 200, { devices: list, count: list.length });
  }

  json(res, 404, { error: 'Route inconnue' });
});

server.listen(PORT, () => console.log(`Mon Cycle collecte : écoute sur le port ${PORT}`));
