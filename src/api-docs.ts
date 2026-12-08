import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import swaggerUi from 'swagger-ui-express';
import { parse } from 'yaml';

// docs/openapi.yaml is the API documentation, written by hand.
// tests/unit/openapi.test.ts checks that it is valid and lists exactly the routes in the code.
//
// This file is in src/ (npm run dev) or dist/ (npm start): both are one folder below
// the project root, so the same path works for both.
export const OPENAPI_PATH = path.join(__dirname, '..', 'docs', 'openapi.yaml');

// Public, no API key: GET /docs (Swagger UI) and GET /openapi.json (the raw spec).
export function apiDocs(): Router {
  // Read once at start-up. If the file is missing or broken, the app does not start.
  const spec = parse(readFileSync(OPENAPI_PATH, 'utf8'));
  const router = Router();

  router.get('/openapi.json', (_req, res) => {
    res.json(spec);
  });
  // persistAuthorization: the API key typed into "Authorize" survives a page reload.
  router.use(
    '/docs',
    swaggerUi.serve,
    swaggerUi.setup(spec, { swaggerOptions: { persistAuthorization: true } }),
  );

  return router;
}
