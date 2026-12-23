do $test$
declare ok int := 0; ko text[] := '{}'; v_est uuid; v_org uuid; rm uuid[]; r uuid; r2 uuid; b uuid; b2 uuid; j jsonb; n numeric; n2 numeric; v_slug text; v_o2 uuid; t text;
begin
  select e.id, e.organization_id into v_est, v_org from public.establishments e join public.organizations o on o.id = e.organization_id where o.name = 'Hôtel Démo Nuittea' limit 1;
  select array_agg(id) into rm from (select id from public.rooms where establishment_id = v_est and is_active order by created_at, id limit 6) q;
  perform set_config('horus.marketplace', 'on', true);
  -- 1. paiement normal
  insert into public.reservations(establishment_id, room_id, guest_name, guest_phone, check_in, check_out, adults, nightly_rate, source, status, public_reference, commission_pct) values (v_est, rm[1], 'T1', '0700000001', current_date+400, current_date+402, 1, 10000, 'naya', 'pending', 'TST1', 8) returning id into r;
  insert into public.booking_payments(reservation_id, organization_id, establishment_id, kind, amount) values (r, v_org, v_est, 'full', 20000) returning id into b;
  j := public.confirm_booking_payment(b, 'G1', 'wave', 'live');
  if (select status from public.reservations where id=r)='confirmed' and j ? 'cash_movement_id' then ok:=ok+1; else ko:=array_append(ko,'normal '||j::text); end if;
  j := public.confirm_booking_payment(b, 'G1', 'wave', 'live');
  if j ? 'already_confirmed' then ok:=ok+1; else ko:=array_append(ko,'idempotence'); end if;
  -- 2. double paiement
  insert into public.booking_payments(reservation_id, organization_id, establishment_id, kind, amount) values (r, v_org, v_est, 'full', 20000) returning id into b2;
  j := public.confirm_booking_payment(b2, 'G2', 'wave', 'live');
  if (j->>'refund')='true' and (select count(*) from public.cash_movements where reservation_id=r)=1 then ok:=ok+1; else ko:=array_append(ko,'double '||j::text); end if;
  if exists(select 1 from public.email_outbox where subject like 'Remboursement à traiter : TST1%') then ok:=ok+1; else ko:=array_append(ko,'alerte'); end if;
  -- 3. acompte puis solde : accepté
  perform set_config('horus.marketplace', 'on', true);
  insert into public.reservations(establishment_id, room_id, guest_name, guest_phone, check_in, check_out, adults, nightly_rate, source, status, public_reference, commission_pct) values (v_est, rm[2], 'T3', '0700000003', current_date+400, current_date+402, 1, 10000, 'naya', 'confirmed', 'TST3', 8) returning id into r;
  insert into public.booking_payments(reservation_id, organization_id, establishment_id, kind, amount) values (r, v_org, v_est, 'deposit', 6000) returning id into b;
  insert into public.booking_payments(reservation_id, organization_id, establishment_id, kind, amount) values (r, v_org, v_est, 'full', 14000) returning id into b2;
  perform public.confirm_booking_payment(b, 'G3', null, 'live'); j := public.confirm_booking_payment(b2, 'G4', null, 'live');
  if j ? 'cash_movement_id' then ok:=ok+1; else ko:=array_append(ko,'acompte+solde '||j::text); end if;
  -- 4. expirée automatiquement, chambre libre : rouverte
  perform set_config('horus.marketplace', 'on', true);
  insert into public.reservations(establishment_id, room_id, guest_name, guest_phone, check_in, check_out, adults, nightly_rate, source, status, public_reference, commission_pct) values (v_est, rm[3], 'T4', '0700000004', current_date+400, current_date+402, 1, 10000, 'naya', 'pending', 'TST4', 8) returning id into r;
  insert into public.booking_payments(reservation_id, organization_id, establishment_id, kind, amount) values (r, v_org, v_est, 'deposit', 6000) returning id into b;
  update public.reservations set payment_due_at = now() - interval '1 hour' where id = r;
  perform public.expire_unpaid_online_bookings();
  if (select status from public.reservations where id=r)='cancelled' then ok:=ok+1; else ko:=array_append(ko,'expiration'); end if;
  j := public.confirm_booking_payment(b, 'G5', null, 'live');
  if (select status from public.reservations where id=r)='confirmed' and j ? 'cash_movement_id' then ok:=ok+1; else ko:=array_append(ko,'reouverture '||j::text); end if;
  -- 5. expirée, chambre reprise : remboursement
  perform set_config('horus.marketplace', 'on', true);
  insert into public.reservations(establishment_id, room_id, guest_name, guest_phone, check_in, check_out, adults, nightly_rate, source, status, public_reference, commission_pct) values (v_est, rm[4], 'T5', '0700000005', current_date+400, current_date+402, 1, 10000, 'naya', 'pending', 'TST5', 8) returning id into r;
  insert into public.booking_payments(reservation_id, organization_id, establishment_id, kind, amount) values (r, v_org, v_est, 'deposit', 6000) returning id into b;
  update public.reservations set payment_due_at = now() - interval '1 hour' where id = r;
  perform public.expire_unpaid_online_bookings();
  perform set_config('horus.marketplace', 'on', true);
  insert into public.reservations(establishment_id, room_id, guest_name, guest_phone, check_in, check_out, adults, nightly_rate, source, status, public_reference, commission_pct) values (v_est, rm[4], 'T5b', '0700000006', current_date+401, current_date+403, 1, 10000, 'naya', 'confirmed', 'TST5B', 8) returning id into r2;
  j := public.confirm_booking_payment(b, 'G6', null, 'live');
  if (j->>'refund')='true' and (select status from public.reservations where id=r)='cancelled' and (select status from public.reservations where id=r2)='confirmed' and (select status from public.booking_payments where id=b)='succeeded' then ok:=ok+1; else ko:=array_append(ko,'chambre reprise '||j::text); end if;
  -- 6. annulée par le voyageur : jamais rouverte
  perform set_config('horus.marketplace', 'on', true);
  insert into public.reservations(establishment_id, room_id, guest_name, guest_phone, check_in, check_out, adults, nightly_rate, source, status, public_reference, commission_pct) values (v_est, rm[5], 'T6', '0700000007', current_date+400, current_date+402, 1, 10000, 'naya', 'cancelled', 'TST6', 8) returning id into r;
  insert into public.booking_payments(reservation_id, organization_id, establishment_id, kind, amount) values (r, v_org, v_est, 'full', 20000) returning id into b;
  j := public.confirm_booking_payment(b, 'G7', null, 'live');
  if (j->>'refund')='true' and (select status from public.reservations where id=r)='cancelled' then ok:=ok+1; else ko:=array_append(ko,'annulée voyageur'); end if;
  -- 7. reversement : remboursements exclus (20000 + 6000 + 14000 + 6000)
  select coalesce(sum(amount),0) into n from public.booking_payments where organization_id=v_org and status='succeeded' and environment='live' and refund_status is null;
  if n = 46000 and (public._payout_amounts(v_org)->>'pending')::numeric = 46000 then ok:=ok+1; else ko:=array_append(ko,'reversement '||n||' '||(public._payout_amounts(v_org)->>'pending')); end if;
  -- 8. commission : confirmée non honorée exclue, arrivée comptée
  n := public._commission_due(v_org);
  perform set_config('horus.marketplace', 'on', true);
  insert into public.reservations(establishment_id, room_id, guest_name, guest_phone, check_in, check_out, adults, nightly_rate, source, status, public_reference, commission_pct) values (v_est, rm[6], 'T8', '0700000008', current_date-500, current_date-498, 1, 10000, 'naya', 'confirmed', 'TST8', 8) returning id into r;
  n2 := public._commission_due(v_org);
  if n2 = n then ok:=ok+1; else ko:=array_append(ko,'commission confirmée'); end if;
  update public.reservations set status='checked_in' where id=r;
  if public._commission_due(v_org) = n + 1600 then ok:=ok+1; else ko:=array_append(ko,'commission arrivée '||public._commission_due(v_org)); end if;
  -- 9. publication selon la formule
  select e.slug, e.organization_id into v_slug, v_o2 from public.establishments e join public.marketplace_listings l on l.establishment_id=e.id where e.slug='hotel-noel-lux';
  if (public._market_est(v_slug)).id is not null and jsonb_array_length(public.market_search())>=1 then ok:=ok+1; else ko:=array_append(ko,'publication Premium'); end if;
  update public.organizations set admin_overrides = coalesce(admin_overrides,'{}'::jsonb) || '{"features_remove":["online_booking"]}'::jsonb where id=v_o2;
  if (public._market_est(v_slug)).id is null and not public.market_search()::text like '%hotel-noel-lux%' then ok:=ok+1; else ko:=array_append(ko,'publication sans droit'); end if;
  -- 10. adresse
  perform set_config('request.headers','{"x-forwarded-for":"1.1.1.1, 9.9.9.9","cf-connecting-ip":"9.9.9.9"}',true);
  if public._client_ip()='9.9.9.9' then ok:=ok+1; else ko:=array_append(ko,'ip'); end if;
  perform set_config('request.headers','{"x-forwarded-for":"8.8.8.8"}',true);
  if public._client_ip()='8.8.8.8' then ok:=ok+1; else ko:=array_append(ko,'ip repli'); end if;
  -- 11. droits
  if not has_function_privilege('anon','public.reconcile_booking_payments(integer)','execute') and not has_function_privilege('authenticated','public.reconcile_booking_payments(integer)','execute')
     and not has_function_privilege('anon','public.admin_booking_refund_done(uuid,text)','execute') and not has_function_privilege('authenticated','public.confirm_booking_payment(uuid,text,text,text)','execute') then ok:=ok+1; else ko:=array_append(ko,'droits'); end if;
  begin perform public.admin_booking_refund_done(b,'REF123'); ko:=array_append(ko,'remboursement sans droit'); exception when others then if sqlerrm like 'Accès refusé%' then ok:=ok+1; else ko:=array_append(ko,sqlerrm); end if; end;
  raise exception 'TEST_RESULT réussis=% échecs=% %', ok, coalesce(array_length(ko,1),0), array_to_string(ko,' | ');
end $test$;
