/* ============================================================
   Santa Sofía Club Residencial V.I.S — Administración v1.8 / V32
   Formulario privado para asignación de tags y llaveros individuales.
   V32: tags por placa (columnas corregidas en el backend), devolución por
   vehículo, llaveros solo numéricos y botón "Editar registro completo".
   ============================================================ */

const ADMIN_TOKEN = 'GFxrMX' + 'XE9WAi_' + 'exItdb4u' + 'DoIjsItF' + 'jfJ';
const APPS_SCRIPT_URL = window.APPS_SCRIPT_URL || 'https://script.google.com/macros/s/AKfycbzMdiAFqUdBuUDc093SdtgxgSggRFoIn30YqRArXpCSaf4rWIGBILQYLXLgpsLStLvyJQ/dev';

const $ = (s, ctx = document) => ctx.querySelector(s);
const $$ = (s, ctx = document) => Array.from(ctx.querySelectorAll(s));
const val = (s) => { const el = $(s); return el ? el.value.trim() : ''; };
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

let estado = {
  aptoData: null,         // datos del apartamento del adminLookup.apto
  placas: [],              // vehiculos + motos con tag actual
  llavesActuales: '',     // texto "15, 16, ..." (V32: solo números)
  historial: [],           // eventos de la hoja Entregas
};

function showAlert(target, msg, kind) {
  const el = $('#' + target);
  if (!el) return;
  if (!msg) { el.classList.add('hidden'); el.innerHTML = ''; return; }
  el.className = 'alert alert-' + (kind || 'info');
  el.innerHTML = msg;
  el.classList.remove('hidden');
}

function showIn(target, html) {
  const el = $('#' + target);
  if (!el) return;
  el.innerHTML = html || '';
}

function showMsg(target, msg, kind) {
  const el = $('#' + target);
  if (!el) return;
  el.className = 'msg ' + (kind || '');
  el.textContent = msg || '';
}

function hideAll() {
  $('#seccion-resumen').style.display = 'none';
  $('#seccion-tags').style.display = 'none';
  $('#seccion-llaves').style.display = 'none';
  $('#seccion-historial').style.display = 'none';
}

function showSection(id) {
  $('#' + id).style.display = '';
}

// ====== BUSCAR APTO ======
async function buscarApto() {
  showAlert('alert-admin', '', null);
  hideAll();

  const apto = val('#aptoBusqueda');
  if (!apto) {
    showAlert('alert-admin', '⚠️ Ingresa el N° de apartamento.', 'err');
    return;
  }

  const url = APPS_SCRIPT_URL + '?action=adminLookup&token=' + encodeURIComponent(ADMIN_TOKEN) + '&apto=' + encodeURIComponent(apto);
  const btn = $('#btnBuscarApto');
  btn.disabled = true;
  const oldText = btn.textContent;
  btn.innerHTML = 'Buscando... <span class="loading-mini"></span>';

  try {
    const r = await fetch(url, { method: 'GET' });
    const j = await r.json();
    if (!j.ok) {
      showAlert('alert-admin', '❌ ' + (j.error || 'No se encontró el apartamento.'), 'err');
      return;
    }
    estado.aptoData = j.apto;
    estado.placas = j.placas || [];
    estado.llavesActuales = (j.llavesActuales && j.llavesActuales.llaveros) || '';
    estado.historial = j.historial || [];

    renderResumen();
    renderTags();
    renderLlaves();
    renderHistorial();

    showSection('seccion-resumen');
    showSection('seccion-tags');
    showSection('seccion-llaves');
    showSection('seccion-historial');
  } catch (err) {
    showAlert('alert-admin', '❌ Error de red: ' + err.message, 'err');
  } finally {
    btn.disabled = false;
    btn.textContent = oldText;
  }
}

// ====== RENDER RESUMEN ======
function renderResumen() {
  const r = estado.aptoData;
  $('#apto-num').textContent = '#' + r.apto;

  const residentes = (r.residentes || []).filter(x => x && x.nombre).map(x => `${esc(x.nombre)} (${esc(x.parent || '')})`);
  const mascotas = (r.mascotas || []).filter(x => x && x.nombre).map(x => `${esc(x.tipo || '')} ${esc(x.nombre)} (${esc(x.raza || '')})`);
  const parqueaderos = [];
  if (r.parq1Celda) parqueaderos.push(`${esc(r.parq1Celda)} → ${esc(r.parq1Mat || '')}`);
  if (r.parq2Celda) parqueaderos.push(`${esc(r.parq2Celda)} → ${esc(r.parq2Mat || '')}`);

  const html = `
    <div class="info-grid">
      <div class="lbl">Titular:</div><div class="val"><strong>${esc(r.nombreProp || '—')}</strong></div>
      <div class="lbl">C.C.:</div><div class="val">${esc(r.ccProp || '—')}</div>
      <div class="lbl">Correo:</div><div class="val">${esc(r.correoProp || '—')}</div>
      <div class="lbl">Celular:</div><div class="val">${esc(r.celProp || '—')}</div>
      <div class="lbl">Tel. fijo:</div><div class="val">${esc(r.telFijoProp || '—')}</div>
      <div class="lbl">Estado:</div><div class="val">${esc(r.diligencia || '—')}</div>
      <div class="lbl">N° Formulario:</div><div class="val"><strong>${esc(r.numForm)}</strong></div>
      <div class="lbl">Matrícula apto:</div><div class="val">${esc(r.matriculaApto || '—')}</div>
    </div>
    ${residentes.length ? `<div class="resumen-card"><strong>👥 Residentes (${residentes.length}):</strong> ${residentes.join(' · ')}</div>` : ''}
    ${mascotas.length ? `<div class="resumen-card"><strong>🐾 Mascotas (${mascotas.length}):</strong> ${mascotas.join(' · ')}</div>` : ''}
    ${parqueaderos.length ? `<div class="resumen-card"><strong>🚶 Parqueaderos (${parqueaderos.length}):</strong> ${parqueaderos.join(' · ')}</div>` : ''}
    <div class="resumen-acciones">
      <button type="button" class="btn btn-primary" id="btnEditarRegistro">✏️ Editar registro completo</button>
    </div>
  `;
  showIn('resumen-content', html);
  $('#btnEditarRegistro').addEventListener('click', editarRegistroCompleto);
}

// ====== V32: EDITAR REGISTRO COMPLETO ======
// Abre el formulario de residentes (index.html) ya cargado con este registro.
// Los datos viajan por sessionStorage (misma pestaña, mismo sitio) y no en la URL.
// Al guardar, el backend NO envía correo al residente y deja constancia en el historial.
function editarRegistroCompleto() {
  const r = estado.aptoData;
  if (!r || !r.numForm) return;
  try {
    sessionStorage.setItem('ss-admin-edit', JSON.stringify({
      numForm: r.numForm, apto: r.apto, token: ADMIN_TOKEN, t: Date.now(),
    }));
  } catch (e) {
    showAlert('alert-admin', '❌ El navegador no permite abrir el editor (almacenamiento bloqueado).', 'err');
    return;
  }
  location.href = 'index.html?modo=admin';
}

// ====== RENDER TAGS VEHICULARES ======
function renderTags() {
  // vehiculos + motos son del adminLookup.placas (cada uno trae tag actual)
  const vehiculos = estado.placas;
  const conPlaca = vehiculos.filter(v => v.placa);
  $('#vehiculos-count').textContent = conPlaca.length;

  if (conPlaca.length === 0) {
    showIn('vehiculos-container', '<div class="help-box warn">⚠️ Este apartamento no tiene vehículos registrados. Verifica que el residente haya completado el formulario principal con sus vehículos.</div>');
    $('#btnGuardarTags').disabled = true;
    return;
  }
  $('#btnGuardarTags').disabled = false;

  let html = '';
  conPlaca.forEach((v, i) => {
    const icon = v.tipo === 'Moto' ? '🏍️' : '🚗';
    const tagActual = v.tag || '';
    const cls = tagActual ? 'vehiculo-row vehiculo-asignado' : 'vehiculo-row vehiculo-sin-asignar';
    const detalle = [v.color, v.modelo, v.marca].filter(Boolean).join(' · ');
    const etiqueta = (v.tipo === 'Moto' ? 'Moto ' : 'Vehículo ') + String(v.slot || '').slice(1);
    html += `
      <div class="${cls}" data-placa="${esc(v.placa)}" data-tipo="${esc(v.tipo)}" data-slot="${esc(v.slot || '')}" data-orig="${esc(tagActual)}">
        <div class="vehiculo-icon">${icon}</div>
        <div class="vehiculo-info">
          <div class="vehiculo-placa">${esc(v.placa)}</div>
          <div class="vehiculo-detalle">${esc([etiqueta, detalle].filter(Boolean).join(' · '))}</div>
        </div>
        <input type="text" class="vehiculo-tag-input" placeholder="Sin asignar" value="${esc(tagActual)}" aria-label="N° Tag de ${esc(v.placa)}">
        ${tagActual
          ? `<button type="button" class="btn-devolver-tag" data-placa="${esc(v.placa)}">↩ Devolver</button>`
          : '<div class="vehiculo-tag-actual">○ Pendiente</div>'}
      </div>
    `;
  });
  showIn('vehiculos-container', html);
  $$('#vehiculos-container .btn-devolver-tag').forEach(b =>
    b.addEventListener('click', () => devolverTag(b.dataset.placa)));
}

// ====== RENDER LLAVEROS ======
function renderLlaves() {
  const llaves = estado.llavesActuales || '';
  $('#llaveros-textarea').value = llaves;
  const count = llaves ? llaves.split(',').map(s => s.trim()).filter(Boolean).length : 0;
  $('#llaves-count').textContent = count;
  $('#llaveros-historial').textContent = count > 0 ? `Última actualización: ${count} llavero(s) asignado(s).` : 'Sin llaveros asignados actualmente.';
}

// ====== RENDER HISTORIAL ======
function renderHistorial() {
  const hist = estado.historial || [];
  $('#historial-count').textContent = hist.length;
  if (hist.length === 0) {
    showIn('historial-container', '<div style="color:var(--gris-med); font-size:13px; padding:10px 0;">Sin eventos registrados para este apto.</div>');
    return;
  }
  let html = '';
  hist.forEach(ev => {
    const tipoClass = (ev.tipo || '').toLowerCase().includes('tag') ? 'tag' :
                       (ev.tipo || '').toLowerCase().includes('devol') ? 'dev' : '';
    const fecha = ev.fecha ? new Date(ev.fecha).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' }) : '?';
    const detalle = [];
    if (ev.llaveros) detalle.push(`🔑 ${esc(ev.llaveros)}`);
    if (ev.tags) detalle.push(`🏷️ ${esc(ev.tags)}`);
    if (ev.devueltos) detalle.push(`↩ ${esc(ev.devueltos)}`);
    if (ev.obs) detalle.push(`<em>${esc(ev.obs)}</em>`);
    if (ev.por && ev.por !== 'admin') detalle.push(`👤 ${esc(ev.por)}`);
    html += `
      <div class="historico-item">
        <span class="fecha">${esc(fecha)}</span>
        <span class="tipo ${tipoClass}">${esc(ev.tipo || '?')}</span>
        ${detalle.join(' · ')}
      </div>
    `;
  });
  showIn('historial-container', html);
}

// ====== GUARDAR LLAVEROS ======
async function guardarLlaves() {
  const llavesTxt = val('#llaveros-textarea');
  const obs = '';  // opcional, podríamos añadir un campo de obs
  // V32: solo números, separados por coma o espacio
  const partes = llavesTxt.split(/[,;\s]+/).filter(Boolean);
  const malos = partes.filter(p => !/^\d{1,6}$/.test(p) || Number(p) === 0);
  if (malos.length) {
    showMsg('llaveros-msg', '❌ Los llaveros solo llevan números. Revisa: ' + malos.join(', '), 'err');
    return;
  }
  if (!partes.length && estado.llavesActuales &&
      !confirm('¿Quitar TODOS los llaveros registrados de este apto?\n\nUsa esto solo para corregir un error.')) return;

  showMsg('llaveros-msg', 'Guardando...', '');

  try {
    const r = await fetch(APPS_SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({
        token: ADMIN_TOKEN,
        action: 'actualizarEntrega',
        numForm: estado.aptoData.numForm,
        apto: estado.aptoData.apto,
        tipo: 'llaveros_asignar',
        llaveros: llavesTxt,
        obs,
      }),
    });
    const j = await r.json();
    if (!j.ok) {
      let msg = j.error || 'Error al guardar.';
      if (j.duplicados && j.duplicados.length) {
        msg += ' ' + j.duplicados.map(d => `${d.llavero} (apto ${d.asignadoA})`).join(', ');
      }
      showMsg('llaveros-msg', '❌ ' + msg, 'err');
      return;
    }
    showMsg('llaveros-msg', '✅ ' + (j.message || 'Llaveros guardados.'), 'ok');
    setTimeout(() => buscarApto(), 1500);
  } catch (err) {
    showMsg('llaveros-msg', '❌ Error de red: ' + err.message, 'err');
  }
}

// ====== GUARDAR TAGS (V32) ======
// Solo se envían los vehículos cuyo tag cambió. El backend identifica cada
// vehículo por su PLACA y escribe en la columna correcta.
async function guardarTags() {
  const cambios = [];
  let borrado = null;
  $$('#vehiculos-container .vehiculo-row').forEach(row => {
    const input = row.querySelector('.vehiculo-tag-input');
    const tag = input ? input.value.trim().toUpperCase() : '';
    const orig = (row.dataset.orig || '').toUpperCase();
    if (tag === orig) return;
    if (!tag && orig) { borrado = row.dataset.placa; return; }
    cambios.push({ placa: row.dataset.placa, slot: row.dataset.slot, tipo: row.dataset.tipo, tag });
  });

  if (borrado) {
    showMsg('tags-msg', '⚠️ Para quitar el tag de ' + borrado + ' usa el botón "Devolver" de ese vehículo.', 'err');
    return;
  }
  if (cambios.length === 0) {
    showMsg('tags-msg', 'No hay cambios de tags para guardar.', '');
    return;
  }

  showMsg('tags-msg', 'Guardando...', '');

  try {
    const r = await fetch(APPS_SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({
        token: ADMIN_TOKEN,
        action: 'actualizarEntrega',
        numForm: estado.aptoData.numForm,
        apto: estado.aptoData.apto,
        tipo: 'tag_asignar',
        tags: cambios,
      }),
    });
    const j = await r.json();
    if (!j.ok) {
      let msg = j.error || 'Error al guardar.';
      if (j.duplicados && j.duplicados.length) {
        msg += ' ' + j.duplicados.map(d => `${d.tag} ya en ${d.asignadoA} (apto ${d.aptoDelConflicto})`).join(', ');
      }
      showMsg('tags-msg', '❌ ' + msg, 'err');
      return;
    }
    showMsg('tags-msg', '✅ ' + (j.message || 'Tags guardados.'), 'ok');
    setTimeout(() => buscarApto(), 1500);
  } catch (err) {
    showMsg('tags-msg', '❌ Error de red: ' + err.message, 'err');
  }
}

// ====== DEVOLUCIÓN DE TAG DE UN VEHÍCULO (V32) ======
async function devolverTag(placa) {
  const row = $$('#vehiculos-container .vehiculo-row').find(r => r.dataset.placa === placa);
  const tagActual = row ? row.dataset.orig : '';
  if (!confirm(`¿Confirmas la devolución del tag "${tagActual}" del vehículo ${placa}?\n\nEl tag queda bloqueado y no se podrá volver a asignar.`)) return;

  showMsg('tags-msg', 'Procesando...', '');

  try {
    const r = await fetch(APPS_SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({
        token: ADMIN_TOKEN,
        action: 'actualizarEntrega',
        numForm: estado.aptoData.numForm,
        apto: estado.aptoData.apto,
        tipo: 'tag_devolver',
        placa,
      }),
    });
    const j = await r.json();
    if (!j.ok) {
      showMsg('tags-msg', '❌ ' + (j.error || 'Error al procesar.'), 'err');
      return;
    }
    showMsg('tags-msg', '✅ ' + (j.message || 'Tag devuelto.'), 'ok');
    setTimeout(() => buscarApto(), 1500);
  } catch (err) {
    showMsg('tags-msg', '❌ Error de red: ' + err.message, 'err');
  }
}

// ====== WIRE UP ======
document.addEventListener('DOMContentLoaded', () => {
  $('#btnBuscarApto').addEventListener('click', buscarApto);
  $('#aptoBusqueda').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') buscarApto();
  });
  $('#btnGuardarLlaves').addEventListener('click', guardarLlaves);
  $('#btnGuardarTags').addEventListener('click', guardarTags);

  // ====== TABS (F9.5) ======
  $('#btnNavResidentes').addEventListener('click', () => navResidentes());
  $('#btnNavMudanzas').addEventListener('click', () => navMudanzas());
  $('#btnCargarMudanzas').addEventListener('click', () => cargarMudanzasList());
  $('#mudanzasEstadoFilter').addEventListener('change', () => cargarMudanzasList());
  $('#mudanzasTorreFilter').addEventListener('change', () => cargarMudanzasList());
  $('#mudanzasProximosDiasCheck').addEventListener('change', () => cargarMudanzasList());

  // Default: tab Residentes
  navResidentes();
});

// ====== NAVEGACIÓN DE TABS (F9.5) ======
function navResidentes() {
  $('#tab-residentes-admin').classList.remove('hidden');
  $('#tab-mudanzas-admin').classList.add('hidden');
  $('#btnNavResidentes').classList.remove('btn-secondary');
  $('#btnNavResidentes').classList.add('btn-primary');
  $('#btnNavMudanzas').classList.remove('btn-primary');
  $('#btnNavMudanzas').classList.add('btn-secondary');
}

async function navMudanzas() {
  $('#tab-residentes-admin').classList.add('hidden');
  $('#tab-mudanzas-admin').classList.remove('hidden');
  $('#btnNavResidentes').classList.remove('btn-primary');
  $('#btnNavResidentes').classList.add('btn-secondary');
  $('#btnNavMudanzas').classList.remove('btn-secondary');
  $('#btnNavMudanzas').classList.add('btn-primary');
  await cargarMudanzasList();
}

// ====== MUDANZAS-ADMIN: listar con filtros (F9.5) ======
async function cargarMudanzasList() {
  const estado = val('#mudanzasEstadoFilter');
  const torre = val('#mudanzasTorreFilter');
  const proxCheck = $('#mudanzasProximosDiasCheck').checked;
  const proxDias = proxCheck ? val('#mudanzasProximosDiasInput') : '';
  const container = $('#mudanzasList');
  container.innerHTML = '<p style="text-align:center; color:var(--gris-med); padding:20px;">Cargando...</p>';

  try {
    const params = { action: 'adminListarReservasMudanzas', token: ADMIN_TOKEN };
    if (estado) params.estado = estado;
    if (torre) params.torre = torre;
    if (proxDias) params.proxDias = proxDias;

    const r = await apiGet(params);
    if (!r.ok) {
      container.innerHTML = '<p style="color:var(--err); padding:20px;">Error: ' + (r.error || 'desconocido') + '</p>';
      return;
    }
    renderMudanzasTable(r.reservas || [], r.filtros || {});
  } catch (e) {
    container.innerHTML = '<p style="color:var(--err);">Error de red: ' + e.message + '</p>';
  }
}

function renderMudanzasTable(reservas, filtros) {
  const c = $('#mudanzasList');
  if (!reservas.length) {
    let msg = 'No hay reservas';
    if (filtros && filtros.estado && filtros.estado !== 'Todas') msg += ' con estado "' + filtros.estado + '"';
    if (filtros && filtros.torre) msg += ' en torre "' + filtros.torre + '"';
    c.innerHTML = '<p style="text-align:center; color:var(--gris-med); padding:30px;">' + msg + '.</p>';
    return;
  }
  let html = '<p style="margin-bottom:12px; color:var(--gris-med);">Total: <strong>' + reservas.length + '</strong> reserva(s)</p>';
  html += '<div style="overflow-x:auto;"><table class="results-table" style="width:100%; border-collapse:collapse; font-size:13px;">';
  html += '<thead><tr style="background:var(--azul-claro); border-bottom:2px solid var(--azul-osc);">';
  html += '<th style="padding:10px; text-align:left;">ID</th>';
  html += '<th style="padding:10px; text-align:left;">Fecha</th>';
  html += '<th style="padding:10px; text-align:left;">Horario</th>';
  html += '<th style="padding:10px; text-align:left;">Torre</th>';
  html += '<th style="padding:10px; text-align:left;">Tipo</th>';
  html += '<th style="padding:10px; text-align:left;">Apto</th>';
  html += '<th style="padding:10px; text-align:left;">Solicitante</th>';
  html += '<th style="padding:10px; text-align:left;">Celular</th>';
  html += '<th style="padding:10px; text-align:left;">Placa</th>';
  html += '<th style="padding:10px; text-align:left;">Estado</th>';
  html += '</tr></thead><tbody>';

  reservas.forEach(res => {
    const estadoColor = res.estado === 'Confirmada' ? 'var(--ok)' : (res.estado === 'Cancelada' ? 'var(--err)' : 'var(--gris-med)');
    const fecha = res.fecha || '?';
    const hora = (res.horaInicio && res.horaFin) ? res.horaInicio + ' - ' + res.horaFin : '?';
    html += '<tr style="border-bottom:1px solid var(--gris-borde);">';
    html += '<td style="padding:8px;"><code style="background:var(--azul-claro); padding:2px 6px; border-radius:4px; font-size:12px;">' + esc(res.id) + '</code></td>';
    html += '<td style="padding:8px;">' + esc(fecha) + '</td>';
    html += '<td style="padding:8px;">' + esc(hora) + '</td>';
    html += '<td style="padding:8px;">' + esc(res.torre) + '</td>';
    const esElem = String(res.tipoMudanza || '').indexOf('elementos') !== -1;
    html += '<td style="padding:8px;">' + esc(res.tipoMudanza) +
      (esElem ? '<br><small style="color:var(--gris-med);">' + esc(res.observaciones || '(sin descripción)') + '</small>' : '') + '</td>';
    html += '<td style="padding:8px;">' + esc(res.apto) + '</td>';
    html += '<td style="padding:8px;">' + esc(res.nombreSolicitante || '?') + '<br><small style="color:var(--gris-med);">CC ' + esc(res.ccSolicitante || '?') + '</small></td>';
    html += '<td style="padding:8px;">' + esc(res.celular || '?') + '</td>';
    html += '<td style="padding:8px;">' + esc(res.placa || '-') + '</td>';
    html += '<td style="padding:8px; color:' + estadoColor + '; font-weight:600;">' + esc(res.estado) + '</td>';
    html += '</tr>';
  });

  html += '</tbody></table></div>';
  c.innerHTML = html;
}

// Helper: GET al Apps Script con query params
async function apiGet(params) {
  const qs = Object.keys(params).map(k => encodeURIComponent(k) + '=' + encodeURIComponent(params[k])).join('&');
  const url = APPS_SCRIPT_URL + '?' + qs;
  return fetchJson(url);
}

// Helper: fetch con retry (mitigación HTML 500/405 por cold start MailApp)
// Replica del patrón usado en js/app.js para módulo mudanzas
async function fetchJson(url, retries) {
  retries = (typeof retries === 'number') ? retries : 1;
  for (let i = 0; i <= retries; i++) {
    try {
      const r = await fetch(url);
      const text = await r.text();
      try { return JSON.parse(text); }
      catch (e) {
        if (i < retries) { await new Promise(r => setTimeout(r, 2000)); continue; }
        return { ok: false, error: 'El servidor respondió con HTML en lugar de JSON. Intente nuevamente en 1 minuto.' };
      }
    } catch (e) {
      throw e;
    }
  }
}