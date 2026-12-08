import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import SwaggerParser from '@apidevtools/swagger-parser';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { OPENAPI_PATH } from '../../src/api-docs';

// The documentation is written by hand, so it can drift away from the code.
// These tests fail as soon as a route is added, removed or renamed without
// updating docs/openapi.yaml (or the other way round).

const SRC = path.join(__dirname, '..', '..', 'src');

// Finds router.get('/accounts/:id', ...) and app.get('/health', ...) in the source code.
const ROUTE = /\b(?:router|app)\.(get|post|put|patch|delete)\(\s*'([^']+)'/g;

function routesIn(file: string, prefix: string): string[] {
  const code = readFileSync(file, 'utf8');
  return [...code.matchAll(ROUTE)].map(([, method, routePath]) => {
    // Express writes ":id", OpenAPI writes "{id}".
    const openApiPath = (prefix + routePath).replace(/:(\w+)/g, '{$1}');
    return `${method.toUpperCase()} ${openApiPath}`;
  });
}

// Every route of the app: the module routers are mounted under /api, /health is on the app.
function routesInCode(): string[] {
  const modules = path.join(SRC, 'modules');
  const routeFiles = readdirSync(modules).flatMap((module) =>
    readdirSync(path.join(modules, module))
      .filter((file) => file.endsWith('.routes.ts'))
      .map((file) => path.join(modules, module, file)),
  );
  return [
    ...routesIn(path.join(SRC, 'app.ts'), ''),
    ...routeFiles.flatMap((file) => routesIn(file, '/api')),
  ].sort();
}

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'];

function routesInSpec(): string[] {
  const spec = parse(readFileSync(OPENAPI_PATH, 'utf8'));
  return Object.entries(spec.paths as Record<string, Record<string, unknown>>)
    .flatMap(([specPath, operations]) =>
      Object.keys(operations)
        .filter((key) => HTTP_METHODS.includes(key))
        .map((method) => `${method.toUpperCase()} ${specPath}`),
    )
    .sort();
}

describe('docs/openapi.yaml', () => {
  it('is a valid OpenAPI document (every $ref points to something that exists)', async () => {
    await expect(SwaggerParser.validate(OPENAPI_PATH)).resolves.toBeDefined();
  });

  it('documents exactly the routes that exist in the code', () => {
    const inCode = routesInCode();

    expect(inCode.length).toBeGreaterThan(15); // the scan really found the routes
    expect(routesInSpec()).toEqual(inCode);
  });
});
