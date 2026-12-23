// captcha : vérifie un jeton Cloudflare Turnstile et délivre un laissez-passer à usage unique (5 minutes)
// lié à la connexion du visiteur, consommé par la réservation, la demande de salle ou l'avis.
// v2 : adresse du visiteur lue d'abord dans cf-connecting-ip, comme dans la base (_client_ip) et staff-login.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const SECRET = Deno.env.get("TURNSTILE_SECRET_KEY") || "";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "Méthode non autorisée." }, 405);
  const body = await req.json().catch(() => ({}));
  const token = String(body.token || "");
  const kind = String(body.kind || "");
  if (!["book", "venue", "review"].includes(kind)) return json({ ok: false, error: "Type inconnu." }, 400);
  const ip = (req.headers.get("cf-connecting-ip") || "").trim() || (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "inconnue";
  if (!token || token.length > 4096) return json({ ok: false, error: "Vérification manquante." }, 400);

  let fallback = false;
  if (!SECRET) {
    fallback = true; // secret absent : ne bloque pas, journalisé comme secours
  } else {
    try {
      const form = new FormData();
      form.append("secret", SECRET); form.append("response", token); form.append("remoteip", ip);
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000);
      const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form, signal: ctl.signal });
      clearTimeout(t);
      if (!r.ok) throw new Error("cloudflare " + r.status);
      const v = await r.json();
      if (!v.success) return json({ ok: false, error: "Vérification anti-robot échouée. Actualisez la page et réessayez.", codes: v["error-codes"] || [] }, 403);
    } catch (_) {
      fallback = true; // Cloudflare injoignable : mode secours
    }
  }
  const { error } = await admin.from("captcha_passes").insert({ ip, kind, fallback });
  if (error) return json({ ok: false, error: error.message }, 500);
  return json({ ok: true, fallback });
});
