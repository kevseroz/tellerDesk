import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config/load-config';

const validEnv = {
  DATABASE_URL: 'postgres://yui:yui@localhost:5432/yui',
  API_KEY: 'a-long-enough-api-key',
};

describe('loadConfig', () => {
  it('applies defaults for optional variables', () => {
    const config = loadConfig(validEnv);

    expect(config).toEqual({
      env: 'development',
      port: 3000,
      databaseUrl: 'postgres://yui:yui@localhost:5432/yui',
      apiKey: 'a-long-enough-api-key',
      logLevel: 'info',
    });
  });

  it('converts PORT from string to number', () => {
    const config = loadConfig({ ...validEnv, PORT: '8080' });

    expect(config.port).toBe(8080);
  });

  it('fails when DATABASE_URL is missing', () => {
    expect(() => loadConfig({ API_KEY: validEnv.API_KEY })).toThrow(/DATABASE_URL/);
  });

  it('fails when DATABASE_URL is not a postgres url', () => {
    expect(() => loadConfig({ ...validEnv, DATABASE_URL: 'mysql://localhost/db' })).toThrow(
      /DATABASE_URL/,
    );
  });

  it('fails when API_KEY is too short', () => {
    expect(() => loadConfig({ ...validEnv, API_KEY: 'short' })).toThrow(/API_KEY/);
  });

  it('fails when NODE_ENV has an unknown value', () => {
    expect(() => loadConfig({ ...validEnv, NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
  });
});
