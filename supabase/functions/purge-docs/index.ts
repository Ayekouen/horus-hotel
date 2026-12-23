// purge-docs : efface les photos de pièces d'identité de plus de 3 mois, puis leurs références.
// Appelée chaque nuit par la base. N'accepte aucun paramètre et ne touche qu'aux photos expirées : un appel extérieur est sans effet nuisible.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Méthode non autorisée", { status: 405 });
  const { data, error } = await admin.rpc("id_docs_expired_all");
  if (error) { console.error("purge-docs", error.message); return new Response("erreur", { status: 500 }); }
  let done = 0, failed = 0;
  for (const g of (data || []) as { id: string; paths: string[] }[]) {
    if (g.paths.length) { const { error: e } = await admin.storage.from("id-docs").remove(g.paths); if (e) { failed++; console.error("purge-docs", e.message); continue; } }
    const { error: e2 } = await admin.rpc("id_docs_clear_server", { p_guest: g.id });
    if (e2) { failed++; console.error("purge-docs", e2.message); } else done++;
  }
  return new Response(JSON.stringify({ ok: failed === 0, done, failed }), { headers: { "Content-Type": "application/json" } });
});
