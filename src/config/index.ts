import dotenv from 'dotenv';
import { loadConfig } from './load-config';

// Reads .env into process.env. Variables that are already set (e.g. by Docker) win.
dotenv.config({ quiet: true });

// Runs once, when the app starts. A missing or invalid variable throws here,
// so the app stops immediately with a clear message.
export const config = loadConfig(process.env);

export type { Config } from './load-config';
