-- 99 : journal complet de la console, index manquants, règles d'accès plus rapides, rappel quotidien complété.
-- Additif : aucune donnée existante n'est modifiée ni supprimée.

-- 1. Journal de la console : 8 fonctions d'administration y laissent désormais une trace.
do $m$
declare x record; d text; n text;
begin
  for x in select * from (values
    ('admin_change_plan(uuid,text,text,integer)', 'values (p_org, ''admin_plan_changed'', jsonb_build_object(''plan'', p_plan_slug, ''cycle'', p_cycle, ''months'', p_months), auth.uid());',
      'perform public._staff_log(''formule_modifiee'', ''organization'', p_org::text, jsonb_build_object(''formule'', p_plan_slug, ''periodicite'', p_cycle, ''mois'', p_months));'),
    ('admin_extend_trial(uuid,integer)', 'values (p_org, ''trial_extended'', jsonb_build_object(''days'', p_days), auth.uid());',
      'perform public._staff_log(''essai_prolonge'', ''organization'', p_org::text, jsonb_build_object(''jours'', p_days));'),
    ('admin_locality_merge(uuid,uuid)', 'delete from public.localities where id = p_from;',
      'perform public._staff_log(''lieu_fusionne'', ''locality'', p_into::text, jsonb_build_object(''ancien'', p_from, ''nom'', v_old, ''etablissements'', n));'),
    ('admin_locality_save(uuid,text,text,uuid,text[],double precision,double precision,text)', E'returning id into v_id;\n  end if;',
      'perform public._staff_log(case when p_id is null then ''lieu_ajoute'' else ''lieu_modifie'' end, ''locality'', v_id::text, jsonb_build_object(''nom'', p_name, ''statut'', p_status));'),
    ('admin_marketplace_listing(uuid,boolean)', 'from public.establishments where id = p_establishment;',
      'perform public._staff_log(case when p_listed then ''publication_retablie'' else ''publication_retiree'' end, ''establishment'', p_establishment::text);'),
    ('admin_record_commission_payment(uuid,numeric,text,text,text)', 'jsonb_build_object(''amount'', p_amount, ''method'', p_method, ''reference'', p_reference), auth.uid());',
      'perform public._staff_log(''commission_encaissee'', ''organization'', p_org::text, jsonb_build_object(''montant'', p_amount, ''moyen'', p_method, ''reference'', p_reference));'),
    ('admin_set_subscription_status(uuid,text,timestamp with time zone,text)', 'jsonb_build_object(''until'', p_until, ''reason'', p_reason), auth.uid());',
      'perform public._staff_log(case p_status when ''active'' then ''compte_reactive'' when ''suspended'' then ''compte_suspendu'' when ''cancelled'' then ''abonnement_resilie'' else ''abonnement_expire'' end, ''organization'', p_org::text, jsonb_build_object(''jusqu_au'', p_until, ''motif'', p_reason));'),
    ('admin_set_test(uuid,boolean)', '''{}''::jsonb, auth.uid());',
      'perform public._staff_log(case when p_test then ''compte_marque_test'' else ''compte_marque_reel'' end, ''organization'', p_org::text);')
  ) v(f, ancre, trace) loop
    d := pg_get_functiondef(('public.' || x.f)::regprocedure);
    if position('_staff_log' in d) > 0 then continue; end if;
    n := replace(d, x.ancre, x.ancre || E'\n  ' || x.trace);
    if n = d then raise exception 'Texte attendu absent : %', x.f; end if;
    if x.f like 'admin_locality_merge%' then
      n := replace(n, 'declare n int;', 'declare n int; v_old text;');
      n := replace(n, 'if p_from = p_into then', E'select name into v_old from public.localities where id = p_from;\n  if p_from = p_into then');
    end if;
    execute n;
  end loop;
end $m$;

-- 2. Un index pour chaque clé étrangère qui n'en a pas (recherches et suppressions plus rapides).
do $m$
declare x record;
begin
  for x in select c.conrelid::regclass t, (select relname from pg_class where oid = c.conrelid) rel, a.attname col
             from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
            where c.contype = 'f' and c.connamespace = 'public'::regnamespace and array_length(c.conkey, 1) = 1
              and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1]) loop
    execute format('create index if not exists %I on %s (%I)', left(x.rel || '_' || x.col, 56) || '_fk_idx', x.t, x.col);
  end loop;
end $m$;

-- 3. Deux règles d'accès : l'identité est calculée une fois par requête, plus une fois par ligne. Droits inchangés.
alter policy crmn_insert on public.crm_notes with check (
  ((select public.staff_can('crm')) or (select public.staff_can('clients'))) and author = (select auth.uid()));
alter policy crmt_all on public.crm_tasks
  using ((select public.staff_can('crm')) or (assignee = (select auth.uid()) and (select public.staff_can('dashboard'))))
  with check ((select public.staff_can('crm')) or (assignee = (select auth.uid()) and (select public.staff_can('dashboard'))));

-- 4. Rappel de 20 h : les arrivées dépassées s'ajoutent aux départs non enregistrés.
create or replace function public.push_daily() returns void language plpgsql security definer set search_path to '' as $f$
declare e record; v_cash boolean; v_out int; v_in int;
begin
  for e in select id, organization_id from public.establishments where is_active loop
    select exists (select 1 from public.cash_sessions c where c.establishment_id = e.id and c.closed_at is null) into v_cash;
    select count(*) filter (where r.status = 'checked_in' and r.check_out <= current_date),
           count(*) filter (where r.status in ('pending', 'confirmed') and r.check_in < current_date)
      into v_out, v_in from public.reservations r where r.establishment_id = e.id;
    if v_cash or v_out > 0 or v_in > 0 then
      perform public._push(e.organization_id, e.id, 'daily', 'Avant de fermer la journée',
        concat_ws(' · ', case when v_cash then 'caisse à clôturer' end, case when v_out > 0 then v_out || ' départ(s) à enregistrer' end,
                  case when v_in > 0 then v_in || ' arrivée(s) dépassée(s) à traiter' end),
        '?go=dashboard', array['owner','admin','manager']);
    end if;
  end loop;
end $f$;
revoke all on function public.push_daily() from public, anon, authenticated;
