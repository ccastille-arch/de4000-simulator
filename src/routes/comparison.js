'use strict';
const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { SimStore } = require('../engine/store');
const { parseFuxaConfig } = require('../parsers/fuxaParser');
const { parseDe4kConfig } = require('../parsers/de4kParser');
const { requireAdmin } = require('../middleware/authenticate');

const upload = multer({
  dest: path.join(__dirname, '../../data/uploads/'),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter(req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(['.json', '.xlsx'].includes(ext) ? null : new Error('Only .json files'), true);
  },
});

// Two independent sim stores for comparison
const slots = { A: null, B: null };

function getOrCreateSlot(name) {
  if (!slots[name]) {
    slots[name] = new SimStore();
    slots[name].start(2000);
  }
  return slots[name];
}

// Expose slots to server.js for Socket.io namespace wiring
router.slots = slots;

router.get('/', requireAdmin, (req, res) => {
  res.render('comparison', {
    title: 'DE-4000 Comparison Mode',
    screen: 'comparison',
    user: req.session.user,
    flash: res.locals.flash,
    slotALoaded: !!slots.A?.config,
    slotBLoaded: !!slots.B?.config,
  });
});

router.post('/upload', requireAdmin, upload.fields([
  { name: 'fuxa_json', maxCount: 1 },
  { name: 'de4k_json', maxCount: 1 },
]), (req, res) => {
  const slot = req.body.slot === 'B' ? 'B' : 'A';
  const simStore = getOrCreateSlot(slot);
  const messages = [];

  try {
    let fuxaParsed = null;
    let de4kParsed = null;

    if (req.files?.fuxa_json?.[0]) {
      const content = fs.readFileSync(req.files.fuxa_json[0].path, 'utf8');
      fuxaParsed = parseFuxaConfig(content);
      messages.push(`Slot ${slot}: FUXA loaded`);
    }
    if (req.files?.de4k_json?.[0]) {
      const content = fs.readFileSync(req.files.de4k_json[0].path, 'utf8');
      de4kParsed = parseDe4kConfig(content);
      messages.push(`Slot ${slot}: DE4K loaded`);
    }

    if (fuxaParsed || de4kParsed) simStore.loadConfig(fuxaParsed, de4kParsed);
    if (!simStore.isRunning()) simStore.start(2000);

    req.session.flash = { type: 'success', msg: messages.join(' | ') };
  } catch (err) {
    req.session.flash = { type: 'error', msg: `Slot ${slot} error: ${err.message}` };
  }

  res.redirect('/compare');
});

module.exports = router;
