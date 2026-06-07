import { defineConfig } from 'tsup';

export default defineConfig({
  entry: [
    'src/index.ts',
    'src/setup.ts',
    'src/cli/check-garmin.ts',
    'src/cli/export-history.ts',
    'src/cli/export-week.ts',
    'src/cli/generate-visual-report.ts',
    'src/cli/generate-week-technical-report.ts',
    'src/cli/summarize-report.ts',
  ],
  format: ['esm'],
  target: 'node20',
  outDir: 'build',
  clean: true,
  banner: { js: '#!/usr/bin/env node' },
});
