// Nuittea Manager : partie « page », chargée à la demande par index.html (voir mod()).
const slugify = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
const HIGHLIGHTS = ['Wi-Fi gratuit','Climatisation','Parking gratuit','Piscine','Petit-déjeuner','Restaurant','Bar','Groupe électrogène','Sécurité 24h/24','Navette aéroport','Vue mer','Jardin','Salle de réunion','Ménage quotidien','Cuisine équipée','Proche plage'];
async function locLabel(id){
  if (!id) return '';
  const parts = []; let cur = id;
  for (let i = 0; i < 3 && cur; i++) { const { data } = await sb.from('localities').select('id,name,parent_id,kind,status').eq('id', cur).maybeSingle(); if (!data) break; parts.push(data.name + (data.status === 'propose' ? ' (en attente de validation)' : '')); cur = data.parent_id; }
  return parts.join(', ');
}
async function locWidget(box, e, canEdit){
  const st = { id: e.locality_id || null, label: await locLabel(e.locality_id), lat: e.latitude, lng: e.longitude, landmark: e.landmark || '', kind: null };
  if (st.id) { const { data } = await sb.from('localities').select('kind').eq('id', st.id).maybeSingle(); st.kind = data && data.kind; }
  let map = null, marker = null, timer = null;
  const draw = () => {
    box.innerHTML = `
      <div class="field" style="position:relative"><label for="locQ">Ville, commune ou quartier</label>
        <input id="locQ" autocomplete="off" placeholder="Tapez : Cocody, Riviera, Zone 4, Bassam…" value="${esc(st.label)}" ${canEdit ? '' : 'disabled'}>
        <div id="locSug" class="loc-sug hidden" role="listbox"></div></div>
      ${canEdit ? `<div class="row" style="gap:8px;margin:-4px 0 12px;flex-wrap:wrap"><button type="button" class="small" id="locGps">Utiliser ma position actuelle</button>
        ${st.id && st.kind !== 'quartier' ? `<button type="button" class="small ghost" id="locNew">Mon quartier n’est pas dans la liste</button>` : ''}</div>` : ''}
      <div id="locProp" class="hidden" style="margin-bottom:12px"><div class="row" style="gap:8px;flex-wrap:nowrap"><input id="locPropName" maxlength="80" placeholder="Nom du quartier" style="flex:1;min-width:0"><button type="button" class="small primary" id="locPropGo">Proposer</button></div>
        <p class="muted" style="font-size:12px;margin:4px 0 0">Le quartier est ajouté tout de suite à votre fiche ; l’équipe Nuittea le valide ensuite.</p></div>
      <div class="field"><label for="locMark">Point de repère</label><input id="locMark" maxlength="200" value="${esc(st.landmark)}" placeholder="Ex. : derrière la pharmacie Sainte Famille, 2e rue à droite" ${canEdit ? '' : 'disabled'}></div>
      <div style="font-weight:600;font-size:13px;color:var(--muted);margin-bottom:6px">Position exacte sur la carte ${canEdit ? '<span style="font-weight:400">(touchez la carte ou déplacez l’épingle)</span>' : ''}</div>
      <div id="locMap" style="height:260px;border-radius:14px;border:1px solid var(--line);background:var(--bg)"></div>
      <p class="muted" style="font-size:12px;margin:6px 0 0" id="locCoord">${st.lat ? `Position enregistrée : ${(+st.lat).toFixed(5)}, ${(+st.lng).toFixed(5)}` : 'Aucune position enregistrée.'}</p>
      ${canEdit ? '<div class="row" style="margin-top:12px"><button type="button" class="primary" id="locSave">Enregistrer la localisation</button></div>' : ''}`;
    bind(); initMap();
  };
  const setPoint = (lat, lng, pan) => {
    st.lat = +(+lat).toFixed(6); st.lng = +(+lng).toFixed(6);
    if (map) { if (!marker) { marker = L.marker([st.lat, st.lng], { draggable: canEdit }).addTo(map); marker.on('dragend', () => { const p = marker.getLatLng(); setPoint(p.lat, p.lng); }); } else marker.setLatLng([st.lat, st.lng]); if (pan) map.setView([st.lat, st.lng], 16); }
    const c = $('locCoord'); if (c) c.textContent = `Position : ${st.lat.toFixed(5)}, ${st.lng.toFixed(5)}`;
  };
  const initMap = async () => {
    try {
      const L0 = await loadLeaflet(); window.L = L0; map = null; marker = null;
      const center = st.lat ? [st.lat, st.lng] : [5.3484, -4.0305];
      map = L0.map('locMap', { scrollWheelZoom: false }).setView(center, st.lat ? 16 : 12);
      L0.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
      if (st.lat) setPoint(st.lat, st.lng);
      if (canEdit) map.on('click', (ev) => setPoint(ev.latlng.lat, ev.latlng.lng));
      setTimeout(() => map && map.invalidateSize(), 200);
    } catch (_) { const m = $('locMap'); if (m) m.innerHTML = '<p class="muted" style="padding:14px">Carte indisponible hors connexion. Vous pouvez tout de même choisir le quartier et le repère.</p>'; }
  };
  const pick = (it) => { st.id = it.id; st.kind = it.kind; st.label = it.label; $('locQ').value = it.label; $('locSug').classList.add('hidden'); if (!st.lat && it.lat && map) map.setView([it.lat, it.lng], it.kind === 'quartier' ? 15 : 13); draw(); };
  function bind(){
    if (!canEdit) return;
    const q = $('locQ'), sug = $('locSug');
    q.oninput = () => { clearTimeout(timer); st.id = null; timer = setTimeout(async () => {
      const v = q.value.trim(); if (v.length < 2) { sug.classList.add('hidden'); return; }
      const { data } = await sb.rpc('locality_search', { p_q: v, p_limit: 8 });
      const items = (data || []).filter(x => x.type === 'lieu');
      sug.innerHTML = items.length ? items.map((x, i) => `<button type="button" data-li="${i}"><strong>${esc(x.name)}</strong><span>${esc(x.label)}</span><em>${x.kind}</em></button>`).join('') : '<div class="muted" style="padding:10px 12px;font-size:13px">Aucun lieu trouvé. Choisissez la commune ou la ville, puis proposez votre quartier.</div>';
      sug.classList.remove('hidden'); sug.querySelectorAll('[data-li]').forEach(b => b.onclick = () => pick(items[+b.dataset.li]));
    }, 220); };
    $('locMark').oninput = () => { st.landmark = $('locMark').value; };
    $('locGps').onclick = () => {
      if (!navigator.geolocation) return toast('La localisation n’est pas disponible sur cet appareil.', true);
      $('locGps').disabled = true; $('locGps').textContent = 'Recherche de votre position…';
      navigator.geolocation.getCurrentPosition(async (pos) => {
        setPoint(pos.coords.latitude, pos.coords.longitude, true);
        const { data } = await sb.rpc('locality_nearest', { p_lat: pos.coords.latitude, p_lng: pos.coords.longitude });
        if (data) { st.id = data.id; st.kind = data.kind; st.label = data.label; toast('Lieu trouvé : ' + data.label + '. Vérifiez avant d’enregistrer.'); }
        else toast('Position enregistrée. Choisissez le quartier dans la liste.');
        const keep = { lat: st.lat, lng: st.lng }; draw(); setTimeout(() => setPoint(keep.lat, keep.lng, true), 400);
      }, (err) => { $('locGps').disabled = false; $('locGps').textContent = 'Utiliser ma position actuelle'; toast(err.code === 1 ? 'Autorisez la localisation dans votre navigateur.' : 'Position introuvable, réessayez dehors ou placez l’épingle sur la carte.', true); }, { enableHighAccuracy: true, timeout: 15000 });
    };
    const nw = $('locNew'); if (nw) nw.onclick = () => { $('locProp').classList.remove('hidden'); $('locPropName').focus(); };
    const pg = $('locPropGo'); if (pg) pg.onclick = async () => {
      const name = $('locPropName').value.trim(); if (name.length < 2) return toast('Indiquez le nom du quartier.', true);
      pg.disabled = true;
      const { data, error } = await sb.rpc('locality_propose', { p_parent: st.id, p_name: name, p_lat: st.lat || null, p_lng: st.lng || null });
      pg.disabled = false; if (error) return toast(errMsg(error), true);
      st.id = data; st.kind = 'quartier'; st.label = await locLabel(data); toast('Quartier ajouté à votre fiche.'); draw();
    };
    $('locSave').onclick = async () => {
      if (!st.id) return toast('Choisissez votre ville, commune ou quartier dans la liste.', true);
      $('locSave').disabled = true;
      const { error } = await sb.from('establishments').update({ locality_id: st.id, latitude: st.lat || null, longitude: st.lng || null, landmark: (st.landmark || '').trim() || null }).eq('id', e.id);
      $('locSave').disabled = false;
      if (error) return toast(/geo_ci/.test(error.message || '') ? 'Cette position est hors de Côte d’Ivoire.' : errMsg(error), true);
      e.locality_id = st.id; e.latitude = st.lat; e.longitude = st.lng; e.landmark = st.landmark;
      const est = (S.ests || []).find(x => x.id === e.id); if (est) Object.assign(est, { locality_id: st.id, latitude: st.lat });
      toast(st.lat ? 'Localisation enregistrée.' : 'Quartier enregistré. Ajoutez la position sur la carte pour apparaître dans « Autour de moi ».');
    };
    document.addEventListener('click', (ev) => { if (!box.contains(ev.target)) { const sg = $('locSug'); if (sg) sg.classList.add('hidden'); } }, { once: true });
  }
  draw();
}
function openLocalityEdit(x){
  const L = S._lxAll || [];
  openModal(`<h2 style="font-size:22px;margin-bottom:12px">${x ? 'Modifier le lieu' : 'Ajouter un lieu'}</h2><form id="lxF">
    <div class="field"><label for="lxN">Nom</label><input id="lxN" required maxlength="80" value="${esc(x ? x.name : '')}"></div>
    <div class="field"><label for="lxK">Type</label><select id="lxK">${['ville', 'commune', 'quartier'].map(k => `<option value="${k}" ${x && x.kind === k ? 'selected' : ''}>${k[0].toUpperCase() + k.slice(1)}</option>`).join('')}</select></div>
    <div class="field"><label for="lxP">Rattaché à</label><select id="lxP"><option value="">— Aucun (ville) —</option>${L.filter(y => y.kind !== 'quartier' && y.status === 'valide' && (!x || y.id !== x.id)).map(y => `<option value="${y.id}" ${x && x.parent_id === y.id ? 'selected' : ''}>${esc(y.label)}</option>`).join('')}</select></div>
    <div class="field"><label for="lxA">Autres noms (séparés par des virgules)</label><input id="lxA" value="${esc(x ? (x.aliases || []).join(', ') : '')}" placeholder="Ex. : Riv 2, Riviera II"></div>
    <div class="row" style="gap:10px"><div class="field" style="flex:1"><label for="lxLa">Latitude</label><input id="lxLa" inputmode="decimal" value="${x && x.lat != null ? x.lat : ''}"></div><div class="field" style="flex:1"><label for="lxLo">Longitude</label><input id="lxLo" inputmode="decimal" value="${x && x.lng != null ? x.lng : ''}"></div></div>
    <div class="field"><label for="lxS">Statut</label><select id="lxS">${[['valide', 'Validé'], ['propose', 'À valider'], ['rejete', 'Rejeté']].map(([k, l]) => `<option value="${k}" ${(x ? x.status : 'valide') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div class="row" style="gap:8px;justify-content:flex-end"><button type="button" class="ghost" data-close>Annuler</button><button class="primary">Enregistrer</button></div></form>`);
  $('lxF').onsubmit = async (ev) => { ev.preventDefault();
    const num = (v) => { v = String(v).trim().replace(',', '.'); return v === '' ? null : Number(v); };
    const { error } = await sb.rpc('admin_locality_save', { p_id: x ? x.id : null, p_kind: $('lxK').value, p_name: $('lxN').value, p_parent: $('lxP').value || null,
      p_aliases: $('lxA').value.split(',').map(t => t.trim()).filter(Boolean), p_lat: num($('lxLa').value), p_lng: num($('lxLo').value), p_status: $('lxS').value });
    if (error) return toast(/geo_ci|check/.test(error.message || '') ? 'Coordonnées hors de Côte d’Ivoire.' : errMsg(error), true);
    closeModal(); toast('Lieu enregistré.'); renderAdmin(); };
}
function openLocalityMerge(x){
  const L = (S._lxAll || []).filter(y => y.id !== x.id && y.status === 'valide');
  openModal(`<h2 style="font-size:22px;margin-bottom:8px">Fusionner « ${esc(x.name)} »</h2>
    <p class="muted" style="margin:0 0 12px">Les hôtels rattachés (${x.hotels}) passent sur le lieu choisi, et « ${esc(x.name)} » devient un autre nom de ce lieu. Cette action est définitive.</p>
    <div class="field"><label for="lxInto">Lieu à conserver</label><select id="lxInto">${L.map(y => `<option value="${y.id}" ${y.parent_id === x.parent_id && y.kind === x.kind ? '' : ''}>${esc(y.label)}</option>`).join('')}</select></div>
    <div class="row" style="gap:8px;justify-content:flex-end"><button type="button" class="ghost" data-close>Annuler</button><button class="primary" id="lxGo">Fusionner</button></div>`);
  $('lxGo').onclick = async () => { $('lxGo').disabled = true;
    const { error } = await sb.rpc('admin_locality_merge', { p_from: x.id, p_into: $('lxInto').value });
    if (error) { $('lxGo').disabled = false; return toast(errMsg(error), true); } closeModal(); toast('Lieux fusionnés.'); renderAdmin(); };
}
const EST_AMENITIES = [['wifi', 'Wi-Fi'], ['clim', 'Climatisation'], ['eau_chaude', 'Eau chaude'], ['groupe_electrogene', 'Groupe électrogène'], ['parking', 'Parking'], ['piscine', 'Piscine'], ['petit_dejeuner', 'Petit-déjeuner'], ['restaurant', 'Restaurant'], ['tv', 'Télévision'], ['cuisine', 'Cuisine équipée'], ['securite', 'Gardiennage 24 h/24'], ['navette', 'Navette aéroport']];
function amWidget(box, e, canEdit){
  const cur = new Set(e.amenities || []);
  box.innerHTML = `<div class="field"><label for="amType">Type d’établissement</label><select id="amType" ${canEdit ? '' : 'disabled'}><option value="">— Choisir —</option>${PROP_TYPES.map(([k, l]) => `<option value="${k}" ${e.property_type === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div style="font-weight:600;font-size:14px;margin:4px 0 8px">Équipements</div>
    <div class="am-grid">${EST_AMENITIES.map(([k, l]) => `<label class="am-it"><input type="checkbox" value="${k}" ${cur.has(k) ? 'checked' : ''} ${canEdit ? '' : 'disabled'}><span>${l}</span></label>`).join('')}</div>
    <div class="field" style="margin-top:12px"><label for="amKeys">Informations d’arrivée envoyées au client (WhatsApp)</label><textarea id="amKeys" rows="4" maxlength="2000" ${canEdit ? '' : 'disabled'} placeholder="Ex. : le gardien vous accueille au portail bleu ; code de la boîte à clés 1234 ; pas de fête après 22 h ; Wi-Fi : Maison / motdepasse">${esc(e.checkin_instructions || '')}</textarea></div>
    ${canEdit ? '<div class="row" style="margin-top:12px"><button type="button" class="primary" id="amSave">Enregistrer le type et les équipements</button></div>' : ''}`;
  const sv = $('amSave'); if (!sv) return;
  sv.onclick = async () => {
    const am = [...box.querySelectorAll('.am-it input:checked')].map(x => x.value), pt = $('amType').value || null;
    const { error } = await sb.from('establishments').update({ amenities: am, property_type: pt, checkin_instructions: ($('amKeys').value || '').trim() || null }).eq('id', e.id);
    if (error) return toast(errMsg(error), true); e.amenities = am; e.property_type = pt; e.checkin_instructions = ($('amKeys').value || '').trim() || null; const x = (S.ests || []).find(y => y.id === e.id); if (x) x.property_type = pt; applyUnitWord(); toast('Type et équipements enregistrés.'); };
}
async function renderMaPage(){
  const el = $('v-mapage'); keepOrSkel(el);
  await loadEst();
  const { data: e, error } = await sb.from('establishments').select('*').eq('id', S.est).single();
  if (error || !e) { el.innerHTML = head('Ma fiche Nuittea') + `<p class="muted">${esc(errMsg(error))}</p>`; return; }
  const canEdit = can(['owner','admin']);
  const priced = S.rooms.filter(r => Number(r.base_rate) > 0).length;
  const live = e.public_enabled && e.slug && S.overview && S.overview.can_write;
  const photos = Array.isArray(e.public_photos) ? e.public_photos : [];
  const hl = e.public_highlights || [];
  const cover = e.public_cover_url || photos[0] || '';
  const steps = [[!!e.slug, 'Adresse de la page'], [!!e.public_logo_url, 'Logo'], [!!cover, 'Photo de couverture'], [!!(e.public_description && e.public_description.length > 40), 'Description'], [hl.length > 0, 'Atouts'], [photos.length >= 3, '3 photos ou plus'], [priced > 0, 'Prix des chambres'], [!!(e.public_phone || e.public_whatsapp), 'Téléphone ou WhatsApp'], [!!e.public_enabled, 'Page publiée']];
  const score = Math.round(steps.filter(s => s[0]).length * 100 / steps.length);
  const ta = 'width:100%;border:1px solid #D9C8AE;border-radius:12px;padding:10px 12px;font:inherit;background:#fff';
  const sec = (title, sub, body) => `<section class="card" style="margin-bottom:16px"><h3 style="font-size:20px">${title}</h3>${sub ? `<p class="muted" style="font-size:13px;margin:2px 0 12px">${sub}</p>` : '<div style="height:10px"></div>'}${body}</section>`;
  el.innerHTML = head('Ma fiche Nuittea', e.slug ? `<a class="btn" href="${esc(publicUrl(e.slug))}" target="_blank" rel="noopener">Voir sur Nuittea ↗</a>` : '') + readOnlyNote() + `
  <div class="grid" style="grid-template-columns:minmax(0,1fr) minmax(0,380px);gap:20px;align-items:start" id="mpGrid">
    <form id="pubForm" ${canEdit ? '' : 'inert'}>
      ${sec('Identité visuelle', 'Votre logo et votre photo de couverture sont la première chose que voient vos clients.', `
        <div class="row" style="gap:16px;align-items:flex-start;flex-wrap:wrap">
          <div style="flex:0 0 120px;text-align:center"><div style="width:120px;height:120px;border-radius:20px;border:1.5px dashed #C9B596;background:#fff;display:grid;place-items:center;overflow:hidden">${e.public_logo_url ? `<img src="${esc(e.public_logo_url)}" alt="Logo" style="width:100%;height:100%;object-fit:contain;padding:8px">` : '<span class="muted" style="font-size:13px">Logo</span>'}</div>
            ${canEdit ? `<label class="btn" style="margin-top:8px;min-height:36px;padding:0 12px;font-size:13px;cursor:pointer;justify-content:center">${e.public_logo_url ? 'Changer' : 'Ajouter'}<input type="file" id="logoFile" accept="image/jpeg,image/png,image/webp" class="hidden"></label>${e.public_logo_url ? '<button type="button" class="small ghost" id="logoDel" style="margin-top:4px">Retirer</button>' : ''}` : ''}</div>
          <div style="flex:1 1 280px;min-width:0"><div style="height:150px;border-radius:18px;border:1.5px dashed #C9B596;${cover ? `background:var(--amber) url('${esc(cover)}') center/cover` : 'background:#fff'};display:grid;place-items:center">${cover ? '' : '<span class="muted" style="font-size:13px">Photo de couverture (format paysage)</span>'}</div>
            ${canEdit ? `<div class="row" style="margin-top:8px"><label class="btn" style="min-height:36px;padding:0 12px;font-size:13px;cursor:pointer">${e.public_cover_url ? 'Changer la couverture' : 'Ajouter une couverture'}<input type="file" id="coverFile" accept="image/jpeg,image/png,image/webp" class="hidden"></label>${e.public_cover_url ? '<button type="button" class="small ghost" id="coverDel">Retirer</button>' : ''}</div>` : ''}
            <p class="muted" style="font-size:12px;margin:6px 0 0">JPEG, PNG ou WebP, 3 Mo maximum. Idéal : 1600 × 900 pixels.</p></div>
        </div>
        <div style="margin-top:14px"><div style="font-weight:600;font-size:13px;color:var(--muted);margin-bottom:6px">Couleur de la page</div><div class="row" style="gap:8px">${Object.entries(THEMES).map(([k, t]) => `<button type="button" data-theme="${k}" class="small ${ (e.public_theme || 'terracotta') === k ? 'primary' : 'ghost'}" style="${(e.public_theme || 'terracotta') === k ? `background:${t[1]};border-color:${t[1]}` : ''}"><span style="display:inline-block;width:14px;height:14px;border-radius:50%;background:${t[1]};margin-right:6px;vertical-align:-2px;border:2px solid #fff"></span>${t[0]}</button>`).join('')}</div></div>`)}
      ${sec('Présentation', 'Donnez envie : ce qui rend votre établissement unique.', `
        <div class="row"><div class="field" style="flex:1 1 220px"><label for="pName">Nom commercial</label><input id="pName" value="${esc(e.public_name || e.name)}"></div>
          <div class="field" style="flex:1 1 220px"><label for="pSlug">Adresse de la page</label><input id="pSlug" value="${esc(e.slug || slugify(e.name))}" required pattern="[a-z0-9][a-z0-9\\-]{1,46}[a-z0-9]"><div class="muted" style="font-size:12px;margin-top:4px" id="slugHint">Lettres minuscules, chiffres et tirets.</div></div></div>
        <div class="field"><label for="pTag">Accroche <span class="muted" style="font-weight:400" id="tagN"></span></label><input id="pTag" maxlength="120" value="${esc(e.public_tagline || '')}" placeholder="Ex. : Calme et confort au cœur de Cocody"></div>
        <div class="field"><label for="pDesc">Description</label><textarea id="pDesc" rows="5" maxlength="2000" style="${ta}" placeholder="Présentez le cadre, le quartier, l’accueil, ce qui est inclus…">${esc(e.public_description || '')}</textarea></div>
        <div style="font-weight:600;font-size:13px;color:var(--muted);margin-bottom:6px">Atouts affichés en haut de la page (12 au plus)</div>
        <div class="row" style="gap:6px" id="hlBox">${[...new Set(HIGHLIGHTS.concat(hl))].map(x => `<button type="button" class="small ${hl.includes(x) ? 'primary' : 'ghost'}" data-hl="${esc(x)}">${hl.includes(x) ? '✓ ' : ''}${esc(x)}</button>`).join('')}</div>
        <div class="row" style="margin-top:8px"><input id="hlNew" maxlength="40" placeholder="Autre atout…" style="flex:1 1 200px"><button type="button" class="small ghost" id="hlAdd">Ajouter</button></div>`)}
      ${sec('Galerie photos', 'Montrez l’extérieur, l’accueil, les espaces communs. Les photos des chambres viennent du menu Chambres.', `
        <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px">${photos.map((u, i) => `<div style="position:relative"><img src="${esc(u)}" alt="Photo ${i + 1}" style="width:100%;height:100px;object-fit:cover;border-radius:12px">${canEdit ? `<div class="row" style="position:absolute;top:4px;right:4px;gap:4px">${i > 0 ? `<button type="button" class="small" data-first="${i}" title="Mettre en premier" style="min-height:28px;padding:0 8px;background:#fff;border:0">↑</button>` : ''}<button type="button" class="small" data-delphoto="${i}" aria-label="Retirer la photo ${i + 1}" style="min-height:28px;padding:0 8px;background:#fff;border:0">✕</button></div>` : ''}</div>`).join('')}
          ${canEdit && photos.length < 12 ? `<label style="height:100px;border-radius:12px;border:1.5px dashed #C9B596;display:grid;place-items:center;cursor:pointer;margin:0;color:var(--green);font-weight:700">+ Photos<input type="file" id="photoFiles" accept="image/jpeg,image/png,image/webp" multiple class="hidden"></label>` : ''}</div>
        <p class="muted" style="font-size:12px;margin:8px 0 0">${photos.length} / 12 photos.</p>`)}
      ${sec('Type et équipements', 'Les voyageurs filtrent les établissements par type et par équipement sur Nuittea.com. Cochez seulement ce qui est réellement disponible.', '<div id="amBox"></div>')}
      ${sec('Localisation', 'Votre position exacte permet aux voyageurs de vous trouver dans la recherche par quartier et « Autour de moi » sur Nuittea.com.', '<div id="locBox"><p class="muted">Chargement…</p></div>')}
      ${sec('Contact et réseaux', 'Facilitez la prise de contact : chaque champ rempli devient un bouton sur votre page.', `
        <div class="row"><div class="field" style="flex:1 1 150px"><label for="pPhone">Téléphone</label><input id="pPhone" type="tel" value="${esc(e.public_phone || '')}"></div><div class="field" style="flex:1 1 150px"><label for="pWa">WhatsApp</label><input id="pWa" value="${esc(e.public_whatsapp || '')}" placeholder="Ex. : 2250700000000"></div><div class="field" style="flex:1 1 180px"><label for="pMail">E-mail</label><input id="pMail" type="email" value="${esc(e.public_email || '')}"></div></div>
        <div class="row"><div class="field" style="flex:2 1 240px"><label for="pAddr">Adresse</label><input id="pAddr" value="${esc(e.public_address || '')}" placeholder="Rue, quartier, repère"></div><div class="field" style="flex:1 1 140px"><label for="pCity">Ville</label><input id="pCity" value="${esc(e.city || '')}"></div></div>
        <div class="field"><label for="pMap">Lien Google Maps (itinéraire)</label><input id="pMap" value="${esc(e.public_map_url || '')}" placeholder="https://maps.app.goo.gl/…"></div>
        <div class="row"><div class="field" style="flex:1 1 200px"><label for="pFb">Page Facebook</label><input id="pFb" value="${esc(e.public_facebook || '')}" placeholder="https://facebook.com/…"></div><div class="field" style="flex:1 1 200px"><label for="pIg">Instagram</label><input id="pIg" value="${esc(e.public_instagram || '')}" placeholder="https://instagram.com/…"></div></div>`)}
      ${sec('Séjour et conditions', '', `
        <div class="row"><div class="field" style="flex:1 1 110px"><label for="pIn">Arrivée dès</label><input id="pIn" type="time" value="${esc(e.checkin_time)}"></div><div class="field" style="flex:1 1 110px"><label for="pOut">Départ avant</label><input id="pOut" type="time" value="${esc(e.checkout_time)}"></div><div class="field" style="flex:1 1 130px"><label for="pMax">Nuits max en ligne</label><input id="pMax" type="number" min="1" max="365" value="${e.public_max_nights}"></div></div>
        <div class="field"><label for="pInfo">Informations utiles</label><textarea id="pInfo" rows="3" maxlength="2000" style="${ta}" placeholder="Petit-déjeuner, parking, horaires de la réception…">${esc(e.public_info || '')}</textarea></div>
        <div class="field"><label for="pCond">Conditions</label><textarea id="pCond" rows="3" maxlength="2000" style="${ta}" placeholder="Acompte, annulation, pièce d’identité exigée…">${esc(e.public_conditions || '')}</textarea></div>`)}
      ${canEdit ? `<div style="position:sticky;bottom:12px;z-index:5;background:var(--card);border:1px solid var(--line);border-radius:18px;padding:10px 12px;box-shadow:0 10px 30px rgba(43,30,22,.12)" class="row between"><span class="muted" style="font-size:13px" id="dirty">Toutes les modifications sont enregistrées.</span><button class="primary">Enregistrer</button></div>` : ''}
    </form>
    <aside style="position:sticky;top:16px;display:flex;flex-direction:column;gap:16px">
      <section class="card"><div class="row between"><h3 style="font-size:20px">Publication</h3><span class="pill ${live ? 'st-active' : 'st-cancelled'}">${live ? 'En ligne' : 'Hors ligne'}</span></div>
        <div style="margin:12px 0 6px;font-weight:700">Page complète à ${score} %</div><div style="height:8px;border-radius:4px;background:var(--amber)"><div style="width:${score}%;height:8px;border-radius:4px;background:var(--green)"></div></div>
        <div style="display:flex;flex-direction:column;gap:4px;margin:12px 0;font-size:13.5px">${steps.map(s => `<span style="color:${s[0] ? 'var(--ok)' : 'var(--muted)'}">${s[0] ? '✓' : '○'} ${s[1]}</span>`).join('')}</div>
        ${!S.overview || S.overview.can_write ? '' : '<p class="muted" style="font-size:13px">Abonnement inactif : la page est automatiquement hors ligne.</p>'}
        ${e.slug ? `<div class="row" style="gap:6px;flex-wrap:nowrap"><input id="pubUrl" readonly value="${esc(publicUrl(e.slug))}" style="flex:1;min-width:0;font-size:13px"><button class="small" id="copyUrl" type="button">Copier</button></div>
          <div class="row" style="margin-top:8px"><a class="btn" style="min-height:36px;padding:0 12px;font-size:13px" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent('Réservez votre séjour chez ' + (e.public_name || e.name) + ' : ' + publicUrl(e.slug))}">Partager sur WhatsApp</a></div>` : ''}
        ${canEdit ? `<button class="${e.public_enabled ? 'ghost' : 'primary'}" id="togglePub" type="button" style="width:100%;margin-top:12px">${e.public_enabled ? 'Dépublier la page' : 'Publier la page'}</button>
        <label class="row" style="gap:10px;font-weight:600;color:var(--ink);margin-top:12px;flex-wrap:nowrap"><input type="checkbox" id="autoConf" ${e.public_auto_confirm ? 'checked' : ''} style="width:20px;min-height:20px"> Confirmer automatiquement les demandes</label>
        <div style="margin-top:14px;padding:12px 14px;border:1px solid var(--line);border-radius:14px;background:var(--bg)">
          <label class="row" style="gap:10px;font-weight:600;color:var(--ink);flex-wrap:nowrap;margin:0"><input type="checkbox" id="depReq" ${e.online_deposit_required ? 'checked' : ''} style="width:20px;min-height:20px"> Exiger un acompte pour les réservations en ligne</label>
          <p class="muted" style="font-size:13px;margin:6px 0 8px">Protège contre les fausses réservations : le client paie l’acompte par Mobile Money ou carte. Sans paiement dans le délai, la réservation est annulée automatiquement et la chambre libérée.</p>
          <div class="row" style="gap:14px"><label class="row" style="gap:8px;margin:0;font-weight:500;flex-wrap:nowrap">Montant : <select id="depP" style="width:auto;min-height:38px">${[10, 20, 25, 30, 40, 50, 100].map(v => `<option value="${v}" ${(e.online_deposit_pct || 30) === v ? 'selected' : ''}>${v === 100 ? 'Totalité du séjour' : v + ' % du séjour'}</option>`).join('')}</select></label>
          <label class="row" style="gap:8px;margin:0;font-weight:500;flex-wrap:nowrap">Délai pour payer : <select id="depH" style="width:auto;min-height:38px">${[1, 2, 3, 6, 12, 24].map(h => `<option value="${h}" ${(e.online_deposit_hours || 2) === h ? 'selected' : ''}>${h} h</option>`).join('')}</select></label></div>
        </div>` : ''}
      </section>
      <section class="card" style="padding:0;overflow:hidden" id="pvCard"></section>
    </aside>
  </div>`;
  const st = { theme: e.public_theme || 'terracotta', hl: hl.slice() };
  const preview = () => { const name = ($('pName') || {}).value || e.name, tag = ($('pTag') || {}).value || '';
    $('pvCard').innerHTML = `<div style="${themeVars(st.theme)}"><div style="padding:10px 14px;font-size:12px;font-weight:700;color:var(--muted);border-bottom:1px solid var(--line)">Aperçu</div>
      <div style="position:relative;height:190px;${cover ? `background:var(--amber) url('${esc(cover)}') center/cover` : 'background:linear-gradient(135deg,var(--green),#2B1E16)'}"><div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.05),rgba(0,0,0,.7))"></div>
        <div style="position:absolute;left:14px;right:14px;bottom:12px;color:#fff;display:flex;gap:10px;align-items:flex-end">${e.public_logo_url ? `<img src="${esc(e.public_logo_url)}" alt="" style="width:52px;height:52px;object-fit:contain;background:#fff;border-radius:12px;padding:4px">` : ''}<div style="min-width:0"><div style="font-family:var(--display);font-weight:800;font-size:22px;line-height:1.1">${esc(name)}</div>${tag ? `<div style="font-size:13px;opacity:.9">${esc(tag)}</div>` : ''}</div></div></div>
      <div style="padding:12px 14px"><div class="row" style="gap:4px">${st.hl.slice(0, 6).map(x => `<span class="pill" style="background:var(--green-l);color:var(--green-d)">${esc(x)}</span>`).join('')}</div>
      <button type="button" style="width:100%;margin-top:10px;background:var(--green);border-color:var(--green);color:#fff">Réserver</button></div></div>`; };
  preview();
  const cp = $('copyUrl'); if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText($('pubUrl').value); toast('Adresse copiée.'); } catch (_) { $('pubUrl').select(); toast('Sélectionnez puis copiez l’adresse.'); } };
  if (!canEdit) return;
  const markDirty = () => { const d = $('dirty'); if (d) { d.textContent = 'Modifications non enregistrées.'; d.style.color = 'var(--red)'; } };
  if ($('locBox')) locWidget($('locBox'), e, canEdit);
  if ($('amBox')) amWidget($('amBox'), e, canEdit);
  $('pubForm').addEventListener('input', () => { markDirty(); preview(); const n = $('pTag').value.length; $('tagN').textContent = n ? `(${n}/120)` : ''; });
  const save = async (patch, msg) => { const { error: er } = await sb.from('establishments').update(patch).eq('id', e.id); if (er) { toast(er.code === '23505' ? 'Cette adresse est déjà prise.' : /check/.test(er.message || '') ? 'Vérifiez les liens : ils doivent commencer par https://' : errMsg(er), true); return false; } if (msg) toast(msg); renderMaPage(); return true; };
  $('pSlug').oninput = async () => { const v = slugify($('pSlug').value); if (v !== $('pSlug').value) $('pSlug').value = v;
    if (v.length < 3) { $('slugHint').textContent = '3 caractères minimum.'; return; }
    const { data: okSlug } = await sb.rpc('slug_available', { p_slug: v, p_establishment: e.id });
    $('slugHint').textContent = okSlug ? `Disponible : ${publicUrl(v)}` : 'Indisponible : déjà utilisé ou réservé.'; };
  const url = (id) => { const v = $(id).value.trim(); return v ? (/^https?:\/\//i.test(v) ? v.replace(/^http:/i, 'https:') : 'https://' + v) : null; };
  $('pubForm').onsubmit = (ev) => { ev.preventDefault(); save({
    slug: slugify($('pSlug').value) || null, public_name: $('pName').value.trim() || null, public_tagline: $('pTag').value.trim() || null,
    public_description: $('pDesc').value.trim() || null, public_address: $('pAddr').value.trim() || null, city: $('pCity').value.trim() || null,
    public_phone: $('pPhone').value.trim() || null, public_whatsapp: $('pWa').value.replace(/[^0-9]/g, '') || null, public_email: $('pMail').value.trim() || null,
    public_map_url: url('pMap'), public_facebook: url('pFb'), public_instagram: url('pIg'), public_theme: st.theme, public_highlights: st.hl.slice(0, 12),
    checkin_time: $('pIn').value || '14:00', checkout_time: $('pOut').value || '12:00', public_max_nights: Math.min(365, Math.max(1, +$('pMax').value || 30)),
    public_conditions: $('pCond').value.trim() || null, public_info: $('pInfo').value.trim() || null }, 'Page enregistrée.'); };
  el.querySelectorAll('[data-theme]').forEach(b => b.onclick = () => { st.theme = b.dataset.theme; el.querySelectorAll('[data-theme]').forEach(x => { const on = x.dataset.theme === st.theme, t = THEMES[x.dataset.theme]; x.className = 'small ' + (on ? 'primary' : 'ghost'); x.style.background = on ? t[1] : ''; x.style.borderColor = on ? t[1] : ''; }); markDirty(); preview(); });
  const drawHl = () => el.querySelectorAll('[data-hl]').forEach(b => { const on = st.hl.includes(b.dataset.hl); b.className = 'small ' + (on ? 'primary' : 'ghost'); b.textContent = (on ? '✓ ' : '') + b.dataset.hl; });
  el.querySelectorAll('[data-hl]').forEach(b => b.onclick = () => { const v = b.dataset.hl; if (st.hl.includes(v)) st.hl = st.hl.filter(x => x !== v); else if (st.hl.length >= 12) return toast('12 atouts maximum.', true); else st.hl.push(v); drawHl(); markDirty(); preview(); });
  $('hlAdd').onclick = () => { const v = $('hlNew').value.trim(); if (!v) return; if (st.hl.length >= 12) return toast('12 atouts maximum.', true);
    if (!st.hl.includes(v)) st.hl.push(v); const b = document.createElement('button'); b.type = 'button'; b.dataset.hl = v; b.onclick = () => { st.hl = st.hl.filter(x => x !== v); b.remove(); markDirty(); preview(); }; $('hlBox').appendChild(b); $('hlNew').value = ''; drawHl(); markDirty(); preview(); };
  $('togglePub').onclick = () => {
    if (!e.public_enabled && !e.slug) return toast('Enregistrez d’abord l’adresse de la page.', true);
    if (!e.public_enabled && priced === 0) return toast('Fixez un prix par nuit sur au moins une chambre (menu Chambres).', true);
    save({ public_enabled: !e.public_enabled }, e.public_enabled ? 'Page dépubliée.' : 'Page publiée. Partagez son adresse !');
  };
  $('autoConf').onchange = () => save({ public_auto_confirm: $('autoConf').checked }, 'Réglage enregistré.');
  if ($('depReq')) { $('depReq').onchange = () => save({ online_deposit_required: $('depReq').checked }, $('depReq').checked ? 'Acompte en ligne désormais obligatoire.' : 'Acompte en ligne facultatif.'); $('depH').onchange = () => save({ online_deposit_hours: +$('depH').value }, 'Délai enregistré.'); $('depP').onchange = () => save({ online_deposit_pct: +$('depP').value }, 'Montant de l’acompte enregistré.'); }
  const upload = async (file) => {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Format accepté : JPEG, PNG ou WebP.');
    if (file.size > 3 * 1024 * 1024) throw new Error('Image trop lourde (3 Mo maximum).');
    const path = `${S.org}/${e.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${file.type.split('/')[1]}`;
    const { error: up } = await sb.storage.from('public-media').upload(path, file, { contentType: file.type, upsert: false });
    if (up) throw up;
    return sb.storage.from('public-media').getPublicUrl(path).data.publicUrl;
  };
  const one = (id, field, msg) => { const i = $(id); if (i) i.onchange = async (ev) => { const f = ev.target.files[0]; if (!f) return; toast('Envoi de l’image…'); try { const u = await upload(f); save({ [field]: u }, msg); } catch (er) { toast(errMsg(er), true); } }; };
  one('logoFile', 'public_logo_url', 'Logo mis à jour.'); one('coverFile', 'public_cover_url', 'Photo de couverture mise à jour.');
  const ld = $('logoDel'); if (ld) ld.onclick = () => save({ public_logo_url: null }, 'Logo retiré.');
  const cd = $('coverDel'); if (cd) cd.onclick = () => save({ public_cover_url: null }, 'Couverture retirée.');
  const pf = $('photoFiles'); if (pf) pf.onchange = async (ev) => {
    const files = [...ev.target.files].slice(0, 12 - photos.length);
    if (!files.length) return toast('12 photos maximum.', true);
    toast('Envoi des photos…');
    try { const urls = []; for (const f of files) urls.push(await upload(f)); save({ public_photos: photos.concat(urls) }, `${plur(urls.length, 'photo ajoutée', 'photos ajoutées')}.`); } catch (er) { toast(errMsg(er), true); }
  };
  el.querySelectorAll('[data-delphoto]').forEach(b => b.onclick = () => save({ public_photos: photos.filter((_, i) => i !== +b.dataset.delphoto) }, 'Photo retirée.'));
  el.querySelectorAll('[data-first]').forEach(b => b.onclick = () => { const i = +b.dataset.first; save({ public_photos: [photos[i]].concat(photos.filter((_, j) => j !== i)) }, 'Ordre des photos mis à jour.'); });
}
