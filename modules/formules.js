// Nuittea Manager : partie « formules », chargée à la demande par index.html (voir mod()).
function renderTarifs(){
  const o = S.overview || {}; const cur = o.plan || {};
  const trial = S.plans.find(p => p.is_trial);
  const paid = S.plans.filter(p => !p.is_trial && !p.is_quote_based);
  const ent = S.plans.find(p => p.is_quote_based);
  const y = S.cycle === 'yearly';
  const cards = paid.map(p => {
    const isCur = cur.id === p.id && o.billing_cycle === S.cycle && o.status !== 'expired';
    const save = p.monthly_price * 12 - (p.yearly_price || 0);
    const label = isCur ? 'Formule actuelle' : (o.billing_cycle && o.billing_cycle !== 'trial' ? 'Passer à cette formule' : 'Choisir cette formule');
    const prev = paid[paid.indexOf(p) - 1];
    const feats = (p.features || []).filter(f => !prev || !(prev.features || []).includes(f)).filter(f => !masque(FEAT_MASQ[f])).slice(0, 9).map(f => `<li>${esc(FEAT[f] || f)}</li>`).join('');
    return `<div class="plan ${p.is_recommended ? 'reco' : ''}">
      ${p.is_recommended ? '<div class="badge">RECOMMANDÉ</div>' : ''}
      <h3 style="font-size:24px">${esc(p.name)}</h3>
      <div class="muted" style="font-size:13px">${p.max_rooms ? "Jusqu'à " + p.max_rooms + ' chambres' : 'Chambres illimitées'} · ${p.max_users ? p.max_users + ' utilisateurs' : 'utilisateurs illimités'} · ${p.max_properties ? p.max_properties + ' établissement' + (p.max_properties > 1 ? 's' : '') : 'établissements illimités'}</div>
      <div>${Number(p.monthly_price) === 0 ? '<span class="price">Gratuit</span> <span class="muted" style="font-size:13px">à vie</span>' : `${y && save > 0 ? `<s class="muted" style="font-size:14px;display:block">${fcfa(p.monthly_price * 12).replace(' FCFA','')}</s>` : ''}<span class="price">${fcfa(y ? p.yearly_price : p.monthly_price).replace(' FCFA','')}</span> <span class="muted" style="font-size:13px">FCFA / ${y ? 'an' : 'mois'}</span>`}</div>
      <div class="save">${y && save > 0 ? 'Économisez ' + fcfa(save) + ' avec l’annuel' : ''}</div>
      ${Number(p.monthly_price) === 0 ? `<button disabled>${o.billing_cycle === 'free' ? 'Formule actuelle' : 'Automatique après l’essai'}</button>` : `<button data-checkout="${esc(p.slug)}" ${isCur ? 'disabled' : ''}>${label}</button>`}
      <ul>${prev ? '<li>Tout ' + esc(prev.name) + ' +</li>' : ''}${feats || (prev ? `<li>Jusqu’à ${p.max_rooms || '∞'} chambres et ${p.max_users || '∞'} utilisateurs</li>` : '')}</ul>
    </div>`;
  }).join('');
  $('v-tarifs').innerHTML = `
    <div style="text-align:center;margin-bottom:26px">
      <div class="authlogo"><svg width="36" height="36" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="16" fill="#3F9ED8"/><path d="M19 47V17h7l13 17V17h7v30h-7L26 30v17z" fill="#fff"/></svg><span>Nuittea<b>Manager</b></span></div>
      <h1 style="font-size:clamp(28px,4vw,42px);margin:8px 0">Choisissez la formule adaptée à votre établissement</h1>
      <p class="muted" style="margin:0 0 16px">Vos données sont toujours conservées, même après expiration.</p>
      <div class="toggle" role="group" aria-label="Périodicité">
        <button class="${y ? '' : 'on'}" data-cycle="monthly">Mensuel</button>
        <button class="${y ? 'on' : ''}" data-cycle="yearly">Annuel · jusqu’à 1 mois offert</button>
      </div>
    </div>
    <div class="grid tarif-grid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,178px),1fr));align-items:stretch;margin-bottom:18px;gap:12px">${cards}</div>
    <div class="grid g2">
      ${trial ? `<div class="card row between"><div><h3 style="font-size:20px">${esc(trial.name)} · ${trial.trial_days} jours</h3><div class="muted" style="font-size:14px">0 FCFA · toutes les fonctions · chambres illimitées · ${trial.max_users} utilisateurs · 1 caisse</div></div>
        <button class="${o.billing_cycle === 'trial' ? '' : 'ghost'}" disabled>${o.billing_cycle === 'trial' ? 'Essai en cours' : 'Essai déjà utilisé'}</button></div>` : ''}
      ${ent ? `<div class="card row between" style="background:var(--ink);color:#fff;border-color:var(--ink)"><div><h3 style="font-size:20px">${esc(ent.name)}</h3><div style="font-size:14px;color:var(--muted)">Sur devis · ${esc(ent.description || '')}</div></div>
        <button class="gold" data-quote>Demander un devis</button></div>` : ''}
    </div>`;
  $('v-tarifs').querySelectorAll('[data-cycle]').forEach(b => b.onclick = () => { S.cycle = b.dataset.cycle; renderTarifs(); });
  $('v-tarifs').querySelectorAll('[data-checkout]').forEach(b => b.onclick = () => openCheckout(b.dataset.checkout, S.cycle));
  const q = $('v-tarifs').querySelector('[data-quote]');
  if (q) q.onclick = () => modal(`<h2 style="font-size:24px;margin-bottom:10px">Formule ${esc(ent.name)}</h2><p class="muted">La formule ${esc(ent.name)} est établie sur devis selon le nombre d'établissements, de villes et les intégrations souhaitées. Votre demande est à adresser à l'administrateur de la plateforme, qui activera la formule après accord.</p><button class="primary" data-close>Fermer</button>`);
}
let PAY_ONLINE = false;
function openCheckout(slug, cycle){
  PAY_ONLINE = S.providers.some(p => p.code === 'geniuspay');
  if (!['owner','admin'].includes(S.member.role)) return toast("Seul le propriétaire ou un administrateur peut gérer l'abonnement.", true);
  const p = S.plans.find(x => x.slug === slug); if (!p) return;
  let months = 1;
  const amt = () => cycle === 'yearly' ? p.yearly_price : p.monthly_price * months;
  const opts = S.providers.map(pr => `<option value="${esc(pr.code)}">${esc(pr.name)}</option>`).join('');
  modal(`<h2 style="font-size:24px">${esc(p.name)} · ${CYCLE[cycle]}</h2>
    ${cycle === 'monthly' ? `<div class="field" style="margin-top:12px"><label for="payMonths">Durée</label><select id="payMonths">${[1, 2, 3, 6, 9].map(m => `<option value="${m}">${m} mois · ${fcfa(p.monthly_price * m)}</option>`).join('')}</select></div>` : ''}
    <p style="font-size:28px;font-weight:700;margin:10px 0 2px" id="payAmt">${fcfa(amt())}</p>
    <p class="muted" style="margin:0 0 16px" id="payDur">${cycle === 'yearly' ? 'Valable 1 an' : 'Valable 1 mois'} à compter de l'activation.</p>
    ${!PAY_ONLINE ? `<div class="card" style="background:var(--green-l);border-color:var(--green-l);margin:0 0 14px;padding:14px 16px"><strong>Paiement en ligne bientôt disponible</strong><p class="muted" style="margin:6px 0 0;font-size:14px">Wave, Orange Money, MTN, Moov et carte bancaire arrivent prochainement. En attendant, demandez l’activation : notre équipe vous contacte pour le règlement.</p></div>` : ''}
    ${S.providers.length ? `<div class="field"${PAY_ONLINE ? '' : ' hidden'}><label for="payMethod">Moyen de paiement</label><select id="payMethod">${opts}</select></div>
      
      <div class="row"><button class="primary" id="payGo">${PAY_ONLINE ? 'Payer' : 'Demander l’activation'}</button><button class="ghost" data-close>Annuler</button></div>`
      : `<p class="muted">Aucun moyen de paiement n'est disponible pour le moment.</p><button class="ghost" data-close>Fermer</button>`}`);
  const pm = $('payMonths'); if (pm) pm.onchange = () => { months = +pm.value; $('payAmt').textContent = fcfa(amt()); $('payDur').textContent = 'Valable ' + months + ' mois à compter de l’activation.'; };
  const g = $('payGo'); if (!g) return;
  g.onclick = async () => {
    g.disabled = true;
    const method = $('payMethod').value;
    const { data, error } = await sb.rpc('start_subscription_checkout', { p_org: S.org, p_plan_slug: slug, p_cycle: cycle, p_method: method, p_months: months });
    if (error) { g.disabled = false; return toast(errMsg(error), true); }
    if (method === 'geniuspay') {
      g.textContent = 'Ouverture de la page de paiement…';
      const { data: gpr, error: ge } = await sb.functions.invoke('geniuspay', { body: { action: 'subscription', payment_id: data, return_url: location.href.split('#')[0].split('?')[0] } });
      const msg = ge ? await fnErr(ge) : (gpr && gpr.error);
      if (msg || !gpr || !gpr.url) { g.disabled = false; g.textContent = 'Payer'; return toast(msg || 'Paiement en ligne indisponible.', true); }
      try { sessionStorage.setItem('hh_gp', data); } catch (_) {}
      location.href = gpr.url; return;
    }
    const ref = String(data).slice(0, 8).toUpperCase();
    modal(`<h2 style="font-size:24px">Demande enregistrée</h2>
      <p>Référence de paiement : <strong>${ref}</strong> — montant : <strong>${fcfa(amt())}</strong>.</p>
      <p class="muted">${PAY_ONLINE ? (method === 'bank_transfer' ? 'Effectuez le virement en indiquant cette référence.' : 'Réglez ce montant en espèces en indiquant cette référence.') : 'Notre équipe vous contacte rapidement pour le règlement.'} Votre abonnement sera activé dès la validation du paiement.</p>
      <button class="primary" data-close>Compris</button>`);
    await loadCommon(); if (S.view === 'abonnement') renderAbonnement();
  };
}
async function renderAbonnement(){
  const el = $('v-abonnement'); keepOrSkel(el);
  await loadCommon();
  const o = S.overview; if (!o) { el.innerHTML = '<p class="muted">Abonnement introuvable.</p>'; return; }
  const canPay = ['owner','admin','accountant'].includes(S.member.role);
  const [pays, invs] = canPay ? await Promise.all([
    sb.from('payments').select('id,created_at,paid_at,amount,payment_method,status,billing_cycle,plans(name)').eq('organization_id', S.org).order('created_at', { ascending:false }).limit(50),
    sb.from('subscription_invoices').select('*').eq('organization_id', S.org).order('issued_at', { ascending:false })
  ]) : [{ data: [] }, { data: [] }];
  const u = o.usage || {};
  const bar = (n, max) => { const pct = max ? Math.min(100, n / max * 100) : 0; return `<div class="bar ${max && n >= max ? 'full' : ''}"><div style="width:${pct}%"></div></div>`; };
  const isPaid = o.billing_cycle !== 'trial';
  const other = o.billing_cycle === 'monthly' ? 'yearly' : 'monthly';
  const yp = o.plan.yearly_price, mp = o.plan.monthly_price;
  const invByPay = Object.fromEntries((invs.data || []).map(i => [i.payment_id, i]));
  S._invoices = invs.data || [];
  el.innerHTML = `
    <div class="row between" style="margin-bottom:22px">
      <div><div class="muted" style="font-size:13px">${esc($('orgLabel').textContent)}</div><h1 style="font-size:34px">Mon abonnement</h1></div>
      <div class="row"><button class="ghost" id="seeInv">Voir les factures</button><button class="primary" data-go="tarifs">Changer de formule</button></div>
    </div>
    <div class="card grid" style="grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:24px;margin-bottom:16px">
      <div>
        <div class="eyebrow" style="color:var(--muted)">Formule actuelle</div>
        <div class="row" style="margin:6px 0"><h2 style="font-size:30px">${esc(o.plan.name)}</h2><span class="pill st-${esc(o.status)}">${STATUS[o.status] || esc(o.status)}</span></div>
        <div>${isPaid ? fcfa(o.price) + ' / ' + (o.billing_cycle === 'yearly' ? 'an' : 'mois') : '0 FCFA'} · <span class="muted">${CYCLE[o.billing_cycle]}</span></div>
        ${isPaid && canPay ? `<div class="row" style="margin-top:12px">
          ${yp != null ? `<button class="small" data-switch="${other}">${other === 'yearly' ? "Passer à l'annuel" : 'Passer au mensuel'}</button>` : ''}
          <button class="small ghost" data-renew>Renouveler</button></div>
          ${other === 'yearly' && yp != null ? `<div style="font-size:13px;color:var(--green);font-weight:600;margin-top:8px">En annuel : ${fcfa(yp)}/an, soit ${fcfa(mp*12-yp)} économisés</div>` : ''}` : ''}
      </div>
      <div class="grid" style="grid-template-columns:1fr 1fr;gap:14px 18px;font-size:14px">
        <div><div class="muted" style="font-size:12px">Date de début</div><strong>${date(o.start_at)}</strong></div>
        <div><div class="muted" style="font-size:12px">Date d'expiration</div><strong>${date(o.end_at)}</strong></div>
        <div><div class="muted" style="font-size:12px">Prochain paiement</div><strong>${isPaid ? date(o.next_billing_at) : date(o.end_at)}</strong></div>
        <div><div class="muted" style="font-size:12px">Périodicité</div><strong>${CYCLE[o.billing_cycle]}</strong></div>
      </div>
      <div style="background:var(--bg);border-radius:12px;padding:18px;display:grid;place-items:center;text-align:center">
        <div><div class="big">${o.days_remaining}</div><div class="muted">jour${o.days_remaining > 1 ? 's' : ''} restant${o.days_remaining > 1 ? 's' : ''}</div></div>
      </div>
    </div>
    <div class="grid g2" style="margin-bottom:16px">
      <div class="card"><div class="row between"><strong>Chambres / unités</strong><strong>${u.rooms} / ${u.max_rooms ?? '∞'}</strong></div><div style="margin:10px 0">${bar(u.rooms, u.max_rooms)}</div><div class="muted" style="font-size:13px">${u.max_rooms ? plur(Math.max(0, u.max_rooms - u.rooms), 'unité encore disponible', 'unités encore disponibles') : 'Sans limite'}</div></div>
      <div class="card"><div class="row between"><strong>Utilisateurs</strong><strong>${u.users} / ${u.max_users ?? '∞'}</strong></div><div style="margin:10px 0">${bar(u.users, u.max_users)}</div><div class="muted" style="font-size:13px">${u.max_users ? plur(Math.max(0, u.max_users - u.users), 'place disponible', 'places disponibles') : 'Sans limite'}</div></div>
    </div>
    ${o.status === 'expired' ? `<div class="card" style="margin-bottom:16px"><span class="pill st-expired">ABONNEMENT EXPIRÉ</span><h3 style="font-size:22px;margin:10px 0 6px">Vos données sont en sécurité.</h3><p class="muted" style="margin:0 0 12px">Clients, réservations, factures, paiements, chambres et rapports sont conservés. Les nouvelles opérations (réservations, check-in, encaissements, ajout de chambres ou d'utilisateurs) reprendront dès la réactivation.</p><button class="primary" data-go="tarifs">Choisir une formule et réactiver</button></div>` : ''}
    <div class="card" id="histo">
      <h3 style="font-size:22px;margin-bottom:12px">Historique des paiements</h3>
      ${!canPay ? '<p class="muted">Réservé au propriétaire, aux administrateurs et au comptable.</p>' : (pays.data || []).length === 0 ? '<p class="muted">Aucun paiement pour le moment.</p>' : `<div class="tablewrap"><table class="table"><thead><tr><th>Date</th><th>Formule</th><th>Moyen</th><th>Montant</th><th>Statut</th><th>Facture</th></tr></thead><tbody>
      ${(pays.data || []).map(p => { const inv = invByPay[p.id]; return `<tr><td>${date(p.paid_at || p.created_at)}</td><td>${esc(p.plans ? p.plans.name : '')} · ${CYCLE[p.billing_cycle]}</td><td>${METHOD[p.payment_method] || esc(p.payment_method)}</td><td><strong>${fcfa(p.amount)}</strong></td><td><span class="pill st-${esc(p.status)}">${PAYST[p.status] || esc(p.status)}</span></td><td>${inv ? `<a href="#" data-inv="${esc(inv.id)}">${esc(inv.number)}</a>` : '—'}</td></tr>`; }).join('')}
      </tbody></table></div>`}
    </div>`;
  el.querySelectorAll('[data-switch]').forEach(b => b.onclick = () => openCheckout(o.plan.slug, b.dataset.switch));
  const rn = el.querySelector('[data-renew]'); if (rn) rn.onclick = () => openCheckout(o.plan.slug, o.billing_cycle);
  $('seeInv').onclick = () => { const h = $('histo'); h.scrollIntoView({ behavior:'smooth' }); if (!S._invoices.length) toast('Aucune facture émise pour le moment.'); };
  el.querySelectorAll('[data-inv]').forEach(a => a.onclick = (e) => { e.preventDefault(); printInvoice(S._invoices.find(i => i.id === a.dataset.inv)); });
}
function printInvoice(i){
  if (!i) return;
  const w = openDocWin();
  if (!w) return toast("Autorisez l'ouverture de fenêtres pour imprimer la facture.", true);
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Facture ${esc(i.number)}</title><style>body{max-width:720px;margin:40px auto;padding:0 20px}${printCss('doc')}</style></head><body>
  <div class="dh"><div class="brand"><div><h1>Nuittea Manager</h1><div class="m">Logiciel de gestion hôtelière</div></div></div><div class="meta"><span class="kind">Facture</span><div class="num">${esc(i.number)}</div><div class="m">Émise le ${date(i.issued_at)}</div></div></div>
  <div class="cols"><div class="box"><div class="lbl">Client</div><strong>${esc($('orgLabel').textContent)}</strong></div><div class="box"><div class="lbl">Statut</div><span class="pill ok">Payée</span></div></div>
  <table><tr><th>Désignation</th><th>Période</th><th class="r">Montant</th></tr>
  <tr><td>Abonnement ${esc(i.plan_name)} (${CYCLE[i.billing_cycle] || esc(i.billing_cycle)})</td><td>${date(i.period_start)} – ${date(i.period_end)}</td><td class="r">${fcfa(i.amount)}</td></tr>
  <tr class="tot"><td colspan="2" class="r">Total payé</td><td class="r">${fcfa(i.amount)}</td></tr></table>
  ${docFoot('Montants en francs CFA (XOF).')}<script>window.print()<\/script></body></html>`);
  w.document.close();
}
