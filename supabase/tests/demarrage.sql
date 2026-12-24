-- À exécuter sur une copie de test uniquement.
begin;
do $t$ declare u uuid; o uuid; j json; k json; n int := 0; e text;
begin
  select user_id, organization_id into u, o from public.organization_members where is_active limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true); set local role authenticated;
  j := public.app_start('x');
  if (j->'member'->0->>'organization_id')::uuid <> o then raise exception 'membre'; end if; n := n + 1;
  if json_array_length(j->'rooms') <> (select count(*) from public.rooms where organization_id = o and is_active) then raise exception 'chambres'; end if; n := n + 1;
  if json_array_length(j->'ests') <> (select count(*) from public.establishments where organization_id = o and is_active) then raise exception 'établissements'; end if; n := n + 1;
  if (j->'overview')::jsonb is distinct from public.get_subscription_overview(o) then raise exception 'abonnement'; end if; n := n + 1;
  if exists (select 1 from json_array_elements(j->'rooms') r join public.rooms x on x.id = (r->>'id')::uuid where x.organization_id <> o) then raise exception 'fuite'; end if; n := n + 1;
  -- inconnu : rien d'un hôtel
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  k := public.app_start('x'); if json_array_length(k->'member') + json_array_length(k->'rooms') + json_array_length(k->'ests') + json_array_length(k->'org') <> 0 or k->>'overview' is not null then raise exception 'inconnu'; end if; n := n + 1;
  reset role; set local role anon; begin perform public.app_start('x'); e := 'OUVERT'; exception when insufficient_privilege then e := 'refusé'; end;
  if e <> 'refusé' then raise exception 'visiteur'; end if; n := n + 1; reset role;
  raise notice 'demarrage.sql : % / 7', n;
end $t$;
rollback;
