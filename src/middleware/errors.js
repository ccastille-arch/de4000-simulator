'use strict';

function notFound(req, res) {
  res.status(404).render('error', { title: '404 Not Found', message: `Page not found: ${req.path}`, user: req.session?.user });
}

function serverError(err, req, res, next) {
  console.error('[Error]', err);
  res.status(500).render('error', { title: 'Server Error', message: err.message || 'Internal server error', user: req.session?.user });
}

module.exports = { notFound, serverError };
