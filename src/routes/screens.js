'use strict';
const express = require('express');
const router = express.Router();
const store = require('../engine/store');
const { requireAuth } = require('../middleware/authenticate');
const { STATE_NAMES } = require('../engine/simulator');

const SCREENS = ['global-params', 'well-data', 'global-menu', 'events', 'trends'];

router.get('/:name', requireAuth, (req, res) => {
  const name = req.params.name;
  if (!SCREENS.includes(name)) return res.redirect('/screen/global-params');
  const { state, events } = store.getSnapshot();

  const commonVars = {
    title: `DE-4000 — ${name.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase())}`,
    screen: name,
    state,
    events,
    user: req.session.user,
    flash: res.locals.flash,
    STATE_NAMES,
  };

  if (name === 'global-menu') {
    const section = req.query.section || 'alarms';
    const validSections = ['alarms', 'dashboard', 'network', 'loops', 'values', 'ds-outputs',
      'control', 'lube-no-flow', 'trends', 'events', 'global', 'start-up', 'channels'];
    commonVars.section = validSections.includes(section) ? section : 'alarms';
    commonVars.config = store.config;
  }

  res.render(name, commonVars);
});

module.exports = router;
