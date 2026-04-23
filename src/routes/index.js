'use strict';
const express = require('express');
const router = express.Router();

router.get('/', (req, res) => res.redirect('/screen/global-params'));

router.get('/login', (req, res) => {
  if (req.session?.user) return res.redirect('/');
  res.render('login', { title: 'DE-4000 Login', flash: res.locals.flash });
});

router.post('/login', (req, res) => {
  const { password } = req.body;
  const adminPwd = process.env.ADMIN_PASSWORD || '44420';
  if (password === adminPwd) {
    req.session.user = { id: 'admin', name: 'Admin', role: 'admin' };
    return req.session.save(() => res.redirect(req.session.returnTo || '/'));
  }
  // Demo mode — any non-empty password gets viewer access
  if (password && password.length >= 1) {
    req.session.user = { id: 'viewer', name: 'Viewer', role: 'viewer' };
    return req.session.save(() => res.redirect(req.session.returnTo || '/'));
  }
  req.session.flash = { type: 'error', msg: 'Invalid password.' };
  res.redirect('/login');
});

router.get('/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/login'));
});

module.exports = router;
