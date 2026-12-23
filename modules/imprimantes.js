// Nuittea Manager : partie « imprimantes », chargée à la demande par index.html (voir mod()).
const PRN_ROLES = { caisse: 'Caisse (tickets clients)', cuisine: 'Cuisine / Bar (bons de commande)' };
const BLE_SERVICES = ['000018f0-0000-1000-8000-00805f9b34fb', 'e7810a71-73ae-499d-8c15-faa9aef0c3f2', '49535343-fe7d-4ae5-8fa9-9fafd205e455', '0000ff00-0000-1000-8000-00805f9b34fb', '0000fee7-0000-1000-8000-00805f9b34fb', '0000ae30-0000-1000-8000-00805f9b34fb'];
const prnSave = (role, c) => { try { localStorage.setItem('hh_prn_' + role, JSON.stringify(c)); } catch (_) {} };
const prnSupported = (t) => t === 'usb' ? !!navigator.usb : t === 'serial' ? !!navigator.serial : t === 'bluetooth' ? !!navigator.bluetooth : t === 'rawbt' ? /Android/i.test(navigator.userAgent) : true;
async function prnConnect(role, ask){
  const c = prnCfg(role); const k = role + ':' + c.type;
  if (PRN.conn[k]) return PRN.conn[k];
  let send;
  if (c.type === 'usb') {
    let dev = (await navigator.usb.getDevices())[0];
    if (!dev || ask) dev = await navigator.usb.requestDevice({ filters: [] });
    await dev.open(); if (dev.configuration === null) await dev.selectConfiguration(1);
    let ifc = null, ep = null;
    for (const i of dev.configuration.interfaces) for (const a of i.alternates) { const o = a.endpoints.find(e => e.direction === 'out' && e.type === 'bulk'); if (o && !ep) { ifc = i.interfaceNumber; ep = o.endpointNumber; } }
    if (ep === null) throw new Error('Aucune sortie d’impression trouvée sur cet appareil USB.');
    await dev.claimInterface(ifc);
    send = async (data) => { for (let i = 0; i < data.length; i += 4096) await dev.transferOut(ep, data.slice(i, i + 4096)); };
    c.label = dev.productName || 'Imprimante USB';
  } else if (c.type === 'serial') {
    let port = (await navigator.serial.getPorts())[0];
    if (!port || ask) port = await navigator.serial.requestPort();
    if (!port.writable) await port.open({ baudRate: Number(c.baud) || 9600 });
    send = async (data) => { const w = port.writable.getWriter(); try { await w.write(data); } finally { w.releaseLock(); } };
    c.label = 'Port série';
  } else if (c.type === 'bluetooth') {
    let dev = null;
    if (!ask && navigator.bluetooth.getDevices) { dev = (await navigator.bluetooth.getDevices())[0] || null; }
    if (!dev) dev = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: BLE_SERVICES });
    const gatt = await dev.gatt.connect();
    let ch = null;
    for (const s of await gatt.getPrimaryServices()) { for (const x of await s.getCharacteristics()) { if (x.properties.write || x.properties.writeWithoutResponse) { ch = x; break; } } if (ch) break; }
    if (!ch) throw new Error('Cette imprimante Bluetooth ne propose pas de canal d’impression compatible.');
    send = async (data) => { for (let i = 0; i < data.length; i += 180) { const part = data.slice(i, i + 180); if (ch.properties.writeWithoutResponse) await ch.writeValueWithoutResponse(part); else await ch.writeValue(part); await new Promise(r => setTimeout(r, 20)); } };
    dev.addEventListener('gattserverdisconnected', () => { delete PRN.conn[k]; prnStatus(); });
    c.label = dev.name || 'Imprimante Bluetooth';
  } else if (c.type === 'rawbt') {
    send = async (data) => { let s = ''; data.forEach(x => { s += String.fromCharCode(x); }); location.href = 'rawbt:base64,' + btoa(s); };
    c.label = 'RawBT';
  } else return null;
  prnSave(role, c); PRN.conn[k] = { send }; prnStatus(); return PRN.conn[k];
}
async function prnSend(role, bytes){
  const c = prnCfg(role);
  const conn = await prnConnect(role, false).catch(async (e) => { if (/No device selected|aucun|cancel/i.test(e.message)) throw e; return prnConnect(role, true); });
  for (let i = 0; i < Math.max(1, Number(c.copies) || 1); i++) await conn.send(bytes);
}
function escTicket(width, s, items, opts = {}){
  const est = (S.ests || []).find(x => x.id === S.est) || {}; const r = rcpt(est);
  const e = new Esc(width).align('center').bold(true).size(2, 2).line(r.title || est.name || 'Nuittea Manager').size(1, 1).bold(false);
  [r.header, r.address ?? [est.address, est.city].filter(Boolean).join(', '), (r.phone ?? (est.phone || est.public_phone)) ? 'Tel. ' + (r.phone ?? (est.phone || est.public_phone)) : '', r.tax_id].filter(Boolean).forEach(l => e.wrap(l));
  e.rule().line((opts.title || ((OUTLETS[s.outlet] ? OUTLETS[s.outlet][0] : '') + ' - Ticket No ' + s.number))).line(new Date(s.created_at || Date.now()).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }));
  if (s.table) e.line('Table : ' + s.table); if (s.server && r.show_server !== false) e.line('Serveur : ' + s.server);
  e.align('left').rule();
  items.forEach(i => e.pair(`${+i.qty} x ${i.name}`, moneyTxt(i.qty * i.unit_price)));
  e.rule().bold(true).size(1, 2).pair('TOTAL', moneyTxt(s.total)).size(1, 1).bold(false);
  if (s.method) e.line('Paye par ' + (PAY_NAME[s.method] || s.method));
  if (opts.change > 0) e.line('Monnaie rendue : ' + moneyTxt(opts.change));
  e.align('center').raw(0x0A).wrap(r.footer || (opts.bill ? 'Addition - non encaissee' : 'Merci de votre visite !'));
  if (S.overview && S.overview.plan && S.overview.plan.slug === 'decouverte') e.line('Propulse par Nuittea Manager');
  e.feed(4).cut(); if (opts.drawer) e.drawer();
  return e.bytes();
}
function escKitchen(width, o){
  const e = new Esc(width).align('center').bold(true).size(2, 2).line(o.outlet === 'bar' ? 'BAR' : 'CUISINE').size(1, 1).line('Bon No ' + o.ref).bold(false)
    .line(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })).align('left').rule();
  if (o.table) e.bold(true).size(1, 2).line('Table : ' + o.table).size(1, 1).bold(false); if (o.server) e.line('Serveur : ' + o.server);
  e.rule(); o.items.forEach(i => { e.bold(true).size(1, 2).line(`${+i.qty} x ${i.name}`).size(1, 1).bold(false); if (i.prep) e.line('   ~ ' + i.prep + ' min'); if (i.note) e.line('   > ' + i.note); });
  if (o.note) e.rule().wrap('Note : ' + o.note);
  return e.feed(4).cut().bytes();
}
async function printDocument(role, escBytesFn, htmlFallbackFn){
  const c = prnCfg(role);
  if (c.type === 'system') return htmlFallbackFn();
  try { await prnSend(role, escBytesFn(Number(c.width) || 80)); toast('Envoyé à l’imprimante.'); }
  catch (e) { toast('Impression impossible : ' + (e.message || e) + '. Ouverture de l’impression classique.', true); htmlFallbackFn(); }
}
async function openDrawer(){
  const c = prnCfg('caisse'); if (c.type === 'system') return toast('Le tiroir-caisse s’ouvre avec une imprimante connectée en direct (USB, série, Bluetooth, RawBT).', true);
  try { await prnSend('caisse', new Esc(Number(c.width) || 80).drawer().bytes()); toast('Tiroir-caisse ouvert.'); } catch (e) { toast(errMsg(e), true); }
}
function openPrinterSetup(role = 'caisse'){
  const draw = () => {
    const c = prnCfg(role);
    $('modalBody').innerHTML = `<div class="row between" style="margin-bottom:6px"><h2 style="font-size:22px">Imprimantes</h2><button class="small ghost" data-close style="border:0;font-size:18px" aria-label="Fermer">✕</button></div>
      <p class="muted" style="margin:0 0 10px;font-size:13px">Réglage propre à cet appareil. Branchez ou allumez l’imprimante avant de la connecter.</p>
      <div class="row" style="gap:6px;margin-bottom:12px;flex-wrap:nowrap">${Object.entries(PRN_ROLES).map(([k, l]) => `<button type="button" class="small ${k === role ? '' : 'ghost'}" data-prole="${k}" style="flex:1">${l}</button>`).join('')}</div>
      <div style="display:grid;gap:6px">${Object.entries(PRN_TYPES).map(([k, [ic, l, d]]) => { const sup = prnSupported(k); return `<label class="card" style="margin:0;padding:10px 12px;display:flex;gap:10px;align-items:flex-start;cursor:${sup ? 'pointer' : 'not-allowed'};${sup ? '' : 'opacity:.5'};${c.type === k ? 'border-color:var(--green);background:var(--green-l)' : ''}"><input type="radio" name="ptype" value="${k}" ${c.type === k ? 'checked' : ''} ${sup ? '' : 'disabled'} style="width:18px;min-height:18px;margin-top:3px"><span><strong>${l}</strong>${PRN.conn[role + ':' + k] ? ' <span class="pill st-active">connectée</span>' : ''}<br><span class="muted" style="font-size:12px">${d}${sup ? '' : ' — non disponible sur ce navigateur'}</span></span></label>`; }).join('')}</div>
      <div class="row" style="gap:10px;margin-top:12px">
        <div style="flex:1"><label>Largeur du papier</label><select id="pW"><option value="80" ${+c.width === 80 ? 'selected' : ''}>80 mm (48 caractères)</option><option value="58" ${+c.width === 58 ? 'selected' : ''}>58 mm (32 caractères)</option></select></div>
        <div style="flex:1"><label>Exemplaires</label><select id="pCopies">${[1, 2, 3].map(n => `<option ${+c.copies === n ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
        ${c.type === 'serial' ? `<div style="flex:1"><label>Vitesse</label><select id="pBaud">${[9600, 19200, 38400, 115200].map(n => `<option ${+(c.baud || 9600) === n ? 'selected' : ''}>${n}</option>`).join('')}</select></div>` : ''}
      </div>
      <label class="row" style="gap:8px;font-weight:600;flex-wrap:nowrap;margin:10px 0 6px"><input type="checkbox" id="pAuto" ${c.auto ? 'checked' : ''} style="width:20px;min-height:20px"> ${role === 'caisse' ? 'Imprimer automatiquement le ticket après chaque encaissement' : 'Imprimer automatiquement à l’envoi en cuisine'}</label>
      ${role === 'caisse' ? `<label class="row" style="gap:8px;font-weight:600;flex-wrap:nowrap;margin-bottom:6px"><input type="checkbox" id="pDrawer" ${c.drawer ? 'checked' : ''} style="width:20px;min-height:20px"> Ouvrir le tiroir-caisse après un paiement en espèces</label>` : ''}
      <div class="row" style="margin-top:12px;gap:8px">${c.type !== 'system' && c.type !== 'rawbt' ? '<button class="ghost" type="button" id="pConn" style="flex:1">Connecter l’imprimante</button>' : ''}<button class="ghost" type="button" id="pTest" style="flex:1">Imprimer un test</button>${role === 'caisse' ? '<button class="ghost" type="button" id="pDrw" style="flex:1">Ouvrir le tiroir</button>' : ''}</div>
      <p class="muted" style="font-size:12px;margin:10px 0 0">${c.type === 'usb' ? 'Sous Windows, si l’imprimante n’apparaît pas, elle est déjà prise par son pilote : utilisez « Imprimante du système » ou installez le pilote WinUSB (outil Zadig).' : c.type === 'rawbt' ? 'Installez « RawBT » depuis le Play Store, choisissez-y votre imprimante (Bluetooth, USB ou réseau/IP), puis imprimez un test ici.' : c.type === 'system' ? 'Pour une imprimante réseau (IP) ou Wi-Fi : installez son pilote sur l’ordinateur, puis choisissez-la dans la fenêtre d’impression (marges « Aucune »).' : 'Le choix de l’appareil est mémorisé : la reconnexion est automatique ensuite.'}</p>`;
    $('modalBody').querySelectorAll('[data-prole]').forEach(b => b.onclick = () => { role = b.dataset.prole; draw(); });
    const upd = (patch) => { const c2 = { ...prnCfg(role), ...patch }; prnSave(role, c2); };
    $('modalBody').querySelectorAll('[name=ptype]').forEach(r => r.onchange = () => { upd({ type: r.value }); draw(); });
    $('pW').onchange = () => upd({ width: +$('pW').value }); $('pCopies').onchange = () => upd({ copies: +$('pCopies').value });
    if ($('pBaud')) $('pBaud').onchange = () => { upd({ baud: +$('pBaud').value }); delete PRN.conn[role + ':serial']; };
    $('pAuto').onchange = () => upd({ auto: $('pAuto').checked }); if ($('pDrawer')) $('pDrawer').onchange = () => upd({ drawer: $('pDrawer').checked });
    if ($('pConn')) $('pConn').onclick = async () => { try { delete PRN.conn[role + ':' + prnCfg(role).type]; await prnConnect(role, true); toast('Imprimante connectée : ' + (prnCfg(role).label || '')); draw(); } catch (e) { toast(/No device selected|cancel/i.test(e.message) ? 'Aucune imprimante choisie.' : errMsg(e), true); } };
    $('pTest').onclick = () => role === 'caisse'
      ? printDocument('caisse', (w) => escTicket(w, { number: 'TEST', total: 3500, outlet: 'bar', table: 'Table 1', server: myName(), method: 'cash', created_at: new Date().toISOString() }, [{ name: 'Flag 65cl', qty: 2, unit_price: 1000 }, { name: 'Coca-Cola', qty: 3, unit_price: 500 }]), () => printPosTicket({ number: 'TEST', total: 3500, outlet: 'bar', table: 'Table 1', server: myName(), method: 'cash', created_at: new Date().toISOString() }, [{ name: 'Flag 65cl', qty: 2, unit_price: 1000 }, { name: 'Coca-Cola', qty: 3, unit_price: 500 }]))
      : printDocument('cuisine', (w) => escKitchen(w, { ref: 'TEST', outlet: 'restaurant', table: 'Table 4', server: myName(), items: [{ qty: 2, name: 'Poulet braisé', prep: 20 }, { qty: 1, name: 'Attiéké poisson', note: 'sans piment' }] }), () => printKitchenHtml({ ref: 'TEST', outlet: 'restaurant', table: 'Table 4', server: myName(), items: [{ qty: 2, name: 'Poulet braisé', prep: 20 }] }));
    if ($('pDrw')) $('pDrw').onclick = openDrawer;
  };
  modal('<div></div>'); $('modalBody').style.maxWidth = '560px'; draw();
}
function printKitchenHtml(o){
  const w = openDocWin(); if (!w) return toast("Autorisez l'ouverture de fenêtres pour imprimer.", true);
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Bon ${esc(o.ref)}</title><style>body{font:15px/1.4 ui-monospace,Menlo,monospace;max-width:300px;margin:12px auto;padding:0 8px}h1{text-align:center;font-size:22px;margin:0}.b{font-size:18px;font-weight:700;margin:6px 0}.m{font-size:12px}${printCss('ticket')}</style></head><body>
    <h1>${o.outlet === 'bar' ? 'BAR' : 'CUISINE'}</h1><p style="text-align:center">Bon n° ${esc(o.ref)} · ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</p>
    ${o.table ? `<div class="b">Table : ${esc(o.table)}</div>` : ''}${o.server ? `<div>Serveur : ${esc(o.server)}</div>` : ''}<hr>
    ${o.items.map(i => `<div class="b">${+i.qty} × ${esc(i.name)}</div>${i.prep ? `<div class="m">~ ${i.prep} min</div>` : ''}${i.note ? `<div class="m">› ${esc(i.note)}</div>` : ''}`).join('')}
    ${o.note ? `<hr><div>Note : ${esc(o.note)}</div>` : ''}<script>window.onload=()=>window.print()<\/script></body></html>`);
  w.document.close();
}
