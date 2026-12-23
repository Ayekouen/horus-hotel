// Nuittea Manager : partie « groupes », chargée à la demande par index.html (voir mod()).
async function openGroupForm(refresh){
  if (!can(['owner','admin','manager','receptionist'])) return toast('Action réservée à la réception.', true);
  if (!S.rooms.length) await loadEst();
  const st = { name: '', cn: '', cp: '', ci: today(), co: addDays(today(), 1), billing: 'shared', notes: '', sel: {}, busy: new Set() };
  const nights = () => Math.max(0, Math.round((new Date(st.co) - new Date(st.ci)) / 864e5));
  const loadBusy = async () => { const { data } = await sb.from('reservations').select('room_id').eq('establishment_id', S.est).not('status', 'in', '(cancelled,no_show,checked_out)').lt('check_in', st.co).gt('check_out', st.ci); st.busy = new Set((data || []).map(x => x.room_id)); Object.keys(st.sel).forEach(k => { if (st.busy.has(k)) delete st.sel[k]; }); };
  const save = () => { const v = (id) => $(id) ? $(id).value : undefined; ['name:gName', 'cn:gCn', 'cp:gCp', 'notes:gNo', 'billing:gBi'].forEach(p => { const [k, id] = p.split(':'); if ($(id)) st[k] = v(id); });
    document.querySelectorAll('#gfF [data-gr]').forEach(i => { if (st.sel[i.dataset.gr] != null) st.sel[i.dataset.gr] = +i.value || 0; }); };
  modal('<div id="gfz"></div>'); $('modalBody').style.maxWidth = '720px';
  const draw = () => {
    const n = nights(), free = S.rooms.filter(r => r.is_active !== false && r.housekeeping_status !== 'out_of_service' && !st.busy.has(r.id)).sort((a, b) => String(a.number).localeCompare(String(b.number), 'fr', { numeric: true }));
    const ids = Object.keys(st.sel), tot = ids.reduce((a, k) => a + n * (+st.sel[k] || 0), 0);
    $('gfz').innerHTML = `<div class="row between" style="margin-bottom:8px"><h2 style="font-size:24px">Nouveau groupe</h2><button class="small ghost" data-close aria-label="Fermer">✕</button></div>
    <form id="gfF" novalidate>
      <div class="field"><label for="gName">Nom du groupe</label><input id="gName" maxlength="80" value="${esc(st.name)}" placeholder="Ex. : Séminaire ABC, Mariage Kouassi"></div>
      <div class="row" style="gap:10px"><div class="field" style="flex:1 1 180px"><label for="gCn">Responsable</label><input id="gCn" maxlength="80" value="${esc(st.cn)}"></div><div class="field" style="flex:1 1 150px"><label for="gCp">Téléphone</label><input id="gCp" type="tel" maxlength="30" value="${esc(st.cp)}"></div></div>
      <div class="row" style="gap:10px"><div class="field" style="flex:1 1 140px"><label for="gIn">Arrivée</label><input id="gIn" type="date" value="${st.ci}"></div><div class="field" style="flex:1 1 140px"><label for="gOut">Départ</label><input id="gOut" type="date" value="${st.co}" min="${addDays(st.ci, 1)}"></div>
        <div class="field" style="flex:1 1 170px"><label for="gBi">Facturation</label><select id="gBi"><option value="shared" ${st.billing === 'shared' ? 'selected' : ''}>Note commune (payée par le responsable)</option><option value="separate" ${st.billing === 'separate' ? 'selected' : ''}>Notes séparées par chambre</option></select></div></div>
      <div class="field"><label>Chambres libres sur ces dates · ${plur(ids.length, 'choisie', 'choisies')}</label>
        ${n < 1 ? '<p style="color:var(--red);margin:0">La date de départ doit suivre la date d’arrivée.</p>' : free.length ? `<div style="max-height:260px;overflow-y:auto;border:1px solid var(--line);border-radius:12px">${free.map(r => { const on = st.sel[r.id] != null;
          return `<div class="row" style="padding:8px 10px;border-bottom:1px solid var(--line);flex-wrap:nowrap;gap:10px"><label style="display:flex;align-items:center;gap:8px;margin:0;flex:1;font-weight:600;cursor:pointer"><input type="checkbox" data-gc="${r.id}" ${on ? 'checked' : ''} style="width:18px;min-height:18px"> ${esc(r.number)} <span class="muted" style="font-weight:400;font-size:13px">${esc(r.room_type || '')}</span></label>${on ? `<input data-gr="${r.id}" type="number" min="0" inputmode="numeric" value="${st.sel[r.id]}" aria-label="Prix par nuit chambre ${esc(r.number)}" style="width:110px"> <span class="muted" style="font-size:12px">F / nuit</span>` : `<span class="muted" style="font-size:13px">${money(r.base_rate)}</span>`}</div>`; }).join('')}</div>
          <div class="row" style="gap:6px;margin-top:6px"><button type="button" class="small ghost" id="gAll">Tout cocher</button><button type="button" class="small ghost" id="gNone">Tout décocher</button></div>` : '<p style="color:var(--red);margin:0">Aucune chambre libre sur ces dates.</p>'}</div>
      <div class="field"><label for="gNo">Notes</label><input id="gNo" maxlength="500" value="${esc(st.notes)}" placeholder="Programme, repas, heure d’arrivée…"></div>
      <div style="border-radius:14px;background:var(--bg);padding:12px 14px;margin-bottom:12px" class="row between"><span>${plur(ids.length, 'chambre', 'chambres')} · ${plur(n, 'nuit', 'nuits')}</span><strong style="font-size:20px">${money(tot)}</strong></div>
      <button class="primary" id="gGo" style="width:100%;min-height:50px" ${!ids.length || n < 1 ? 'disabled' : ''}>Créer le groupe</button></form>`;
    $('gIn').onchange = async () => { save(); st.ci = $('gIn').value; if (st.co <= st.ci) st.co = addDays(st.ci, 1); await loadBusy(); draw(); };
    $('gOut').onchange = async () => { save(); st.co = $('gOut').value; await loadBusy(); draw(); };
    document.querySelectorAll('#gfF [data-gc]').forEach(c => c.onchange = () => { save(); const r = S.rooms.find(x => x.id === c.dataset.gc); if (c.checked) st.sel[r.id] = r.base_rate || 0; else delete st.sel[r.id]; draw(); });
    document.querySelectorAll('#gfF [data-gr]').forEach(i => i.onchange = () => { save(); draw(); });
    const a = $('gAll'); if (a) a.onclick = () => { save(); free.forEach(r => { if (st.sel[r.id] == null) st.sel[r.id] = r.base_rate || 0; }); draw(); };
    const z = $('gNone'); if (z) z.onclick = () => { save(); st.sel = {}; draw(); };
    $('gfF').onsubmit = (e) => { e.preventDefault(); create(); };
  };
  const create = async () => {
    save(); const btn = $('gGo'); btn.disabled = true;
    try {
      const name = st.name.trim(), cn = st.cn.trim();
      if (name.length < 2) throw new Error('Indiquez le nom du groupe.');
      if (cn.length < 2) throw new Error('Indiquez le nom du responsable.');
      const ids = Object.keys(st.sel); if (!ids.length) throw new Error('Choisissez au moins une chambre.');
      const g = await sb.from('reservation_groups').insert({ organization_id: S.org, establishment_id: S.est, name, contact_name: cn, contact_phone: st.cp.trim() || null, billing: st.billing, notes: st.notes.trim() || null }).select('id').single();
      if (g.error) throw g.error;
      const digits = st.cp.replace(/\D/g, '');
      let gid = null;
      if (digits.length >= 8) { const { data: ex } = await sb.from('guests').select('id,phone').eq('organization_id', S.org).ilike('phone', '%' + digits.slice(-8)).limit(1); if (ex && ex.length) gid = ex[0].id; }
      if (!gid) { const gu = await sb.from('guests').insert({ organization_id: S.org, full_name: cn, phone: st.cp.trim() || null }).select('id').single(); if (gu.error) throw gu.error; gid = gu.data.id; }
      const rows = ids.map(id => ({ establishment_id: S.est, room_id: id, guest_id: gid, guest_name: '-', check_in: st.ci, check_out: st.co, nightly_rate: +st.sel[id] || 0, discount: 0, adults: 1, source: 'direct', notes: 'Groupe : ' + name, status: 'confirmed', created_by: S.session.user.id, group_id: g.data.id }));
      const res = await sb.from('reservations').insert(rows);
      if (res.error) { await sb.from('reservation_groups').delete().eq('id', g.data.id); throw (res.error.message || '').includes('no_double_booking') ? new Error('Une des chambres vient d’être réservée : vérifiez la sélection.') : res.error; }
      refresh && refresh(); toast(`Groupe « ${name} » créé : ${plur(ids.length, 'chambre', 'chambres')}.`); openGroup(g.data.id, refresh);
    } catch (e) { btn.disabled = false; toast(errMsg(e), true); }
  };
  await loadBusy(); draw();
}
async function openGroup(gid, refresh){
  const [{ data: g }, { data: links }] = await Promise.all([sb.from('reservation_groups').select('*').eq('id', gid).maybeSingle(), sb.from('reservations').select('id').eq('group_id', gid)]);
  if (!g) return toast('Groupe introuvable.', true);
  const ids = (links || []).map(x => x.id);
  const { data: R0 } = ids.length ? await sb.from('reservation_balances').select('*').in('id', ids).order('room_number') : { data: [] };
  const R = (R0 || []).filter(r => !['cancelled', 'no_show'].includes(r.status));
  const tot = R.reduce((a, r) => a + gtot(r), 0), paid = R.reduce((a, r) => a + Number(r.paid || 0), 0), bal = R.reduce((a, r) => a + Math.max(0, Number(r.balance || 0)), 0);
  const toIn = R.filter(r => ['pending', 'confirmed'].includes(r.status)), toOut = R.filter(r => r.status === 'checked_in');
  const mgr = can(['owner','admin','manager','receptionist']);
  modal(`<div class="row between"><h2 style="font-size:24px">${esc(g.name)}</h2><span class="pill st-trial">Groupe · ${plur(R.length, 'chambre', 'chambres')}</span></div>
    <p class="muted" style="margin:4px 0 12px">${esc(g.contact_name || '')}${g.contact_phone ? ' · ' + esc(g.contact_phone) : ''} · ${g.billing === 'shared' ? 'Note commune' : 'Notes séparées'}${g.notes ? '<br>' + esc(g.notes) : ''}</p>
    <div class="grid" style="grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:12px;text-align:center"><div class="card" style="padding:10px"><div class="muted" style="font-size:12px">Total</div><strong>${money(tot)}</strong></div><div class="card" style="padding:10px"><div class="muted" style="font-size:12px">Payé</div><strong style="color:var(--ok)">${money(paid)}</strong></div><div class="card" style="padding:10px"><div class="muted" style="font-size:12px">Solde</div><strong style="color:${bal > 0 ? 'var(--amber)' : 'var(--ok)'}">${money(bal)}</strong></div></div>
    <div style="max-height:260px;overflow-y:auto;margin-bottom:12px">${R.map(r => `<button type="button" data-gopen="${r.id}" class="row" style="width:100%;border:0;border-bottom:1px dashed var(--line);background:none;padding:8px 2px;font:inherit;text-align:left;cursor:pointer;flex-wrap:nowrap;gap:10px;color:inherit"><strong style="min-width:56px">Ch. ${esc(r.room_number)}</strong><span style="flex:1" class="muted">${dfr(r.check_in)} → ${dfr(r.check_out)} · ${money(gtot(r))}</span><span class="pill ${RSTCLS[r.status]}">${RSTATUS[r.status]}</span></button>`).join('') || '<p class="muted">Aucune chambre active.</p>'}</div>
    <div class="row" style="gap:8px;flex-wrap:wrap">
      ${mgr && toIn.length ? `<button class="primary" id="gpIn">Check-in du groupe (${toIn.length})</button>` : ''}
      ${mgr && bal > 0 && g.billing === 'shared' ? `<button class="primary" id="gpPay">Encaisser ${money(bal)}</button>` : ''}
      ${mgr && toOut.length ? `<button id="gpOut">Check-out du groupe (${toOut.length})</button>` : ''}
      ${R.length ? '<button class="ghost" id="gpWa">Reçus par WhatsApp</button>' : ''}
      <button class="ghost" data-close>Fermer</button></div>`);
  const again = () => { refresh && refresh(); openGroup(gid, refresh); };
  document.querySelectorAll('[data-gopen]').forEach(b => b.onclick = () => openResa(b.dataset.gopen, refresh));
  const bi = $('gpIn'); if (bi) bi.onclick = async () => { bi.disabled = true; let ok = 0; const errs = [];
    for (const r of toIn) { const { error } = await sb.rpc('check_in_reservation', { p_reservation: r.id }); if (error) errs.push(`Ch. ${r.room_number} : ${errMsg(error)}`); else ok++; }
    toast(`${plur(ok, 'chambre enregistrée', 'chambres enregistrées')}.${errs.length ? ' ' + errs.join(' · ') : ''}`, !!errs.length); again(); };
  const bo = $('gpOut'); if (bo) bo.onclick = async () => { if (bal > 0 && !confirmBalance()) return; bo.disabled = true; let ok = 0; const errs = [];
    for (const r of toOut) { const { error } = await sb.rpc('check_out_reservation', { p_reservation: r.id }); if (error) errs.push(`Ch. ${r.room_number} : ${errMsg(error)}`); else ok++; }
    toast(`${plur(ok, 'départ enregistré', 'départs enregistrés')}.${errs.length ? ' ' + errs.join(' · ') : ''}`, !!errs.length); again(); };
  function confirmBalance(){ toast(`Il reste ${money(bal)} à encaisser : encaissez d’abord le solde du groupe.`, true); return false; }
  const bp = $('gpPay'); if (bp) bp.onclick = () => {
    modal(`<h2 style="font-size:22px;margin-bottom:6px">Encaisser le groupe</h2><p class="muted" style="margin:0 0 12px">${esc(g.name)} · solde ${money(bal)}. Le montant est réparti automatiquement entre les chambres.</p>
      <form id="gpF"><div class="row" style="gap:10px"><div class="field" style="flex:1 1 140px"><label for="gpA">Montant (F)</label><input id="gpA" type="number" min="1" max="${bal}" value="${bal}" inputmode="numeric"></div><div class="field" style="flex:1 1 150px"><label for="gpM">Moyen</label><select id="gpM">${opt(PMETHOD, 'cash')}</select></div></div>
      <div class="field"><label for="gpR">Référence (facultatif)</label><input id="gpR" maxlength="80"></div>
      <div class="row"><button type="button" class="ghost" id="gpBack">Retour</button><button class="primary" id="gpGo" style="margin-left:auto">Encaisser</button></div></form>`);
    $('gpBack').onclick = () => openGroup(gid, refresh);
    $('gpF').onsubmit = async (e) => { e.preventDefault(); let amt = Math.min(bal, +$('gpA').value || 0); if (amt <= 0) return toast('Indiquez un montant.', true);
      const method = $('gpM').value, ref = $('gpR').value.trim() || null, group = crypto.randomUUID(), rows = [];
      for (const r of R.filter(x => x.balance > 0)) { if (amt <= 0) break; const part = Math.min(amt, Number(r.balance)); amt -= part;
        rows.push({ establishment_id: S.est, reservation_id: r.id, kind: 'payment', method, amount: part, reference: ref, label: (r.status === 'checked_in' || r.status === 'checked_out' ? 'Paiement séjour' : 'Acompte') + ' · groupe', payment_group: group }); }
      $('gpGo').disabled = true;
      const { error } = await sb.from('cash_movements').insert(rows);
      if (error) { $('gpGo').disabled = false; if (/caisse ouverte/i.test(error.message || '')) return askOpenCash(() => openGroup(gid, refresh), 'La caisse du jour n’est pas encore ouverte. Ouvrez-la pour encaisser en espèces.'); return toast(errMsg(error), true); }
      toast('Paiement du groupe enregistré : ' + money(rows.reduce((a, x) => a + x.amount, 0)) + '.'); again(); };
  };
  const bw = $('gpWa'); if (bw) bw.onclick = async () => { const w = window.open('', '_blank');
    try { const urls = []; for (const r of R) urls.push(`Ch. ${r.room_number} : ${await receiptLink(r.id)}`);
      const est = (S.ests || []).find(x => x.id === S.est) || {};
      const txt = `${est.name || 'Nuittea Manager'}\nBonjour ${(g.contact_name || '').split(' ')[0]}, voici les reçus du groupe « ${g.name} » :\n${urls.join('\n')}\nTotal ${money(tot)} · ${bal > 0 ? 'reste ' + money(bal) : 'soldé'}.\nMerci de votre confiance.`;
      const target = `https://wa.me/${waPhone(g.contact_phone) || ''}?text=${encodeURIComponent(txt)}`; if (w) w.location = target; else location.href = target;
    } catch (e) { if (w) w.close(); toast(errMsg(e), true); } };
}
const CK_ID = { cni: 'Carte d’identité', passeport: 'Passeport', permis: 'Permis de conduire', carte_consulaire: 'Carte consulaire', autre: 'Autre pièce' };
async function onlineCheckinBox(id, refresh){
  const body = $('modalBody'); if (!body || !can(['owner','admin','manager','receptionist'])) return;
  const [{ data: r }, { data: f }] = await Promise.all([
    sb.from('reservations').select('id,status,guest_name,guest_phone,check_in,guests(full_name,phone)').eq('id', id).maybeSingle(),
    sb.from('checkin_forms').select('token,status,data,submitted_at').eq('reservation_id', id).maybeSingle()]);
  if (!r || !$('modalBody') || $('ckBox')) return;
  if (!f && !['pending', 'confirmed'].includes(r.status)) return;
  const box = document.createElement('div'); box.id = 'ckBox'; box.style.cssText = 'border-top:1px solid var(--line);margin-top:14px;padding-top:12px';
  const d = (f && f.data) || {};
  let h = '<strong>Check-in en ligne</strong>';
  if (!f) h += `<p class="muted" style="font-size:13.5px;margin:4px 0 8px">Le client remplit sa fiche avant d’arriver : vous gagnez du temps à la réception.</p><button type="button" class="ghost" id="ckSend" style="width:100%">Envoyer le lien au client (WhatsApp)</button>`;
  else if (f.status === 'sent') h += `<p class="muted" style="font-size:13.5px;margin:4px 0 8px">Lien envoyé · en attente de la fiche du client.</p><button type="button" class="small ghost" id="ckSend">Renvoyer le lien</button>`;
  else h += `<span class="pill ${f.status === 'applied' ? 'st-trial' : 'st-active'}" style="margin-left:8px">${f.status === 'applied' ? 'Reportée sur la fiche' : 'Fiche reçue'}</span>
    <div style="font-size:14px;margin-top:8px;display:grid;gap:2px">${[['Nom', d.full_name], ['Téléphone', d.phone], ['E-mail', d.email], ['Nationalité', d.nationality], ['Pièce', d.id_type ? (CK_ID[d.id_type] || d.id_type) + (d.id_number ? ' n° ' + d.id_number : '') : null], ['Arrivée prévue', d.arrival_time], ['Personnes', d.guests], ['Demandes', d.requests]].filter(([, v]) => v).map(([k, v]) => `<div><span class="muted">${k} :</span> ${esc(v)}</div>`).join('')}</div>
    ${f.status === 'submitted' ? '<button type="button" class="primary" id="ckApply" style="width:100%;margin-top:10px">Reporter sur la fiche du client</button>' : ''}`;
  box.innerHTML = h;
  const last = body.querySelector(':scope > .row:last-of-type'); if (last) body.insertBefore(box, last); else body.appendChild(box);
  const snd = $('ckSend'); if (snd) snd.onclick = async () => {
    const { data: tok, error } = await sb.rpc('request_online_checkin', { p_reservation: id }); if (error) return toast(errMsg(error), true);
    const g = r.guests || {}, ph = String(g.phone || r.guest_phone || '').replace(/\D/g, ''), link = location.origin + location.pathname.replace(/[^/]*$/, '') + 'checkin.html?t=' + tok;
    const msg = `Bonjour ${(g.full_name || r.guest_name || '').split(' ')[0]},\n\nPour gagner du temps à votre arrivée le ${dfr(r.check_in)}, remplissez votre fiche en une minute :\n${link}\n\nÀ bientôt.`;
    window.open('https://wa.me/' + ph + '?text=' + encodeURIComponent(msg), '_blank', 'noopener'); closeModal(); openResa(id, refresh); };
  const ap = $('ckApply'); if (ap) ap.onclick = async () => { const { error } = await sb.rpc('apply_online_checkin', { p_reservation: id }); if (error) return toast(errMsg(error), true); toast('Fiche du client mise à jour.'); closeModal(); openResa(id, refresh); refresh && refresh(); };
}
const CAU_ST = { none: 'Aucune', held: 'Encaissée', returned: 'Rendue', partial: 'Rendue en partie', kept: 'Retenue' };
async function resaExtras(id, refresh){
  const body = $('modalBody'); if (!body) return;
  const [{ data: r }, { data: e }, mr] = await Promise.all([
    sb.from('reservations').select('id,room_id,guest_name,guest_phone,guest_id,check_in,check_out,status,security_deposit,security_deposit_status,security_deposit_returned,security_deposit_note,guests(full_name,phone)').eq('id', id).maybeSingle(),
    sb.from('establishments').select('name,public_address,address,landmark,checkin_time,checkout_time,checkin_instructions,public_whatsapp,public_phone').eq('id', S.est).maybeSingle(),
    TP().stay ? sb.from('meter_readings').select('id,kind,moment,value,unit_price,created_at').eq('reservation_id', id).order('created_at') : Promise.resolve({ data: [] })]);
  if (!r || !$('modalBody') || $('rxBox')) return;
  const mgr = can(['owner','admin','manager','receptionist']), M = mr.data || [];
  const box = document.createElement('div'); box.id = 'rxBox'; box.style.cssText = 'border-top:1px solid var(--line);margin-top:14px;padding-top:12px;display:grid;gap:12px';
  let h = '';
  if (TP().stay) {
    const dep = Number(r.security_deposit) || 0, st = r.security_deposit_status || 'none';
    h += `<div><div class="row between" style="flex-wrap:nowrap"><strong>Caution</strong><span class="pill">${dep ? money(dep) + ' · ' + CAU_ST[st] : 'Aucune'}</span></div>
      ${st === 'partial' || st === 'kept' ? `<div class="muted" style="font-size:13px;margin-top:4px">Rendu : ${money(r.security_deposit_returned)}${r.security_deposit_note ? ' · ' + esc(r.security_deposit_note) : ''}</div>` : ''}
      ${mgr ? `<div class="row" style="margin-top:8px;gap:8px">${st === 'none' ? `<button type="button" class="small" id="cauHold">${dep ? 'Caution encaissée' : 'Demander une caution'}</button>` : ''}${st === 'held' ? `<button type="button" class="small" id="cauBack">Rendre la caution</button>` : ''}</div>` : ''}</div>`;
    const pair = (k) => { const a = M.filter(x => x.kind === k), i = a.find(x => x.moment === 'checkin'), o = [...a].reverse().find(x => x.moment === 'checkout'); return { i, o, use: i && o ? Math.max(0, o.value - i.value) : null, pu: (o && o.unit_price) || (i && i.unit_price) || null }; };
    const W = pair('water'), E2 = pair('electricity');
    const line = (lab, u, P) => `<div class="row between" style="font-size:14px;border-bottom:1px solid var(--line);padding:6px 0;flex-wrap:nowrap"><span>${lab}</span><span>${P.i ? P.i.value : '—'} → ${P.o ? P.o.value : '—'}${P.use != null ? ` · <strong>${P.use} ${u}</strong>${P.pu ? ' = ' + money(P.use * P.pu) : ''}` : ''}</span></div>`;
    if (!masque('compteurs')) h += `<div><strong>Relevés des compteurs</strong><div style="margin-top:6px">${line('Eau', 'm³', W)}${line('Électricité', 'kWh', E2)}</div>
      <div class="row" style="margin-top:8px;gap:8px"><button type="button" class="small ghost" data-mr="checkin">Relevé d’arrivée</button><button type="button" class="small ghost" data-mr="checkout">Relevé de départ</button></div></div>`;
  }
  if (TP().keys && ['pending', 'confirmed', 'checked_in'].includes(r.status)) h += `<div><button type="button" class="ghost" id="keyWa" style="width:100%;gap:8px"><svg width="18" height="18" viewBox="0 0 24 24" fill="#25D366" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2z"/></svg>Infos d’arrivée par WhatsApp</button></div>`;
  if (!h) return;
  box.innerHTML = h;
  const last = body.querySelector(':scope > .row:last-of-type'); if (last) body.insertBefore(box, last); else body.appendChild(box);
  const reopen = () => { closeModal(); openResa(id, refresh); };
  const ch = $('cauHold'); if (ch) ch.onclick = async () => {
    const a = Number(prompt('Montant de la caution encaissée (F)', r.security_deposit || '') || 0); if (!(a > 0)) return;
    const { error } = await sb.from('reservations').update({ security_deposit: a, security_deposit_status: 'held' }).eq('id', id);
    if (error) return toast(errMsg(error), true); toast('Caution de ' + money(a) + ' enregistrée.'); reopen(); };
  const cb = $('cauBack'); if (cb) cb.onclick = () => {
    const dep = Number(r.security_deposit) || 0;
    modal(`<h2 style="font-size:22px;margin-bottom:6px">Rendre la caution</h2><p class="muted" style="margin:0 0 12px">Caution encaissée : ${money(dep)}</p>
      <div class="field"><label for="cbA">Montant rendu (F)</label><input id="cbA" type="number" min="0" max="${dep}" value="${dep}"></div>
      <div class="field"><label for="cbN">Motif d’une retenue (facultatif)</label><input id="cbN" maxlength="300" placeholder="Casse, ménage, consommation d’eau ou d’électricité…"></div>
      <div class="row between"><button type="button" data-close>Annuler</button><button type="button" class="primary" id="cbOk">Valider</button></div>`);
    $('cbOk').onclick = async () => { const a = Math.min(dep, Math.max(0, +$('cbA').value || 0)), n = $('cbN').value.trim();
      if (a < dep && !n) return toast('Indiquez le motif de la retenue.', true);
      const { error } = await sb.from('reservations').update({ security_deposit_returned: a, security_deposit_status: a >= dep ? 'returned' : a > 0 ? 'partial' : 'kept', security_deposit_note: n || null }).eq('id', id);
      if (error) return toast(errMsg(error), true); toast(a >= dep ? 'Caution rendue.' : 'Retenue enregistrée.'); reopen(); }; };
  document.querySelectorAll('#rxBox [data-mr]').forEach(b => b.onclick = () => {
    const mo = b.dataset.mr;
    modal(`<h2 style="font-size:22px;margin-bottom:10px">Relevé ${mo === 'checkin' ? 'd’arrivée' : 'de départ'}</h2>
      <div class="row"><div class="field" style="flex:1 1 130px"><label for="mrW">Eau (m³)</label><input id="mrW" type="number" min="0" step="0.01" inputmode="decimal"></div><div class="field" style="flex:1 1 130px"><label for="mrWp">Prix du m³ (F)</label><input id="mrWp" type="number" min="0" placeholder="facultatif"></div></div>
      <div class="row"><div class="field" style="flex:1 1 130px"><label for="mrE">Électricité (kWh)</label><input id="mrE" type="number" min="0" step="0.01" inputmode="decimal"></div><div class="field" style="flex:1 1 130px"><label for="mrEp">Prix du kWh (F)</label><input id="mrEp" type="number" min="0" placeholder="facultatif"></div></div>
      <div class="row between"><button type="button" data-close>Annuler</button><button type="button" class="primary" id="mrOk">Enregistrer</button></div>`);
    $('mrOk').onclick = async () => {
      const rows = [['water', 'mrW', 'mrWp'], ['electricity', 'mrE', 'mrEp']].filter(([, a]) => $(a).value !== '').map(([k, a, p]) => ({ organization_id: S.org, establishment_id: S.est, room_id: r.room_id, reservation_id: id, kind: k, moment: mo, value: +$(a).value, unit_price: $(p).value === '' ? null : +$(p).value }));
      if (!rows.length) return toast('Saisissez au moins un compteur.', true);
      const { error } = await sb.from('meter_readings').insert(rows); if (error) return toast(errMsg(error), true);
      toast('Relevé enregistré.'); reopen(); }; });
  const kw = $('keyWa'); if (kw) kw.onclick = () => {
    const g = r.guests || {}, ph = String(g.phone || r.guest_phone || '').replace(/\D/g, '');
    const adr = (e && (e.public_address || e.address)) || '', lm = e && e.landmark;
    const msg = [`Bonjour ${g.full_name || ''},`.trim(), '', `Votre séjour à ${e ? e.name : ''} du ${dfr(r.check_in)} au ${dfr(r.check_out)} est confirmé.`,
      adr ? `Adresse : ${adr}` : '', lm ? `Repère : ${lm}` : '', e && e.checkin_time ? `Arrivée à partir de ${String(e.checkin_time).slice(0, 5)}, départ avant ${String(e.checkout_time || '12:00').slice(0, 5)}.` : '',
      e && e.checkin_instructions ? '\n' + e.checkin_instructions : '', '', 'À bientôt.'].join('\n').replace(/\n{3,}/g, '\n\n');
    window.open('https://wa.me/' + ph + '?text=' + encodeURIComponent(msg), '_blank', 'noopener'); };
}
async function openResaCore(id, refresh, focusCheckout){
  const [{ data: r }, { data: pays }] = await Promise.all([
    sb.from('reservation_balances').select('*').eq('id', id).single(),
    can(['owner','admin','manager','receptionist','accountant']) ? sb.from('cash_movements').select('created_at,kind,method,amount,label,reference').eq('reservation_id', id).order('created_at') : { data: [] }
  ]);
  if (!r) return toast('Réservation introuvable.', true);
  const { data: xs } = await sb.from('extra_sales').select('created_at,label,qty,total').eq('reservation_id', id).eq('status', 'on_note').order('created_at');
  const extrasTot = (xs || []).reduce((a, x) => a + Number(x.total), 0);
  const active = ['pending','confirmed','checked_in'].includes(r.status);
  const { data: gl } = await sb.from('reservations').select('group_id, reservation_groups(name)').eq('id', id).maybeSingle();
  modal(`${gl && gl.group_id ? `<button type="button" id="aGrp" style="display:flex;width:100%;justify-content:space-between;align-items:center;margin-bottom:10px;padding:10px 12px;border-radius:12px;border:1px solid #BFDBFE;background:var(--blue-l);color:var(--green);font-weight:700;text-align:left"><span>Fait partie du groupe « ${esc((gl.reservation_groups || {}).name || '')} »</span><span style="font-weight:600">Voir le groupe →</span></button>` : ''}<div class="row between"><h2 style="font-size:24px">${esc(r.guest_name)}</h2><span class="pill ${RSTCLS[r.status]}">${RSTATUS[r.status]}</span></div>
    <p class="muted" style="margin:4px 0 14px">Chambre ${esc(r.room_number)} · ${dfr(r.check_in)} → ${dfr(r.check_out)} · ${plur(r.nights, 'nuit', 'nuits')} · ${SOURCE[r.source]}${r.notes ? '<br>' + esc(r.notes) : ''}</p>
    <div class="grid" style="grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:14px;text-align:center">
      <div class="card" style="padding:12px"><div class="muted" style="font-size:12px">Total</div><strong>${money(gtot(r))}</strong>${extrasTot ? `<div class="muted" style="font-size:11px">séjour ${money(r.total_amount)} + annexes ${money(extrasTot)}</div>` : ''}</div>
      <div class="card" style="padding:12px"><div class="muted" style="font-size:12px">Payé</div><strong style="color:var(--ok)">${money(r.paid)}</strong></div>
      <div class="card" style="padding:12px"><div class="muted" style="font-size:12px">Solde</div><strong style="color:${r.balance > 0 ? 'var(--amber)' : 'var(--ok)'}">${money(r.balance)}</strong></div>
    </div>
    ${(xs || []).length ? `<div style="font-size:13px;margin-bottom:10px"><div style="font-weight:700;margin-bottom:4px">Sur la note</div>${xs.map(x => `<div class="row between" style="border-bottom:1px solid #F0ECE3;padding:6px 0"><span>${new Date(x.created_at).toLocaleDateString('fr-FR')} · ${x.qty} × ${esc(x.label)}</span><strong>${money(x.total)}</strong></div>`).join('')}</div>` : ''}
    ${(pays || []).length ? `<div style="font-size:13px;margin-bottom:14px">${(xs || []).length ? '<div style="font-weight:700;margin-bottom:4px">Paiements</div>' : ''}${pays.map(p => `<div class="row between" style="border-bottom:1px solid #F0ECE3;padding:6px 0"><span>${new Date(p.created_at).toLocaleDateString('fr-FR')} · ${esc(p.label)} · ${PMETHOD[p.method] || esc(p.method)}${p.reference ? ' · réf. ' + esc(p.reference) : ''}</span><strong>${p.kind === 'refund' ? '−' : ''}${money(p.amount)}</strong></div>`).join('')}</div>` : ''}
    ${NET.cachedAt ? `<div class="banner b-danger" style="margin-bottom:12px"><span>Connexion instable : le solde affiché date du ${new Date(NET.cachedAt).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} et peut avoir changé (paiement en ligne, autre caissier). L’encaissement sera vérifié au retour du réseau.</span></div>` : ''}
    ${active && r.balance > 0 && can(['owner','admin','manager','receptionist','accountant']) ? `<form id="payForm" class="row" style="align-items:flex-end;margin-bottom:14px">
      <div style="flex:1 1 110px"><label for="pAmt">Encaisser (F)</label><input id="pAmt" type="number" min="1" max="${r.balance}" value="${r.balance}" required></div>
      <div style="flex:1 1 130px"><label for="pMeth">Moyen</label><select id="pMeth">${opt(PMETHOD, 'cash')}</select></div>

      <button class="primary">Encaisser</button></form>` : ''}
    <div class="row">
      ${r.status === 'pending' ? `<button class="primary" id="aConfirm">Confirmer la demande</button>` : ''}
      ${['pending','confirmed'].includes(r.status) ? `<button class="${r.status === 'pending' ? '' : 'primary'}" id="aIn">Check-in</button>` : ''}
      ${r.status === 'checked_in' ? `<button class="primary" id="aOut">Check-out</button>` : ''}
      ${r.status !== 'cancelled' ? `<button id="aInv">Facture</button>` : ''}
      ${r.status !== 'cancelled' ? `<button class="ghost" id="aRcWa">Reçu par WhatsApp</button>` : ''}
      ${active ? `<button class="ghost" id="aEdit">Modifier / prolonger</button>` : ''}
      ${['pending','confirmed'].includes(r.status) && r.check_in < today() ? `<button class="ghost" id="aNoShow">Client absent (no-show)</button>` : ''}
      ${['pending','confirmed'].includes(r.status) ? `<button class="ghost" id="aCancel">Annuler la réservation</button>` : ''}
      <button class="ghost" data-close>Fermer</button>
    </div>`);
  const done = (m) => { toast(m); closeModal(); refresh(); };
  const pf = $('payForm'); if (pf) pf.onsubmit = async (e) => { e.preventDefault(); e.submitter.disabled = true;
    // Solde revérifié sur le serveur juste avant d'encaisser : évite de faire payer deux fois
    if (navigator.onLine) { const { data: fr, error: fe } = await sb.from('reservation_balances').select('balance').eq('id', r.id).single();
      if (!fe && fr && +$('pAmt').value > Number(fr.balance)) { e.submitter.disabled = false; toast(Number(fr.balance) > 0 ? `Le solde a changé : il reste ${money(fr.balance)} à payer. Montant corrigé.` : 'Ce séjour est déjà réglé : rien à encaisser.', true); if (Number(fr.balance) > 0) $('pAmt').value = fr.balance; else openResa(id, refresh); return; } }
    const { error } = await sb.from('cash_movements').insert({ establishment_id: r.establishment_id, reservation_id: r.id, kind: 'payment', method: $('pMeth').value, amount: +$('pAmt').value, label: r.status === 'checked_in' ? 'Paiement séjour' : 'Acompte', reference: null });
    if (error) { e.submitter.disabled = false; if (/caisse ouverte/i.test(error.message || '')) return askOpenCash(() => openResa(id, refresh), 'La caisse du jour n’est pas encore ouverte. Ouvrez-la, puis enregistrez de nouveau le paiement.'); return toast(errMsg(error), true); } toast('Paiement enregistré.'); openResa(id, refresh); };
  const a = (x, fn) => { const b = $(x); if (b) b.onclick = fn; };
  a('aConfirm', async () => { const { error } = await sb.from('reservations').update({ status: 'confirmed' }).eq('id', r.id); if (error) return toast(errMsg(error), true); done('Réservation confirmée. Prévenez le client par téléphone ou WhatsApp.'); });
  a('aIn', async () => { const { error, queued } = await runOrQueue({ kind: 'rpc', fn: 'check_in_reservation', args: { p_reservation: r.id } }, `Arrivée · ${r.guest_name} · ch. ${r.room_number}`); if (error) return toast(errMsg(error), true); closeModal(); if (queued) return toast('Hors connexion : arrivée enregistrée, envoyée au retour du réseau.'); afterCheckIn(r.id, refresh); });
  a('aOut', async () => { if (r.balance > 0 && !$('aOut').dataset.confirm) { $('aOut').dataset.confirm = 1; $('aOut').textContent = `Solde ${money(r.balance)} impayé — confirmer le départ`; return; }
    const doOut = async () => { const { error, queued } = await runOrQueue({ kind: 'rpc', fn: 'check_out_reservation', args: { p_reservation: r.id } }, `Départ · ${r.guest_name} · ch. ${r.room_number}`); if (error) return toast(errMsg(error), true); closeModal(); if (queued) return toast('Hors connexion : départ enregistré, envoyé au retour du réseau.'); afterCheckOut(r, refresh); };
    if (navigator.onLine && !$('aOut').dataset.mb) { const { data: mb } = await sb.from('extra_items').select('id,label,price,minibar_qty,photo_url,promo_price,promo_from,promo_to,happy_price,happy_start,happy_end,stock').eq('establishment_id', r.establishment_id || S.est).eq('in_minibar', true).eq('is_active', true).order('label');
      if ((mb || []).length) return openMinibar(r, mb, doOut); }
    doOut(); });
  a('aRcWa', () => sendReceiptWA(r));
  { const gb = $('aGrp'); if (gb) gb.onclick = () => openGroup(gl.group_id, refresh); }
  a('aInv', async () => { const { data, error } = await sb.rpc('issue_guest_invoice', { p_reservation: r.id }); if (error) return toast(errMsg(error), true); const { data: inv } = await sb.from('guest_invoices').select('*').eq('id', data).single(); printGuestInvoice(inv); });
  a('aEdit', () => openResaForm(r, refresh));
  a('aNoShow', async () => { if (!$('aNoShow').dataset.confirm) { $('aNoShow').dataset.confirm = 1; $('aNoShow').textContent = 'Confirmer : client non venu'; return; }
    const { error } = await sb.from('reservations').update({ status: 'no_show' }).eq('id', r.id); if (error) return toast(errMsg(error), true); done('Réservation marquée « non présentée ». La chambre est libérée.'); });
  a('aCancel', async () => { if (!$('aCancel').dataset.confirm) { $('aCancel').dataset.confirm = 1; $('aCancel').textContent = 'Confirmer l’annulation'; return; }
    const { error } = await sb.from('reservations').update({ status: 'cancelled' }).eq('id', r.id); if (error) return toast(errMsg(error), true); done('Réservation annulée.'); });
  if (focusCheckout && $('aOut')) $('aOut').focus();
}
function amountWords(n){
  n = Math.round(Math.abs(Number(n) || 0));
  const U = ['zéro','un','deux','trois','quatre','cinq','six','sept','huit','neuf','dix','onze','douze','treize','quatorze','quinze','seize','dix-sept','dix-huit','dix-neuf'];
  const T = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt'];
  const lt100 = (x) => { if (x < 20) return U[x]; const t = Math.floor(x / 10), u = x % 10;
    if (t === 7 || t === 9) return T[t] + (t === 7 && u === 1 ? '-et-' : '-') + U[10 + u];
    if (t === 8) return u ? 'quatre-vingt-' + U[u] : 'quatre-vingts';
    return T[t] + (u === 1 ? '-et-un' : u ? '-' + U[u] : ''); };
  const lt1000 = (x, last) => { const c = Math.floor(x / 100), r = x % 100; let w = '';
    if (c) w = (c > 1 ? U[c] + ' cent' + (r === 0 && last ? 's' : '') : 'cent');
    if (r) w += (w ? ' ' : '') + lt100(r); return w; };
  if (n === 0) return 'zéro';
  const parts = []; const b = Math.floor(n / 1e9), m = Math.floor(n / 1e6) % 1000, k = Math.floor(n / 1000) % 1000, r = n % 1000;
  if (b) parts.push(lt1000(b, true) + ' milliard' + (b > 1 ? 's' : ''));
  if (m) parts.push(lt1000(m, true) + ' million' + (m > 1 ? 's' : ''));
  if (k) parts.push(k === 1 ? 'mille' : lt1000(k, false) + ' mille');
  if (r) parts.push(lt1000(r, true));
  return parts.join(' ');
}
async function printGuestInvoice(i, fmt){
  if (!i) return;
  if (!fmt) { let last = 'a4'; try { last = localStorage.getItem('hh_inv_fmt') || 'a4'; } catch (_) {}
    modal(`<h2 style="font-size:22px;margin:0 0 12px">Format de la facture</h2>
      <div class="row" style="gap:10px"><button type="button" class="${last === 'a4' ? 'primary' : 'ghost'}" id="ifA4" style="flex:1;min-height:64px">A4<br><span style="font-size:12px;font-weight:500">Entreprises, comptabilité</span></button>
      <button type="button" class="${last === 'ticket' ? 'primary' : 'ghost'}" id="ifTk" style="flex:1;min-height:64px">Ticket 80 mm<br><span style="font-size:12px;font-weight:500">Imprimante de la réception</span></button></div>`);
    const go2 = (f) => { try { localStorage.setItem('hh_inv_fmt', f); } catch (_) {} closeModal(); printGuestInvoice(i, f); };
    $('ifA4').onclick = () => go2('a4'); $('ifTk').onclick = () => go2('ticket'); return; }
  const est = S.ests.find(e => e.id === i.establishment_id) || {}, r = rcpt(est);
  const w = openDocWin(); if (!w) return toast("Autorisez l'ouverture de fenêtres pour imprimer.", true);
  let res = null; if (i.reservation_id) { const q = await sb.from('reservation_balances').select('room_number,check_in,check_out,nights,adults,guest_phone').eq('id', i.reservation_id).maybeSingle(); res = q.data; }
  const name = r.title || est.name || 'Hôtel', logoUrl = r.show_logo !== false && est.public_logo_url;
  const ini = name.split(/\s+/).filter(x => x.length > 2 || /^[A-Z]/.test(x)).slice(0, 2).map(x => x[0].toUpperCase()).join('') || 'H';
  const addr = r.address ?? [est.address, est.city].filter(Boolean).join(', '), tel = r.phone ?? (est.phone || est.public_phone || '');
  const d = (x) => new Date(x + 'T00:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const issued = new Date(i.issued_at).toLocaleDateString('fr-FR', { dateStyle: 'long' });
  const due = Number(i.balance) > 0, lines = i.lines || [];
  const color = r.color || '#0F2A44';
  if (fmt === 'ticket') {
    w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Facture ${esc(i.number)}</title><style>body{font:13px/1.45 ui-monospace,Menlo,monospace;color:#000;max-width:80mm;margin:20px auto;padding:0 10px}.c{text-align:center}.hr{border-top:1px dashed #000;margin:8px 0}.l{display:flex;justify-content:space-between;gap:8px}h1{font:800 15px Inter,system-ui,sans-serif;margin:4px 0 0}${printCss('ticket')}</style></head><body>
      <div class="c">${logoUrl ? `<img src="${esc(est.public_logo_url)}" alt="" style="max-height:52px;max-width:60%;object-fit:contain">` : `<div style="display:inline-grid;place-items:center;width:40px;height:40px;border-radius:10px;background:#000;color:#fff;font:800 16px Inter,sans-serif">${esc(ini)}</div>`}
      <h1>${esc(name.toUpperCase())}</h1>${addr ? `<div>${esc(addr)}</div>` : ''}${tel ? `<div>${esc(tel)}</div>` : ''}${r.tax_id ? `<div>${esc(r.tax_id)}</div>` : ''}</div>
      <div class="hr"></div><div>FACTURE ${esc(i.number)}</div><div>${new Date(i.issued_at).toLocaleDateString('fr-FR')}${res ? ' · Ch. ' + esc(res.room_number) : ''}</div><div>Client : ${esc(i.guest_name)}</div>${res ? `<div>Séjour : ${new Date(res.check_in + 'T00:00:00').toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })} → ${new Date(res.check_out + 'T00:00:00').toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })} (${res.nights} n.)</div>` : ''}
      <div class="hr"></div>${lines.map(l => `<div>${esc(l.label)}</div><div class="l"><span>${l.qty} × ${money(l.unit)}</span><span>${money(l.amount)}</span></div>`).join('')}
      <div class="hr"></div><div class="l"><span>TOTAL</span><b>${money(i.total)}</b></div><div class="l"><span>RÉGLÉ</span><span>${money(i.paid)}</span></div><div class="l" style="font-size:15px"><b>${due ? 'RESTE' : 'SOLDÉE'}</b><b>${due ? money(i.balance) : ''}</b></div>
      <div class="hr"></div>${r.footer ? `<div class="c" style="white-space:pre-line">${esc(r.footer)}</div>` : '<div class="c">Merci et à bientôt</div>'}
      <script>window.onload=()=>window.print()<\/script></body></html>`);
    w.document.close(); return;
  }
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Facture ${esc(i.number)}</title><style>
    *{box-sizing:border-box}body{margin:0;font:14px/1.45 Inter,system-ui,-apple-system,sans-serif;color:#17212B;background:#fff}
    .pg{max-width:794px;min-height:1080px;margin:0 auto;padding:48px 56px;display:flex;flex-direction:column}
    .top{display:flex;justify-content:space-between;align-items:flex-start;gap:20px;border-bottom:2px solid ${color};padding-bottom:20px}
    .br{display:flex;gap:14px;align-items:center}.lg{width:60px;height:60px;border-radius:14px;background:${color};color:#fff;display:grid;place-items:center;font-weight:800;font-size:22px;flex:none}.lg img{width:60px;height:60px;object-fit:contain}
    .hn{font-size:22px;font-weight:800}.m{font-size:12.5px;color:#5B6B7A}.kind{font-size:30px;font-weight:800;letter-spacing:.04em;color:${color};text-align:right}
    .boxes{display:flex;gap:20px;margin:24px 0}.bx{flex:1;background:#F4F7FA;border-radius:10px;padding:14px 16px}.lbl{font-size:11px;font-weight:700;letter-spacing:.1em;color:#5B6B7A}
    table{width:100%;border-collapse:collapse}thead tr{background:${color};color:#fff}th{padding:10px 12px;text-align:left;font-size:13px}td{padding:10px 12px}tbody tr:nth-child(even){background:#F8FAFC}.r{text-align:right}.c{text-align:center}
    .tot{display:flex;justify-content:flex-end;margin-top:16px}.tot tr{background:none!important}.tot table{width:300px}.tot td{padding:6px 0}.tot .g td{border-top:2px solid ${color};padding-top:10px;font-weight:800;font-size:16px}
    .ft{margin-top:auto;display:flex;justify-content:space-between;align-items:flex-end;border-top:1px solid #D8E3EC;padding-top:14px;font-size:11.5px;color:#5B6B7A;gap:20px}
    .sig{text-align:center}.sig div{width:160px;height:56px;border-bottom:1px solid #9AAAB8;margin-bottom:4px}
    .st{display:inline-block;margin-top:6px;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:700}
    @page{size:A4;margin:0}@media print{.pg{min-height:100vh}}</style></head><body><div class="pg">
    <div class="top"><div class="br"><div class="lg">${logoUrl ? `<img src="${esc(est.public_logo_url)}" alt="">` : esc(ini)}</div><div><div class="hn">${esc(name)}</div>${addr ? `<div class="m">${esc(addr)}</div>` : ''}<div class="m">${[tel, r.email].filter(Boolean).map(esc).join(' · ')}</div></div></div>
      <div><div class="kind">FACTURE</div><div class="m" style="text-align:right">N° ${esc(i.number)}<br>Émise le ${issued}</div></div></div>
    <div class="boxes"><div class="bx"><div class="lbl">FACTURÉ À</div><div style="font-weight:700;margin-top:4px">${esc(i.guest_name)}</div>${res && res.guest_phone ? `<div class="m">${esc(res.guest_phone)}</div>` : ''}</div>
      <div class="bx"><div class="lbl">SÉJOUR</div>${res ? `<div style="font-weight:700;margin-top:4px">Du ${d(res.check_in)} au ${d(res.check_out)}</div><div class="m">Chambre ${esc(res.room_number)} · ${plur(res.nights, 'nuit', 'nuits')}${res.adults ? ' · ' + plur(res.adults, 'adulte', 'adultes') : ''}</div>` : '<div class="m" style="margin-top:4px">—</div>'}
        <span class="st" style="background:${due ? '#FDECEC;color:#B42318' : '#E7F6EC;color:#1B7A3D'}">${due ? 'Reste à payer' : 'Réglée'}</span></div></div>
    <table><thead><tr><th>Désignation</th><th class="c">Qté</th><th class="r">Prix unitaire</th><th class="r">Montant</th></tr></thead><tbody>
    ${lines.map(l => `<tr><td>${esc(l.label)}</td><td class="c">${l.qty}</td><td class="r">${money(l.unit)}</td><td class="r">${money(l.amount)}</td></tr>`).join('')}</tbody></table>
    <div class="tot"><table><tr><td>Total</td><td class="r" style="font-weight:700">${money(i.total)}</td></tr><tr><td>Déjà réglé</td><td class="r">− ${money(i.paid)}</td></tr><tr class="g"><td>Reste à payer</td><td class="r" style="color:${color}">${money(i.balance)}</td></tr></table></div>
    <p style="margin-top:20px;font-size:13px;color:#4A5A68">Arrêtée la présente facture à la somme de <b>${amountWords(i.total)} francs CFA</b>.</p>
    ${r.footer ? `<p class="m" style="white-space:pre-line">${esc(r.footer)}</p>` : ''}
    <div class="ft"><div>${r.tax_id ? esc(r.tax_id) + '<br>' : ''}Montants en francs CFA (XOF)</div><div class="sig"><div></div>Cachet et signature</div></div>
  </div><script>window.onload=()=>window.print()<\/script></body></html>`);
  w.document.close();
}
