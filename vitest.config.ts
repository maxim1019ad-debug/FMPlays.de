import {defineConfig} from 'vitest/config';

// Nur die Tests von Europa-Krone laufen über Vitest (die übrigen Tests im Projekt nutzen node --test).
export default defineConfig({
  test: {
    include: [
      'src/europa/tests/**/*.spec.ts',
      'src/europa/mp/tests/**/*.spec.ts',
      'src/europa/tutorial/**/*.spec.ts',
    ],
    environment: 'node',
  },
});
