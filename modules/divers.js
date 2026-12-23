// Nuittea Manager : partie « divers », chargée à la demande par index.html (voir mod()).
let PASS_TIMER = null;
const minsLeft = (d) => Math.round((new Date(d) - Date.now()) / 60000);
async function renderPasses(){
  const el = $('v-passes'); clearInterval(PASS_TIMER);
  if (!el.dataset.loaded) keepOrSkel(el);
  await loadEst();
  const t = today(), mgr = can(['owner','admin','manager']);
  const [fo, ps, rs] = await Promise.all([
    sb.from('pass_formulas').select('*').eq('establishment_id', S.est).eq('is_active', true).order('sort_order').order('hours'),
    sb.from('room_passes').select('*').eq('establishment_id', S.est).neq('status', 'cancelled').gte('start_at', t + 'T00:00:00').lt('start_at', addDays(t, 1) + 'T00:00:00').order('start_at', { ascending: false }),
    sb.from('reservations').select('room_id,guest_name,status,check_in,check_out').eq('establishment_id', S.est).in('status', ['pending','confirmed','checked_in']).lte('check_in', t).gte('check_out', t)
  ]);
  if (S.view !== 'passes') return;
  el.dataset.loaded = '1';
  const F = fo.data || [], P = ps.data || [], R = rs.data || [];
  const night = (rid) => R.find(r => r.room_id === rid && ((r.check_in <= t && r.check_out > t) || (r.status === 'checked_in' && r.check_out === t)));
  const live = (rid) => P.find(p => p.room_id === rid && p.status === 'active');
  const done = P.filter(p => p.status === 'done' || p.status === 'active');
  const total = done.reduce((a, p) => a + Number(p.price), 0);
  const card = (rm) => {
    const p = live(rm.id), n = night(rm.id), oos = rm.housekeeping_status === 'out_of_service';
    if (p) { const m = minsLeft(p.end_at), late = m < 0;
      return `<div class="card" style="border-color:${late ? 'var(--red)' : 'var(--amber,#C48E26)'};display:flex;flex-direction:column;gap:6px">
        <div class="row between"><strong style="font-size:18px">${esc(rm.number)}</strong><span class="pill ${late ? 'st-expired' : 'st-pending'}">${late ? 'Dépassée' : 'En passe'}</span></div>
        <div style="font-size:14px">${esc(p.label)} · ${hhmm(p.start_at)} → ${hhmm(p.end_at)}${p.guest_name ? '<br>' + esc(p.guest_name) : ''}</div>
        <div style="font-weight:800;font-size:20px;color:${late ? 'var(--red)' : 'var(--ink)'}">${late ? '+' + Math.abs(m) + ' min' : m >= 60 ? Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0') : m + ' min'}</div>
        <button class="small primary" data-pend="${esc(p.id)}">Terminer · libérer</button></div>`; }
    if (n) return `<div class="card" style="opacity:.75;display:flex;flex-direction:column;gap:6px"><div class="row between"><strong style="font-size:18px">${esc(rm.number)}</strong><span class="pill st-trial">Nuit</span></div><div class="muted" style="font-size:13px">Réservée pour la nuit${n.guest_name ? ' · ' + esc(n.guest_name) : ''}</div></div>`;
    if (oos) return `<div class="card" style="opacity:.6"><div class="row between"><strong style="font-size:18px">${esc(rm.number)}</strong><span class="pill st-expired">Hors service</span></div></div>`;
    const dirty = ['dirty', 'cleaning'].includes(rm.housekeeping_status);
    return `<div class="card" style="display:flex;flex-direction:column;gap:6px"><div class="row between"><strong style="font-size:18px">${esc(rm.number)}</strong><span class="pill ${dirty ? 'st-pending' : 'st-active'}">${dirty ? 'À nettoyer' : 'Libre'}</span></div>
      <div class="muted" style="font-size:13px">${esc(rm.room_type || 'Chambre')}</div>
      <button class="small ${dirty ? 'ghost' : 'primary'}" data-pnew="${esc(rm.id)}" ${F.length ? '' : 'disabled'}>Nouvelle passe</button></div>`;
  };
  el.innerHTML = head('Passes', `${mgr ? '<button class="small ghost" id="pTar">Tarifs des passes</button>' : ''}<button class="small primary" id="pNew" ${F.length ? '' : 'disabled'}>Nouvelle passe</button>`) +
    (F.length ? '' : `<div class="card" style="margin-bottom:16px;background:var(--gold-l,#fbf2dc)"><strong>Aucun tarif de passe.</strong> ${mgr ? 'Définissez vos formules (ex. « Passe 2 h — 5 000 F ») pour commencer.' : 'Demandez au responsable de définir les tarifs des passes.'}${mgr ? ' <button class="small primary" id="pTar2" style="margin-left:8px">Définir les tarifs</button>' : ''}</div>`) +
    `<div class="grid g5" style="margin-bottom:14px"><div class="card kpi"><div class="l">Passes aujourd’hui</div><div class="v">${done.length}</div></div><div class="card kpi"><div class="l">En cours</div><div class="v">${P.filter(p => p.status === 'active').length}</div></div><div class="card kpi"><div class="l">Montant du jour</div><div class="v">${money(total)}</div></div></div>
    <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:12px;margin-bottom:20px">${S.rooms.filter(r => r.establishment_id === S.est).map(card).join('') || '<p class="muted">Ajoutez d’abord des chambres.</p>'}</div>
    ${P.length ? `<div class="card"><h3 style="font-size:18px;margin-bottom:8px">Passes du jour</h3><div class="tablewrap"><table class="table"><thead><tr><th>Chambre</th><th>Formule</th><th>Horaire</th><th>Client</th><th>Statut</th><th class="r">Prix</th></tr></thead><tbody>
      ${P.map(p => { const rm = S.rooms.find(r => r.id === p.room_id) || {}; return `<tr><td><strong>${esc(rm.number || '')}</strong></td><td>${esc(p.label)}</td><td>${hhmm(p.start_at)} → ${hhmm(p.ended_at || p.end_at)}</td><td>${esc(p.guest_name || '—')}</td><td>${p.status === 'active' ? 'En cours' : 'Terminée'}</td><td class="r">${money(p.price)}</td></tr>`; }).join('')}</tbody></table></div></div>` : ''}`;
  const tar = () => openPassTarifs(); if ($('pTar')) $('pTar').onclick = tar; if ($('pTar2')) $('pTar2').onclick = tar;
  if ($('pNew')) $('pNew').onclick = () => openPassForm(null, F, P, R);
  el.querySelectorAll('[data-pnew]').forEach(b => b.onclick = () => openPassForm(b.dataset.pnew, F, P, R));
  el.querySelectorAll('[data-pend]').forEach(b => b.onclick = async () => {
    const p = P.find(x => x.id === b.dataset.pend); b.disabled = true;
    const now = new Date().toISOString();
    const { error } = await sb.from('room_passes').update({ status: 'done', ended_at: now, end_at: new Date(p.end_at) > new Date() ? now : p.end_at }).eq('id', p.id);
    if (error) { b.disabled = false; return toast(errMsg(error), true); }
    await sb.from('rooms').update({ housekeeping_status: 'dirty' }).eq('id', p.room_id);
    const rm = S.rooms.find(r => r.id === p.room_id); if (rm) rm.housekeeping_status = 'dirty';
    toast('Passe terminée : la chambre passe « à nettoyer ».'); renderPasses();
  });
  PASS_TIMER = setInterval(() => { if (S.view === 'passes' && $('modal').classList.contains('hidden')) renderPasses(); else if (S.view !== 'passes') clearInterval(PASS_TIMER); }, 60000);
}
function openPassForm(roomId, F, P, R){
  const t = today();
  const busy = new Set([...P.filter(p => p.status === 'active').map(p => p.room_id), ...R.filter(r => (r.check_in <= t && r.check_out > t) || (r.status === 'checked_in' && r.check_out === t)).map(r => r.room_id)]);
  const free = S.rooms.filter(r => r.establishment_id === S.est && r.housekeeping_status !== 'out_of_service' && !busy.has(r.id));
  if (!free.length) return toast('Aucune chambre libre pour une passe.', true);
  const st = { room: roomId && free.some(r => r.id === roomId) ? roomId : free[0].id, f: null, start: new Date().toTimeString().slice(0, 5), name: '', phone: '', pay: true, method: 'cash' };
  const fits = () => { const rm = S.rooms.find(r => r.id === st.room) || {}; return F.filter(f => !f.room_type || f.room_type === rm.room_type); };
  const draw = () => {
    const L = fits(); if (!L.some(f => f.id === st.f)) st.f = L[0] ? L[0].id : null;
    const f = F.find(x => x.id === st.f);
    const [h, m] = st.start.split(':').map(Number); const s0 = new Date(); s0.setHours(h, m, 0, 0); const e0 = f ? new Date(s0.getTime() + Number(f.hours) * 3600000) : null;
    modal(`<h2 style="font-size:24px;margin-bottom:12px">Nouvelle passe</h2>
      <div class="field"><label for="psRoom">Chambre</label><select id="psRoom">${free.map(r => `<option value="${esc(r.id)}" ${r.id === st.room ? 'selected' : ''}>${esc(r.number)} · ${esc(r.room_type || 'Chambre')}${['dirty','cleaning'].includes(r.housekeeping_status) ? ' (à nettoyer)' : ''}</option>`).join('')}</select></div>
      <div style="font-size:13px;font-weight:700;margin-bottom:6px">Formule</div>
      <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;margin-bottom:12px">${L.map(x => `<button type="button" data-pf="${esc(x.id)}" aria-pressed="${x.id === st.f}" style="min-height:64px;border-radius:14px;display:flex;flex-direction:column;align-items:flex-start;justify-content:center;padding:10px 12px;${x.id === st.f ? 'background:var(--ink);color:var(--card,#fff);border-color:var(--ink)' : ''}"><strong>${esc(x.label)}</strong><span style="font-size:13px;opacity:.85">${String(x.hours).replace('.', ',')} h · ${money(x.price)}</span></button>`).join('') || '<p class="muted">Aucune formule pour ce type de chambre.</p>'}</div>
      <div class="row" style="gap:10px;flex-wrap:wrap"><div class="field" style="flex:1 1 120px"><label for="psStart">Début</label><input id="psStart" type="time" value="${st.start}"></div>
        <div class="field" style="flex:1 1 120px"><label>Fin prévue</label><input value="${e0 ? hhmm(e0) : '—'}" disabled></div></div>
      <div class="row" style="gap:10px;flex-wrap:wrap"><div class="field" style="flex:2 1 180px"><label for="psName">Client (facultatif)</label><input id="psName" value="${esc(st.name)}" maxlength="120"></div>
        <div class="field" style="flex:1 1 140px"><label for="psPhone">Téléphone (facultatif)</label><input id="psPhone" type="tel" value="${esc(st.phone)}" maxlength="30"></div></div>
      <label class="row" style="gap:8px;font-weight:600;flex-wrap:nowrap;margin:4px 0 8px"><input type="checkbox" id="psPay" ${st.pay ? 'checked' : ''} style="width:20px;min-height:20px"> Encaisser maintenant ${f ? money(f.price) : ''}</label>
      ${st.pay ? `<div class="field"><label for="psM">Moyen de paiement</label><select id="psM">${opt(PMETHOD, st.method)}</select></div>` : ''}
      <div class="row" style="gap:8px;margin-top:6px"><button class="ghost" data-close>Annuler</button><button class="primary" id="psGo" style="flex:1;min-height:52px" ${f ? '' : 'disabled'}>Démarrer la passe</button></div>`);
    $('psRoom').onchange = (e) => { st.room = e.target.value; draw(); };
    document.querySelectorAll('[data-pf]').forEach(b => b.onclick = () => { st.f = b.dataset.pf; draw(); });
    $('psStart').onchange = (e) => { st.start = e.target.value || st.start; draw(); };
    $('psName').oninput = (e) => { st.name = e.target.value; }; $('psPhone').oninput = (e) => { st.phone = e.target.value; };
    $('psPay').onchange = (e) => { st.pay = e.target.checked; draw(); };
    if ($('psM')) $('psM').onchange = (e) => { st.method = e.target.value; };
    $('psGo').onclick = async () => {
      if (!f) return; $('psGo').disabled = true;
      const { data: p, error } = await sb.from('room_passes').insert({ room_id: st.room, establishment_id: S.est, organization_id: S.org, formula_id: f.id, label: f.label, hours: f.hours, price: f.price, start_at: s0.toISOString(), end_at: e0.toISOString(), guest_name: st.name.trim() || null, guest_phone: st.phone.trim() || null }).select().single();
      if (error) { $('psGo').disabled = false; return toast(errMsg(error), true); }
      const rm = S.rooms.find(r => r.id === st.room) || {};
      const pay = async () => sb.from('cash_movements').insert({ establishment_id: S.est, kind: 'income', method: st.method, amount: Number(f.price), label: `${f.label} · ch. ${rm.number || ''}`, category: 'Passe', payment_group: crypto.randomUUID() });
      if (st.pay && Number(f.price) > 0) {
        const { error: e2 } = await pay();
        if (e2) { closeModal(); renderPasses(); if (/caisse ouverte/i.test(e2.message || '')) return askOpenCash(async () => { const { error: e3 } = await pay(); toast(e3 ? errMsg(e3) : 'Passe encaissée.', !!e3); renderPasses(); }, 'La passe est démarrée. Ouvrez la caisse pour enregistrer le paiement.'); return toast('Passe démarrée, mais le paiement n’a pas été enregistré : ' + errMsg(e2), true); }
      }
      closeModal(); toast(`Passe démarrée : chambre ${rm.number || ''} jusqu’à ${hhmm(p.end_at)}.`); renderPasses();
    };
  };
  draw();
}
async function openPassTarifs(){
  const { data } = await sb.from('pass_formulas').select('*').eq('establishment_id', S.est).order('sort_order').order('hours');
  const L = (data || []).map(x => ({ ...x })); if (!L.length) L.push({ label: 'Passe 2 h', hours: 2, price: '', room_type: '', is_active: true }, { label: 'Passe 3 h', hours: 3, price: '', room_type: '', is_active: true });
  const types = [...new Set(S.rooms.filter(r => r.establishment_id === S.est).map(r => r.room_type).filter(Boolean))];
  const draw = () => {
    modal(`<h2 style="font-size:24px;margin-bottom:4px">Tarifs des passes</h2><p class="muted" style="margin:0 0 12px">Vos formules de passe et leurs prix. Laissez « Type de chambre » sur « Toutes » pour un prix unique.</p>
      ${L.map((x, i) => `<div class="row" style="gap:8px;flex-wrap:wrap;align-items:flex-end;border-bottom:1px dashed var(--line);padding-bottom:10px;margin-bottom:10px">
        <div class="field" style="flex:2 1 140px;margin:0"><label for="tl${i}">Libellé</label><input id="tl${i}" data-ti="${i}" data-tf="label" value="${esc(x.label)}" maxlength="60"></div>
        <div class="field" style="flex:0 1 90px;margin:0"><label for="th${i}">Durée (h)</label><input id="th${i}" data-ti="${i}" data-tf="hours" type="number" min="0.5" max="12" step="0.5" value="${x.hours}"></div>
        <div class="field" style="flex:1 1 110px;margin:0"><label for="tp${i}">Prix (F)</label><input id="tp${i}" data-ti="${i}" data-tf="price" type="number" min="0" step="500" value="${x.price}"></div>
        <div class="field" style="flex:1 1 130px;margin:0"><label for="tt${i}">Type de chambre</label><select id="tt${i}" data-ti="${i}" data-tf="room_type"><option value="">Toutes</option>${types.map(t => `<option ${t === x.room_type ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
        <label class="row" style="gap:6px;flex-wrap:nowrap;font-size:13px"><input type="checkbox" data-ti="${i}" data-tf="is_active" ${x.is_active ? 'checked' : ''} style="width:20px;min-height:20px"> Active</label></div>`).join('')}
      <button class="small ghost" id="tAdd">+ Ajouter une formule</button>
      <div class="row" style="gap:8px;margin-top:14px"><button class="ghost" data-close>Annuler</button><button class="primary" id="tSave" style="flex:1">Enregistrer</button></div>`);
    document.querySelectorAll('[data-ti]').forEach(inp => inp.onchange = () => { const x = L[+inp.dataset.ti], k = inp.dataset.tf; x[k] = k === 'is_active' ? inp.checked : inp.value; });
    $('tAdd').onclick = () => { L.push({ label: '', hours: 1, price: '', room_type: '', is_active: true }); draw(); };
    $('tSave').onclick = async () => {
      const rows = L.filter(x => String(x.label).trim() && String(x.price) !== '');
      if (rows.some(x => !(+x.hours > 0 && +x.hours <= 12))) return toast('Durée entre 0,5 et 12 heures.', true);
      $('tSave').disabled = true;
      const { error } = await sb.from('pass_formulas').upsert(rows.map((x, i) => ({ ...(x.id ? { id: x.id } : {}), organization_id: S.org, establishment_id: S.est, label: String(x.label).trim(), hours: +x.hours, price: +x.price, room_type: x.room_type || null, is_active: !!x.is_active, sort_order: i })));
      if (error) { $('tSave').disabled = false; return toast(errMsg(error), true); }
      closeModal(); toast('Tarifs des passes enregistrés.'); renderPasses();
    };
  };
  draw();
}
const ASK_SUGG = ['Combien j’ai encaissé aujourd’hui ?', 'Ventes du bar cette semaine', 'Taux d’occupation ce mois', 'Qui n’a pas fini de payer ?', 'Quels produits sont en rupture ?', 'Dépenses du mois dernier', 'Arrivées de demain', 'Meilleures ventes ce mois'];
const askNorm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, ' ');
function askPeriod(q){
  const t = today(), d = new Date(t + 'T00:00:00'), iso2 = (x) => iso(x);
  const monday = (x) => { const y = new Date(x); const k = (y.getDay() + 6) % 7; y.setDate(y.getDate() - k); return y; };
  if (/\bhier\b/.test(q)) { const h = addDays(t, -1); return [h, h, 'hier']; }
  if (/\bdemain\b/.test(q)) { const h = addDays(t, 1); return [h, h, 'demain']; }
  if (/semaine (derniere|passee)/.test(q)) { const m = monday(d); m.setDate(m.getDate() - 7); const e = new Date(m); e.setDate(e.getDate() + 6); return [iso2(m), iso2(e), 'la semaine dernière']; }
  if (/semaine/.test(q)) { const m = monday(d); return [iso2(m), t, 'cette semaine']; }
  if (/mois (dernier|passe|precedent)/.test(q)) { const a = new Date(d.getFullYear(), d.getMonth() - 1, 1), b = new Date(d.getFullYear(), d.getMonth(), 0); return [iso2(a), iso2(b), 'le mois dernier']; }
  if (/\bmois\b/.test(q)) return [t.slice(0, 8) + '01', t, 'ce mois-ci'];
  if (/\bannee\b|\ban\b/.test(q)) return [t.slice(0, 4) + '-01-01', t, 'cette année'];
  const m = q.match(/(\d+) derniers jours/); if (m) return [addDays(t, -(+m[1] - 1)), t, `les ${m[1]} derniers jours`];
  return [t, t, 'aujourd’hui'];
}
async function askAnswer(raw){
  const q = askNorm(raw); const [from, to, pl] = askPeriod(q); const range = (c) => [c + '>=' , from, to];
  const inRange = (qb, col) => qb.gte(col, from + 'T00:00:00').lte(col, to + 'T23:59:59');
  // Restaurant / bar
  if (/\b(bar|restaurant|resto|boisson|plat|ticket)/.test(q) && !/stock|rupture/.test(q)) {
    if (/meilleur|top|plus vendu/.test(q)) return askTop(from, to, pl);
    const { data } = await inRange(sb.from('pos_sales').select('outlet,total,cost_total').eq('establishment_id', S.est).eq('status', 'paid'), 'created_at');
    const rows = data || []; const want = /\bbar\b/.test(q) ? 'bar' : /restaurant|resto|plat/.test(q) ? 'restaurant' : null;
    const f = rows.filter(r => !want || r.outlet === want); const tot = f.reduce((a, r) => a + Number(r.total), 0), cost = f.reduce((a, r) => a + Number(r.cost_total), 0);
    return `${want === 'bar' ? 'Le bar' : want === 'restaurant' ? 'Le restaurant' : 'Le restaurant et le bar'} : <strong>${money(tot)}</strong> de ventes ${pl} (${f.length} ticket${f.length > 1 ? 's' : ''}), marge brute <strong>${money(tot - cost)}</strong>.`;
  }
  if (/meilleur|top|plus vendu/.test(q)) return askTop(from, to, pl);
  // Impayés
  if (/impaye|doit|pas (fini|encore) (de )?pay|reste a (payer|encaisser)|solde|dette/.test(q)) {
    const { data } = await sb.from('reservation_balances').select('guest_name,room_number,balance,status,check_out').eq('establishment_id', S.est).gt('balance', 0).in('status', ['checked_in', 'checked_out', 'confirmed']).order('balance', { ascending: false }).limit(20);
    const l = data || []; if (!l.length) return 'Aucun client n’a de solde à payer. 👍'.replace(' 👍', '');
    return `${plur(l.length, 'client', 'clients')} doivent au total <strong>${money(l.reduce((a, r) => a + Number(r.balance), 0))}</strong> :<ul>${l.slice(0, 8).map(r => `<li>${esc(r.guest_name)} · ch. ${esc(r.room_number)} : <strong>${money(r.balance)}</strong>${r.status === 'checked_out' ? ' (parti)' : ''}</li>`).join('')}</ul>`;
  }
  // Stock
  if (/stock|rupture|racheter|commander|manque/.test(q)) {
    const [p, sp] = await Promise.all([sb.from('products').select('name,stock_qty,alert_qty,unit,track_stock').eq('establishment_id', S.est).eq('is_active', true), sb.from('supplies').select('name,qty,alert_qty,unit').eq('establishment_id', S.est).eq('is_active', true)]);
    const lowP = (p.data || []).filter(x => x.track_stock && Number(x.stock_qty) <= Number(x.alert_qty)), lowS = (sp.data || []).filter(x => Number(x.qty) <= Number(x.alert_qty));
    if (!lowP.length && !lowS.length) return 'Tout est en stock : aucun produit ni article sous son seuil d’alerte.';
    return `${plur(lowP.length + lowS.length, 'article', 'articles')} à racheter :<ul>${[...lowP.map(x => [x.name, x.stock_qty, x.unit, 'resto/bar']), ...lowS.map(x => [x.name, x.qty, x.unit, 'chambres'])].map(([n, v, u, w]) => `<li>${esc(n)} : reste <strong>${+v} ${esc(u)}</strong> <span class="muted">(${w})</span></li>`).join('')}</ul>`;
  }
  // Dépenses
  if (/depense|charge|achete|sortie d argent|coute/.test(q)) {
    const { data } = await sb.from('expenses').select('category,amount').eq('establishment_id', S.est).in('status', ['paid', 'pending']).gte('paid_on', from).lte('paid_on', to);
    const l = data || []; const tot = l.reduce((a, r) => a + Number(r.amount), 0); const by = {}; l.forEach(r => by[r.category] = (by[r.category] || 0) + Number(r.amount));
    return `Dépenses ${pl} : <strong>${money(tot)}</strong>${Object.keys(by).length ? '<ul>' + Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([c, v]) => `<li>${esc(c)} : ${money(v)}</li>`).join('') + '</ul>' : '.'}`;
  }
  // Arrivées / départs
  if (/arrivee|arrive|depart|part |check/.test(q)) {
    const day = from; const isDep = /depart|part /.test(q);
    const { data } = await sb.from('reservation_balances').select('guest_name,room_number,status,check_in,check_out').eq('establishment_id', S.est).eq(isDep ? 'check_out' : 'check_in', day).not('status', 'in', '(cancelled,no_show)');
    const l = data || []; if (!l.length) return `Aucun${isDep ? ' départ' : 'e arrivée'} prévu${isDep ? '' : 'e'} ${pl}.`;
    return `${l.length} ${isDep ? (l.length > 1 ? 'départs' : 'départ') : (l.length > 1 ? 'arrivées' : 'arrivée')} ${pl} :<ul>${l.map(r => `<li>${esc(r.guest_name)} · ch. ${esc(r.room_number)}</li>`).join('')}</ul>`;
  }
  // Occupation
  if (/occup|rempli|chambres? (libre|prise|occupee)|taux/.test(q)) {
    const rooms = (S.rooms || []).length; if (!rooms) return 'Aucune chambre enregistrée.';
    const { data } = await sb.from('reservations').select('check_in,check_out,status').eq('establishment_id', S.est).in('status', ['confirmed', 'checked_in', 'checked_out']).lt('check_in', addDays(to, 1)).gt('check_out', from);
    let nights = 0; const days = Math.round((new Date(to) - new Date(from)) / 864e5) + 1;
    (data || []).forEach(r => { const a = r.check_in > from ? r.check_in : from, b = r.check_out < addDays(to, 1) ? r.check_out : addDays(to, 1); nights += Math.max(0, Math.round((new Date(b) - new Date(a)) / 864e5)); });
    return `Taux d’occupation ${pl} : <strong>${Math.round(nights / (rooms * days) * 100)} %</strong> (${nights} nuitée${nights > 1 ? 's' : ''} sur ${rooms * days} possibles).`;
  }
  // Réservations à venir
  if (/reservation|reserve/.test(q)) {
    const { data, count } = await sb.from('reservations').select('id', { count: 'exact' }).eq('establishment_id', S.est).gte('check_in', from).lte('check_in', from === to ? addDays(to, 30) : to).not('status', 'in', '(cancelled,no_show)');
    return `<strong>${count ?? (data || []).length}</strong> réservation${(count ?? (data || []).length) > 1 ? 's' : ''} ${from === to ? 'dans les 30 prochains jours' : pl}.`;
  }
  // Encaissements / chiffre d'affaires (par défaut pour les questions d'argent)
  if (/encaiss|gagne|chiffre|vente|recette|argent|revenu|combien|caisse|ca\b/.test(q)) {
    const { data } = await inRange(sb.from('cash_movements').select('kind,method,amount').eq('establishment_id', S.est), 'created_at');
    const l = data || []; const inn = l.filter(m => ['payment', 'income'].includes(m.kind)); const out = l.filter(m => ['expense', 'refund'].includes(m.kind));
    const tot = inn.reduce((a, m) => a + Number(m.amount), 0); const by = {}; inn.forEach(m => by[m.method] = (by[m.method] || 0) + Number(m.amount));
    return `Encaissé ${pl} : <strong>${money(tot)}</strong>${Object.keys(by).length ? ' (' + Object.entries(by).map(([k, v]) => `${PAY_NAME[k] || k} ${money(v)}`).join(', ') + ')' : ''}. Sorties de caisse : ${money(out.reduce((a, m) => a + Number(m.amount), 0))}.`;
  }
  return 'Je n’ai pas compris cette question. Essayez par exemple : « combien j’ai encaissé cette semaine », « ventes du bar ce mois », « qui n’a pas fini de payer », « taux d’occupation », « produits en rupture », « dépenses du mois dernier », « arrivées de demain ».';
}
async function askTop(from, to, pl){
  const { data, error } = await sb.rpc('pos_summary', { p_est: S.est, p_from: from, p_to: to });
  if (error) return 'Les meilleures ventes sont réservées au gérant et au comptable.';
  const t = data.top || []; if (!t.length) return `Aucune vente au restaurant ou au bar ${pl}.`;
  return `Meilleures ventes ${pl} :<ol>${t.slice(0, 5).map(x => `<li>${esc(x.name)} : ${plur(+x.qty, 'vendu', 'vendus')}, ${money(x.amount)}</li>`).join('')}</ol>`;
}
function openAssistant(){
  modal(`<div class="row between" style="margin-bottom:6px"><h2 style="font-size:22px">Assistant</h2><button class="small ghost" data-close style="border:0;font-size:18px" aria-label="Fermer">✕</button></div>
    <p class="muted" style="margin:0 0 10px;font-size:13px">Posez une question sur vos chiffres, en français.</p>
    <div id="askLog" style="max-height:52vh;overflow-y:auto;display:flex;flex-direction:column;gap:8px;margin-bottom:10px"></div>
    <div class="row" id="askSugg" style="gap:6px;margin-bottom:10px">${ASK_SUGG.map(s => `<button type="button" class="small ghost" data-ask="${esc(s)}">${esc(s)}</button>`).join('')}</div>
    <form id="askF" class="row" style="gap:8px;flex-wrap:nowrap"><input id="askQ" placeholder="ex. Combien j’ai gagné au bar cette semaine ?" autocomplete="off" style="flex:1;min-width:0"><button class="primary" style="min-width:90px">Demander</button></form>`);
  $('modalBody').style.maxWidth = '600px';
  const log = $('askLog');
  const send = async (txt) => { txt = (txt || '').trim(); if (!txt) return; $('askQ').value = '';
    log.insertAdjacentHTML('beforeend', `<div style="align-self:flex-end;background:var(--ink);color:var(--card);padding:8px 12px;border-radius:14px 14px 4px 14px;max-width:85%">${esc(txt)}</div>`);
    const id = 'a' + Date.now(); log.insertAdjacentHTML('beforeend', `<div id="${id}" style="align-self:flex-start;background:var(--green-l);padding:10px 12px;border-radius:14px 14px 14px 4px;max-width:92%">…</div>`); log.scrollTop = log.scrollHeight;
    let ans; try { ans = await askAnswer(txt); } catch (e) { ans = 'Impossible de répondre pour le moment : ' + esc(errMsg(e)); }
    $(id).innerHTML = ans; log.scrollTop = log.scrollHeight; };
  $('askF').onsubmit = (e) => { e.preventDefault(); send($('askQ').value); };
  document.querySelectorAll('[data-ask]').forEach(b => b.onclick = () => send(b.dataset.ask));
  setTimeout(() => $('askQ').focus(), 50);
}
const SUP_CATS = ['Linge', 'Produits d’accueil', 'Entretien', 'Minibar', 'Fournitures'];
const SUP_PRESETS = [['Draps 2 places', 'Linge', 'pièce'], ['Taies d’oreiller', 'Linge', 'pièce'], ['Serviettes de bain', 'Linge', 'pièce'], ['Tapis de bain', 'Linge', 'pièce'], ['Savons', 'Produits d’accueil', 'pièce'], ['Gel douche', 'Produits d’accueil', 'flacon'], ['Papier toilette', 'Produits d’accueil', 'rouleau'], ['Eau minérale 50 cl', 'Minibar', 'bouteille'], ['Javel', 'Entretien', 'litre'], ['Sacs poubelle', 'Entretien', 'paquet']];
async function renderInventaire(){
  const el = $('v-inventaire'); keepOrSkel(el); if (!S.est) await loadEst();
  const [it, mv] = await Promise.all([
    sb.from('supplies').select('*').eq('establishment_id', S.est).eq('is_active', true).order('category').order('name'),
    sb.from('supply_movements').select('*').eq('establishment_id', S.est).order('created_at', { ascending: false }).limit(40)
  ]);
  if (it.error) { el.innerHTML = head('Inventaire') + `<p class="muted">${esc(errMsg(it.error))}</p>`; return; }
  const items = it.data || [], mgr = can(['owner', 'admin', 'manager']);
  const low = items.filter(x => Number(x.qty) <= Number(x.alert_qty));
  const value = items.reduce((a, x) => a + Math.max(0, x.qty) * x.unit_cost, 0);
  const byCat = {}; items.forEach(x => (byCat[x.category] = byCat[x.category] || []).push(x));
  const name = (id) => (items.find(x => x.id === id) || {}).name || 'Article retiré';
  const K = { in: ['Entrée', 'st-active'], out: ['Sortie', 'st-trial'], loss: ['Perte', 'st-cancelled'], adjust: ['Inventaire', 'st-past_due'] };
  el.innerHTML = head('Inventaire', mgr ? '<button class="ghost" type="button" id="supSell">Stock des articles vendus</button><button class="primary" type="button" id="supAdd">+ Article</button>' : '') + readOnlyNote() + `
    <p class="muted" style="margin:-10px 0 16px">Linge, produits d’accueil, entretien et minibar des chambres.</p>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-bottom:16px">
      <div class="card"><div class="muted" style="font-size:13px">Articles suivis</div><div style="font-family:var(--display);font-size:26px;font-weight:800">${items.length}</div></div>
      <div class="card"><div class="muted" style="font-size:13px">À racheter</div><div style="font-family:var(--display);font-size:26px;font-weight:800;color:${low.length ? 'var(--red)' : 'inherit'}">${low.length}</div></div>
      <div class="card"><div class="muted" style="font-size:13px">Valeur en stock</div><div style="font-family:var(--display);font-size:26px;font-weight:800">${money(value)}</div></div></div>
    ${!items.length ? `<div class="card" style="text-align:center;padding:30px"><h2 style="font-size:20px;margin-bottom:6px">Commencez votre inventaire</h2><p class="muted">Ajoutez vos draps, serviettes, savons… et suivez ce qui entre et ce qui sort.</p>${mgr ? '<button class="primary" type="button" id="supPre">Ajouter la liste de base</button>' : ''}</div>` : ''}
    ${Object.entries(byCat).map(([c, list]) => `<div class="card" style="margin-bottom:12px"><h3 style="font-size:17px;margin-bottom:8px">${esc(c)}</h3>${list.map(x => { const lowx = Number(x.qty) <= Number(x.alert_qty); return `<div class="row between" style="padding:9px 0;border-bottom:1px solid var(--line);gap:8px;flex-wrap:nowrap">
      <div style="min-width:0"><strong>${esc(x.name)}</strong>${lowx ? ' <span class="pill st-cancelled">à racheter</span>' : ''}<div class="muted" style="font-size:12px">alerte à ${+x.alert_qty} ${esc(x.unit)}${x.unit_cost ? ' · ' + money(x.unit_cost) + ' / ' + esc(x.unit) : ''}</div></div>
      <div class="row" style="gap:6px;flex-wrap:nowrap"><strong style="font-size:18px;min-width:50px;text-align:right;color:${lowx ? 'var(--red)' : 'inherit'}">${+x.qty}</strong>
        <button class="small" type="button" data-sm="in|${esc(x.id)}" aria-label="Entrée">+</button><button class="small ghost" type="button" data-sm="out|${esc(x.id)}" aria-label="Sortie">−</button>
        <button class="small ghost" type="button" data-sm="more|${esc(x.id)}" aria-label="Plus d’options">…</button></div></div>`; }).join('')}</div>`).join('')}
    ${(mv.data || []).length ? `<div class="card"><h3 style="font-size:17px;margin-bottom:8px">Mouvements récents</h3>${mv.data.map(m => `<div class="row between" style="padding:6px 0;border-bottom:1px dashed var(--line);font-size:13px;flex-wrap:nowrap"><span><span class="pill ${K[m.kind][1]}">${K[m.kind][0]}</span> ${esc(name(m.supply_id))}${m.room_id ? ' · ch. ' + esc((S.rooms.find(r => r.id === m.room_id) || {}).number || '') : ''}${m.note ? ' <span class="muted">· ' + esc(m.note) + '</span>' : ''}<br><span class="muted">${new Date(m.created_at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</span></span><strong style="color:${m.qty < 0 ? 'var(--red)' : 'var(--green)'}">${m.qty > 0 ? '+' : ''}${+m.qty}</strong></div>`).join('')}</div>` : ''}`;
  if ($('supSell')) $('supSell').onclick = () => openExtraItems(null);
  if ($('supAdd')) $('supAdd').onclick = () => openSupplyForm(null);
  if ($('supPre')) $('supPre').onclick = async () => { const { error } = await sb.from('supplies').insert(SUP_PRESETS.map(([n, c, u]) => ({ establishment_id: S.est, name: n, category: c, unit: u, alert_qty: 5 }))); if (error) return toast(errMsg(error), true); toast('Liste de base ajoutée : saisissez vos quantités avec « + ».'); renderInventaire(); };
  el.querySelectorAll('[data-sm]').forEach(b => b.onclick = () => { const [k, id] = b.dataset.sm.split('|'); const x = items.find(y => y.id === id); k === 'more' ? openSupplyMore(x) : openSupplyMove(x, k); });
}
function openSupplyMove(x, kind){
  const T = { in: ['Entrée', 'Quantité reçue / rendue par la blanchisserie'], out: ['Sortie', 'Quantité utilisée / envoyée en chambre'], loss: ['Perte', 'Quantité perdue ou abîmée'], adjust: ['Inventaire', 'Quantité comptée en réalité'] }[kind];
  modal(`<div class="eyebrow">${esc(x.name)} · en stock ${+x.qty} ${esc(x.unit)}</div><h2 style="font-size:22px;margin:4px 0 12px">${T[0]}</h2>
    <form id="smF"><div class="field"><label for="smQ">${T[1]}</label><input id="smQ" inputmode="decimal" required style="font-size:22px"></div>
    ${kind === 'out' ? `<div class="field"><label for="smR">Chambre (facultatif)</label><select id="smR"><option value="">—</option>${(S.rooms || []).map(r => `<option value="${esc(r.id)}">${esc(r.number)}</option>`).join('')}</select></div>` : ''}
    <div class="field"><label for="smN">${kind === 'loss' ? 'Raison (obligatoire)' : 'Note'}</label><input id="smN" maxlength="200" ${kind === 'loss' ? 'required placeholder="ex. drap taché, serviette déchirée"' : ''}></div>
    <button class="primary" style="width:100%">Enregistrer</button></form>`);
  setTimeout(() => $('smQ').focus(), 50);
  $('smF').onsubmit = async (e) => { e.preventDefault(); const q = Number(String($('smQ').value).replace(',', '.'));
    const { data, error } = await sb.rpc('supply_move', { p_item: x.id, p_kind: kind, p_qty: q, p_note: $('smN').value || null, p_room: $('smR') ? $('smR').value || null : null });
    if (error) return toast(errMsg(error), true); closeModal(); toast(`${x.name} : ${+data} ${x.unit}.`); renderInventaire(); };
}
function openSupplyMore(x){
  const mgr = can(['owner', 'admin', 'manager']);
  modal(`<h2 style="font-size:22px;margin-bottom:12px">${esc(x.name)}</h2><div style="display:grid;gap:8px">
    <button class="ghost" type="button" data-o="loss">Déclarer une perte / un article abîmé</button>
    ${mgr ? '<button class="ghost" type="button" data-o="adjust">Faire l’inventaire (corriger la quantité)</button><button class="ghost" type="button" data-o="edit">Modifier l’article</button><button class="ghost" type="button" data-o="del" style="color:var(--red)">Retirer l’article</button>' : ''}</div>`);
  document.querySelectorAll('[data-o]').forEach(b => b.onclick = async () => { const o = b.dataset.o;
    if (o === 'loss' || o === 'adjust') return openSupplyMove(x, o);
    if (o === 'edit') return openSupplyForm(x);
    const { error } = await sb.from('supplies').update({ is_active: false }).eq('id', x.id); if (error) return toast(errMsg(error), true); closeModal(); toast('Article retiré.'); renderInventaire(); });
}
function openSupplyForm(x){
  const isNew = !x; x = x || { category: 'Linge', unit: 'pièce', alert_qty: 5, unit_cost: 0 };
  modal(`<h2 style="font-size:22px;margin-bottom:12px">${isNew ? 'Nouvel article' : 'Modifier l’article'}</h2><form id="spF">
    <div class="field"><label for="spN">Nom</label><input id="spN" required maxlength="80" value="${esc(x.name || '')}" placeholder="ex. Serviettes de bain"></div>
    <div class="row" style="gap:10px"><div class="field" style="flex:1"><label for="spC">Catégorie</label><input id="spC" list="spCs" maxlength="40" value="${esc(x.category)}"><datalist id="spCs">${SUP_CATS.map(c => `<option value="${esc(c)}">`).join('')}</datalist></div>
      <div class="field" style="flex:1"><label for="spU">Unité</label><input id="spU" maxlength="20" value="${esc(x.unit)}"></div></div>
    <div class="row" style="gap:10px">${isNew ? '<div class="field" style="flex:1"><label for="spQ">Quantité actuelle</label><input id="spQ" inputmode="decimal" placeholder="0"></div>' : ''}<div class="field" style="flex:1"><label for="spA">Alerte quand il reste</label><input id="spA" inputmode="decimal" value="${+x.alert_qty}"></div><div class="field" style="flex:1"><label for="spP">Prix unitaire</label><input id="spP" inputmode="numeric" value="${+x.unit_cost || ''}"></div></div>
    <button class="primary" style="width:100%">Enregistrer</button></form>`);
  $('spF').onsubmit = async (e) => { e.preventDefault(); const n = (id) => Number(String(($(id) || {}).value || '0').replace(',', '.')) || 0;
    const row = { establishment_id: S.est, name: $('spN').value.trim(), category: $('spC').value.trim() || 'Linge', unit: $('spU').value.trim() || 'pièce', alert_qty: n('spA'), unit_cost: n('spP') };
    const res = isNew ? await sb.from('supplies').insert(row).select('id').single() : await sb.from('supplies').update(row).eq('id', x.id).select('id').single();
    if (res.error) return toast(errMsg(res.error), true);
    if (isNew && n('spQ') > 0) await sb.rpc('supply_move', { p_item: res.data.id, p_kind: 'in', p_qty: n('spQ'), p_note: 'Stock de départ', p_room: null });
    closeModal(); toast('Article enregistré.'); renderInventaire(); };
}
async function openReviews(){
  const { data, error } = await sb.from('reviews').select('*').eq('establishment_id', S.est).order('submitted_at', { ascending: false, nullsFirst: false }).limit(200);
  if (error) return toast(errMsg(error), true);
  const done = (data || []).filter(v => v.status === 'submitted'), pend = (data || []).filter(v => v.status !== 'submitted');
  const avg = done.length ? done.reduce((a, v) => a + v.rating, 0) / done.length : 0;
  const mgr = can(['owner', 'admin', 'manager']);
  const dist = [5, 4, 3, 2, 1].map(n => [n, done.filter(v => v.rating === n).length]);
  modal(`<div class="row between" style="margin-bottom:10px"><h2 style="font-size:22px">Avis clients</h2><button class="small ghost" data-close style="border:0;font-size:18px" aria-label="Fermer">✕</button></div>
    <div class="row" style="gap:18px;align-items:center;margin-bottom:14px;flex-wrap:nowrap"><div style="text-align:center;min-width:110px"><div style="font-family:var(--display);font-size:40px;font-weight:800">${done.length ? avg.toFixed(1) : '—'}</div>${stars(avg, 18)}<div class="muted" style="font-size:12px">${done.length} avis · ${pend.length} en attente</div></div>
      <div style="flex:1">${dist.map(([n, c]) => `<div class="row" style="gap:8px;flex-wrap:nowrap;font-size:12px"><span style="width:14px">${n}</span><div style="flex:1;height:8px;border-radius:4px;background:var(--line)"><div style="height:8px;border-radius:4px;background:var(--amber);width:${done.length ? c / done.length * 100 : 0}%"></div></div><span style="width:20px;text-align:right">${c}</span></div>`).join('')}</div></div>
    <p class="muted" style="font-size:12px;margin:0 0 10px">Pour recevoir des avis : après un départ, touchez « Demander un avis ». Les notes de 1 ou 2 étoiles vous sont signalées dans Contrôle.</p>
    <div style="max-height:55vh;overflow-y:auto">${done.map(v => `<div class="card" style="padding:12px;margin-bottom:8px;${v.is_published ? '' : 'opacity:.6'}"><div class="row between" style="flex-wrap:nowrap"><span><strong>${esc(v.guest_name || 'Client')}</strong> ${stars(v.rating)}</span><span class="muted" style="font-size:12px">${dfr(String(v.submitted_at).slice(0, 10))}</span></div>
      ${v.comment ? `<p style="margin:6px 0">${esc(v.comment)}</p>` : ''}${v.reply ? `<div style="font-size:13px;border-left:3px solid var(--green);padding-left:8px;margin:6px 0"><strong>Votre réponse :</strong> ${esc(v.reply)}</div>` : ''}
      ${mgr ? `<div class="row" style="gap:6px"><button class="small ghost" type="button" data-rvpub="${esc(v.id)}" data-on="${v.is_published}">${v.is_published ? 'Masquer de la page' : 'Afficher sur la page'}</button><button class="small ghost" type="button" data-rvrep="${esc(v.id)}">${v.reply ? 'Modifier la réponse' : 'Répondre'}</button></div>` : ''}</div>`).join('') || '<p class="muted">Aucun avis reçu pour le moment.</p>'}</div>`);
  $('modalBody').style.maxWidth = '620px';
  document.querySelectorAll('[data-rvpub]').forEach(b => b.onclick = async () => { const { error } = await sb.from('reviews').update({ is_published: b.dataset.on !== 'true' }).eq('id', b.dataset.rvpub); if (error) return toast(errMsg(error), true); openReviews(); });
  document.querySelectorAll('[data-rvrep]').forEach(b => b.onclick = () => { const v = done.find(x => x.id === b.dataset.rvrep);
    modal(`<h2 style="font-size:20px;margin-bottom:8px">Répondre à ${esc(v.guest_name || 'ce client')}</h2><p class="muted">${stars(v.rating)} ${esc(v.comment || '')}</p><form id="rvF"><textarea id="rvT" maxlength="1000" rows="4" style="width:100%;padding:10px 12px;border-radius:12px;border:1px solid var(--line);font:inherit">${esc(v.reply || '')}</textarea><div class="row" style="margin-top:10px"><button class="primary" style="flex:1">Publier la réponse</button><button type="button" class="ghost" id="rvB">Retour</button></div></form>`);
    $('rvB').onclick = openReviews;
    $('rvF').onsubmit = async (e) => { e.preventDefault(); const { error } = await sb.from('reviews').update({ reply: $('rvT').value.trim() || null }).eq('id', v.id); if (error) return toast(errMsg(error), true); toast('Réponse publiée.'); openReviews(); }; });
}
async function renderDirectory(){
  const el = $('public'); show('public'); document.title = 'Annuaire des hôtels et résidences – Nuittea Manager';
  const params = new URLSearchParams(location.search); let city = params.get('ville') || '', q = params.get('q') || '', max = params.get('max') || '';
  const draw = async () => {
    $('dirRes').innerHTML = '<p class="muted">Recherche…</p>';
    const { data } = await sb.rpc('public_directory', { p_city: city || null, p_q: q || null, p_max_price: max ? Number(max) : null });
    const list = data || [];
    $('dirRes').innerHTML = list.length ? `<p class="muted" style="margin:0 0 10px">${plur(list.length, 'établissement', 'établissements')}</p><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:14px">${list.map(h => `<a href="${location.pathname}?h=${encodeURIComponent(h.slug)}" class="card" style="padding:0;overflow:hidden;text-decoration:none;color:inherit;display:block">
      <div style="aspect-ratio:16/9;background:var(--green-l) ${h.cover ? `url('${esc(h.cover)}') center/cover` : ''};position:relative">${h.logo ? `<img src="${esc(h.logo)}" alt="" style="position:absolute;left:12px;bottom:-22px;width:52px;height:52px;border-radius:14px;object-fit:cover;border:3px solid var(--card);background:var(--card)">` : ''}</div>
      <div style="padding:${h.logo ? '28px' : '14px'} 14px 14px"><strong style="font-size:17px">${esc(h.name)}</strong><div class="muted" style="font-size:13px">${esc(h.city || '')}${h.tagline ? ' · ' + esc(h.tagline) : ''}</div>
      <div class="row between" style="margin-top:8px"><span>${h.reviews ? `${stars(h.rating, 14)} <span class="muted" style="font-size:12px">${Number(h.rating).toFixed(1)} (${h.reviews})</span>` : '<span class="muted" style="font-size:12px">Nouveau</span>'}</span>${h.price_from ? `<span style="font-size:13px">dès <strong style="color:var(--green)">${money(h.price_from)}</strong>/nuit</span>` : ''}</div></div></a>`).join('')}</div>` : '<div class="card" style="text-align:center;padding:30px"><p class="muted">Aucun établissement ne correspond à votre recherche.</p></div>';
  };
  el.innerHTML = `<div style="background:var(--ink);color:var(--amber-l);padding:44px 18px 60px;text-align:center"><div style="font-family:var(--display);font-size:clamp(28px,5vw,44px);font-weight:800">Trouvez votre hôtel ou résidence</div><p style="opacity:.8;margin:8px 0 0">Réservez directement auprès des établissements, sans commission.</p></div>
    <div style="max-width:1100px;margin:-34px auto 0;padding:0 16px 60px">
      <form id="dirF" class="card row" style="gap:10px;align-items:flex-end;margin-bottom:18px"><div style="flex:2 1 200px"><label for="dQ">Nom ou ville</label><input id="dQ" value="${esc(q)}" placeholder="ex. Abidjan, Assinie, Les Palmiers"></div>
        <div style="flex:1 1 140px"><label for="dM">Budget max / nuit</label><select id="dM"><option value="">Tous les prix</option>${[10000, 20000, 30000, 50000, 75000, 100000].map(v => `<option value="${v}" ${String(v) === max ? 'selected' : ''}>${money(v)}</option>`).join('')}</select></div>
        <button class="primary" style="flex:0 0 auto">Rechercher</button></form>
      <div id="dirRes"></div>
      <p class="muted" style="text-align:center;margin-top:30px;font-size:13px">Vous gérez un hôtel ou une résidence ? <a href="${location.pathname}">Rejoignez Nuittea Manager gratuitement</a> · ${legalLinks()}</p></div>`;
  $('dirF').onsubmit = (e) => { e.preventDefault(); q = $('dQ').value.trim(); max = $('dM').value; city = ''; const u = new URL(location.href); u.search = '?annuaire=1' + (q ? '&q=' + encodeURIComponent(q) : '') + (max ? '&max=' + max : ''); history.replaceState(null, '', u); draw(); };
  draw();
}
const WDAYS = [[1, 'Lun'], [2, 'Mar'], [3, 'Mer'], [4, 'Jeu'], [5, 'Ven'], [6, 'Sam'], [7, 'Dim']];
const ADJ = { percent: 'Majoration / remise en %', amount: 'Ajout / retrait en montant', fixed: 'Prix fixe par nuit' };
const ruleTxt = (r) => { const v = Number(r.value);
  const how = r.adjust === 'percent' ? (v >= 0 ? '+' : '−') + Math.abs(v) + ' %' : r.adjust === 'amount' ? (v >= 0 ? '+' : '−') + money(Math.abs(v)) : money(v) + ' / nuit';
  const when = [(r.weekdays && r.weekdays.length) ? WDAYS.filter(w => r.weekdays.includes(w[0])).map(w => w[1]).join(', ') : null, r.date_from || r.date_to ? `du ${r.date_from ? dfr(r.date_from) : '…'} au ${r.date_to ? dfr(r.date_to) : '…'}` : null].filter(Boolean).join(' · ') || 'Tous les jours';
  return `${how} · ${when}${r.room_type ? ' · ' + esc(r.room_type) : ' · toutes chambres'}`; };
async function openRateRules(){
  if (!hasF('seasonal_rates')) {
    const pl = (S.plans || []).filter(p => (p.features || []).includes('seasonal_rates') && !p.is_trial && !p.is_quote_based).sort((a, b) => a.monthly_price - b.monthly_price)[0];
    return modal(`<h2 style="font-size:22px;margin-bottom:6px">Tarifs automatiques</h2><p class="muted">Prix plus élevés le week-end, en haute saison ou les jours de fête, appliqués tout seuls aux réservations et à la réservation en ligne.</p><p><strong>Disponible avec la formule ${esc(pl ? pl.name : 'Premium')}.</strong></p><div class="row"><button class="primary" type="button" onclick="closeModal();go('tarifs')">Voir les formules</button><button class="ghost" data-close>Fermer</button></div>`);
  }
  const { data: rules, error } = await sb.from('rate_rules').select('*').eq('establishment_id', S.est).order('priority', { ascending: false }).order('created_at');
  if (error) return toast(errMsg(error), true);
  const types = [...new Set((S.rooms || []).map(r => (r.room_type || '').trim() || 'Chambre'))];
  const mgr = can(['owner', 'admin', 'manager']);
  modal(`<div class="row between" style="margin-bottom:6px"><h2 style="font-size:22px">Tarifs automatiques</h2><button class="small ghost" data-close style="border:0;font-size:18px" aria-label="Fermer">✕</button></div>
    <p class="muted" style="font-size:13px;margin:0 0 12px">Appliqués automatiquement aux nouvelles réservations et à la réservation en ligne. Si plusieurs règles tombent le même jour, la plus prioritaire l’emporte.</p>
    ${(rules || []).map(r => `<div class="card" style="padding:12px;margin-bottom:8px;${r.is_active ? '' : 'background:var(--bg);border-style:dashed'}"><div class="row between" style="flex-wrap:nowrap;gap:8px"><div style="min-width:0"><strong>${esc(r.name)}</strong>${r.priority ? ` <span class="pill st-trial">priorité ${r.priority}</span>` : ''}${r.is_active ? '' : ' <span class="pill st-cancelled">désactivée</span>'}<div class="muted" style="font-size:12px">${ruleTxt(r)}</div></div>
      ${mgr ? `<div class="row" style="gap:6px;flex-wrap:nowrap"><button class="small ghost" type="button" data-rredit="${esc(r.id)}">Modifier</button><button class="small ghost" type="button" data-rrdel="${esc(r.id)}" style="color:var(--red)" aria-label="Supprimer">✕</button></div>` : ''}</div></div>`).join('') || '<p class="muted">Aucune règle pour le moment.</p>'}
    ${mgr ? `<div class="muted" style="font-size:12px;font-weight:800;letter-spacing:.08em;margin:14px 0 6px">AJOUT RAPIDE</div><div class="row" style="gap:6px">
      <button class="small ghost" type="button" data-rrpre="we">Week-end +20 %</button><button class="small ghost" type="button" data-rrpre="hs">Haute saison +15 %</button><button class="small ghost" type="button" data-rrpre="fete">Jour de fête</button><button class="small ghost" type="button" data-rrpre="bs">Basse saison −10 %</button><button class="small" type="button" data-rrpre="">+ Règle personnalisée</button></div>` : ''}`);
  $('modalBody').style.maxWidth = '620px';
  const y = new Date().getFullYear();
  const PRE = { we: { name: 'Week-end', weekdays: [5, 6], adjust: 'percent', value: 20 }, hs: { name: 'Haute saison', date_from: `${y}-12-15`, date_to: `${y + 1}-01-05`, adjust: 'percent', value: 15, priority: 5 },
    fete: { name: 'Jour de fête', date_from: today(), date_to: today(), adjust: 'percent', value: 30, priority: 10 }, bs: { name: 'Basse saison', date_from: `${y}-06-01`, date_to: `${y}-09-15`, adjust: 'percent', value: -10, priority: 1 }, '': { name: '', adjust: 'percent', value: 10 } };
  document.querySelectorAll('[data-rrpre]').forEach(b => b.onclick = () => openRateForm(PRE[b.dataset.rrpre], types));
  document.querySelectorAll('[data-rredit]').forEach(b => b.onclick = () => openRateForm(rules.find(r => r.id === b.dataset.rredit), types));
  document.querySelectorAll('[data-rrdel]').forEach(b => b.onclick = async () => { const { error } = await sb.from('rate_rules').delete().eq('id', b.dataset.rrdel); if (error) return toast(errMsg(error), true); toast('Règle supprimée.'); openRateRules(); });
}
function openRateForm(r, types){
  const isNew = !r.id; const wd = new Set(r.weekdays || []);
  modal(`<h2 style="font-size:22px;margin-bottom:12px">${isNew ? 'Nouvelle règle' : 'Modifier la règle'}</h2><form id="rrF">
    <div class="field"><label for="rrN">Nom</label><input id="rrN" required maxlength="60" value="${esc(r.name || '')}" placeholder="ex. Week-end, Fêtes de fin d’année, CAN 2027"></div>
    <label>Jours concernés <span class="muted" style="font-weight:400">(aucun = tous les jours)</span></label><div class="row" style="gap:6px;margin:6px 0 12px">${WDAYS.map(([n, l]) => `<button type="button" class="small ${wd.has(n) ? '' : 'ghost'}" data-wd="${n}">${l}</button>`).join('')}</div>
    <div class="row" style="gap:10px"><div class="field" style="flex:1"><label for="rrF1">Du (facultatif)</label><input id="rrF1" type="date" value="${r.date_from || ''}"></div><div class="field" style="flex:1"><label for="rrF2">Au (facultatif)</label><input id="rrF2" type="date" value="${r.date_to || ''}"></div></div>
    <div class="field"><label for="rrT">Type de chambre</label><select id="rrT"><option value="">Toutes les chambres</option>${types.map(t => `<option ${t === r.room_type ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
    <div class="row" style="gap:10px"><div class="field" style="flex:2"><label for="rrA">Ajustement</label><select id="rrA">${Object.entries(ADJ).map(([k, l]) => `<option value="${k}" ${k === r.adjust ? 'selected' : ''}>${l}</option>`).join('')}</select></div><div class="field" style="flex:1"><label for="rrV">Valeur</label><input id="rrV" inputmode="decimal" required value="${r.value ?? ''}"></div></div>
    <p class="muted" id="rrEx" style="font-size:13px;margin:-4px 0 10px"></p>
    <div class="row" style="gap:10px"><div class="field" style="flex:1"><label for="rrP">Priorité</label><input id="rrP" type="number" value="${r.priority ?? 0}"><small class="muted">Plus élevé = appliqué en premier</small></div>
      <label class="row" style="flex:1;gap:8px;font-weight:600;flex-wrap:nowrap;align-self:center"><input type="checkbox" id="rrOn" ${r.is_active !== false ? 'checked' : ''} style="width:20px;min-height:20px"> Règle active</label></div>
    <div class="row"><button class="primary" style="flex:1">Enregistrer</button><button type="button" class="ghost" id="rrBack">Retour</button></div></form>`);
  document.querySelectorAll('[data-wd]').forEach(b => b.onclick = () => { const n = +b.dataset.wd; wd.has(n) ? wd.delete(n) : wd.add(n); b.classList.toggle('ghost', !wd.has(n)); });
  const base = Math.round((S.rooms || []).reduce((a, x) => a + Number(x.base_rate || 0), 0) / Math.max(1, (S.rooms || []).length)) || 20000;
  const ex = () => { const v = Number(String($('rrV').value).replace(',', '.')) || 0, a = $('rrA').value; const p = a === 'percent' ? Math.round(base * (1 + v / 100)) : a === 'amount' ? base + v : v; $('rrEx').textContent = `Exemple : une chambre à ${money(base)} passera à ${money(Math.max(0, p))} la nuit.`; };
  $('rrA').onchange = ex; $('rrV').oninput = ex; ex();
  $('rrBack').onclick = openRateRules;
  $('rrF').onsubmit = async (e) => { e.preventDefault();
    const row = { establishment_id: S.est, name: $('rrN').value.trim(), weekdays: wd.size ? [...wd].sort() : null, date_from: $('rrF1').value || null, date_to: $('rrF2').value || null, room_type: $('rrT').value || null, adjust: $('rrA').value, value: Number(String($('rrV').value).replace(',', '.')), priority: +$('rrP').value || 0, is_active: $('rrOn').checked };
    if (row.date_from && row.date_to && row.date_to < row.date_from) return toast('La date de fin doit suivre la date de début.', true);
    const { error } = isNew ? await sb.from('rate_rules').insert(row) : await sb.from('rate_rules').update(row).eq('id', r.id);
    if (error) return toast(errMsg(error), true); toast('Règle enregistrée.'); openRateRules(); };
}
