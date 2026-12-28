import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config/load-config';

const validEnv = {
  DATABASE_URL: 'postgres://tellerdesk:tellerdesk@localhost:5432/tellerdesk',
};

describe('loadConfig', () => {
  it('applies defaults for optional variables', () => {
    const config = loadConfig(validEnv);

    expect(config).toEqual({
      env: 'development',
      port: 3000,
      databaseUrl: 'postgres://tellerdesk:tellerdesk@localhost:5432/tellerdesk',
      cookieSecure: true,
      pendingTimeoutMinutes: 5,
      demoMode: false,
      writeRateLimitPerMinute: 60,
      trustProxy: 0,
      logLevel: 'info',
    });
  });

  it('is the public demo only when DEMO_MODE says so', () => {
    expect(loadConfig({ ...validEnv, DEMO_MODE: 'true' }).demoMode).toBe(true);
    expect(loadConfig({ ...validEnv, DEMO_MODE: 'false' }).demoMode).toBe(false);
    expect(() => loadConfig({ ...validEnv, DEMO_MODE: 'maybe' })).toThrow(/DEMO_MODE/);
  });

  it('reads the limit on changes and the number of proxies, 0 turning them off', () => {
    const config = loadConfig({ ...validEnv, WRITE_RATE_LIMIT_PER_MINUTE: '0', TRUST_PROXY: '1' });

    expect(config.writeRateLimitPerMinute).toBe(0);
    expect(config.trustProxy).toBe(1);
    expect(() => loadConfig({ ...validEnv, WRITE_RATE_LIMIT_PER_MINUTE: '-1' })).toThrow(
      /WRITE_RATE_LIMIT_PER_MINUTE/,
    );
  });

  it('converts PORT from string to number', () => {
    const config = loadConfig({ ...validEnv, PORT: '8080' });

    expect(config.port).toBe(8080);
  });

  it('fails when DATABASE_URL is missing', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  });

  it('fails when DATABASE_URL is not a postgres url', () => {
    expect(() => loadConfig({ ...validEnv, DATABASE_URL: 'mysql://localhost/db' })).toThrow(
      /DATABASE_URL/,
    );
  });

  it('sends the session cookie over HTTPS only, unless COOKIE_SECURE=false', () => {
    expect(loadConfig(validEnv).cookieSecure).toBe(true);
    expect(loadConfig({ ...validEnv, COOKIE_SECURE: 'false' }).cookieSecure).toBe(false);
  });

  it('fails when COOKIE_SECURE is not a yes/no value', () => {
    expect(() => loadConfig({ ...validEnv, COOKIE_SECURE: 'maybe' })).toThrow(/COOKIE_SECURE/);
  });

  it('cancels stuck PENDING money requests after 5 minutes, unless told otherwise', () => {
    expect(loadConfig(validEnv).pendingTimeoutMinutes).toBe(5);
    expect(loadConfig({ ...validEnv, PENDING_TIMEOUT_MINUTES: '15' }).pendingTimeoutMinutes).toBe(
      15,
    );
  });

  it('fails when PENDING_TIMEOUT_MINUTES is below 1 minute', () => {
    expect(() => loadConfig({ ...validEnv, PENDING_TIMEOUT_MINUTES: '0' })).toThrow(
      /PENDING_TIMEOUT_MINUTES/,
    );
  });

  it('serves no web UI unless WEB_DIR is set', () => {
    expect(loadConfig(validEnv).webDir).toBeUndefined();
    expect(loadConfig({ ...validEnv, WEB_DIR: '/app/public' }).webDir).toBe('/app/public');
  });

  it('fails when NODE_ENV has an unknown value', () => {
    expect(() => loadConfig({ ...validEnv, NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
  });
});
