import { createClient } from '@supabase/supabase-js';

/** Browser client: anon key + RLS. Never import the service-role key in apps/web. */
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
);
