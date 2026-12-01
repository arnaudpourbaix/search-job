import { afterEach, describe, expect, it, vi } from 'vitest';
import { EnvironmentController } from './environment.controller.js';

describe('EnvironmentController', () => {
  const controller = new EnvironmentController();

  afterEach(() => vi.unstubAllEnvs());

  it('reveals nothing in production', () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv('NEON_BRANCH', 'main');
    expect(controller.get()).toEqual({ production: true });
  });

  it('reports the dev branch locally', () => {
    vi.stubEnv('VERCEL_ENV', undefined);
    vi.stubEnv('NEON_BRANCH', 'dev');
    expect(controller.get()).toEqual({
      production: false,
      database: 'dev',
      prodDatabase: false,
    });
  });

  it('flags the production database used locally', () => {
    vi.stubEnv('VERCEL_ENV', undefined);
    vi.stubEnv('NEON_BRANCH', 'main');
    expect(controller.get()).toEqual({
      production: false,
      database: 'main',
      prodDatabase: true,
    });
  });
});
