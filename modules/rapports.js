// Nuittea Manager : partie « rapports », chargée à la demande par index.html (voir mod()).
function periodOf(key){
  const t = new Date(today() + 'T00:00:00'), y = t.getFullYear(), m = t.getMonth();
  const f = (d) => iso(d);
  switch (key) {
    case '7j': return [addDays(today(), -6), today()];
    case '30j': return [addDays(today(), -29), today()];
    case 'mois_dernier': return [f(new Date(y, m - 1, 1)), f(new Date(y, m, 0))];
    case 'annee': return [f(new Date(y, 0, 1)), today()];
    case 'auj': return [today(), today()];
    case 'trim': { const q = Math.floor(m / 3) * 3; return [f(new Date(y, q, 1)), f(new Date(y, q + 3, 0))]; }
    default: return [f(new Date(y, m, 1)), f(new Date(y, m + 1, 0))];
  }
}
async function renderRapports(){
  const el = $('v-rapports'); keepOrSkel(el);
  const key = S._rk || 'mois', tab = S._rTab || 'renta', cmp = S._rCmp || 'prev';
  const [from, to] = key === 'perso' && S._rfrom ? [S._rfrom, S._rto] : periodOf(key);
  const days = Math.round((new Date(to) - new Date(from)) / 864e5) + 1;
  const [cf, ct] = cmp === 'year' ? [addDays(from, -365), addDays(to, -365)] : [addDays(from, -days), addDays(from, -1)];
  const call = (f, t) => Promise.all([sb.rpc('financial_report', { p_org: S.org, p_from: f, p_to: t }), sb.rpc('analytics_extras', { p_org: S.org, p_from: f, p_to: t })]);
  const [[a1, a2], [b1, b2]] = await Promise.all([call(from, to), cmp === 'none' ? Promise.resolve([{}, {}]) : call(cf, ct)]);
  const err = a1.error || a2.error;
  if (err) { el.innerHTML = head('Analyse') + `<p class="muted">${esc(errMsg(err))}</p>`; return; }
  const r = a1.data, x = a2.data, pr = b1 && b1.data, px = b2 && b2.data; S._rep = r;
  const netAllowed = can(['owner', 'admin', 'accountant']);
  // Résultat
  const extrasMargin = Number(x.extras_revenue) - Number(x.extras_cost);
  const fixedPeriod = Math.max(Number(r.expenses_fixed || 0), Math.round(Number(x.fixed_monthly || 0) * days / 30.4));
  const varExp = Number(r.expenses) - Number(r.expenses_fixed || 0);
  const revenue = Number(r.room_revenue) + Number(x.extras_revenue);
  const net = Number(r.room_revenue) + extrasMargin - (Number(x.extras_cost) ? 0 : 0) - varExp - fixedPeriod - Number(r.refunds || 0);
  const pNet = pr && px ? Number(pr.room_revenue) + (Number(px.extras_revenue) - Number(px.extras_cost)) - (Number(pr.expenses) - Number(pr.expenses_fixed || 0)) - Math.max(Number(pr.expenses_fixed || 0), Math.round(Number(px.fixed_monthly || 0) * days / 30.4)) - Number(pr.refunds || 0) : null;
  const costs = varExp + fixedPeriod, adr = Number(r.adr) || 0;
  const beNights = adr > 0 ? Math.ceil(costs / adr) : null;
  const bePerDay = beNights !== null ? (beNights / days) : null;
  const beOcc = beNights !== null && r.available_nights ? Math.min(999, Math.round(beNights / r.available_nights * 100)) : null;
  const leak = Number(x.discounts) + Number(x.cancel_value) + Number(r.unpaid_total);
  // Comparaison
  const delta = (v, p, inv) => { if (p === null || p === undefined || cmp === 'none') return ''; const a = Number(v), b = Number(p); if (!b) return a ? '<span class="dl up">nouveau</span>' : ''; const d = Math.round((a - b) / Math.abs(b) * 100); if (!d) return '<span class="dl">=</span>'; const good = inv ? d < 0 : d > 0; return `<span class="dl ${good ? 'up' : 'down'}">${d > 0 ? '+' : ''}${d} %</span>`; };
  const k = (l, v, sub, dl) => `<div class="card kpi"><div class="l">${l}</div><div class="v">${v}</div>${sub || dl ? `<div class="muted" style="font-size:12px;display:flex;flex-wrap:wrap;gap:6px;align-items:center">${dl || ''}<span>${sub || ''}</span></div>` : ''}</div>`;
  const pct = (v) => String(v).replace('.', ',') + ' %';
  // À retenir
  const tips = [];
  if (netAllowed) tips.push(Math.round(net) === 0 ? 'Bénéfice nul sur la période : les charges égalent les revenus, ou aucune activité n’a été enregistrée.' : net > 0 ? `Bénéfice estimé de <strong>${money(net)}</strong> sur la période${pNet !== null && cmp !== 'none' ? (net >= pNet ? ', en hausse par rapport à la période comparée' : ', en baisse par rapport à la période comparée') : ''}.` : `La période est déficitaire de <strong>${money(-net)}</strong> : il manque environ ${beNights !== null ? plur(Math.max(0, beNights - r.sold_nights), 'nuit vendue', 'nuits vendues') : 'des ventes'} pour couvrir les charges.`);
  if (beOcc !== null && costs > 0) tips.push(r.occupancy_pct >= beOcc ? `Votre occupation (${pct(r.occupancy_pct)}) dépasse le seuil de rentabilité (${beOcc} %).` : `Il faut <strong>${beOcc} %</strong> d’occupation pour couvrir les charges ; vous êtes à ${pct(r.occupancy_pct)}.`);
  if (Number(x.discounts) > 0) tips.push(`Les remises ont représenté <strong>${money(x.discounts)}</strong> (${plur(x.discount_count, 'séjour', 'séjours')}).`);
  if (Number(r.unpaid_total) > 0) tips.push(`<strong>${money(r.unpaid_total)}</strong> restent à encaisser sur ${plur(r.unpaid.length, 'séjour', 'séjours')}.`);
  const weakRoom = (r.by_room || []).filter(z => r.days).sort((a, b) => a.revenue - b.revenue)[0];
  if (weakRoom && r.by_room.length > 2 && revenue > 0 && weakRoom.revenue / Math.max(1, r.room_revenue) < 0.5 / r.by_room.length) tips.push(`La chambre ${esc(weakRoom.room)} rapporte peu sur la période (${money(weakRoom.revenue)}).`);
  if (Number(x.gaps) > 0) tips.push(`${plur(x.gaps, 'clôture de caisse présente', 'clôtures de caisse présentent')} un écart justifié.`);
  const PER = { auj: 'Aujourd’hui', '7j': '7 jours', '30j': '30 jours', mois: 'Ce mois', mois_dernier: 'Mois dernier', trim: 'Trimestre', annee: 'Année', perso: 'Personnalisée' };
  const TABS = [['renta', 'Rentabilité'], ['activite', 'Activité'], ['treso', 'Trésorerie'], ['clients', 'Clients'], ['annexes', 'Ventes annexes']];
  const dlabel = (d) => new Date(d + 'T00:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  const bars = (rows, lab, val, fmt) => { const m = Math.max(1, ...rows.map(val)); return rows.length ? rows.map(z => `<div class="abar"><span class="al">${lab(z)}</span><span class="at"><i style="width:${Math.max(2, val(z) / m * 100)}%"></i></span><span class="av">${fmt(z)}</span></div>`).join('') : '<p class="muted">Aucune donnée sur la période.</p>'; };
  let body = '';
  if (tab === 'renta') {
    body = `<div class="grid g4" style="margin-bottom:16px">
      ${netAllowed ? k('Bénéfice estimé', `<span style="color:${net >= 0 ? 'var(--green)' : 'var(--red)'}">${money(net)}</span>`, revenue > 0 ? 'marge ' + Math.round(net / revenue * 100) + ' %' : '', delta(net, pNet)) : ''}
      ${k('Chiffre d’affaires', money(revenue), 'hébergement + ventes annexes', delta(revenue, pr && px ? Number(pr.room_revenue) + Number(px.extras_revenue) : null))}
      ${k('Charges', money(costs), 'fixes ' + money(fixedPeriod) + ' · variables ' + money(varExp), delta(costs, pr ? Number(pr.expenses) : null, true))}
      ${k('Manque à gagner', money(leak), 'remises, annulations, impayés', delta(leak, px && pr ? Number(px.discounts) + Number(px.cancel_value) + Number(pr.unpaid_total) : null, true))}</div>
    <div class="grid g2" style="margin-bottom:16px">
      <div class="card" style="background:var(--ink);color:var(--amber-l)"><div style="font-size:13px;opacity:.8">Seuil de rentabilité</div>
        ${beNights !== null && costs > 0 ? `<div style="font-family:var(--display);font-size:30px;font-weight:800;margin:4px 0">${String(Math.round(bePerDay * 10) / 10).replace('.', ',')} nuit${bePerDay >= 2 ? 's' : ''} / jour</div>
        <div style="font-size:14px;opacity:.85">soit ${beOcc} % d’occupation, ou ${money(Math.round(costs / days))} de chiffre par jour, pour couvrir les charges de la période.</div>
        <div class="atrack" style="margin-top:12px"><i style="width:${Math.min(100, beNights ? r.sold_nights / beNights * 100 : 0)}%"></i></div><div style="font-size:12px;opacity:.8;margin-top:6px">${r.sold_nights} / ${beNights} nuits nécessaires vendues</div>` : '<div style="font-size:14px;margin-top:6px;opacity:.85">Renseignez vos charges fixes (loyer, salaires…) pour calculer votre seuil.</div>'}</div>
      <div class="card"><h3 style="font-size:18px;margin-bottom:8px">Détail du calcul</h3><table class="table"><tbody>
        <tr><td>Hébergement (nuits consommées)</td><td class="r">${money(r.room_revenue)}</td></tr>
        <tr><td>+ Marge des ventes annexes</td><td class="r">${money(extrasMargin)}</td></tr>
        <tr><td>− Dépenses variables</td><td class="r">${money(varExp)}</td></tr>
        <tr><td>− Charges fixes ${Number(r.expenses_fixed || 0) >= fixedPeriod ? '(payées)' : '(prévues)'}</td><td class="r">${money(fixedPeriod)}</td></tr>
        ${Number(r.refunds) ? `<tr><td>− Remboursements</td><td class="r">${money(r.refunds)}</td></tr>` : ''}
        ${netAllowed ? `<tr><th>= Bénéfice estimé</th><th class="r">${money(net)}</th></tr>` : ''}</tbody></table>
        <p class="muted" style="font-size:12px;margin:8px 0 0">Les remises sont déjà déduites de l’hébergement. ${Number(x.extras_cost) === 0 && Number(x.extras_revenue) > 0 ? 'Renseignez le prix d’achat des articles pour une marge exacte.' : ''}</p></div></div>
    <div class="grid g2" style="margin-bottom:16px">
      <div class="card"><h3 style="font-size:18px;margin-bottom:8px">Dépenses par poste</h3>${bars(Object.entries(r.expenses_by_category || {}).map(([c, t]) => ({ c, t: Number(t) })).sort((a, b) => b.t - a.t), z => esc(z.c), z => z.t, z => money(z.t))}</div>
      <div class="card"><h3 style="font-size:18px;margin-bottom:8px">Ce que l’hôtel perd</h3><table class="table"><tbody>
        <tr><td>Remises accordées</td><td class="r">${money(x.discounts)}</td></tr>
        <tr><td>Annulations et absences (${r.cancellations + r.no_shows})</td><td class="r">${money(x.cancel_value)}</td></tr>
        <tr><td>Impayés en cours</td><td class="r">${money(r.unpaid_total)}</td></tr>
        <tr><td>Clôtures avec écart</td><td class="r">${x.gaps}</td></tr></tbody></table></div></div>`;
  } else if (tab === 'activite') {
    const series = r.series || [], pser = (pr && pr.series) || [], mx = Math.max(1, ...series.map(z => z.rev), ...pser.map(z => z.rev));
    const WD = ['', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
    body = `<div class="grid g4" style="margin-bottom:16px">
      ${k('Taux d’occupation', pct(r.occupancy_pct), `${r.sold_nights} / ${r.available_nights} nuits`, delta(r.occupancy_pct, pr && pr.occupancy_pct))}
      ${k('Prix moyen / nuit (ADR)', money(r.adr), 'CA ÷ nuits vendues', delta(r.adr, pr && pr.adr))}
      ${k('RevPAR', money(r.revpar), 'CA ÷ nuits disponibles', delta(r.revpar, pr && pr.revpar))}
      ${k('Durée moyenne de séjour', String(x.avg_stay).replace('.', ',') + ' nuit' + (x.avg_stay >= 2 ? 's' : ''), 'réservé ' + String(x.avg_lead).replace('.', ',') + ' j avant en moyenne', delta(x.avg_stay, px && px.avg_stay))}</div>
    <div class="card" style="margin-bottom:16px"><div class="row between"><h3 style="font-size:18px">Évolution du chiffre d’hébergement</h3>${cmp !== 'none' ? '<span class="muted" style="font-size:12px"><i style="display:inline-block;width:10px;height:10px;background:var(--line);border-radius:2px"></i> période comparée</span>' : ''}</div>
      <div style="overflow-x:auto"><div style="display:flex;align-items:flex-end;gap:3px;height:180px;min-width:${Math.max(300, series.length * 14)}px;margin-top:10px" role="img" aria-label="Chiffre d'affaires quotidien">
        ${series.map((z, ix) => { const pz = pser[ix]; return `<div style="flex:1;min-width:8px;height:100%;display:flex;align-items:flex-end;gap:1px" title="${dlabel(z.d)} : ${money(z.rev)}${pz ? ' · comparé ' + money(pz.rev) : ''}">${pz ? `<div style="flex:1;height:${Math.max(1, pz.rev / mx * 100)}%;background:var(--line);border-radius:3px 3px 1px 1px"></div>` : ''}<div style="flex:1;height:${Math.max(2, z.rev / mx * 100)}%;background:var(--green);border-radius:3px 3px 1px 1px"></div></div>`; }).join('')}
      </div></div><div class="row between muted" style="font-size:12px;margin-top:6px"><span>${dlabel(from)}</span><span>${dlabel(to)}</span></div></div>
    <div class="grid g2" style="margin-bottom:16px">
      <div class="card"><h3 style="font-size:18px;margin-bottom:8px">Nuits par jour de la semaine</h3>${bars([1, 2, 3, 4, 5, 6, 7].map(d => ({ d, n: Number((x.weekday || {})[d] || 0) })), z => WD[z.d], z => z.n, z => String(z.n))}</div>
      <div class="card"><h3 style="font-size:18px;margin-bottom:8px">Par canal</h3>${bars(r.by_source || [], z => SOURCE[z.source] || esc(z.source), z => Number(z.revenue), z => money(z.revenue) + ' · ' + z.nights + ' n.')}</div>
      <div class="card"><h3 style="font-size:18px;margin-bottom:8px">Par chambre</h3><div style="max-height:320px;overflow:auto">${bars(r.by_room || [], z => 'Ch. ' + esc(z.room), z => Number(z.revenue), z => money(z.revenue) + ' · ' + Math.round(z.nights / Math.max(1, r.days) * 100) + ' %')}</div></div>
      <div class="card"><h3 style="font-size:18px;margin-bottom:8px">Par membre de l’équipe</h3>${bars(x.by_staff || [], z => esc(z.name), z => Number(z.revenue), z => money(z.revenue) + ' · ' + z.count)}</div>
      <div class="card"><h3 style="font-size:18px;margin-bottom:8px">Encaissements par moyen</h3>${bars(Object.entries(r.by_method || {}).map(([m, v]) => ({ m, v: Number(v) })).filter(z => z.v > 0).sort((a, b) => b.v - a.v), z => PMETHOD[z.m] || esc(z.m), z => z.v, z => money(z.v))}</div>
      <div class="card"><h3 style="font-size:18px;margin-bottom:8px">Impayés</h3>${r.unpaid.length ? `<div class="tablewrap" style="max-height:320px;overflow-y:auto"><table class="table"><tbody>${r.unpaid.map(u => `<tr><td><strong>${esc(u.guest_name)}</strong><div class="muted" style="font-size:12px">Ch. ${esc(u.room_number)} · ${dlabel(u.check_in)}</div></td><td class="r">${money(u.balance)}</td><td><button class="small ghost" type="button" data-open="${u.id}">Ouvrir</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Aucun impayé.</p>'}</div></div>`;
  } else if (tab === 'clients') {
    const tot = Number(x.guests_new) + Number(x.guests_returning);
    body = `<div class="grid g4" style="margin-bottom:16px">
      ${k('Clients sur la période', String(tot), plur(x.reservations, 'réservation', 'réservations'), delta(tot, px ? Number(px.guests_new) + Number(px.guests_returning) : null))}
      ${k('Nouveaux clients', String(x.guests_new), tot ? Math.round(x.guests_new / tot * 100) + ' %' : '', delta(x.guests_new, px && px.guests_new))}
      ${k('Clients fidèles', String(x.guests_returning), Number(x.returning_revenue) ? money(x.returning_revenue) + ' de chiffre' : 'déjà venus avant la période', delta(x.guests_returning, px && px.guests_returning))}
      ${k('Note moyenne des avis', x.rating ? String(x.rating).replace('.', ',') + ' / 5' : '—', plur(x.rating_count, 'avis', 'avis'), delta(x.rating, px && px.rating))}</div>
    <div class="grid g2" style="margin-bottom:16px">
      <div class="card"><h3 style="font-size:18px;margin-bottom:8px">Meilleurs clients</h3>${(x.top_guests || []).length ? `<table class="table"><thead><tr><th>Client</th><th>Séjours</th><th>Nuits</th><th class="r">Chiffre</th></tr></thead><tbody>${x.top_guests.map(g => `<tr><td><strong>${esc(g.name)}</strong></td><td>${g.stays}</td><td>${g.nights}</td><td class="r">${money(g.revenue)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Aucun séjour sur la période.</p>'}</div>
      <div class="card"><h3 style="font-size:18px;margin-bottom:8px">Nationalités</h3>${bars(Object.entries(x.nationalities || {}).map(([n, c]) => ({ n, c: Number(c) })).sort((a, b) => b.c - a.c), z => esc(z.n), z => z.c, z => String(z.c))}
        <p class="muted" style="font-size:12px;margin:8px 0 0">Calculé sur les fiches clients renseignées.</p></div></div>`;
  } else if (tab === 'treso') {
    const { data: fo, error: fe } = await sb.rpc('finance_overview', { p_org: S.org, p_est: S.est, p_from: from, p_to: addDays(to, 1) });
    if (fe) body = `<p class="muted">${esc(errMsg(fe))}</p>`;
    else { const c = fo.cur, p = cmp === 'year' ? fo.last_year : cmp === 'none' ? null : fo.prev;
      const meth = Object.entries(c.collected_by_method || {}).map(([m, v]) => ({ m, v: Number(v) })).filter(z => z.v).sort((a, b) => b.v - a.v);
      const revAll = Number(c.rev_rooms) + Number(c.rev_extras) + Number(c.rev_other), rate = revAll ? Math.round(Number(c.collected) / revAll * 100) : null;
      body = `<div class="grid g4" style="margin-bottom:16px">
        ${k('Encaissé', money(c.collected), 'paiements reçus, remboursements déduits', delta(c.collected, p && p.collected))}
        ${k('Reste à encaisser', money(fo.receivables), 'clients en séjour ou partis')}
        ${k('Impayés anciens', `<span style="color:${Number(fo.receivables_old) ? 'var(--red)' : 'inherit'}">${money(fo.receivables_old)}</span>`, 'partis depuis plus de 7 jours')}
        ${k('À venir (30 jours)', money(fo.upcoming), 'réservations confirmées ou en attente')}</div>
      <div class="grid g2" style="margin-bottom:16px">
        <div class="card"><h3 style="font-size:18px;margin-bottom:8px">Encaissements par moyen de paiement</h3>${bars(meth, z => esc(PMETHOD[z.m] || z.m), z => z.v, z => money(z.v) + (Number(c.collected) ? ' · ' + Math.round(z.v / Number(c.collected) * 100) + ' %' : ''))}</div>
        <div class="card"><h3 style="font-size:18px;margin-bottom:8px">Chiffre facturé et argent reçu</h3><table class="table"><tbody>
          <tr><td>Hébergement (nuits de la période)</td><td class="r">${money(c.rev_rooms)}</td></tr>
          <tr><td>Ventes annexes</td><td class="r">${money(c.rev_extras)}</td></tr>
          <tr><td>Autres entrées</td><td class="r">${money(c.rev_other)}</td></tr>
          <tr><th>Chiffre de la période</th><th class="r">${money(revAll)}</th></tr>
          <tr><td>Encaissé sur la période</td><td class="r">${money(c.collected)}</td></tr>
          <tr><td>Dépenses payées</td><td class="r">− ${money(c.expenses)}</td></tr>
          <tr><th>Solde de trésorerie de la période</th><th class="r" style="color:${Number(c.collected) - Number(c.expenses) < 0 ? 'var(--red)' : 'var(--green)'}">${money(Number(c.collected) - Number(c.expenses))}</th></tr></tbody></table>
          <p class="muted" style="font-size:12px;margin:8px 0 0">${rate !== null ? `Taux d’encaissement : ${rate} % du chiffre de la période. ` : ''}Un acompte reçu pour un séjour futur est compté le jour où il est encaissé.</p></div></div>`; }
  } else {
    body = `<div class="grid g4" style="margin-bottom:16px">
      ${k('Ventes annexes', money(x.extras_revenue), 'sur la période', delta(x.extras_revenue, px && px.extras_revenue))}
      ${k('Marge', money(extrasMargin), Number(x.extras_revenue) ? Math.round(extrasMargin / x.extras_revenue * 100) + ' %' : '', delta(extrasMargin, px ? Number(px.extras_revenue) - Number(px.extras_cost) : null))}
      ${k('Par séjour', x.reservations ? money(Math.round(x.extras_revenue / x.reservations)) : '—', 'panier moyen par réservation')}
      ${k('Part du chiffre', revenue ? Math.round(x.extras_revenue / revenue * 100) + ' %' : '—', 'du chiffre total')}</div>
    <div class="grid g2" style="margin-bottom:16px">
      <div class="card"><h3 style="font-size:18px;margin-bottom:8px">Par article</h3>${(x.extras_by_item || []).length ? `<table class="table"><thead><tr><th>Article</th><th>Qté</th><th class="r">Chiffre</th><th class="r">Marge</th></tr></thead><tbody>${x.extras_by_item.map(z => `<tr><td>${esc(z.label)}</td><td>${z.qty}</td><td class="r">${money(z.revenue)}</td><td class="r">${z.cost !== null ? money(z.revenue - z.cost) : '—'}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Aucune vente annexe sur la période.</p>'}</div>
      <div class="card"><h3 style="font-size:18px;margin-bottom:8px">Par catégorie</h3>${bars(Object.entries(x.extras_by_cat || {}).map(([c, v]) => ({ c, v: Number(v) })).sort((a, b) => b.v - a.v), z => XCAT[z.c] || esc(z.c), z => z.v, z => money(z.v))}
        ${can(['owner', 'admin', 'manager']) ? '<button type="button" class="small" id="aStock" style="margin-top:12px">Gérer le stock</button>' : ''}</div></div>`;
  }
  el.innerHTML = head('Analyse', `<button class="small" type="button" id="rCsv">Export Excel</button><button class="small" type="button" id="rPdf">PDF / imprimer</button>`) + `
    <div class="card" style="margin-bottom:14px;display:flex;flex-direction:column;gap:10px">
      <div class="row" style="gap:6px">${Object.entries(PER).filter(([kk]) => kk !== 'perso').map(([kk, v]) => `<button type="button" class="small ${kk === key ? 'primary' : 'ghost'}" data-per="${kk}">${v}</button>`).join('')}</div>
      <div class="row" style="gap:8px;align-items:flex-end">
        <div style="flex:1 1 140px"><label for="rFrom">Du</label><input id="rFrom" type="date" value="${from}"></div>
        <div style="flex:1 1 140px"><label for="rTo">Au</label><input id="rTo" type="date" value="${to}"></div>
        <div style="flex:1 1 200px"><label for="rCmp">Comparer avec</label><select id="rCmp"><option value="prev" ${cmp === 'prev' ? 'selected' : ''}>Période précédente (${dlabel(addDays(from, -days))} – ${dlabel(addDays(from, -1))})</option><option value="year" ${cmp === 'year' ? 'selected' : ''}>Même période l’an dernier</option><option value="none" ${cmp === 'none' ? 'selected' : ''}>Pas de comparaison</option></select></div></div></div>
    ${tips.length ? `<div class="card" style="margin-bottom:14px;border-left:4px solid var(--green)"><div style="font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);margin-bottom:6px">À retenir</div>${tips.slice(0, 4).map(t => `<p style="margin:4px 0">${t}</p>`).join('')}</div>` : ''}
    <div class="row" role="tablist" style="gap:6px;margin-bottom:14px">${TABS.map(([kk, v]) => `<button type="button" role="tab" aria-selected="${kk === tab}" class="small ${kk === tab ? 'primary' : 'ghost'}" data-rtab="${kk}">${v}</button>`).join('')}</div>
    ${body}
    <p class="muted" style="font-size:12px">Le chiffre d’hébergement compte chaque nuit dans la période où elle est consommée, remise répartie sur les nuits. Charges fixes : montant payé sur la période ou, s’il est inférieur, part des charges fixes récurrentes.</p>`;
  el.querySelectorAll('[data-per]').forEach(b => b.onclick = () => { S._rk = b.dataset.per; renderRapports(); });
  el.querySelectorAll('[data-rtab]').forEach(b => b.onclick = () => { S._rTab = b.dataset.rtab; renderRapports(); });
  $('rCmp').onchange = (e) => { S._rCmp = e.target.value; renderRapports(); };
  const custom = () => { if ($('rFrom').value && $('rTo').value && $('rTo').value >= $('rFrom').value) { S._rk = 'perso'; S._rfrom = $('rFrom').value; S._rto = $('rTo').value; renderRapports(); } else toast('Période invalide.', true); };
  $('rFrom').onchange = custom; $('rTo').onchange = custom;
  el.querySelectorAll('[data-open]').forEach(b => b.onclick = () => openResa(b.dataset.open, renderRapports));
  if ($('aStock')) $('aStock').onclick = () => openExtraItems(null);
  $('rCsv').onclick = () => exportReportCsv(r);
  $('rPdf').onclick = () => printReport(r);
}
function exportReportCsv(r){
  const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const n = (v) => String(Math.round(Number(v || 0)));
  const lines = [
    ['Rapport Nuittea Manager', $('orgLabel').textContent.split(' · ')[0]], ['Période', r.from + ' au ' + r.to], [],
    ['Indicateur', 'Valeur'], ['Chiffre d\u2019affaires hébergement (F)', n(r.room_revenue)], ['Nuits vendues', r.sold_nights], ['Nuits disponibles', r.available_nights],
    ['Taux d\u2019occupation (%)', String(r.occupancy_pct).replace('.', ',')], ['ADR (F)', n(r.adr)], ['RevPAR (F)', n(r.revpar)], ['Encaissé (F)', n(r.cash_in)], ['Dépenses (F)', n(r.expenses)], ['Remboursements (F)', n(r.refunds)], ['Impayés (F)', n(r.unpaid_total)], [],
    ['Date', 'CA hébergement (F)', 'Nuits vendues', 'Encaissé (F)'], ...r.series.map(x => [x.d, n(x.rev), x.sold, n(x.cash)]), [],
    ['Chambre', 'Nuits', 'CA (F)'], ...r.by_room.map(x => [x.room, x.nights, n(x.revenue)]), [],
    ['Impayés : client', 'Téléphone', 'Chambre', 'Arrivée', 'Départ', 'Total (F)', 'Payé (F)', 'Reste (F)'], ...r.unpaid.map(u => [u.guest_name, u.guest_phone, u.room_number, u.check_in, u.check_out, n(u.total_amount), n(u.paid), n(u.balance)])
  ];
  const csv = '\ufeff' + lines.map(l => l.map(q).join(';')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `rapport-horus-${r.from}-${r.to}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast('Fichier téléchargé : il s\u2019ouvre dans Excel.');
}
function printReport(r){
  const w = openDocWin(); if (!w) return toast("Autorisez l'ouverture de fenêtres pour imprimer.", true);
  const est = S.ests.find(x => x.id === S.est) || { name: $('orgLabel').textContent.split(' · ')[0] };
  const row = (a, b) => `<tr><td>${a}</td><td class="r">${b}</td></tr>`;
  const kpi = (l, v) => `<div class="kpi"><span>${l}</span><b>${v}</b></div>`;
  const fr = (d) => new Date(d + 'T00:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Rapport ${esc(r.from)} – ${esc(r.to)}</title><style>body{max-width:800px;margin:30px auto;padding:0 20px}${printCss('doc')}</style></head><body>
    ${docHead(est, 'Rapport d’activité', '', 'Du ' + fr(r.from) + '<br>au ' + fr(r.to))}
    <div class="kpis">${kpi('Chiffre d’affaires', money(r.room_revenue))}${kpi('Occupation', String(r.occupancy_pct).replace('.', ',') + ' %')}${kpi('Prix moyen / nuit', money(r.adr))}${kpi('Encaissé', money(r.cash_in))}</div>
    <h2>Indicateurs détaillés</h2><table>${row('Nuits vendues / disponibles', r.sold_nights + ' / ' + r.available_nights)}${row('Revenu par chambre disponible (RevPAR)', money(r.revpar))}${row('Dépenses', money(r.expenses))}${row('Remboursements', money(r.refunds))}${row('Impayés', money(r.unpaid_total))}</table>
    <h2>Encaissements par moyen de paiement</h2><table><thead><tr><th>Moyen</th><th>Part</th><th class="r">Montant</th></tr></thead><tbody>${(() => { const e = Object.entries(r.by_method), t = e.reduce((a, [, v]) => a + Number(v), 0) || 1; return e.sort((x, y) => y[1] - x[1]).map(([m, v]) => `<tr><td>${PMETHOD[m] || esc(m)}</td><td style="width:40%"><div class="bar"><i style="width:${Math.round(v * 100 / t)}%"></i></div></td><td class="r">${money(v)} <span class="m">(${Math.round(v * 100 / t)} %)</span></td></tr>`).join('') || '<tr><td colspan="3" class="m">Aucun encaissement</td></tr>'; })()}</tbody></table>
    <h2>Par chambre</h2><table><thead><tr><th>Chambre</th><th class="r">Nuits</th><th>Part du chiffre</th><th class="r">Chiffre d’affaires</th></tr></thead><tbody>${(() => { const mx = Math.max(1, ...r.by_room.map(x => Number(x.revenue))); return r.by_room.map(x => `<tr><td>${esc(x.room)}</td><td class="r">${x.nights}</td><td style="width:30%"><div class="bar"><i style="width:${Math.round(x.revenue * 100 / mx)}%"></i></div></td><td class="r">${money(x.revenue)}</td></tr>`).join(''); })()}</tbody></table>
    <h2>Impayés</h2><table><thead><tr><th>Client</th><th>Séjour</th><th class="r">Reste</th></tr></thead><tbody>${r.unpaid.map(u => `<tr><td>${esc(u.guest_name)}</td><td>Ch. ${esc(u.room_number)} · ${dfr(u.check_in)} → ${dfr(u.check_out)}</td><td class="r">${money(u.balance)}</td></tr>`).join('') || '<tr><td colspan="3" class="m">Aucun impayé sur la période.</td></tr>'}</tbody></table>
    ${docFoot('Document interne — confidentiel')}<script>window.onload=()=>window.print()<\/script></body></html>`);
  w.document.close();
}
const SEV = { critical:['Critique','st-expired'], warning:['À vérifier','st-pending'], info:['Info','st-trial'] };
const ENTITY = { reservation:'Réservations', caisse:'Caisse', depense:'Dépenses', budget:'Budget', chambre:'Chambres', equipe:'Équipe', facture:'Factures', reglages:'Réglages' };
async function renderControle(){
  const el = $('v-controle'); keepOrSkel(el);
  const day = S._cday || today(), ent = S._cent || '', onlyUnread = S._cunread !== false;
  let aq = sb.from('owner_alerts').select('*').eq('organization_id', S.org).order('created_at', { ascending: false }).limit(100);
  if (onlyUnread) aq = aq.is('read_at', null);
  let lq = sb.from('audit_log').select('*').eq('organization_id', S.org).gte('created_at', day + 'T00:00:00').lt('created_at', addDays(day, 1) + 'T00:00:00').order('created_at', { ascending: false }).limit(500);
  if (ent) lq = lq.eq('entity', ent);
  const [al, lg, rp, org] = await Promise.all([aq, lq, sb.rpc('daily_report', { p_org: S.org, p_day: day }), sb.from('organizations').select('alert_discount_pct,alert_expense_amount,alert_cash_gap_amount,fraud_rules').eq('id', S.org).single()]);
  const r = rp.data || {}, o = org.data || {};
  const team = can(['owner','admin']) ? ((await sb.rpc('org_team', { p_org: S.org })).data || []) : [];
  const who = (id, role) => { const m = team.find(t => t.user_id === id); return (m ? m.email : (role === 'systeme' ? 'Page publique' : 'Inconnu')) + (role && role !== 'systeme' ? ' · ' + (ROLE_LABEL[role] || role) : ''); };
  const time = (t) => new Date(t).toLocaleString('fr-FR', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' });
  const k = (l, v) => `<div class="card kpi"><div class="l">${l}</div><div class="v" style="font-size:24px">${v}</div></div>`;
  el.innerHTML = head('Contrôle', `<label for="cDay" class="muted" style="margin:0;align-self:center">Jour</label><input id="cDay" type="date" value="${day}" max="${today()}" style="width:auto">`) + `
    <div class="grid g4" style="margin-bottom:16px">
      ${k('Occupation', r.rooms ? Math.round((r.occupied || 0) / r.rooms * 100) + ' %' : '—')}${k('Nouvelles réservations', r.new_reservations ?? 0)}${k('Annulations', r.cancellations ?? 0)}${k('Encaissé', money(r.cash_in))}
      ${k('Sorties de caisse', money(r.cash_out))}${k('Arrivées / départs', (r.arrivals ?? 0) + ' / ' + (r.departures ?? 0))}${k('Alertes du jour', r.alerts ?? 0)}${k('Dont critiques', r.critical_alerts ?? 0)}
    </div>
    ${r.by_method && Object.keys(r.by_method).length ? `<div class="card" style="margin-bottom:16px"><div class="row">${Object.entries(r.by_method).map(([m, v]) => `<span class="pill st-trial">${PMETHOD[m] || m} : ${money(v)}</span>`).join('')}</div></div>` : ''}
    <div class="card" style="margin-bottom:16px">
      <div class="row between" style="margin-bottom:8px"><h3 style="font-size:20px">Alertes</h3><div class="row"><label class="row" style="gap:6px;margin:0;font-weight:600;color:var(--ink)"><input type="checkbox" id="cUnread" ${onlyUnread ? 'checked' : ''} style="width:20px;min-height:20px"> Non lues seulement</label>${(al.data || []).some(a => !a.read_at) ? '<button class="small" id="cReadAll" type="button">Tout marquer comme lu</button>' : ''}</div></div>
      ${(al.data || []).length === 0 ? '<p class="muted">Aucune alerte.</p>' : (al.data || []).map(a => `<div class="row" style="padding:10px 0;border-bottom:1px solid var(--line);align-items:flex-start;${a.read_at ? 'opacity:.6' : ''}"><span class="pill ${SEV[a.severity][1]}">${SEV[a.severity][0]}</span><div style="flex:1 1 300px"><div style="font-weight:600">${esc(a.message)}</div><div class="muted" style="font-size:12px">${time(a.created_at)} · ${esc(who(a.actor_id, a.actor_role))}</div></div>${a.read_at ? '' : `<button class="small ghost" type="button" data-read="${a.id}">Lu</button>`}</div>`).join('')}
    </div>
    <div class="card" style="margin-bottom:16px">
      <div class="row between" style="margin-bottom:8px"><h3 style="font-size:20px">Journal du ${new Date(day + 'T00:00:00').toLocaleDateString('fr-FR', { day:'numeric', month:'long' })}</h3><select id="cEnt" style="width:auto"><option value="">Toutes les activités</option>${Object.entries(ENTITY).map(([kk, v]) => `<option value="${kk}" ${kk === ent ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      <p class="muted" style="font-size:12px;margin:0 0 8px">Chaque opération est enregistrée automatiquement avec son auteur. Ce journal ne peut être ni modifié ni effacé, y compris par le propriétaire.</p>
      ${(lg.data || []).length === 0 ? '<p class="muted">Aucune opération ce jour-là.</p>' : `<div class="tablewrap"><table class="table"><thead><tr><th>Heure</th><th>Activité</th><th>Opération</th><th>Par</th></tr></thead><tbody>${lg.data.map(l => `<tr><td style="white-space:nowrap">${new Date(l.created_at).toLocaleTimeString('fr-FR', { hour:'2-digit', minute:'2-digit' })}</td><td>${ENTITY[l.entity] || esc(l.entity)}</td><td>${esc(l.summary)}</td><td style="font-size:13px">${esc(who(l.actor_id, l.actor_role))}</td></tr>`).join('')}</tbody></table></div>`}
    </div>
    ${can(['owner']) ? `<form class="card" id="cThr"><h3 style="font-size:20px;margin-bottom:6px">Seuils d\u2019alerte</h3><p class="muted" style="font-size:13px;margin:0 0 12px">Vous êtes alerté quand un membre de l\u2019équipe dépasse ces seuils. Seul le propriétaire peut les modifier, et chaque changement est inscrit au journal.</p>
      <div class="row"><div class="field" style="flex:1 1 160px"><label for="tDisc">Remise ou baisse de prix au-delà de (%)</label><input id="tDisc" type="number" min="0" max="100" value="${o.alert_discount_pct ?? 10}"></div>
      <div class="field" style="flex:1 1 160px"><label for="tExp">Dépense à partir de (F)</label><input id="tExp" type="number" min="0" value="${o.alert_expense_amount ?? 20000}"></div>
      <div class="field" style="flex:1 1 160px"><label for="tGap">Écart de caisse à partir de (F)</label><input id="tGap" type="number" min="0" value="${o.alert_cash_gap_amount ?? 1000}"></div></div>
      <button class="primary">Enregistrer les seuils</button></form>` : ''}
    ${can(['owner']) ? (() => { const f = o.fraud_rules || { enabled: true, discount_count: 3, discount_days: 7, gap_count: 3, gap_days: 30, room_without_booking: true };
      return `<form class="card" id="cFraud" style="margin-top:16px"><h3 style="font-size:20px;margin-bottom:6px">Alertes antifraude</h3>
      <p class="muted" style="font-size:13px;margin:0 0 12px">Vous recevez une alerte (cloche et téléphone) dans ces situations. Seul le propriétaire peut modifier ces réglages.</p>
      <label class="row" style="gap:8px;margin-bottom:10px;font-weight:600"><input type="checkbox" id="fOn" ${f.enabled !== false ? 'checked' : ''} style="width:20px;min-height:20px"> Activer les alertes antifraude</label>
      <ul style="margin:0 0 12px;padding-left:18px;font-size:14px;line-height:1.7">
        <li>Réservation annulée, ou montant baissé, <strong>après un encaissement</strong></li>
        <li>Remises répétées par un même employé : <input id="fDc" type="number" min="1" max="50" value="${f.discount_count}" style="width:64px;min-height:34px;display:inline-block"> remises en <input id="fDd" type="number" min="1" max="90" value="${f.discount_days}" style="width:64px;min-height:34px;display:inline-block"> jours</li>
        <li>Écarts de caisse répétés par la même personne : <input id="fGc" type="number" min="1" max="50" value="${f.gap_count}" style="width:64px;min-height:34px;display:inline-block"> écarts en <input id="fGd" type="number" min="1" max="180" value="${f.gap_days}" style="width:64px;min-height:34px;display:inline-block"> jours</li>
        <li><label style="display:inline-flex;gap:6px;align-items:center;font-weight:500;margin:0"><input type="checkbox" id="fRm" ${f.room_without_booking !== false ? 'checked' : ''} style="width:18px;min-height:18px"> Chambre à nettoyer sans séjour enregistré (occupation non déclarée ?)</label></li>
      </ul><button class="primary">Enregistrer les alertes antifraude</button></form>`; })() : ''}`;
  $('cDay').onchange = (e) => { S._cday = e.target.value || today(); renderControle(); };
  $('cEnt').onchange = (e) => { S._cent = e.target.value; renderControle(); };
  $('cUnread').onchange = (e) => { S._cunread = e.target.checked; renderControle(); };
  const ra = $('cReadAll'); if (ra) ra.onclick = async () => { await sb.rpc('mark_alerts_read', { p_org: S.org, p_ids: null }); refreshAlertBadge(); renderControle(); };
  el.querySelectorAll('[data-read]').forEach(b => b.onclick = async () => { await sb.rpc('mark_alerts_read', { p_org: S.org, p_ids: [+b.dataset.read] }); refreshAlertBadge(); renderControle(); });
  const th = $('cThr'); if (th) th.onsubmit = async (e) => { e.preventDefault();
    const { error } = await sb.from('organizations').update({ alert_discount_pct: Math.min(100, Math.max(0, +$('tDisc').value || 0)), alert_expense_amount: Math.max(0, +$('tExp').value || 0), alert_cash_gap_amount: Math.max(0, +$('tGap').value || 0) }).eq('id', S.org);
    if (error) return toast(errMsg(error), true); toast('Seuils enregistrés.'); renderControle(); };
  const cf = $('cFraud'); if (cf) cf.onsubmit = async (e) => { e.preventDefault();
    const { error } = await sb.rpc('set_fraud_rules', { p_org: S.org, p_rules: { enabled: $('fOn').checked, discount_count: +$('fDc').value, discount_days: +$('fDd').value, gap_count: +$('fGc').value, gap_days: +$('fGd').value, room_without_booking: $('fRm').checked } });
    if (error) return toast(errMsg(error), true); toast('Alertes antifraude enregistrées.'); renderControle(); };
}
const MODULE_GROUPS = [['Hébergement', ['planning','clients','inventaire','menage']], ['Argent', ['depenses','factures']], ...(RESTO_ACTIF ? [['Restaurant & Bar', ['resto']]] : []), ['Pilotage', ['rapports','controle']], ['Organisation', ['pointage','notifs','multi','equipe']]].map(([t, l]) => [t, l.filter(k => !masque(k))]);
const MODULE_HELP = { planning: 'Vue calendrier des chambres', clients: 'Fichier clients et historique', resto: 'Caisse restaurant/bar, produits et stock', depenses: 'Charges fixes, opérationnelles, budget', factures: 'Factures numérotées', rapports: 'Rapports financiers et exports', mapage: 'Page publique et réservation en ligne', controle: 'Alertes et journal des actions', inventaire: 'Draps, serviettes, savons, entretien, minibar', pointage: 'Arrivées et départs du personnel, heures du mois', menage: 'Statuts « à nettoyer » et rappels de ménage', notifs: 'La cloche et les alertes en direct', multi: 'Sélecteur d’établissement (si vous en avez plusieurs)', equipe: 'Comptes du personnel et invitations' };
function askContacts(et){
  modal(`<h2 style="font-size:20px;margin-bottom:4px">Complétez vos coordonnées</h2><p class="muted" style="margin:0 0 12px;font-size:14px">Le téléphone et WhatsApp permettent à Nuittea et à vos clients de vous joindre.</p>
    <div class="field"><label for="acP">Téléphone</label><input id="acP" type="tel" inputmode="tel" value="${esc(et.public_phone || '+225 ')}"></div>
    <div class="field"><label for="acW">WhatsApp</label><input id="acW" type="tel" inputmode="tel" value="${esc(et.public_whatsapp || et.public_phone || '+225 ')}"></div>
    <div class="row between" style="margin-top:12px"><button type="button" data-close>Plus tard</button><button type="button" class="primary" id="acOk">Enregistrer</button></div>`);
  $('acOk').onclick = async () => { const p = obTel($('acP').value), w = obTel($('acW').value);
    if (!/^\+?[0-9]{8,15}$/.test(p) || !/^\+?[0-9]{8,15}$/.test(w)) return toast('Numéros invalides (8 chiffres au moins).', true);
    const { error } = await sb.from('establishments').update({ public_phone: p, public_whatsapp: w }).eq('id', et.id); if (error) return toast(errMsg(error), true);
    toast('Coordonnées enregistrées.'); closeModal(); };
}
function openModules(){
  const owner = can(['owner', 'admin']);
  modal(`<h2 style="font-size:22px;margin-bottom:4px">Fonctionnalités utilisées</h2><p class="muted" style="margin:0 0 12px;font-size:14px">Cochez ce dont votre établissement se sert : le menu n’affiche que ces modules. Rien n’est supprimé, vous pouvez les réactiver à tout moment.</p>
    ${MODULE_GROUPS.map(([gt, keys]) => `<div style="margin-bottom:12px"><label class="row between" style="flex-wrap:nowrap;margin-bottom:6px"><strong style="font-size:15px">${gt}</strong>${owner && keys.length > 1 ? `<span class="row" style="gap:6px;font-size:13px;flex-wrap:nowrap"><input type="checkbox" data-grp="${keys.join(',')}" ${keys.every(moduleOn) ? 'checked' : ''} style="width:18px;min-height:18px"> tout</span>` : ''}</label>
      <div style="display:grid;gap:6px">${keys.map(k => `<label class="card" style="margin:0;padding:10px 12px;display:flex;gap:10px;align-items:center;cursor:${owner ? 'pointer' : 'default'}"><input type="checkbox" data-mod="${k}" ${moduleOn(k) ? 'checked' : ''} ${owner ? '' : 'disabled'} style="width:20px;min-height:20px"><span><strong>${esc(MODULES[k])}</strong>${lockedView(k) ? ' <span class="pill st-trial">formule supérieure</span>' : ''}<br><span class="muted" style="font-size:12px">${esc(MODULE_HELP[k])}</span></span></label>`).join('')}</div></div>`).join('')}
    <p class="muted" style="font-size:12px;margin:10px 0 0">Toujours affichés : Accueil, Réservations, Chambres, Caisse et Réglages. Par défaut, seuls les volets liés aux réservations sont activés. Le propriétaire garde toujours l’accès à Réglages → Fonctionnalités.</p>
    ${owner ? '<button class="primary" id="modSave" style="width:100%;margin-top:12px">Enregistrer</button>' : '<p class="muted">Seul le propriétaire peut modifier ce choix.</p>'}`);
  if (!owner) return;
  document.querySelectorAll('[data-grp]').forEach(g => g.onchange = () => g.dataset.grp.split(',').forEach(k => { document.querySelector(`[data-mod="${k}"]`).checked = g.checked; }));
  $('modSave').onclick = async () => { const list = [...document.querySelectorAll('[data-mod]')].filter(c => c.checked).map(c => c.dataset.mod);
    const val = [...list, ...(S.modules || []).filter(masque)]; // les fonctions masquées gardent leur réglage
    const { error } = await sb.from('organizations').update({ enabled_modules: val }).eq('id', S.org); if (error) return toast(errMsg(error), true);
    S.modules = val; closeModal(); applyRoleNav(); syncTabbar(); toast('Menu mis à jour.'); if (!allowed(S.view)) go('dashboard'); };
}
async function setCurrency(c){
  const { error } = await sb.from('organizations').update({ display_currency: c }).eq('id', S.org); if (error) return toast(errMsg(error), true);
  S.currency = c; toast('Devise : ' + CURRENCIES[c][0]); go(S.view);
}
async function openAnalysis(months){
  modal('<p class="muted">Analyse en cours…</p>'); $('modalBody').style.maxWidth = '860px';
  const { data: a, error } = await sb.rpc('business_analytics', { p_org: S.org, p_months: months });
  if (error) { closeModal(); return toast(errMsg(error), true); }
  const s = a.series, cur = s[s.length - 1], prev = s[s.length - 2] || { revenue: 0, expenses: 0, result: 0, occupancy: 0, adr: 0 };
  const W = 640, H = 200, P = 28, max = Math.max(1, ...s.map(x => Math.max(x.revenue, x.expenses))), min = Math.min(0, ...s.map(x => x.result));
  const xs = (i) => P + i * (W - 2 * P) / Math.max(1, s.length - 1), ys = (v) => H - P - (v - min) / (max - min) * (H - 2 * P);
  const line = (k) => s.map((x, i) => `${i ? 'L' : 'M'}${xs(i).toFixed(1)},${ys(x[k]).toFixed(1)}`).join(' ');
  const bw = (W - 2 * P) / s.length * 0.55;
  const delta = (a1, b1, inv) => { const c = pctChg(a1, b1); if (c === null) return '<span class="muted">—</span>'; const good = inv ? c <= 0 : c >= 0; return `<span style="color:${good ? 'var(--green)' : 'var(--red)'};font-weight:700">${c >= 0 ? '▲' : '▼'} ${Math.abs(c)} %</span>`; };
  const revParts = [['Chambres', cur.rooms], ['Restaurant', (a.resto_by_outlet || {}).restaurant || 0], ['Bar', (a.resto_by_outlet || {}).bar || 0], ...(a.other_by_category || []).map(o => [o.category, o.amount])].filter(x => x[1] > 0);
  const expParts = [...(a.expenses_by_category || []).map(e => [e.category, e.amount]), ...(cur.resto_cost > 0 ? [['Coût des produits vendus', cur.resto_cost]] : [])];
  const bars = (parts, color, prevMap) => { const tot = parts.reduce((x, p) => x + p[1], 0) || 1; return parts.length ? parts.sort((x, y) => y[1] - x[1]).map(([l, v]) => `<div style="margin-bottom:8px"><div class="row between" style="font-size:13px;flex-wrap:nowrap"><span>${esc(l)}</span><span><strong>${money(v)}</strong> <span class="muted">${Math.round(v / tot * 100)} %</span>${prevMap && prevMap[l] != null ? ' ' + delta(v, prevMap[l], true) : ''}</span></div><div style="height:8px;border-radius:4px;background:var(--line)"><div style="height:8px;border-radius:4px;background:${color};width:${Math.max(2, v / tot * 100)}%"></div></div></div>`).join('') : '<p class="muted">Rien ce mois-ci.</p>'; };
  const margin = cur.revenue > 0 ? Math.round(cur.result / cur.revenue * 100) : 0;
  const alerts = [
    ...(a.budget_over || []).map(b => `Budget « ${esc(b.category)} » dépassé : ${money(b.spent)} pour ${money(b.budget)} prévus.`),
    ...(a.unpaid_total > 0 ? [`${money(a.unpaid_total)} restent à encaisser auprès de clients en séjour ou partis.`] : []),
    ...(a.due_expenses > 0 ? [`${money(a.due_expenses)} de charges arrivent à échéance dans les 7 jours.`] : []),
    ...(a.low_stock > 0 ? [`${plur(a.low_stock, 'produit', 'produits')} du restaurant/bar à réapprovisionner.`] : []),
    ...(cur.result < 0 ? ['Le mois est pour l’instant déficitaire : les dépenses dépassent les revenus.'] : []),
    ...(prev.occupancy && cur.occupancy < prev.occupancy - 10 ? [`Le taux d’occupation recule (${cur.occupancy} % contre ${prev.occupancy} %).`] : [])];
  const tile = (l, v, sub) => `<div class="card" style="padding:12px 14px"><div class="muted" style="font-size:12px;font-weight:700">${l}</div><div style="font-family:var(--display);font-size:22px;font-weight:800">${v}</div><div style="font-size:12px">${sub}</div></div>`;
  $('modalBody').innerHTML = `<div class="row between" style="margin-bottom:12px"><h2 style="font-size:24px">Analyse du chiffre d’affaires</h2><div class="row" style="gap:6px"><button class="small ${months === 6 ? '' : 'ghost'}" data-anm="6">6 mois</button><button class="small ${months === 12 ? '' : 'ghost'}" data-anm="12">12 mois</button><button class="small ghost" data-close style="border:0;font-size:18px" aria-label="Fermer">✕</button></div></div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin-bottom:14px">
      ${tile('Revenus du mois', money(cur.revenue), delta(cur.revenue, prev.revenue) + ' <span class="muted">vs mois dernier</span>')}
      ${tile('Dépenses du mois', money(cur.expenses), delta(cur.expenses, prev.expenses, true) + ' <span class="muted">vs mois dernier</span>')}
      ${tile('Résultat', `<span style="color:${cur.result < 0 ? 'var(--red)' : 'var(--green)'}">${cur.result < 0 ? '−' : ''}${money(Math.abs(cur.result))}</span>`, `Marge ${margin} %`)}
      ${tile('Occupation', cur.occupancy + ' %', `${plur(cur.sold, 'nuitée', 'nuitées')} · ${delta(cur.occupancy, prev.occupancy)}`)}
      ${tile('Prix moyen / nuit', money(cur.adr), delta(cur.adr, prev.adr))}
    </div>
    <div class="card" style="margin-bottom:14px;padding:12px"><div class="row" style="gap:14px;font-size:12px;margin-bottom:4px"><span><span style="display:inline-block;width:10px;height:10px;background:var(--green);border-radius:2px"></span> Revenus</span><span><span style="display:inline-block;width:10px;height:10px;background:var(--gold-l);border-radius:2px;border:1px solid var(--line)"></span> Dépenses</span><span><span style="display:inline-block;width:14px;height:2px;background:var(--ink);vertical-align:middle"></span> Résultat</span></div>
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto" role="img" aria-label="Revenus, dépenses et résultat par mois">
        <line x1="${P}" x2="${W - P}" y1="${ys(0)}" y2="${ys(0)}" stroke="var(--line)" stroke-width="1"/>
        ${s.map((x, i) => `<rect x="${xs(i) - bw / 2}" y="${ys(x.revenue)}" width="${bw / 2 - 1}" height="${Math.max(0, ys(0) - ys(x.revenue))}" rx="2" fill="var(--green)"><title>${moisFr(x.m)} · revenus ${money(x.revenue)}</title></rect><rect x="${xs(i) + 1}" y="${ys(x.expenses)}" width="${bw / 2 - 1}" height="${Math.max(0, ys(0) - ys(x.expenses))}" rx="2" fill="var(--gold-l)" stroke="var(--line)"><title>${moisFr(x.m)} · dépenses ${money(x.expenses)}</title></rect><text x="${xs(i)}" y="${H - 8}" text-anchor="middle" font-size="11" fill="currentColor" opacity=".6">${moisFr(x.m)}</text>`).join('')}
        <path d="${line('result')}" fill="none" stroke="var(--ink)" stroke-width="2"/>${s.map((x, i) => `<circle cx="${xs(i)}" cy="${ys(x.result)}" r="3.5" fill="var(--ink)"><title>${moisFr(x.m)} · résultat ${money(x.result)}</title></circle>`).join('')}
      </svg></div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px;margin-bottom:14px">
      <div class="card"><h3 style="font-size:16px;margin-bottom:10px">D’où viennent les revenus</h3>${bars(revParts, 'var(--green)')}</div>
      <div class="card"><h3 style="font-size:16px;margin-bottom:10px">Où part l’argent</h3>${bars(expParts, 'var(--gold)', a.expenses_prev_by_category)}</div>
    </div>
    ${(a.top_products || []).length ? `<div class="card" style="margin-bottom:14px"><h3 style="font-size:16px;margin-bottom:8px">Meilleurs produits du mois</h3>${a.top_products.map((t, i) => `<div class="row between" style="padding:5px 0;border-bottom:1px dashed var(--line);font-size:14px"><span>${i + 1}. ${esc(t.name)} <span class="muted">× ${+t.qty}</span></span><span>${money(t.amount)} <span class="muted">· marge ${money(t.margin)}</span></span></div>`).join('')}</div>` : ''}
    <div class="card" style="margin-bottom:14px"><h3 style="font-size:16px;margin-bottom:8px">Points d’attention</h3>${alerts.length ? alerts.map(x => `<div style="padding:6px 0;border-bottom:1px dashed var(--line);font-size:14px"> ${x}</div>`).join('') : '<p class="muted" style="margin:0">Rien à signaler ce mois-ci. </p>'}</div>
    <div class="tablewrap"><table class="table" style="font-size:13px"><thead><tr><th>Mois</th><th>Chambres</th><th>Resto/Bar</th><th>Autres</th><th>Dépenses</th><th>Résultat</th><th>Occup.</th></tr></thead><tbody>
      ${s.slice().reverse().map(x => `<tr><td>${new Date(x.m + 'T00:00:00').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</td><td>${money(x.rooms)}</td><td>${money(x.resto)}</td><td>${money(x.other)}</td><td>${money(x.expenses)}</td><td style="font-weight:700;color:${x.result < 0 ? 'var(--red)' : 'var(--green)'}">${money(x.result)}</td><td>${x.occupancy} %</td></tr>`).join('')}
    </tbody></table></div>
    <p class="muted" style="font-size:12px;margin:10px 0 0">Revenus des chambres comptés par nuitée vendue ; restaurant/bar et autres entrées selon les encaissements ; dépenses = charges enregistrées + coût d’achat des produits vendus.</p>`;
  document.querySelectorAll('[data-anm]').forEach(b => b.onclick = () => openAnalysis(Number(b.dataset.anm)));
}
