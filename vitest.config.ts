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
    // Der Sim-Test rechnet drei Durchlaeufe a 100 Tage; daneben brauchen auch die
    // 47-Laender-Tests im Tutorial etwas Luft, damit sie nicht ins 5-s-Limit laufen.
    testTimeout: 20_000,
  },
});
