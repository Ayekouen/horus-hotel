do $test$
declare ok int := 0; ko text[] := '{}'; v_est uuid; v_org uuid; rm uuid[]; r uuid; b uuid; b2 uuid; j jsonb; n int; v_adm uuid; v_trav uuid; a0 numeric; c0 int;
begin
  select e.id, e.organization_id into v_est, v_org from public.establishments e join public.organizations o on o.id = e.organization_id where o.name = 'Hôtel Démo Nuittea' limit 1;
  select array_agg(id) into rm from (select id from public.rooms where establishment_id = v_est and is_active order by created_at, id limit 6) q;
  select user_id into v_adm from public.platform_admins limit 1;
  select u.id into v_trav from auth.users u where not exists (select 1 from public.organization_members m where m.user_id = u.id) and u.id <> v_adm limit 1;
  if v_trav is null then select u.id into v_trav from auth.users u where not exists (select 1 from public.organization_members m where m.user_id = u.id and m.organization_id = v_org) and u.id <> v_adm limit 1; end if;
  a0 := (public._payout_amounts(v_org)->>'released')::numeric;
  -- A. annulée par le voyageur dans les délais, par la vraie fonction
  perform set_config('horus.marketplace', 'on', true);
  insert into public.reservations(establishment_id, room_id, guest_name, guest_phone, check_in, check_out, adults, nightly_rate, source, status, public_reference, commission_pct, naya_user_id) values (v_est, rm[1], 'A', '0700000001', current_date+400, current_date+402, 1, 10000, 'naya', 'confirmed', 'TSTA', 8, v_trav) returning id into r;
  insert into public.booking_payments(reservation_id, organization_id, establishment_id, kind, amount) values (r, v_org, v_est, 'full', 20000) returning id into b;
  perform public.confirm_booking_payment(b, 'GA', null, 'live'); perform set_config('horus.marketplace', 'off', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_trav, 'role', 'authenticated')::text, true);
  j := public.market_cancel_booking('TSTA'); perform set_config('request.jwt.claims', '', true);
  if (j->>'ok')='true' and (j->>'refund')::int=20000 and (j->>'paid')::int=20000 then ok:=ok+1; else ko:=array_append(ko,'A '||j::text); end if;
  -- B. annulée à moins de 24 h : première nuit due
  perform set_config('horus.marketplace', 'on', true);
  insert into public.reservations(establishment_id, room_id, guest_name, guest_phone, check_in, check_out, adults, nightly_rate, source, status, public_reference, commission_pct) values (v_est, rm[2], 'B', '0700000002', current_date-600, current_date-598, 1, 10000, 'naya', 'confirmed', 'TSTB', 8) returning id into r;
  insert into public.booking_payments(reservation_id, organization_id, establishment_id, kind, amount) values (r, v_org, v_est, 'full', 20000) returning id into b2;
  perform public.confirm_booking_payment(b2, 'GB', null, 'live');
  update public.reservations set status='cancelled', notes='Annulée par le voyageur sur NAYA' where id=r;
  if (select refund_amount from public.booking_payments where id=b2)=10000 and (select refund_status from public.booking_payments where id=b2)='a_traiter' then ok:=ok+1; else ko:=array_append(ko,'B'); end if;
  if (public._payout_amounts(v_org)->>'released')::numeric = a0 + 10000 then ok:=ok+1; else ko:=array_append(ko,'B reversement '||(public._payout_amounts(v_org)->>'released')); end if;
  -- C. non-présentation avec acompte inférieur à une nuit : rien à rembourser
  perform set_config('horus.marketplace', 'on', true);
  insert into public.reservations(establishment_id, room_id, guest_name, guest_phone, check_in, check_out, adults, nightly_rate, source, status, public_reference, commission_pct) values (v_est, rm[3], 'C', '0700000003', current_date-600, current_date-598, 1, 10000, 'naya', 'confirmed', 'TSTC', 8) returning id into r;
  insert into public.booking_payments(reservation_id, organization_id, establishment_id, kind, amount) values (r, v_org, v_est, 'deposit', 6000) returning id into b2;
  perform public.confirm_booking_payment(b2, 'GC', null, 'live');
  update public.reservations set status='no_show' where id=r;
  if exists(select 1 from public.booking_payments where id=b2 and refund_amount=0 and refund_status is null) and (public._payout_amounts(v_org)->>'released')::numeric = a0 + 16000 then ok:=ok+1; else ko:=array_append(ko,'C'); end if;
  -- D. annulée par l'établissement : tout rembourser ; puis rétablie : remboursement levé
  perform set_config('horus.marketplace', 'on', true);
  insert into public.reservations(establishment_id, room_id, guest_name, guest_phone, check_in, check_out, adults, nightly_rate, source, status, public_reference, commission_pct) values (v_est, rm[4], 'D', '0700000004', current_date+400, current_date+402, 1, 10000, 'naya', 'confirmed', 'TSTD', 8) returning id into r;
  insert into public.booking_payments(reservation_id, organization_id, establishment_id, kind, amount) values (r, v_org, v_est, 'deposit', 6000) returning id into b2;
  perform public.confirm_booking_payment(b2, 'GD', null, 'live');
  update public.reservations set status='cancelled' where id=r;
  if (select refund_amount from public.booking_payments where id=b2)=6000 then ok:=ok+1; else ko:=array_append(ko,'D'); end if;
  update public.reservations set status='confirmed' where id=r;
  if exists(select 1 from public.booking_payments where id=b2 and refund_status is null and refund_amount is null) then ok:=ok+1; else ko:=array_append(ko,'D rétablie'); end if;
  -- E. administrateur sans facteur : accès conservé ; liste et remboursement ; caisse mise à jour
  perform set_config('request.jwt.claims', json_build_object('sub', v_adm, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  if not exists(select 1 from auth.mfa_factors where user_id=v_adm and status='verified') then
    if public.is_platform_admin() and public.staff_can('finance') then ok:=ok+1; else ko:=array_append(ko,'E accès'); end if;
    if public.admin_refunds()::text like '%TSTA%' then ok:=ok+1; else ko:=array_append(ko,'E liste'); end if;
    perform public.admin_booking_refund_done(b, 'WAVE-123');
    if (select refund_status from public.booking_payments where id=b)='rembourse' and exists(select 1 from public.cash_movements where kind='refund' and amount=20000 and reference='WAVE-123') then ok:=ok+1; else ko:=array_append(ko,'E remboursé '||coalesce((select detail::text from public.platform_audit where action='remboursement_effectue' order by 1 desc limit 1),'')); end if;
    begin perform public.admin_booking_refund_done(b, 'WAVE-123'); ko:=array_append(ko,'E deux fois'); exception when others then ok:=ok+1; end;
    -- F. facteur activé : code exigé
    insert into auth.mfa_factors(id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret) values (gen_random_uuid(), v_adm, 'essai', 'totp', 'verified', now(), now(), 'X');
    if not public.is_platform_admin() and not public.staff_can('finance') then ok:=ok+1; else ko:=array_append(ko,'F sans code'); end if;
    perform set_config('request.jwt.claims', json_build_object('sub', v_adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    if public.is_platform_admin() and public.staff_can('finance') then ok:=ok+1; else ko:=array_append(ko,'F avec code'); end if;
  else ko:=array_append(ko,'facteur déjà présent'); end if;
  -- G. un voyageur n'a aucun accès
  perform set_config('request.jwt.claims', json_build_object('sub', v_trav, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  begin perform public.admin_refunds(); ko:=array_append(ko,'G liste'); exception when others then ok:=ok+1; end;
  if not has_function_privilege('anon','public.admin_refunds()','execute') and not has_function_privilege('authenticated','public._mfa_ok()','execute') then ok:=ok+1; else ko:=array_append(ko,'G droits'); end if;
  raise exception 'TEST_RESULT réussis=% échecs=% %', ok, coalesce(array_length(ko,1),0), array_to_string(ko,' | ');
end $test$;
