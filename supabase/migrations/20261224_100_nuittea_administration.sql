-- 100 : Nuittea Administration. Uniquement des ajouts : nouvelles tables, nouvelles colonnes facultatives, nouvelles fonctions.
-- Aucune donnée existante n'est modifiée ni supprimée. Tout accès passe par staff_can(), contrôlé par le serveur.

-- 1. Rôles et permissions --------------------------------------------------------------------------------
alter table public.platform_staff drop constraint if exists platform_staff_role_check;
alter table public.platform_staff add constraint platform_staff_role_check check (role in
  ('direction','admin_general','etablissements','reservations','voyageurs','finance','support','commercial','lecture'));

create or replace function public.platform_perms(p_uid uuid default auth.uid()) returns text[] language sql stable security definer set search_path to '' as $f$
  with s as (select * from public.platform_staff where user_id = p_uid and is_active),
  base as (select case s.role
      when 'direction'      then array['dashboard','crm','clients','support','finance','moderation','moderation_delete','demo','impersonate','team','settings','journal','reservations','travelers','travelers_suspend','content','content_publish','notify','export']
      when 'admin_general'  then array['dashboard','crm','clients','support','finance','moderation','moderation_delete','demo','journal','reservations','travelers','travelers_suspend','content','content_publish','notify','export']
      when 'etablissements' then array['dashboard','clients','moderation','moderation_delete','crm','content']
      when 'reservations'   then array['dashboard','reservations','support']
      when 'voyageurs'      then array['dashboard','travelers','reservations','support']
      when 'finance'        then array['dashboard','clients','finance','journal','reservations','export']
      when 'support'        then array['dashboard','clients','support','moderation','demo','reservations']
      when 'commercial'     then array['dashboard','crm','clients','demo']
      else array['dashboard','clients'] end p, s.overrides o from s)
  select coalesce((select array(select distinct x from (
      select unnest(p) x union select jsonb_array_elements_text(coalesce(o->'add','[]'))) z
      where x not in (select jsonb_array_elements_text(coalesce(o->'remove','[]'))) order by 1) from base), '{}');
$f$;

-- Un membre qui gère l'équipe sans être super administrateur ne peut ni créer un super administrateur, ni donner un droit qu'il n'a pas.
create or replace function public._staff_no_escalation() returns trigger language plpgsql security definer set search_path to '' as $f$
declare v_role text; v_new text[]; v_mine text[];
begin
  if auth.uid() is null then return new; end if;
  select role into v_role from public.platform_staff where user_id = auth.uid() and is_active;
  if v_role = 'direction' then return new; end if;
  if tg_op = 'UPDATE' and new.role = old.role and new.overrides = old.overrides and new.is_active = old.is_active then return new; end if;
  if new.role = 'direction' or (tg_op = 'UPDATE' and old.role = 'direction') then raise exception 'Seul un super administrateur peut gérer un super administrateur.'; end if;
  if new.user_id = auth.uid() then raise exception 'Vous ne pouvez pas modifier vos propres droits.'; end if;
  v_mine := public.platform_perms(auth.uid());
  if exists (select 1 from jsonb_array_elements_text(coalesce(new.overrides->'add', '[]')) x where x <> all (v_mine)) then raise exception 'Vous ne pouvez pas donner un droit que vous n''avez pas.'; end if;
  return new;
end $f$;
drop trigger if exists trg_staff_no_escalation on public.platform_staff;
create trigger trg_staff_no_escalation before insert or update on public.platform_staff for each row execute function public._staff_no_escalation();
revoke all on function public._staff_no_escalation() from public, anon, authenticated;

-- 2. Journal protégé : ni modification ni suppression, même par un compte de l'équipe ---------------------------
create or replace function public._audit_locked() returns trigger language plpgsql set search_path to '' as $f$
begin raise exception 'Le journal ne peut pas être modifié.'; end $f$;
drop trigger if exists trg_platform_audit_locked on public.platform_audit;
create trigger trg_platform_audit_locked before update or delete on public.platform_audit for each row execute function public._audit_locked();
drop trigger if exists trg_platform_audit_no_truncate on public.platform_audit;
create trigger trg_platform_audit_no_truncate before truncate on public.platform_audit for each statement execute function public._audit_locked();
revoke insert, update, delete, truncate on public.platform_audit from anon, authenticated;
create index if not exists platform_audit_at_idx on public.platform_audit (at desc);

create or replace function public.admin_session_open(p_agent text default null) returns void language plpgsql security definer set search_path to '' as $f$
declare v_sid text := auth.jwt() ->> 'session_id';
begin
  if not public.staff_can('dashboard') then raise exception 'Accès refusé.'; end if;
  update public.platform_staff set last_seen_at = now() where user_id = auth.uid();
  if not exists (select 1 from public.platform_audit where actor = auth.uid() and action = 'connexion' and target_id = v_sid) then
    insert into public.platform_audit (action, target_type, target_id, detail) values ('connexion', 'session', v_sid,
      jsonb_build_object('appareil', left(coalesce(p_agent, ''), 160), 'code', coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'));
  end if;
end $f$;

-- Échec signalé par la page de connexion. Rien n'est renvoyé : la réponse est la même que l'adresse appartienne ou non à l'équipe.
create or replace function public.admin_login_failed(p_email text) returns void language plpgsql security definer set search_path to '' as $f$
declare s record;
begin
  if public._rate_hit('adminfail:ip:' || public._client_ip(), 10, interval '1 hour') then return; end if;
  select user_id, email into s from public.platform_staff where lower(email) = lower(trim(coalesce(p_email, ''))) and is_active;
  if s.user_id is null then return; end if;
  insert into public.platform_audit (actor, action, target_type, target_id, detail) values (null, 'connexion_echec', 'staff', s.user_id::text, jsonb_build_object('email', s.email, 'ip', public._client_ip()));
  if (select count(*) from public.platform_audit where action = 'connexion_echec' and target_id = s.user_id::text and at > now() - interval '1 hour') = 5 then
    perform public._alert('team', 'Échecs de connexion répétés à Nuittea Administration', 'Cinq échecs en une heure pour ' || s.email || '. Si ce n''est pas cette personne, changez son mot de passe et fermez ses sessions.');
  end if;
end $f$;

create or replace function public.admin_sessions() returns jsonb language plpgsql stable security definer set search_path to '' as $f$
begin
  if not public.staff_can('dashboard') then raise exception 'Accès refusé.'; end if;
  return coalesce((select jsonb_agg(z) from (select jsonb_build_object('id', x.id, 'user_id', x.user_id, 'who', coalesce(s.display_name, s.email), 'start', x.created_at,
      'last', coalesce(x.refreshed_at at time zone 'utc', x.updated_at, x.created_at), 'agent', left(x.user_agent, 160), 'code', x.aal::text = 'aal2', 'current', x.id::text = auth.jwt() ->> 'session_id') z
    from auth.sessions x join public.platform_staff s on s.user_id = x.user_id
    where x.user_id = auth.uid() or public.staff_can('team') order by x.updated_at desc nulls last limit 100) q), '[]');
end $f$;
create or replace function public.admin_session_close(p_id uuid) returns void language plpgsql security definer set search_path to '' as $f$
declare v uuid; v_role text;
begin
  if not public.staff_can('dashboard') then raise exception 'Accès refusé.'; end if;
  select x.user_id, s.role into v, v_role from auth.sessions x join public.platform_staff s on s.user_id = x.user_id where x.id = p_id;
  if v is null then raise exception 'Session introuvable.'; end if;
  if v <> auth.uid() and (not public.staff_can('team') or (v_role = 'direction' and (select role from public.platform_staff where user_id = auth.uid()) <> 'direction')) then raise exception 'Accès refusé.'; end if;
  delete from auth.sessions where id = p_id;
  perform public._staff_log('session_fermee', 'staff', v::text, '{}');
end $f$;

-- 3. Tableau de bord ------------------------------------------------------------------------------------------
create or replace function public.admin_dashboard(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path to '' as $f$
declare v_unit text; v_step interval;
begin
  if not public.staff_can('dashboard') then raise exception 'Accès refusé.'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 1100 then raise exception 'Période invalide.'; end if;
  v_unit := case when p_to - p_from <= 45 then 'day' when p_to - p_from <= 200 then 'week' else 'month' end;
  v_step := ('1 ' || v_unit)::interval;
  return (with
    o as (select id, created_at from public.organizations where not is_test),
    e as (select x.*, m.listed, m.review_status from public.establishments x join o on o.id = x.organization_id left join public.marketplace_listings m on m.establishment_id = x.id),
    r as (select v.* from public.reservations v join o on o.id = v.organization_id where v.source = 'naya' and (v.created_at at time zone 'Africa/Abidjan')::date between p_from and p_to),
    p as (select b.* from public.booking_payments b join o on o.id = b.organization_id where b.environment is distinct from 'sandbox' and (b.created_at at time zone 'Africa/Abidjan')::date between p_from and p_to),
    g as (select d::date d from generate_series(date_trunc(v_unit, p_from::timestamp), p_to::timestamp, v_step) d)
    select jsonb_build_object('unit', v_unit,
      'ests', (select jsonb_build_object('total', count(*), 'actifs', count(*) filter (where listed and nuittea_suspended_at is null and public._review_ok(review_status)), 'attente', count(*) filter (where listed and review_status = 'a_verifier'), 'suspendus', count(*) filter (where nuittea_suspended_at is not null)) from e),
      'voyageurs', (select count(*) from public.naya_travelers),
      'nouveaux_voyageurs', (select count(*) from public.naya_travelers where (created_at at time zone 'Africa/Abidjan')::date between p_from and p_to),
      'resas', (select jsonb_build_object('total', count(*), 'confirmees', count(*) filter (where status in ('confirmed','checked_in','checked_out')), 'attente', count(*) filter (where status = 'pending'), 'annulees', count(*) filter (where status in ('cancelled','no_show')), 'volume', coalesce(sum(total_amount) filter (where status not in ('cancelled','no_show')), 0)) from r),
      'statuts', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from r group by 1) z),
      'finance', case when public.staff_can('finance') then (select jsonb_build_object('reussies', count(*) filter (where status = 'succeeded'), 'echouees', count(*) filter (where status = 'failed'), 'en_attente', count(*) filter (where status = 'pending'), 'encaisse', coalesce(sum(amount) filter (where status = 'succeeded'), 0),
          'abonnements', (select coalesce(sum(y.amount), 0) from public.payments y join o on o.id = y.organization_id where y.status = 'succeeded' and (y.paid_at at time zone 'Africa/Abidjan')::date between p_from and p_to),
          'commissions_recues', (select coalesce(sum(c.amount), 0) from public.naya_commission_payments c join o on o.id = c.organization_id where (c.created_at at time zone 'Africa/Abidjan')::date between p_from and p_to),
          'commissions_acquises', (select coalesce(sum(round(v.total_amount * coalesce(v.commission_pct, 0) / 100)), 0) from public.reservations v join o on o.id = v.organization_id where v.source = 'naya' and v.status in ('checked_in','checked_out') and v.check_in between p_from and p_to)) from p) end,
      'reclamations', (select count(*) from public.nuittea_reports where status = 'nouveau') + (select count(*) from public.support_tickets where status in ('ouvert','en_cours')) + (select count(*) from public.booking_disputes where status in ('ouvert','en_cours')),
      'serie', (select coalesce(jsonb_agg(jsonb_build_object('d', g.d,
          'resas', (select count(*) from r where date_trunc(v_unit, r.created_at at time zone 'Africa/Abidjan') = g.d),
          'volume', (select coalesce(sum(total_amount), 0) from r where status not in ('cancelled','no_show') and date_trunc(v_unit, r.created_at at time zone 'Africa/Abidjan') = g.d),
          'hotels', (select count(*) from o where date_trunc(v_unit, o.created_at at time zone 'Africa/Abidjan') = g.d and (o.created_at at time zone 'Africa/Abidjan')::date between p_from and p_to),
          'voyageurs', (select count(*) from public.naya_travelers t where date_trunc(v_unit, t.created_at at time zone 'Africa/Abidjan') = g.d and (t.created_at at time zone 'Africa/Abidjan')::date between p_from and p_to)) order by g.d), '[]') from g),
      'villes', (select coalesce(jsonb_agg(jsonb_build_object('k', k, 'n', n) order by n desc), '[]') from (select initcap(lower(coalesce(nullif(trim(city), ''), 'Non renseignée'))) k, count(*) n from e group by 1) z),
      'types', (select coalesce(jsonb_agg(jsonb_build_object('k', k, 'n', n) order by n desc), '[]') from (select coalesce(property_type, 'non_renseigne') k, count(*) n from e group by 1) z)));
end $f$;

-- 4. Réservations de Nuittea.com et litiges ----------------------------------------------------------------------
-- Seules les réservations faites sur Nuittea.com sont visibles : celles prises directement par un hôtel restent privées.
create table if not exists public.booking_disputes (
  id uuid primary key default gen_random_uuid(), reservation_id uuid not null references public.reservations(id) on delete cascade,
  kind text not null check (kind in ('remboursement','sejour','prix','annulation','autre')), status text not null default 'ouvert' check (status in ('ouvert','en_cours','resolu','rejete')),
  summary text not null check (length(summary) between 3 and 1000), decision text check (length(decision) <= 1000),
  created_by uuid, created_at timestamptz not null default now(), closed_at timestamptz);
alter table public.booking_disputes enable row level security;
revoke all on public.booking_disputes from anon, authenticated;
create index if not exists booking_disputes_resa_idx on public.booking_disputes (reservation_id);

create or replace function public.admin_bookings(p_q text default null, p_status text default null, p_est uuid default null, p_from date default null, p_to date default null, p_disputed boolean default false, p_limit int default 50, p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path to '' as $f$
declare v_q text := nullif(trim(coalesce(p_q, '')), ''); v_like text;
begin
  if not public.staff_can('reservations') then raise exception 'Accès refusé.'; end if;
  v_like := '%' || replace(replace(replace(lower(v_q), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return (with f as (select r.id, r.public_reference, r.guest_name, r.guest_phone, r.check_in, r.check_out, r.adults, r.status, r.total_amount, r.created_at, r.establishment_id,
        coalesce(e.public_name, e.name) hotel, o.is_test, rm.room_type
      from public.reservations r join public.establishments e on e.id = r.establishment_id join public.organizations o on o.id = r.organization_id left join public.rooms rm on rm.id = r.room_id
      where r.source = 'naya' and (p_status is null or r.status = p_status) and (p_est is null or r.establishment_id = p_est)
        and (p_from is null or r.check_in >= p_from) and (p_to is null or r.check_in <= p_to)
        and (v_q is null or lower(coalesce(r.public_reference, '')) like v_like or lower(r.guest_name) like v_like or regexp_replace(coalesce(r.guest_phone, ''), '\D', '', 'g') like nullif('%' || regexp_replace(v_q, '\D', '', 'g') || '%', '%%'))
        and (not p_disputed or exists (select 1 from public.booking_disputes d where d.reservation_id = r.id and d.status in ('ouvert','en_cours'))))
    select jsonb_build_object('total', (select count(*) from f), 'rows', coalesce((select jsonb_agg(to_jsonb(x) - 'establishment_id' || jsonb_build_object(
        'paid', (select coalesce(sum(b.amount), 0) from public.booking_payments b where b.reservation_id = x.id and b.status = 'succeeded' and b.environment is distinct from 'sandbox'),
        'dispute', exists (select 1 from public.booking_disputes d where d.reservation_id = x.id and d.status in ('ouvert','en_cours'))) order by x.created_at desc)
      from (select * from f order by created_at desc limit least(greatest(p_limit, 1), 1000) offset greatest(p_offset, 0)) x), '[]')));
end $f$;

create or replace function public.admin_booking_detail(p_id uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $f$
begin
  if not public.staff_can('reservations') then raise exception 'Accès refusé.'; end if;
  return (select jsonb_build_object('id', r.id, 'ref', r.public_reference, 'guest', r.guest_name, 'phone', r.guest_phone, 'in', r.check_in, 'out', r.check_out, 'adults', r.adults, 'status', r.status,
      'total', r.total_amount, 'rate', r.nightly_rate, 'commission_pct', r.commission_pct, 'created_at', r.created_at, 'checked_in_at', r.checked_in_at, 'checked_out_at', r.checked_out_at, 'due_at', r.payment_due_at,
      'hotel', coalesce(e.public_name, e.name), 'hotel_phone', coalesce(e.public_whatsapp, e.public_phone), 'slug', e.slug, 'room_type', rm.room_type, 'account', r.naya_user_id is not null,
      'payments', coalesce((select jsonb_agg(jsonb_build_object('kind', b.kind, 'amount', b.amount, 'status', b.status, 'ref', b.reference, 'at', b.created_at, 'paid_at', b.paid_at, 'refund_status', b.refund_status, 'refund_amount', b.refund_amount, 'refund_reason', b.refund_reason, 'test', b.environment = 'sandbox') order by b.created_at) from public.booking_payments b where b.reservation_id = r.id), '[]'),
      'history', coalesce((select jsonb_agg(jsonb_build_object('at', a.created_at, 'text', a.summary, 'action', a.action) order by a.created_at) from public.audit_log a where a.entity = 'reservation' and a.entity_id = r.id), '[]'),
      'disputes', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'kind', d.kind, 'status', d.status, 'summary', d.summary, 'decision', d.decision, 'at', d.created_at, 'closed_at', d.closed_at) order by d.created_at desc) from public.booking_disputes d where d.reservation_id = r.id), '[]'))
    from public.reservations r join public.establishments e on e.id = r.establishment_id left join public.rooms rm on rm.id = r.room_id where r.id = p_id and r.source = 'naya');
end $f$;

create or replace function public.admin_dispute_save(p_resa uuid, p_id uuid, p_kind text, p_status text, p_summary text, p_decision text) returns uuid language plpgsql security definer set search_path to '' as $f$
declare v uuid;
begin
  if not public.staff_can('reservations') then raise exception 'Accès refusé.'; end if;
  if p_status in ('resolu','rejete') and length(trim(coalesce(p_decision, ''))) < 3 then raise exception 'Indiquez la décision prise.'; end if;
  if not exists (select 1 from public.reservations where id = p_resa and source = 'naya') then raise exception 'Réservation introuvable.'; end if;
  if p_id is null then
    insert into public.booking_disputes (reservation_id, kind, status, summary, decision, created_by, closed_at) values (p_resa, p_kind, coalesce(p_status, 'ouvert'), trim(p_summary), nullif(trim(coalesce(p_decision, '')), ''), auth.uid(), case when p_status in ('resolu','rejete') then now() end) returning id into v;
  else
    update public.booking_disputes set kind = p_kind, status = p_status, summary = trim(p_summary), decision = nullif(trim(coalesce(p_decision, '')), ''), closed_at = case when p_status in ('resolu','rejete') then coalesce(closed_at, now()) end where id = p_id and reservation_id = p_resa returning id into v;
    if v is null then raise exception 'Litige introuvable.'; end if;
  end if;
  perform public._staff_log(case when p_id is null then 'litige_ouvert' else 'litige_modifie' end, 'reservation', p_resa::text, jsonb_build_object('etat', p_status, 'motif', p_summary, 'decision', p_decision));
  return v;
end $f$;

-- 5. Paiements des voyageurs et rappel des remboursements ----------------------------------------------------------
create or replace function public.admin_transactions(p_from date, p_to date, p_status text default null) returns jsonb language plpgsql stable security definer set search_path to '' as $f$
begin
  if not public.staff_can('finance') then raise exception 'Accès refusé.'; end if;
  return coalesce((select jsonb_agg(z) from (select jsonb_build_object('at', b.created_at, 'paid_at', b.paid_at, 'ref', b.reference, 'resa', r.public_reference, 'guest', r.guest_name, 'hotel', coalesce(e.public_name, e.name), 'kind', b.kind,
      'amount', b.amount, 'client_fee', b.client_fee, 'charged', b.charged, 'gp_fees', b.gp_fees, 'gp_net', b.gp_net, 'status', b.status, 'refund_status', b.refund_status, 'refund_amount', b.refund_amount, 'test', b.environment = 'sandbox' or o.is_test) z
    from public.booking_payments b join public.reservations r on r.id = b.reservation_id join public.establishments e on e.id = b.establishment_id join public.organizations o on o.id = b.organization_id
    where (b.created_at at time zone 'Africa/Abidjan')::date between p_from and p_to and (p_status is null or b.status = p_status) order by b.created_at desc limit 2000) q), '[]');
end $f$;

alter table public.booking_payments add column if not exists refund_due_at timestamptz;
create or replace function public._refund_due() returns trigger language plpgsql set search_path to '' as $f$
begin
  if new.refund_status = 'a_traiter' and old.refund_status is distinct from 'a_traiter' then new.refund_due_at := now() + interval '7 days';
  elsif new.refund_status is null then new.refund_due_at := null; end if;
  return new;
end $f$;
drop trigger if exists trg_refund_due on public.booking_payments;
create trigger trg_refund_due before update of refund_status on public.booking_payments for each row execute function public._refund_due();

create or replace function public.admin_refund_deadlines() returns jsonb language plpgsql stable security definer set search_path to '' as $f$
begin
  if not public.staff_can('finance') then raise exception 'Accès refusé.'; end if;
  return coalesce((select jsonb_object_agg(id, refund_due_at) from public.booking_payments where refund_status = 'a_traiter' and refund_due_at is not null), '{}');
end $f$;
create or replace function public._refund_reminder() returns void language plpgsql security definer set search_path to '' as $f$
declare n int; s bigint; v_list text;
begin
  select count(*), coalesce(sum(b.refund_amount), 0), string_agg('- ' || coalesce(r.public_reference, '') || ' : ' || b.refund_amount || ' F à ' || r.guest_name || ', avant le ' || to_char(b.refund_due_at at time zone 'Africa/Abidjan', 'DD/MM/YYYY'), E'\n' order by b.refund_due_at)
    into n, s, v_list from public.booking_payments b join public.reservations r on r.id = b.reservation_id where b.refund_status = 'a_traiter' and b.refund_due_at < now() + interval '2 days';
  if n > 0 then perform public._alert('finance', n || ' remboursement(s) à faire sans tarder', 'Le délai de 7 jours annoncé aux clients arrive à son terme. Total : ' || s || E' F.\n' || v_list); end if;
end $f$;
select cron.schedule('refund-reminder', '0 8 * * *', 'select public._refund_reminder()');

-- 6. Voyageurs ---------------------------------------------------------------------------------------------------
create table if not exists public.traveler_suspensions (user_id uuid primary key references auth.users(id) on delete cascade, reason text not null check (length(reason) between 3 and 500), created_by uuid, created_at timestamptz not null default now());
alter table public.traveler_suspensions enable row level security;
revoke all on public.traveler_suspensions from anon, authenticated;

create or replace function public.admin_travelers(p_q text default null, p_limit int default 50, p_offset int default 0) returns jsonb language plpgsql stable security definer set search_path to '' as $f$
declare v_like text := '%' || replace(replace(replace(lower(trim(coalesce(p_q, ''))), '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  if not public.staff_can('travelers') then raise exception 'Accès refusé.'; end if;
  return (with f as (select t.user_id, t.full_name, t.phone, t.created_at, u.email, u.last_sign_in_at, s.reason suspended from public.naya_travelers t join auth.users u on u.id = t.user_id left join public.traveler_suspensions s on s.user_id = t.user_id
      where lower(coalesce(t.full_name, '') || ' ' || coalesce(u.email, '') || ' ' || coalesce(t.phone, '')) like v_like)
    select jsonb_build_object('total', (select count(*) from f), 'rows', coalesce((select jsonb_agg(jsonb_build_object('id', x.user_id, 'name', x.full_name, 'phone', x.phone, 'email', x.email, 'at', x.created_at, 'last', x.last_sign_in_at, 'suspended', x.suspended,
        'resas', (select count(*) from public.reservations r where r.naya_user_id = x.user_id and r.source = 'naya')) order by x.created_at desc) from (select * from f order by created_at desc limit least(greatest(p_limit, 1), 1000) offset greatest(p_offset, 0)) x), '[]')));
end $f$;
create or replace function public.admin_traveler_detail(p_id uuid) returns jsonb language plpgsql security definer set search_path to '' as $f$
declare j jsonb;
begin
  if not public.staff_can('travelers') then raise exception 'Accès refusé.'; end if;
  select jsonb_build_object('id', t.user_id, 'name', t.full_name, 'phone', t.phone, 'email', u.email, 'at', t.created_at, 'last', u.last_sign_in_at, 'confirmed', u.email_confirmed_at is not null,
      'suspended', (select jsonb_build_object('reason', s.reason, 'at', s.created_at) from public.traveler_suspensions s where s.user_id = t.user_id),
      'bookings', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'ref', r.public_reference, 'hotel', coalesce(e.public_name, e.name), 'in', r.check_in, 'out', r.check_out, 'status', r.status, 'total', r.total_amount) order by r.check_in desc) from public.reservations r join public.establishments e on e.id = r.establishment_id where r.naya_user_id = t.user_id and r.source = 'naya'), '[]'))
    into j from public.naya_travelers t join auth.users u on u.id = t.user_id where t.user_id = p_id;
  if j is null then raise exception 'Voyageur introuvable.'; end if;
  perform public._staff_log('voyageur_consulte', 'traveler', p_id::text, '{}');
  return j;
end $f$;
create or replace function public.admin_traveler_suspend(p_id uuid, p_suspend boolean, p_reason text) returns void language plpgsql security definer set search_path to '' as $f$
begin
  if not public.staff_can('travelers_suspend') then raise exception 'Accès refusé.'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Indiquez un motif.'; end if;
  if not exists (select 1 from public.naya_travelers where user_id = p_id) then raise exception 'Voyageur introuvable.'; end if;
  if p_suspend then insert into public.traveler_suspensions (user_id, reason, created_by) values (p_id, trim(p_reason), auth.uid()) on conflict (user_id) do update set reason = excluded.reason, created_by = excluded.created_by, created_at = now();
  else delete from public.traveler_suspensions where user_id = p_id; end if;
  perform public._staff_log(case when p_suspend then 'voyageur_suspendu' else 'voyageur_retabli' end, 'traveler', p_id::text, jsonb_build_object('motif', p_reason));
end $f$;
-- Un compte suspendu ne peut plus réserver en ligne (contrôle dans la fonction de réservation elle-même)
do $m$
declare d text := pg_get_functiondef('public.market_book(text,text,date,date,integer,text,text,text,text)'::regprocedure); n text;
begin
  if d like '%traveler_suspensions%' then return; end if;
  n := replace(d, '  e := public._market_est(p_slug);', '  if auth.uid() is not null and exists (select 1 from public.traveler_suspensions where user_id = auth.uid()) then return jsonb_build_object(''ok'', false, ''error'', ''Ce compte ne peut pas réserver pour le moment. Contactez l''''assistance Nuittea.''); end if;' || E'\n' || '  e := public._market_est(p_slug);');
  if n = d then raise exception 'Texte attendu absent : market_book'; end if; execute n;
end $m$;

-- 7. Établissements : liste complète, publiés ou non ------------------------------------------------------------------
create or replace function public.admin_establishments() returns jsonb language plpgsql stable security definer set search_path to '' as $f$
begin
  if not public.staff_can('clients') then raise exception 'Accès refusé.'; end if;
  return coalesce((select jsonb_agg(z order by z->>'name') from (select jsonb_build_object('id', e.id, 'org_id', o.id, 'org', o.name, 'is_test', o.is_test, 'name', coalesce(e.public_name, e.name), 'type', e.property_type, 'city', e.city, 'place', public._loc_label(e.locality_id), 'address', e.public_address,
      'contact', e.contact_name, 'phone', coalesce(e.public_phone, e.phone), 'whatsapp', e.public_whatsapp, 'email', (select u.email from public.organization_members m join auth.users u on u.id = m.user_id where m.organization_id = o.id and m.role = 'owner' limit 1),
      'rooms', (select count(*) from public.rooms r where r.establishment_id = e.id and r.is_active), 'at', e.created_at, 'slug', e.slug, 'amenities', to_jsonb(e.amenities), 'photos', e.public_photos, 'description', e.public_description,
      'resas', (select count(*) from public.reservations r where r.establishment_id = e.id and r.source = 'naya'), 'suspended_reason', e.nuittea_suspended_reason,
      'state', case when e.nuittea_suspended_at is not null then 'suspendu' when not e.is_active then 'inactif' when m.listed and m.review_status = 'a_verifier' then 'attente' when m.review_status = 'refuse' then 'refuse' when m.listed then 'publie' else 'non_publie' end) z
    from public.establishments e join public.organizations o on o.id = e.organization_id left join public.marketplace_listings m on m.establishment_id = e.id) q), '[]');
end $f$;

-- 8. Contenus du site : brouillon, aperçu, publication, retour arrière ---------------------------------------------------
create table if not exists public.site_content (key text primary key check (key in ('accueil','destinations','mise_en_avant','faq','coordonnees','a_propos','conditions','confidentialite')),
  draft jsonb, published jsonb, updated_at timestamptz not null default now(), updated_by uuid, published_at timestamptz, published_by uuid, check (length(draft::text) <= 60000));
create table if not exists public.site_content_history (id bigint generated always as identity primary key, key text not null, value jsonb, at timestamptz not null default now(), by_user uuid);
alter table public.site_content enable row level security; alter table public.site_content_history enable row level security;
revoke all on public.site_content, public.site_content_history from anon, authenticated;

create or replace function public.site_content() returns jsonb language sql stable security definer set search_path to '' as $f$
  select coalesce(jsonb_object_agg(key, published), '{}') from public.site_content where published is not null;
$f$;
create or replace function public.admin_content() returns jsonb language plpgsql stable security definer set search_path to '' as $f$
begin
  if not public.staff_can('content') then raise exception 'Accès refusé.'; end if;
  return jsonb_build_object('items', coalesce((select jsonb_object_agg(key, jsonb_build_object('draft', draft, 'published', published, 'updated_at', updated_at, 'published_at', published_at)) from public.site_content), '{}'),
    'history', coalesce((select jsonb_agg(z) from (select jsonb_build_object('id', h.id, 'key', h.key, 'at', h.at, 'who', coalesce(s.display_name, s.email)) z from public.site_content_history h left join public.platform_staff s on s.user_id = h.by_user order by h.id desc limit 60) q), '[]'));
end $f$;
create or replace function public.admin_content_save(p_key text, p_value jsonb) returns void language plpgsql security definer set search_path to '' as $f$
begin
  if not public.staff_can('content') then raise exception 'Accès refusé.'; end if;
  if jsonb_typeof(p_value) is distinct from 'object' then raise exception 'Contenu invalide.'; end if;
  if p_value::text ~* '"(image|url|lien)"\s*:\s*"(?!https://|/|")' then raise exception 'Une adresse d''image ou de lien doit commencer par https://'; end if;
  insert into public.site_content (key, draft, updated_by) values (p_key, p_value, auth.uid()) on conflict (key) do update set draft = excluded.draft, updated_at = now(), updated_by = excluded.updated_by;
  perform public._staff_log('contenu_brouillon', 'content', p_key, '{}');
end $f$;
create or replace function public.admin_content_publish(p_key text) returns void language plpgsql security definer set search_path to '' as $f$
declare v jsonb;
begin
  if not public.staff_can('content_publish') then raise exception 'Accès refusé.'; end if;
  update public.site_content set published = draft || jsonb_build_object('maj', to_char(now() at time zone 'Africa/Abidjan', 'YYYY-MM-DD')), published_at = now(), published_by = auth.uid() where key = p_key and draft is not null returning published into v;
  if v is null then raise exception 'Aucun brouillon à publier.'; end if;
  insert into public.site_content_history (key, value, by_user) values (p_key, v, auth.uid());
  perform public._staff_log('contenu_publie', 'content', p_key, '{}');
end $f$;
create or replace function public.admin_content_restore(p_history bigint) returns void language plpgsql security definer set search_path to '' as $f$
declare h public.site_content_history;
begin
  if not public.staff_can('content') then raise exception 'Accès refusé.'; end if;
  select * into h from public.site_content_history where id = p_history; if h.id is null then raise exception 'Version introuvable.'; end if;
  update public.site_content set draft = h.value, updated_at = now(), updated_by = auth.uid() where key = h.key;
  perform public._staff_log('contenu_version_reprise', 'content', h.key, jsonb_build_object('version', h.at));
end $f$;
drop policy if exists media_insert_site on storage.objects;
create policy media_insert_site on storage.objects for insert to authenticated with check (bucket_id = 'public-media' and name like 'site/%' and (select public.staff_can('content')));

-- 9. Notifications aux établissements (téléphones et ordinateurs où elles sont activées) ---------------------------------
alter table public.push_outbox drop constraint if exists push_outbox_kind_check;
alter table public.push_outbox add constraint push_outbox_kind_check check (kind in ('booking','payment','control','stock','cancel','daily','test','nuittea'));
create table if not exists public.platform_notifications (id uuid primary key default gen_random_uuid(), target text not null check (target in ('etablissements','equipe')), title text not null check (length(title) between 3 and 80), body text not null check (length(body) between 3 and 300), orgs uuid[], sent_to int not null, created_by uuid, created_at timestamptz not null default now(), push_from bigint, push_to bigint);
alter table public.platform_notifications enable row level security;
revoke all on public.platform_notifications from anon, authenticated;
create or replace function public.admin_notify(p_target text, p_title text, p_body text, p_orgs uuid[] default null) returns int language plpgsql security definer set search_path to '' as $f$
declare n int := 0; a bigint; b bigint;
begin
  if not public.staff_can('notify') then raise exception 'Accès refusé.'; end if;
  if public._rate_hit('adminnotify:' || auth.uid()::text, 10, interval '1 hour') then raise exception 'Trop d''envois : réessayez dans une heure.'; end if;
  if length(trim(coalesce(p_title, ''))) < 3 or length(trim(coalesce(p_body, ''))) < 3 then raise exception 'Indiquez un titre et un message.'; end if;
  if p_target = 'etablissements' then
    with i as (insert into public.push_outbox (organization_id, kind, title, body, url, roles)
      select o.id, 'nuittea', trim(p_title), trim(p_body), null, array['owner','admin','manager'] from public.organizations o where not o.is_test and (p_orgs is null or cardinality(p_orgs) = 0 or o.id = any (p_orgs)) returning id)
    select count(*), min(id), max(id) into n, a, b from i;
  elsif p_target = 'equipe' then
    perform public._alert('dashboard', trim(p_title), trim(p_body)); select count(*) into n from public.platform_staff where is_active;
  else raise exception 'Destinataires invalides.'; end if;
  if n = 0 then raise exception 'Aucun destinataire.'; end if;
  insert into public.platform_notifications (target, title, body, orgs, sent_to, created_by, push_from, push_to) values (p_target, trim(p_title), trim(p_body), p_orgs, n, auth.uid(), a, b);
  perform public._staff_log('notification_envoyee', 'notification', p_target, jsonb_build_object('titre', p_title, 'destinataires', n));
  return n;
end $f$;
create or replace function public.admin_notifications() returns jsonb language plpgsql stable security definer set search_path to '' as $f$
begin
  if not public.staff_can('notify') then raise exception 'Accès refusé.'; end if;
  return coalesce((select jsonb_agg(z) from (select jsonb_build_object('id', x.id, 'target', x.target, 'title', x.title, 'body', x.body, 'to', x.sent_to, 'at', x.created_at, 'who', coalesce(s.display_name, s.email),
      'waiting', (select count(*) from public.push_outbox p where p.kind = 'nuittea' and p.id between x.push_from and x.push_to and p.sent_at is null),
      'devices', (select coalesce(sum(p.sent_count), 0) from public.push_outbox p where p.kind = 'nuittea' and p.id between x.push_from and x.push_to)) z
    from public.platform_notifications x left join public.platform_staff s on s.user_id = x.created_by order by x.created_at desc limit 100) q), '[]');
end $f$;

-- 10. Exports et recherche ----------------------------------------------------------------------------------------------
create or replace function public.admin_export_log(p_what text, p_rows int, p_format text) returns void language plpgsql security definer set search_path to '' as $f$
begin
  if not public.staff_can('export') then raise exception 'L''export n''est pas autorisé pour votre rôle.'; end if;
  perform public._staff_log('export', 'export', left(p_what, 60), jsonb_build_object('lignes', p_rows, 'format', left(p_format, 10)));
end $f$;
create or replace function public.admin_search(p_q text) returns jsonb language plpgsql stable security definer set search_path to '' as $f$
declare v text := '%' || replace(replace(replace(lower(trim(coalesce(p_q, ''))), '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  if not public.staff_can('dashboard') then raise exception 'Accès refusé.'; end if;
  if length(trim(coalesce(p_q, ''))) < 2 then return '[]'; end if;
  return coalesce((select jsonb_agg(z) from (
    (select jsonb_build_object('t', 'etablissement', 'id', e.id, 'l', coalesce(e.public_name, e.name), 's', e.city) z from public.establishments e where public.staff_can('clients') and lower(coalesce(e.public_name, '') || ' ' || e.name) like v limit 6)
    union all (select jsonb_build_object('t', 'reservation', 'id', r.id, 'l', r.public_reference, 's', r.guest_name) from public.reservations r where public.staff_can('reservations') and r.source = 'naya' and lower(coalesce(r.public_reference, '') || ' ' || r.guest_name) like v order by r.created_at desc limit 6)
    union all (select jsonb_build_object('t', 'voyageur', 'id', t.user_id, 'l', coalesce(t.full_name, u.email), 's', u.email) from public.naya_travelers t join auth.users u on u.id = t.user_id where public.staff_can('travelers') and lower(coalesce(t.full_name, '') || ' ' || coalesce(u.email, '')) like v limit 6)) q), '[]');
end $f$;

-- 11. Droits d'appel : rien pour les visiteurs, sauf le contenu publié et le signalement d'un échec de connexion ---------------
do $g$
declare f text;
begin
  foreach f in array array['admin_session_open(text)','admin_sessions()','admin_session_close(uuid)','admin_dashboard(date,date)','admin_bookings(text,text,uuid,date,date,boolean,int,int)','admin_booking_detail(uuid)','admin_dispute_save(uuid,uuid,text,text,text,text)',
    'admin_transactions(date,date,text)','admin_refund_deadlines()','admin_travelers(text,int,int)','admin_traveler_detail(uuid)','admin_traveler_suspend(uuid,boolean,text)','admin_establishments()','admin_content()','admin_content_save(text,jsonb)','admin_content_publish(text)',
    'admin_content_restore(bigint)','admin_notify(text,text,text,uuid[])','admin_notifications()','admin_export_log(text,int,text)','admin_search(text)'] loop
    execute format('revoke all on function public.%s from public, anon; grant execute on function public.%s to authenticated, service_role', f, f);
  end loop;
end $g$;
revoke all on function public._refund_reminder(), public._refund_due(), public._audit_locked() from public, anon, authenticated;
revoke all on function public.admin_login_failed(text), public.site_content() from public;
grant execute on function public.admin_login_failed(text), public.site_content() to anon, authenticated, service_role;
