import { readFileSync } from 'node:fs';
import path from 'node:path';
import express, { Router } from 'express';

// Serves the built React app (web/dist) from the same address as the API, so the
// browser needs no CORS and one container runs everything.
export function webApp(dir: string): Router {
  // Read once at start-up. If WEB_DIR is wrong, the app does not start (like apiDocs).
  const indexHtml = readFileSync(path.join(dir, 'index.html'), 'utf8');
  const router = Router();

  // Vite puts a hash of the content in every file name under /assets (index-B83O77-1.js).
  // A new build means new names, so the browser may keep these files for a year.
  router.use(
    '/assets',
    express.static(path.join(dir, 'assets'), { immutable: true, maxAge: '1y' }),
  );
  // Other files at the top of web/dist (favicon.svg ...). No index page here: the
  // fallback below sends it.
  router.use(express.static(dir, { index: false }));

  // The UI has its own routes (/customers/42, /reports). Opening or reloading one of them
  // asks the server for that path, so every page address gets index.html and React Router
  // takes over. Not for /api (an unknown API route stays a JSON 404) and not for paths
  // with a file extension (a missing /logo.png must not come back as an HTML page).
  router.get(/.*/, (req, res, next) => {
    const isApi = req.path === '/api' || req.path.startsWith('/api/');
    if (isApi || path.extname(req.path) !== '') return next();
    // no-cache: the browser asks again every time, so a new deploy shows up at once.
    res.set('Cache-Control', 'no-cache').type('html').send(indexHtml);
  });

  return router;
}
