-- 98 : accès aux fiches clients, effacement des pièces d'identité, suppression de compte, tarifs longs séjours, monnaie, notifications.
-- Additive ; une règle de lecture est resserrée.

-- 1. Fiches clients : lecture réservée aux postes concernés (ménage et service exclus)
drop policy if exists guests_select on public.guests;
create policy guests_select on public.guests for select to authenticated using (
  (select public.has_org_role(organization_id, array['owner', 'admin', 'manager', 'receptionist', 'accountant'])) or (select public.is_platform_admin()));

-- 2. Photos de pièces d'identité : effacement par le serveur après 3 mois
create or replace function public.id_docs_expired_all() returns table(id uuid, paths text[]) language sql stable security definer set search_path to '' as $f$
  select g.id, array_remove(array[g.id_front_path, g.id_back_path], null) from public.guests g
   where g.id_photo_at < now() - interval '3 months' and (g.id_front_path is not null or g.id_back_path is not null) order by g.id_photo_at limit 200;
$f$;
create or replace function public.id_docs_clear_server(p_guest uuid) returns void language plpgsql security definer set search_path to '' as $f$
declare v_org uuid;
begin
  if not public.is_service_context() then raise exception 'Opération réservée au serveur.'; end if;
  perform set_config('app.bypass_subscription', 'on', true);
  update public.guests set id_front_path = null, id_back_path = null, id_photo_at = null
   where id = p_guest and id_photo_at < now() - interval '3 months' returning organization_id into v_org;
  if v_org is not null then insert into public.id_doc_events (organization_id, guest_id, user_id, action) values (v_org, p_guest, null, 'purge'); end if;
end $f$;
revoke all on function public.id_docs_expired_all() from public, anon, authenticated;
revoke all on function public.id_docs_clear_server(uuid) from public, anon, authenticated;
grant execute on function public.id_docs_expired_all(), public.id_docs_clear_server(uuid) to service_role;
select cron.schedule('purge-id-docs', '40 3 * * *', $c$select net.http_post(url := 'https://kuuyhtvdnoqyikrcbpot.supabase.co/functions/v1/purge-docs', body := '{}'::jsonb, headers := '{"Content-Type":"application/json"}'::jsonb)$c$);

-- 3. Notifications : historique limité à 14 jours
select cron.schedule('purge-push-outbox', '50 3 * * *', $c$delete from public.push_outbox where created_at < now() - interval '14 days'$c$);

-- 4. Suppression de compte
create table if not exists public.account_deletions (
  user_id uuid primary key references auth.users(id) on delete cascade, email text, app text not null default 'site' check (app in ('site', 'manager')),
  reason text, requested_at timestamptz not null default now(), due date not null default current_date + 30);
alter table public.account_deletions enable row level security;
revoke all on public.account_deletions from anon, authenticated;
create or replace function public.my_account_deletion() returns jsonb language sql stable security definer set search_path to '' as $f$
  select jsonb_build_object('requested_at', requested_at, 'due', due) from public.account_deletions where user_id = auth.uid();
$f$;
create or replace function public.request_account_deletion(p_reason text default null, p_app text default 'site') returns jsonb language plpgsql security definer set search_path to '' as $f$
declare v_mail text; v_due date;
begin
  if auth.uid() is null then raise exception 'Connexion requise.'; end if;
  if exists (select 1 from public.organization_members where user_id = auth.uid() and username is not null) then raise exception 'Votre compte est géré par votre établissement : adressez-vous au propriétaire.'; end if;
  select email into v_mail from auth.users where id = auth.uid();
  insert into public.account_deletions (user_id, email, app, reason) values (auth.uid(), v_mail, case when p_app = 'manager' then 'manager' else 'site' end, left(p_reason, 500))
  on conflict (user_id) do nothing;
  if found then perform public._alert('support', 'Suppression de compte demandée', 'Compte : ' || coalesce(v_mail, '') || '. À traiter avant le ' || to_char(current_date + 30, 'DD/MM/YYYY') || '.'); end if;
  select due into v_due from public.account_deletions where user_id = auth.uid();
  return jsonb_build_object('ok', true, 'due', v_due);
end $f$;
create or replace function public.cancel_account_deletion() returns jsonb language plpgsql security definer set search_path to '' as $f$
begin
  if auth.uid() is null then raise exception 'Connexion requise.'; end if;
  delete from public.account_deletions where user_id = auth.uid();
  return jsonb_build_object('ok', true);
end $f$;
revoke all on function public.my_account_deletion(), public.request_account_deletion(text, text), public.cancel_account_deletion() from public, anon;
grant execute on function public.my_account_deletion(), public.request_account_deletion(text, text), public.cancel_account_deletion() to authenticated;

-- 5. Paiement en ligne : uniquement en francs CFA (XOF)
create or replace function public._booking_payment_currency() returns trigger language plpgsql security definer set search_path to '' as $f$
begin
  if (select currency from public.establishments where id = new.establishment_id) <> 'XOF' then raise exception 'Paiement en ligne indisponible dans la monnaie de cet établissement.'; end if;
  return new;
end $f$;
revoke all on function public._booking_payment_currency() from public, anon, authenticated;
drop trigger if exists trg_booking_payment_currency on public.booking_payments;
create trigger trg_booking_payment_currency before insert on public.booking_payments for each row execute function public._booking_payment_currency();

-- 6. Longs séjours : même règle que Nuittea Manager (mois dès 28 nuits, semaine dès 7 nuits)
do $m$
declare d text; n text;
begin
  d := pg_get_functiondef('public._stay_price(uuid,date,date)'::regprocedure);
  n := replace(d, '  v_on := public.org_has_feature(r.organization_id, ''seasonal_rates'');',
    '  v_n := p_out - p_in;' || chr(10) ||
    '  v_price := case when v_n >= 28 and r.monthly_rate > 0 then round(r.monthly_rate / 30.0) when v_n >= 7 and r.weekly_rate > 0 then round(r.weekly_rate / 7.0) end;' || chr(10) ||
    '  if v_price is not null then' || chr(10) ||
    '    return jsonb_build_object(''nights'', v_n, ''base'', v_base, ''total'', v_price * v_n, ''rate'', v_price, ''rounding'', 0, ''adjusted'', true, ''detail'', ''[]''::jsonb);' || chr(10) ||
    '  end if;' || chr(10) || '  v_n := 0;' || chr(10) ||
    '  v_on := public.org_has_feature(r.organization_id, ''seasonal_rates'');');
  if n = d then raise exception 'Texte attendu absent : _stay_price'; end if; execute n;
end $m$;
