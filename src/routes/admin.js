'use strict';
const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const store = require('../engine/store');
const { parseFuxaConfig } = require('../parsers/fuxaParser');
const { parseDe4kConfig } = require('../parsers/de4kParser');
const { parseAwiRegisters } = require('../parsers/awiParser');
const { requireAdmin } = require('../middleware/authenticate');

const upload = multer({
  dest: path.join(__dirname, '../../data/uploads/'),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter(req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    const ok = ['.json', '.xlsx', '.xls'].includes(ext);
    cb(ok ? null : new Error('Only .json and .xlsx files allowed'), ok);
  },
});

router.get('/', requireAdmin, (req, res) => {
  const { state } = store.getSnapshot();
  res.render('admin', {
    title: 'DE-4000 Admin',
    screen: 'admin',
    user: req.session.user,
    flash: res.locals.flash,
    state,
    configLoaded: !!store.config,
    config: store.config,
    registerCount: (store.registers || []).length,
  });
});

router.post('/upload', requireAdmin, upload.fields([
  { name: 'fuxa_json', maxCount: 1 },
  { name: 'de4k_json', maxCount: 1 },
  { name: 'awi_xlsx', maxCount: 1 },
]), (req, res) => {
  let fuxaParsed = null;
  let de4kParsed = null;
  const messages = [];

  try {
    if (req.files?.fuxa_json?.[0]) {
      const content = fs.readFileSync(req.files.fuxa_json[0].path, 'utf8');
      fuxaParsed = parseFuxaConfig(content);
      messages.push(`FUXA JSON loaded: ${fuxaParsed.wellheads.length} wellheads, ${Object.keys(fuxaParsed.rawTags).length} tags`);
    }
    if (req.files?.de4k_json?.[0]) {
      const content = fs.readFileSync(req.files.de4k_json[0].path, 'utf8');
      de4kParsed = parseDe4kConfig(content);
      messages.push(`DE4K JSON loaded: ${de4kParsed.params.pids.length} PIDs, PID1 Min=${de4kParsed.params.wellheadPidMin[0]}%`);
    }
    if (req.files?.awi_xlsx?.[0]) {
      const registers = parseAwiRegisters(req.files.awi_xlsx[0].path);
      store.registers = registers;
      messages.push(`AWI Registers loaded: ${registers.length} registers`);
    }

    if (fuxaParsed || de4kParsed) {
      store.loadConfig(fuxaParsed, de4kParsed);
    }

    req.session.flash = { type: 'success', msg: messages.join(' | ') || 'No files uploaded.' };
  } catch (err) {
    req.session.flash = { type: 'error', msg: `Parse error: ${err.message}` };
  }

  res.redirect('/admin');
});

router.post('/reset', requireAdmin, (req, res) => {
  store.config = null;
  store.reset();
  req.session.flash = { type: 'success', msg: 'Simulation reset to defaults.' };
  res.redirect('/admin');
});

module.exports = router;
