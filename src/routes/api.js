'use strict';
const express = require('express');
const router = express.Router();
const store = require('../engine/store');
const { requireAuth } = require('../middleware/authenticate');

router.get('/health', (req, res) => res.json({ ok: true, ts: new Date().toISOString() }));

router.get('/state', requireAuth, (req, res) => res.json(store.getSnapshot()));

router.get('/registers', requireAuth, (req, res) => res.json(store.registers || []));

router.get('/running', requireAuth, (req, res) => {
  res.json({ running: store.isRunning() });
});

module.exports = router;
