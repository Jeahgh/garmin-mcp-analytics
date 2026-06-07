import { isoWeekKey, monthKey, yearKey } from './date-utils';

type UnknownRecord = Record<string, unknown>;

export type NormalizedActivity = {
  rawIndex: number;
  id?: string;
  date: string;
  name?: string;
  type: string;
  distanceMeters: number;
  durationSeconds: number;
  elapsedSeconds: number;
  elevationGainMeters: number;
  calories: number;
  averageHeartRate?: number;
  maxHeartRate?: number;
  trainingLoad?: number;
};

export type ActivityGroupSummary = {
  key: string;
  startDate: string;
  endDate: string;
  activities: number;
  totalDistanceMeters: number;
  totalDurationSeconds: number;
  totalElapsedSeconds: number;
  totalElevationGainMeters: number;
  totalCalories: number;
  averageHeartRate?: number;
  rolling4WeekDistanceMeters?: number;
};

export type HistorySummary = {
  kind: 'history';
  generatedAt: string;
  firstDate?: string;
  lastDate?: string;
  totalActivities: number;
  totals: Omit<ActivityGroupSummary, 'key' | 'startDate' | 'endDate' | 'activities'>;
  byWeek: ActivityGroupSummary[];
  byMonth: ActivityGroupSummary[];
  byYear: ActivityGroupSummary[];
  byType: ActivityGroupSummary[];
  personalBests: {
    longestDistance?: NormalizedActivity;
    longestDuration?: NormalizedActivity;
    biggestWeekByDistance?: ActivityGroupSummary;
    biggestWeekByDuration?: ActivityGroupSummary;
    mostActiveWeek?: ActivityGroupSummary;
  };
};

export type DailySnapshot = {
  date: string;
  data: unknown;
  error?: string;
};

export type DailyHealthSummary = {
  date: string;
  steps?: number;
  sleepHours?: number;
  sleepScore?: number;
  restingHeartRate?: number;
  averageStress?: number;
  bodyBatteryCharged?: number;
  bodyBatteryDrained?: number;
  trainingReadiness?: number;
  hrvAvg?: number;
};

export type WeekSummary = {
  kind: 'week';
  generatedAt: string;
  startDate: string;
  endDate: string;
  activities: {
    total: ActivityGroupSummary;
    byType: ActivityGroupSummary[];
    list: NormalizedActivity[];
  };
  dailyHealth: {
    days: DailyHealthSummary[];
    totalSteps?: number;
    averageSleepHours?: number;
    averageSleepScore?: number;
    averageRestingHeartRate?: number;
    averageStress?: number;
    averageTrainingReadiness?: number;
    averageHrv?: number;
  };
};

type WorkingGroup = ActivityGroupSummary & {
  heartRateWeightedTotal: number;
  heartRateWeight: number;
};

export function normalizeActivities(rawActivities: unknown[]): NormalizedActivity[] {
  return rawActivities
    .map((activity, rawIndex) => normalizeActivity(activity, rawIndex))
    .filter((activity): activity is NormalizedActivity => Boolean(activity));
}

export function filterActivitiesByDate(
  activities: NormalizedActivity[],
  since?: string,
  until?: string,
): NormalizedActivity[] {
  return activities.filter((activity) => {
    if (since && activity.date < since) return false;
    if (until && activity.date > until) return false;
    return true;
  });
}

export function buildHistorySummary(activities: NormalizedActivity[]): HistorySummary {
  const sorted = [...activities].sort((a, b) => a.date.localeCompare(b.date));
  const total = finishGroup(sorted.reduce((group, activity) => addToGroup(group, activity), newGroup('total')));
  const byWeek = withRolling4Weeks(groupActivities(sorted, (activity) => isoWeekKey(activity.date)));

  return {
    kind: 'history',
    generatedAt: new Date().toISOString(),
    firstDate: sorted[0]?.date,
    lastDate: sorted.at(-1)?.date,
    totalActivities: sorted.length,
    totals: {
      totalDistanceMeters: total.totalDistanceMeters,
      totalDurationSeconds: total.totalDurationSeconds,
      totalElapsedSeconds: total.totalElapsedSeconds,
      totalElevationGainMeters: total.totalElevationGainMeters,
      totalCalories: total.totalCalories,
      averageHeartRate: total.averageHeartRate,
    },
    byWeek,
    byMonth: groupActivities(sorted, (activity) => monthKey(activity.date)),
    byYear: groupActivities(sorted, (activity) => yearKey(activity.date)),
    byType: groupActivities(sorted, (activity) => activity.type).sort(
      (a, b) => b.totalDistanceMeters - a.totalDistanceMeters,
    ),
    personalBests: {
      longestDistance: maxBy(sorted, (activity) => activity.distanceMeters),
      longestDuration: maxBy(sorted, (activity) => activity.durationSeconds),
      biggestWeekByDistance: maxBy(byWeek, (week) => week.totalDistanceMeters),
      biggestWeekByDuration: maxBy(byWeek, (week) => week.totalDurationSeconds),
      mostActiveWeek: maxBy(byWeek, (week) => week.activities),
    },
  };
}

export function buildWeekSummary(
  activities: NormalizedActivity[],
  dailySnapshots: DailySnapshot[],
  startDate: string,
  endDate: string,
): WeekSummary {
  const sortedActivities = [...activities].sort((a, b) => a.date.localeCompare(b.date));
  const total = finishGroup(sortedActivities.reduce((group, activity) => addToGroup(group, activity), newGroup('total')));
  const daily = dailySnapshots.map((snapshot) => summarizeDailySnapshot(snapshot));

  return {
    kind: 'week',
    generatedAt: new Date().toISOString(),
    startDate,
    endDate,
    activities: {
      total,
      byType: groupActivities(sortedActivities, (activity) => activity.type).sort(
        (a, b) => b.totalDurationSeconds - a.totalDurationSeconds,
      ),
      list: sortedActivities,
    },
    dailyHealth: {
      days: daily,
      totalSteps: sumDefined(daily.map((day) => day.steps)),
      averageSleepHours: averageDefined(daily.map((day) => day.sleepHours)),
      averageSleepScore: averageDefined(daily.map((day) => day.sleepScore)),
      averageRestingHeartRate: averageDefined(daily.map((day) => day.restingHeartRate)),
      averageStress: averageDefined(daily.map((day) => day.averageStress)),
      averageTrainingReadiness: averageDefined(daily.map((day) => day.trainingReadiness)),
      averageHrv: averageDefined(daily.map((day) => day.hrvAvg)),
    },
  };
}

export function renderHistoryMarkdown(summary: HistorySummary): string {
  const bestDistance = summary.personalBests.longestDistance;
  const bestWeek = summary.personalBests.biggestWeekByDistance;
  const latestWeeks = summary.byWeek.slice(-8);

  return [
    '# Garmin historical overview',
    '',
    `Generated: ${summary.generatedAt}`,
    `Range: ${summary.firstDate ?? 'n/a'} to ${summary.lastDate ?? 'n/a'}`,
    '',
    '## Totals',
    '',
    `- Activities: ${summary.totalActivities}`,
    `- Distance: ${formatKm(summary.totals.totalDistanceMeters)}`,
    `- Duration: ${formatHours(summary.totals.totalDurationSeconds)}`,
    `- Elevation gain: ${formatMeters(summary.totals.totalElevationGainMeters)}`,
    `- Calories: ${formatNumber(summary.totals.totalCalories)}`,
    '',
    '## Personal markers',
    '',
    `- Longest activity: ${bestDistance ? `${formatKm(bestDistance.distanceMeters)} on ${bestDistance.date} (${bestDistance.type})` : 'n/a'}`,
    `- Biggest week by distance: ${bestWeek ? `${bestWeek.key}, ${formatKm(bestWeek.totalDistanceMeters)}` : 'n/a'}`,
    '',
    '## Activity types',
    '',
    ...summary.byType.slice(0, 10).map(
      (type) => `- ${type.key}: ${type.activities} activities, ${formatKm(type.totalDistanceMeters)}, ${formatHours(type.totalDurationSeconds)}`,
    ),
    '',
    '## Latest weekly curve',
    '',
    '| Week | Activities | Distance | Duration | 4-week rolling distance |',
    '| --- | ---: | ---: | ---: | ---: |',
    ...latestWeeks.map(
      (week) =>
        `| ${week.key} | ${week.activities} | ${formatKm(week.totalDistanceMeters)} | ${formatHours(week.totalDurationSeconds)} | ${formatKm(week.rolling4WeekDistanceMeters ?? 0)} |`,
    ),
  ].join('\n');
}

export function renderWeekMarkdown(summary: WeekSummary): string {
  return [
    `# Garmin weekly report ${summary.startDate} to ${summary.endDate}`,
    '',
    `Generated: ${summary.generatedAt}`,
    '',
    '## Training',
    '',
    `- Activities: ${summary.activities.total.activities}`,
    `- Distance: ${formatKm(summary.activities.total.totalDistanceMeters)}`,
    `- Duration: ${formatHours(summary.activities.total.totalDurationSeconds)}`,
    `- Elevation gain: ${formatMeters(summary.activities.total.totalElevationGainMeters)}`,
    '',
    '## Health signals',
    '',
    `- Steps: ${formatOptionalNumber(summary.dailyHealth.totalSteps)}`,
    `- Avg sleep: ${formatOptionalHours(summary.dailyHealth.averageSleepHours)}`,
    `- Avg sleep score: ${formatOptionalNumber(summary.dailyHealth.averageSleepScore)}`,
    `- Avg resting HR: ${formatOptionalNumber(summary.dailyHealth.averageRestingHeartRate)}`,
    `- Avg stress: ${formatOptionalNumber(summary.dailyHealth.averageStress)}`,
    `- Avg training readiness: ${formatOptionalNumber(summary.dailyHealth.averageTrainingReadiness)}`,
    `- Avg HRV: ${formatOptionalNumber(summary.dailyHealth.averageHrv)}`,
    '',
    '## Activity types',
    '',
    ...summary.activities.byType.map(
      (type) => `- ${type.key}: ${type.activities} activities, ${formatKm(type.totalDistanceMeters)}, ${formatHours(type.totalDurationSeconds)}`,
    ),
    '',
    '## Daily health',
    '',
    '| Date | Steps | Sleep | Sleep score | RHR | Stress | Readiness | HRV |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...summary.dailyHealth.days.map(
      (day) =>
        `| ${day.date} | ${formatOptionalNumber(day.steps)} | ${formatOptionalHours(day.sleepHours)} | ${formatOptionalNumber(day.sleepScore)} | ${formatOptionalNumber(day.restingHeartRate)} | ${formatOptionalNumber(day.averageStress)} | ${formatOptionalNumber(day.trainingReadiness)} | ${formatOptionalNumber(day.hrvAvg)} |`,
    ),
  ].join('\n');
}

function normalizeActivity(activity: unknown, rawIndex: number): NormalizedActivity | null {
  if (!isRecord(activity)) return null;

  const date = activityDate(activity);
  if (!date) return null;

  const id = stringValue(firstPath(activity, [['activityId'], ['id'], ['activityPk']]));

  return {
    rawIndex,
    id,
    date,
    name: stringValue(firstPath(activity, [['activityName'], ['name']])),
    type:
      stringValue(
        firstPath(activity, [
          ['activityType', 'typeKey'],
          ['activityTypeDTO', 'typeKey'],
          ['activityType'],
          ['typeKey'],
        ]),
      ) ?? 'unknown',
    distanceMeters: numberValue(firstPath(activity, [['distance'], ['distanceInMeters'], ['sumDistance']])) ?? 0,
    durationSeconds:
      numberValue(
        firstPath(activity, [
          ['duration'],
          ['movingDuration'],
          ['elapsedDuration'],
          ['elapsedDurationInSecs'],
          ['sumDuration'],
        ]),
      ) ?? 0,
    elapsedSeconds: numberValue(firstPath(activity, [['elapsedDuration'], ['elapsedDurationInSecs'], ['duration']])) ?? 0,
    elevationGainMeters:
      numberValue(
        firstPath(activity, [
          ['elevationGain'],
          ['elevationGainInMeters'],
          ['sumElevationGain'],
        ]),
      ) ?? 0,
    calories: numberValue(firstPath(activity, [['calories'], ['activeKilocalories']])) ?? 0,
    averageHeartRate: numberValue(firstPath(activity, [['averageHR'], ['averageHeartRate']])),
    maxHeartRate: numberValue(firstPath(activity, [['maxHR'], ['maxHeartRate']])),
    trainingLoad: numberValue(firstPath(activity, [['trainingLoad'], ['activityTrainingLoad']])),
  };
}

function activityDate(activity: UnknownRecord): string | undefined {
  const value = firstPath(activity, [
    ['startTimeLocal'],
    ['startTimeGMT'],
    ['beginTimestamp'],
    ['calendarDate'],
    ['date'],
  ]);

  if (typeof value === 'string') {
    const match = /^\d{4}-\d{2}-\d{2}/.exec(value);
    return match?.[0];
  }

  return undefined;
}

function summarizeDailySnapshot(snapshot: DailySnapshot): DailyHealthSummary {
  const data = snapshot.data;
  return {
    date: snapshot.date,
    steps: findNumber(data, ['totalSteps', 'steps', 'stepCount']),
    sleepHours: secondsToHours(findNumber(data, ['sleepTimeSeconds', 'sleepDurationSeconds', 'totalSleepSeconds'])),
    sleepScore: findNumber(data, ['overallSleepScore', 'sleepScore', 'value']),
    restingHeartRate: findNumber(data, ['restingHeartRate', 'restingHR']),
    averageStress: findNumber(data, ['averageStressLevel', 'avgStressLevel', 'stressLevel']),
    bodyBatteryCharged: findNumber(data, ['bodyBatteryChargedValue', 'charged']),
    bodyBatteryDrained: findNumber(data, ['bodyBatteryDrainedValue', 'drained']),
    trainingReadiness: findNumber(data, ['trainingReadinessScore', 'trainingReadiness', 'score']),
    hrvAvg: findNumber(data, ['weeklyAvg', 'lastNightAvg', 'hrvAvg']),
  };
}

function groupActivities(
  activities: NormalizedActivity[],
  keyFor: (activity: NormalizedActivity) => string,
): ActivityGroupSummary[] {
  const groups = new Map<string, WorkingGroup>();

  for (const activity of activities) {
    const key = keyFor(activity);
    const group = groups.get(key) ?? newGroup(key);
    addToGroup(group, activity);
    groups.set(key, group);
  }

  return [...groups.values()]
    .map(finishGroup)
    .sort((a, b) => a.key.localeCompare(b.key));
}

function newGroup(key: string): WorkingGroup {
  return {
    key,
    startDate: '',
    endDate: '',
    activities: 0,
    totalDistanceMeters: 0,
    totalDurationSeconds: 0,
    totalElapsedSeconds: 0,
    totalElevationGainMeters: 0,
    totalCalories: 0,
    heartRateWeightedTotal: 0,
    heartRateWeight: 0,
  };
}

function addToGroup(group: WorkingGroup, activity: NormalizedActivity): WorkingGroup {
  group.activities += 1;
  group.totalDistanceMeters += activity.distanceMeters;
  group.totalDurationSeconds += activity.durationSeconds;
  group.totalElapsedSeconds += activity.elapsedSeconds;
  group.totalElevationGainMeters += activity.elevationGainMeters;
  group.totalCalories += activity.calories;
  group.startDate = group.startDate ? minString(group.startDate, activity.date) : activity.date;
  group.endDate = group.endDate ? maxString(group.endDate, activity.date) : activity.date;

  if (activity.averageHeartRate && activity.durationSeconds > 0) {
    group.heartRateWeightedTotal += activity.averageHeartRate * activity.durationSeconds;
    group.heartRateWeight += activity.durationSeconds;
  }

  return group;
}

function finishGroup(group: WorkingGroup): ActivityGroupSummary {
  const averageHeartRate =
    group.heartRateWeight > 0 ? round(group.heartRateWeightedTotal / group.heartRateWeight, 1) : undefined;

  return {
    key: group.key,
    startDate: group.startDate,
    endDate: group.endDate,
    activities: group.activities,
    totalDistanceMeters: round(group.totalDistanceMeters, 2),
    totalDurationSeconds: round(group.totalDurationSeconds, 2),
    totalElapsedSeconds: round(group.totalElapsedSeconds, 2),
    totalElevationGainMeters: round(group.totalElevationGainMeters, 2),
    totalCalories: round(group.totalCalories, 2),
    averageHeartRate,
  };
}

function withRolling4Weeks(weeks: ActivityGroupSummary[]): ActivityGroupSummary[] {
  return weeks.map((week, index) => {
    const window = weeks.slice(Math.max(0, index - 3), index + 1);
    return {
      ...week,
      rolling4WeekDistanceMeters: round(
        window.reduce((total, item) => total + item.totalDistanceMeters, 0),
        2,
      ),
    };
  });
}

function firstPath(record: UnknownRecord, paths: string[][]): unknown {
  for (const path of paths) {
    let value: unknown = record;
    for (const segment of path) {
      if (!isRecord(value)) {
        value = undefined;
        break;
      }
      value = value[segment];
    }
    if (value !== undefined && value !== null) return value;
  }
  return undefined;
}

function findNumber(value: unknown, keys: string[]): number | undefined {
  if (!isRecord(value) && !Array.isArray(value)) return undefined;
  const normalizedKeys = new Set(keys.map((key) => key.toLowerCase()));
  const visited = new Set<unknown>();

  function visit(current: unknown): number | undefined {
    if (!current || typeof current !== 'object' || visited.has(current)) return undefined;
    visited.add(current);

    if (Array.isArray(current)) {
      for (const item of current) {
        const found = visit(item);
        if (found !== undefined) return found;
      }
      return undefined;
    }

    for (const [key, item] of Object.entries(current as UnknownRecord)) {
      if (normalizedKeys.has(key.toLowerCase())) {
        const parsed = numberValue(item);
        if (parsed !== undefined) return parsed;
      }
    }

    for (const item of Object.values(current as UnknownRecord)) {
      const found = visit(item);
      if (found !== undefined) return found;
    }

    return undefined;
  }

  return visit(value);
}

function isRecord(value: unknown): value is UnknownRecord {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function numberValue(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function stringValue(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return undefined;
}

function secondsToHours(seconds?: number): number | undefined {
  return seconds === undefined ? undefined : round(seconds / 3600, 2);
}

function averageDefined(values: Array<number | undefined>): number | undefined {
  const present = values.filter((value): value is number => value !== undefined && Number.isFinite(value));
  if (present.length === 0) return undefined;
  return round(present.reduce((total, value) => total + value, 0) / present.length, 2);
}

function sumDefined(values: Array<number | undefined>): number | undefined {
  const present = values.filter((value): value is number => value !== undefined && Number.isFinite(value));
  if (present.length === 0) return undefined;
  return round(present.reduce((total, value) => total + value, 0), 2);
}

function maxBy<T>(items: T[], score: (item: T) => number): T | undefined {
  return items.reduce<T | undefined>((best, item) => {
    if (!best) return item;
    return score(item) > score(best) ? item : best;
  }, undefined);
}

function minString(a: string, b: string): string {
  return a < b ? a : b;
}

function maxString(a: string, b: string): string {
  return a > b ? a : b;
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function formatKm(meters: number): string {
  return `${round(meters / 1000, 2)} km`;
}

function formatHours(seconds: number): string {
  return `${round(seconds / 3600, 2)} h`;
}

function formatOptionalHours(hours?: number): string {
  return hours === undefined ? 'n/a' : `${hours} h`;
}

function formatMeters(meters: number): string {
  return `${round(meters, 0)} m`;
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(value);
}

function formatOptionalNumber(value?: number): string {
  return value === undefined ? 'n/a' : formatNumber(value);
}
