-- 101 : démarrage rapide de Nuittea Manager. Une seule lecture au lieu d'une dizaine à l'ouverture.
-- Lecture seule, exécutée avec les droits de la personne connectée (security invoker) : les règles RLS s'appliquent comme avant.
create or replace function public.app_start(p_legal text default null) returns json language plpgsql stable security invoker set search_path to '' as $f$
declare v_uid uuid := auth.uid(); v_m json; v_org uuid; v_role text; v_admin boolean;
begin
  if v_uid is null then raise exception 'Connexion requise.'; end if;
  select json_build_object('id', m.id, 'organization_id', m.organization_id, 'role', m.role, 'username', m.username, 'display_name', m.display_name, 'must_change_password', m.must_change_password, 'access_overrides', m.access_overrides,
      'organizations', (select json_build_object('name', o.name) from public.organizations o where o.id = m.organization_id)), m.organization_id, m.role
    into v_m, v_org, v_role from public.organization_members m where m.user_id = v_uid and m.is_active limit 1;
  v_admin := public.is_platform_admin();
  return json_build_object(
    'legal', coalesce((select json_agg(z) from (select a.id from public.legal_acceptances a where a.user_id = v_uid and a.version = p_legal limit 1) z), '[]'),
    'member', case when v_m is null then '[]'::json else json_build_array(v_m) end,
    'admin', v_admin, 'staff', public.staff_can('dashboard'),
    'plans', coalesce((select json_agg(p order by p.sort_order) from public.plans p where p.is_active and p.is_public), '[]'),
    'providers', coalesce((select json_agg(json_build_object('code', p.code, 'name', p.name, 'kind', p.kind, 'public_config', p.public_config) order by p.sort_order) from public.payment_providers p where p.is_active), '[]'),
    'overview', case when v_org is not null then public.get_subscription_overview(v_org) end,
    'overrides', case when v_org is not null then public.my_overrides(v_org) end,
    'annonces', case when v_org is not null then public.my_announcements(v_org) end,
    'org', coalesce((select json_agg(z) from (select o.display_currency, o.enabled_modules from public.organizations o where o.id = v_org) z), '[]'),
    'orgtest', coalesce((select json_agg(z) from (select o.is_test, o.name from public.organizations o where o.id = v_org) z), '[]'),
    'est1', coalesce((select json_agg(z) from (select e.id, e.property_type, e.public_phone, e.public_whatsapp from public.establishments e where e.organization_id = v_org order by e.created_at limit 1) z), '[]'),
    'ests', coalesce((select json_agg(z) from (select e.id, e.name, e.city, e.property_type, e.address, e.phone, e.slug, e.public_enabled, e.public_logo_url, e.public_phone, e.receipt_settings, e.locality_id, e.latitude from public.establishments e where e.organization_id = v_org and e.is_active order by e.created_at) z), '[]'),
    'rooms', coalesce((select json_agg(z) from (select r.id, r.number, r.room_type, r.base_rate, r.weekly_rate, r.monthly_rate, r.capacity, r.photos, r.housekeeping_status, r.is_active, r.establishment_id, r.floor from public.rooms r where r.organization_id = v_org and r.is_active order by r.number limit 1000) z), '[]'),
    'alertes', case when v_role in ('owner', 'admin') then (select count(*) from public.owner_alerts a where a.organization_id = v_org and a.read_at is null) end);
end $f$;
revoke all on function public.app_start(text) from public, anon;
grant execute on function public.app_start(text) to authenticated, service_role;
