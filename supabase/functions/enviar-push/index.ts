// Supabase Edge Function "enviar-push": recebe do banco (pg_net) o aviso e manda para os celulares do usuário.
// Segredos (Project Settings > Edge Functions > Secrets): VAPID_PUBLIC, VAPID_PRIVATE, VAPID_SUBJECT (mailto:...), PUSH_SEGREDO.
// Nesta função, deixe DESLIGADO "Verify JWT": quem chama é o banco, que prova quem é pelo cabeçalho x-segredo.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("método inválido", { status: 405 });
  const segredo = Deno.env.get("PUSH_SEGREDO");
  if (!segredo || req.headers.get("x-segredo") !== segredo) return new Response("não autorizado", { status: 401 });

  let p: { user_id?: string; titulo?: string; corpo?: string; url?: string; tag?: string };
  try { p = await req.json(); } catch { return new Response("json inválido", { status: 400 }); }
  if (!p.user_id || !/^[0-9a-f-]{36}$/.test(p.user_id)) return new Response("user_id inválido", { status: 400 });

  webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT")!, Deno.env.get("VAPID_PUBLIC")!, Deno.env.get("VAPID_PRIVATE")!);
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: subs } = await sb.from("push_subs").select("id,endpoint,p256dh,auth").eq("user_id", p.user_id);

  const msg = JSON.stringify({ titulo: p.titulo, corpo: p.corpo, url: p.url, tag: p.tag });
  let enviados = 0;
  await Promise.all((subs ?? []).map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, msg, { TTL: 120, urgency: "high" });
      enviados++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await sb.from("push_subs").delete().eq("id", s.id); // aparelho saiu
    }
  }));
  return new Response(JSON.stringify({ enviados }), { headers: { "Content-Type": "application/json" } });
});
