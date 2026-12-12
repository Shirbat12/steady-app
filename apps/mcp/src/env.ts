function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name} (see .env.example)`);
  return v;
}

export const env = {
  supabaseUrl: required('SUPABASE_URL'),
  serviceRoleKey: required('SUPABASE_SERVICE_ROLE_KEY'),
  athleteId: required('STEADY_ATHLETE_ID'),
  port: Number(process.env.MCP_PORT ?? 8787),
  secret: required('MCP_SECRET'),
};
