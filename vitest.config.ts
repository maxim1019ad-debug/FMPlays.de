import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/vollgas/**/*.test.ts'],
    environment: 'node',
  },
});
