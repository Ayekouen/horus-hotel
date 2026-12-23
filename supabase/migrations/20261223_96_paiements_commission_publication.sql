-- 96 : paiements tardifs et en double, rapprochement automatique, commission, publication, adresse IP.
-- Additive : 4 colonnes ajoutées, aucune donnée supprimée.

-- 1. Suivi des sommes à rembourser au voyageur
alter table public.booking_payments
  add column if not exists refund_status text check (refund_status in ('a_traiter', 'rembourse')),
  add column if not exists refund_reason text,
  add column if not exists refund_reference text,
  add column if not exists refunded_at timestamptz;

-- 2. Paiement reçu : réservation annulée ou somme supérieure au reste à payer
create or replace function public.confirm_booking_payment(p_id uuid, p_reference text, p_method text default null, p_environment text default null)
returns jsonb language plpgsql security definer set search_path to '' as $f$
declare bp public.booking_payments; r public.reservations; v_cm uuid; v_bal numeric; v_refund text;
begin
  if not public.is_service_context() then raise exception 'Opération réservée au serveur.'; end if;
  select * into bp from public.booking_payments where id = p_id for update;
  if bp.id is null then raise exception 'Paiement introuvable.'; end if;
  if bp.status = 'succeeded' then return jsonb_build_object('already_confirmed', true); end if;
  select * into r from public.reservations where id = bp.reservation_id for update;

  if r.status in ('cancelled', 'no_show') then
    v_refund := 'Paiement reçu après l''annulation de la réservation';
    -- Annulée faute de paiement dans le délai : on la rouvre si la chambre est toujours libre
    if r.status = 'cancelled' and r.check_in >= current_date and coalesce(r.notes, '') like '%Annulée automatiquement : acompte en ligne non payé%' then
      begin
        perform set_config('horus.marketplace', 'on', true);
        update public.reservations set status = 'confirmed', payment_due_at = null,
          notes = concat_ws(' · ', notes, 'Rouverte : paiement en ligne reçu') where id = r.id;
        perform set_config('horus.marketplace', 'off', true);
        v_refund := null; r.status := 'confirmed';
      exception when exclusion_violation then
        perform set_config('horus.marketplace', 'off', true);
        v_refund := 'Paiement reçu après l''annulation, chambre déjà reprise';
      end;
    end if;
  end if;
  if v_refund is null then
    select balance into v_bal from public.reservation_balances where id = r.id;
    if v_bal is not null and bp.amount > greatest(ceil(v_bal), 0) then
      v_refund := 'Paiement en double ou supérieur au reste à payer';
    end if;
  end if;

  if v_refund is not null then
    update public.booking_payments set status = 'succeeded', paid_at = now(), reference = coalesce(p_reference, reference),
      environment = coalesce(p_environment, environment), refund_status = 'a_traiter', refund_reason = v_refund where id = bp.id;
    perform public._alert('finance', 'Remboursement à traiter : ' || coalesce(r.public_reference, ''),
      v_refund || '. Client : ' || coalesce(r.guest_name, '') || ' (' || coalesce(r.guest_phone, '') || '). Montant de la réservation : ' || bp.amount
      || ' F ; débité au client : ' || coalesce(bp.charged, bp.amount) || ' F. Référence Genius Pay : ' || coalesce(p_reference, bp.reference, '') || '.');
    perform public.write_audit(bp.organization_id, bp.establishment_id, 'reservation', r.id, 'paiement_a_rembourser',
      v_refund || ' : ' || bp.amount || ' F', jsonb_build_object('reference', p_reference));
    return jsonb_build_object('ok', true, 'refund', true, 'reason', v_refund);
  end if;

  insert into public.cash_movements (organization_id, establishment_id, reservation_id, kind, method, amount, label, reference)
  values (bp.organization_id, bp.establishment_id, bp.reservation_id, 'payment', 'geniuspay', bp.amount,
          left(case bp.kind when 'deposit' then 'Acompte en ligne' else 'Paiement en ligne' end || ' · Nuittea.com' || coalesce(' · ' || nullif(p_method, ''), ''), 200), p_reference)
  returning id into v_cm;
  update public.booking_payments set status = 'succeeded', paid_at = now(), reference = coalesce(p_reference, reference), environment = coalesce(p_environment, environment), cash_movement_id = v_cm where id = bp.id;
  if r.status = 'pending' then
    perform set_config('horus.marketplace', 'on', true);
    update public.reservations set status = 'confirmed' where id = r.id;
    perform set_config('horus.marketplace', 'off', true);
  end if;
  perform public.write_audit(bp.organization_id, bp.establishment_id, 'reservation', r.id, 'paiement_en_ligne',
    'Paiement en ligne reçu : ' || bp.amount || ' F (' || case bp.kind when 'deposit' then 'acompte' else 'totalité' end || ')', jsonb_build_object('reference', p_reference));
  return jsonb_build_object('ok', true, 'cash_movement_id', v_cm);
end $f$;

-- 3. Marquer un remboursement comme effectué (équipe finance de Nuittea)
create or replace function public.admin_booking_refund_done(p_id uuid, p_reference text)
returns void language plpgsql security definer set search_path to '' as $f$
declare b public.booking_payments;
begin
  if not public.staff_can('finance') then raise exception 'Accès refusé.'; end if;
  if length(trim(coalesce(p_reference, ''))) < 3 then raise exception 'Indiquez la référence du remboursement.'; end if;
  update public.booking_payments set refund_status = 'rembourse', refund_reference = trim(p_reference), refunded_at = now()
   where id = p_id and refund_status = 'a_traiter' returning * into b;
  if b.id is null then raise exception 'Aucun remboursement à traiter pour ce paiement.'; end if;
  perform public._staff_log('remboursement_effectue', 'organization', b.organization_id::text, jsonb_build_object('paiement', b.id, 'montant', b.amount, 'reference', p_reference));
end $f$;
revoke all on function public.admin_booking_refund_done(uuid, text) from public, anon;
grant execute on function public.admin_booking_refund_done(uuid, text) to authenticated, service_role;

-- 4. Rapprochement : redemande à Genius Pay le statut des paiements restés en attente
create or replace function public.reconcile_booking_payments(p_days integer default 7)
returns integer language plpgsql security definer set search_path to '' as $f$
declare b record; n int := 0;
begin
  for b in select id from public.booking_payments where status = 'pending' and reference is not null
             and created_at < now() - interval '10 minutes' and created_at > now() - make_interval(days => p_days)
           order by created_at desc limit 20 loop
    perform net.http_post(url := 'https://kuuyhtvdnoqyikrcbpot.supabase.co/functions/v1/geniuspay',
      body := jsonb_build_object('action', 'booking_verify', 'id', b.id),
      headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 10000);
    n := n + 1;
  end loop;
  return n;
end $f$;
revoke all on function public.reconcile_booking_payments(integer) from public, anon, authenticated;
select cron.schedule('reconcile-booking-payments', '*/15 * * * *', 'select public.reconcile_booking_payments()');

-- 5. Adresse du visiteur : celle fixée par Cloudflare d'abord, l'en-tête déclaratif seulement à défaut
create or replace function public._client_ip() returns text language sql stable set search_path to '' as $f$
  select coalesce(nullif(trim(current_setting('request.headers', true)::json ->> 'cf-connecting-ip'), ''),
                  nullif(trim(split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1)), ''), 'inconnue');
$f$;

-- 6. Retouches ciblées de fonctions existantes ; la migration s'arrête si le texte attendu a changé
do $m$
declare d text; n text; x record;
begin
  for x in select p.oid, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace
            and p.proname in ('_commission_due', 'naya_commission_balance', 'admin_console_data', 'admin_naya_partners') loop
    d := pg_get_functiondef(x.oid);
    n := regexp_replace(d, '\(''confirmed'', ?''checked_in'', ?''checked_out''\) and r\.check_in <= current_date', '(''checked_in'', ''checked_out'') and r.check_in <= current_date', 'g');
    if n = d then raise exception 'Texte attendu absent : %', x.proname; end if;
    execute n;
  end loop;
  -- Reversements : ne pas verser à l'hôtel une somme à rembourser au voyageur
  d := pg_get_functiondef('public._payout_amounts(uuid)'::regprocedure);
  n := replace(d, 'b.status = ''succeeded'' and', 'b.status = ''succeeded'' and b.refund_status is null and');
  if n = d then raise exception 'Texte attendu absent : _payout_amounts'; end if; execute n;
  -- Publication réservée aux formules qui comprennent Nuittea.com
  d := pg_get_functiondef('public._market_est(text)'::regprocedure);
  n := replace(d, 'public.org_can_write(x.organization_id)', 'public.org_has_feature(x.organization_id, ''online_booking'')');
  if n = d then raise exception 'Texte attendu absent : _market_est'; end if; execute n;
  d := pg_get_functiondef('public.market_search(text,date,date,integer)'::regprocedure);
  n := replace(d, 'public.org_can_write(e.organization_id)', 'public.org_has_feature(e.organization_id, ''online_booking'')');
  if n = d then raise exception 'Texte attendu absent : market_search'; end if; execute n;
  d := pg_get_functiondef('public.marketplace_set_listing(uuid,boolean,boolean)'::regprocedure);
  n := replace(d, '  if p_listed and e.slug is null then', '  if p_listed and not public.org_has_feature(e.organization_id, ''online_booking'') then raise exception ''La publication sur Nuittea.com est comprise à partir de la formule Pro.''; end if;' || chr(10) || '  if p_listed and e.slug is null then');
  if n = d then raise exception 'Texte attendu absent : marketplace_set_listing'; end if; execute n;
end $m$;
