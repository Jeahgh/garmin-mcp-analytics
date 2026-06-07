import { GarminClient } from '../client';
import { getGarminCredentials } from '../local/env';

async function main(): Promise<void> {
  const { email, password } = getGarminCredentials();
  const client = new GarminClient(email, password);

  console.error('Checking Garmin authentication...');
  const profile = await client.getUserProfile();
  const lastActivity = await client.getLastActivity();

  console.log(JSON.stringify({
    ok: true,
    profileLoaded: Boolean(profile),
    lastActivity: summarizeLastActivity(lastActivity),
  }, null, 2));
}

function summarizeLastActivity(lastActivity: unknown): unknown {
  const activity = Array.isArray(lastActivity) ? lastActivity[0] : lastActivity;
  if (!activity || typeof activity !== 'object') return null;

  const record = activity as Record<string, unknown>;
  const activityType = record.activityType;

  return {
    date: typeof record.startTimeLocal === 'string' ? record.startTimeLocal.slice(0, 10) : undefined,
    type:
      activityType && typeof activityType === 'object'
        ? (activityType as Record<string, unknown>).typeKey
        : undefined,
    distanceMeters: record.distance,
    durationSeconds: record.duration,
  };
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
