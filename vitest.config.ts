import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    env: { TWIGGY_SIMULATION_TIME: '20:00' },
    testTimeout: 20000,
    hookTimeout: 30000,
  },
});
