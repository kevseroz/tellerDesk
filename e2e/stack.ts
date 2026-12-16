import { execFileSync } from 'node:child_process';
import path from 'node:path';

// Where the browser tests run.
//
// By default: their own Docker Compose stack (database + API + web UI), under a separate
// project name and on other ports, so it never touches the stack you develop with.
// Each run starts with an empty database and deletes it at the end.
//
// With E2E_BASE_URL set (e.g. E2E_BASE_URL=http://localhost:3000): an app that is
// already running. Nothing is started or stopped. It needs the demo staff users (seed).

const PROJECT = 'tellerdesk-e2e';
const API_PORT = process.env.E2E_API_PORT ?? '3100';
const DB_PORT = process.env.E2E_DB_PORT ?? '5440';

export const usesOwnStack = !process.env.E2E_BASE_URL;
export const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${API_PORT}`;

// docker compose -p tellerdesk-e2e <args>, from the folder with docker-compose.yml.
export function compose(...args: string[]) {
  execFileSync('docker', ['compose', '-p', PROJECT, ...args], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, API_PORT, DB_PORT },
    stdio: 'inherit',
  });
}
