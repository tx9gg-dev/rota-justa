import { SUPABASE_URL, SUPABASE_ANON_KEY, configured } from './config.js';

let sb = null;
if (configured) {
  try {
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm');
    sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true },
    });
  } catch (e) {
    console.error('Não consegui carregar o Supabase', e);
  }
}
export { sb, configured };
