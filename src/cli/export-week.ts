import path from 'node:path';
import { GarminClient } from '../client';
import { parseArgs, stringOption } from '../local/cli';
import { dateRange, resolveWeekRange } from '../local/date-utils';
import { getGarminCredentials } from '../local/env';
import { projectPath, writeJson, writeText } from '../local/files';
import {
  buildWeekSummary,
  normalizeActivities,
  renderWeekMarkdown,
  type DailySnapshot,
} from '../local/activity-metrics';

type SafeResult = {
  data: unknown;
  error?: string;
};

type DetailedActivity = {
  activityId: number;
  label: string;
  summary: unknown;
  details: SafeResult;
  splits: SafeResult;
  heartRateZones: SafeResult;
  weather: SafeResult;
  gear: SafeResult;
  typedSplits: SafeResult;
  splitSummaries: SafeResult;
  powerZones: SafeResult;
};

async function main(): Promise<void> {
  const { options } = parseArgs();
  const { email, password } = getGarminCredentials();
  const client = new GarminClient(email, password);

  const weekMode = stringOption(options, 'week', 'last7')!;
  const start = stringOption(options, 'start');
  const end = stringOption(options, 'end');
  const activityType = stringOption(options, 'activity-type');
  const includeDetails = stringOption(options, 'details', 'true') !== 'false';
  const outDir = stringOption(options, 'out-dir', 'data')!;
  const range = resolveWeekRange(weekMode, start, end);

  console.error(`Fetching Garmin week ${range.startDate} to ${range.endDate}...`);
  const [activities, progressSummary] = await Promise.all([
    client.getActivitiesByDate(range.startDate, range.endDate, activityType),
    safe(() => client.getProgressSummary(range.startDate, range.endDate)),
  ]);

  const dailySnapshots: DailySnapshot[] = [];
  for (const date of dateRange(range.startDate, range.endDate)) {
    console.error(`Fetching daily health ${date}...`);
    const [snapshot, trainingReadiness, trainingStatus, vo2Max] = await Promise.all([
      safe(() => client.getDailyHealthSnapshot(date)),
      safe(() => client.getTrainingReadiness(date)),
      safe(() => client.getTrainingStatus(date)),
      safe(() => client.getVO2Max(date)),
    ]);

    dailySnapshots.push({
      date,
      data: {
        snapshot,
        trainingReadiness,
        trainingStatus,
        vo2Max,
      },
    });
  }

  const rawActivities = Array.isArray(activities) ? activities : [];
  const detailedActivities = includeDetails ? await fetchDetailedActivities(client, rawActivities) : [];
  const normalizedActivities = normalizeActivities(rawActivities);
  const summary = buildWeekSummary(normalizedActivities, dailySnapshots, range.startDate, range.endDate);

  const rawDir = projectPath(outDir, 'raw', 'weeks');
  const processedDir = projectPath(outDir, 'processed');
  const reportDir = projectPath('reports');
  const fileStem = `week-${range.label}`;

  const rawFile = path.join(rawDir, `${fileStem}.json`);
  const summaryFile = path.join(processedDir, `${fileStem}.json`);
  const markdownFile = path.join(reportDir, `${fileStem}.md`);

  await writeJson(rawFile, {
    exportedAt: new Date().toISOString(),
    range,
    progressSummary,
    activities: rawActivities,
    detailedActivities,
    dailySnapshots,
  });
  await writeJson(summaryFile, summary);
  await writeText(markdownFile, renderWeekMarkdown(summary));

  console.log(JSON.stringify({ rawFile, summaryFile, markdownFile }, null, 2));
}

async function fetchDetailedActivities(client: GarminClient, activities: unknown[]): Promise<DetailedActivity[]> {
  const detailed: DetailedActivity[] = [];

  for (const activity of activities) {
    const id = getActivityId(activity);
    if (!id) continue;

    console.error(`Fetching activity details ${id}...`);
    const [
      details,
      splits,
      heartRateZones,
      weather,
      gear,
      typedSplits,
      splitSummaries,
      powerZones,
    ] = await Promise.all([
      safe(() => client.getActivityDetails(id)),
      safe(() => client.getActivitySplits(id)),
      safe(() => client.getActivityHrZones(id)),
      safe(() => client.getActivityWeather(id)),
      safe(() => client.getActivityGear(id)),
      safe(() => client.getActivityTypedSplits(id)),
      safe(() => client.getActivitySplitSummaries(id)),
      safe(() => client.getActivityPowerInTimezones(id)),
    ]);

    detailed.push({
      activityId: id,
      label: activityLabel(activity),
      summary: activity,
      details,
      splits,
      heartRateZones,
      weather,
      gear,
      typedSplits,
      splitSummaries,
      powerZones,
    });
  }

  return detailed;
}

function getActivityId(activity: unknown): number | undefined {
  if (!activity || typeof activity !== 'object') return undefined;
  const value = (activity as Record<string, unknown>).activityId;
  return typeof value === 'number' ? value : undefined;
}

function activityLabel(activity: unknown): string {
  if (!activity || typeof activity !== 'object') return 'activity';
  const record = activity as Record<string, unknown>;
  const date = typeof record.startTimeLocal === 'string' ? record.startTimeLocal.slice(0, 10) : 'unknown date';
  const name = typeof record.activityName === 'string' ? record.activityName : 'Garmin activity';
  return `${date} - ${name}`;
}

async function safe(fetcher: () => Promise<unknown>): Promise<SafeResult> {
  try {
    return { data: await fetcher() };
  } catch (error) {
    return { data: null, error: error instanceof Error ? error.message : String(error) };
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
