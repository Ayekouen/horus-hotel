// Nuittea Manager : partie « resto », chargée à la demande par index.html (voir mod()).
const POS_OPS = [['wave', 'Wave'], ['orange_money', 'Orange'], ['mtn_money', 'MTN'], ['moov_money', 'Moov']];
const UNITS = ['unité', 'bouteille', 'canette', 'verre', 'plat', 'portion', 'kg', 'litre', 'paquet'];
const PROD_CATS = { restaurant: ['Entrées', 'Plats', 'Grillades', 'Accompagnements', 'Desserts', 'Petit-déjeuner'], bar: ['Bières', 'Sucreries', 'Eaux', 'Vins', 'Spiritueux', 'Cocktails', 'Cafés & thés'] };
async function uploadProductPhoto(file){
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Format accepté : JPEG, PNG ou WebP.');
  if (file.size > 3 * 1024 * 1024) throw new Error('Image trop lourde (3 Mo maximum).');
  const path = `${S.org}/${S.est}/products/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${file.type.split('/')[1]}`;
  const { error } = await sb.storage.from('public-media').upload(path, file, { contentType: file.type });
  if (error) throw error;
  return sb.storage.from('public-media').getPublicUrl(path).data.publicUrl;
}
const prodThumb = (p, size = 64) => ((p.images && p.images[0]) || p.image_url)
  ? `<img src="${esc((p.images && p.images[0]) || p.image_url)}" alt="" loading="lazy" style="width:100%;height:${size}px;object-fit:cover;border-radius:12px;display:block">`
  : `<div style="height:${size}px;border-radius:12px;background:var(--green-l);display:grid;place-items:center;font-size:${Math.round(size / 2.4)}px"><span style="font-family:var(--display);font-weight:800;color:var(--green);opacity:.55">${esc((p.name || '?').trim().charAt(0).toUpperCase())}</span></div>`;
const stockTxt = (p) => !p.track_stock ? '' : Number(p.stock_qty) <= 0 ? '<span class="pill st-cancelled">Rupture</span>' : Number(p.stock_qty) <= Number(p.alert_qty) ? `<span class="pill st-past_due">Reste ${+p.stock_qty}</span>` : `<span class="muted" style="font-size:12px">Stock ${+p.stock_qty}</span>`;
async function renderResto(){
  const el = $('v-resto'); keepOrSkel(el); if (!S.est) await loadEst();
  S.rTab = S.rTab || 'caisse'; S.rOutlet = S.rOutlet || 'restaurant'; S.cart = S.cart || [];
  if (!isMgr() && !['caisse', 'ventes'].includes(S.rTab)) S.rTab = 'caisse';
  if (S.rTab === 'ventes' && !can(['owner', 'admin', 'manager', 'accountant'])) S.rTab = 'caisse';
  const { data: prods, error } = await sb.from('products').select('*').eq('establishment_id', S.est).order('category', { nullsFirst: false }).order('name');
  let prodList = prods;
  if (error) { if (isNetErr(error) && cacheGet('prods_' + S.est)) prodList = cacheGet('prods_' + S.est); else { el.innerHTML = head('Restaurant & Bar') + `<p class="muted">${esc(errMsg(error))}</p>`; return; } } else cacheSet('prods_' + S.est, prods || []);
  S.products = prodList || [];
  const tabs = [['caisse', 'Caisse'], ...(isMgr() ? [['produits', 'Produits'], ['stock', 'Stock']] : []), ...(can(['owner', 'admin', 'manager', 'accountant']) ? [['ventes', 'Ventes']] : [])];
  const low = S.products.filter(p => p.is_active !== false && p.track_stock && Number(p.stock_qty) <= Number(p.alert_qty)).length;
  el.innerHTML = head('Restaurant & Bar', isMgr() ? `<button class="small" type="button" id="rNewProd">+ Produit</button>` : '') + readOnlyNote() + `
    <div class="row" style="gap:6px;margin-bottom:16px;overflow-x:auto;flex-wrap:nowrap">${tabs.map(([k, l]) => `<button type="button" class="small ${S.rTab === k ? '' : 'ghost'}" data-rtab="${k}" style="white-space:nowrap">${l}${k === 'stock' && low ? ` <span class="pill st-past_due" style="margin-left:4px">${low}</span>` : ''}</button>`).join('')}</div>
    <div id="rBody"></div>`;
  el.querySelectorAll('[data-rtab]').forEach(b => b.onclick = () => { S.rTab = b.dataset.rtab; renderResto(); });
  if ($('rNewProd')) $('rNewProd').onclick = () => openProductForm(null);
  ({ caisse: drawPos, produits: drawProducts, stock: drawStock, ventes: drawSales })[S.rTab]();
}
function printPosTicket(s, items){
  const w = openDocWin(); if (!w) return toast("Autorisez l'ouverture de fenêtres pour imprimer.", true);
  const est = (S.ests || []).find(x => x.id === S.est) || {};
  const when = new Date(s.created_at), qty = items.reduce((a, i) => a + Number(i.qty), 0);
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Ticket ${s.number}</title><style>body{font:13px/1.45 "Inter",system-ui,sans-serif;color:#000;max-width:300px;margin:16px auto;padding:0 10px}h1{font-size:16px;margin:0;text-align:center}.m{color:#444;font-size:11px}${printCss('ticket')}</style></head><body>
    ${rcptHead(est)}
    <div class="tk-band">Ticket de caisse</div>
    <div class="tk-meta"><div><span>N°</span><b>${s.number}</b></div><div><span>${esc(OUTLETS[s.outlet] ? OUTLETS[s.outlet][0] : 'Point de vente')}</span><b>${s.table ? esc(s.table) : '—'}</b></div><div><span>Date</span><b>${when.toLocaleDateString('fr-FR')}</b></div><div><span>Heure</span><b>${when.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</b></div></div>
    ${items.map(i => `<div class="tk-item"><div class="l"><span>${esc(i.name)}</span><b>${money(i.qty * i.unit_price)}</b></div><div class="q">${+i.qty} × ${money(i.unit_price)}</div></div>`).join('')}
    <div class="tk-row" style="border:0;margin-top:4px"><span>${plur(qty, 'article', 'articles')}</span><span></span></div>
    <div class="tk-total"><span>Total</span><b>${money(s.total)}</b></div>
    ${s.method ? `<div class="tk-row"><span>Payé par</span><b>${esc(PAY_NAME[s.method] || s.method)}</b></div>` : '<div class="tk-row"><span>Statut</span><b>À régler</b></div>'}
    ${rcpt(est).show_server !== false && s.server ? `<div class="tk-row"><span>Servi par</span><b>${esc(s.server)}</b></div>` : ''}
    <div style="margin-top:10px;padding-top:6px;border-top:1px dashed #000">${rcptFoot(est, 'Merci de votre visite !')}</div>${S.overview && S.overview.plan && S.overview.plan.slug === 'decouverte' ? '<p class="m" style="text-align:center">Propulsé par Nuittea Manager</p>' : ''}
    <script>window.onload=()=>{window.print();}<\/script></body></html>`);
  w.document.close();
}
const PROD_TAGS = ['Nouveau', 'Promo', 'Populaire', 'Spécialité', 'Fait maison', 'Épicé', 'Végétarien', 'Best-seller', 'Édition limitée'];
const prodImg = (p) => (p.images && p.images[0]) || p.image_url || null;
const effPrice = (p) => (p.promo_price != null && Number(p.promo_price) > 0 && Number(p.promo_price) < Number(p.sale_price)) ? Number(p.promo_price) : Number(p.sale_price);
const holdsKey = () => 'hh_holds_' + S.est;
const getHolds = () => { try { return JSON.parse(localStorage.getItem(holdsKey()) || '[]'); } catch (_) { return []; } };
const setHolds = (h) => { try { localStorage.setItem(holdsKey(), JSON.stringify(h)); } catch (_) {} };
const cartTotal = () => S.cart.reduce((a, c) => a + c.qty * c.price, 0);
const cartCount = () => S.cart.reduce((a, c) => a + c.qty, 0);
function cartAdd(p, variant){
  const v = variant ? (p.variants || []).find(x => x.name === variant) : null;
  const price = v && v.price != null && v.price !== '' ? Number(v.price) : effPrice(p);
  const key = p.id + '|' + (variant || '');
  const already = S.cart.filter(c => c.id === p.id).reduce((a, c) => a + c.qty, 0);
  if (p.track_stock && already + 1 > Number(p.stock_qty)) { toast(`Stock insuffisant pour ${p.name}.`, true); return false; }
  const c = S.cart.find(x => x.key === key);
  if (c) c.qty += 1; else S.cart.push({ key, id: p.id, name: p.name + (variant ? ' · ' + variant : ''), variant: variant || null, price, qty: 1, prep: p.prep_minutes || null, sent: 0 });
  return true;
}
function pickProduct(p){
  if ((p.variants || []).length) {
    modal(`<h2 style="font-size:22px;margin-bottom:4px">${esc(p.name)}</h2><p class="muted" style="margin:0 0 12px">Choisissez la variante</p>
      <div style="display:grid;gap:8px">${p.variants.map((v, i) => `<button type="button" class="ghost" data-var="${i}" style="justify-content:space-between;display:flex;min-height:52px"><span>${esc(v.name)}</span><strong>${money(v.price != null && v.price !== '' ? v.price : effPrice(p))}</strong></button>`).join('')}</div>`);
    document.querySelectorAll('[data-var]').forEach(b => b.onclick = () => { closeModal(); if (cartAdd(p, p.variants[+b.dataset.var].name)) drawPos(); });
  } else if (cartAdd(p)) drawPos();
}
async function scanBarcode(onCode){
  if (!('BarcodeDetector' in window)) return toast('Le scan par caméra n’est pas pris en charge sur ce navigateur. Utilisez Chrome sur Android, ou une douchette USB (elle tape le code automatiquement).', true);
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); } catch (e) { return toast('Accès à la caméra refusé.', true); }
  const ov = document.createElement('div');
  ov.style.cssText = 'position:fixed;inset:0;z-index:80;background:rgba(0,0,0,.85);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:20px';
  ov.innerHTML = '<div style="color:#fff;font-weight:700;font-size:18px">Scanner un code-barres</div><div style="position:relative;width:min(92vw,480px)"><video playsinline muted style="width:100%;border-radius:16px;background:#000;aspect-ratio:4/3;object-fit:cover"></video><div style="position:absolute;left:10%;right:10%;top:45%;height:2px;background:#E36A6A;box-shadow:0 0 12px #E36A6A"></div></div><button type="button" class="ghost" style="color:#fff;border-color:#fff;min-width:160px">Annuler</button>';
  document.body.appendChild(ov);
  const v = ov.querySelector('video'); v.srcObject = stream; await v.play();
  let stop = false; const end = () => { stop = true; stream.getTracks().forEach(t => t.stop()); ov.remove(); };
  ov.querySelector('button').onclick = end;
  const det = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'] });
  const loop = async () => { if (stop) return; try { const r = await det.detect(v); if (r.length) { end(); if (navigator.vibrate) navigator.vibrate(80); onCode(r[0].rawValue); return; } } catch (_) {} requestAnimationFrame(loop); };
  loop();
}
function drawPos(){
  const body = $('rBody');
  if (!S.products.filter(p => p.is_active !== false).length) {
    body.innerHTML = `<div class="card" style="text-align:center;padding:36px"><div style="font-size:42px"></div><h2 style="font-size:22px;margin:8px 0">Ajoutez votre carte</h2><p class="muted">Créez vos plats et boissons avec leurs photos, leur prix d’achat et leur prix de vente. Le stock se décompte tout seul à chaque vente.</p>${isMgr() ? '<button class="primary" type="button" id="rFirst">+ Ajouter un produit</button>' : '<p class="muted">Demandez au gérant d’ajouter les produits.</p>'}</div>`;
    if ($('rFirst')) $('rFirst').onclick = () => openProductForm(null);
    return;
  }
  S.rServer = S.rServer ?? myName();
  const list = S.products.filter(p => p.outlet === S.rOutlet && p.is_active !== false);
  const cats = [...new Set(list.map(p => p.category || 'Autres'))];
  if (S.rCat && !cats.includes(S.rCat)) S.rCat = null;
  const q = (S.rQ || '').toLowerCase();
  const shown = list.filter(p => !S.rCat || (p.category || 'Autres') === S.rCat).filter(p => !q || p.name.toLowerCase().includes(q) || (p.barcode || '') === q);
  const inCart = (id) => S.cart.filter(c => c.id === id).reduce((a, c) => a + c.qty, 0);
  const total = cartTotal(), count = cartCount(), holds = getHolds(), unsent = S.cart.filter(c => c.qty > c.sent).length;
  const c = prnCfg('caisse');
  body.innerHTML = offlinePanel() + `<div class="posgrid">
    <div>
      <div class="row" style="gap:6px;margin-bottom:10px;flex-wrap:nowrap">${Object.entries(OUTLETS).map(([k, [l, ic]]) => `<button type="button" class="${S.rOutlet === k ? 'primary' : 'ghost'}" data-outlet="${k}" style="flex:1">${l}</button>`).join('')}</div>
      <div class="row" style="gap:6px;margin-bottom:10px;flex-wrap:nowrap">
        <input id="rQ" type="search" placeholder="Rechercher ou scanner un code-barres…" value="${esc(S.rQ || '')}" style="flex:1;min-width:0" autocomplete="off">
        <button type="button" class="ghost small" id="rScan" title="Scanner" aria-label="Scanner un code-barres" style="min-width:44px">▦</button>
        <button type="button" class="ghost small" id="rFull" title="Plein écran" aria-label="Plein écran" style="min-width:44px">⤢</button>
      </div>
      <div class="row" style="gap:6px;margin-bottom:10px;overflow-x:auto;flex-wrap:nowrap">
        <button type="button" class="small ghost" id="rHolds" style="white-space:nowrap"> En attente${holds.length ? ` <span class="pill st-past_due">${holds.length}</span>` : ''}</button>
        <button type="button" class="small ghost" id="rHist" style="white-space:nowrap">Historique</button>
        <button type="button" class="small ghost" id="rPrn" style="white-space:nowrap"> Imprimante <span id="posPrnDot" style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#E0A100;vertical-align:middle"></span></button>
        ${c.type !== 'system' ? '<button type="button" class="small ghost" id="rDrawer" style="white-space:nowrap">Tiroir</button>' : ''}
      </div>
      <div class="row" style="gap:6px;margin-bottom:12px;overflow-x:auto;flex-wrap:nowrap"><button type="button" class="small ${!S.rCat ? '' : 'ghost'}" data-rcat="">Tout</button>${cats.map(cc => `<button type="button" class="small ${S.rCat === cc ? '' : 'ghost'}" data-rcat="${esc(cc)}" style="white-space:nowrap">${esc(cc)}</button>`).join('')}</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px">
        ${shown.map(p => { const n = inCart(p.id), out = p.track_stock && Number(p.stock_qty) - n <= 0, low = p.track_stock && !out && Number(p.stock_qty) <= Number(p.alert_qty), img = prodImg(p), promo = effPrice(p) < Number(p.sale_price);
          return `<button type="button" data-add="${esc(p.id)}" ${out && !n ? 'disabled' : ''} style="position:relative;display:flex;flex-direction:column;align-items:stretch;text-align:left;padding:0;border-radius:18px;border:1.5px solid ${n ? 'var(--green)' : 'var(--line)'};background:var(--card);min-height:0;overflow:hidden;box-shadow:0 2px 10px rgba(0,0,0,.04)">
            <div style="position:relative;aspect-ratio:1/1;background:var(--green-l);display:grid;place-items:center;font-size:44px;${out ? 'filter:grayscale(1);opacity:.55' : ''}">${img ? `<img src="${esc(img)}" alt="" loading="lazy" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">` : `<span style="font-family:var(--display);font-weight:800;color:var(--green);opacity:.55">${esc((p.name || '?').trim().charAt(0).toUpperCase())}</span>`}
              ${out ? '<span class="pill" style="position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);background:#E36A6A;color:#fff">Rupture</span>' : low ? '<span class="pill" style="position:absolute;top:8px;left:8px;background:#E8A317;color:#fff">Stock faible</span>' : ''}
              ${(p.variants || []).length ? '<span class="pill" style="position:absolute;bottom:8px;left:8px;background:rgba(255,255,255,.92);color:#222">Options</span>' : ''}</div>
            <div style="padding:10px 12px 12px"><strong style="display:block;font-size:14px;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p.name)}</strong>
              <div class="row between" style="gap:4px;margin-top:6px;flex-wrap:nowrap"><span><span style="font-weight:800;color:var(--green)">${money(effPrice(p))}</span>${promo ? ` <s class="muted" style="font-size:11px">${money(p.sale_price)}</s>` : ''}</span>${p.track_stock ? `<span class="pill ${out ? 'st-cancelled' : low ? 'st-past_due' : 'st-active'}" style="font-size:11px">${Math.max(0, +p.stock_qty)}</span>` : ''}</div></div>
            ${n ? `<span style="position:absolute;top:8px;right:8px;min-width:28px;height:28px;border-radius:14px;background:var(--green);color:#fff;font-weight:800;display:grid;place-items:center">${n}</span>` : ''}</button>`; }).join('') || '<p class="muted">Aucun produit.</p>'}
      </div>
    </div>
    <div class="card poscart" id="rCart" style="display:flex;flex-direction:column;gap:8px">
      <div class="row between"><h3 style="font-size:20px">Panier</h3><span class="muted"> ${count} article${count > 1 ? 's' : ''}</span></div>
      <button type="button" class="ghost small" id="rHold" ${S.cart.length ? '' : 'disabled'} style="width:100%;background:#FFF4E5;border-color:#F3C98B;color:#9A5B00"> Mettre en attente</button>
      <div style="max-height:40vh;overflow-y:auto">${S.cart.map(it => `<div class="row" style="padding:8px 0;border-bottom:1px dashed var(--line);flex-wrap:nowrap;gap:8px">
          <div style="min-width:0;flex:1"><strong style="display:block;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(it.name)}</strong><span class="muted" style="font-size:12px">${money(it.price)}${it.sent ? ` · ${plur(it.sent, 'envoyé', 'envoyés')}` : ''}</span></div>
          <div class="row" style="gap:4px;flex-wrap:nowrap"><button type="button" class="small ghost" data-dec="${esc(it.key)}" aria-label="Retirer un" style="min-width:34px;padding:0">−</button><strong style="min-width:20px;text-align:center">${it.qty}</strong><button type="button" class="small ghost" data-inc="${esc(it.key)}" aria-label="Ajouter un" style="min-width:34px;padding:0">+</button></div>
          <button type="button" class="small ghost" data-del="${esc(it.key)}" aria-label="Supprimer" style="min-width:30px;padding:0;border:0;color:var(--red)">✕</button></div>`).join('') || '<p class="muted" style="text-align:center;padding:18px 0">Touchez un produit pour l’ajouter.</p>'}</div>
      <div class="row" style="gap:6px;flex-wrap:nowrap"><input id="rTable" placeholder="# N° table / chambre" value="${esc(S.rTable || '')}" maxlength="30" style="flex:1;min-width:0"><input id="rServer" list="rServers" placeholder="Serveur(se)" value="${esc(S.rServer || '')}" maxlength="60" style="flex:1;min-width:0"><datalist id="rServers">${(() => { try { return JSON.parse(localStorage.getItem('hh_servers') || '[]'); } catch (_) { return []; } })().map(n => `<option value="${esc(n)}">`).join('')}</datalist></div>
      <div class="row between" style="margin:4px 0"><span style="font-size:20px;font-weight:700">Total</span><span style="font-family:var(--display);font-size:30px;font-weight:800;color:var(--green)">${money(total)}</span></div>
      <button class="ghost" type="button" id="rKitchen" style="width:100%;background:var(--ink);color:var(--card);border-color:var(--ink)" ${unsent ? '' : 'disabled'}> Envoyer en ${S.rOutlet === 'bar' ? 'préparation (bar)' : 'cuisine'}${unsent ? ` · ${unsent}` : ''}</button>
      <button class="ghost" type="button" id="rBill" style="width:100%" ${S.cart.length ? '' : 'disabled'}> Imprimer l’addition</button>
      <button class="primary" type="button" id="rPay" style="width:100%;min-height:56px;font-size:18px" ${S.cart.length ? '' : 'disabled'}>Encaisser · ${money(total)}</button>
    </div></div>
    ${S.cart.length ? `<button type="button" class="primary posfab" id="rFab"> ${count} · ${money(total)}</button>` : ''}`;
  prnStatus();
  body.querySelectorAll('[data-outlet]').forEach(b => b.onclick = () => { S.rOutlet = b.dataset.outlet; S.rCat = null; drawPos(); });
  body.querySelectorAll('[data-rcat]').forEach(b => b.onclick = () => { S.rCat = b.dataset.rcat || null; drawPos(); });
  const tryCode = (code) => { code = String(code || '').trim(); if (!code) return false; const p = S.products.find(x => x.barcode && x.barcode === code); if (!p) return false; if (p.outlet !== S.rOutlet) S.rOutlet = p.outlet; S.rQ = ''; pickProduct(p); return true; };
  $('rQ').oninput = () => { S.rQ = $('rQ').value; clearTimeout(S.rQt); S.rQt = setTimeout(() => { drawPos(); const qq = $('rQ'); qq.focus(); qq.setSelectionRange(qq.value.length, qq.value.length); }, 300); };
  $('rQ').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(S.rQt); if (!tryCode($('rQ').value)) { S.rQ = $('rQ').value; drawPos(); if (/^\d{6,}$/.test(S.rQ)) toast('Aucun produit avec ce code-barres.', true); } } };
  $('rScan').onclick = () => scanBarcode((code) => { if (!tryCode(code)) toast('Aucun produit avec le code ' + code + '.', true); });
  $('rFull').onclick = () => { try { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); } catch (_) {} };
  $('rHolds').onclick = openHolds; $('rHist').onclick = () => { S.rTab = 'ventes'; renderResto(); };
  $('rPrn').onclick = () => openPrinterSetup('caisse'); if ($('rDrawer')) $('rDrawer').onclick = openDrawer;
  $('rTable').oninput = () => { S.rTable = $('rTable').value; };
  $('rServer').oninput = () => { S.rServer = $('rServer').value; };
  const find = (k) => S.cart.find(x => x.key === k);
  body.querySelectorAll('[data-add]').forEach(b => b.onclick = () => pickProduct(S.products.find(p => p.id === b.dataset.add)));
  body.querySelectorAll('[data-inc]').forEach(b => b.onclick = () => { const it = find(b.dataset.inc); const p = S.products.find(x => x.id === it.id); if (p && cartAdd(p, it.variant)) drawPos(); });
  body.querySelectorAll('[data-dec]').forEach(b => b.onclick = () => { const it = find(b.dataset.dec); it.qty -= 1; if (it.qty <= 0) S.cart = S.cart.filter(x => x !== it); drawPos(); });
  body.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { S.cart = S.cart.filter(x => x.key !== b.dataset.del); drawPos(); });
  if ($('rFab')) $('rFab').onclick = () => $('rCart').scrollIntoView({ behavior: 'smooth' });
  $('rHold').onclick = holdCurrent;
  $('rKitchen').onclick = sendKitchen;
  $('rBill').onclick = () => { const s = { number: '—', total: cartTotal(), outlet: S.rOutlet, table: S.rTable, server: S.rServer, created_at: new Date().toISOString() }, items = S.cart.map(x => ({ name: x.name, qty: x.qty, unit_price: x.price }));
    printDocument('caisse', (w) => escTicket(w, s, items, { bill: true, title: 'ADDITION' }), () => printPosTicket({ ...s, number: 'Addition' }, items)); };
  $('rPay').onclick = () => openPosPay(total);
}
function rememberServer(){ const n = (S.rServer || '').trim(); if (!n) return; try { const l = JSON.parse(localStorage.getItem('hh_servers') || '[]').filter(x => x !== n); l.unshift(n); localStorage.setItem('hh_servers', JSON.stringify(l.slice(0, 12))); } catch (_) {} }
function holdCurrent(){
  if (!S.cart.length) return;
  const h = getHolds(); const id = S.holdId || ('A' + Date.now().toString(36).slice(-4).toUpperCase());
  const rec = { id, table: S.rTable || '', server: S.rServer || '', outlet: S.rOutlet, cart: S.cart, at: new Date().toISOString() };
  setHolds([rec, ...h.filter(x => x.id !== id)]); rememberServer();
  S.cart = []; S.rTable = ''; S.holdId = null; toast(`Commande ${rec.table ? 'table ' + rec.table : id} mise en attente.`); drawPos();
}
function openHolds(){
  const h = getHolds();
  modal(`<h2 style="font-size:22px;margin-bottom:10px">Commandes en attente</h2>${h.length ? h.map(x => `<div class="card" style="padding:12px;margin-bottom:8px"><div class="row between" style="flex-wrap:nowrap"><div><strong>${x.table ? 'Table ' + esc(x.table) : 'Commande ' + esc(x.id)}</strong> <span class="muted">· ${esc(OUTLETS[x.outlet][0])}${x.server ? ' · ' + esc(x.server) : ''}</span><div class="muted" style="font-size:12px">${new Date(x.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} · ${plur(x.cart.reduce((a, c) => a + c.qty, 0), 'article', 'articles')} · ${money(x.cart.reduce((a, c) => a + c.qty * c.price, 0))}</div></div>
    <div class="row" style="gap:6px;flex-wrap:nowrap"><button class="small" type="button" data-resume="${esc(x.id)}">Reprendre</button><button class="small ghost" type="button" data-drop="${esc(x.id)}" aria-label="Supprimer" style="color:var(--red)">✕</button></div></div></div>`).join('') : '<p class="muted">Aucune commande en attente.</p>'}
    <p class="muted" style="font-size:12px">Les commandes en attente sont gardées sur cet appareil.</p>`);
  document.querySelectorAll('[data-resume]').forEach(b => b.onclick = () => { if (S.cart.length) holdCurrent(); const all = getHolds(); const x = all.find(y => y.id === b.dataset.resume); setHolds(all.filter(y => y.id !== x.id)); S.cart = x.cart; S.rTable = x.table; S.rServer = x.server; S.rOutlet = x.outlet; S.holdId = x.id; closeModal(); drawPos(); });
  document.querySelectorAll('[data-drop]').forEach(b => b.onclick = () => { setHolds(getHolds().filter(y => y.id !== b.dataset.drop)); openHolds(); drawPos(); });
}
async function sendKitchen(){
  const items = S.cart.filter(c => c.qty > c.sent).map(c => ({ qty: c.qty - c.sent, name: c.name, prep: c.prep }));
  if (!items.length) return;
  if (!S.holdId) S.holdId = 'A' + Date.now().toString(36).slice(-4).toUpperCase();
  const o = { ref: S.holdId, outlet: S.rOutlet, table: S.rTable, server: S.rServer, items };
  await printDocument('cuisine', (w) => escKitchen(w, o), () => printKitchenHtml(o));
  S.cart.forEach(c => { c.sent = c.qty; }); rememberServer();
  if (prnCfg('cuisine').auto !== false) { /* bon envoyé */ }
  toast('Bon envoyé en ' + (S.rOutlet === 'bar' ? 'préparation.' : 'cuisine.')); drawPos();
}
function openPosPay(total){
  const st = { mode: 'cash', received: '', op: 'wave', ref: '' };
  const round = (v, s) => Math.ceil(v / s) * s;
  const chips = [...new Set([total, round(total, 500), round(total, 1000), round(total, 2000), round(total, 5000), round(total, 10000)])].filter(v => v >= total).slice(0, 4);
  modal('<div id="pp"></div>'); $('modalBody').style.maxWidth = '520px';
  const draw = () => {
    const change = st.mode === 'cash' && +st.received >= total ? +st.received - total : null;
    $('pp').innerHTML = `<div class="row between" style="margin-bottom:12px"><h2 style="font-size:24px">Encaisser</h2><button class="small ghost" data-close aria-label="Fermer" style="border:0;font-size:18px">✕</button></div>
      <div style="border-radius:18px;padding:16px 18px;margin-bottom:14px;background:var(--green-l)"><div style="font-size:12px;font-weight:800;letter-spacing:.14em;color:var(--muted)">${esc(OUTLETS[S.rOutlet][0].toUpperCase())}${S.rTable ? ' · ' + esc(S.rTable) : ''}${S.rServer ? ' · ' + esc(S.rServer) : ''}</div><div style="font-family:var(--display);font-weight:800;font-size:34px">${money(total)}</div></div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:14px">${[['cash', '', 'Espèces'], ['mobile', '', 'Mobile'], ['card', '', 'Carte']].map(([k, ic, l]) => `<button type="button" data-pm="${k}" style="min-height:72px;display:flex;flex-direction:column;gap:2px;align-items:center;justify-content:center;border-radius:14px;border:2px solid ${st.mode === k ? 'var(--green)' : 'var(--line)'};background:${st.mode === k ? 'var(--green-l)' : 'var(--card)'};font-weight:700"><span style="font-size:22px">${ic}</span>${l}</button>`).join('')}</div>
      ${st.mode === 'cash' ? `<label for="ppGiven">Montant reçu</label><input id="ppGiven" inputmode="numeric" value="${esc(st.received)}" placeholder="${total}">
        <div class="row" style="gap:6px;margin:8px 0">${chips.map(v => `<button type="button" class="small ghost" data-given="${v}">${money(v)}</button>`).join('')}</div>
        ${change !== null ? `<div class="row between card" style="background:var(--gold-l);margin:8px 0"><strong>Monnaie à rendre</strong><strong style="font-size:22px">${money(change)}</strong></div>` : ''}` : ''}
      ${st.mode === 'mobile' ? `<div class="row" style="gap:6px;margin-bottom:8px">${POS_OPS.map(([k, l]) => `<button type="button" class="small ${st.op === k ? '' : 'ghost'}" data-op="${k}">${l}</button>`).join('')}</div>` : ''}
      <button class="primary" type="button" id="ppGo" style="width:100%;min-height:54px;font-size:17px;margin-top:14px">Valider · ${money(total)}</button>`;
    $('pp').querySelectorAll('[data-pm]').forEach(b => b.onclick = () => { st.mode = b.dataset.pm; draw(); });
    $('pp').querySelectorAll('[data-op]').forEach(b => b.onclick = () => { st.op = b.dataset.op; draw(); });
    $('pp').querySelectorAll('[data-given]').forEach(b => b.onclick = () => { st.received = b.dataset.given; draw(); });
    if ($('ppGiven')) $('ppGiven').onchange = () => { st.received = $('ppGiven').value.replace(/\D/g, ''); draw(); };
    if ($('ppRef')) $('ppRef').oninput = () => { st.ref = $('ppRef').value; };
    $('ppGo').onclick = async () => {
      if (st.mode === 'cash' && st.received && +st.received < total) return toast('Le montant reçu est inférieur au total.', true);
      const b = $('ppGo'); b.disabled = true;
      const method = st.mode === 'cash' ? 'cash' : st.mode === 'card' ? 'card' : st.op;
      const items = S.cart.map(c => ({ product_id: c.id, qty: c.qty, variant: c.variant }));
      const payload = { p_est: S.est, p_outlet: S.rOutlet, p_items: items, p_method: method, p_reference: st.mode === 'mobile' ? st.ref.trim() : null, p_table: S.rTable || null, p_server: S.rServer || null };
      let { data, error } = navigator.onLine ? await sb.rpc('pos_checkout_v2', payload) : { data: null, error: { message: 'offline' } };
      if (error && isNetErr(error)) { data = offlineSale(payload, { total }); error = null; S.products.forEach(p => { const n = S.cart.filter(c => c.id === p.id).reduce((a, c) => a + c.qty, 0); if (n && p.track_stock) p.stock_qty = Number(p.stock_qty) - n; }); cacheSet('prods_' + S.est, S.products); }
      if (error) { b.disabled = false; return toast(errMsg(error), true); }
      const lines = S.cart.map(c => ({ name: c.name, qty: c.qty, unit_price: c.price })), table = S.rTable, server = S.rServer;
      rememberServer(); S.cart = []; S.rTable = ''; S.holdId = null;
      const sale = { number: data.number, total: data.total, outlet: S.rOutlet, table, server, method, created_at: new Date().toISOString() };
      const cfg = prnCfg('caisse');
      const doPrint = () => printDocument('caisse', (w) => escTicket(w, sale, lines, { change, drawer: method === 'cash' && cfg.drawer }), () => printPosTicket(sale, lines));
      modal(`<div style="text-align:center"><div style="width:64px;height:64px;border-radius:50%;background:var(--green-l);display:grid;place-items:center;margin:0 auto 10px;font-size:30px">✓</div>
        <h2 style="font-size:24px;margin-bottom:4px">Ticket n° ${data.number} encaissé</h2>${data.offline ? '<p class="pill st-past_due" style="display:inline-block">Hors connexion : sera envoyé au retour du réseau</p>' : ''}<p style="font-family:var(--display);font-size:30px;font-weight:800;margin:4px 0">${money(data.total)}</p>
        ${change !== null && change > 0 ? `<p class="muted">Monnaie à rendre : <strong>${money(change)}</strong></p>` : ''}<p class="muted" style="font-size:13px">Stock mis à jour · recette ajoutée à la caisse</p>
        <p style="font-size:13px;margin:4px 0 0"><a href="#" id="tkFmt"> ${esc(PRN_TYPES[cfg.type][1])} · ${cfg.type === 'system' ? esc(PRINT_FMTS.ticket[getFmt('ticket')]) : cfg.width + ' mm'} · changer</a></p></div>
        <div class="row" style="margin-top:14px"><button class="ghost" type="button" id="tkPrint" style="flex:1">Imprimer le ticket</button><button class="primary" data-close style="flex:1">Nouvelle commande</button></div>`);
      $('tkFmt').onclick = (e) => { e.preventDefault(); openPrinterSetup('caisse'); };
      $('tkPrint').onclick = doPrint;
      if (cfg.auto) doPrint(); else if (method === 'cash' && cfg.drawer && cfg.type !== 'system') openDrawer();
      if (!data.offline) renderResto(); else drawPos();
    };
  };
  draw();
}
function openProductForm(p, preset){
  const isNew = !p;
  p = p || { outlet: (preset && preset.outlet) || S.rOutlet || 'restaurant', unit: S.rOutlet === 'bar' ? 'bouteille' : 'plat', track_stock: true, alert_qty: 5, purchase_price: 0, images: [], tags: [], variants: [], is_active: true };
  const st = { images: [...(p.images && p.images.length ? p.images : (p.image_url ? [p.image_url] : []))], tags: [...(p.tags || [])], variants: (p.variants || []).map(v => ({ ...v })), again: !!(preset && preset.again) };
  const cats = [...new Set([...(PROD_CATS.restaurant), ...(PROD_CATS.bar), ...S.products.map(x => x.category).filter(Boolean)])];
  const sec = (t, sub) => `<div style="margin:18px 0 10px;padding-bottom:6px;border-bottom:1px solid var(--line)"><strong style="font-size:16px">${t}</strong>${sub ? `<div class="muted" style="font-size:12px">${sub}</div>` : ''}</div>`;
  modal(`<div class="row between"><div><div class="eyebrow">${isNew ? 'Nouveau produit' : 'Modifier le produit'}</div><h2 style="font-size:24px;margin:2px 0 4px">${isNew ? 'Ajouter un produit' : esc(p.name)}</h2></div><button class="small ghost" data-close style="border:0;font-size:18px" aria-label="Fermer">✕</button></div>
    <form id="pfForm">
      <div class="muted" style="font-size:12px;font-weight:800;letter-spacing:.08em;margin:6px 0">PHOTOS DU PRODUIT (4 MAXIMUM)</div>
      <div id="pfImgs" style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px"></div>
      <input id="pfImg" type="file" accept="image/jpeg,image/png,image/webp" multiple class="sr-only">
      ${sec('Informations de base')}
      <div class="row" style="gap:6px;margin-bottom:12px;flex-wrap:nowrap">${Object.entries(OUTLETS).map(([k, [l, ic]]) => `<label class="card" style="flex:1;padding:10px;margin:0;cursor:pointer;display:flex;gap:8px;align-items:center"><input type="radio" name="pfOut" value="${k}" ${p.outlet === k ? 'checked' : ''} style="width:18px;min-height:18px">${l}</label>`).join('')}</div>
      <div class="field"><label for="pfName">Nom du produit</label><input id="pfName" required maxlength="80" value="${esc(p.name || '')}" placeholder="ex. Poulet braisé, Flag 65cl"></div>
      <div class="row" style="gap:10px"><div class="field" style="flex:1 1 160px"><label for="pfCat">Catégorie</label><input id="pfCat" list="pfCats" maxlength="40" value="${esc(p.category || '')}" placeholder="ex. Plats, Bières"><datalist id="pfCats">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist></div>
        <div class="field" style="flex:1 1 110px"><label for="pfUnit">Unité</label><select id="pfUnit" data-max="20" data-value="${esc(p.unit || '')}">${UNITS.map(u => `<option ${u === p.unit ? 'selected' : ''}>${u}</option>`).join('')}</select></div></div>
      ${sec('Prix et promotions')}
      <div class="row" style="gap:10px"><div class="field" style="flex:1"><label for="pfSell">Prix normal *</label><input id="pfSell" inputmode="numeric" required value="${p.sale_price != null ? +p.sale_price : ''}" placeholder="0"></div>
        <div class="field" style="flex:1"><label for="pfPromo">Prix promotionnel</label><input id="pfPromo" inputmode="numeric" value="${p.promo_price != null ? +p.promo_price : ''}" placeholder="—"></div></div>
      <details class="card" style="padding:12px 14px;margin:0 0 6px" ${p.purchase_price > 0 || p.supplier ? 'open' : ''}><summary style="cursor:pointer;font-weight:700"> Prix d’achat & fournisseur <span class="muted" style="font-weight:400;font-size:12px">— pour calculer la marge et valoriser le stock</span></summary>
        <div class="row" style="gap:10px;margin-top:10px"><div class="field" style="flex:1"><label for="pfBuy">Prix d’achat</label><input id="pfBuy" inputmode="numeric" value="${+p.purchase_price || ''}" placeholder="0"></div><div class="field" style="flex:1"><label for="pfSup">Fournisseur</label><input id="pfSup" maxlength="80" value="${esc(p.supplier || '')}" placeholder="ex. Solibra"></div></div></details>
      <p class="muted" id="pfMargin" style="margin:0 0 6px;font-size:13px"></p>
      ${sec('Stock', '')}
      <label class="row between" style="flex-wrap:nowrap;font-weight:600;margin-bottom:8px"><span>Gérer le stock</span><input type="checkbox" id="pfTrack" ${p.track_stock ? 'checked' : ''} style="width:22px;min-height:22px"></label>
      <div class="row" id="pfStockRow" style="gap:10px">${isNew ? `<div class="field" style="flex:1"><label for="pfInit">Stock disponible</label><input id="pfInit" inputmode="decimal" placeholder="0"></div>` : `<div class="field" style="flex:1"><label>Stock disponible</label><input value="${+p.stock_qty} ${esc(p.unit)}" disabled></div>`}
        <div class="field" style="flex:1"><label for="pfAlert">Alerte quand il reste</label><input id="pfAlert" inputmode="decimal" value="${+p.alert_qty || 0}"></div></div>
      <div class="field"><label for="pfBar">Code-barres</label><div class="row" style="gap:6px;flex-wrap:nowrap"><input id="pfBar" maxlength="64" value="${esc(p.barcode || '')}" placeholder="ex. 6001234567890" style="flex:1;min-width:0"><button type="button" class="primary small" id="pfScan" aria-label="Scanner" style="min-width:48px">▦</button></div></div>
      <div id="pfPrepBox">${sec(' Cuisine')}<div class="field"><label for="pfPrep">Temps de préparation (minutes)</label><input id="pfPrep" inputmode="numeric" value="${p.prep_minutes ?? ''}" placeholder="ex. 15"><small class="muted">Affiché sur le bon de cuisine. Laissez vide si non applicable.</small></div></div>
      ${sec('Description')}
      <textarea id="pfDesc" maxlength="2000" rows="3" placeholder="Décrivez votre produit (ingrédients, accompagnement…)" style="width:100%;padding:10px 12px;border-radius:12px;border:1px solid var(--line);font:inherit;background:var(--card);color:inherit">${esc(p.description || '')}</textarea>
      ${sec('Variantes du produit', 'Tailles, cuissons, accompagnements… avec un prix propre si besoin')}
      <div id="pfVars"></div><button type="button" class="ghost small" id="pfVarAdd">+ Ajouter une variante</button>
      ${sec('Publication')}
      <label class="row between" style="flex-wrap:nowrap;font-weight:600;margin-bottom:8px"><span>Produit actif (visible en caisse)</span><input type="checkbox" id="pfActive" ${p.is_active !== false ? 'checked' : ''} style="width:22px;min-height:22px"></label>
      ${isNew ? `<label class="row between" style="flex-wrap:nowrap;font-weight:600;margin-bottom:12px"><span>Ajouter un autre produit<br><span class="muted" style="font-weight:400;font-size:12px">Rester sur le formulaire après la création</span></span><input type="checkbox" id="pfAgain" ${st.again ? 'checked' : ''} style="width:22px;min-height:22px"></label>` : ''}
      <button class="primary" style="width:100%;min-height:52px" id="pfBtn">${isNew ? 'Créer le produit' : 'Enregistrer'}</button>
      ${!isNew ? `<div class="row" style="margin-top:10px;gap:6px">${p.track_stock ? `<button type="button" class="small ghost" id="pfIn" style="flex:1">+ Entrée de stock</button><button type="button" class="small ghost" id="pfInv" style="flex:1">Inventaire</button><button type="button" class="small ghost" id="pfLoss" style="flex:1">Perte / casse</button>` : ''}<button type="button" class="small ghost" id="pfDel" style="flex:1;color:var(--red)">Retirer de la carte</button></div>` : ''}
    </form>`);
  $('modalBody').style.maxWidth = '640px';
  const num = (id) => { const v = String(($(id) || {}).value || '').replace(/\s/g, '').replace(',', '.'); return v === '' ? null : Number(v); };
  const drawImgs = () => { $('pfImgs').innerHTML = st.images.map((u, i) => `<div style="position:relative;aspect-ratio:1/1;border-radius:14px;overflow:hidden;border:1px solid var(--line)"><img src="${esc(u)}" alt="" style="width:100%;height:100%;object-fit:cover">${i === 0 ? '<span class="pill" style="position:absolute;bottom:4px;left:4px;font-size:10px;background:var(--ink);color:var(--card)">Principale</span>' : ''}<button type="button" data-rmimg="${i}" aria-label="Retirer" style="position:absolute;top:4px;right:4px;min-height:26px;width:26px;padding:0;border-radius:50%;border:0;background:rgba(0,0,0,.6);color:#fff">✕</button></div>`).join('')
      + (st.images.length < 4 ? `<label for="pfImg" style="aspect-ratio:1/1;border-radius:14px;border:2px dashed var(--line);display:grid;place-items:center;cursor:pointer;text-align:center;margin:0;background:var(--card)"><span class="muted" style="font-size:12px"><br>Galerie (${st.images.length}/4)<br><span style="font-size:10px">JPG, PNG, WebP</span></span></label>` : '');
    $('pfImgs').querySelectorAll('[data-rmimg]').forEach(b => b.onclick = () => { st.images.splice(+b.dataset.rmimg, 1); drawImgs(); }); };
  const drawVars = () => { $('pfVars').innerHTML = st.variants.map((v, i) => `<div class="row" style="gap:6px;margin-bottom:6px;flex-wrap:nowrap"><input data-vn="${i}" maxlength="60" value="${esc(v.name || '')}" placeholder="ex. Grand, Bien cuit, + frites" style="flex:2;min-width:0"><input data-vp="${i}" inputmode="numeric" value="${v.price ?? ''}" placeholder="Prix (sinon prix normal)" style="flex:1;min-width:0"><button type="button" class="small ghost" data-vrm="${i}" aria-label="Retirer" style="min-width:36px;padding:0;color:var(--red)">✕</button></div>`).join('');
    $('pfVars').querySelectorAll('[data-vn]').forEach(x => x.oninput = () => { st.variants[+x.dataset.vn].name = x.value; });
    $('pfVars').querySelectorAll('[data-vp]').forEach(x => x.oninput = () => { const v = x.value.replace(/\D/g, ''); st.variants[+x.dataset.vp].price = v === '' ? null : Number(v); });
    $('pfVars').querySelectorAll('[data-vrm]').forEach(b => b.onclick = () => { st.variants.splice(+b.dataset.vrm, 1); drawVars(); }); };
  drawImgs(); drawVars();
  $('pfVarAdd').onclick = () => { if (st.variants.length >= 30) return; st.variants.push({ name: '', price: null }); drawVars(); };
  const mg = () => { const b = num('pfBuy') || 0, s = num('pfPromo') && num('pfPromo') < (num('pfSell') || 0) ? num('pfPromo') : (num('pfSell') || 0); $('pfMargin').textContent = s > 0 ? `Marge : ${money(s - b)} par ${$('pfUnit').value} (${Math.round((s - b) / s * 100)} %)` : ''; };
  ['pfBuy', 'pfSell', 'pfPromo'].forEach(i => $(i).oninput = mg); $('pfUnit').onchange = mg; mg();
  const tr = () => { $('pfStockRow').style.display = $('pfTrack').checked ? '' : 'none'; }; $('pfTrack').onchange = tr; tr();
  const prepVis = () => { const o = document.querySelector('[name=pfOut]:checked').value; $('pfPrepBox').style.display = o === 'restaurant' ? '' : 'none'; };
  document.querySelectorAll('[name=pfOut]').forEach(r => r.onchange = prepVis); prepVis();
  $('pfScan').onclick = () => scanBarcode((code) => { $('pfBar').value = code; });
  $('pfImg').onchange = async () => { const files = [...$('pfImg').files].slice(0, 4 - st.images.length); $('pfImg').value = '';
    for (const f of files) { try { const u = await uploadProductPhoto(f); st.images.push(u); drawImgs(); } catch (e) { toast(errMsg(e), true); } } };
  $('pfForm').onsubmit = async (e) => { e.preventDefault(); const b = $('pfBtn'); b.disabled = true;
    const promo = num('pfPromo');
    const vars = st.variants.filter(v => (v.name || '').trim()).map(v => ({ name: v.name.trim().slice(0, 60), price: v.price == null ? null : Number(v.price) }));
    if (new Set(vars.map(v => v.name.toLowerCase())).size !== vars.length) { b.disabled = false; return toast('Deux variantes portent le même nom.', true); }
    const row = { outlet: document.querySelector('[name=pfOut]:checked').value, name: $('pfName').value.trim(), category: $('pfCat').value.trim() || null, unit: $('pfUnit').value,
      sale_price: num('pfSell') || 0, promo_price: promo && promo > 0 ? promo : null, purchase_price: num('pfBuy') || 0, supplier: $('pfSup').value.trim() || null,
      track_stock: $('pfTrack').checked, alert_qty: num('pfAlert') || 0, barcode: $('pfBar').value.trim() || null, prep_minutes: num('pfPrep'),
      description: $('pfDesc').value.trim() || null, tags: [], variants: vars, images: st.images, image_url: st.images[0] || null, is_active: $('pfActive').checked };
    if (row.barcode) { const dup = S.products.find(x => x.barcode === row.barcode && x.id !== p.id); if (dup) { b.disabled = false; return toast(`Ce code-barres est déjà utilisé par « ${dup.name} ».`, true); } }
    const res = isNew ? await sb.from('products').insert({ ...row, establishment_id: S.est }).select('id').single() : await sb.from('products').update(row).eq('id', p.id).select('id').single();
    if (res.error) { b.disabled = false; return toast(errMsg(res.error), true); }
    if (isNew && row.track_stock && num('pfInit') > 0) {
      const { error } = await sb.rpc('stock_entry', { p_product: res.data.id, p_kind: 'purchase', p_qty: num('pfInit'), p_unit_cost: row.purchase_price, p_supplier: row.supplier, p_note: 'Stock de départ' });
      if (error) toast(errMsg(error), true);
    }
    toast(isNew ? `« ${row.name} » ajouté.` : 'Produit enregistré.'); S.rOutlet = row.outlet;
    const again = isNew && $('pfAgain') && $('pfAgain').checked;
    closeModal(); await renderResto(); if (again) openProductForm(null, { outlet: row.outlet, again: true }); };
  if ($('pfIn')) $('pfIn').onclick = () => openStockEntry(p, 'purchase');
  if ($('pfInv')) $('pfInv').onclick = () => openStockEntry(p, 'adjust');
  if ($('pfLoss')) $('pfLoss').onclick = () => openStockEntry(p, 'loss');
  if ($('pfDel')) $('pfDel').onclick = async () => { const { error } = await sb.from('products').update({ is_active: false }).eq('id', p.id); if (error) return toast(errMsg(error), true); closeModal(); toast('Produit retiré de la carte. L’historique est conservé.'); renderResto(); };
}
function drawProducts(){
  const body = $('rBody');
  const by = (o) => S.products.filter(p => p.outlet === o);
  const margin = (p) => Number(p.sale_price) > 0 ? Math.round((Number(p.sale_price) - Number(p.purchase_price)) / Number(p.sale_price) * 100) : 0;
  body.innerHTML = Object.entries(OUTLETS).map(([o, [l, ic]]) => `<h3 style="font-size:18px;margin:6px 0 10px">${l} <span class="muted" style="font-size:14px">· ${plur(by(o).length, 'produit', 'produits')}</span></h3>
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px;margin-bottom:20px">${by(o).map(p => `<div class="card" style="padding:10px;display:flex;gap:10px;flex-direction:column">
      ${prodThumb(p, 110)}
      <div style="${p.is_active === false ? 'color:var(--muted)' : ''}"><strong>${esc(p.name)}</strong>${p.is_active === false ? ' <span class="pill st-cancelled">inactif</span>' : ''}${effPrice(p) < Number(p.sale_price) ? ' <span class="pill st-past_due">promo</span>' : ''}${(p.variants || []).length ? ` <span class="pill st-trial">${plur(p.variants.length, 'variante', 'variantes')}</span>` : ''}<div class="muted" style="font-size:12px">${esc(p.category || 'Sans catégorie')} · ${esc(p.unit)}${p.barcode ? ' · ▦ ' + esc(p.barcode) : ''}</div></div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px;font-size:12px"><div><div class="muted">Achat</div><strong>${money(p.purchase_price)}</strong></div><div><div class="muted">Vente</div><strong style="color:var(--green)">${money(p.sale_price)}</strong></div><div><div class="muted">Marge</div><strong>${margin(p)} %</strong></div></div>
      <div class="row between">${p.track_stock ? `<span><span class="muted" style="font-size:12px">Stock </span><strong>${+p.stock_qty}</strong></span>${stockTxt(p).includes('pill') ? stockTxt(p) : ''}` : '<span class="muted" style="font-size:12px">Stock non suivi</span>'}</div>
      <div class="row" style="gap:6px"><button class="small" type="button" data-edit="${esc(p.id)}" style="flex:1">Modifier</button>${p.track_stock ? `<button class="small ghost" type="button" data-sin="${esc(p.id)}" style="flex:1">+ Stock</button>` : ''}</div>
    </div>`).join('') || `<p class="muted">Aucun produit. <a href="#" data-newo="${o}">Ajouter</a></p>`}</div>`).join('');
  body.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => openProductForm(S.products.find(p => p.id === b.dataset.edit)));
  body.querySelectorAll('[data-sin]').forEach(b => b.onclick = () => openStockEntry(S.products.find(p => p.id === b.dataset.sin), 'purchase'));
  body.querySelectorAll('[data-newo]').forEach(a => a.onclick = (e) => { e.preventDefault(); S.rOutlet = a.dataset.newo; openProductForm(null); });
}
function openStockEntry(p, kind){
  const T = { purchase: ['Entrée de stock', 'Quantité reçue', 'Enregistrer l’entrée'], adjust: ['Inventaire', 'Quantité comptée en réalité', 'Corriger le stock'], loss: ['Perte / casse', 'Quantité perdue', 'Enregistrer la perte'] }[kind];
  modal(`<div class="eyebrow">${esc(p.name)} · stock actuel ${+p.stock_qty} ${esc(p.unit)}</div><h2 style="font-size:24px;margin:4px 0 12px">${T[0]}</h2>
    <form id="seForm"><div class="field"><label for="seQty">${T[1]}</label><input id="seQty" inputmode="decimal" required style="font-size:22px"></div>
    ${kind === 'purchase' ? `<div class="row" style="gap:10px"><div class="field" style="flex:1"><label for="seCost">Prix d’achat unitaire</label><input id="seCost" inputmode="numeric" value="${+p.purchase_price || ''}"></div><div class="field" style="flex:1"><label for="seSup">Fournisseur</label><input id="seSup" maxlength="80" placeholder="ex. Solibra"></div></div><p class="muted" id="seTot" style="margin:-6px 0 12px;font-size:13px"></p>` : ''}
    <div class="field"><label for="seNote">${kind === 'loss' ? 'Raison (obligatoire)' : 'Note'}</label><input id="seNote" maxlength="200" ${kind === 'loss' ? 'required placeholder="ex. bouteille cassée"' : ''}></div>
    <button class="primary" style="width:100%" id="seBtn">${T[2]}</button>
    ${kind === 'purchase' ? '<p class="muted" style="font-size:12px;margin:10px 0 0">Pour suivre la sortie d’argent, enregistrez aussi l’achat dans Dépenses.</p>' : ''}</form>`);
  const n = (id) => Number(String(($(id) || {}).value || '0').replace(/\s/g, '').replace(',', '.')) || 0;
  if ($('seTot')) { const f = () => { $('seTot').textContent = n('seQty') && n('seCost') ? `Montant de l’achat : ${money(n('seQty') * n('seCost'))}` : ''; }; $('seQty').oninput = f; $('seCost').oninput = f; }
  $('seForm').onsubmit = async (e) => { e.preventDefault(); const b = $('seBtn'); b.disabled = true;
    const { data, error } = await sb.rpc('stock_entry', { p_product: p.id, p_kind: kind, p_qty: n('seQty'), p_unit_cost: kind === 'purchase' ? n('seCost') : null, p_supplier: $('seSup') ? $('seSup').value : null, p_note: $('seNote').value });
    if (error) { b.disabled = false; return toast(errMsg(error), true); }
    closeModal(); toast(`Stock de ${p.name} : ${+data} ${p.unit}.`); renderResto(); };
}
async function drawStock(){
  const body = $('rBody'); body.innerHTML = skeletonView();
  const tracked = S.products.filter(p => p.track_stock && p.is_active !== false);
  const low = tracked.filter(p => Number(p.stock_qty) <= Number(p.alert_qty)).sort((a, b) => a.stock_qty - b.stock_qty);
  const value = tracked.reduce((a, p) => a + Math.max(0, Number(p.stock_qty)) * Number(p.purchase_price), 0);
  const { data: mv } = await sb.from('stock_movements').select('*').eq('establishment_id', S.est).order('created_at', { ascending: false }).limit(60);
  const name = (id) => (S.products.find(p => p.id === id) || {}).name || 'Produit retiré';
  const K = { purchase: ['Entrée', 'st-active'], sale: ['Vente', 'st-trial'], adjust: ['Inventaire', 'st-past_due'], loss: ['Perte', 'st-cancelled'], cancel: ['Annulation', 'st-trial'] };
  body.innerHTML = `<div class="kpis" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-bottom:16px">
      <div class="card kpi"><div class="l muted">Valeur du stock (prix d’achat)</div><div style="font-family:var(--display);font-size:26px;font-weight:800">${money(value)}</div></div>
      <div class="card kpi"><div class="l muted">Produits suivis</div><div style="font-family:var(--display);font-size:26px;font-weight:800">${tracked.length}</div></div>
      <div class="card kpi"><div class="l muted">À réapprovisionner</div><div style="font-family:var(--display);font-size:26px;font-weight:800;color:${low.length ? 'var(--red)' : 'inherit'}">${low.length}</div></div></div>
    ${low.length ? `<div class="card" style="margin-bottom:16px;border-color:var(--gold-l)"><h3 style="font-size:18px;margin-bottom:8px"> À commander</h3>${low.map(p => `<div class="row between" style="padding:8px 0;border-bottom:1px solid var(--line)"><span><strong>${esc(p.name)}</strong> <span class="muted">· reste ${+p.stock_qty} ${esc(p.unit)} (alerte ${+p.alert_qty})</span></span><button class="small" type="button" data-sin="${esc(p.id)}">+ Stock</button></div>`).join('')}</div>` : ''}
    <div class="card" style="margin-bottom:16px"><h3 style="font-size:18px;margin-bottom:8px">État du stock</h3><div class="tablewrap"><table class="table"><thead><tr><th>Produit</th><th>Stock</th><th>Prix d’achat</th><th>Valeur</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody>
      ${tracked.map(p => `<tr><td>${esc(p.name)} <span class="muted">· ${esc(OUTLETS[p.outlet][0])}</span></td><td><strong>${+p.stock_qty}</strong> ${esc(p.unit)}</td><td>${money(p.purchase_price)}</td><td>${money(Math.max(0, p.stock_qty) * p.purchase_price)}</td>
        <td style="text-align:right;white-space:nowrap"><button class="small ghost" type="button" data-sin="${esc(p.id)}">+ Entrée</button> <button class="small ghost" type="button" data-inv="${esc(p.id)}">Inventaire</button></td></tr>`).join('') || '<tr><td colspan="5" class="muted">Aucun produit suivi.</td></tr>'}
    </tbody></table></div></div>
    <div class="card"><h3 style="font-size:18px;margin-bottom:8px">Mouvements récents</h3>${(mv || []).map(m => `<div class="row between" style="padding:7px 0;border-bottom:1px dashed var(--line);flex-wrap:nowrap;gap:8px">
      <span style="min-width:0"><span class="pill ${K[m.kind][1]}">${K[m.kind][0]}</span> <strong>${esc(name(m.product_id))}</strong>${m.supplier ? ` <span class="muted">· ${esc(m.supplier)}</span>` : ''}${m.note ? ` <span class="muted">· ${esc(m.note)}</span>` : ''}<br><span class="muted" style="font-size:12px">${new Date(m.created_at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</span></span>
      <span style="text-align:right;white-space:nowrap"><strong style="color:${m.qty < 0 ? 'var(--red)' : 'var(--green)'}">${m.qty > 0 ? '+' : ''}${+m.qty}</strong><br><span class="muted" style="font-size:12px">reste ${+m.balance_after}</span></span></div>`).join('') || '<p class="muted">Aucun mouvement.</p>'}</div>`;
  body.querySelectorAll('[data-sin]').forEach(b => b.onclick = () => openStockEntry(S.products.find(p => p.id === b.dataset.sin), 'purchase'));
  body.querySelectorAll('[data-inv]').forEach(b => b.onclick = () => openStockEntry(S.products.find(p => p.id === b.dataset.inv), 'adjust'));
}
async function drawSales(){
  const body = $('rBody'); body.innerHTML = skeletonView();
  S.rFrom = S.rFrom || today(); S.rTo = S.rTo || today();
  const [sum, sales] = await Promise.all([
    sb.rpc('pos_summary', { p_est: S.est, p_from: S.rFrom, p_to: S.rTo }),
    sb.from('pos_sales').select('*, pos_sale_items(name,qty,unit_price)').eq('establishment_id', S.est).gte('created_at', S.rFrom + 'T00:00:00').lte('created_at', S.rTo + 'T23:59:59').order('created_at', { ascending: false }).limit(200)
  ]);
  if (sum.error) { body.innerHTML = `<p class="muted">${esc(errMsg(sum.error))}</p>`; return; }
  const s = sum.data, marge = s.sales - s.cost;
  body.innerHTML = `<div class="row" style="gap:8px;margin-bottom:14px;align-items:flex-end">
      <div><label for="rFrom">Du</label><input type="date" id="rFrom" value="${S.rFrom}"></div><div><label for="rTo">Au</label><input type="date" id="rTo" value="${S.rTo}"></div>
      <button class="small ghost" type="button" data-rper="0">Aujourd’hui</button><button class="small ghost" type="button" data-rper="6">7 jours</button><button class="small ghost" type="button" data-rper="29">30 jours</button></div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-bottom:16px">
      <div class="card kpi dark"><div class="l">Ventes</div><div style="font-family:var(--display);font-size:28px;font-weight:800">${money(s.sales)}</div><div class="muted" style="font-size:12px">${plur(s.tickets, 'ticket', 'tickets')}</div></div>
      <div class="card kpi"><div class="l muted">Coût des produits</div><div style="font-family:var(--display);font-size:24px;font-weight:800">${money(s.cost)}</div></div>
      <div class="card kpi"><div class="l muted">Marge brute</div><div style="font-family:var(--display);font-size:24px;font-weight:800;color:var(--green)">${money(marge)}</div><div class="muted" style="font-size:12px">${s.sales > 0 ? Math.round(marge / s.sales * 100) : 0} %</div></div>
      <div class="card kpi"><div class="l muted">Restaurant · Bar</div><div style="font-weight:800;font-size:16px;margin-top:6px">${money((s.by_outlet || {}).restaurant || 0)}<br>${money((s.by_outlet || {}).bar || 0)}</div></div></div>
    ${(s.top || []).length ? `<div class="card" style="margin-bottom:16px"><h3 style="font-size:18px;margin-bottom:8px">Meilleures ventes</h3>${s.top.map((t, i) => `<div class="row between" style="padding:6px 0;border-bottom:1px dashed var(--line)"><span>${i + 1}. <strong>${esc(t.name)}</strong> <span class="muted">× ${+t.qty}</span></span><span>${money(t.amount)} <span class="muted" style="font-size:12px">· marge ${money(t.margin)}</span></span></div>`).join('')}</div>` : ''}
    <div class="card"><h3 style="font-size:18px;margin-bottom:8px">Tickets</h3>${(sales.data || []).map(t => `<div style="padding:9px 0;border-bottom:1px solid var(--line);${t.status === 'cancelled' ? 'opacity:.55' : ''}">
      <div class="row between" style="flex-wrap:nowrap"><span><strong>N° ${t.number}</strong> <span class="muted">· ${esc(OUTLETS[t.outlet][0])} ${new Date(t.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}${t.table_label ? ' · ' + esc(t.table_label) : ''}${t.server_name ? ' · ' + esc(t.server_name) : ''} · ${esc(PAY_NAME[t.method] || t.method)}</span></span>
        <strong style="${t.status === 'cancelled' ? 'text-decoration:line-through' : ''}">${money(t.total)}</strong></div>
      <div class="muted" style="font-size:12px">${(t.pos_sale_items || []).map(i => `${+i.qty} × ${esc(i.name)}`).join(', ')}${t.status === 'cancelled' ? ` · <strong>Annulé</strong> : ${esc(t.cancel_reason || '')}` : ''}</div>
      <div class="row" style="gap:6px;margin-top:4px"><button class="small ghost" type="button" data-tprint="${esc(t.id)}">Imprimer</button>${t.status === 'paid' && isMgr() ? `<button class="small ghost" type="button" data-tcancel="${esc(t.id)}" style="color:var(--red)">Annuler</button>` : ''}</div></div>`).join('') || '<p class="muted">Aucune vente sur la période.</p>'}</div>`;
  const reload = () => { S.rFrom = $('rFrom').value || today(); S.rTo = $('rTo').value || S.rFrom; drawSales(); };
  $('rFrom').onchange = reload; $('rTo').onchange = reload;
  body.querySelectorAll('[data-rper]').forEach(b => b.onclick = () => { S.rTo = today(); S.rFrom = addDays(today(), -Number(b.dataset.rper)); drawSales(); });
  body.querySelectorAll('[data-tprint]').forEach(b => b.onclick = () => { const t = sales.data.find(x => x.id === b.dataset.tprint); printPosTicket({ ...t, table: t.table_label, server: t.server_name || '' }, t.pos_sale_items || []); });
  body.querySelectorAll('[data-tcancel]').forEach(b => b.onclick = () => { const t = sales.data.find(x => x.id === b.dataset.tcancel);
    modal(`<h2 style="font-size:22px;margin-bottom:8px">Annuler le ticket n° ${t.number} ?</h2><p class="muted">Le stock sera remis et un remboursement de ${money(t.total)} sera inscrit en caisse. Le propriétaire en sera informé dans le journal.</p>
      <form id="tcForm"><div class="field"><label for="tcWhy">Raison</label><input id="tcWhy" required minlength="3" maxlength="200" placeholder="ex. erreur de saisie"></div><div class="row"><button type="button" class="ghost" data-close style="flex:1">Retour</button><button class="primary" style="flex:1;background:var(--red);border-color:var(--red)">Annuler le ticket</button></div></form>`);
    $('tcForm').onsubmit = async (e) => { e.preventDefault(); const { error } = await sb.rpc('pos_cancel_sale', { p_sale: t.id, p_reason: $('tcWhy').value }); if (error) return toast(errMsg(error), true); closeModal(); toast('Ticket annulé, stock remis.'); renderResto(); };
  });
}
