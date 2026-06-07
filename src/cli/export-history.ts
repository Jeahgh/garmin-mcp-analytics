import path from 'node:path';
import { GarminClient } from '../client';
import { booleanOption, numberOption, parseArgs, stringOption } from '../local/cli';
import { getGarminCredentials } from '../local/env';
import { projectPath, writeJson, writeText } from '../local/files';
import {
  buildHistorySummary,
  filterActivitiesByDate,
  normalizeActivities,
  renderHistoryMarkdown,
} from '../local/activity-metrics';

async function main(): Promise<void> {
  const { options } = parseArgs();
  const { email, password } = getGarminCredentials();
  const client = new GarminClient(email, password);

  const pageSize = clamp(numberOption(options, 'page-size', 100), 1, 100);
  const maxActivities = numberOption(options, 'max-activities', 0);
  const since = stringOption(options, 'since');
  const until = stringOption(options, 'until');
  const activityType = stringOption(options, 'activity-type');
  const outDir = stringOption(options, 'out-dir', 'data')!;
  const rawActivities: unknown[] = [];

  let start = 0;
  while (true) {
    console.error(`Fetching Garmin activities ${start}-${start + pageSize - 1}...`);
    const page = await client.getActivities(start, pageSize, activityType);
    if (!Array.isArray(page) || page.length === 0) break;

    rawActivities.push(...page);
    if (maxActivities > 0 && rawActivities.length >= maxActivities) {
      rawActivities.length = maxActivities;
      break;
    }
    if (page.length < pageSize) break;

    start += pageSize;
  }

  const normalized = filterActivitiesByDate(normalizeActivities(rawActivities), since, until);
  const includedIndexes = new Set(normalized.map((activity) => activity.rawIndex));
  const rawFiltered = rawActivities.filter((_, index) => includedIndexes.has(index));
  const summary = buildHistorySummary(normalized);

  const rawDir = projectPath(outDir, 'raw', 'history');
  const processedDir = projectPath(outDir, 'processed');
  const reportDir = projectPath('reports');

  const metadata = {
    exportedAt: new Date().toISOString(),
    filters: { since, until, activityType, pageSize, maxActivities: maxActivities || undefined },
    rawActivities: rawFiltered.length,
    normalizedActivities: normalized.length,
  };

  const rawFile = path.join(rawDir, 'activities.json');
  const metadataFile = path.join(rawDir, 'metadata.json');
  const summaryFile = path.join(processedDir, 'history-summary.json');
  const markdownFile = path.join(reportDir, 'history-overview.md');

  await writeJson(rawFile, rawFiltered);
  await writeJson(metadataFile, metadata);
  await writeJson(summaryFile, summary);
  await writeText(markdownFile, renderHistoryMarkdown(summary));

  const output = { metadataFile, rawFile, summaryFile, markdownFile };
  console.log(JSON.stringify(output, null, 2));

  if (booleanOption(options, 'ai-next')) {
    console.error('Run npm run summarize -- --input data/processed/history-summary.json --kind history');
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
