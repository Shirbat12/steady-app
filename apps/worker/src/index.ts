import { createClient } from '@supabase/supabase-js';
import webpush from 'web-push';
import { matchActivitiesToWorkouts } from '@steady/core';
import { GarminPersonalApiClient, type GarminClient } from './garmin/client.js';

/**
 * Worker: run on a small always-on host (or as a cron job with --once).
 *  - every 30 min: Garmin sync + activity matching
 *  - every minute: web push for new coach messages
 */

const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`Missing env ${k}`);
  return v;
};

const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
const athleteId = env('STEADY_ATHLETE_ID');
const iso = (d: Date) => d.toISOString().slice(0, 10);

export async function syncGarmin(client: GarminClient, lookbackDays = 3) {
  const since = new Date(Date.now() - lookbackDays * 86_400_000);

  const activities = await client.listActivities(since.toISOString());
  if (activities.length) {
    const { error } = await db.from('garmin_activities').upsert(
      activities.map((a) => ({
        id: a.id,
        athlete_id: athleteId,
        activity_type: a.activityType,
        start_time: a.startTime,
        duration_s: a.durationS,
        distance_m: a.distanceM,
        avg_hr: a.avgHr,
        max_hr: a.maxHr,
        calories: a.calories,
        training_load: a.trainingLoad,
        raw: a.raw,
        synced_at: new Date().toISOString(),
      })),
    );
    if (error) throw error;
  }

  const days = await client.listDailySummaries(iso(since), iso(new Date()));
  if (days.length) {
    const { error } = await db.from('daily_health').upsert(
      days.map((d) => ({
        athlete_id: athleteId,
        date: d.date,
        sleep_minutes: d.sleepMinutes,
        sleep_score: d.sleepScore,
        resting_hr: d.restingHr,
        hrv_ms: d.hrvMs,
        stress_avg: d.stressAvg,
        steps: d.steps,
        total_kcal: d.totalKcal,
        active_kcal: d.activeKcal,
        raw: d.raw,
        synced_at: new Date().toISOString(),
      })),
    );
    if (error) throw error;
  }

  // Link unmatched workouts to Garmin activities by time overlap.
  const { data: workouts } = await db
    .from('workout_logs')
    .select('id, started_at, ended_at')
    .eq('athlete_id', athleteId)
    .is('garmin_activity_id', null)
    .gte('started_at', since.toISOString());
  const { data: acts } = await db
    .from('garmin_activities')
    .select('id, start_time, duration_s')
    .eq('athlete_id', athleteId)
    .gte('start_time', since.toISOString());
  const matches = matchActivitiesToWorkouts(
    (workouts ?? []).map((w: any) => ({ id: w.id, start: w.started_at, end: w.ended_at })),
    (acts ?? []).map((a: any) => ({ id: a.id, start: a.start_time, durationS: a.duration_s })),
  );
  for (const [workoutId, activityId] of Object.entries(matches)) {
    await db.from('workout_logs').update({ garmin_activity_id: activityId }).eq('id', workoutId);
  }
  return { activities: activities.length, days: days.length, matched: Object.keys(matches).length };
}

let lastPushCheck = new Date().toISOString();

export async function pushNewCoachMessages() {
  if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) return 0;
  webpush.setVapidDetails(env('VAPID_SUBJECT'), env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'));
  const since = lastPushCheck;
  lastPushCheck = new Date().toISOString();

  const { data: msgs } = await db
    .from('messages')
    .select('id, kind, body')
    .eq('athlete_id', athleteId)
    .eq('sender', 'coach')
    .gt('created_at', since);
  if (!msgs?.length) return 0;
  const { data: subs } = await db.from('push_subscriptions').select('*').eq('athlete_id', athleteId);

  for (const m of msgs) {
    const payload = JSON.stringify({ title: 'Coach', body: m.body.slice(0, 140), url: '/coach', tag: m.kind });
    for (const s of subs ?? []) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload);
      } catch (e: any) {
        if (e?.statusCode === 404 || e?.statusCode === 410) await db.from('push_subscriptions').delete().eq('id', s.id);
      }
    }
  }
  return msgs.length;
}

async function main() {
  const garmin = new GarminPersonalApiClient({
    baseUrl: env('GARMIN_API_BASE_URL'),
    apiKey: env('GARMIN_API_KEY'),
    accessToken: env('GARMIN_ACCESS_TOKEN'),
  });

  const runSync = async () => {
    try {
      console.log('garmin sync', await syncGarmin(garmin));
    } catch (e) {
      console.error('garmin sync failed', e);
    }
  };

  if (process.argv.includes('--once')) {
    await runSync();
    await pushNewCoachMessages();
    return;
  }
  await runSync();
  setInterval(runSync, 30 * 60_000);
  setInterval(() => void pushNewCoachMessages().catch((e) => console.error('push failed', e)), 60_000);
}

void main();
