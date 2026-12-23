// Nuittea Manager : partie « produits », chargée à la demande par index.html (voir mod()).
const XSTARTER = [["Eau minérale 1,5 L", "boissons", "Eaux"], ["Eau minérale 50 cl", "boissons", "Eaux"], ["Eau gazeuse 50 cl", "boissons", "Eaux"], ["Coca-Cola 33 cl", "boissons", "Sodas"], ["Fanta 33 cl", "boissons", "Sodas"], ["Sprite 33 cl", "boissons", "Sodas"], ["Schweppes Tonic 33 cl", "boissons", "Sodas"], ["Boisson énergisante", "boissons", "Sodas"], ["Jus de fruits", "boissons", "Jus"], ["Jus de bissap", "boissons", "Jus"], ["Jus de gingembre", "boissons", "Jus"], ["Jus d’orange pressé", "boissons", "Jus"], ["Bière Flag 65 cl", "boissons", "Bières"], ["Bière Castel 65 cl", "boissons", "Bières"], ["Bock 66 cl", "boissons", "Bières"], ["Heineken 33 cl", "boissons", "Bières"], ["Guinness 33 cl", "boissons", "Bières"], ["Vin rouge (verre)", "boissons", "Vins et alcools"], ["Vin blanc (verre)", "boissons", "Vins et alcools"], ["Bouteille de vin", "boissons", "Vins et alcools"], ["Whisky (verre)", "boissons", "Vins et alcools"], ["Champagne (bouteille)", "boissons", "Vins et alcools"], ["Café", "boissons", "Chaud"], ["Café au lait", "boissons", "Chaud"], ["Thé", "boissons", "Chaud"], ["Chocolat chaud", "boissons", "Chaud"], ["Infusion (kinkéliba, citronnelle)", "boissons", "Chaud"], ["Petit-déjeuner continental", "petit_dejeuner"], ["Petit-déjeuner complet", "petit_dejeuner"], ["Petit-déjeuner servi en chambre", "petit_dejeuner"], ["Omelette", "petit_dejeuner"], ["Œufs au plat", "petit_dejeuner"], ["Pain, beurre et confiture", "petit_dejeuner"], ["Viennoiserie", "petit_dejeuner"], ["Salade de fruits", "petit_dejeuner"], ["Bouillie (mil ou maïs)", "petit_dejeuner"], ["Attiéké poisson", "petit_dejeuner"], ["Petit-déjeuner enfant", "petit_dejeuner"], ["Lavage et repassage (pièce)", "blanchisserie"], ["Repassage (pièce)", "blanchisserie"], ["Lavage chemise", "blanchisserie"], ["Lavage pantalon", "blanchisserie"], ["Lavage robe", "blanchisserie"], ["Lavage costume", "blanchisserie"], ["Lavage au kilo", "blanchisserie"], ["Service express (24 h)", "blanchisserie"], ["Nettoyage chaussures", "blanchisserie"], ["Transfert aéroport", "transport"], ["Transfert aéroport (nuit)", "transport"], ["Course en ville", "transport"], ["Location de voiture avec chauffeur (jour)", "transport"], ["Location de voiture avec chauffeur (demi-journée)", "transport"], ["Excursion (Grand-Bassam, Assinie…)", "transport"], ["Parking (nuit)", "transport"], ["Moto-taxi / course courte", "transport"], ["Kit de toilette", "autre", "Confort chambre"], ["Brosse à dents", "autre", "Confort chambre"], ["Rasoir", "autre", "Confort chambre"], ["Serviette supplémentaire", "autre", "Confort chambre"], ["Lit d’appoint (nuit)", "autre", "Confort chambre"], ["Lit bébé (nuit)", "autre", "Confort chambre"], ["Oreiller supplémentaire", "autre", "Confort chambre"], ["Fer à repasser (prêt)", "autre", "Confort chambre"], ["Ventilateur d’appoint", "autre", "Confort chambre"], ["Arrivée anticipée", "autre", "Services"], ["Départ tardif", "autre", "Services"], ["Surclassement de chambre", "autre", "Services"], ["Décoration anniversaire ou lune de miel", "autre", "Services"], ["Bouquet de fleurs", "autre", "Services"], ["Gâteau d’anniversaire", "autre", "Services"], ["Impression ou photocopie (page)", "autre", "Services"], ["Recharge téléphone (crédit)", "autre", "Services"], ["Carte SIM", "autre", "Services"], ["Clé ou badge perdu", "autre", "Services"], ["Massage (séance)", "autre", "Bien-être"], ["Accès piscine (externe)", "autre", "Bien-être"], ["Salle de sport (externe)", "autre", "Bien-être"], ["Location salle de réunion (heure)", "autre", "Séminaires"], ["Location salle de réunion (jour)", "autre", "Séminaires"], ["Pause-café séminaire (personne)", "autre", "Séminaires"], ["Vidéoprojecteur (jour)", "autre", "Séminaires"], ["Déjeuner (formule)", "autre", "Restauration"], ["Dîner (formule)", "autre", "Restauration"], ["Plat du jour", "autre", "Restauration"], ["Sandwich", "autre", "Restauration"], ["Room service (frais)", "autre", "Restauration"], ["Cigarettes (paquet)", "autre", "Boutique"], ["Préservatifs", "autre", "Boutique"], ["Mouchoirs", "autre", "Boutique"], ["Biscuits", "autre", "Boutique"], ["Chips", "autre", "Boutique"]];
async function renderProduits(){
  const el = $('v-produits'); keepOrSkel(el); if (!S.est) await loadEst();
  if (!can(['owner', 'admin', 'manager', 'accountant'])) { el.innerHTML = head('Produits') + '<p class="muted">Accès réservé.</p>'; return; }
  const tab = S._pTab || 'catalogue', mgr = can(['owner', 'admin', 'manager']);
  const since30 = new Date(Date.now() - 30 * 864e5).toISOString();
  const [iR, sR, cR, rR] = await Promise.all([
    sb.from('extra_items').select('*').eq('establishment_id', S.est).order('is_active', { ascending: false }).order('category').order('label'),
    sb.from('extra_sales').select('item_id, qty, total, created_at').eq('establishment_id', S.est).neq('status', 'cancelled').gte('created_at', since30),
    sb.from('extra_counts').select('*').eq('establishment_id', S.est).order('created_at', { ascending: false }).limit(20),
    sb.from('extra_receptions').select('*').eq('establishment_id', S.est).order('created_at', { ascending: false }).limit(30)
  ]);
  if (iR.error) { el.innerHTML = head('Produits') + `<p class="muted">${esc(errMsg(iR.error))}</p>`; return; }
  const items = iR.data || [], sold = {}, rev = {};
  (sR.data || []).forEach(x => { sold[x.item_id] = (sold[x.item_id] || 0) + x.qty; rev[x.item_id] = (rev[x.item_id] || 0) + Number(x.total); });
  const active = items.filter(i => i.is_active), tracked = active.filter(i => i.stock !== null);
  const perDay = (i) => (sold[i.id] || 0) / 30;
  const daysLeft = (i) => i.stock === null ? null : perDay(i) > 0 ? Math.floor(i.stock / perDay(i)) : Infinity;
  const isLow = (i) => i.stock !== null && (i.stock <= (i.alert_qty ?? 3) || daysLeft(i) <= 3);
  const out = tracked.filter(i => i.stock <= 0), low = tracked.filter(i => i.stock > 0 && isLow(i)), dormant = tracked.filter(i => i.stock > 0 && !sold[i.id]);
  const value = tracked.reduce((a, i) => a + Math.max(0, i.stock) * Number(i.unit_cost || 0), 0);
  const margin = (i) => i.unit_cost != null && Number(i.price) > 0 ? Math.round((Number(i.price) - Number(i.unit_cost)) / Number(i.price) * 100) : null;
  const rank = Object.entries(rev).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const ph = (i, sz) => i.photo_url ? `<img src="${esc(i.photo_url)}" alt="" loading="lazy" style="width:${sz};height:${sz};object-fit:cover;border-radius:10px;background:var(--bg)">` : `<span style="width:${sz};height:${sz};border-radius:10px;background:var(--bg);display:grid;place-items:center;color:var(--muted);font-weight:800">${esc((i.label || '?')[0].toUpperCase())}</span>`;
  const TABS = [['catalogue', 'Catalogue · ' + active.length + (items.length > active.length ? ` actif${active.length > 1 ? 's' : ''} sur ${items.length}` : '')], ['stock', 'Stock' + (out.length + low.length ? ' · ' + (out.length + low.length) + ' à commander' : '')], ['inventaires', 'Inventaires'], ['receptions', 'Réceptions']];
  let body = '';
  if (tab === 'catalogue') {
    const q = (S._pQ || '').toLowerCase(), cat = S._pCat || '', view = (() => { try { return localStorage.getItem('hh_pview') || 'grid'; } catch (_) { return 'grid'; } })();
    const list = items.filter(i => (!cat || i.category === cat) && (!q || [i.label, i.subcategory, i.barcode].some(x => (x || '').toLowerCase().includes(q))));
    const tips = [];
    active.forEach(i => { const m = margin(i); if (m !== null && m < 20) tips.push(`<b>${esc(i.label)}</b> : marge de ${m} %, pensez à revoir le prix.`); });
    dormant.slice(0, 3).forEach(i => tips.push(`<b>${esc(i.label)}</b> : aucune vente depuis 30 jours (${i.stock} en stock).`));
    const promo = (i) => xPrice(i) !== Number(i.price);
    const card = (i) => `<div style="position:relative;display:grid">${mgr ? `<label class="pill" title="${i.is_active ? 'Désactiver le produit' : 'Réactiver le produit'}" style="position:absolute;top:6px;right:6px;z-index:2;display:flex;align-items:center;gap:6px;margin:0;padding:4px 10px;font-size:12px;font-weight:600;cursor:pointer;background:${i.is_active ? 'var(--green-l)' : 'var(--ink)'};color:${i.is_active ? 'var(--green-d)' : 'var(--card)'}"><input type="checkbox" data-pact="${i.id}" ${i.is_active ? 'checked' : ''} aria-label="Produit actif : ${esc(i.label)}" style="width:16px;height:16px;min-height:0;margin:0">${i.is_active ? 'Actif' : 'Désactivé'}</label>` : ''}<button type="button" class="pcard" data-pedit="${i.id}" style="${i.is_active ? '' : 'opacity:.55'}">${i.is_active || mgr ? '' : '<span class="pill" style="position:absolute;margin:6px;font-size:11px;background:var(--ink);color:var(--card);z-index:1">Désactivé</span>'}${i.photo_url ? `<img src="${esc(i.photo_url)}" alt="" loading="lazy">` : `<span class="pph">${esc((i.label || '?')[0].toUpperCase())}</span>`}
      ${promo(i) ? '<span class="pbadge">PROMO</span>' : ''}<span class="pn">${esc(i.label)}</span><span class="pc">${XCAT[i.category]}${i.subcategory ? ' · ' + esc(i.subcategory) : ''}</span>
      <span class="pp">${promo(i) ? `<s>${money(i.price)}</s> ` : ''}${money(xPrice(i))}</span><span class="ps">${i.stock === null ? '' : i.stock <= 0 ? '<b style="color:var(--red)">Épuisé</b>' : (isLow(i) ? '<b style="color:var(--red)">' : '<span>') + i.stock + ' en stock' + (isLow(i) ? '</b>' : '</span>')}${sold[i.id] ? ' · ' + sold[i.id] + ' vendus/30 j' : ''}</span></button></div>`;
    const row = (i) => `<tr style="${i.is_active ? '' : 'opacity:.5'}"><td><div class="row" style="gap:10px;flex-wrap:nowrap">${ph(i, '40px')}<div><strong>${esc(i.label)}</strong>${i.is_active ? '' : ' <span class="pill" style="font-size:11px">Désactivé</span>'}<div class="muted" style="font-size:12px">${XCAT[i.category]}${i.subcategory ? ' · ' + esc(i.subcategory) : ''}</div></div></div></td>
      <td class="r">${money(xPrice(i))}</td><td class="r">${i.unit_cost != null ? money(i.unit_cost) : '—'}</td><td class="r">${margin(i) !== null ? margin(i) + ' %' : '—'}</td><td class="r">${i.stock ?? '—'}</td><td class="r">${sold[i.id] || 0}</td>
      <td>${mgr ? `<label class="toggle-mini"><input type="checkbox" data-pact="${i.id}" ${i.is_active ? 'checked' : ''} aria-label="Actif"></label> <button type="button" class="small ghost" data-pedit="${i.id}">Modifier</button> <button type="button" class="small ghost" data-pin="${i.id}">+ Entrée</button>` : ''}</td></tr>`;
    body = `${tips.length && mgr ? `<div class="card" style="margin-bottom:12px;border-left:4px solid var(--amber)"><div style="font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);margin-bottom:4px">Suggestions</div>${tips.slice(0, 4).map(t => `<p style="margin:3px 0;font-size:14px">${t}</p>`).join('')}</div>` : ''}
      <div class="row" style="gap:8px;margin-bottom:10px"><input id="pQ" type="search" placeholder="Rechercher un produit ou un code-barres" value="${esc(S._pQ || '')}" style="flex:2 1 220px">
        <div class="row" style="gap:4px"><button type="button" class="small ${view === 'grid' ? 'primary' : 'ghost'}" data-pview="grid">Grille</button><button type="button" class="small ${view === 'list' ? 'primary' : 'ghost'}" data-pview="list">Liste</button></div></div>
      <div class="row" style="gap:6px;margin-bottom:12px">${[['', 'Tous · ' + items.length], ...Object.entries(XCAT).map(([k, v]) => [k, v + ' · ' + items.filter(i => i.category === k).length])].map(([k, v]) => `<button type="button" class="small ${cat === k ? 'primary' : 'ghost'}" data-pcat="${k}">${v}</button>`).join('')}</div>
      ${!items.length ? `<div class="card" style="text-align:center;padding:30px"><h3 style="font-size:20px;margin-bottom:6px">Votre catalogue est vide</h3><p class="muted">Partez d’une liste type d’hôtel : vous cochez, vous fixez vos prix, c’est prêt.</p>${mgr ? '<button type="button" class="primary" id="pStarter" style="margin-top:10px">Choisir dans la liste type</button>' : ''}</div>`
        : view === 'grid' ? `<div class="pgrid">${list.map(card).join('') || '<p class="muted">Aucun produit.</p>'}</div>`
        : `<div class="card" style="padding:0"><div class="tablewrap"><table class="table"><thead><tr><th>Produit</th><th class="r">Prix</th><th class="r">Achat</th><th class="r">Marge</th><th class="r">Stock</th><th class="r">Vendus 30 j</th><th></th></tr></thead><tbody>${list.map(row).join('')}</tbody></table></div></div>`}
      ${mgr && items.length ? `<div class="row" style="gap:8px;margin-top:12px"><button type="button" class="small ghost" id="pStarter">Liste type d’hôtel</button><button type="button" class="small ghost" id="pBulk">Hausse ou baisse de prix groupée</button></div>` : ''}`;
  } else if (tab === 'stock') {
    const need = tracked.filter(i => isLow(i) || i.stock <= 0).map(i => { const target = Math.max((i.alert_qty ?? 3) * 2, Math.ceil(perDay(i) * 14)); return { i, qty: Math.max(1, target - Math.max(0, i.stock)) }; });
    const cost = need.reduce((a, n) => a + n.qty * Number(n.i.unit_cost || 0), 0);
    const kc = (l, v, sub, red) => `<div class="card kpi" style="${red ? 'border-color:var(--red)' : ''}"><div class="l">${l}</div><div class="v" style="${red ? 'color:var(--red)' : ''}">${v}</div>${sub ? `<div class="muted" style="font-size:12px">${sub}</div>` : ''}</div>`;
    const avgM = (() => { const m = active.map(margin).filter(x => x !== null); return m.length ? Math.round(m.reduce((a, b) => a + b, 0) / m.length) + ' %' : '—'; })();
    body = `<div class="grid g4" style="margin-bottom:14px">${kc('Valeur du stock', value ? money(value) : '—', 'au prix d’achat')}${kc('Épuisés', out.length, '', out.length)}${kc('Bientôt en rupture', low.length, 'seuil ou moins de 3 jours', low.length)}${kc('Stock dormant', dormant.length, 'aucune vente en 30 jours')}</div>
      <div class="grid g2" style="margin-bottom:14px">
      <div class="card"><div class="row between"><h3 style="font-size:18px">Liste de courses</h3>${need.length ? `<span class="muted" style="font-size:13px">${cost ? 'environ ' + money(cost) : ''}</span>` : ''}</div>
        <p class="muted" style="font-size:12.5px;margin:4px 0 8px">Quantités calculées pour tenir 14 jours au rythme des ventes.</p>
        ${need.length ? `<table class="table"><tbody>${need.map(n => `<tr><td>${esc(n.i.label)}<div class="muted" style="font-size:12px">reste ${n.i.stock}${Number.isFinite(daysLeft(n.i)) ? ' · ' + daysLeft(n.i) + ' j' : ''}</div></td><td class="r"><strong>${n.qty}</strong></td><td class="r">${n.i.unit_cost != null ? money(n.qty * n.i.unit_cost) : ''}</td></tr>`).join('')}</tbody></table>
        <div class="row" style="gap:8px;margin-top:10px"><button type="button" class="small primary" id="pShop">Envoyer par WhatsApp</button><button type="button" class="small ghost" id="pShopPrint">Imprimer</button>${mgr ? '<button type="button" class="small ghost" data-ptab="receptions">Enregistrer la livraison</button>' : ''}</div>` : '<p class="muted">Rien à commander pour le moment.</p>'}</div>
      <div class="card"><h3 style="font-size:18px;margin-bottom:8px">Jours de stock restants</h3><div style="max-height:360px;overflow:auto">${tracked.length ? tracked.slice().sort((a, b) => (daysLeft(a) ?? 1e9) - (daysLeft(b) ?? 1e9)).map(i => { const d = daysLeft(i); return `<div class="abar"><span class="al">${esc(i.label)}</span><span class="at"><i style="width:${d === Infinity ? 100 : Math.min(100, d / 30 * 100)}%;background:${i.stock <= 0 || d <= 3 ? 'var(--red)' : d <= 7 ? 'var(--amber)' : 'var(--green)'}"></i></span><span class="av">${i.stock <= 0 ? 'épuisé' : d === Infinity ? '30+ j' : d + ' j'}</span></div>`; }).join('') : '<p class="muted">Aucun article suivi en stock.</p>'}</div></div></div>
      ${dormant.length ? `<div class="card"><h3 style="font-size:18px;margin-bottom:6px">Stock dormant</h3><p class="muted" style="font-size:13px;margin:0 0 6px">De l’argent immobilisé : ${money(dormant.reduce((a, i) => a + i.stock * Number(i.unit_cost || 0), 0))}. Pensez à une promotion.</p>${dormant.map(i => `<span class="pill st-trial" style="margin:2px">${esc(i.label)} · ${i.stock}</span>`).join('')}</div>` : ''}`;
  } else if (tab === 'inventaires') {
    const cs = cR.data || [], open = cs.filter(c => c.status === 'open');
    body = `${mgr ? `<div class="card" style="margin-bottom:14px"><h3 style="font-size:18px;margin-bottom:6px">Nouvel inventaire</h3><p class="muted" style="font-size:13px;margin:0 0 10px">Comptez article par article ; vous pouvez interrompre et reprendre. Les ventes faites pendant le comptage sont prises en compte à la clôture.</p>
      <div class="row" style="gap:6px"><button type="button" class="small primary" data-cstart="">Tout le stock</button>${Object.entries(XCAT).filter(([k]) => tracked.some(i => i.category === k)).map(([k, v]) => `<button type="button" class="small ghost" data-cstart="${k}">${v}</button>`).join('')}</div></div>` : ''}
      ${cs.length ? `<div class="card" style="padding:0"><table class="table"><thead><tr><th>Inventaire</th><th>Statut</th><th class="r">Démarque</th><th></th></tr></thead><tbody>${cs.map(c => `<tr><td>${esc(c.label)}</td><td>${c.status === 'open' ? '<span class="pill st-past_due">En cours</span>' : c.status === 'closed' ? '<span class="pill st-active">Clôturé</span>' : '<span class="pill st-cancelled">Abandonné</span>'}</td><td class="r">${c.loss_value != null ? `<span style="color:${c.loss_value > 0 ? 'var(--red)' : 'inherit'}">${money(c.loss_value)}</span>` : '—'}</td><td>${c.status === 'open' && mgr ? `<button type="button" class="small" data-copen="${c.id}">Reprendre</button>` : `<button type="button" class="small ghost" data-copen="${c.id}">Voir</button>`}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Aucun inventaire pour le moment.</p>'}
      ${open.length ? `<p class="muted" style="font-size:12px">${plur(open.length, 'inventaire en cours', 'inventaires en cours')}.</p>` : ''}`;
  } else {
    const rs = rR.data || [];
    body = `${mgr ? '<button type="button" class="primary" id="rcNew" style="margin-bottom:14px">+ Nouvelle réception</button>' : ''}
      ${rs.length ? `<div class="card" style="padding:0"><table class="table"><thead><tr><th>Date</th><th>Fournisseur</th><th>Articles</th><th class="r">Montant</th></tr></thead><tbody>${rs.map(r => `<tr><td>${new Date(r.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</td><td>${esc(r.supplier || '—')}${r.reference ? `<div class="muted" style="font-size:12px">${esc(r.reference)}</div>` : ''}</td><td style="font-size:13px">${(r.lines || []).map(l => esc(l.label) + ' × ' + l.qty).join(', ')}</td><td class="r">${money(r.total)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Aucune réception enregistrée.</p>'}`;
  }
  el.innerHTML = head('Produits', mgr ? '<button class="primary" type="button" id="pNew">+ Nouveau produit</button>' : '') + readOnlyNote() + `
    <div class="row" role="tablist" style="gap:6px;margin-bottom:14px">${TABS.map(([k, v]) => `<button type="button" role="tab" aria-selected="${k === tab}" class="small ${k === tab ? 'primary' : 'ghost'}" data-ptab="${k}" style="padding:6px 12px">${v}</button>`).join('')}</div>${body}`;
  el.querySelectorAll('[data-ptab]').forEach(b => b.onclick = () => { S._pTab = b.dataset.ptab; renderProduits(); });
  el.querySelectorAll('[data-pcat]').forEach(b => b.onclick = () => { S._pCat = b.dataset.pcat; renderProduits(); });
  el.querySelectorAll('[data-pview]').forEach(b => b.onclick = () => { try { localStorage.setItem('hh_pview', b.dataset.pview); } catch (_) {} renderProduits(); });
  if ($('pQ')) { let t; $('pQ').oninput = () => { clearTimeout(t); t = setTimeout(() => { S._pQ = $('pQ').value; renderProduits().then(() => { const q = $('pQ'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }); }, 250); }; }
  el.querySelectorAll('[data-pedit]').forEach(b => b.onclick = () => openXProductView(items.find(i => i.id === b.dataset.pedit), { sold, rev, rank }));
  el.querySelectorAll('[data-pin]').forEach(b => b.onclick = () => { const it = items.find(i => i.id === b.dataset.pin); openStockMove(it, 'in', () => { closeModal(); renderProduits(); }, () => closeModal()); });
  el.querySelectorAll('[data-pact]').forEach(c => c.onchange = async () => { const { error } = await sb.from('extra_items').update({ is_active: c.checked }).eq('id', c.dataset.pact); if (error) toast(errMsg(error), true); renderProduits(); });
  if ($('pNew')) $('pNew').onclick = () => openXProductForm(null, { sold, rev, rank });
  el.querySelectorAll('#pStarter').forEach(b => b.onclick = () => openStarter(items));
  if ($('pBulk')) $('pBulk').onclick = () => openBulkPrice(items);
  if ($('pShop')) { const txt = () => `Commande ${(S.ests.find(e => e.id === S.est) || {}).name || ''} du ${new Date().toLocaleDateString('fr-FR')} :\n` + tracked.filter(i => isLow(i) || i.stock <= 0).map(i => `- ${i.label} : ${Math.max(1, Math.max((i.alert_qty ?? 3) * 2, Math.ceil(perDay(i) * 14)) - Math.max(0, i.stock))}`).join('\n');
    $('pShop').onclick = () => window.open('https://wa.me/?text=' + encodeURIComponent(txt()), '_blank', 'noopener');
    $('pShopPrint').onclick = () => { const w = openDocWin(); if (!w) return; w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Liste de courses</title><style>body{font:15px/1.6 system-ui,sans-serif;max-width:600px;margin:30px auto;padding:0 16px}</style></head><body><pre style="font:inherit;white-space:pre-wrap">${esc(txt())}</pre><script>window.onload=()=>window.print()<\/script></body></html>`); w.document.close(); }; }
  el.querySelectorAll('[data-cstart]').forEach(b => b.onclick = async () => { b.disabled = true; const { data, error } = await sb.rpc('extra_count_start', { p_est: S.est, p_category: b.dataset.cstart || null }); if (error) { b.disabled = false; return toast(errMsg(error), true); } openCount(data); });
  el.querySelectorAll('[data-copen]').forEach(b => b.onclick = () => openCount(b.dataset.copen));
  if ($('rcNew')) $('rcNew').onclick = () => openReception(items.filter(i => i.is_active));
}
function openStockMove(it, k, done, back){
  const KM = { in: ['Entrée en stock', 'Quantité reçue', true], loss: ['Perte', 'Quantité perdue (casse, péremption…)', false], adjust: ['Inventaire', 'Quantité comptée en réserve', false] }, [t, lab, cost] = KM[k];
  modal(`<h2 style="font-size:22px;margin:0 0 4px">${t}</h2><p class="muted" style="margin:0 0 12px">${esc(it.label)} · stock actuel ${it.stock ?? 'non suivi'}</p>
    <form id="mvF"><div class="row"><div class="field" style="flex:1 1 140px"><label for="mvQ">${lab}</label><input id="mvQ" type="number" min="${k === 'adjust' ? 0 : 1}" step="1" required inputmode="numeric"></div>
    ${cost ? `<div class="field" style="flex:1 1 140px"><label for="mvC">Prix d’achat unitaire (F)</label><input id="mvC" type="number" min="0" value="${it.unit_cost != null ? Number(it.unit_cost) : ''}" placeholder="Facultatif"></div>` : ''}</div>
    <div class="field"><label for="mvN">Note</label><input id="mvN" maxlength="200" placeholder="${k === 'in' ? 'Fournisseur, n° de bon…' : 'Motif'}"></div>
    <div class="row"><button class="primary">Enregistrer</button><button type="button" class="ghost" id="mvBack">Retour</button></div></form>`);
  $('mvBack').onclick = back; setTimeout(() => $('mvQ') && $('mvQ').focus(), 50);
  $('mvF').onsubmit = async (e) => { e.preventDefault(); const c = $('mvC') ? $('mvC').value.trim() : '';
    const { error } = await sb.rpc('extra_stock_move', { p_item: it.id, p_kind: k, p_qty: parseInt($('mvQ').value, 10), p_unit_cost: c === '' ? null : +c, p_note: $('mvN').value });
    if (error) return toast(errMsg(error), true); toast('Stock mis à jour.'); done(); };
}
async function openStockHist(it, back){
  const [m1, m2] = await Promise.all([
    sb.from('extra_stock_moves').select('*').eq('item_id', it.id).order('created_at', { ascending: false }).limit(60),
    sb.from('extra_sales').select('qty, created_at, status').eq('item_id', it.id).order('created_at', { ascending: false }).limit(60)]);
  const L = { in: 'Entrée', loss: 'Perte', adjust: 'Inventaire' };
  const ev = [...(m1.data || []).map(x => ({ at: x.created_at, t: L[x.kind], q: (x.kind === 'loss' ? '−' : x.kind === 'in' ? '+' : '= ') + x.qty, after: x.stock_after, n: x.note || '' })),
              ...(m2.data || []).filter(x => x.status !== 'cancelled').map(x => ({ at: x.created_at, t: 'Vente', q: '−' + x.qty, after: null, n: '' }))].sort((a, c) => c.at.localeCompare(a.at)).slice(0, 60);
  modal(`<div class="row between" style="margin-bottom:10px;flex-wrap:nowrap"><h2 style="font-size:22px">${esc(it.label)} · historique</h2><button type="button" class="small ghost" id="hBack">Retour</button></div>
    ${ev.length ? `<div class="tablewrap" style="max-height:60vh;overflow:auto"><table class="table"><thead><tr><th>Date</th><th>Mouvement</th><th class="r">Qté</th><th class="r">Stock après</th><th>Note</th></tr></thead><tbody>${ev.map(x => `<tr><td>${new Date(x.at).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td><td>${x.t}</td><td class="r">${x.q}</td><td class="r">${x.after ?? ''}</td><td>${esc(x.n)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Aucun mouvement.</p>'}`);
  $('modalBody').style.maxWidth = '680px';
  $('hBack').onclick = back;
}
function openXProductView(it, stats){
  if (!it) return;
  const st = stats || {}, mgr = can(['owner', 'admin', 'manager']), r = (st.rank || []).indexOf(it.id);
  const p = xPrice(it), m = it.unit_cost != null && Number(it.price) > 0 ? Math.round((Number(it.price) - Number(it.unit_cost)) / Number(it.price) * 100) : null;
  const line = (l, x) => x == null || x === '' ? '' : `<div class="row between" style="border-bottom:1px solid var(--line);padding:8px 0;flex-wrap:nowrap;gap:10px"><span class="muted">${l}</span><strong style="text-align:right">${x}</strong></div>`;
  const where = [it.sell_pos && 'caisse', it.in_minibar && `minibar (${it.minibar_qty || 1} par chambre)`, it.online && ('option Nuittea.com' + (it.online_per_night ? ' par nuit' : ''))].filter(Boolean).join(' · ');
  modal(`<div class="row between" style="margin-bottom:12px;flex-wrap:nowrap"><h2 style="font-size:22px;margin:0">Fiche produit</h2><button type="button" class="small ghost" data-close>Fermer</button></div>
    <div class="row" style="gap:14px;align-items:flex-start;flex-wrap:nowrap;margin-bottom:12px">
      ${it.photo_url ? `<img src="${esc(it.photo_url)}" alt="" style="width:110px;height:110px;object-fit:cover;border-radius:14px;flex:none">` : `<span style="width:110px;height:110px;border-radius:14px;background:var(--bg);display:grid;place-items:center;font-size:40px;font-weight:800;color:var(--muted);flex:none">${esc((it.label || '?')[0].toUpperCase())}</span>`}
      <div style="min-width:0"><h3 style="font-size:20px;margin:0">${esc(it.label)}</h3><div class="muted" style="font-size:13px">${XCAT[it.category] || ''}${it.subcategory ? ' · ' + esc(it.subcategory) : ''}</div>
        <div style="font-family:var(--display);font-weight:800;font-size:26px;margin-top:6px">${p !== Number(it.price) ? `<s class="muted" style="font-size:16px">${money(it.price)}</s> ` : ''}${money(p)}</div>
        <span class="pill" style="font-size:12px;${it.is_active ? 'background:var(--green-l);color:var(--green-d)' : 'background:var(--ink);color:var(--card)'}">${it.is_active ? 'Actif' : 'Désactivé'}</span></div></div>
    ${it.description ? `<p style="margin:0 0 10px">${esc(it.description)}</p>` : ''}
    <div class="row" style="gap:8px;margin-bottom:10px">${[['Stock', it.stock == null ? 'non suivi' : it.stock], ['Vendus 30 j', st.sold && st.sold[it.id] || 0], ['Chiffre 30 j', money(st.rev && st.rev[it.id] || 0)], ['Classement', r >= 0 ? '#' + (r + 1) : '—']].map(([l, x]) => `<div class="card" style="flex:1 1 90px;margin:0;padding:8px 10px"><div class="muted" style="font-size:11.5px">${l}</div><strong>${x}</strong></div>`).join('')}</div>
    <div style="font-size:14px;margin-bottom:14px">
      ${line('Prix d’achat', it.unit_cost != null ? money(it.unit_cost) : 'non renseigné')}
      ${line('Marge', m != null ? `<span style="color:${m < 0 ? 'var(--red)' : 'inherit'}">${m} % · ${money(Number(it.price) - Number(it.unit_cost))}</span>` : null)}
      ${line('Promotion', it.promo_price != null ? `${money(it.promo_price)}${it.promo_from || it.promo_to ? ` · ${it.promo_from ? dfr(it.promo_from) : '…'} → ${it.promo_to ? dfr(it.promo_to) : '…'}` : ''}` : null)}
      ${line('Happy hour', it.happy_price != null ? `${money(it.happy_price)} · ${(it.happy_start || '').slice(0, 5)} → ${(it.happy_end || '').slice(0, 5)}` : null)}
      ${line('Alerte de stock', it.stock != null ? 'à ' + (it.alert_qty ?? 3) + ' unités' : null)}
      ${line('Vendu en', where || 'nulle part')}
      ${line('Code-barres', it.barcode ? esc(it.barcode) : null)}
    </div>
    ${mgr ? `<div class="row" style="gap:8px;flex-wrap:wrap">
      <button type="button" class="primary" id="pvEdit">Modifier</button>
      ${it.stock != null ? `<button type="button" class="ghost" data-pvm="in">Entrée de stock</button><button type="button" class="ghost" data-pvm="loss">Perte</button><button type="button" class="ghost" data-pvm="adjust">Inventaire</button>` : ''}
      <button type="button" class="ghost" id="pvHist">Historique</button>
      <button type="button" class="ghost" id="pvAct">${it.is_active ? 'Désactiver' : 'Réactiver'}</button>
      <button type="button" class="ghost" id="pvDel" style="color:var(--red)">Supprimer</button></div>` : ''}`);
  if (!mgr) return;
  const back = () => openXProductView(it, stats);
  const reload = async () => { const { data } = await sb.from('extra_items').select('*').eq('id', it.id).single(); if (S.view === 'produits') renderProduits(); openXProductView(data || it, stats); };
  $('pvEdit').onclick = () => openXProductForm(it, stats);
  document.querySelectorAll('[data-pvm]').forEach(b => b.onclick = () => openStockMove(it, b.dataset.pvm, reload, back));
  $('pvHist').onclick = () => openStockHist(it, back);
  $('pvAct').onclick = async () => { const { error } = await sb.from('extra_items').update({ is_active: !it.is_active }).eq('id', it.id); if (error) return toast(errMsg(error), true); toast(it.is_active ? 'Produit désactivé : il n’apparaît plus en caisse.' : 'Produit réactivé.'); reload(); };
  $('pvDel').onclick = async () => { const b = $('pvDel'); if (!b.dataset.confirm) { b.dataset.confirm = 1; b.textContent = 'Confirmer la suppression définitive'; return; }
    // Un produit déjà vendu ou mouvementé garde son historique : on propose de le désactiver
    const [c1, c2] = await Promise.all([sb.from('extra_sales').select('id', { count: 'exact', head: true }).eq('item_id', it.id), sb.from('extra_stock_moves').select('id', { count: 'exact', head: true }).eq('item_id', it.id)]);
    if ((c1.count || 0) + (c2.count || 0) > 0) { b.textContent = 'Supprimer'; delete b.dataset.confirm; return toast(`Ce produit a un historique (${plur(c1.count || 0, 'vente', 'ventes')}, ${plur(c2.count || 0, 'mouvement de stock', 'mouvements de stock')}) : le supprimer fausserait vos rapports. Désactivez-le plutôt.`, true); }
    const { error } = await sb.from('extra_items').delete().eq('id', it.id);
    if (error) { b.textContent = 'Supprimer'; delete b.dataset.confirm; return toast(/foreign key|violates|référenc/i.test(error.message || '') ? 'Ce produit a déjà des ventes ou des mouvements de stock : il ne peut pas être supprimé sans fausser l’historique. Désactivez-le plutôt.' : errMsg(error), true); }
    closeModal(); toast('Produit supprimé.'); if (S.view === 'produits') renderProduits(); };
}
async function openXProductForm(it, stats){
  const i = it || { category: 'boissons', is_active: true, sell_pos: true };
  const st = stats || {}, r = it ? (st.rank || []).indexOf(it.id) : -1;
  const v = (x) => x == null ? '' : esc(String(x));
  modal(`<div class="row between" style="margin-bottom:10px;flex-wrap:nowrap"><h2 style="font-size:22px">${it ? 'Modifier le produit' : 'Nouveau produit'}</h2><button type="button" class="small ghost" data-close>Fermer</button></div>
    ${it ? `<div class="row" style="gap:8px;margin-bottom:12px">${[['Vendus 30 j', st.sold && st.sold[it.id] || 0], ['Chiffre 30 j', money(st.rev && st.rev[it.id] || 0)], ['Classement', r >= 0 ? '#' + (r + 1) : '—']].map(([l, x]) => `<div class="card" style="flex:1 1 100px;margin:0;padding:8px 10px"><div class="muted" style="font-size:11.5px">${l}</div><strong>${x}</strong></div>`).join('')}</div>` : ''}
    <form id="pfF">
      <div class="row" style="gap:12px;align-items:flex-start">
        <label style="cursor:pointer;flex:none" title="Photo"><span id="pfPh">${i.photo_url ? `<img src="${esc(i.photo_url)}" alt="" style="width:96px;height:96px;object-fit:cover;border-radius:12px">` : '<span style="width:96px;height:96px;border-radius:12px;background:var(--bg);display:grid;place-items:center;color:var(--muted);font-size:12px;text-align:center">+ Photo</span>'}</span><input type="file" accept="image/*" id="pfFile" class="sr-only"></label>
        <div style="flex:1;min-width:0"><div class="field"><label for="pfL">Nom</label><input id="pfL" required maxlength="60" value="${v(i.label)}" placeholder="Coca-Cola 33 cl"></div>
          <div class="field"><label for="pfD">Description courte</label><input id="pfD" maxlength="300" value="${v(i.description)}" placeholder="Facultatif"></div></div></div>
      <div class="row"><div class="field" style="flex:1 1 140px"><label for="pfC">Poste</label><select id="pfC">${Object.entries(XCAT).map(([k, x]) => `<option value="${k}" ${i.category === k ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
        <div class="field" style="flex:1 1 140px"><label for="pfS">Catégorie</label><input id="pfS" maxlength="40" value="${v(i.subcategory)}" placeholder="Bières, Sodas…" list="pfSl"><datalist id="pfSl"></datalist></div>
        <div class="field" style="flex:1 1 140px"><label for="pfB">Code-barres</label><div class="row" style="gap:4px;flex-wrap:nowrap"><input id="pfB" maxlength="40" value="${v(i.barcode)}" placeholder="Facultatif" inputmode="numeric">${'BarcodeDetector' in window ? '<button type="button" class="small ghost" id="pfScan" title="Scanner">Scanner</button>' : ''}</div></div></div>
      <div class="row"><div class="field" style="flex:1 1 120px"><label for="pfP">Prix de vente (F)</label><input id="pfP" type="number" min="0" required value="${v(i.price != null ? Number(i.price) : '')}"></div>
        <div class="field" style="flex:1 1 120px"><label for="pfA">Prix d’achat (F)</label><input id="pfA" type="number" min="0" value="${v(i.unit_cost != null ? Number(i.unit_cost) : '')}" placeholder="Facultatif"></div>
        <div class="field" style="flex:1 1 120px"><label>Marge</label><div id="pfM" style="min-height:44px;display:flex;align-items:center;font-weight:700"></div></div></div>
      <details ${i.promo_price != null || i.happy_price != null ? 'open' : ''} style="margin-bottom:10px"><summary style="cursor:pointer;font-weight:700">Promotion et happy hour</summary>
        <div class="row" style="margin-top:8px"><div class="field" style="flex:1 1 110px"><label for="pfPP">Prix promo (F)</label><input id="pfPP" type="number" min="0" value="${v(i.promo_price != null ? Number(i.promo_price) : '')}"></div>
          <div class="field" style="flex:1 1 130px"><label for="pfPF">Du</label><input id="pfPF" type="date" value="${v(i.promo_from)}"></div><div class="field" style="flex:1 1 130px"><label for="pfPT">Au</label><input id="pfPT" type="date" value="${v(i.promo_to)}"></div></div>
        <div class="row"><div class="field" style="flex:1 1 110px"><label for="pfHP">Prix happy hour (F)</label><input id="pfHP" type="number" min="0" value="${v(i.happy_price != null ? Number(i.happy_price) : '')}"></div>
          <div class="field" style="flex:1 1 110px"><label for="pfHS">De</label><input id="pfHS" type="time" value="${v(i.happy_start && i.happy_start.slice(0, 5))}"></div><div class="field" style="flex:1 1 110px"><label for="pfHE">À</label><input id="pfHE" type="time" value="${v(i.happy_end && i.happy_end.slice(0, 5))}"></div></div>
        <p class="muted" style="font-size:12px;margin:0">Le prix promo s’applique automatiquement entre les dates, puis disparaît. Le prix happy hour s’applique chaque jour à ces heures.</p></details>
      <details ${it ? '' : 'open'} style="margin-bottom:10px"><summary style="cursor:pointer;font-weight:700">Stock et disponibilité</summary>
        <div class="row" style="margin-top:8px">${it ? '' : `<div class="field" style="flex:1 1 120px"><label for="pfQ">Stock initial</label><input id="pfQ" type="number" min="0" placeholder="Non suivi"></div>`}
          <div class="field" style="flex:1 1 120px"><label for="pfAl">Alerte à</label><input id="pfAl" type="number" min="0" value="${v(i.alert_qty)}" placeholder="3"></div></div>
        <label class="row" style="gap:8px;font-weight:500"><input type="checkbox" id="pfPos" style="width:auto" ${i.sell_pos !== false ? 'checked' : ''}> Vendu à la caisse</label>
        <label class="row" style="gap:8px;font-weight:500"><input type="checkbox" id="pfMb" style="width:auto" ${i.in_minibar ? 'checked' : ''}> Fait partie du minibar · quantité par chambre <input type="number" id="pfMbQ" min="0" max="50" value="${i.minibar_qty ?? 1}" style="width:70px;min-height:34px" aria-label="Quantité dans chaque minibar"></label>
        <label class="row" style="gap:8px;font-weight:500"><input type="checkbox" id="pfOn" style="width:auto" ${i.online ? 'checked' : ''}> Proposé en option à la réservation sur Nuittea.com</label>
        <label class="row" style="gap:8px;font-weight:500;margin-left:26px"><input type="checkbox" id="pfOnN" style="width:auto" ${i.online_per_night ? 'checked' : ''}> Compté par nuit (ex. petit-déjeuner)</label></details>
      ${it ? `<details style="margin-bottom:10px" id="pfRcD"><summary style="cursor:pointer;font-weight:700">Recette (ingrédients consommés à chaque vente)</summary><div id="pfRc" style="margin-top:8px"><p class="muted">Chargement…</p></div></details>` : ''}
      ${it ? `<div style="border-top:1px solid var(--line);padding-top:10px;margin-bottom:12px"><div style="font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);margin-bottom:6px">Stock · ${it.stock === null ? 'non suivi' : it.stock + ' en stock'}</div>
        <div class="row" style="gap:6px"><button type="button" class="small" data-pmv="in">Entrée</button><button type="button" class="small ghost" data-pmv="loss">Perte</button><button type="button" class="small ghost" data-pmv="adjust">Inventaire</button><button type="button" class="small ghost" id="pfHist">Historique</button></div></div>` : ''}
      <div class="row"><button class="primary" style="flex:1">Enregistrer</button></div></form>`);
  $('modalBody').style.maxWidth = '640px';
  const mg = () => { const p = +$('pfP').value, a = $('pfA').value === '' ? null : +$('pfA').value; $('pfM').textContent = a !== null && p > 0 ? Math.round((p - a) / p * 100) + ' % · ' + money(p - a) : '—'; $('pfM').style.color = a !== null && p > 0 && (p - a) / p < 0.2 ? 'var(--red)' : ''; };
  $('pfP').oninput = mg; $('pfA').oninput = mg; mg();
  sb.from('extra_items').select('subcategory').eq('establishment_id', S.est).not('subcategory', 'is', null).then(({ data }) => { const dl = $('pfSl'); if (dl) dl.innerHTML = [...new Set((data || []).map(x => x.subcategory))].map(x => `<option value="${esc(x)}">`).join(''); });
  let file = null;
  $('pfFile').onchange = () => { file = $('pfFile').files[0]; if (file) $('pfPh').innerHTML = `<img src="${URL.createObjectURL(file)}" alt="" style="width:96px;height:96px;object-fit:cover;border-radius:12px">`; };
  if ($('pfScan')) $('pfScan').onclick = () => scanBarcode((code) => { $('pfB').value = code; });
  const back = () => openXProductForm(it, stats);
  if (it && $('pfRc')) (async () => {
    const [rR, aR] = await Promise.all([sb.from('extra_recipes').select('ingredient_id, qty').eq('item_id', it.id), sb.from('extra_items').select('id,label,stock').eq('establishment_id', S.est).eq('is_active', true).neq('id', it.id).order('label')]);
    const all = aR.data || [], st = { lines: (rR.data || []).map(x => ({ id: x.ingredient_id, qty: Number(x.qty) })) };
    const draw = () => { $('pfRc').innerHTML = `${st.lines.map((l, k) => { const g = all.find(a => a.id === l.id) || {}; return `<div class="row" style="gap:6px;padding:4px 0;flex-wrap:nowrap"><span style="flex:1">${esc(g.label || '?')}${g.stock == null ? ' <span class="muted" style="font-size:12px">(stock non suivi)</span>' : ''}</span><input type="number" min="0.1" step="0.1" value="${l.qty}" data-rcq="${k}" style="width:80px;min-height:34px" aria-label="Quantité"><button type="button" class="small ghost" data-rcx="${k}" aria-label="Retirer">✕</button></div>`; }).join('') || '<p class="muted" style="font-size:13px;margin:0 0 6px">Aucun ingrédient. Exemple : un petit-déjeuner consomme 2 œufs, 1 pain, 1 café.</p>'}
      <div class="row" style="gap:6px;margin-top:6px"><select id="pfRcA" style="flex:1"><option value="">+ Ajouter un ingrédient…</option>${all.filter(a => !st.lines.some(l => l.id === a.id)).map(a => `<option value="${a.id}">${esc(a.label)}</option>`).join('')}</select><button type="button" class="small" id="pfRcS">Enregistrer la recette</button></div>`;
      $('pfRcA').onchange = () => { if ($('pfRcA').value) { st.lines.push({ id: $('pfRcA').value, qty: 1 }); draw(); } };
      document.querySelectorAll('[data-rcq]').forEach(x => x.oninput = () => { st.lines[x.dataset.rcq].qty = +x.value || 0; });
      document.querySelectorAll('[data-rcx]').forEach(x => x.onclick = () => { st.lines.splice(+x.dataset.rcx, 1); draw(); });
      $('pfRcS').onclick = async () => { const { error } = await sb.rpc('extra_recipe_set', { p_item: it.id, p_lines: st.lines.filter(l => l.qty > 0).map(l => ({ ingredient_id: l.id, qty: l.qty })) }); if (error) return toast(errMsg(error), true); toast('Recette enregistrée.'); };
    };
    draw(); if (st.lines.length) $('pfRcD').open = true;
  })();
  document.querySelectorAll('[data-pmv]').forEach(b => b.onclick = () => openStockMove(it, b.dataset.pmv, async () => { const { data } = await sb.from('extra_items').select('*').eq('id', it.id).single(); if (S.view === 'produits') renderProduits(); openXProductForm(data || it, stats); }, back));
  if ($('pfHist')) $('pfHist').onclick = () => openStockHist(it, back);
  $('pfF').onsubmit = async (e) => { e.preventDefault();
    const num = (id) => { const x = $(id) && $(id).value.trim(); return x === '' || x == null ? null : Math.max(0, +x); };
    const row = { label: $('pfL').value.trim(), description: $('pfD').value.trim() || null, category: $('pfC').value, subcategory: $('pfS').value.trim() || null, barcode: $('pfB').value.trim() || null,
      price: num('pfP') || 0, unit_cost: num('pfA'), promo_price: num('pfPP'), promo_from: $('pfPF').value || null, promo_to: $('pfPT').value || null,
      happy_price: num('pfHP'), happy_start: $('pfHS').value || null, happy_end: $('pfHE').value || null,
      alert_qty: $('pfAl').value === '' ? null : parseInt($('pfAl').value, 10), sell_pos: $('pfPos').checked, in_minibar: $('pfMb').checked, minibar_qty: Math.max(0, Math.min(50, parseInt($('pfMbQ').value, 10) || 1)), online: $('pfOn').checked, online_per_night: $('pfOnN').checked };
    if (row.promo_from && row.promo_to && row.promo_to < row.promo_from) return toast('La fin de la promotion précède son début.', true);
    if (row.promo_price != null && row.price > 0 && row.promo_price >= row.price) return toast('Le prix promo doit être inférieur au prix de vente.', true);
    if (row.happy_price != null && (!row.happy_start || !row.happy_end)) return toast('Indiquez les heures de début et de fin du happy hour.', true);
    if (row.happy_price != null && row.price > 0 && row.happy_price >= row.price) return toast('Le prix happy hour doit être inférieur au prix de vente.', true);
    if (!$('pfF').dataset.ok) {
      const warn = !row.price && row.sell_pos ? 'Prix de vente à 0 F : le produit sera vendu gratuitement en caisse.' : row.unit_cost != null && row.price > 0 && row.unit_cost > row.price ? `Prix d’achat (${money(row.unit_cost)}) supérieur au prix de vente (${money(row.price)}) : vente à perte. Vérifiez qu’il s’agit du prix d’une seule unité.` : '';
      if (warn) { $('pfF').dataset.ok = 1; return toast(warn + ' Enregistrez de nouveau pour confirmer.', true); }
    }
    const btn = e.submitter; if (btn) btn.disabled = true;
    let id = it && it.id, error;
    if (it) ({ error } = await sb.from('extra_items').update(row).eq('id', it.id));
    else { const sv = $('pfQ').value.trim(); const res = await sb.from('extra_items').insert({ ...row, organization_id: S.org, establishment_id: S.est, stock: sv === '' ? null : Math.max(0, parseInt(sv, 10) || 0) }).select('id').single(); error = res.error; id = res.data && res.data.id; }
    if (error) { if (btn) btn.disabled = false; return toast(errMsg(error), true); }
    if (file && id) { try { const url = await uploadExtraPhoto(file, id); await sb.from('extra_items').update({ photo_url: url }).eq('id', id); } catch (x) { toast('Produit enregistré, mais la photo n’a pas pu être envoyée : ' + errMsg(x), true); } }
    closeModal(); toast('Produit enregistré.'); if (S.view === 'produits') renderProduits(); };
}
function openStarter(items){
  const have = new Set(items.map(i => i.label.toLowerCase()));
  const list = XSTARTER.filter(([l]) => !have.has(l.toLowerCase()));
  if (!list.length) return toast('Tous les produits de la liste type sont déjà dans votre catalogue.');
  modal(`<h2 style="font-size:22px;margin:0 0 4px">Liste type d’hôtel</h2><p class="muted" style="margin:0 0 10px">Cochez les produits que vous vendez et indiquez votre prix. Aucun prix n’est imposé.</p>
    <form id="stF"><input id="stQ" placeholder="Rechercher un produit…" autocomplete="off" style="margin-bottom:8px"><div style="max-height:56vh;overflow:auto" id="stL">${list.map(([l, c, sc], k) => `${k === 0 || list[k - 1][1] !== c ? `<div class="row between" data-sh="${c}" style="margin:12px 0 4px"><strong style="font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)">${XCAT[c]}</strong><button type="button" class="small ghost" data-sall="${c}">Tout cocher</button></div>` : ''}<div data-srow="${k}" data-st="${esc((l + ' ' + (sc || '') + ' ' + XCAT[c]).toLowerCase())}" class="row" style="gap:8px;padding:6px 0;border-bottom:1px solid var(--line);flex-wrap:nowrap"><input type="checkbox" data-sk="${k}" style="width:auto" aria-label="${esc(l)}"><span style="flex:1">${esc(l)}<span class="muted" style="font-size:12px"> · ${sc ? esc(sc) : XCAT[c]}</span></span><input type="number" min="0" data-sp="${k}" placeholder="Prix" style="width:110px;min-height:38px" aria-label="Prix de ${esc(l)}"></div>`).join('')}</div>
    <div class="row" style="margin-top:12px"><button class="primary">Ajouter la sélection</button><button type="button" class="ghost" data-close>Annuler</button></div></form>`);
  document.querySelectorAll('[data-sp]').forEach(x => x.oninput = () => { const c = document.querySelector(`[data-sk="${x.dataset.sp}"]`); if (x.value) c.checked = true; });
  $('stQ').oninput = () => { const q = $('stQ').value.trim().toLowerCase(); document.querySelectorAll('[data-srow]').forEach(r => { r.style.display = !q || r.dataset.st.includes(q) ? '' : 'none'; }); };
  document.querySelectorAll('[data-sall]').forEach(b => b.onclick = () => { const ks = list.map((x, k) => x[1] === b.dataset.sall ? k : -1).filter(k => k >= 0); const all = ks.every(k => document.querySelector(`[data-sk="${k}"]`).checked); ks.forEach(k => { document.querySelector(`[data-sk="${k}"]`).checked = !all; }); b.textContent = all ? 'Tout cocher' : 'Tout décocher'; });
  $('stF').onsubmit = async (e) => { e.preventDefault();
    const rows = list.map(([l, c, sc], k) => ({ l, c, sc, on: document.querySelector(`[data-sk="${k}"]`).checked, p: document.querySelector(`[data-sp="${k}"]`).value })).filter(x => x.on);
    if (!rows.length) return toast('Cochez au moins un produit.', true);
    if (rows.some(x => x.p === '')) return toast('Indiquez le prix de chaque produit coché.', true);
    const { error } = await sb.from('extra_items').insert(rows.map(x => ({ organization_id: S.org, establishment_id: S.est, label: x.l, category: x.c, subcategory: x.sc || null, price: Math.max(0, +x.p) })));
    if (error) return toast(errMsg(error), true); closeModal(); toast(plur(rows.length, 'produit ajouté', 'produits ajoutés') + '.'); renderProduits(); };
}
function openBulkPrice(items){
  modal(`<h2 style="font-size:22px;margin:0 0 10px">Modifier les prix en groupe</h2><form id="bpF">
    <div class="row"><div class="field" style="flex:1 1 140px"><label for="bpC">Produits</label><select id="bpC"><option value="">Tous les produits actifs</option>${Object.entries(XCAT).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
      <div class="field" style="flex:1 1 120px"><label for="bpP">Variation (%)</label><input id="bpP" type="number" step="1" min="-90" max="300" required placeholder="+10 ou -5"></div>
      <div class="field" style="flex:1 1 140px"><label for="bpR">Arrondi</label><select id="bpR"><option value="50">aux 50 F</option><option value="100">aux 100 F</option><option value="1">au franc</option></select></div></div>
    <p class="muted" id="bpPrev" style="font-size:13px"></p><div class="row"><button class="primary">Appliquer</button><button type="button" class="ghost" data-close>Annuler</button></div></form>`);
  const sel = () => items.filter(i => i.is_active && (!$('bpC').value || i.category === $('bpC').value));
  const np = (p) => { const r = +$('bpR').value; return Math.max(0, Math.round(p * (1 + (+$('bpP').value || 0) / 100) / r) * r); };
  const prev = () => { const s = sel(); $('bpPrev').textContent = s.length ? `${plur(s.length, 'produit', 'produits')} · ex. ${s[0].label} : ${money(s[0].price)} → ${money(np(Number(s[0].price)))}` : 'Aucun produit.'; };
  ['bpC', 'bpP', 'bpR'].forEach(x => $(x).oninput = prev); prev();
  $('bpF').onsubmit = async (e) => { e.preventDefault(); const s = sel(); if (!s.length) return;
    const res = await Promise.all(s.map(i => sb.from('extra_items').update({ price: np(Number(i.price)) }).eq('id', i.id)));
    const bad = res.find(x => x.error); if (bad) return toast(errMsg(bad.error), true); closeModal(); toast('Prix mis à jour.'); renderProduits(); };
}
async function openCount(id){
  const [cR, lR, iR] = await Promise.all([sb.from('extra_counts').select('*').eq('id', id).single(), sb.from('extra_count_lines').select('*').eq('count_id', id), sb.from('extra_items').select('id,label,category,photo_url').eq('establishment_id', S.est)]);
  if (cR.error) return toast(errMsg(cR.error), true);
  const c = cR.data, names = Object.fromEntries((iR.data || []).map(i => [i.id, i])), lines = (lR.data || []).sort((a, b) => (names[a.item_id] || {}).label > (names[b.item_id] || {}).label ? 1 : -1);
  const editable = c.status === 'open' && can(['owner', 'admin', 'manager']);
  const done = () => lines.filter(l => l.counted !== null).length;
  const gapV = () => lines.reduce((a, l) => a + (l.counted === null ? 0 : (l.expected - l.counted) * Number(l.unit_cost || 0)), 0);
  const draw = () => {
    modal(`<div class="row between" style="margin-bottom:6px;flex-wrap:nowrap"><h2 style="font-size:21px">${esc(c.label)}</h2><button type="button" class="small ghost" id="ctBack">Fermer</button></div>
      <div class="atrack" style="background:var(--bg);margin-bottom:6px"><i style="width:${lines.length ? done() / lines.length * 100 : 0}%"></i></div>
      <p class="muted" style="margin:0 0 10px;font-size:13px">${done()} / ${lines.length} comptés · écart valorisé : <strong style="color:${gapV() > 0 ? 'var(--red)' : 'inherit'}">${money(gapV())}</strong></p>
      ${editable ? '<input id="ctQ" type="search" placeholder="Rechercher un article" style="margin-bottom:8px">' : ''}
      <div style="max-height:52vh;overflow:auto" id="ctList">${lines.map(l => { const n = names[l.item_id] || {}, d = l.counted === null ? null : l.counted - l.expected;
        return `<div class="row ctl" data-name="${esc((n.label || '').toLowerCase())}" style="gap:8px;padding:8px 0;border-bottom:1px solid var(--line);flex-wrap:nowrap">
          <span style="flex:1;min-width:0"><strong>${esc(n.label || 'Article')}</strong><div class="muted" style="font-size:12px">attendu ${l.expected}${d !== null && d !== 0 ? ` · <b style="color:${d < 0 ? 'var(--red)' : 'var(--green)'}">${d > 0 ? '+' : ''}${d}</b>` : d === 0 ? ' · ✓' : ''}</div></span>
          ${editable ? `<button type="button" class="small ghost" data-cm="${l.id}" aria-label="Moins">−</button><input type="number" min="0" inputmode="numeric" data-cl="${l.id}" value="${l.counted ?? ''}" placeholder="?" style="width:72px;min-height:40px;text-align:center"><button type="button" class="small ghost" data-cp="${l.id}" aria-label="Plus">+</button><button type="button" class="small ghost" data-ce="${l.id}" title="Égal à l’attendu">=</button>` : `<strong>${l.counted ?? '—'}</strong>`}</div>`; }).join('')}</div>
      ${editable ? `<div class="row" style="margin-top:12px"><button type="button" class="primary" id="ctClose" style="flex:1">Clôturer et ajuster le stock</button><button type="button" class="ghost" id="ctCancel">Abandonner</button></div><p class="muted" style="font-size:12px;margin:6px 0 0">Les articles non comptés gardent leur stock actuel. Le comptage est enregistré au fur et à mesure.</p>` : ''}`);
    $('modalBody').style.maxWidth = '620px';
    $('ctBack').onclick = () => { closeModal(); if (S.view === 'produits') renderProduits(); };
    if (!editable) return;
    const save = async (lid, val) => { const l = lines.find(x => x.id === lid); const v = val === '' || val == null ? null : Math.max(0, parseInt(val, 10) || 0);
      const { error } = await sb.rpc('extra_count_set', { p_line: lid, p_counted: v }); if (error) return toast(errMsg(error), true); l.counted = v; const sc = $('ctList').scrollTop; draw(); $('ctList').scrollTop = sc; };
    document.querySelectorAll('[data-cl]').forEach(x => x.onchange = () => save(x.dataset.cl, x.value));
    document.querySelectorAll('[data-cp]').forEach(x => x.onclick = () => { const l = lines.find(y => y.id === x.dataset.cp); save(l.id, (l.counted ?? 0) + 1); });
    document.querySelectorAll('[data-cm]').forEach(x => x.onclick = () => { const l = lines.find(y => y.id === x.dataset.cm); save(l.id, Math.max(0, (l.counted ?? l.expected) - 1)); });
    document.querySelectorAll('[data-ce]').forEach(x => x.onclick = () => { const l = lines.find(y => y.id === x.dataset.ce); save(l.id, l.expected); });
    $('ctQ').oninput = () => { const q = $('ctQ').value.toLowerCase(); document.querySelectorAll('.ctl').forEach(r => r.style.display = !q || r.dataset.name.includes(q) ? '' : 'none'); };
    $('ctClose').onclick = async () => { if (!done()) return toast('Aucun article compté.', true); const b = $('ctClose'); if (!b.dataset.c) { b.dataset.c = 1; b.textContent = `Confirmer : ${done()} article(s), écart ${money(gapV())}`; return; }
      const { data, error } = await sb.rpc('extra_count_close', { p_count: c.id }); if (error) return toast(errMsg(error), true);
      closeModal(); toast(`Inventaire clôturé : ${plur(data.gaps, 'écart', 'écarts')}${data.loss - data.gain > 0 ? ', démarque ' + money(data.loss - data.gain) : ''}.`); renderProduits(); };
    $('ctCancel').onclick = async () => { const b = $('ctCancel'); if (!b.dataset.c) { b.dataset.c = 1; b.textContent = 'Confirmer l’abandon'; return; }
      const { error } = await sb.rpc('extra_count_cancel', { p_count: c.id }); if (error) return toast(errMsg(error), true); closeModal(); renderProduits(); };
  };
  draw();
}
function openReception(items){
  const st = { lines: [] };
  const draw = () => {
    const total = st.lines.reduce((a, l) => a + (l.qty || 0) * (l.cost || 0), 0);
    modal(`<h2 style="font-size:22px;margin:0 0 10px">Réception de marchandises</h2><form id="rvF">
      <div class="row"><div class="field" style="flex:2 1 180px"><label for="rvS">Fournisseur</label><input id="rvS" maxlength="80" value="${esc(st.sup || '')}" placeholder="Ex. : Solibra, grossiste…"></div><div class="field" style="flex:1 1 120px"><label for="rvR">N° de bon</label><input id="rvR" maxlength="60" value="${esc(st.ref || '')}" placeholder="Facultatif"></div></div>
      <div class="row" style="gap:6px;align-items:flex-end"><div style="flex:1 1 200px"><label for="rvI">Ajouter un article</label><select id="rvI"><option value="">Choisir…</option>${items.filter(i => !st.lines.some(l => l.id === i.id)).map(i => `<option value="${i.id}">${esc(i.label)}</option>`).join('')}</select></div></div>
      <div style="margin:10px 0;max-height:40vh;overflow:auto">${st.lines.map((l, k) => `<div class="row" style="gap:6px;padding:6px 0;border-bottom:1px solid var(--line);flex-wrap:nowrap"><span style="flex:1;min-width:0">${esc(l.label)}</span><input type="number" min="1" data-rq="${k}" value="${l.qty || ''}" placeholder="Qté" style="width:72px;min-height:38px" aria-label="Quantité"><input type="number" min="0" data-rc="${k}" value="${l.cost ?? ''}" placeholder="Prix unitaire" aria-label="Prix d’achat unitaire" style="width:100px;min-height:38px" aria-label="Prix d'achat"><button type="button" class="small ghost" data-rx="${k}" aria-label="Retirer">✕</button></div>`).join('') || '<p class="muted">Aucun article.</p>'}</div>
      <p class="muted" style="font-size:12px;margin:0 0 4px">Quantité en unités vendues (bouteilles, pièces) · prix d’achat d’une seule unité.</p><p style="margin:0 0 10px"><strong id="rvT">Total : ${money(total)}</strong></p>
      <div class="row"><button class="primary">Enregistrer la réception</button><button type="button" class="ghost" data-close>Annuler</button></div>
      <p class="muted" style="font-size:12px;margin:6px 0 0">Le stock augmente et le prix d’achat devient le coût moyen. Pensez à enregistrer le paiement du fournisseur dans les dépenses.</p></form>`);
    const keep = () => { st.sup = $('rvS').value; st.ref = $('rvR').value; };
    $('rvI').onchange = () => { keep(); const i = items.find(x => x.id === $('rvI').value); if (i) st.lines.push({ id: i.id, label: i.label, price: Number(i.price) || 0, qty: null, cost: i.unit_cost != null ? Number(i.unit_cost) : null }); draw(); };
    const tt = () => { $('rvT').textContent = 'Total : ' + money(st.lines.reduce((a, l) => a + (l.qty || 0) * (l.cost || 0), 0)); };
    document.querySelectorAll('[data-rq]').forEach(x => x.oninput = () => { st.lines[x.dataset.rq].qty = parseInt(x.value, 10) || null; tt(); });
    document.querySelectorAll('[data-rc]').forEach(x => x.oninput = () => { st.lines[x.dataset.rc].cost = x.value === '' ? null : +x.value; tt(); });
    document.querySelectorAll('[data-rx]').forEach(x => x.onclick = () => { keep(); st.lines.splice(+x.dataset.rx, 1); draw(); });
    $('rvF').onsubmit = async (e) => { e.preventDefault(); keep();
      if (!st.lines.length || st.lines.some(l => !l.qty)) return toast('Indiquez la quantité de chaque article.', true);
      const odd = st.lines.filter(l => l.cost != null && l.price > 0 && l.cost > l.price);
      if (odd.length && !$('rvF').dataset.ok) { $('rvF').dataset.ok = 1; return toast(`${odd.map(l => l.label).join(', ')} : prix d’achat unitaire supérieur au prix de vente. Saisissez le prix d’une seule unité (pas le total du bon), ou validez de nouveau si c’est voulu.`, true); }
      const { error } = await sb.rpc('extra_reception', { p_est: S.est, p_supplier: st.sup, p_reference: st.ref, p_lines: st.lines.map(l => ({ item_id: l.id, qty: l.qty, unit_cost: l.cost })) });
      if (error) return toast(errMsg(error), true); closeModal(); toast('Réception enregistrée, stock mis à jour.'); S._pTab = 'receptions'; renderProduits(); };
  };
  draw();
}
const GAP_REASONS = ['Erreur de monnaie rendue', 'Dépense non enregistrée', 'Erreur de saisie', 'Paiement noté en espèces par erreur', 'Billet manquant / perte'];
const CASH_DENOMS = [[10000,'b'],[5000,'b'],[2000,'b'],[1000,'b'],[500,'b'],[500,'p'],[250,'p'],[200,'p'],[100,'p'],[50,'p'],[25,'p'],[10,'p'],[5,'p']];
function openClosure(sess, expected, done){
  const st = { reason: '', other: '' }; const notes = !!cashOpts().cash_notes && (S.currency || 'XOF') === 'XOF';
  modal(`<h2 style="font-size:24px;margin-bottom:12px">Clôture de caisse</h2>
    <div class="row between card" style="background:var(--green-l);margin:0 0 14px;padding:14px 16px"><span style="font-weight:600">Attendu en espèces</span><strong style="font-family:var(--display);font-size:26px">${money(expected)}</strong></div>
    <form id="clF"><label for="clAmt" style="font-weight:700">${notes ? 'Comptez les billets et pièces du tiroir' : 'Espèces comptées dans le tiroir'}</label>
      <div class="row" style="gap:8px;flex-wrap:nowrap;margin-top:6px"><input id="clAmt" inputmode="numeric" autocomplete="off" placeholder="${notes ? 'Total calculé' : 'Montant compté'}" ${notes ? 'readonly' : ''} style="flex:1;min-width:0;font-size:24px;font-weight:700;min-height:56px">
        ${notes ? '' : '<button type="button" class="ghost" id="clExact" style="white-space:nowrap;min-height:56px">✓ Montant exact</button>'}</div>
      ${notes ? `<div class="cl-notes">${CASH_DENOMS.map(([v, t], i) => `<label class="cl-n"><span>${t === 'p' ? 'Pièce' : 'Billet'} <b>${new Intl.NumberFormat('fr-FR').format(v).replace(/[\u202f\u00a0]/g, ' ')}</b></span><input type="number" min="0" inputmode="numeric" data-dn="${i}" placeholder="0" aria-label="Nombre de ${t === 'p' ? 'pièces' : 'billets'} de ${v}"></label>`).join('')}</div>` : ''}
      <div id="clRes" style="margin:14px 0"></div>
      <p class="muted" style="font-size:12px;margin:0 0 12px">En cas d’écart, le propriétaire est alerté et le retrouve dans Contrôle.</p>
      <div class="row"><button class="primary" id="clGo" style="flex:1;min-height:52px">Clôturer la caisse</button><button type="button" class="ghost" data-close>Annuler</button></div></form>`);
  const val = () => { const v = String($('clAmt').value).replace(/[^\d]/g, ''); return v === '' ? null : Number(v); };
  const draw = () => {
    const t = val(), box = $('clRes');
    if (t === null) { box.innerHTML = ''; return; }
    const g = t - expected;
    if (g === 0) { box.innerHTML = `<div class="card" style="background:var(--ok-l);border-color:var(--ok);margin:0;padding:14px 16px;font-weight:700;color:var(--ok)"> Caisse juste — aucun écart</div>`; return; }
    box.innerHTML = `<div class="card" style="background:${g < 0 ? 'var(--red-l)' : 'var(--amber-l)'};border-color:${g < 0 ? 'var(--red)' : 'var(--amber)'};margin:0;padding:14px 16px">
        <div class="row between" style="flex-wrap:nowrap"><strong> ${g < 0 ? 'Il manque' : 'Il y a en trop'}</strong><strong style="font-size:22px;color:${g < 0 ? 'var(--red)' : 'var(--amber)'}">${g < 0 ? '−' : '+'}${money(Math.abs(g))}</strong></div>
        <div style="font-size:13px;font-weight:700;margin:10px 0 6px">Motif de l’écart</div>
        <div class="row" style="gap:6px">${[...GAP_REASONS, 'Autre…'].map(r => `<button type="button" class="small ${st.reason === r ? '' : 'ghost'}" data-gr="${esc(r)}">${esc(r)}</button>`).join('')}</div>
        ${st.reason === 'Autre…' ? `<input id="clOther" maxlength="300" placeholder="Précisez le motif" value="${esc(st.other)}" style="margin-top:8px">` : ''}</div>`;
    box.querySelectorAll('[data-gr]').forEach(b => b.onclick = () => { st.reason = b.dataset.gr; draw(); if ($('clOther')) $('clOther').focus(); });
    if ($('clOther')) $('clOther').oninput = () => { st.other = $('clOther').value; };
  };
  $('clAmt').oninput = () => { const v = val(); $('clAmt').value = v === null ? '' : new Intl.NumberFormat('fr-FR').format(v).replace(/[  ]/g, ' '); draw(); };
  if ($('clExact')) $('clExact').onclick = () => { $('clAmt').value = new Intl.NumberFormat('fr-FR').format(expected).replace(/[  ]/g, ' '); draw(); };
  const detail = () => CASH_DENOMS.map(([v, t], i) => ({ v, t, n: +(document.querySelector(`[data-dn="${i}"]`) || {}).value || 0 })).filter(x => x.n > 0);
  document.querySelectorAll('[data-dn]').forEach(x => x.oninput = () => { const d = detail(); const tot = d.reduce((a, x) => a + x.v * x.n, 0); $('clAmt').value = d.length ? new Intl.NumberFormat('fr-FR').format(tot).replace(/[\u202f\u00a0]/g, ' ') : ''; draw(); });
  setTimeout(() => (notes ? document.querySelector('[data-dn="0"]') : $('clAmt')).focus(), 50);
  $('clF').onsubmit = async (e) => { e.preventDefault();
    const t = val(); if (t === null) return toast('Saisissez le montant compté, ou touchez « Montant exact ».', true);
    let reason = null;
    if (t !== expected) { reason = st.reason === 'Autre…' ? st.other.trim() : st.reason; if (!reason) return toast('Choisissez le motif de l’écart.', true); }
    $('clGo').disabled = true;
    const { data, error } = await sb.from('cash_sessions').update({ status: 'closed', counted_balance: t, counted_detail: notes ? { mode: 'billets', detail: detail() } : { mode: 'montant' }, gap_reason: reason }).eq('id', sess.id).select('*').single();
    if (error) { $('clGo').disabled = false; return toast(errMsg(error), true); }
    const g = t - expected;
    modal(`<div style="text-align:center"><div style="width:64px;height:64px;border-radius:50%;background:${g === 0 ? 'var(--ok-l)' : 'var(--amber-l)'};display:grid;place-items:center;margin:0 auto 10px;font-size:30px">${g === 0 ? '✓' : '!'}</div>
      <h2 style="font-size:24px;margin-bottom:6px">Caisse clôturée</h2>
      <p style="margin:0">Compté <strong>${money(t)}</strong> · attendu ${money(expected)}</p>
      <p style="margin:4px 0 0;font-weight:700;color:${g === 0 ? 'var(--ok)' : g < 0 ? 'var(--red)' : 'var(--amber)'}">${g === 0 ? 'Aucun écart' : 'Écart ' + (g < 0 ? '−' : '+') + money(Math.abs(g)) + ' · ' + esc(reason)}</p></div>
      <div class="row" style="margin-top:16px"><button class="primary" id="clZ" style="flex:1"> Imprimer le ticket Z</button><button class="ghost" id="clP" style="flex:1">Rapport détaillé</button></div>
      <button class="ghost" data-close style="width:100%;margin-top:8px">Fermer</button>
      <p class="muted" style="font-size:12px;text-align:center;margin:10px 0 0">Le résumé reste consultable dans l’historique des clôtures.</p>`);
    $('clZ').onclick = () => printZ(data);
    $('clP').onclick = () => printClosure(data);
    if (prnCfg('caisse').auto) printZ(data);
    done(); };
}
async function closureData(s){
  const { data: mv } = await sb.from('cash_movements').select('*').eq('establishment_id', s.establishment_id).gte('created_at', s.opened_at).lte('created_at', s.closed_at || new Date().toISOString()).order('created_at');
  const rows = mv || [], cash = rows.filter(m => m.session_id === s.id);
  const sum = (arr, k) => arr.filter(m => k.includes(m.kind)).reduce((a, m) => a + Number(m.amount), 0);
  const expected = Number(s.opening_balance) + sum(cash, ['payment','income']) - sum(cash, OUT_KINDS);
  const byM = Object.keys(PMETHOD).map(k => [k, sum(rows.filter(m => m.method === k), ['payment','income'])]).filter(x => x[1] > 0);
  return { rows, cash, sum, expected, byM, totalIn: sum(rows, ['payment','income']) };
}
async function printZ(s){
  await teamNames();
  const d = await closureData(s); const est = S.ests.find(x => x.id === s.establishment_id) || {};
  const gap = Number(s.counted_balance || 0) - d.expected;
  const html = () => { const w = openDocWin(); if (!w) return toast("Autorisez l'ouverture de fenêtres pour imprimer.", true);
    const row = (k, v, b) => `<div class="tk-row"><span>${k}</span>${b ? `<b>${v}</b>` : `<span class="v">${v}</span>`}</div>`;
    const cd = new Date(s.closed_at || Date.now()), od = new Date(s.opened_at);
    w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Ticket Z</title><style>body{font:13px/1.45 "Inter",system-ui,sans-serif;color:#000;max-width:300px;margin:12px auto;padding:0 8px}h1{text-align:center;font-size:17px;margin:0}.m{color:#444;font-size:11px}${printCss('ticket')}</style></head><body>
      ${rcptHead(est)}
      <div class="tk-band">Ticket Z · Clôture de caisse</div>
      <div class="tk-meta"><div><span>Ouverture</span><b>${od.toLocaleDateString('fr-FR')} ${od.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</b></div><div><span>Clôture</span><b>${cd.toLocaleDateString('fr-FR')} ${cd.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</b></div><div><span>Ouverte par</span><b>${esc(who(s.opened_by))}</b></div><div><span>Clôturée par</span><b>${esc(who(s.closed_by))}</b></div></div>
      <div class="tk-sec">Encaissements par moyen</div>
      ${d.byM.map(([k, v]) => row(PMETHOD[k], money(v))).join('') || row('Aucun encaissement', '—')}
      <div class="tk-total"><span>Total encaissé</span><b>${money(d.totalIn)}</b></div>
      <div class="tk-sec">Espèces en caisse</div>
      ${row('Fond de caisse', money(s.opening_balance))}${row('+ Entrées en espèces', money(d.sum(d.cash, ['payment', 'income'])))}${row('− Dépenses', money(d.sum(d.cash, ['expense'])))}${row('− Remboursements', money(d.sum(d.cash, ['refund'])))}${row('− Versements', money(d.sum(d.cash, ['deposit'])))}${d.sum(d.cash, ['transfer_out']) ? row('− Transferts vers une autre caisse', money(d.sum(d.cash, ['transfer_out']))) : ''}
      ${row('Attendu', money(d.expected), true)}${row('Compté', money(s.counted_balance), true)}
      <div class="tk-gap"><span>Écart</span><span>${gap === 0 ? '0 · juste' : (gap < 0 ? '−' : '+') + money(Math.abs(gap))}</span></div>
      ${s.gap_reason ? `<p class="m">Motif de l’écart : ${esc(s.gap_reason)}</p>` : ''}
      <p class="m" style="text-align:center;margin-top:8px">${plur(d.rows.length, 'opération', 'opérations')} · Édité le ${new Date().toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</p>
      <div class="tk-sign"><div>Caissier</div><div>Responsable</div></div><script>window.onload=()=>window.print()<\/script></body></html>`); w.document.close(); };
  printDocument('caisse', (width) => { const e = new Esc(width).align('center').bold(true).size(1, 2).line(est.name || 'Nuittea Manager').size(1, 1).line('TICKET Z - CLOTURE').bold(false)
      .line(new Date(s.closed_at || Date.now()).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })).line('par ' + who(s.closed_by)).align('left').rule().bold(true).line('ENCAISSEMENTS').bold(false);
    d.byM.forEach(([k, v]) => e.pair(PMETHOD[k], moneyTxt(v))); e.rule().bold(true).pair('TOTAL', moneyTxt(d.totalIn)).bold(false).rule().bold(true).line('ESPECES').bold(false)
      .pair('Fond de caisse', moneyTxt(s.opening_balance)).pair('Depenses', '-' + moneyTxt(d.sum(d.cash, ['expense']))).pair('Remboursements', '-' + moneyTxt(d.sum(d.cash, ['refund']))).pair('Versements', '-' + moneyTxt(d.sum(d.cash, ['deposit'])))
      .rule().pair('Attendu', moneyTxt(d.expected)).pair('Compte', moneyTxt(s.counted_balance)).bold(true).pair('ECART', gap === 0 ? '0' : (gap < 0 ? '-' : '+') + moneyTxt(Math.abs(gap))).bold(false);
    if (s.gap_reason) e.wrap('Motif : ' + s.gap_reason);
    return e.line(d.rows.length + ' operation(s)').raw(0x0A, 0x0A).line('Signature : ____________').feed(4).cut().bytes(); }, html);
}
async function printClosure(s){
  const w = openDocWin(); if (!w) return toast("Autorisez l'ouverture de fenêtres pour imprimer.", true);
  await teamNames();
  const { data: mv } = await sb.from('cash_movements').select('*').eq('establishment_id', s.establishment_id).gte('created_at', s.opened_at).lte('created_at', s.closed_at || new Date().toISOString()).order('created_at');
  const rows = mv || [], cash = rows.filter(m => m.session_id === s.id);
  const sum = (arr, k) => arr.filter(m => k.includes(m.kind)).reduce((a, m) => a + Number(m.amount), 0);
  const expected = Number(s.opening_balance) + sum(cash, ['payment','income']) - sum(cash, OUT_KINDS);
  const est = S.ests.find(x => x.id === s.establishment_id) || {};
  const det = s.counted_detail || {};
  const byM = Object.keys(PMETHOD).map(k => [k, sum(rows.filter(m => m.method === k), ['payment','income'])]).filter(x => x[1] > 0);
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Clôture de caisse</title><style>body{max-width:780px;margin:30px auto;padding:0 20px}${['80', '58'].includes(getFmt('ticket')) ? printCss('ticket') : printCss('doc')}</style></head><body>
    ${['80', '58'].includes(getFmt('ticket')) ? `<h1>Clôture de caisse — ${esc(est.name || '')}</h1>` : docHead(est, 'Clôture de caisse', '', s.closed_at ? new Date(s.closed_at).toLocaleDateString('fr-FR', { dateStyle: 'long' }) : '')}
    <p>Ouverte le ${new Date(s.opened_at).toLocaleString('fr-FR')} par ${esc(who(s.opened_by))}<br>Clôturée le ${s.closed_at ? new Date(s.closed_at).toLocaleString('fr-FR') : '—'} par ${esc(who(s.closed_by))}</p>
    <h2>Espèces</h2><table><tr><td>Fond de caisse</td><td class="r">${money(s.opening_balance)}</td></tr><tr><td>Entrées en espèces</td><td class="r">${money(sum(cash, ['payment','income']))}</td></tr>
    <tr><td>Dépenses en espèces</td><td class="r">−${money(sum(cash, ['expense']))}</td></tr><tr><td>Remboursements</td><td class="r">−${money(sum(cash, ['refund']))}</td></tr><tr><td>Versements banque</td><td class="r">−${money(sum(cash, ['deposit']))}</td></tr>
    <tr class="tot"><td>Attendu</td><td class="r">${money(expected)}</td></tr><tr><td><strong>Compté</strong></td><td class="r"><strong>${money(s.counted_balance)}</strong></td></tr>
    </table>${(() => { const g = Number(s.counted_balance || 0) - expected; return `<div class="gap ${g === 0 ? 'ok' : 'ko'}"><span>Écart de caisse</span><span>${g === 0 ? 'Aucun · caisse juste' : (g < 0 ? '−' : '+') + money(Math.abs(g))}</span></div>`; })()}${s.gap_reason ? `<p class="m">Motif de l’écart : ${esc(s.gap_reason)}</p>` : ''}
    ${s.counted_detail && s.counted_detail.mode === 'billets' && (s.counted_detail.detail || []).length ? `<h2>Comptage par billets et pièces</h2><table>${s.counted_detail.detail.map(d => `<tr><td>${d.t === 'p' ? 'Pièce' : 'Billet'} ${money(d.v)} × ${d.n}</td><td class="r">${money(d.v * d.n)}</td></tr>`).join('')}</table>` : Object.keys(det).filter(k => DENOMS.includes(+k) || k === 'pieces').length ? `<h2>Comptage</h2><table>${DENOMS.map(d => `<tr><td>${money(d)} × ${det[d] || 0}</td><td class="r">${money(d * (det[d] || 0))}</td></tr>`).join('')}<tr><td>Pièces</td><td class="r">${money(det.pieces || 0)}</td></tr></table>` : ''}
    <h2>Encaissements par moyen</h2><table>${byM.map(([k, v]) => `<tr><td>${PMETHOD[k]}</td><td class="r">${money(v)}</td></tr>`).join('') || '<tr><td>Aucun</td><td></td></tr>'}</table>
    <h2>Détail des opérations</h2><table><tr><th>Heure</th><th>Opération</th><th>Moyen</th><th>Par</th><th class="r">Montant</th></tr>${rows.map(m => `<tr><td>${hm(m.created_at)}</td><td>${KIND[m.kind]} · ${esc(m.label)}</td><td>${PMETHOD[m.method]}</td><td>${esc(who(m.created_by))}</td><td class="r">${OUT_KINDS.includes(m.kind) ? '−' : ''}${money(m.amount)}</td></tr>`).join('')}</table>
    <div class="sig"><div>Caissier</div><div>Propriétaire / gérant</div></div>
    ${docFoot('Document interne — clôture de caisse')}
    <script>window.onload=()=>window.print()<\/script></body></html>`);
  w.document.close();
}
