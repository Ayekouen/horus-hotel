// Nuittea Manager : partie « admin », chargée à la demande par index.html (voir mod()).
const ADM_TABS = [['apercu', 'Centre de contrôle'], ['clients', 'Clients'], ['paiements', 'Paiements'], ['naya', 'Nuittea'], ['formules', 'Formules'], ['lieux', 'Lieux']];
const admDays = (d) => d ? Math.ceil((new Date(d) - Date.now()) / 86400000) : null;
const admEnd = (c) => c.billing_cycle === 'trial' ? c.trial_end_at : c.period_end;
function admFlag(c){
  const left = admDays(admEnd(c)), idle = c.last_activity ? -admDays(c.last_activity) : null;
  if (c.status === 'suspended') return ['Suspendu', 'st-expired'];
  if (c.status === 'expired' || c.status === 'past_due' || (left !== null && left < 0 && c.billing_cycle !== 'free')) return ['Expiré', 'st-expired'];
  if (left !== null && left <= 7 && c.billing_cycle !== 'free') return [left <= 0 ? 'Expire aujourd’hui' : `Expire dans ${left} j`, 'st-pending'];
  if (idle === null || idle > 14) return ['Inactif', 'st-cancelled'];
  return ['OK', 'st-active'];
}
async function gpHookStatus(setup){
  const t = $('gpHookTxt'), btn = $('gpHookBtn'); if (!t) return;
  if (setup) { btn.disabled = true; t.textContent = 'Création du webhook chez Genius Pay…'; }
  const { data, error } = await sb.functions.invoke('geniuspay', { body: { action: setup ? 'webhook_setup' : 'webhook_status' } });
  if (!$('gpHookTxt')) return;
  btn.disabled = false;
  if (error) { t.textContent = await fnErr(error); btn.classList.remove('hidden'); btn.onclick = () => gpHookStatus(true); return; }
  if (data.active) { t.innerHTML = `<span style="color:var(--ok);font-weight:600">Notifications actives</span>${data.webhook_id ? ' · webhook n° ' + esc(data.webhook_id) : ''}${data.created_at ? ' · depuis le ' + new Date(data.created_at).toLocaleDateString('fr-FR') : ''}. Les paiements sont validés même si le client ne revient pas sur le site.`; btn.classList.add('hidden'); if (setup) toast('Notifications Genius Pay activées.'); }
  else { t.textContent = 'Inactives : un paiement n\'est validé que si le client revient sur le site après avoir payé.'; btn.classList.remove('hidden'); btn.onclick = () => gpHookStatus(true); }
}
async function renderAdmin(){
  const el = $('v-admin'); keepOrSkel(el);
  const tab = S._admTab || 'apercu';
  const [st, orgs, pend, plans, naya, npart, pset, cock] = await Promise.all([
    sb.rpc('admin_platform_stats'), sb.rpc('admin_orgs_overview'),
    sb.from('payments').select('id,created_at,amount,payment_method,billing_cycle,organization_id,organizations(name),plans(name)').eq('status', 'pending').order('created_at'),
    sb.from('plans').select('*').order('sort_order'), sb.rpc('admin_naya_overview', { p_month: S._admMonth || null }),
    sb.rpc('admin_naya_partners'), sb.from('platform_settings').select('key,value'),
    tab === 'apercu' ? sb.rpc('admin_cockpit') : Promise.resolve({ data: null })
  ]);
  const NP = (npart.data || []).filter(x => !x.is_test), PS = Object.fromEntries((pset.data || []).map(x => [x.key, x.value]));
  const comDue = NP.reduce((a, x) => a + Number(x.balance || 0), 0), comPaid = NP.reduce((a, x) => a + Number(x.paid || 0), 0), comLate = NP.reduce((a, x) => a + Number(x.overdue || 0), 0);
  if (st.error) { el.innerHTML = `<p class="muted">${esc(errMsg(st.error))}</p>`; return; }
  const s = st.data, C = orgs.data || [], P = pend.data || [], N = naya.data || { rows: [] };
  const k = (l, v, h) => `<div class="card kpi"><div class="l">${l}</div><div class="v">${v}</div>${h ? `<div class="muted" style="font-size:12px;margin-top:2px">${h}</div>` : ''}</div>`;
  const nayaDue = (N.rows || []).reduce((a, r) => a + Number(r.commission || 0), 0);
  const real = C.filter(c => !c.is_test), todo = real.filter(c => admFlag(c)[0] !== 'OK');
  const wa = (c, msg) => waPhone(c.phone) ? `<a class="small ghost btn" style="text-decoration:none;padding:6px 10px" target="_blank" rel="noopener" href="https://wa.me/${waPhone(c.phone)}?text=${encodeURIComponent(msg)}">WhatsApp</a>` : '';
  const tabs = `<div class="row" role="tablist" aria-label="Sections" style="gap:6px;flex-wrap:wrap;margin-bottom:18px">${ADM_TABS.map(([id, l]) => `<button role="tab" aria-selected="${tab === id}" class="small ${tab === id ? 'primary' : 'ghost'}" data-admtab="${id}">${l}${id === 'paiements' && P.length ? ` (${P.length})` : ''}${id === 'clients' && todo.length ? ` · ${todo.length} à suivre` : ''}</button>`).join('')}</div>`;
  let body = '';

  if (tab === 'apercu') {
    const K = cock.data || {}, PL = (plans.data || []).filter(x => x.is_active !== false);
    const go = (t, extra = '') => `data-go="${t}" ${extra}`;
    const paying = real.filter(c => ['monthly', 'yearly'].includes(c.billing_cycle) && c.status !== 'suspended');
    const susp = real.filter(c => c.status === 'suspended'), trials = real.filter(c => c.billing_cycle === 'trial');
    const exp7 = real.filter(c => { const l = admDays(admEnd(c)); return c.billing_cycle !== 'free' && l !== null && l >= 0 && l <= 7; });
    const diff = (K.signups_month || 0) - (K.signups_prev || 0);
    const rev = K.revenue_6m || [], rmax = Math.max(1, ...rev.map(x => Number(x.total) || 0));
    const MO = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
    const PCOL = ['#C9DDF0', '#8DBFE6', '#3F9ED8', '#2B7FC0', '#7FD1A8', '#F5B25C', '#C9A7F5'];
    const byPlan = PL.map((p, i) => ({ p, n: real.filter(c => c.plan_slug === p.slug).length, col: PCOL[i % PCOL.length] }));
    const TYPES = { hotel: 'Hôtels', residence: 'Résidences', appartement: 'Appartements', maison_hotes: 'Maisons d’hôtes' };
    const todoRows = [
      ...P.map(x => [`Paiement à valider : ${esc(x.organizations?.name || '')} · ${fcfa(x.amount)}`, go('paiements'), 'Valider']),
      ...exp7.map(c => [`${esc(c.name)} : ${c.billing_cycle === 'trial' ? 'essai' : 'abonnement'} expire ${admDays(admEnd(c)) <= 0 ? 'aujourd’hui' : 'dans ' + admDays(admEnd(c)) + ' j'}`, `data-manage="${esc(c.id)}"`, 'Gérer']),
      ...(K.low_reviews || []).map(v => [`Avis ${v.rating}/5 chez ${esc(v.org)}`, `data-manage="${esc(v.org_id)}"`, 'Voir']),
      ...(K.near_limit || []).map(x => [`${esc(x.name)} : ${x.rooms}/${x.max} chambres (${esc(x.plan)})`, `data-manage="${esc(x.id)}"`, 'Proposer']),
      ...(K.localities_pending ? [[`${K.localities_pending} lieu(x) proposé(s) à vérifier`, go('lieux'), 'Vérifier']] : []),
      ...(comLate > 0 ? [[`Commissions Nuittea en retard : ${fcfa(comLate)}`, go('naya'), 'Voir']] : [])
    ];
    const rk = K.requests_by_kind || {}, RK = { read: 'consultations', book: 'réservations', cancel: 'annulations', review: 'avis', loc: 'lieux' };
    const JK = { signup: '#6CC4F5', payment: '#7FD1A8', payment_pending: '#F5B25C', suspended: '#F49A8E', review: '#C9A7F5' };
    body = `<div class="ck" aria-label="Centre de contrôle">
      <div class="ck-top"><div><div class="ck-l">${new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</div><div style="font-size:20px;font-weight:700">Centre de contrôle</div></div>
        <span class="${todoRows.length ? 'ck-warn' : 'ck-ok'}">${todoRows.length ? plur(todoRows.length, 'action à faire', 'actions à faire') : 'Rien à traiter'}</span></div>
      <div class="ck-g4">
        <button class="ck-b" ${go('clients', 'data-fil="tous"')}><div class="ck-l">Comptes inscrits</div><div class="ck-v">${real.length}</div><div class="ck-s"><span class="${diff >= 0 ? 'up' : 'down'}">${K.signups_month || 0} ce mois</span> · ${K.signups_prev || 0} le mois dernier</div></button>
        <button class="ck-b" ${go('clients', 'data-fil="payant"')}><div class="ck-l">Comptes payants</div><div class="ck-v">${paying.length}</div><div class="ck-s">${real.length ? Math.round(paying.length / real.length * 100) : 0} % des comptes · ${trials.length} en essai</div></button>
        <button class="ck-b" ${go('paiements')}><div class="ck-l">Encaissé ce mois</div><div class="ck-v" style="color:var(--green)">${fcfa(s.revenue_current_month)}</div><div class="ck-s">Revenu récurrent ${fcfa(s.mrr)}</div></button>
        <button class="ck-b" ${go('clients', 'data-fil="suspendu"')}><div class="ck-l">Comptes suspendus</div><div class="ck-v" style="color:${susp.length ? '#F49A8E' : '#fff'}">${susp.length}</div><div class="ck-s">${s.trials_expired || 0} essai(s) expiré(s)</div></button>
      </div>
      <div class="ck-main">
        <div class="ck-b" style="cursor:default"><h3>À faire aujourd’hui</h3>
          ${todoRows.length ? todoRows.slice(0, 8).map(([t, a, l]) => `<div class="ck-row"><span>${t}</span><button ${a}>${l}</button></div>`).join('') + (todoRows.length > 8 ? `<div class="ck-row"><span class="ck-s">${plur(todoRows.length - 8, 'autre action', 'autres actions')}</span><button data-go="clients" data-fil="suivre">Tout voir</button></div>` : '') : '<p class="ck-empty">Aucune action en attente.</p>'}</div>
        <div class="ck-grid">
          <div class="ck-b" style="cursor:default"><h3>Comptes par formule</h3>
            <div class="ck-stack">${byPlan.filter(x => x.n).map(x => `<span style="flex:${x.n};background:${x.col}"></span>`).join('') || '<span style="flex:1;background:var(--navy, var(--ink))"></span>'}</div>
            <div class="ck-chips">${byPlan.map(x => `<button class="ck-chip" data-go="clients" data-fil="tous" data-plan="${esc(x.p.slug)}"><span class="ck-dot" style="background:${x.col}"></span>${esc(x.p.name)} ${x.n}</button>`).join('')}</div></div>
          <div class="ck-b" style="cursor:default"><h3>Encaissements sur 6 mois</h3>
            <div class="ck-bars">${rev.map((x, i) => `<button title="${fcfa(x.total)}" aria-label="${MO[+x.month.slice(5) - 1]} : ${fcfa(x.total)}" class="${i === rev.length - 1 ? 'cur' : ''}" data-go="paiements" style="height:${Math.max(4, Math.round((Number(x.total) || 0) / rmax * 100))}%"></button>`).join('')}</div>
            <div class="ck-mo">${rev.map(x => `<span>${MO[+x.month.slice(5) - 1]}</span>`).join('')}</div></div>
          <button class="ck-b" ${go('clients', 'data-fil="tous"')}><h3>Utilisation réelle</h3>
            <div class="ck-s">Actifs aujourd’hui : <strong style="color:#fff">${K.active_today || 0}</strong> · cette semaine : <strong style="color:#fff">${K.active_week || 0}</strong></div>
            <div class="ck-s">Jamais utilisés : <strong style="color:${K.never_used ? '#F5B25C' : '#fff'}">${K.never_used || 0}</strong> · chambres gérées : <strong style="color:#fff">${s.rooms || 0}</strong></div>
            <div class="ck-s">${Object.entries(K.by_type || {}).map(([k, n]) => `${TYPES[k] || esc(k)} ${n}`).join(' · ') || '—'}</div></button>
          <button class="ck-b" ${go('naya')}><h3>Nuittea.com</h3>
            <div class="ck-s">Réservations aujourd’hui : <strong style="color:#fff">${K.naya_today || 0}</strong> · ce mois : <strong style="color:#fff">${K.naya_month || 0}</strong></div>
            <div class="ck-s">Annulations du mois : <strong style="color:#fff">${K.naya_cancel_month || 0}</strong> · commissions dues : <strong style="color:#fff">${fcfa(comDue)}</strong></div>
            <div class="ck-s">Fiches incomplètes : <strong style="color:${K.listings_incomplete ? '#F5B25C' : '#fff'}">${K.listings_incomplete || 0}</strong></div></button>
          <div class="ck-b" style="cursor:default"><h3>Villes</h3>
            <div class="ck-chips">${(K.by_city || []).map(x => `<button class="ck-chip" data-go="clients" data-fil="tous" data-q="${esc(x.city === 'Non renseignée' ? '' : x.city)}">${esc(x.city)} ${x.count}</button>`).join('') || '<span class="ck-empty">Aucune donnée.</span>'}</div></div>
          <div class="ck-b" style="cursor:default"><h3>Sécurité · 24 heures</h3>
            <div class="ck-s">Requêtes surveillées : <strong style="color:#fff">${K.requests_24h || 0}</strong></div>
            <div class="ck-s">${Object.entries(rk).map(([k, n]) => `${RK[k] || esc(k)} ${n}`).join(' · ') || '—'}</div>
            <div class="ck-s">Pièces d’identité (30 j) : <strong style="color:#fff">${K.id_docs_30d || 0}</strong> opération(s)</div></div>
        </div>
      </div>
      <div class="ck-b" style="cursor:default;margin-top:10px"><h3>Journal récent</h3>
        ${(K.journal || []).length ? K.journal.map(j => `<div class="ck-j"><time>${dfr(String(j.at).slice(0, 10))}</time><span><span class="ck-dot" style="background:${JK[j.kind] || '#8A9BB0'}"></span>${esc(j.text)}</span></div>`).join('') : '<p class="ck-empty">Aucun événement.</p>'}</div>
    </div>`;
  }
  if (tab === 'clients') {
    const f = S._admFilter || 'tous';
    const FIL = { tous: 'Clients réels', essai: 'En essai', payant: 'Payants', gratuit: 'Gratuits', suspendu: 'Suspendus', suivre: 'À suivre', naya: 'Sur Nuittea', tests: 'Comptes de test' };
    const fp = S._admPlan || '';
    const keep = (c) => (f === 'tests') === !!c.is_test && (f === 'tous' || f === 'tests' || (f === 'essai' && c.billing_cycle === 'trial') || (f === 'payant' && ['monthly', 'yearly'].includes(c.billing_cycle)) || (f === 'gratuit' && c.billing_cycle === 'free') || (f === 'suivre' && admFlag(c)[0] !== 'OK') || (f === 'naya' && c.naya_listed) || (f === 'suspendu' && c.status === 'suspended')) && (!fp || c.plan_slug === fp);
    body = `${fp ? `<p class="muted" style="margin:0 0 10px">Formule : <strong>${esc(((plans.data || []).find(x => x.slug === fp) || {}).name || fp)}</strong> · <button class="small ghost" data-admplan="">Toutes les formules</button></p>` : ''}<div class="card"><div class="row between" style="margin-bottom:12px;flex-wrap:wrap;gap:8px"><div class="row" style="gap:6px;flex-wrap:wrap">${Object.entries(FIL).map(([id, l]) => `<button class="small ${f === id ? 'primary' : 'ghost'}" data-admfil="${id}">${l}</button>`).join('')}</div>
      <div class="row" style="gap:8px"><input id="subSearch" aria-label="Rechercher un client" placeholder="Nom, e-mail, ville…" style="max-width:240px"><button class="small primary" id="admNewTest">+ Compte de test</button></div></div>
      <div class="tablewrap"><table class="table"><thead><tr><th>Client</th><th>Formule</th><th>Échéance</th><th>Utilisation</th><th>Activité</th><th>Nuittea</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody id="subRows">
      ${C.filter(keep).map(c => { const fl = admFlag(c); return `<tr data-name="${esc([c.name, c.owner_email, c.city, c.staff_code].join(' ').toLowerCase())}">
        <td><strong>${esc(c.name)}</strong>${c.is_test ? ' <span class="pill st-trial">test</span>' : ''}<div class="muted" style="font-size:12px">${esc(c.owner_email || '')}${c.phone ? ' · ' + esc(c.phone) : ''}${c.city ? ' · ' + esc(c.city) : ''}</div><div class="muted" style="font-size:12px">Inscrit le ${date(c.created_at)} · code ${esc(c.staff_code || '—')}</div></td>
        <td>${esc(c.plan || '—')}<div class="muted" style="font-size:12px">${CYCLE[c.billing_cycle] || (c.billing_cycle === 'free' ? 'Gratuit' : esc(c.billing_cycle || ''))}${c.paid_total > 0 ? ' · payé ' + fcfa(c.paid_total) : ''}</div></td>
        <td><span class="pill ${fl[1]}">${esc(fl[0] === 'OK' ? (STATUS[c.status] || c.status) : fl[0])}</span><div class="muted" style="font-size:12px">${c.billing_cycle === 'free' ? 'sans échéance' : date(admEnd(c))}</div></td>
        <td style="font-size:13px">${c.establishments} étab. · ${c.rooms} ch.<br>${c.users} util. · ${c.reservations_30d} résa/30 j</td>
        <td style="font-size:13px">${c.last_activity ? date(c.last_activity) : '<span class="muted">aucune</span>'}<div class="muted" style="font-size:12px">connexion : ${c.owner_last_login ? date(c.owner_last_login) : '—'}</div></td>
        <td>${c.naya_listed ? `<span class="pill st-active">En ligne</span><div class="muted" style="font-size:12px">${c.naya_month} résa ce mois</div>` : '<span class="muted">—</span>'}</td>
        <td class="row">${wa(c, 'Bonjour, ici l’équipe Nuittea Manager. ')}<button class="small" data-manage="${esc(c.id)}">Gérer</button></td></tr>`; }).join('') || '<tr><td colspan="7" class="muted">Aucun client dans ce filtre.</td></tr>'}
      </tbody></table></div></div>`;
  }

  if (tab === 'paiements') {
    const { data: hist } = await sb.from('payments').select('id,created_at,paid_at,amount,payment_method,billing_cycle,status,transaction_reference,organizations(name),plans(name)').neq('status', 'pending').order('created_at', { ascending: false }).limit(100);
    body = `<div class="card" style="margin-bottom:16px"><h3 style="font-size:20px;margin-bottom:10px">À valider</h3>
      ${P.length === 0 ? '<p class="muted">Aucun paiement en attente.</p>' : `<div class="tablewrap"><table class="table"><thead><tr><th>Date</th><th>Client</th><th>Formule</th><th>Moyen</th><th>Montant</th><th>Référence de transaction</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody>
      ${P.map(p => `<tr><td>${date(p.created_at)}</td><td>${esc(p.organizations ? p.organizations.name : '')}</td><td>${esc(p.plans ? p.plans.name : '')} · ${CYCLE[p.billing_cycle]}</td><td>${METHOD[p.payment_method] || ''}</td><td><strong>${fcfa(p.amount)}</strong><div class="muted" style="font-size:12px">Réf. ${esc(String(p.id).slice(0,8).toUpperCase())}</div></td>
        <td><input aria-label="Référence de transaction" id="ref-${esc(p.id)}" placeholder="N° de reçu / transfert"></td>
        <td class="row"><button class="small primary" data-confirm="${esc(p.id)}">Valider</button><button class="small ghost" data-fail="${esc(p.id)}">Rejeter</button></td></tr>`).join('')}</tbody></table></div>`}</div>
      <div class="card"><h3 style="font-size:20px;margin-bottom:10px">Historique</h3>
      <div class="tablewrap"><table class="table"><thead><tr><th>Date</th><th>Client</th><th>Formule</th><th>Moyen</th><th>Statut</th><th class="r">Montant</th></tr></thead><tbody>
      ${(hist || []).map(p => `<tr><td>${date(p.paid_at || p.created_at)}</td><td>${esc(p.organizations ? p.organizations.name : '')}</td><td>${esc(p.plans ? p.plans.name : '')} · ${CYCLE[p.billing_cycle] || ''}</td><td>${METHOD[p.payment_method] || ''}${p.transaction_reference ? `<div class="muted" style="font-size:12px">${esc(p.transaction_reference)}</div>` : ''}</td><td>${{ succeeded: 'Validé', failed: 'Rejeté', cancelled: 'Annulé', refunded: 'Remboursé' }[p.status] || esc(p.status)}</td><td class="r">${fcfa(p.amount)}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Aucun paiement.</td></tr>'}</tbody></table></div></div>`;
  }

  if (tab === 'naya') {
    const msg = (x) => `Bonjour, ici l’équipe Nuittea. Votre solde de commissions Nuittea est de ${fcfa(x.balance)}${Number(x.overdue) > 0 ? ` (dont ${fcfa(x.overdue)} en retard)` : ''}. ${PS.naya_payment_instructions ? 'Modalités de paiement : ' + PS.naya_payment_instructions : 'Merci de procéder au règlement.'} Merci de votre confiance.`;
    const partners = `<div class="card" style="margin-bottom:16px"><div class="row between" style="margin-bottom:10px;flex-wrap:wrap;gap:8px"><h3 style="font-size:20px">Partenaires Nuittea</h3>
      <div class="row" style="gap:14px;font-size:14px"><span>Commissions gagnées <strong>${fcfa(NP.reduce((a, x) => a + Number(x.earned || 0), 0))}</strong></span></div></div>
      <div class="tablewrap"><table class="table"><thead><tr><th>Partenaire</th><th class="r">Séjours</th><th class="r">CA généré</th><th class="r">Commission</th></tr></thead><tbody>
      ${NP.map(x => `<tr><td><strong>${esc(x.name)}</strong>${x.listed ? '' : ' <span class="pill st-cancelled">hors ligne</span>'}<div class="muted" style="font-size:12px">${esc(x.email || '')}${x.phone ? ' · ' + esc(x.phone) : ''} · ${Number(x.commission_pct || 0)} %</div></td>
        <td class="r">${x.bookings_done}<div class="muted" style="font-size:12px">${x.bookings} au total</div></td><td class="r">${fcfa(x.revenue)}</td><td class="r">${fcfa(x.earned)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Aucun partenaire pour l’instant.</td></tr>'}
      </tbody></table></div>
      <p class="muted" style="font-size:12px;margin-top:8px">La commission sera retenue automatiquement par l’agrégateur de paiement au moment du paiement en ligne. Les comptes de test ne sont pas comptés.</p></div>`;
    const m = N.month || today().slice(0, 8) + '01';
    const listedEst = C.flatMap(c => (c.establishments_list || []).filter(e => e.listed || e.commission_pct != null).map(e => ({ ...e, org: c.name })));
    body = partners + `<div class="card" style="margin-bottom:16px"><div class="row between" style="margin-bottom:10px;flex-wrap:wrap;gap:8px"><h3 style="font-size:20px">Commissions Nuittea — ${new Date(m + 'T00:00:00').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</h3>
      <label class="row" style="gap:6px">Mois <input type="month" id="admMonth" value="${m.slice(0, 7)}" style="max-width:170px"></label></div>
      <p class="muted" style="margin-bottom:10px">Séjours Nuittea dont l’arrivée tombe dans le mois. Les demandes en attente et les annulations ne génèrent pas de commission.</p>
      <div class="tablewrap"><table class="table"><thead><tr><th>Établissement</th><th class="r">Réservations</th><th class="r">En attente</th><th class="r">Annulées</th><th class="r">Chiffre d’affaires</th><th class="r">Commission</th></tr></thead><tbody>
      ${(N.rows || []).map(r => `<tr><td><strong>${esc(r.establishment)}</strong><div class="muted" style="font-size:12px">${esc(r.organization)}</div></td><td class="r">${r.bookings}</td><td class="r">${r.pending}</td><td class="r">${r.cancelled}</td><td class="r">${fcfa(r.revenue)}</td><td class="r"><strong>${fcfa(r.commission)}</strong></td></tr>`).join('') || '<tr><td colspan="6" class="muted">Aucune réservation Nuittea ce mois.</td></tr>'}
      ${(N.rows || []).length ? `<tr><td colspan="5" class="r"><strong>Total dû</strong></td><td class="r"><strong>${fcfa(nayaDue)}</strong></td></tr>` : ''}</tbody></table></div></div>
      <div class="card"><h3 style="font-size:20px;margin-bottom:10px">Établissements inscrits sur Nuittea</h3>
      <div class="tablewrap"><table class="table"><thead><tr><th>Établissement</th><th>État</th><th>Commission</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody>
      ${listedEst.map(e => `<tr><td><strong>${esc(e.name)}</strong><div class="muted" style="font-size:12px">${esc(e.org)}${e.slug ? ` · <a href="${NAYA_URL}/hotel/${encodeURIComponent(e.slug)}" target="_blank" rel="noopener">voir la fiche</a>` : ''}</div></td>
        <td>${e.listed ? '<span class="pill st-active">En ligne</span>' : '<span class="pill st-cancelled">Retiré</span>'}</td>
        <td><div class="row" style="gap:6px"><input type="number" min="0" max="50" step="0.5" id="com-${esc(e.id)}" value="${e.commission_pct ?? 10}" aria-label="Commission ${esc(e.name)} en pourcentage" style="max-width:90px"> %<button class="small" data-setcom="${esc(e.id)}">OK</button></div></td>
        <td><button class="small ${e.listed ? 'ghost' : 'primary'}" data-listing="${esc(e.id)}" data-on="${e.listed ? '0' : '1'}">${e.listed ? 'Retirer de Nuittea' : 'Remettre en ligne'}</button></td></tr>`).join('') || '<tr><td colspan="4" class="muted">Aucun établissement ne s’est encore inscrit.</td></tr>'}</tbody></table></div></div>`;
  }

  if (tab === 'formules') {
    body = `<div class="card"><h3 style="font-size:20px;margin-bottom:10px">Formules et prix</h3>
      <div class="tablewrap"><table class="table"><thead><tr><th>Formule</th><th>Mensuel (FCFA)</th><th>Annuel (FCFA)</th><th>Chambres max</th><th>Utilisateurs max</th><th>Établ. max</th><th>Clients</th><th>Active</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody>
      ${(plans.data || []).map(p => `<tr><td><strong>${esc(p.name)}</strong>${p.is_trial ? ' <span class="muted">(essai)</span>' : ''}${p.is_public ? '' : ' <span class="muted">(cachée)</span>'}</td>
        <td><input type="number" min="0" id="pm-${esc(p.id)}" value="${p.monthly_price}" aria-label="Prix mensuel ${esc(p.name)}" style="max-width:120px"></td>
        <td><input type="number" min="0" id="py-${esc(p.id)}" value="${p.yearly_price ?? ''}" placeholder="Sur devis" aria-label="Prix annuel ${esc(p.name)}" style="max-width:120px"></td>
        <td><input type="number" min="1" id="pr-${esc(p.id)}" value="${p.max_rooms ?? ''}" placeholder="Illimité" aria-label="Chambres max ${esc(p.name)}" style="max-width:100px"></td>
        <td><input type="number" min="1" id="pu-${esc(p.id)}" value="${p.max_users ?? ''}" placeholder="Illimité" aria-label="Utilisateurs max ${esc(p.name)}" style="max-width:100px"></td>
        <td><input type="number" min="1" id="pe-${esc(p.id)}" value="${p.max_properties ?? ''}" placeholder="Illimité" aria-label="Établissements max ${esc(p.name)}" style="max-width:100px"></td>
        <td>${C.filter(c => c.plan_slug === p.slug).length}</td>
        <td><input type="checkbox" id="pa-${esc(p.id)}" ${p.is_active ? 'checked' : ''} aria-label="Formule ${esc(p.name)} active" style="width:22px;min-height:22px"></td>
        <td><button class="small" data-saveplan="${esc(p.id)}">Enregistrer</button></td></tr>`).join('')}
      </tbody></table></div><p class="muted" style="margin-top:10px">Un changement de prix s’applique aux nouveaux paiements ; les abonnements en cours gardent leur échéance.</p></div>`;
  }

  if (tab === 'lieux') {
    const { data: LX, error: lxErr } = await sb.rpc('admin_localities');
    const L = LX || [], f = S._lxFil || 'propose', q = _lxN(S._lxQ || '');
    const kinds = { ville: 'Ville', commune: 'Commune', quartier: 'Quartier' }, stl = { valide: 'Validé', propose: 'À valider', rejete: 'Rejeté' };
    const rows = L.filter(x => (f === 'all' || x.status === f) && (!q || _lxN(x.label + ' ' + (x.aliases || []).join(' ')).includes(q)));
    const nP = L.filter(x => x.status === 'propose').length;
    const opts = (sel) => L.filter(x => x.kind !== 'quartier' && x.status === 'valide').map(x => `<option value="${x.id}" ${sel === x.id ? 'selected' : ''}>${esc(x.label)}</option>`).join('');
    S._lxAll = L; S._lxOpts = opts;
    body = `<div class="card"><div class="row" style="justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:12px"><h3 style="font-size:20px;margin:0">Lieux (${L.length})</h3><button class="small primary" data-lxedit="">Ajouter un lieu</button></div>
      <p class="muted" style="margin:0 0 12px">Liste officielle des villes, communes et quartiers utilisée par les hôtels et la recherche Nuittea.com. Validez les quartiers proposés par les hôtels, ou fusionnez-les avec un lieu existant s’il s’agit d’un doublon.</p>
      <div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:12px">${[['propose', `À valider (${nP})`], ['valide', 'Validés'], ['rejete', 'Rejetés'], ['all', 'Tous']].map(([id, l]) => `<button class="small ${f === id ? 'primary' : 'ghost'}" data-lxfil="${id}">${l}</button>`).join('')}
        <input id="lxQ" placeholder="Rechercher…" value="${esc(S._lxQ || '')}" style="flex:1;min-width:160px;max-width:280px"></div>
      ${lxErr ? `<p class="muted">${esc(errMsg(lxErr))}</p>` : rows.length ? `<div class="tablewrap"><table class="table"><thead><tr><th>Lieu</th><th>Type</th><th>Statut</th><th>Hôtels</th><th>Proposé par</th><th>Carte</th><th></th></tr></thead><tbody>
      ${rows.slice(0, 300).map(x => `<tr><td><strong>${esc(x.name)}</strong><div class="muted" style="font-size:12px">${esc(x.label)}${(x.aliases || []).length ? ' · aussi : ' + esc(x.aliases.join(', ')) : ''}</div></td><td>${kinds[x.kind] || x.kind}</td><td>${stl[x.status] || x.status}</td><td>${x.hotels}</td><td>${esc(x.proposed_by || '—')}</td><td>${x.lat ? 'Oui' : '—'}</td>
        <td style="white-space:nowrap">${x.status === 'propose' ? `<button class="small primary" data-lxok="${x.id}">Valider</button> ` : ''}<button class="small ghost" data-lxedit="${x.id}">Modifier</button> <button class="small ghost" data-lxmerge="${x.id}">Fusionner</button></td></tr>`).join('')}
      </tbody></table></div>` : `<p class="muted">Aucun lieu dans cette liste.</p>`}</div>`;
  }

  el.innerHTML = `<div class="eyebrow">Administrateur plateforme</div><h1 style="font-size:34px;margin:4px 0 16px">Tableau de bord</h1>${tabs}${tab !== 'apercu' ? '<button class="small ghost adm-back" data-go="apercu">‹ Retour au centre de contrôle</button>' : ''}${tab === 'apercu' ? '<div class="card" id="gpHook" style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:16px"><div style="flex:1;min-width:220px"><b>Notifications Genius Pay</b><div class="muted" id="gpHookTxt" style="font-size:13px">Vérification…</div></div><button class="small primary hidden" id="gpHookBtn">Activer les notifications Genius Pay</button></div>' : ''}${body}`;
  if (tab === 'apercu') gpHookStatus();
  el.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { S._admTab = b.dataset.go; if (b.dataset.fil) S._admFilter = b.dataset.fil; S._admPlan = b.dataset.plan || ''; S._admQ = b.dataset.q || ''; renderAdmin().then(() => { window.scrollTo({ top: 0 }); const q = $('subSearch'); if (q && S._admQ) { q.value = S._admQ; q.dispatchEvent(new Event('input')); } }); });
  el.querySelectorAll('[data-admplan]').forEach(b => b.onclick = () => { S._admPlan = b.dataset.admplan; renderAdmin(); });
  el.querySelectorAll('[data-admtab]').forEach(b => b.onclick = () => { S._admTab = b.dataset.admtab; renderAdmin(); });
  if (typeof syncTabbar === 'function') syncTabbar();
  el.querySelectorAll('[data-lxfil]').forEach(b => b.onclick = () => { S._lxFil = b.dataset.lxfil; renderAdmin(); });
  if ($('lxQ')) { let t; $('lxQ').oninput = () => { clearTimeout(t); t = setTimeout(() => { S._lxQ = $('lxQ').value; const pos = $('lxQ').value.length; renderAdmin().then(() => { const i = $('lxQ'); if (i) { i.focus(); i.setSelectionRange(pos, pos); } }); }, 300); }; }
  el.querySelectorAll('[data-lxok]').forEach(b => b.onclick = async () => { const x = S._lxAll.find(y => y.id === b.dataset.lxok); b.disabled = true;
    const { error } = await sb.rpc('admin_locality_save', { p_id: x.id, p_kind: x.kind, p_name: x.name, p_parent: x.parent_id, p_aliases: x.aliases, p_lat: x.lat, p_lng: x.lng, p_status: 'valide' });
    if (error) { b.disabled = false; return toast(errMsg(error), true); } toast('Lieu validé.'); renderAdmin(); });
  el.querySelectorAll('[data-lxedit]').forEach(b => b.onclick = () => openLocalityEdit(S._lxAll.find(y => y.id === b.dataset.lxedit) || null));
  el.querySelectorAll('[data-lxmerge]').forEach(b => b.onclick = () => openLocalityMerge(S._lxAll.find(y => y.id === b.dataset.lxmerge)));
  el.querySelectorAll('[data-admfil]').forEach(b => b.onclick = () => { S._admFilter = b.dataset.admfil; renderAdmin(); });
  el.querySelectorAll('[data-manage]').forEach(b => b.onclick = () => openAdminClient(C.find(c => c.id === b.dataset.manage), plans.data || []));
  if ($('admNewTest')) $('admNewTest').onclick = openNewTestAccount;
  el.querySelectorAll('[data-cpay]').forEach(b => b.onclick = () => openCommissionPayment((npart.data || []).find(x => x.id === b.dataset.cpay)));
  if ($('psForm')) $('psForm').onsubmit = async (e) => { e.preventDefault();
    const d = Math.max(0, Math.min(60, parseInt($('psDel').value, 10) || 7));
    const { error } = await sb.from('platform_settings').upsert([{ key: 'naya_payment_instructions', value: $('psIns').value.trim() || null, updated_at: new Date().toISOString() }, { key: 'naya_payment_delay_days', value: String(d), updated_at: new Date().toISOString() }]);
    if (error) return toast(errMsg(error), true); toast('Modalités enregistrées : elles s’affichent chez vos partenaires.'); renderAdmin(); };
  const ss = $('subSearch'); if (ss) ss.oninput = (e) => { const q = e.target.value.toLowerCase(); $('subRows').querySelectorAll('tr[data-name]').forEach(r => r.classList.toggle('hidden', !r.dataset.name.includes(q))); };
  const am = $('admMonth'); if (am) am.onchange = () => { S._admMonth = am.value ? am.value + '-01' : null; renderAdmin(); };
  const num = (id) => { const v = $(id).value.trim(); return v === '' ? null : parseInt(v, 10); };
  el.querySelectorAll('[data-confirm]').forEach(b => b.onclick = async () => {
    const ref = $('ref-' + b.dataset.confirm).value.trim();
    if (!ref) return toast('Saisissez la référence de la transaction avant de valider.', true);
    b.disabled = true;
    const { data, error } = await sb.rpc('confirm_subscription_payment', { p_payment_id: b.dataset.confirm, p_transaction_reference: ref, p_payload: { validated_by: 'admin' } });
    if (error) { b.disabled = false; return toast(errMsg(error), true); }
    toast('Paiement validé – facture ' + (data.invoice || '') + ' émise.'); renderAdmin();
  });
  el.querySelectorAll('[data-fail]').forEach(b => b.onclick = async () => {
    if (!confirm('Rejeter ce paiement ?')) return;
    const { error } = await sb.rpc('fail_subscription_payment', { p_payment_id: b.dataset.fail, p_reason: 'Rejeté par l’administrateur' });
    if (error) return toast(errMsg(error), true); toast('Paiement rejeté.'); renderAdmin();
  });
  el.querySelectorAll('[data-setcom]').forEach(b => b.onclick = async () => {
    const v = Number($('com-' + b.dataset.setcom).value);
    const { error } = await sb.rpc('marketplace_set_commission', { p_establishment: b.dataset.setcom, p_pct: v });
    if (error) return toast(errMsg(error), true); toast(`Commission fixée à ${v} % pour les prochaines réservations.`);
  });
  el.querySelectorAll('[data-listing]').forEach(b => b.onclick = async () => {
    const on = b.dataset.on === '1';
    if (!on && !confirm('Retirer cet établissement de Nuittea ? Il ne recevra plus de réservations en ligne.')) return;
    const { error } = await sb.rpc('admin_marketplace_listing', { p_establishment: b.dataset.listing, p_listed: on });
    if (error) return toast(errMsg(error), true); toast(on ? 'Remis en ligne sur Nuittea.' : 'Retiré de Nuittea.'); renderAdmin();
  });
  el.querySelectorAll('[data-saveplan]').forEach(b => b.onclick = async () => {
    const id = b.dataset.saveplan;
    const { error } = await sb.from('plans').update({ monthly_price: num('pm-' + id) ?? 0, yearly_price: num('py-' + id), max_rooms: num('pr-' + id), max_users: num('pu-' + id), max_properties: num('pe-' + id), is_active: $('pa-' + id).checked }).eq('id', id);
    if (error) return toast(errMsg(error), true); toast('Formule enregistrée.');
  });
}
function openCommissionPayment(x){
  if (!x) return;
  modal(`<div class="eyebrow">Commission Nuittea</div><h2 style="font-size:22px;margin:4px 0 6px">Paiement reçu de ${esc(x.name)}</h2>
    <p class="muted" style="margin:0 0 12px">Solde actuel : <strong>${fcfa(x.balance)}</strong>${Number(x.overdue) > 0 ? ` (dont ${fcfa(x.overdue)} en retard)` : ''}.</p>
    <form id="cpF"><div class="row" style="gap:10px;flex-wrap:wrap"><div class="field" style="flex:1 1 140px"><label for="cpA">Montant reçu (F)</label><input id="cpA" type="number" min="1" value="${Math.round(Number(x.balance))}" required></div>
      <div class="field" style="flex:1 1 140px"><label for="cpM">Moyen</label><select id="cpM">${opt(METHOD, 'wave')}</select></div></div>
      <div class="field"><label for="cpR">Référence (facultatif)</label><input id="cpR" maxlength="80" placeholder="N° de transaction"></div>
      <div class="row" style="gap:8px"><button type="button" class="ghost" data-close>Annuler</button><button class="primary" style="flex:1">Enregistrer le paiement</button></div></form>`);
  $('cpF').onsubmit = async (e) => { e.preventDefault();
    const { error } = await sb.rpc('admin_record_commission_payment', { p_org: x.id, p_amount: +$('cpA').value, p_method: $('cpM').value, p_reference: $('cpR').value, p_note: null });
    if (error) return toast(errMsg(error), true); closeModal(); toast('Paiement enregistré : le solde du partenaire est mis à jour.'); renderAdmin(); };
}
function openNewTestAccount(){
  modal(`<div class="eyebrow">Compte de test</div><h2 style="font-size:22px;margin:4px 0 6px">Créer un hôtel de test</h2>
    <p class="muted" style="margin-bottom:14px">Un compte propriétaire est créé avec un hôtel et 4 chambres d’exemple. Il n’apparaît jamais dans la recherche Nuittea ni dans vos chiffres clients.</p>
    <form id="ntForm"><div class="field"><label for="ntName">Nom de l’hôtel</label><input id="ntName" maxlength="80" value="Hôtel test ${new Date().toLocaleDateString('fr-FR')}" required></div>
    <div class="field"><label for="ntCity">Ville</label><input id="ntCity" maxlength="60" value="Abidjan"></div>
    <div class="field"><label for="ntKind">Type</label><select id="ntKind"><option value="hotel">Hôtel (chambres)</option><option value="residence">Résidence meublée (studios, appartements)</option></select></div>
    <button class="primary" id="ntGo" type="submit">Créer le compte</button></form><div id="ntOut"></div>`);
  $('ntForm').onsubmit = async (e) => {
    e.preventDefault(); $('ntGo').disabled = true; $('ntGo').textContent = 'Création…';
    const { data, error } = await sb.functions.invoke('admin-tools', { body: { action: 'create_test_account', hotel: $('ntName').value, city: $('ntCity').value, kind: $('ntKind').value } });
    const err = error ? (await (error.context && error.context.json ? error.context.json().catch(() => null) : null) || {}).error || error.message : (data && data.error);
    if (err) { $('ntGo').disabled = false; $('ntGo').textContent = 'Créer le compte'; return toast(err, true); }
    $('ntForm').classList.add('hidden');
    const txt = `Nuittea Manager — compte de test\nLien : ${location.origin}${location.pathname}\nE-mail : ${data.email}\nMot de passe : ${data.password}\nHôtel : ${data.hotel}${data.staff_code ? '\nCode de l’établissement (personnel) : ' + data.staff_code : ''}`;
    $('ntOut').innerHTML = `<div class="card" style="background:var(--green-l,#eef4f1)"><strong>Compte créé.</strong> Notez ces identifiants : le mot de passe ne sera plus affiché.
      <pre style="white-space:pre-wrap;font-size:14px;margin:10px 0" id="ntTxt">${esc(txt)}</pre>
      <div class="row" style="gap:8px"><button class="small primary" id="ntCopy">Copier</button><button class="small ghost" id="ntClose">Fermer</button></div></div>`;
    $('ntCopy').onclick = async () => { try { await navigator.clipboard.writeText(txt); toast('Identifiants copiés.'); } catch (_) { toast('Copie impossible : sélectionnez le texte.', true); } };
    $('ntClose').onclick = () => { closeModal(); S._admTab = 'clients'; S._admFilter = 'tests'; renderAdmin(); };
  };
}
function openAdminClient(c, plans){
  if (!c) return;
  const fl = admFlag(c);
  const paid = plans.filter(p => p.is_active && !p.is_trial);
  modal(`<div class="eyebrow">Client</div><h2 style="font-size:24px;margin:4px 0 4px">${esc(c.name)}</h2>
    <p class="muted" style="margin-bottom:14px">${esc(c.owner_email || '')}${c.phone ? ' · ' + esc(c.phone) : ''} · <span class="pill ${fl[1]}">${esc(fl[0] === 'OK' ? (STATUS[c.status] || c.status) : fl[0])}</span></p>
    <div class="grid g5" style="margin-bottom:16px">
      <div class="card kpi"><div class="l">Formule</div><div class="v" style="font-size:18px">${esc(c.plan || '—')}</div><div class="muted" style="font-size:12px">${c.billing_cycle === 'free' ? 'sans échéance' : 'jusqu’au ' + date(admEnd(c))}</div></div>
      <div class="card kpi"><div class="l">Utilisation</div><div class="v" style="font-size:18px">${c.rooms} ch. · ${c.users} util.</div><div class="muted" style="font-size:12px">${c.reservations_30d} réservations sur 30 j</div></div>
      <div class="card kpi"><div class="l">Déjà payé</div><div class="v" style="font-size:18px">${fcfa(c.paid_total)}</div><div class="muted" style="font-size:12px">dernière activité ${c.last_activity ? date(c.last_activity) : '—'}</div></div>
    </div>
    <h3 style="font-size:17px;margin-bottom:8px">Changer la formule</h3>
    <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:6px">
      <label class="sr-only" for="acPlan">Formule</label><select id="acPlan">${paid.map(p => `<option value="${esc(p.slug)}" ${p.slug === c.plan_slug ? 'selected' : ''}>${esc(p.name)} — ${fcfa(p.monthly_price)}/mois</option>`).join('')}</select>
      <label class="sr-only" for="acCycle">Périodicité</label><select id="acCycle"><option value="monthly">Mensuel</option><option value="yearly">Annuel</option></select>
      <label class="sr-only" for="acMonths">Durée offerte ou payée</label><select id="acMonths">${[[1, '+1 mois'], [3, '+3 mois'], [6, '+6 mois'], [12, '+12 mois'], [0, 'Sans prolonger']].map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
      <button class="primary small" id="acSave">Appliquer</button></div>
    <p class="muted" style="font-size:12px;margin-bottom:16px">À utiliser pour un paiement reçu hors application, un geste commercial ou une migration. L’opération est tracée.</p>
    <h3 style="font-size:17px;margin-bottom:8px">Actions rapides</h3>
    <div class="row" style="gap:8px;flex-wrap:wrap">
      ${c.billing_cycle === 'trial' ? '<button class="small" id="acTrial">Prolonger l’essai de 15 jours</button>' : ''}
      ${['suspended', 'expired'].includes(c.status) ? '<button class="small primary" id="acOn">Réactiver 1 mois</button>' : '<button class="small ghost" id="acOff">Suspendre</button>'}
      ${waPhone(c.phone) ? `<a class="small ghost btn" style="text-decoration:none" target="_blank" rel="noopener" href="https://wa.me/${waPhone(c.phone)}">Écrire sur WhatsApp</a>` : ''}
      ${c.owner_email ? `<a class="small ghost btn" style="text-decoration:none" href="mailto:${esc(c.owner_email)}">Envoyer un e-mail</a>` : ''}
      <button class="small ghost" id="acTest">${c.is_test ? 'Marquer comme client réel' : 'Marquer comme compte de test'}</button>
    </div>`);
  const act = async (fn, args, ok) => { const { error } = await sb.rpc(fn, args); if (error) return toast(errMsg(error), true); toast(ok); closeModal(); renderAdmin(); };
  $('acSave').onclick = () => { const pl = $('acPlan').value, m = Number($('acMonths').value); if (confirm(`Passer « ${c.name} » en ${$('acPlan').selectedOptions[0].text.split(' — ')[0]}${m ? ` pour ${m} mois` : ''} ?`)) act('admin_change_plan', { p_org: c.id, p_plan_slug: pl, p_cycle: $('acCycle').value, p_months: m }, 'Formule mise à jour.'); };
  $('acTest').onclick = () => { if (confirm(c.is_test ? 'Considérer ce compte comme un vrai client ?' : 'Marquer comme compte de test ? Il n’apparaîtra plus dans la recherche Nuittea ni dans les chiffres clients.')) act('admin_set_test', { p_org: c.id, p_test: !c.is_test }, 'Mis à jour.'); };
  if ($('acTrial')) $('acTrial').onclick = () => act('admin_extend_trial', { p_org: c.id, p_days: 15 }, 'Essai prolongé de 15 jours.');
  if ($('acOn')) $('acOn').onclick = () => act('admin_set_subscription_status', { p_org: c.id, p_status: 'active', p_until: null, p_reason: null }, 'Abonnement réactivé.');
  if ($('acOff')) $('acOff').onclick = () => { const r = prompt('Motif de la suspension (visible dans l’historique) :', 'Impayé'); if (r !== null) act('admin_set_subscription_status', { p_org: c.id, p_status: 'suspended', p_until: null, p_reason: r || 'Suspension administrative' }, 'Client suspendu.'); };
}
