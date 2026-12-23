// Nuittea Manager : partie « salles », chargée à la demande par index.html (voir mod()).
const VKIND = { conference: 'Salle de conférence', fete: 'Salle de fête', reunion: 'Salle de réunion', terrasse: 'Terrasse', jardin: 'Jardin', autre: 'Autre espace' };
const EKIND = { seminaire: 'Séminaire', reunion: 'Réunion', conference: 'Conférence', formation: 'Formation', mariage: 'Mariage', anniversaire: 'Anniversaire', bapteme: 'Baptême', funerailles: 'Funérailles', soiree: 'Soirée', autre: 'Autre' };
const ESTAT = { request: ['Demande Nuittea', 'var(--blue-l)', 'var(--green)'], option: ['Option', 'var(--amber-l)', 'var(--amber)'], confirmed: ['Confirmé', 'var(--blue-l)', 'var(--green)'], in_progress: ['En cours', 'var(--ok-l)', 'var(--ok)'], done: ['Terminé', 'var(--blue-l)', 'var(--green)'], cancelled: ['Annulé', 'var(--red-l)', 'var(--red)'] };
const LAYOUTS = { theatre: 'Théâtre', classe: 'Classe', banquet: 'Banquet', cocktail: 'Cocktail', u: 'En U' };
const RMODE = { hour: 'À l’heure', half: 'Demi-journée', day: 'Journée', evening: 'Soirée', custom: 'Prix libre' };
const VAMEN = { projecteur: 'Vidéoprojecteur', ecran: 'Écran', sono: 'Sonorisation', micro: 'Micros', clim: 'Climatisation', wifi: 'Wi-Fi', scene: 'Scène', groupe: 'Groupe électrogène', parking: 'Parking', cuisine: 'Cuisine traiteur', tables: 'Tables et chaises', paperboard: 'Paperboard' };
const SUNIT = { personne: 'par personne', forfait: 'forfait', heure: 'par heure', unite: 'par unité' };
const epill = (s) => { const c = ESTAT[s] || [s, 'var(--blue-l)', 'var(--green)']; return `<span class="pill" style="background:${c[1]};color:${c[2]}">${c[0]}</span>`; };
const dlong = (d) => new Date(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const venueMgr = () => can(['owner', 'admin', 'manager']);
async function renderSalles(){
  const el = $('v-salles'); keepOrSkel(el); if (!S.est) await loadEst();
  const st = S._sl || (S._sl = { tab: 'agenda', f: 'actifs' });
  const now = new Date(), from = new Date(now.getTime() - 864e5 * 30).toISOString();
  const [{ data: V }, { data: SV }, { data: EV }] = await Promise.all([
    sb.from('venues').select('*').eq('establishment_id', S.est).order('sort_order').order('name'),
    sb.from('venue_services').select('*').eq('establishment_id', S.est).order('name'),
    sb.from('venue_event_balances').select('*').eq('establishment_id', S.est).gte('ends_at', from).order('starts_at').limit(500)]);
  if (S.view !== 'salles') return;
  S._venues = V || []; S._vservices = SV || []; S._vevents = EV || [];
  const E = S._vevents, act = E.filter(e => ['option', 'confirmed', 'in_progress'].includes(e.status));
  const reqs = E.filter(e => e.status === 'request');
  const up = act.filter(e => new Date(e.ends_at) >= now);
  const month = E.filter(e => ['confirmed', 'in_progress', 'done'].includes(e.status) && new Date(e.starts_at).getMonth() === now.getMonth() && new Date(e.starts_at).getFullYear() === now.getFullYear());
  const TABS = [['agenda', `Agenda${reqs.length ? ' · ' + reqs.length + ' demande(s)' : ''}`], ['evenements', 'Tous les événements'], ['salles', `Salles · ${S._venues.length}`], ['prestations', 'Prestations']];
  let body = '';
  const evRow = (e) => `<div class="row" style="padding:10px 0;border-bottom:1px dashed var(--line);flex-wrap:nowrap;gap:10px;cursor:pointer" data-ev="${e.id}">
      <div style="width:64px;flex:none;text-align:center"><div style="font-weight:800;font-size:18px">${hhmm(e.starts_at)}</div><div class="muted" style="font-size:12px">${hhmm(e.ends_at)}</div></div>
      <div style="flex:1;min-width:0"><div style="font-weight:700">${esc(e.title)} ${epill(e.status)}</div><div class="muted" style="font-size:13px">${esc(e.venue_name)} · ${esc(EKIND[e.kind] || e.kind)}${e.attendees ? ' · ' + e.attendees + ' pers.' : ''} · ${esc(e.client_name)}${e.option_until && e.status === 'option' ? ' · option jusqu’au ' + dfr(e.option_until) : ''}</div></div>
      <div style="text-align:right;white-space:nowrap"><div style="font-weight:700">${money(e.total_amount)}</div>${Number(e.total_amount) - Number(e.paid) > 0 ? `<div style="font-size:12px;color:var(--red)">reste ${money(Number(e.total_amount) - Number(e.paid))}</div>` : '<div class="muted" style="font-size:12px">réglé</div>'}</div></div>`;
  if (!S._venues.length && st.tab !== 'salles') st.tab = 'salles';
  if (st.tab === 'agenda') {
    const byDay = {}; up.forEach(e => { const k = new Date(e.starts_at).toDateString(); (byDay[k] = byDay[k] || []).push(e); });
    body = `${reqs.length ? `<div class="card" style="margin-bottom:14px;border-color:var(--green)"><h3 style="font-size:17px;margin-bottom:6px">Demandes de devis Nuittea.com</h3>${reqs.map(evRow).join('')}<p class="muted" style="font-size:12px;margin:8px 0 0">Ouvrez une demande pour la transformer en option ou en événement confirmé, ou la refuser.</p></div>` : ''}
      <div class="card">${Object.keys(byDay).length ? Object.entries(byDay).map(([k, l]) => `<h3 style="font-size:16px;margin:10px 0 2px;text-transform:capitalize">${dlong(l[0].starts_at)}</h3>${l.map(evRow).join('')}`).join('') : '<p class="muted" style="margin:0">Aucun événement à venir.</p>'}</div>`;
  } else if (st.tab === 'evenements') {
    const F = { actifs: e => ['option', 'confirmed', 'in_progress', 'request'].includes(e.status), passes: e => e.status === 'done', annules: e => e.status === 'cancelled', impayes: e => e.status !== 'cancelled' && Number(e.total_amount) > Number(e.paid) };
    const L = E.filter(F[st.f]).slice().sort((a, b) => st.f === 'passes' ? new Date(b.starts_at) - new Date(a.starts_at) : new Date(a.starts_at) - new Date(b.starts_at));
    body = `<div class="row" style="gap:6px;margin-bottom:10px;flex-wrap:wrap">${[['actifs', 'En cours et à venir'], ['impayes', 'Soldes dus'], ['passes', 'Terminés'], ['annules', 'Annulés']].map(([k, l]) => `<button type="button" class="small ${st.f === k ? 'primary' : 'ghost'}" data-slf="${k}">${l} · ${E.filter(F[k]).length}</button>`).join('')}</div>
      <div class="card">${L.length ? L.map(e => `<div class="muted" style="font-size:12px;margin-top:8px;text-transform:capitalize">${dlong(e.starts_at)}</div>${evRow(e)}`).join('') : '<p class="muted" style="margin:0">Aucun événement.</p>'}</div>`;
  } else if (st.tab === 'salles') {
    body = `${venueMgr() ? '<div class="row" style="justify-content:flex-end;margin-bottom:10px"><button class="primary" id="vNew">Ajouter une salle</button></div>' : ''}
      ${S._venues.length ? `<div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px">${S._venues.map(v => `<div class="card" style="padding:0;overflow:hidden;${v.is_active ? '' : 'opacity:.6'}">
        ${(v.photos || [])[0] ? `<img src="${esc(v.photos[0])}" alt="" style="width:100%;height:140px;object-fit:cover" loading="lazy">` : '<div style="height:80px;background:var(--line)"></div>'}
        <div style="padding:12px"><div class="row between"><strong>${esc(v.name)}</strong>${v.public_listed && !masque('salles_web') ? '<span class="pill" style="background:var(--ok-l);color:var(--ok)">Sur Nuittea</span>' : ''}</div>
        <div class="muted" style="font-size:13px">${esc(VKIND[v.kind])}${(v.capacity || {}).theatre || (v.capacity || {}).banquet ? ' · jusqu’à ' + Math.max(...Object.values(v.capacity || {}).map(Number).filter(Boolean)) + ' pers.' : ''}${v.area_m2 ? ' · ' + v.area_m2 + ' m²' : ''}</div>
        <div style="font-size:13px;margin-top:6px">${[['rate_hour', 'heure'], ['half', ''], ['rate_half', 'demi-journée'], ['rate_day', 'journée'], ['rate_evening', 'soirée']].filter(([k]) => v[k] != null && k.startsWith('rate')).map(([k, l]) => `${money(v[k])} / ${l}`).join(' · ') || '<span class="muted">Tarifs à définir</span>'}</div>
        <div class="row" style="gap:6px;margin-top:10px"><button class="small primary" data-vbook="${v.id}">Réserver</button>${venueMgr() ? `<button class="small ghost" data-vedit="${v.id}">Modifier</button>` : ''}</div></div></div>`).join('')}</div>`
        : `<div class="card" style="text-align:center;padding:30px"><h3 style="font-size:20px">Louez vos salles</h3><p class="muted">Conférences, séminaires, mariages, anniversaires : ajoutez vos salles, leurs capacités et leurs tarifs, puis gérez les réservations, devis, acomptes et prestations au même endroit.</p>${venueMgr() ? '<button class="primary" id="vNew2">Ajouter ma première salle</button>' : '<p class="muted">Demandez au gérant d’ajouter les salles.</p>'}</div>`}`;
  } else {
    body = `${venueMgr() ? '<div class="row" style="justify-content:flex-end;margin-bottom:10px"><button class="primary" id="svNew">Ajouter une prestation</button></div>' : ''}
      <div class="card">${S._vservices.length ? `<div class="tablewrap"><table class="table"><thead><tr><th>Prestation</th><th>Unité</th><th style="text-align:right">Prix</th><th></th></tr></thead><tbody>${S._vservices.map(x => `<tr style="${x.is_active ? '' : 'opacity:.55'}"><td><strong>${esc(x.name)}</strong></td><td>${SUNIT[x.unit]}</td><td style="text-align:right">${money(x.price)}</td><td style="text-align:right">${venueMgr() ? `<button class="small ghost" data-svedit="${x.id}">Modifier</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`
        : '<p class="muted" style="margin:0">Ajoutez vos prestations : pause-café, déjeuner, buffet, boissons, décoration, sonorisation, DJ, sécurité…</p>'}</div>`;
  }
  const kp = (l, v) => `<div class="card" style="padding:12px"><div class="muted" style="font-size:12px">${l}</div><div style="font-weight:800;font-size:20px">${v}</div></div>`;
  el.innerHTML = head('Salles et événements', S._venues.length ? '<button class="primary" id="evNew">Nouvel événement</button>' : '') +
    `<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:12px">${kp('Événements à venir', up.length)}${masque('salles_web') && !reqs.length ? '' : kp('Demandes Nuittea', reqs.length)}${kp('Chiffre du mois', money(month.reduce((a, e) => a + Number(e.total_amount), 0)))}${kp('Soldes dus', money(E.filter(e => e.status !== 'cancelled').reduce((a, e) => a + Math.max(Number(e.total_amount) - Number(e.paid), 0), 0)))}</div>
    <div class="row ny-tabs" role="tablist" aria-label="Salles">${TABS.map(([k, l]) => `<button type="button" role="tab" aria-selected="${st.tab === k}" class="${st.tab === k ? 'on' : ''}" data-sltab="${k}">${l}</button>`).join('')}</div>` + body;
  el.querySelectorAll('[data-sltab]').forEach(b => b.onclick = () => { st.tab = b.dataset.sltab; renderSalles(); });
  el.querySelectorAll('[data-slf]').forEach(b => b.onclick = () => { st.f = b.dataset.slf; renderSalles(); });
  el.querySelectorAll('[data-ev]').forEach(b => b.onclick = () => openEvent(b.dataset.ev));
  el.querySelectorAll('[data-vbook]').forEach(b => b.onclick = () => openEventForm({ venue_id: b.dataset.vbook }));
  el.querySelectorAll('[data-vedit]').forEach(b => b.onclick = () => openVenueForm(S._venues.find(v => v.id === b.dataset.vedit)));
  el.querySelectorAll('[data-svedit]').forEach(b => b.onclick = () => openServiceForm(S._vservices.find(v => v.id === b.dataset.svedit)));
  [['vNew', () => openVenueForm({})], ['vNew2', () => openVenueForm({})], ['svNew', () => openServiceForm({})], ['evNew', () => openEventForm({})]].forEach(([id, fn]) => { const b = $(id); if (b) b.onclick = fn; });
}
const VTPL = {
  reunion: { label: 'Salle de réunion (10 à 20 personnes)', kind: 'reunion', capacity: { classe: 12, u: 14, theatre: 20 }, area_m2: 40, setup_minutes: 30, amenities: ['ecran', 'wifi', 'clim', 'paperboard', 'tables'] },
  conference: { label: 'Salle de conférence / séminaire (50 à 150 personnes)', kind: 'conference', capacity: { theatre: 150, classe: 80, u: 40, banquet: 100 }, area_m2: 150, setup_minutes: 60, amenities: ['projecteur', 'ecran', 'sono', 'micro', 'wifi', 'clim', 'tables', 'paperboard'] },
  fete: { label: 'Salle de fête / réception (100 à 300 personnes)', kind: 'fete', capacity: { banquet: 200, cocktail: 300, theatre: 250 }, area_m2: 300, setup_minutes: 90, amenities: ['sono', 'scene', 'groupe', 'clim', 'tables'] },
  jardin: { label: 'Jardin / terrasse', kind: 'jardin', capacity: { cocktail: 200, banquet: 120 }, area_m2: 400, setup_minutes: 60, amenities: ['sono', 'parking', 'tables'] },
  vide: { label: 'Vide (je remplis moi-même)' } };
const NUM_OPTS = { cap: [10, 20, 30, 50, 80, 100, 150, 200, 300, 500], area: [20, 40, 60, 100, 150, 200, 300, 500, 1000], rate: [10000, 25000, 50000, 75000, 100000, 150000, 200000, 300000, 500000], setup: [[0, 'Aucune'], [30, '30 min'], [60, '1 h'], [90, '1 h 30'], [120, '2 h'], [180, '3 h']], we: [0, 10, 20, 30, 50] };
function dropNum(id, opts, val, fmt, emptyLabel){
  const has = val == null || val === '' || opts.map(o => Array.isArray(o) ? o[0] : o).includes(Number(val));
  return `<span class="dn"><select data-dn="${id}">${emptyLabel ? `<option value="">${emptyLabel}</option>` : ''}${opts.map(o => { const [v, l] = Array.isArray(o) ? o : [o, fmt(o)]; return `<option value="${v}" ${val != null && val !== '' && Number(val) === v ? 'selected' : ''}>${l}</option>`; }).join('')}<option value="autre" ${!has ? 'selected' : ''}>Autre…</option></select><input id="${id}" inputmode="numeric" value="${val ?? ''}" style="margin-top:6px;${has ? 'display:none' : ''}" placeholder="Saisir"></span>`;
}
function bindDropNum(root){ root.querySelectorAll('[data-dn]').forEach(sel => { const inp = root.querySelector('#' + sel.dataset.dn); sel.onchange = () => { if (sel.value === 'autre') { inp.style.display = ''; inp.value = ''; inp.focus(); } else { inp.style.display = 'none'; inp.value = sel.value; } }; }); }
function openVenueForm(v){
  const isNew = !v.id; let st = { step: isNew ? 0 : 1, d: { kind: 'conference', capacity: {}, amenities: [], setup_minutes: 60, weekend_pct: 0, is_active: true, public_listed: false, photos: [], ...v } };
  const hotel = ((S.ests || []).find(x => x.id === S.est) || {}).name || '';
  const NAMES = [`Salle de conférence ${hotel}`, `Salle de réunion ${hotel}`, `Salle de fête ${hotel}`, `Grande salle de réception ${hotel}`, `Jardin ${hotel}`, `Terrasse ${hotel}`, 'Salle Ivoire', 'Salle Lagune', 'Salle Baobab', 'Salle Émeraude'].map(x => x.trim());
  const collect = () => { const D = st.d, q = (id) => $(id), num = (id) => { const e = q(id); if (!e) return undefined; const x = String(e.value).replace(/[^0-9]/g, ''); return x === '' ? null : Number(x); };
    if (q('vN')) D.name = q('vN').value.trim(); if (q('vK')) D.kind = q('vK').value;
    if (q('vA')) D.area_m2 = num('vA'); if (q('vSu')) D.setup_minutes = num('vSu') ?? 0;
    if (document.querySelector('[data-cap-in]')) { D.capacity = {}; document.querySelectorAll('[data-cap-in]').forEach(i => { const x = Number(String(i.value).replace(/[^0-9]/g, '')); if (x > 0) D.capacity[i.dataset.capIn] = x; }); }
    [['vR1', 'rate_hour'], ['vR2', 'rate_half'], ['vR3', 'rate_day'], ['vR4', 'rate_evening']].forEach(([id, k]) => { const x = num(id); if (x !== undefined) D[k] = x; });
    if (q('vW')) D.weekend_pct = num('vW') || 0;
    if (document.querySelector('[data-am]')) D.amenities = [...document.querySelectorAll('[data-am]:checked')].map(i => i.dataset.am);
    if (q('vD')) D.description = q('vD').value.trim() || null; if (q('vPub')) D.public_listed = q('vPub').checked; if (q('vAct')) D.is_active = q('vAct').checked; };
  const STEPS = ['Modèle', 'Type et capacité', 'Tarifs', 'Équipements et photos'];
  const draw = () => { const D = st.d;
    let body = '';
    if (st.step === 0) body = `<p class="muted" style="margin:0 0 10px">Choisissez un modèle : le formulaire est prérempli, vous ajustez ensuite.</p><div style="display:grid;gap:8px">${Object.entries(VTPL).map(([k, t]) => `<button type="button" class="ghost" data-tpl="${k}" style="text-align:left;min-height:52px">${t.label}${t.capacity ? `<br><small class="muted">${Object.entries(t.capacity).map(([l, n]) => LAYOUTS[l] + ' ' + n).join(' · ')}</small>` : ''}</button>`).join('')}</div>`;
    if (st.step === 1) body = `<div class="grid g2" style="gap:10px">
      <label style="grid-column:1/-1">Nom<input id="vN" list="vNl" required maxlength="80" value="${esc(D.name || '')}" placeholder="Choisissez ou saisissez"><datalist id="vNl">${NAMES.map(n => `<option value="${esc(n)}">`).join('')}</datalist></label>
      <label>Type<select id="vK">${Object.entries(VKIND).map(([k, l]) => `<option value="${k}" ${D.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Surface${dropNum('vA', NUM_OPTS.area, D.area_m2, n => n + ' m²', 'Non précisée')}</label>
      <fieldset style="grid-column:1/-1;border:1px solid var(--line);border-radius:12px;padding:10px"><legend style="font-weight:700;padding:0 6px">Capacité selon la disposition</legend>
        <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px">${Object.entries(LAYOUTS).map(([k, l]) => `<label style="font-size:13px">${l}${dropNum('cap_' + k, NUM_OPTS.cap, D.capacity[k], n => n + ' pers.', 'Non adaptée').replace('id="cap_' + k + '"', 'id="cap_' + k + '" data-cap-in="' + k + '"')}</label>`).join('')}</div></fieldset>
      <label style="grid-column:1/-1">Mise en place et rangement (avant et après chaque événement)<select id="vSu">${NUM_OPTS.setup.map(([n, l]) => `<option value="${n}" ${Number(D.setup_minutes) === n ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>`;
    if (st.step === 2) body = `<p class="muted" style="margin:0 0 10px">Ne remplissez que les tarifs que vous pratiquez.</p><div class="grid g2" style="gap:10px">
      ${[['vR1', 'rate_hour', 'À l’heure'], ['vR2', 'rate_half', 'Demi-journée'], ['vR3', 'rate_day', 'Journée'], ['vR4', 'rate_evening', 'Soirée / événement']].map(([id, k, l]) => `<label>${l}${dropNum(id, NUM_OPTS.rate, D[k], n => money(n), 'Non proposé')}</label>`).join('')}
      <label>Majoration le week-end<select id="vW">${NUM_OPTS.we.map(n => `<option value="${n}" ${Number(D.weekend_pct) === n ? 'selected' : ''}>${n ? '+ ' + n + ' %' : 'Aucune'}</option>`).join('')}</select></label></div>`;
    if (st.step === 3) body = `<fieldset style="border:1px solid var(--line);border-radius:12px;padding:10px"><legend style="font-weight:700;padding:0 6px">Équipements</legend>
        <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:6px">${Object.entries(VAMEN).map(([k, l]) => `<label class="row" style="gap:6px;flex-wrap:nowrap;font-weight:500"><input type="checkbox" data-am="${k}" ${(D.amenities || []).includes(k) ? 'checked' : ''} style="width:18px;min-height:18px"> ${l}</label>`).join('')}</div></fieldset>
      <label style="display:block;margin-top:10px">Description<textarea id="vD" rows="3" maxlength="1500" placeholder="ex. Salle climatisée idéale pour séminaires, avec pause-café et déjeuner sur demande.">${esc(D.description || '')}</textarea></label>
      <div style="margin-top:10px"><div style="font-weight:700;margin-bottom:6px">Photos (10 maximum)</div><div id="vPh" class="row" style="gap:8px;flex-wrap:wrap"></div><input type="file" id="vPf" accept="image/jpeg,image/png,image/webp" multiple style="margin-top:8px"></div>
      ${masque('salles_web') ? '' : `<label class="row" style="gap:8px;flex-wrap:nowrap;font-weight:600;margin-top:10px"><input type="checkbox" id="vPub" ${D.public_listed ? 'checked' : ''} style="width:20px;min-height:20px"> Proposer cette salle sur Nuittea.com (demandes de devis en ligne)</label>`}
      <label class="row" style="gap:8px;flex-wrap:nowrap;font-weight:600"><input type="checkbox" id="vAct" ${D.is_active !== false ? 'checked' : ''} style="width:20px;min-height:20px"> Salle active</label>
      <div class="card" style="margin-top:10px;padding:10px;font-size:13px"><strong>Récapitulatif :</strong> ${esc(D.name || 'Sans nom')} · ${esc(VKIND[D.kind] || '')}${Object.keys(D.capacity || {}).length ? ' · ' + Object.entries(D.capacity).map(([l, n]) => LAYOUTS[l] + ' ' + n).join(', ') : ''}${[['rate_hour', '/h'], ['rate_half', '/demi-j.'], ['rate_day', '/jour'], ['rate_evening', '/soirée']].filter(([k]) => D[k]).map(([k, u]) => ' · ' + money(D[k]) + u).join('')}</div>`;
    modal(`<h2 style="font-size:22px;margin-bottom:6px">${isNew ? 'Nouvelle salle' : 'Modifier la salle'}</h2>
      <div class="row" style="gap:6px;margin-bottom:12px;flex-wrap:wrap">${STEPS.map((l, i) => (i === 0 && !isNew) ? '' : `<span class="pill" style="background:${i === st.step ? 'var(--ink)' : 'var(--line)'};color:${i === st.step ? 'var(--card)' : 'var(--ink)'}">${isNew ? i + 1 : i}. ${l}</span>`).join('')}</div>
      <form id="vF">${body}<div class="row" style="justify-content:space-between;gap:8px;margin-top:14px"><button type="button" class="ghost" id="vPrev">${st.step > (isNew ? 0 : 1) ? '← Précédent' : 'Annuler'}</button>${st.step > 0 ? `<button class="primary">${st.step === 3 ? 'Enregistrer' : 'Suivant →'}</button>` : ''}</div></form>`);
    $('modalBody').style.maxWidth = '720px';
    bindDropNum($('vF'));
    document.querySelectorAll('[data-tpl]').forEach(b => b.onclick = () => { const t = VTPL[b.dataset.tpl]; if (t.kind) Object.assign(st.d, { kind: t.kind, capacity: { ...t.capacity }, area_m2: t.area_m2, setup_minutes: t.setup_minutes, amenities: [...t.amenities] }); if (!st.d.name && t.kind) st.d.name = (t.kind === 'fete' ? 'Salle de fête ' : t.kind === 'jardin' ? 'Jardin ' : t.kind === 'reunion' ? 'Salle de réunion ' : 'Salle de conférence ') + hotel; st.step = 1; draw(); });
    $('vPrev').onclick = () => { if (st.step > (isNew ? 0 : 1)) { collect(); st.step--; draw(); } else closeModal(); };
    if ($('vPh')) { const drawPh = () => { $('vPh').innerHTML = (st.d.photos || []).map((u, i) => `<div style="position:relative"><img src="${esc(u)}" alt="" style="width:96px;height:72px;object-fit:cover;border-radius:8px"><button type="button" data-rmph="${i}" aria-label="Retirer la photo" style="position:absolute;top:2px;right:2px;min-height:24px;padding:0 6px" class="small">✕</button></div>`).join('') || '<span class="muted" style="font-size:13px">Aucune photo.</span>'; $('vPh').querySelectorAll('[data-rmph]').forEach(b => b.onclick = () => { st.d.photos.splice(+b.dataset.rmph, 1); drawPh(); }); };
      drawPh(); $('vPf').onchange = async () => { st.d.photos = st.d.photos || []; for (const f of [...$('vPf').files].slice(0, 10 - st.d.photos.length)) { try { st.d.photos.push(await uploadRoomPhoto(f, 'salle-' + (v.id || 'new'))); drawPh(); } catch (e) { toast(e.message || errMsg(e), true); } } $('vPf').value = ''; }; }
    $('vF').onsubmit = async (e) => { e.preventDefault(); collect();
      if (st.step === 1 && (!st.d.name || st.d.name.length < 2)) return toast('Indiquez le nom de la salle.', true);
      if (st.step < 3) { st.step++; return draw(); }
      const D = st.d, row = { establishment_id: S.est, name: D.name, kind: D.kind, capacity: D.capacity || {}, area_m2: D.area_m2 ?? null, setup_minutes: D.setup_minutes ?? 60,
        rate_hour: D.rate_hour ?? null, rate_half: D.rate_half ?? null, rate_day: D.rate_day ?? null, rate_evening: D.rate_evening ?? null, weekend_pct: D.weekend_pct || 0,
        amenities: D.amenities || [], description: D.description || null, photos: D.photos || [], public_listed: !!D.public_listed, is_active: D.is_active !== false };
      const { error } = v.id ? await sb.from('venues').update(row).eq('id', v.id) : await sb.from('venues').insert(row);
      if (error) return toast(errMsg(error), true); closeModal(); toast('Salle enregistrée.'); renderSalles(); };
  };
  draw();
}
const SV_PRESETS = [['Pause-café', 'personne', 2500], ['Déjeuner', 'personne', 7500], ['Buffet', 'personne', 10000], ['Cocktail', 'personne', 6000], ['Dîner', 'personne', 10000], ['Boissons (forfait)', 'personne', 2000], ['Eau minérale', 'unite', 500], ['Sonorisation', 'forfait', 50000], ['DJ', 'forfait', 75000], ['Décoration', 'forfait', 100000], ['Sécurité', 'forfait', 30000], ['Nettoyage', 'forfait', 20000], ['Vidéoprojecteur', 'forfait', 15000], ['Groupe électrogène', 'heure', 10000]];
function openServiceForm(x){
  modal(`<h2 style="font-size:22px;margin-bottom:10px">${x.id ? 'Modifier la prestation' : 'Nouvelle prestation'}</h2>
    <form id="svF" class="grid g2" style="gap:10px">
      ${x.id ? '' : `<label style="grid-column:1/-1">Prestation courante<select id="svT"><option value="">Choisir dans la liste…</option>${SV_PRESETS.map(([n, u, p], i) => `<option value="${i}">${n} · ${money(p)} ${SUNIT[u]}</option>`).join('')}<option value="libre">Autre (je saisis)</option></select></label>`}
      <label style="grid-column:1/-1">Nom<input id="svN" required maxlength="80" value="${esc(x.name || '')}" placeholder="ex. Pause-café"></label>
      <label>Unité<select id="svU">${Object.entries(SUNIT).map(([k, l]) => `<option value="${k}" ${x.unit === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Prix${dropNum('svP', [500, 1000, 2000, 2500, 5000, 7500, 10000, 15000, 20000, 30000, 50000, 75000, 100000], x.price, n => money(n), '')}</label>
      <label class="row" style="grid-column:1/-1;gap:8px;flex-wrap:nowrap;font-weight:600"><input type="checkbox" id="svA" ${x.is_active !== false ? 'checked' : ''} style="width:20px;min-height:20px"> Prestation active</label>
      <div class="row" style="grid-column:1/-1;justify-content:flex-end;gap:8px"><button type="button" class="ghost" data-close>Annuler</button><button class="primary">Enregistrer</button></div></form>`);
  bindDropNum($('svF'));
  if ($('svT')) $('svT').onchange = () => { const i = $('svT').value; if (i === '' || i === 'libre') { if (i === 'libre') $('svN').focus(); return; } const [n, u, p] = SV_PRESETS[+i]; $('svN').value = n; $('svU').value = u; const sel = document.querySelector('[data-dn="svP"]'); sel.value = String(p); $('svP').value = p; $('svP').style.display = 'none'; };
  $('svF').onsubmit = async (e) => { e.preventDefault(); const price = Number(String($('svP').value).replace(/[^0-9]/g, '')); if (!price && price !== 0) return toast('Indiquez le prix.', true);
    const row = { establishment_id: S.est, name: $('svN').value.trim(), unit: $('svU').value, price: price || 0, is_active: $('svA').checked };
    const { error } = x.id ? await sb.from('venue_services').update(row).eq('id', x.id) : await sb.from('venue_services').insert(row);
    if (error) return toast(errMsg(error), true); closeModal(); toast('Prestation enregistrée.'); renderSalles(); };
}
function venuePrice(v, mode, start, end){
  if (!v) return 0;
  const h = Math.max((end - start) / 36e5, 0), we = [0, 6].includes(start.getDay()) ? 1 + Number(v.weekend_pct || 0) / 100 : 1;
  const base = mode === 'hour' ? Number(v.rate_hour || 0) * Math.ceil(h) : mode === 'half' ? Number(v.rate_half || 0) : mode === 'day' ? Number(v.rate_day || 0) * Math.max(1, Math.ceil(h / 24)) : mode === 'evening' ? Number(v.rate_evening || 0) : 0;
  return Math.round(base * we);
}
async function openEventForm(e){
  if (!S._venues) { const { data } = await sb.from('venues').select('*').eq('establishment_id', S.est); S._venues = data || []; }
  const VS = S._venues.filter(v => v.is_active || v.id === e.venue_id);
  if (!VS.length) return toast('Ajoutez d’abord une salle.', true);
  const d0 = e.starts_at ? new Date(e.starts_at) : null, d1 = e.ends_at ? new Date(e.ends_at) : null;
  const ymd = (d) => d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : today();
  const tm = (d, def) => d ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : def;
  const { data: GRS } = await sb.from('reservation_groups').select('id,name').eq('establishment_id', S.est).order('created_at', { ascending: false }).limit(50);
  modal(`<h2 style="font-size:22px;margin-bottom:10px">${e.id ? 'Modifier l’événement n° ' + e.number : 'Nouvel événement'}</h2>
    <form id="eF" class="grid g2" style="gap:10px">
      <label>Salle<select id="eV">${VS.map(v => `<option value="${v.id}" ${(e.venue_id || VS[0].id) === v.id ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>
      <label>Type d’événement<select id="eK">${Object.entries(EKIND).map(([k, l]) => `<option value="${k}" ${e.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label style="grid-column:1/-1">Intitulé<input id="eT" required maxlength="120" value="${esc(e.title || '')}" placeholder="ex. Séminaire annuel Banque X"></label>
      <label>Client ou organisateur<input id="eC" required maxlength="120" value="${esc(e.client_name || '')}"></label>
      <label>Téléphone<input id="eP" inputmode="tel" value="${esc(e.client_phone || '')}"></label>
      <label>E-mail<input id="eE" type="email" value="${esc(e.client_email || '')}"></label>
      <label>Participants<input id="eN" type="number" min="1" value="${e.attendees || ''}"></label>
      <div class="grid" style="grid-template-columns:1fr 1fr;gap:8px"><label>Du<input id="eD" type="date" required value="${ymd(d0)}"></label><label>Au<input id="eD2" type="date" value="${d1 && ymd(d1) !== ymd(d0) && (d1 - d0) > 864e5 ? ymd(d1) : ''}" title="Facultatif : pour un événement sur plusieurs jours"></label></div>
      <div class="grid" style="grid-template-columns:1fr 1fr;gap:8px"><label>Début<input id="eS" type="time" required value="${tm(d0, '08:00')}"></label><label>Fin<input id="eU" type="time" required value="${tm(d1, '17:00')}"></label></div>
      <label>Disposition<select id="eL"><option value="">—</option>${Object.entries(LAYOUTS).map(([k, l]) => `<option value="${k}" ${e.layout === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>État<select id="eSt">${['option', 'confirmed'].concat(e.id ? ['request', 'in_progress', 'done', 'cancelled'] : []).map(k => `<option value="${k}" ${(e.status || 'option') === k ? 'selected' : ''}>${ESTAT[k][0]}</option>`).join('')}</select></label>
      <label>Option valable jusqu’au<input id="eO" type="date" value="${e.option_until || ''}"></label>
      <label>Tarif de la salle<select id="eM">${Object.entries(RMODE).map(([k, l]) => `<option value="${k}" ${(e.rate_mode || 'day') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Montant de la salle<input id="eA" inputmode="numeric" value="${e.room_amount ?? ''}"></label>
      <label>Remise<input id="eR" inputmode="numeric" value="${e.discount || ''}"></label>
      ${masque('groupes') ? `<input type="hidden" id="eG" value="${e.group_id || ''}">` : `<label>Groupe de chambres lié (facultatif)<select id="eG"><option value="">—</option>${(GRS || []).map(g => `<option value="${g.id}" ${e.group_id === g.id ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>`}
      <label style="grid-column:1/-1">Notes<textarea id="eNo" rows="2" maxlength="2000">${esc(e.notes || '')}</textarea></label>
      <p id="eW" class="muted" style="grid-column:1/-1;margin:0;font-size:13px"></p>
      <div class="row" style="grid-column:1/-1;justify-content:flex-end;gap:8px"><button type="button" class="ghost" data-close>Annuler</button><button class="primary">Enregistrer</button></div>
    </form>`);
  $('modalBody').style.maxWidth = '720px';
  const bounds = () => { const d = $('eD').value, d2 = $('eD2').value > d ? $('eD2').value : d, s = new Date(`${d}T${$('eS').value}`), u = new Date(`${d2}T${$('eU').value}`); if (u <= s) u.setDate(u.getDate() + 1); return [s, u]; };
  const reprice = () => { const v = VS.find(x => x.id === $('eV').value), [s, u] = bounds(); if ($('eM').value !== 'custom') $('eA').value = venuePrice(v, $('eM').value, s, u) || ''; const cap = Math.max(0, ...Object.values((v || {}).capacity || {}).map(Number).filter(Boolean)); $('eW').textContent = cap && +$('eN').value > cap ? `Attention : ${$('eN').value} participants pour une capacité maximale de ${cap}.` : ''; };
  ['eV', 'eM', 'eD', 'eD2', 'eS', 'eU', 'eN'].forEach(id => $(id).addEventListener('change', reprice));
  if (!e.id) reprice();
  $('eF').onsubmit = async (ev) => { ev.preventDefault();
    const [s, u] = bounds(), v = VS.find(x => x.id === $('eV').value);
    const row = { establishment_id: S.est, venue_id: v.id, title: $('eT').value.trim(), kind: $('eK').value, client_name: $('eC').value.trim(), client_phone: $('eP').value.trim() || null, client_email: $('eE').value.trim() || null,
      attendees: +$('eN').value || null, starts_at: s.toISOString(), ends_at: u.toISOString(), setup_before: v.setup_minutes ?? 60, setup_after: v.setup_minutes ?? 60,
      layout: $('eL').value || null, status: $('eSt').value, option_until: $('eO').value || null, rate_mode: $('eM').value,
      room_amount: Number(String($('eA').value).replace(/[^0-9]/g, '')) || 0, discount: Number(String($('eR').value).replace(/[^0-9]/g, '')) || 0, group_id: $('eG').value || null, notes: $('eNo').value.trim() || null };
    const r = e.id ? await sb.from('venue_events').update(row).eq('id', e.id).select('id').single() : await sb.from('venue_events').insert(row).select('id').single();
    if (r.error) return toast(/no_overlap|exclusion|23P01/.test(JSON.stringify(r.error)) ? 'Cette salle est déjà occupée sur ce créneau (mise en place et rangement compris).' : errMsg(r.error), true);
    closeModal(); toast('Événement enregistré.'); if (S.view === 'salles') await renderSalles(); openEvent(r.data.id); };
}
async function openEvent(id){
  const [{ data: e }, { data: IT }, { data: PM }] = await Promise.all([
    sb.from('venue_event_balances').select('*').eq('id', id).maybeSingle(),
    sb.from('venue_event_items').select('*').eq('event_id', id).order('label'),
    sb.from('cash_movements').select('amount,kind,method,created_at,label').eq('venue_event_id', id).order('created_at')]);
  if (!e) return toast('Événement introuvable.', true);
  const due = Math.max(Number(e.total_amount) - Number(e.paid), 0), edit = !['done', 'cancelled'].includes(e.status);
  const SV = (S._vservices || []).filter(x => x.is_active);
  const nxt = { request: [['option', 'Mettre en option'], ['confirmed', 'Confirmer'], ['cancelled', 'Refuser']], option: [['confirmed', 'Confirmer'], ['cancelled', 'Annuler']], confirmed: [['in_progress', 'Démarrer'], ['cancelled', 'Annuler']], in_progress: [['done', 'Terminer']] }[e.status] || [];
  modal(`<div class="row between" style="gap:8px;margin-bottom:4px"><h2 style="font-size:22px">${esc(e.title)}</h2>${epill(e.status)}</div>
    <p class="muted" style="margin:0 0 12px;font-size:14px">N° ${e.number} · ${esc(e.venue_name)} · <span style="text-transform:capitalize">${dlong(e.starts_at)}</span>, ${hhmm(e.starts_at)} – ${hhmm(e.ends_at)} · ${esc(EKIND[e.kind] || e.kind)}${e.attendees ? ' · ' + e.attendees + ' pers.' : ''}${e.layout ? ' · ' + LAYOUTS[e.layout] : ''}${e.source === 'nuittea' ? ' · via Nuittea.com' : ''}</p>
    <div class="card" style="padding:12px;margin-bottom:10px"><strong>${esc(e.client_name)}</strong>${e.client_phone ? ` · <a href="tel:${esc(e.client_phone)}">${esc(e.client_phone)}</a> · <a href="https://wa.me/${esc(String(e.client_phone).replace(/[^0-9]/g, ''))}" target="_blank" rel="noopener">WhatsApp</a>` : ''}${e.client_email ? ' · ' + esc(e.client_email) : ''}${e.notes ? `<div class="muted" style="font-size:13px;margin-top:6px;white-space:pre-wrap">${esc(e.notes)}</div>` : ''}${e.option_until && e.status === 'option' ? `<div style="font-size:13px;margin-top:6px;color:var(--amber)">Option valable jusqu’au ${dfr(e.option_until)}</div>` : ''}</div>
    <div class="tablewrap"><table class="table"><thead><tr><th>Désignation</th><th style="text-align:right">Qté</th><th style="text-align:right">Prix</th><th style="text-align:right">Montant</th><th></th></tr></thead><tbody>
      <tr><td>Location ${esc(e.venue_name)} (${esc(RMODE[e.rate_mode])})</td><td style="text-align:right">1</td><td style="text-align:right">${money(e.room_amount)}</td><td style="text-align:right">${money(e.room_amount)}</td><td></td></tr>
      ${(IT || []).map(i => `<tr><td>${esc(i.label)}</td><td style="text-align:right">${Number(i.qty)}</td><td style="text-align:right">${money(i.unit_price)}</td><td style="text-align:right">${money(i.qty * i.unit_price)}</td><td style="text-align:right">${edit ? `<button class="small ghost" data-itdel="${i.id}" aria-label="Retirer">✕</button>` : ''}</td></tr>`).join('')}
      ${Number(e.discount) ? `<tr><td colspan="3">Remise</td><td style="text-align:right">− ${money(e.discount)}</td><td></td></tr>` : ''}
      <tr><td colspan="3"><strong>Total</strong></td><td style="text-align:right"><strong>${money(e.total_amount)}</strong></td><td></td></tr>
      <tr><td colspan="3">Déjà payé</td><td style="text-align:right">${money(e.paid)}</td><td></td></tr>
      <tr><td colspan="3"><strong>Reste à payer</strong></td><td style="text-align:right;color:${due ? 'var(--red)' : 'inherit'}"><strong>${money(due)}</strong></td><td></td></tr></tbody></table></div>
    ${edit ? `<form id="itF" class="row" style="gap:6px;margin:10px 0;flex-wrap:wrap"><select id="itS" style="flex:2 1 180px"><option value="">Prestation libre…</option>${SV.map(x => `<option value="${x.id}">${esc(x.name)} · ${money(x.price)} ${SUNIT[x.unit]}</option>`).join('')}</select><input id="itL" placeholder="Désignation" style="flex:2 1 140px"><input id="itQ" type="number" min="1" step="1" placeholder="Qté" value="${e.attendees || 1}" style="flex:0 1 80px"><input id="itP" inputmode="numeric" placeholder="Prix" style="flex:1 1 90px"><button class="small primary">Ajouter</button></form>` : ''}
    ${(PM || []).length ? `<p class="muted" style="font-size:13px;margin:6px 0">Paiements : ${PM.map(p => `${dfr(p.created_at)} ${money(p.amount)} (${esc(p.method)})`).join(' · ')}</p>` : ''}
    <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:10px">
      ${due > 0 && e.status !== 'cancelled' ? '<button class="primary" id="evPay">Encaisser</button>' : ''}
      ${nxt.map(([k, l]) => `<button class="${k === 'cancelled' ? 'ghost' : 'primary'}" data-evst="${k}">${l}</button>`).join('')}
      <button class="ghost" id="evQuote">Devis PDF</button><button class="ghost" id="evWa">Envoyer par WhatsApp</button>
      ${edit ? '<button class="ghost" id="evEdit">Modifier</button>' : ''}${e.group_id ? '<button class="ghost" id="evGrp">Voir le groupe de chambres</button>' : ''}</div>`);
  $('modalBody').style.maxWidth = '760px';
  const reopen = async () => { if (S.view === 'salles') renderSalles(); openEvent(id); };
  if ($('itS')) $('itS').onchange = () => { const x = SV.find(s => s.id === $('itS').value); if (x) { $('itL').value = x.name; $('itP').value = x.price; if (x.unit !== 'personne') $('itQ').value = 1; } };
  if ($('itF')) $('itF').onsubmit = async (ev) => { ev.preventDefault(); const label = $('itL').value.trim(); if (!label) return toast('Indiquez la désignation.', true);
    const { error } = await sb.from('venue_event_items').insert({ event_id: id, service_id: $('itS').value || null, label, qty: +$('itQ').value || 1, unit_price: Number(String($('itP').value).replace(/[^0-9]/g, '')) || 0 });
    if (error) return toast(errMsg(error), true); reopen(); };
  document.querySelectorAll('[data-itdel]').forEach(b => b.onclick = async () => { const { error } = await sb.from('venue_event_items').delete().eq('id', b.dataset.itdel); if (error) return toast(errMsg(error), true); reopen(); });
  document.querySelectorAll('[data-evst]').forEach(b => b.onclick = async () => { const { error } = await sb.from('venue_events').update({ status: b.dataset.evst }).eq('id', id);
    if (error) return toast(/no_overlap|exclusion|23P01/.test(JSON.stringify(error)) ? 'Impossible : la salle est déjà occupée sur ce créneau.' : errMsg(error), true); toast('État mis à jour.'); reopen(); });
  if ($('evEdit')) $('evEdit').onclick = () => openEventForm(e);
  if ($('evGrp')) $('evGrp').onclick = () => openGroup(e.group_id, () => {});
  if ($('evPay')) $('evPay').onclick = () => {
    modal(`<h2 style="font-size:22px;margin-bottom:10px">Encaisser · ${esc(e.title)}</h2><form id="epF" class="grid g2" style="gap:10px"><label>Montant<input id="epA" inputmode="numeric" required value="${due}"></label>
      <label>Moyen<select id="epM"><option value="cash">Espèces</option><option value="wave">Wave</option><option value="orange_money">Orange Money</option><option value="mtn_money">MTN MoMo</option><option value="moov_money">Moov Money</option><option value="card">Carte</option><option value="bank_transfer">Virement</option></select></label>
      <label style="grid-column:1/-1">Référence (facultatif)<input id="epR"></label><div class="row" style="grid-column:1/-1;justify-content:flex-end;gap:8px"><button type="button" class="ghost" id="epBack">Retour</button><button class="primary">Encaisser</button></div></form>`);
    $('epBack').onclick = () => openEvent(id);
    $('epF').onsubmit = async (ev) => { ev.preventDefault(); const amount = Number(String($('epA').value).replace(/[^0-9]/g, '')); if (!amount) return toast('Indiquez un montant.', true);
      const { error } = await sb.from('cash_movements').insert({ establishment_id: S.est, venue_event_id: id, kind: 'income', method: $('epM').value, amount, label: (Number(e.paid) ? 'Solde' : 'Acompte') + ' événement n° ' + e.number + ' · ' + e.title.slice(0, 60), category: 'Salles', reference: $('epR').value.trim() || null, payment_group: crypto.randomUUID() });
      if (error) return toast(errMsg(error), true); toast('Paiement encaissé.'); reopen(); };
  };
  const estObj = (S.ests || []).find(x => x.id === S.est) || {};
  $('evQuote').onclick = () => { const w = window.open('', '_blank'); if (!w) return toast('Autorisez les fenêtres pour imprimer le devis.', true);
    const rows = [[`Location ${e.venue_name} (${RMODE[e.rate_mode]})`, 1, e.room_amount], ...(IT || []).map(i => [i.label, Number(i.qty), i.unit_price])];
    w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Devis n° ${e.number}</title><style>body{font-family:Arial,sans-serif;color:var(--ink);max-width:760px;margin:30px auto;padding:0 20px}h1{font-size:22px;margin:0}table{width:100%;border-collapse:collapse;margin:18px 0}td,th{padding:8px;border-bottom:1px solid #E3E8EC;text-align:left}th{background:var(--blue-l)}.r{text-align:right}.muted{color:var(--muted);font-size:13px}.box{border:1px solid #E3E8EC;border-radius:10px;padding:12px;margin-top:14px}</style></head><body>
      <div style="display:flex;justify-content:space-between;gap:20px"><div><h1>${esc(estObj.public_name || estObj.name || '')}</h1><div class="muted">${esc(estObj.public_address || estObj.address || estObj.city || '')}${estObj.public_phone ? ' · ' + esc(estObj.public_phone) : ''}</div></div><div style="text-align:right"><h1>${['confirmed', 'in_progress', 'done'].includes(e.status) ? 'Bon de commande' : 'Devis'} n° ${e.number}</h1><div class="muted">Émis le ${new Date().toLocaleDateString('fr-FR')}</div></div></div>
      <div class="box"><strong>Client :</strong> ${esc(e.client_name)}${e.client_phone ? ' · ' + esc(e.client_phone) : ''}${e.client_email ? ' · ' + esc(e.client_email) : ''}<br><strong>Événement :</strong> ${esc(e.title)} (${esc(EKIND[e.kind] || e.kind)})<br><strong>Date :</strong> ${dlong(e.starts_at)}, de ${hhmm(e.starts_at)} à ${hhmm(e.ends_at)} · <strong>Salle :</strong> ${esc(e.venue_name)}${e.attendees ? ' · ' + e.attendees + ' participants' : ''}${e.layout ? ' · disposition ' + LAYOUTS[e.layout] : ''}</div>
      <table><thead><tr><th>Désignation</th><th class="r">Qté</th><th class="r">Prix unitaire</th><th class="r">Montant</th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(r[0])}</td><td class="r">${r[1]}</td><td class="r">${money(r[2])}</td><td class="r">${money(r[1] * r[2])}</td></tr>`).join('')}
      ${Number(e.discount) ? `<tr><td colspan="3">Remise</td><td class="r">− ${money(e.discount)}</td></tr>` : ''}<tr><td colspan="3"><strong>Total</strong></td><td class="r"><strong>${money(e.total_amount)}</strong></td></tr>${Number(e.paid) ? `<tr><td colspan="3">Déjà versé</td><td class="r">${money(e.paid)}</td></tr><tr><td colspan="3"><strong>Reste à payer</strong></td><td class="r"><strong>${money(due)}</strong></td></tr>` : ''}</tbody></table>
      ${e.option_until && e.status === 'option' ? `<p>Option valable jusqu’au ${dfr(e.option_until)}. La réservation est confirmée à réception de l’acompte.</p>` : ''}<p class="muted">Montants en ${esc(estObj.currency || 'XOF')}.</p><script>window.onload=()=>window.print()<\/script></body></html>`); w.document.close(); };
  $('evWa').onclick = () => { const t = `Bonjour ${e.client_name},\n\n${['confirmed', 'in_progress'].includes(e.status) ? 'Votre événement est confirmé' : 'Voici notre proposition'} pour « ${e.title} » :\n• Salle : ${e.venue_name}\n• Date : ${dlong(e.starts_at)}, ${hhmm(e.starts_at)} – ${hhmm(e.ends_at)}${e.attendees ? '\n• Participants : ' + e.attendees : ''}\n• Total : ${money(e.total_amount)}${Number(e.paid) ? '\n• Déjà versé : ' + money(e.paid) + '\n• Reste : ' + money(due) : ''}${e.option_until && e.status === 'option' ? '\n\nOption valable jusqu’au ' + dfr(e.option_until) + '.' : ''}\n\n${estObj.public_name || estObj.name || ''}`;
    const ph = String(e.client_phone || '').replace(/[^0-9]/g, ''); window.open('https://wa.me/' + ph + '?text=' + encodeURIComponent(t), '_blank', 'noopener'); };
}
