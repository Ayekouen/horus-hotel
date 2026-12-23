// Nuittea Manager : partie « depenses », chargée à la demande par index.html (voir mod()).
async function openExpenseForm({ fromCaisse = false, due = null, onDone }){
  const thr = await expenseThreshold();
  const isOwner = can(['owner']);
  let nature = due ? 'fixed' : 'operational', cat = due ? due.category : EXP_CATS.operational[0], receipt = null;
  modal(`<h2 style="font-size:24px;margin-bottom:12px">${due ? 'Payer : ' + esc(due.label) : 'Nouvelle dépense'}</h2><form id="xF">
    ${due ? `<p class="muted" style="margin:-6px 0 12px">${esc(due.category)} · échéance ${dfr(due.due_date)}</p>` : `
    ${fromCaisse ? '' : `<div class="row" style="gap:6px;margin-bottom:12px"><button type="button" class="small" data-nat="operational">Charge opérationnelle</button><button type="button" class="small" data-nat="fixed">Charge fixe</button></div>`}
    <div style="font-weight:600;margin-bottom:6px">Catégorie</div><div id="xC" class="row" style="gap:6px;margin-bottom:12px"></div>`}
    <div class="row"><div class="field" style="flex:1 1 130px"><label for="xA">Montant (F)</label><input id="xA" type="number" min="1" required value="${due ? Number(due.amount) : ''}"></div>
      <div class="field" style="flex:1 1 140px"><label for="xM">Payé par</label><select id="xM">${opt(PMETHOD, fromCaisse ? 'cash' : (due ? 'bank_transfer' : 'cash'))}</select></div></div>
    ${due ? '' : `<div class="field"><label for="xL">Libellé</label><input id="xL" required maxlength="200" placeholder="Ex. : réparation climatiseur T104"></div>`}
    <div class="field"><label for="xR">Référence (facultatif)</label><input id="xR" maxlength="80" placeholder="N° de facture ou de transaction"></div>
    <div class="field"><label for="xP">Justificatif (photo ou PDF)</label><input id="xP" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" capture="environment"><div id="xPs" class="muted" style="font-size:13px;margin-top:4px">${isOwner ? 'Facultatif' : `Obligatoire à partir de ${money(thr)}`}</div></div>
    <div id="xW" class="hidden" style="background:var(--amber-l);border-radius:14px;padding:10px 14px;font-size:14px;color:var(--amber);margin-bottom:12px">Montant supérieur au seuil fixé par le propriétaire : la dépense sera <strong>en attente de sa validation</strong>.</div>
    <div class="row"><button class="primary" id="xGo">Enregistrer</button><button type="button" class="ghost" data-close>Annuler</button></div></form>`);
  const drawCats = () => { const c = $('xC'); if (!c) return;
    const cats = EXP_CATS[nature].includes(cat) || !cat ? EXP_CATS[nature] : EXP_CATS[nature].concat(cat);
    c.innerHTML = cats.map(x => `<button type="button" class="small ${x === cat ? 'primary' : 'ghost'}" data-cat="${esc(x)}">${esc(x)}</button>`).join('') + `<input id="xCo" maxlength="60" placeholder="Autre poste…" style="width:150px;min-height:34px;padding:4px 10px">`;
    c.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { cat = b.dataset.cat; drawCats(); });
    $('xCo').onchange = () => { const v = $('xCo').value.trim(); if (v) { cat = v; drawCats(); } };
    document.querySelectorAll('#xF [data-nat]').forEach(b => b.className = 'small ' + (b.dataset.nat === nature ? 'primary' : 'ghost')); };
  document.querySelectorAll('#xF [data-nat]').forEach(b => b.onclick = () => { nature = b.dataset.nat; cat = EXP_CATS[nature][0]; drawCats(); });
  drawCats();
  const warn = () => $('xW').classList.toggle('hidden', isOwner || !(+$('xA').value >= thr));
  $('xA').oninput = warn; warn();
  $('xP').onchange = async () => { const f = $('xP').files[0]; if (!f) return; $('xPs').textContent = 'Envoi du justificatif…'; $('xGo').disabled = true;
    try { receipt = await uploadReceipt(f); $('xPs').textContent = '✓ ' + f.name; } catch (er) { receipt = null; $('xPs').textContent = errMsg(er); toast(errMsg(er), true); }
    $('xGo').disabled = false; };
  $('xF').onsubmit = async (e) => { e.preventDefault();
    const amount = +$('xA').value;
    if (!isOwner && amount >= thr && !receipt) return toast(`Ajoutez la photo du justificatif (obligatoire à partir de ${money(thr)}).`, true);
    $('xGo').disabled = true;
    const common = { amount, method: $('xM').value, reference: $('xR').value.trim() || null, receipt_path: receipt };
    const q = due ? sb.from('expenses').update({ ...common, status: 'paid', paid_on: today() }).eq('id', due.id).select('status').single()
      : sb.from('expenses').insert({ ...common, establishment_id: S.est, nature, category: cat, label: $('xL').value.trim(), status: 'paid' }).select('status').single();
    const { data, error } = await q;
    if (error) { $('xGo').disabled = false; return toast(errMsg(error), true); }
    closeModal(); toast(data && data.status === 'pending' ? 'Dépense enregistrée, en attente de validation du propriétaire.' : 'Dépense enregistrée.'); onDone && onDone(); };
}
function openRecurringForm(r, done){
  modal(`<h2 style="font-size:24px;margin-bottom:12px">${r ? 'Modifier la charge fixe' : 'Nouvelle charge fixe'}</h2><form id="rcF">
    <div class="field"><label for="rcL">Libellé</label><input id="rcL" required maxlength="200" value="${esc(r ? r.label : '')}" placeholder="Ex. : loyer du bâtiment"></div>
    <div class="row"><div class="field" style="flex:1 1 160px"><label for="rcC">Poste</label><select id="rcC" data-max="60" data-value="${esc((r && r.category) || '')}">${EXP_CATS.fixed.map(c => `<option ${r && r.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
      <div class="field" style="flex:1 1 120px"><label for="rcA">Montant (F)</label><input id="rcA" type="number" min="1" required value="${r ? Number(r.amount) : ''}"></div>
      <div class="field" style="flex:0 1 110px"><label for="rcD">Jour du mois</label><input id="rcD" type="number" min="1" max="28" required value="${r ? r.day_of_month : 5}"></div></div>
    ${r ? `<label class="row" style="gap:8px;margin-bottom:12px"><input type="checkbox" id="rcOn" style="width:auto" ${r.is_active ? 'checked' : ''}> Active</label>` : ''}
    <p class="muted" style="font-size:13px">Les montants déjà créés pour ce mois ne changent pas ; la modification s'applique aux mois suivants.</p>
    <div class="row"><button class="primary">Enregistrer</button><button type="button" class="ghost" data-close>Annuler</button></div></form>`);
  $('rcF').onsubmit = async (e) => { e.preventDefault();
    const v = { label: $('rcL').value.trim(), category: $('rcC').value, amount: +$('rcA').value, day_of_month: +$('rcD').value };
    const { error } = r ? await sb.from('recurring_charges').update({ ...v, is_active: $('rcOn').checked }).eq('id', r.id) : await sb.from('recurring_charges').insert({ ...v, establishment_id: S.est });
    if (error) return toast(errMsg(error), true); closeModal(); toast('Charge fixe enregistrée.'); (done || renderDepenses)(); };
}
async function renderDepenses(){
  const el = $('v-depenses'); keepOrSkel(el);
  if (!can(['owner','admin','manager','accountant'])) { el.innerHTML = head('Dépenses') + '<p class="muted">Accès réservé.</p>'; return; }
  await loadEst(); await teamNames();
  const month = S.depMonth || today().slice(0, 7); S.depMonth = month;
  const tab = S.depTab || 'overview';
  const a = month + '-01', last = new Date(+month.slice(0, 4), +month.slice(5, 7), 0).getDate(), b = month + '-' + String(last).padStart(2, '0');
  await sb.rpc('generate_recurring_charges', { p_est: S.est, p_month: a });
  const [xR, lR, bR, rR, fR, pR] = await Promise.all([
    sb.from('expenses').select('*').eq('establishment_id', S.est).or(`and(paid_on.gte.${a},paid_on.lte.${b}),and(status.eq.due,due_date.gte.${a},due_date.lte.${b})`).order('created_at', { ascending: false }),
    sb.from('cash_movements').select('*').eq('establishment_id', S.est).eq('kind', 'expense').is('expense_id', null).gte('created_at', a).lte('created_at', b + 'T23:59:59'),
    sb.from('expense_budgets').select('*').eq('establishment_id', S.est),
    sb.from('recurring_charges').select('*').eq('establishment_id', S.est).order('day_of_month'),
    sb.rpc('financial_report', { p_org: S.org, p_from: a, p_to: b }),
    sb.from('expenses').select('*').eq('establishment_id', S.est).eq('status', 'pending').order('created_at')
  ]);
  const legacy = (lR.data || []).map(m => ({ id: m.id, legacy: true, nature: 'operational', category: m.category || 'Caisse', label: m.label, amount: m.amount, method: 'cash', status: 'paid', paid_on: m.created_at.slice(0, 10), receipt_path: m.receipt_path, created_by: m.created_by }));
  const xs = (xR.data || []).concat(legacy);
  const spent = xs.filter(x => x.status !== 'due');
  const budgets = Object.fromEntries((bR.data || []).map(x => [x.category, Number(x.monthly_amount)]));
  const rec = rR.data || [], rep = fR.data || {}, pending = pR.data || [];
  const sumA = (arr) => arr.reduce((s, x) => s + Number(x.amount), 0);
  const fixed = xs.filter(x => x.nature === 'fixed'), ops = spent.filter(x => x.nature === 'operational'), petty = spent.filter(x => x.method === 'cash');
  const total = sumA(spent), budgetTotal = Object.entries(budgets).filter(([k]) => k !== PETTY).reduce((s, [, v]) => s + v, 0) + sumA(fixed);
  const byCat = {}; ops.forEach(x => byCat[x.category] = (byCat[x.category] || 0) + Number(x.amount));
  const overCats = Object.keys(budgets).filter(k => k !== PETTY && budgets[k] > 0 && (byCat[k] || 0) > budgets[k]);
  const pct = budgetTotal > 0 ? Math.round(total * 100 / budgetTotal) : 0;
  const canBudget = can(['owner','admin']), canRec = can(['owner','admin','manager','accountant']), canDel = can(['owner','admin','manager']), isOwner = can(['owner']);
  const kpi = (l, v, sub, style='') => `<div class="card kpi ${style === 'dark' ? 'dark' : ''}" style="${style === 'dark' ? '' : style}"><div class="l">${l}</div><div class="v">${v}</div>${sub}</div>`;
  const stPill = (x) => `<span class="pill ${EXPST[x.status][1]}">${EXPST[x.status][0]}</span>`;
  const expRow = (x, cols) => `<tr><td>${dmy(x.paid_on || x.due_date)}</td>${cols.includes('cat') ? `<td>${esc(x.category)}</td>` : ''}<td><strong>${esc(x.label)}</strong>${x.decision_note ? `<br><span class="muted" style="font-size:12px">${esc(x.decision_note)}</span>` : ''}</td><td>${x.status === 'due' ? '—' : PMETHOD[x.method] || ''}</td><td>${esc(who(x.created_by))}</td><td style="text-align:right;font-weight:700;white-space:nowrap">${money(x.amount)}</td><td>${stPill(x)}</td>
    <td style="white-space:nowrap">${x.receipt_path ? `<button class="small ghost" data-just="${esc(x.receipt_path)}">Pièce</button>` : ''}${x.status === 'due' ? `<button class="small primary" data-pay="${x.id}">Payer</button>${canDel ? `<button class="small ghost" data-del="${x.id}" aria-label="Retirer ce mois">✕</button>` : ''}` : ''}${x.status === 'pending' && isOwner ? `<button class="small primary" data-ok="${x.id}">Valider</button><button class="small ghost" data-no="${x.id}">Refuser</button>` : ''}</td></tr>`;
  const table = (arr, cols, empty) => arr.length ? `<div class="tablewrap"><table class="table"><thead><tr><th>Date</th>${cols.includes('cat') ? '<th>Poste</th>' : ''}<th>Libellé</th><th>Payé via</th><th>Par</th><th style="text-align:right">Montant</th><th>Statut</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody>${arr.map(x => expRow(x, cols)).join('')}</tbody></table></div>` : `<p class="muted">${empty}</p>`;
  const budgetBlock = () => { const cats = [...new Set([...EXP_CATS.operational, ...Object.keys(byCat)])].filter(c => budgets[c] || byCat[c]);
    return `<div class="card"><div class="row between" style="margin-bottom:12px"><h3 style="font-size:20px">Budget par poste</h3>${canBudget ? '<button class="small ghost" id="dBud">Modifier le budget</button>' : ''}</div>
    ${cats.length ? cats.map(c => { const v = byCat[c] || 0, bu = budgets[c] || 0, over = bu > 0 && v > bu; return `<div style="margin-bottom:12px"><div class="row between" style="font-size:14px"><strong>${esc(c)}</strong><span style="${over ? 'color:var(--red);font-weight:700' : ''}">${money(v)}${bu ? ' / ' + money(bu) : ''}</span></div><div style="height:8px;border-radius:4px;background:var(--amber);margin-top:6px"><div style="width:${bu ? Math.min(100, Math.round(v * 100 / bu)) : 100}%;height:8px;border-radius:4px;background:${over ? 'var(--green)' : bu ? 'var(--ink)' : 'var(--amber)'}"></div></div>${over ? `<div style="font-size:12px;color:var(--red);margin-top:3px">Dépassement de ${money(v - bu)}</div>` : ''}</div>`; }).join('') : `<p class="muted">Aucun budget défini.${canBudget ? ' Cliquez sur « Modifier le budget ».' : ''}</p>`}
    <div style="border-top:1px solid #E2D5C1;padding-top:12px;font-size:14px">
      <div class="row between"><span>Chiffre d'affaires hébergement du mois</span><strong>${money(rep.room_revenue)}</strong></div>
      <div class="row between"><span>Total dépenses</span><strong>−${money(total)}</strong></div>
      <div class="row between" style="font-size:17px;color:${(rep.room_revenue || 0) - total >= 0 ? 'var(--ok)' : 'var(--red)'}"><strong>Résultat estimé</strong><strong>${money((rep.room_revenue || 0) - total)}</strong></div></div></div>`; };
  const recBlock = () => `<div class="card"><div class="row between" style="margin-bottom:10px"><h3 style="font-size:20px">Charges fixes récurrentes</h3>${canRec ? '<button class="small primary" id="dRecAdd">+ Ajouter une charge fixe</button>' : ''}</div>
    <p class="muted" style="font-size:13px;margin:-4px 0 10px">Elles sont créées automatiquement chaque mois, à payer à leur échéance.</p>
    ${rec.length ? `<div class="tablewrap"><table class="table"><thead><tr><th>Charge</th><th>Poste</th><th>Jour</th><th style="text-align:right">Montant</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody>${rec.map((r, i) => `<tr style="${r.is_active ? '' : 'opacity:.5'}"><td><strong>${esc(r.label)}</strong></td><td>${esc(r.category)}</td><td>le ${r.day_of_month}</td><td style="text-align:right">${money(r.amount)}</td><td>${canRec ? `<button class="small ghost" data-rec="${i}">Modifier</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Aucune charge fixe. Ajoutez le loyer, les salaires, l’électricité…</p>'}</div>`;
  const TABS = [['overview','Vue d’ensemble'],['fixed','Charges fixes'],['operational','Charges opérationnelles'],['petty','Petite caisse'],['pending','À valider' + (pending.length ? ' · ' + pending.length : '')]];
  const fixedPaid = fixed.filter(x => x.status !== 'due');
  let body = '';
  if (tab === 'overview') body = `<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,600px),1fr));gap:16px;align-items:start;margin-bottom:16px"><div class="card"><h3 style="font-size:20px;margin-bottom:10px">Charges fixes du mois</h3>${table(fixed.slice().sort((p, q) => String(p.due_date || p.paid_on).localeCompare(String(q.due_date || q.paid_on))), [], 'Aucune charge fixe ce mois.')}</div>${budgetBlock()}</div>
    <div class="card"><h3 style="font-size:20px;margin-bottom:10px">Dernières charges opérationnelles</h3>${table(ops.slice(0, 10), ['cat'], 'Aucune dépense ce mois.')}</div>`;
  if (tab === 'fixed') body = `<div class="card" style="margin-bottom:16px"><h3 style="font-size:20px;margin-bottom:10px">Ce mois</h3>${table(fixed, ['cat'], 'Aucune charge fixe ce mois.')}</div>${recBlock()}`;
  if (tab === 'operational') { const f = S.depCat || 'all'; const arr = ops.filter(x => f === 'all' || x.category === f);
    body = `<div class="card"><div class="row between" style="margin-bottom:10px"><h3 style="font-size:20px">Charges opérationnelles</h3><select id="dCat" style="width:auto"><option value="all">Tous les postes</option>${[...new Set(ops.map(x => x.category))].map(c => `<option ${c === f ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>${table(arr, ['cat'], 'Aucune dépense.')}</div>`; }
  if (tab === 'petty') { const cap = budgets[PETTY] || 0, ps = sumA(petty);
    body = `<div class="card"><div class="row between" style="margin-bottom:6px"><h3 style="font-size:20px">Petite caisse</h3><strong>${money(ps)}${cap ? ' / ' + money(cap) : ''}</strong></div>
      <p class="muted" style="font-size:13px;margin:0 0 10px">Dépenses payées en espèces depuis la caisse.${cap ? '' : canBudget ? ' Fixez un plafond dans « Modifier le budget ».' : ''}</p>
      ${cap ? `<div style="height:8px;border-radius:4px;background:var(--amber);margin-bottom:14px"><div style="width:${Math.min(100, Math.round(ps * 100 / cap))}%;height:8px;border-radius:4px;background:${ps > cap ? 'var(--green)' : 'var(--ink)'}"></div></div>` : ''}
      ${table(petty, ['cat'], 'Aucune sortie de caisse ce mois.')}</div>`; }
  if (tab === 'pending') { const rej = xs.filter(x => x.status === 'rejected');
    body = `<div class="card" style="margin-bottom:16px"><h3 style="font-size:20px;margin-bottom:4px">En attente de validation</h3><p class="muted" style="font-size:13px;margin:0 0 10px">Dépenses au-dessus du seuil, saisies par l'équipe.${isOwner ? '' : ' Seul le propriétaire peut les valider.'}</p>${table(pending, ['cat'], 'Rien à valider.')}</div>
      <div class="card"><h3 style="font-size:20px;margin-bottom:10px">Contestées ce mois</h3>${table(rej, ['cat'], 'Aucune dépense contestée.')}</div>`; }

  el.innerHTML = head('Dépenses', `<input id="dMonth" aria-label="Mois" type="month" value="${month}" style="width:auto">${canBudget ? '<button class="ghost" id="dBud2">Modifier le budget</button>' : ''}<button class="primary" id="dNew">+ Nouvelle dépense</button>`) + readOnlyNote() +
    `<div class="row" role="tablist" style="gap:6px;background:var(--amber);padding:5px;border-radius:26px;width:fit-content;max-width:100%;overflow-x:auto;margin-bottom:16px;flex-wrap:nowrap">${TABS.map(([k, l]) => `<button role="tab" aria-selected="${k === tab}" class="small ${k === tab ? 'primary' : 'ghost'}" style="white-space:nowrap;border:0" data-tab="${k}">${l}</button>`).join('')}</div>
    <div class="grid g4" style="margin-bottom:16px">
      ${kpi('Dépensé ce mois', money(total), `<div style="height:8px;border-radius:4px;background:rgba(255,255,255,.2);margin-top:10px"><div style="width:${Math.min(100, pct)}%;height:8px;border-radius:4px;background:var(--prog,#E9A27A)"></div></div><div style="font-size:13px;opacity:.8;margin-top:6px">${budgetTotal ? pct + ' % du budget de ' + money(budgetTotal) : 'Aucun budget défini'}</div>`, 'dark')}
      ${kpi('Charges fixes', money(sumA(fixed)), `<div class="muted" style="font-size:13px;margin-top:4px">${fixedPaid.length} sur ${plur(fixed.length, 'réglée', 'réglées')}</div>`)}
      ${kpi('Charges opérationnelles', money(sumA(ops)), `<div style="font-size:13px;margin-top:4px;${overCats.length ? 'color:var(--red);font-weight:600' : ''}" class="${overCats.length ? '' : 'muted'}">${overCats.length ? esc(overCats.join(', ')) + ' au-dessus du budget' : 'Dans le budget'}</div>`)}
      ${kpi('Petite caisse', money(sumA(petty)), `<div class="muted" style="font-size:13px;margin-top:4px">sorties en espèces${budgets[PETTY] ? ' · plafond ' + money(budgets[PETTY]) : ''}</div>`)}
    </div>` + body;

  $('dMonth').onchange = () => { if ($('dMonth').value) { S.depMonth = $('dMonth').value; renderDepenses(); } };
  el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { S.depTab = b.dataset.tab; renderDepenses(); });
  const dc = $('dCat'); if (dc) dc.onchange = () => { S.depCat = dc.value; renderDepenses(); };
  $('dNew').onclick = () => openExpenseForm({ onDone: renderDepenses });
  el.querySelectorAll('[data-just]').forEach(b => b.onclick = () => viewReceipt(b.dataset.just));
  el.querySelectorAll('[data-pay]').forEach(b => b.onclick = () => openExpenseForm({ due: xs.find(x => x.id === b.dataset.pay), onDone: renderDepenses }));
  el.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { if (!b.dataset.c) { b.dataset.c = 1; b.textContent = 'Retirer ce mois ?'; return; }
    const { error } = await sb.from('expenses').delete().eq('id', b.dataset.del); if (error) return toast(errMsg(error), true); toast('Charge retirée pour ce mois.'); renderDepenses(); });
  el.querySelectorAll('[data-ok]').forEach(b => b.onclick = async () => { const { error } = await sb.rpc('decide_expense', { p_id: b.dataset.ok, p_approve: true }); if (error) return toast(errMsg(error), true); toast('Dépense validée.'); renderDepenses(); });
  el.querySelectorAll('[data-no]').forEach(b => b.onclick = () => {
    modal(`<h2 style="font-size:24px;margin-bottom:8px">Refuser la dépense</h2><p class="muted">La dépense restera enregistrée (l'argent est déjà sorti) mais sera marquée « contestée » et visible dans le journal de contrôle.</p>
      <form id="noF"><div class="field"><label for="noN">Motif</label><input id="noN" required minlength="3" maxlength="300"></div><div class="row"><button class="primary">Refuser</button><button type="button" class="ghost" data-close>Annuler</button></div></form>`);
    $('noF').onsubmit = async (e) => { e.preventDefault(); const { error } = await sb.rpc('decide_expense', { p_id: b.dataset.no, p_approve: false, p_note: $('noN').value.trim() }); if (error) return toast(errMsg(error), true); closeModal(); toast('Dépense contestée.'); renderDepenses(); }; });
  const recForm = (r) => openRecurringForm(r, renderDepenses);
  const ra = $('dRecAdd'); if (ra) ra.onclick = () => recForm(null);
  el.querySelectorAll('[data-rec]').forEach(b => b.onclick = () => recForm(rec[+b.dataset.rec]));
  const budForm = () => {
    const cats = [...EXP_CATS.operational, PETTY];
    modal(`<h2 style="font-size:24px;margin-bottom:6px">Budget mensuel</h2><p class="muted" style="margin:0 0 12px">Montant prévu chaque mois par poste. Les charges fixes s'ajoutent automatiquement au budget total.</p>
      <form id="bdF">${cats.map((c, i) => `<div class="row between" style="margin-bottom:8px;flex-wrap:nowrap"><label for="bd${i}" style="flex:1">${esc(c)}${c === PETTY ? ' <span class="muted">(plafond)</span>' : ''}</label><input id="bd${i}" type="number" min="0" style="width:150px" value="${budgets[c] || ''}" placeholder="0"></div>`).join('')}
      <div class="row" style="margin-top:12px"><button class="primary">Enregistrer</button><button type="button" class="ghost" data-close>Annuler</button></div></form>`);
    $('bdF').onsubmit = async (e) => { e.preventDefault();
      const up = cats.map((c, i) => ({ establishment_id: S.est, category: c, monthly_amount: +$('bd' + i).value || 0, updated_at: new Date().toISOString() })).filter((x, i) => x.monthly_amount > 0 || budgets[cats[i]] != null);
      if (up.length) { const { error } = await sb.from('expense_budgets').upsert(up, { onConflict: 'establishment_id,category' }); if (error) return toast(errMsg(error), true); }
      closeModal(); toast('Budget enregistré.'); renderDepenses(); };
  };
  ['dBud', 'dBud2'].forEach(id => { const x = $(id); if (x) x.onclick = budForm; });
}
