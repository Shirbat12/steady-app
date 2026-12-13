/**
 * Garmin personal API client (read-only, pull-only).
 *
 * IMPORTANT (Claude Code): the endpoint paths, auth headers and response shapes are
 * intentionally NOT filled in. Read Garmin's personal API documentation (Garmin Connect >
 * account settings > personal API) and confirm with the owner before implementing.
 * Do not guess endpoints. Keep the normalized types below stable; the rest of the
 * system depends only on them.
 */

export interface GarminActivity {
  id: string;
  activityType: string | null;
  startTime: string; // ISO
  durationS: number | null;
  /** Metres; null for activities without distance (e.g. pilates, yoga, strength). */
  distanceM: number | null;
  avgHr: number | null;
  maxHr: number | null;
  calories: number | null;
  trainingLoad: number | null; // may be missing from API data
  raw: unknown;
}

export interface GarminDailySummary {
  date: string; // YYYY-MM-DD
  sleepMinutes: number | null;
  sleepScore: number | null;
  restingHr: number | null;
  hrvMs: number | null;
  stressAvg: number | null;
  steps: number | null;
  totalKcal: number | null;
  activeKcal: number | null;
  raw: unknown;
}

export interface GarminClient {
  listActivities(sinceIso: string): Promise<GarminActivity[]>;
  listDailySummaries(fromDate: string, toDate: string): Promise<GarminDailySummary[]>;
}

export class GarminPersonalApiClient implements GarminClient {
  constructor(
    private readonly cfg: { baseUrl: string; apiKey: string; accessToken: string },
  ) {}

  async listActivities(_sinceIso: string): Promise<GarminActivity[]> {
    // TODO(claude-code): call the documented activities endpoint with this.cfg,
    // page through results, and map each item to GarminActivity (keep the original in `raw`).
    void this.cfg;
    throw new Error('GarminPersonalApiClient.listActivities is not implemented yet (see file header).');
  }

  async listDailySummaries(_fromDate: string, _toDate: string): Promise<GarminDailySummary[]> {
    // TODO(claude-code): call the documented daily/health summary endpoints and map to GarminDailySummary.
    throw new Error('GarminPersonalApiClient.listDailySummaries is not implemented yet (see file header).');
  }
}
