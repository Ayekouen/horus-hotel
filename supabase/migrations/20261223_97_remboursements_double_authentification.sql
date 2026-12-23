-- 97 : règle de remboursement des paiements en ligne et double authentification de l'administrateur.
-- Règle : annulation par le voyageur au moins 24 h avant l'arrivée = remboursement ; ensuite ou non-présentation = première nuit due ;
--         annulation par l'établissement = remboursement complet. Frais de transaction non remboursés.
alter table public.booking_payments add column if not exists refund_amount integer check (refund_amount >= 0);

create or replace function public._booking_refund_rule() returns trigger language plpgsql security definer set search_path to '' as $f$
declare b record; v_keep numeric := 0; v_part int; v_limit timestamp; v_time time; v_why text; v_total int := 0;
begin
  if new.source <> 'naya' or new.status is not distinct from old.status then return new; end if;
  if new.status in ('cancelled', 'no_show') and old.status not in ('cancelled', 'no_show') then
    select coalesce(nullif(e.checkin_time::text, '')::time, '14:00'::time) into v_time from public.establishments e where e.id = new.establishment_id;
    v_limit := new.check_in + v_time - interval '24 hours';
    if new.status = 'no_show' then v_why := 'Client non présenté : première nuit due';
    elsif coalesce(new.notes, '') like '%Annulée par le voyageur sur NAYA%' and coalesce(old.notes, '') not like '%Annulée par le voyageur sur NAYA%' then
      v_why := case when (now() at time zone 'Africa/Abidjan') <= v_limit then 'Annulée par le voyageur dans les délais' else 'Annulée par le voyageur à moins de 24 h : première nuit due' end;
    else v_why := 'Annulée par l''établissement'; end if;
    if v_why like '%première nuit due' then v_keep := ceil(new.total_amount / greatest(new.check_out - new.check_in, 1)); end if;
    for b in select id, amount from public.booking_payments where reservation_id = new.id and status = 'succeeded' and refund_status is null
               and environment is distinct from 'sandbox' order by paid_at, created_at loop
      v_part := least(b.amount, v_keep)::int; v_keep := v_keep - v_part;
      update public.booking_payments set refund_amount = b.amount - v_part, refund_reason = v_why,
        refund_status = case when b.amount - v_part > 0 then 'a_traiter' end where id = b.id;
      v_total := v_total + b.amount - v_part;
    end loop;
    if v_total > 0 then
      perform public._alert('finance', 'Remboursement à traiter : ' || coalesce(new.public_reference, ''),
        v_why || '. Client : ' || coalesce(new.guest_name, '') || ' (' || coalesce(new.guest_phone, '') || '). À rembourser : ' || v_total || ' F.');
    end if;
  elsif old.status in ('cancelled', 'no_show') and new.status not in ('cancelled', 'no_show') then
    update public.booking_payments set refund_amount = null, refund_reason = null, refund_status = null
     where reservation_id = new.id and cash_movement_id is not null and (refund_status = 'a_traiter' or (refund_status is null and refund_amount = 0));
  end if;
  return new;
end $f$;
drop trigger if exists trg_zz_booking_refund on public.reservations;
create trigger trg_zz_booking_refund after update of status on public.reservations for each row execute function public._booking_refund_rule();
revoke all on function public._booking_refund_rule() from public, anon, authenticated;

create or replace function public._payout_amounts(p_org uuid) returns jsonb language sql stable security definer set search_path to '' as $f$
  with p as (
    select b.amount - coalesce(b.refund_amount, case when b.refund_status is not null then b.amount end, 0) net, r.status, b.refund_status, b.refund_amount
    from public.booking_payments b join public.reservations r on r.id = b.reservation_id
    where b.organization_id = p_org and b.status = 'succeeded' and b.environment is distinct from 'sandbox'),
  s as (select coalesce(sum(net) filter (where status in ('pending', 'confirmed')), 0) pending,
               coalesce(sum(net) filter (where status in ('checked_in', 'checked_out') or (status in ('cancelled', 'no_show') and refund_amount is not null)), 0) released from p),
  o as (select coalesce(sum(gross) filter (where status in ('demandee', 'en_cours', 'payee')), 0) engaged,
               coalesce(sum(gross) filter (where status = 'payee'), 0) paid,
               coalesce(sum(gross) filter (where status in ('demandee', 'en_cours')), 0) open
        from public.hotel_payouts where organization_id = p_org)
  select jsonb_build_object('pending', s.pending, 'released', s.released, 'available', greatest(s.released - o.engaged, 0), 'paid', o.paid, 'open', o.open,
    'fee_pct', coalesce(nullif(public._setting('payout_fee_pct'), '')::numeric, 1)) from s, o;
$f$;

create or replace function public.admin_refunds() returns jsonb language plpgsql stable security definer set search_path to '' as $f$
begin
  if not public.staff_can('finance') then raise exception 'Accès refusé.'; end if;
  return coalesce((select jsonb_agg(z) from (select jsonb_build_object('id', b.id, 'status', b.refund_status, 'amount', coalesce(b.refund_amount, b.amount), 'paid', b.amount,
      'reason', b.refund_reason, 'reference', b.refund_reference, 'done_at', b.refunded_at, 'paid_at', b.paid_at, 'gp', b.reference,
      'guest', r.guest_name, 'phone', r.guest_phone, 'resa', r.public_reference, 'hotel', coalesce(e.public_name, e.name)) z
    from public.booking_payments b join public.reservations r on r.id = b.reservation_id join public.establishments e on e.id = b.establishment_id
    where b.refund_status is not null order by (b.refund_status = 'rembourse'), b.paid_at desc limit 200) q), '[]');
end $f$;
revoke all on function public.admin_refunds() from public, anon;
grant execute on function public.admin_refunds() to authenticated, service_role;

create or replace function public.admin_booking_refund_done(p_id uuid, p_reference text) returns void language plpgsql security definer set search_path to '' as $f$
declare b public.booking_payments; v_cash text := 'caisse mise à jour';
begin
  if not public.staff_can('finance') then raise exception 'Accès refusé.'; end if;
  if length(trim(coalesce(p_reference, ''))) < 3 then raise exception 'Indiquez la référence du remboursement.'; end if;
  update public.booking_payments set refund_status = 'rembourse', refund_reference = trim(p_reference), refunded_at = now()
   where id = p_id and refund_status = 'a_traiter' returning * into b;
  if b.id is null then raise exception 'Aucun remboursement à traiter pour ce paiement.'; end if;
  if b.cash_movement_id is not null and b.refund_amount > 0 then
    begin
      perform set_config('horus.refund', 'on', true);
      insert into public.cash_movements (organization_id, establishment_id, reservation_id, kind, method, amount, label, reference)
      values (b.organization_id, b.establishment_id, b.reservation_id, 'refund', 'geniuspay', b.refund_amount, 'Remboursement par Nuittea.com', left(trim(p_reference), 120));
      perform set_config('horus.refund', 'off', true);
    exception when others then perform set_config('horus.refund', 'off', true); v_cash := 'caisse non mise à jour : ' || sqlerrm; end;
  end if;
  perform public._staff_log('remboursement_effectue', 'organization', b.organization_id::text,
    jsonb_build_object('paiement', b.id, 'montant', coalesce(b.refund_amount, b.amount), 'reference', p_reference, 'caisse', v_cash));
end $f$;

-- Administrateur principal : code exigé dès que la double authentification est activée sur son compte, ou rendue obligatoire
create or replace function public._mfa_ok() returns boolean language sql stable security definer set search_path to '' as $f$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or (coalesce(public._setting('staff_mfa_required'), 'false') <> 'true'
          and not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified'));
$f$;
revoke all on function public._mfa_ok() from public, anon, authenticated;
create or replace function public.is_platform_admin() returns boolean language sql stable security definer set search_path to '' as $f$
  select exists (select 1 from public.platform_admins where user_id = auth.uid()) and public._mfa_ok();
$f$;
create or replace function public.staff_can(p_perm text) returns boolean language sql stable security definer set search_path to '' as $f$
  select p_perm = any(public.platform_perms(auth.uid())) and public._mfa_ok();
$f$;

do $m$
declare d text; n text;
begin
  d := pg_get_functiondef('public.confirm_booking_payment(uuid,text,text,text)'::regprocedure);
  n := replace(d, 'refund_status = ''a_traiter'', refund_reason = v_refund', 'refund_status = ''a_traiter'', refund_amount = bp.amount, refund_reason = v_refund');
  if n = d then raise exception 'Texte attendu absent : confirm_booking_payment'; end if; execute n;
  d := pg_get_functiondef('public.market_cancel_booking(text)'::regprocedure);
  n := replace(d, 'return jsonb_build_object(''ok'', true);', 'return jsonb_build_object(''ok'', true, ''paid'', (select coalesce(sum(amount), 0) from public.booking_payments where reservation_id = r.id and status = ''succeeded''), ''refund'', (select coalesce(sum(refund_amount), 0) from public.booking_payments where reservation_id = r.id and refund_status = ''a_traiter''));');
  if n = d then raise exception 'Texte attendu absent : market_cancel_booking'; end if; execute n;
  d := pg_get_functiondef('public.admin_payouts()'::regprocedure);
  n := replace(d, 'coalesce(sum(b.amount), 0) from public.booking_payments b', 'coalesce(sum(b.amount - case when b.refund_status = ''rembourse'' then coalesce(b.refund_amount, b.amount) else 0 end), 0) from public.booking_payments b');
  if n = d then raise exception 'Texte attendu absent : admin_payouts'; end if; execute n;
  d := pg_get_functiondef('public._cash_safeguards()'::regprocedure);
  n := replace(d, 'if auth.uid() is null or public.is_service_context() then return new; end if;', 'if auth.uid() is null or public.is_service_context() or (new.kind = ''refund'' and coalesce(current_setting(''horus.refund'', true), '''') = ''on'') then return new; end if;');
  if n = d then raise exception 'Texte attendu absent : _cash_safeguards'; end if; execute n;
end $m$;
