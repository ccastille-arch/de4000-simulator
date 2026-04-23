'use strict';
require('dotenv').config();
const express = require('express');
const session = require('express-session');
const path = require('path');
const rateLimit = require('express-rate-limit');
const { createServer } = require('http');
const { Server: SocketIO } = require('socket.io');

const store = require('./engine/store');
const { parseAwiRegisters } = require('./parsers/awiParser');

const app = express();
const server = createServer(app);
const io = new SocketIO(server);
const PORT = process.env.PORT || 3000;

// ── View engine ──────────────────────────────────────────────────────────
app.set('trust proxy', 1);
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '../views'));

// ── Static assets ─────────────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, '../public')));

// ── Body parsing ──────────────────────────────────────────────────────────
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// ── Session ───────────────────────────────────────────────────────────────
app.use(session({
  secret: process.env.SESSION_SECRET || 'de4000-dev-secret-please-change',
  resave: false,
  saveUninitialized: false,
  rolling: true,
  name: 'de4k.sid',
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 8 * 60 * 60 * 1000,
  },
}));

// ── Flash locals ──────────────────────────────────────────────────────────
app.use((req, res, next) => {
  res.locals.flash = req.session.flash || {};
  delete req.session.flash;
  next();
});

// ── SSO JWT auto-login ────────────────────────────────────────────────────
app.use((req, res, next) => {
  const token = req.query.sso_token;
  if (!token || req.session?.user) return next();
  try {
    const jwt = require('jsonwebtoken');
    const secret = process.env.SSO_JWT_SECRET || process.env.SESSION_SECRET || 'dev';
    const payload = jwt.verify(token, secret);
    req.session.user = { id: payload.sub, name: payload.name || payload.email, email: payload.email, role: payload.role || 'viewer' };
    const clean = req.path + (Object.keys(req.query).filter(k => k !== 'sso_token').length
      ? '?' + new URLSearchParams(Object.fromEntries(Object.entries(req.query).filter(([k]) => k !== 'sso_token'))).toString()
      : '');
    return req.session.save(() => res.redirect(clean || '/'));
  } catch (_) { return next(); }
});

// ── Security headers ──────────────────────────────────────────────────────
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://cdn.socket.io https://cdnjs.cloudflare.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com",
    "font-src 'self' https://fonts.gstatic.com https://cdnjs.cloudflare.com",
    "img-src 'self' data:",
    "connect-src 'self' ws: wss:",
  ].join('; '));
  next();
});

// ── Rate limiting ─────────────────────────────────────────────────────────
app.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 1000, standardHeaders: true, legacyHeaders: false }));
app.use('/admin', rateLimit({ windowMs: 15 * 60 * 1000, max: 100 }));

// ── Routes ────────────────────────────────────────────────────────────────
const indexRouter      = require('./routes/index');
const screensRouter    = require('./routes/screens');
const adminRouter      = require('./routes/admin');
const comparisonRouter = require('./routes/comparison');
const apiRouter        = require('./routes/api');

app.use('/',        indexRouter);
app.use('/screen',  screensRouter);
app.use('/admin',   adminRouter);
app.use('/compare', comparisonRouter);
app.use('/api',     apiRouter);

// ── Error handlers ────────────────────────────────────────────────────────
const { notFound, serverError } = require('./middleware/errors');
app.use(notFound);
app.use(serverError);

// ── Socket.io — main namespace ────────────────────────────────────────────
io.on('connection', socket => {
  socket.emit('tick', store.getSnapshot());

  socket.on('cmd:start',  () => store.start());
  socket.on('cmd:stop',   () => store.stop());
  socket.on('cmd:reset',  () => { store.reset(); io.emit('tick', store.getSnapshot()); });

  socket.on('cmd:wh:manual', ({ id, choke }) => {
    const wh = store.state.wellheads.find(w => w.id === Number(id));
    if (wh) { wh.manAuto = 1; wh.choke = Math.max(0, Math.min(100, parseFloat(choke) || wh.choke)); }
  });
  socket.on('cmd:wh:auto', ({ id }) => {
    const wh = store.state.wellheads.find(w => w.id === Number(id));
    if (wh) wh.manAuto = 0;
  });
  socket.on('cmd:wh:start', ({ id }) => {
    const wh = store.state.wellheads.find(w => w.id === Number(id));
    if (wh && wh.status !== 'comms_fault') { wh.status = 'online'; wh.enabled = true; }
  });
  socket.on('cmd:wh:stop', ({ id }) => {
    const wh = store.state.wellheads.find(w => w.id === Number(id));
    if (wh) { wh.status = 'offline'; wh.enabled = false; }
  });
});

store.on('tick', (state, events) => io.emit('tick', { state, events: events.slice(0, 50) }));

// ── Comparison Socket.io namespaces ───────────────────────────────────────
const nsA = io.of('/compare/a');
const nsB = io.of('/compare/b');

nsA.on('connection', socket => {
  const slotA = comparisonRouter.slots.A;
  if (slotA) socket.emit('tick', slotA.getSnapshot());
});
nsB.on('connection', socket => {
  const slotB = comparisonRouter.slots.B;
  if (slotB) socket.emit('tick', slotB.getSnapshot());
});

// Wire comparison slot ticks after a short delay (slots created on first upload)
setInterval(() => {
  const { A, B } = comparisonRouter.slots;
  if (A) A.removeAllListeners('tick-ns');
  if (B) B.removeAllListeners('tick-ns');
  if (A && !A._nsWired) {
    A._nsWired = true;
    A.on('tick', (state, events) => nsA.emit('tick', { state, events: events.slice(0, 50) }));
  }
  if (B && !B._nsWired) {
    B._nsWired = true;
    B.on('tick', (state, events) => nsB.emit('tick', { state, events: events.slice(0, 50) }));
  }
}, 3000);

// ── Load AWI registers at startup (best-effort) ───────────────────────────
try {
  store.registers = parseAwiRegisters();
  console.log(`[Startup] AWI registers loaded: ${store.registers.length} entries`);
} catch (_) {
  console.log('[Startup] AWI registers not loaded (file not found)');
}

// ── Start simulation ──────────────────────────────────────────────────────
store.start(2000);
console.log('[Startup] Simulation started');

// ── Listen ────────────────────────────────────────────────────────────────
server.listen(PORT, () => {
  console.log(`[DE-4000 Simulator] Running on http://localhost:${PORT}`);
});
