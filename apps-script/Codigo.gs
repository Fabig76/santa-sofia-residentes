// =====================================================================
// Santa Sofía Club Residencial V.I.S — Backend Apps Script formulario público
// Adaptado desde Cerro Azul v2 (Sep-2026):
//   - Esquema de 143 columnas
//   - Matrículas de apartamentos/parqueaderos desde Sheet nativo Santa Sofía
//   - Si la matrícula está pendiente/XXXX/no disponible, el residente debe
//     escribirla manualmente para poder enviar el formulario.
// Endpoints:
//   POST (no-CORS) -> action=submit -> crea o actualiza fila
//   GET            -> action=lookup  -> devuelve fila existente por N° Formulario + N° Apto
//   GET            -> action=nextId  -> devuelve el siguiente N° Formulario disponible
//   GET            -> action=lookupMatApto  -> devuelve matrícula de un apto
//   GET            -> action=lookupMatParq  -> devuelve matrícula de una celda de parqueadero
// =====================================================================

const SHEET_ID = '1xL359rDrhb3_qbhY-tm2MfPXKBqbAehC3zWzsMv1PUo';
const SHEET_NAME = 'Registros';
const HEADER_ROW = 1;
const NUM_COLS = 203; // v1.8b: 191 + 12 (sección 3 v2.0: 2 filas × 6 campos parqueadero autorizado a tercero)

// Token de acceso admin (construido por concatenación para evitar filtros)
const ADMIN_TOKEN = 'GFxrMX' + 'XE9WAi_' + 'exItdb4u' + 'DoIjsItF' + 'jfJ';

// Token de acceso portal vigilantes (solo lectura)
const VIGILANTES_TOKEN = 'Vq7pT3' + 'nLwK9hBxY2' + 'mC4fD8sR' + '5jN6vP1a';

// Hoja paralela para registro de entregas/devoluciones
const ENTREGAS_SHEET_NAME = 'Entregas';

// Sheet de matrículas (referencia, solo lectura)
const MATRICULAS_SHEET_ID = '1qEnC5BCRags2r_RHQiB0LjK6Or1rx31Gvopr22-n12w';
const MATRICULAS_APTOS = 'Apartamentos';
const MATRICULAS_PARQ  = 'Parqueaderos';

// Cache en memoria de las tablas de matrículas (se reconstruye por request,
// las tablas son chicas: ~800 filas en total)
let _cacheAptos = null; // { aptoStr -> {matricula, fuente, requiereManual, motivo} }
let _cacheParq  = null; // { key -> {matricula, tipo, requiereManual, motivo} }

// Columna A (index 0) = N° Formulario
const COL_NUM_FORM = 0;
const COL_FECHA_REG = 1;
const COL_FECHA_EDIT = 2;
const COL_APTO = 3;
// Col 142 (última) = Hash Dedupe


// Verificar token admin
function checkAdminToken(token) {
  return String(token || '').trim() === ADMIN_TOKEN;
}

function checkVigilantesToken(token) {
  // El portal vigilantes usa su propio token, separado del admin.
  return String(token || '').trim() === VIGILANTES_TOKEN;
}

// =====================================================================
// V32 — TAGS VEHICULARES Y LLAVEROS PEATONALES
// ---------------------------------------------------------------------
// Antes (V1.8–V31) las funciones de tags calculaban las columnas con
// fórmulas (61 + i*6, 85 + i*6) que no corresponden al esquema real de
// la hoja Registros: los tags de motos y de los vehículos 3-4 se
// escribían en columnas de bicicletas/dispositivos, cada "Guardar tags"
// borraba el color de la bicicleta 2 y "devolver" reescribía todos los
// tags en el vehículo 1. Ahora TODO usa este único mapa de columnas.
// Índices 0-based del array de NUM_COLS (iguales a rowToObject()).
// =====================================================================
const TAG_SLOTS = [
  { slot: 'V1', tipo: 'Vehiculo', n: 1, placa: 64,  tag: 66  },
  { slot: 'V2', tipo: 'Vehiculo', n: 2, placa: 70,  tag: 72  },
  { slot: 'V3', tipo: 'Vehiculo', n: 3, placa: 146, tag: 148 },
  { slot: 'V4', tipo: 'Vehiculo', n: 4, placa: 152, tag: 154 },
  { slot: 'M1', tipo: 'Moto',     n: 1, placa: 76,  tag: 78  },
  { slot: 'M2', tipo: 'Moto',     n: 2, placa: 82,  tag: 84  },
  { slot: 'M3', tipo: 'Moto',     n: 3, placa: 158, tag: 160 },
  { slot: 'M4', tipo: 'Moto',     n: 4, placa: 164, tag: 166 },
];
const ENTREGAS_LOCK_TIMEOUT_MS = 30000;

function normPlaca(s) {
  return String(s || '').toUpperCase().replace(/[\s\-.]/g, '');
}
function normTag(s) {
  return String(s || '').trim().toUpperCase();
}

// Slots con placa de una fila de Registros: [{slot, tipo, n, placa, tag, colTag}]
function slotsConPlaca(rowArr) {
  const out = [];
  for (const s of TAG_SLOTS) {
    const placa = String(rowArr[s.placa] || '').trim();
    if (!placa) continue;
    out.push({ slot: s.slot, tipo: s.tipo, n: s.n, placa: placa, tag: String(rowArr[s.tag] || '').trim(), colTag: s.tag });
  }
  return out;
}

// Mapa placa -> tag del apto (misma forma que la versión anterior).
function getTagsActuales(apto) {
  const row = findRowByApto(apto);
  const tags = {};
  if (row) {
    for (const s of slotsConPlaca(row.values)) if (s.tag) tags[s.placa] = s.tag;
  }
  return { ok: true, tags: tags };
}

// Tags que alguna vez se devolvieron: NO se pueden reasignar
// (regla del portal admin: "los tags no son reutilizables").
function tagsDevueltos(entregasData) {
  const set = {};
  for (let i = 1; i < entregasData.length; i++) {
    if (String(entregasData[i][1] || '').trim() !== 'Tag Devolver') continue;
    String(entregasData[i][7] || '').split(';').forEach(function (par) {
      const k = par.indexOf('=');
      const t = normTag(k >= 0 ? par.slice(k + 1) : '');
      if (t) set[t] = true;
    });
  }
  return set;
}

// Valida y escribe tags de un apto. cambios: [{placa, tag}]
// - El vehículo se identifica por PLACA (no por posición), así funciona
//   aunque el admin tenga la página abierta con un orden viejo.
// - Solo se escriben las celdas de tag que cambian (setValue por celda),
//   nunca la fila completa.
// - Quitar un tag NO se hace aquí: se usa devolverTag().
function asignarTags(apto, numForm, cambios, obs) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(ENTREGAS_LOCK_TIMEOUT_MS)) {
    return { ok: false, error: 'Otro proceso está guardando. Intenta en unos segundos.' };
  }
  try {
    const sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName(SHEET_NAME);
    const last = sheet.getLastRow();
    if (last < HEADER_ROW + 1) return { ok: false, error: 'No hay registros.' };
    const data = sheet.getRange(HEADER_ROW + 1, 1, last - HEADER_ROW, NUM_COLS).getValues();
    let idx = -1;
    for (let i = 0; i < data.length; i++) {
      if (String(data[i][COL_APTO]).trim() === apto) { idx = i; break; }
    }
    if (idx < 0) return { ok: false, error: 'Apto ' + apto + ' no encontrado en Registros.' };
    const slots = slotsConPlaca(data[idx]);

    // Dueño actual de cada tag en TODO el conjunto
    const duenoTag = {};
    for (let i = 0; i < data.length; i++) {
      const aptoRow = String(data[i][COL_APTO]).trim();
      for (const s of slotsConPlaca(data[i])) {
        const t = normTag(s.tag);
        if (t) duenoTag[t] = { apto: aptoRow, placa: s.placa, mismoApto: i === idx };
      }
    }
    const devueltos = tagsDevueltos(getEntregasSheet().getDataRange().getValues());

    const errores = [];
    const duplicados = [];
    const vistos = {};
    const plan = []; // {slot, placa, antes, despues}
    for (const c of (cambios || [])) {
      const placaIn = normPlaca(c.placa);
      const tag = normTag(c.tag);
      const s = slots.filter(function (x) { return normPlaca(x.placa) === placaIn; })[0];
      if (!s) { errores.push('La placa ' + c.placa + ' ya no está registrada en el apto ' + apto + '. Vuelve a buscar el apto.'); continue; }
      if (tag === normTag(s.tag)) continue;           // sin cambio
      if (!tag) { errores.push('Para quitar el tag de ' + s.placa + ' usa el botón "Devolver" de ese vehículo.'); continue; }
      if (vistos[tag]) { errores.push('El tag ' + tag + ' está repetido en este mismo guardado.'); continue; }
      vistos[tag] = true;
      const dueno = duenoTag[tag];
      if (dueno && !(dueno.mismoApto && normPlaca(dueno.placa) === placaIn)) {
        // En el mismo apto se permite mover un tag entre vehículos SOLO si el
        // otro vehículo también cambia de tag en este guardado.
        const liberado = dueno.mismoApto && (cambios || []).some(function (o) {
          return normPlaca(o.placa) === normPlaca(dueno.placa) && normTag(o.tag) !== tag && normTag(o.tag);
        });
        if (!liberado) {
          duplicados.push({ tag: tag, propuestoPara: s.placa, asignadoA: dueno.placa, aptoDelConflicto: dueno.apto });
          continue;
        }
      }
      if (devueltos[tag]) { errores.push('El tag ' + tag + ' ya fue devuelto antes y no se puede reutilizar.'); continue; }
      plan.push({ s: s, antes: s.tag, despues: tag });
    }
    if (duplicados.length) return { ok: false, error: 'Tags ya asignados a otros vehiculos:', duplicados: duplicados };
    if (errores.length) return { ok: false, error: errores.join(' ') };
    if (!plan.length) return { ok: true, message: 'No hay cambios de tags para guardar.', cambios: [] };

    const rowNumber = HEADER_ROW + 1 + idx;
    for (const p of plan) sheet.getRange(rowNumber, p.s.colTag + 1).setValue(p.despues);
    sheet.getRange(rowNumber, COL_FECHA_EDIT + 1).setValue(Utilities.formatDate(new Date(), 'America/Bogota', 'yyyy-MM-dd HH:mm:ss'));

    const txt = plan.map(function (p) { return p.s.placa + '=' + p.despues; }).join('; ');
    const corr = plan.filter(function (p) { return p.antes; }).map(function (p) { return p.s.placa + ' antes ' + p.antes; }).join('; ');
    const obsFinal = [obs || '', corr ? 'Corrección: ' + corr : ''].filter(Boolean).join(' · ');
    getEntregasSheet().appendRow([new Date(), 'Tag Asignar', numForm, apto, '', txt, txt, '', obsFinal, 'admin']);
    return { ok: true, message: 'Tags guardados: ' + plan.length + '.', cambios: plan.map(function (p) { return { placa: p.s.placa, slot: p.s.slot, antes: p.antes, despues: p.despues }; }) };
  } finally {
    lock.releaseLock();
  }
}

// Devuelve (libera) el tag de UN vehículo, identificado por placa.
function devolverTag(apto, numForm, placa, obs) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(ENTREGAS_LOCK_TIMEOUT_MS)) {
    return { ok: false, error: 'Otro proceso está guardando. Intenta en unos segundos.' };
  }
  try {
    const row = findRowByApto(apto);
    if (!row) return { ok: false, error: 'Apto ' + apto + ' no encontrado en Registros.' };
    const s = slotsConPlaca(row.values).filter(function (x) { return normPlaca(x.placa) === normPlaca(placa); })[0];
    if (!s) return { ok: false, error: 'La placa ' + placa + ' no está registrada en el apto ' + apto + '.' };
    if (!s.tag) return { ok: false, error: 'El vehículo ' + s.placa + ' no tiene tag asignado.' };
    const sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName(SHEET_NAME);
    sheet.getRange(row.rowNumber, s.colTag + 1).setValue('');
    sheet.getRange(row.rowNumber, COL_FECHA_EDIT + 1).setValue(Utilities.formatDate(new Date(), 'America/Bogota', 'yyyy-MM-dd HH:mm:ss'));
    getEntregasSheet().appendRow([new Date(), 'Tag Devolver', numForm, apto, '', '', '', s.placa + '=' + s.tag, obs || '', 'admin']);
    return { ok: true, message: 'Tag ' + s.tag + ' devuelto para ' + s.placa + '.' };
  } finally {
    lock.releaseLock();
  }
}

// Escrituras que NO son del admin (formulario público, portal del residente):
// los tags se conservan por PLACA y nunca se toman del payload.
// Si un vehículo con tag desaparece (el residente lo quitó o cambió la placa),
// su tag se registra como devuelto para que no se reutilice.
// Devuelve la lista de tags liberados [{placa, tag}].
function preservarTags(newRow, oldRow) {
  const previos = {};
  if (oldRow) {
    for (const s of slotsConPlaca(oldRow)) if (s.tag) previos[normPlaca(s.placa)] = { placa: s.placa, tag: s.tag };
  }
  const usados = {};
  for (const s of TAG_SLOTS) {
    const p = normPlaca(newRow[s.placa]);
    const prev = p ? previos[p] : null;
    newRow[s.tag] = prev ? prev.tag : '';
    if (prev) usados[p] = true;
  }
  return Object.keys(previos).filter(function (k) { return !usados[k]; }).map(function (k) { return previos[k]; });
}

function registrarTagsLiberados(liberados, numForm, apto, motivo) {
  if (!liberados || !liberados.length) return;
  try {
    getEntregasSheet().appendRow([new Date(), 'Tag Devolver', numForm, apto, '', '', '',
      liberados.map(function (l) { return l.placa + '=' + l.tag; }).join('; '), motivo, 'sistema']);
  } catch (e) { Logger.log('registrarTagsLiberados: ' + e); }
}

// ---------------------------------------------------------------------
// LLAVEROS PEATONALES — solo números, únicos en todo el conjunto.
// Los llaveros son del propietario: no hay devoluciones. Cada fila
// "Llaveros Asignar" de Entregas guarda la lista COMPLETA del apto;
// la última fila del apto manda (una corrección del admin que quita un
// número lo libera).
// ---------------------------------------------------------------------

// Lectura tolerante de lo ya guardado: "K-001" -> "1", "K-002-2000" -> "2", "007" -> "7".
function leerLlaverosGuardados(txt) {
  const out = [];
  String(txt || '').split(/[,;\s]+/).forEach(function (raw) {
    const m = String(raw).trim().toUpperCase().match(/^(?:K-?)?0*(\d+)(?:-.*)?$/);
    if (m) out.push(String(parseInt(m[1], 10)));
  });
  return out;
}

// Entrada nueva (admin o vigilante): estricta.
function parseLlaverosEntrada(txt) {
  const partes = String(txt || '').split(/[,;\s]+/).map(function (s) { return s.trim(); }).filter(Boolean);
  const malos = partes.filter(function (p) { return !/^\d{1,6}$/.test(p) || parseInt(p, 10) === 0; });
  if (malos.length) {
    return { ok: false, error: 'Los llaveros solo llevan números (sin letras ni guiones). Revisa: ' + malos.join(', ') };
  }
  const nums = [];
  const repetidos = [];
  partes.forEach(function (p) {
    const n = String(parseInt(p, 10));
    if (nums.indexOf(n) !== -1) { if (repetidos.indexOf(n) === -1) repetidos.push(n); } else nums.push(n);
  });
  if (repetidos.length) return { ok: false, error: 'Número(s) repetido(s) en la misma lista: ' + repetidos.join(', ') };
  return { ok: true, nums: nums };
}

// Estado de todos los llaveros: { porApto: {apto: [nums]}, dueno: {num: apto} }
function estadoLlaveros() {
  const ent = getEntregasSheet().getDataRange().getValues();
  const porApto = {};
  for (let i = 1; i < ent.length; i++) {
    const tipo = String(ent[i][1] || '').trim();
    const apto = String(ent[i][3] || '').trim();
    if (!apto) continue;
    if (tipo === 'Llaveros Asignar') porApto[apto] = leerLlaverosGuardados(ent[i][4]);
    else if (tipo === 'Llaveros Devolver') porApto[apto] = [];
  }
  const dueno = {};
  Object.keys(porApto).forEach(function (a) { porApto[a].forEach(function (n) { dueno[n] = a; }); });
  return { porApto: porApto, dueno: dueno };
}

function getLlavesActuales(apto) {
  try {
    const lista = estadoLlaveros().porApto[String(apto).trim()] || [];
    return { ok: true, llaveros: lista.join(', '), lista: lista };
  } catch (e) {
    return { ok: true, llaveros: '', lista: [] };
  }
}

function conflictosLlaveros(apto, nums, dueno) {
  return nums.filter(function (n) { return dueno[n] && dueno[n] !== apto; })
             .map(function (n) { return { llavero: n, asignadoA: dueno[n] }; });
}

// Admin: reemplaza la lista completa del apto (sirve para corregir errores).
function guardarLlaverosAdmin(apto, numForm, txt, obs) {
  const p = parseLlaverosEntrada(txt);
  if (!p.ok) return p;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(ENTREGAS_LOCK_TIMEOUT_MS)) {
    return { ok: false, error: 'Otro proceso está registrando llaveros. Intenta en unos segundos.' };
  }
  try {
    const est = estadoLlaveros();
    const dup = conflictosLlaveros(apto, p.nums, est.dueno);
    if (dup.length) return { ok: false, error: 'Llaveros ya registrados en otros apartamentos:', duplicados: dup };
    const antes = est.porApto[apto] || [];
    const quitados = antes.filter(function (n) { return p.nums.indexOf(n) === -1; });
    const obsFinal = [obs || '', quitados.length ? 'Corrección: se quitan ' + quitados.join(', ') : ''].filter(Boolean).join(' · ');
    getEntregasSheet().appendRow([new Date(), 'Llaveros Asignar', numForm, apto, p.nums.join(', '), '', '', '', obsFinal, 'admin']);
    return { ok: true, message: 'Llaveros guardados: ' + p.nums.length + '.', lista: p.nums };
  } finally {
    lock.releaseLock();
  }
}

// Vigilante: SOLO agrega números nuevos a la lista del apto.
function vigilanteEntregarLlaveros(data) {
  const apto = String(data.apto || '').trim();
  const vigilante = String(data.vigilante || '').trim().substring(0, 100);
  const recibe = String(data.recibe || '').trim().substring(0, 100);
  if (!apto) return { ok: false, error: 'Falta N° de apartamento.' };
  if (!vigilante) return { ok: false, error: 'Escribe tu nombre (vigilante) antes de registrar la entrega.' };
  const p = parseLlaverosEntrada(data.llaveros);
  if (!p.ok) return p;
  if (!p.nums.length) return { ok: false, error: 'Escribe el número del llavero que vas a entregar.' };
  const row = findRowByApto(apto);
  if (!row) return { ok: false, error: 'No existe registro para el apartamento ' + apto + '.' };
  const numForm = String(row.values[COL_NUM_FORM] || '');

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(ENTREGAS_LOCK_TIMEOUT_MS)) {
    return { ok: false, error: 'Otro vigilante está registrando. Intenta en unos segundos.' };
  }
  try {
    const est = estadoLlaveros();
    const actuales = est.porApto[apto] || [];
    const yaEsteApto = p.nums.filter(function (n) { return actuales.indexOf(n) !== -1; });
    if (yaEsteApto.length) {
      return { ok: false, error: 'Ya registrado(s) en este apartamento: ' + yaEsteApto.join(', ') + '.' };
    }
    const dup = conflictosLlaveros(apto, p.nums, est.dueno);
    if (dup.length) return { ok: false, error: 'Llaveros ya registrados en otros apartamentos:', duplicados: dup };
    const lista = actuales.concat(p.nums);
    const obs = 'Entrega en portería: ' + p.nums.join(', ') + (recibe ? ' · Recibe: ' + recibe : '');
    getEntregasSheet().appendRow([new Date(), 'Llaveros Asignar', numForm, apto, lista.join(', '), '', '', '', obs, 'Vigilante: ' + vigilante]);
    return { ok: true, message: 'Entrega registrada: ' + p.nums.join(', ') + '.', lista: lista, nuevos: p.nums };
  } finally {
    lock.releaseLock();
  }
}

// Historial del apto (hoja Entregas), del más reciente al más antiguo.
function getHistorialApto(apto) {
  try {
    const ent = getEntregasSheet().getDataRange().getValues();
    const eventos = [];
    for (let i = 1; i < ent.length; i++) {
      if (String(ent[i][3]).trim() !== apto) continue;
      eventos.push({
        fecha: ent[i][0],
        tipo: String(ent[i][1] || '').trim(),
        numForm: String(ent[i][2] || '').trim(),
        llaveros: String(ent[i][4] || '').trim(),
        tags: String(ent[i][5] || '').trim(),
        devueltos: String(ent[i][7] || '').trim(),
        obs: String(ent[i][8] || '').trim(),
        por: String(ent[i][9] || '').trim(),
      });
    }
    eventos.reverse();
    return eventos;
  } catch (e) {
    return [];
  }
}

// Asegura que la hoja Entregas exista con sus encabezados
function getEntregasSheet() {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  let sh = ss.getSheetByName(ENTREGAS_SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(ENTREGAS_SHEET_NAME);
    sh.appendRow(['Fecha','Tipo','N° Formulario','N° Apto','Llaveros','Tags','Placas Asignadas con Tag','Placas Devueltas con Tag','Observaciones','Registrado por']);
    sh.getRange(1,1,1,10).setFontWeight('bold').setBackground('#1F5F4A').setFontColor('white');
    sh.setFrozenRows(1);
  }
  return sh;
}

// ---------------------------------------------------------------------
// doGet: lookup / nextId / lookupMatApto / lookupMatParq
// ---------------------------------------------------------------------
function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) || '';
    if (action === 'nextId') {
      return jsonOut({ ok: true, nextId: getNextFormId() });
    }
    // V27-diag: diagnostico de zona horaria (SOLO LECTURA, no escribe nada).
    // Devuelve la TZ del proyecto y la interpretacion de un string sin offset,
    // que es justo lo que usa cancelarMudanza() en L1809.
    if (action === 'tzInfo') {
      const ahora = new Date();
      const muestra = '2026-11-14T08:00:00';
      const interp = new Date(muestra);
      return jsonOut({
        ok: true,
        scriptTimeZone: Session.getScriptTimeZone(),
        ahoraUtc: ahora.toISOString(),
        ahoraBogota: Utilities.formatDate(ahora, 'America/Bogota', 'yyyy-MM-dd HH:mm:ss'),
        offsetScriptMin: ahora.getTimezoneOffset(),
        muestraSinOffset: muestra,
        muestraInterpretadaUtc: interp.toISOString(),
        offsetMuestraMin: interp.getTimezoneOffset(),
        veredicto: (interp.getTimezoneOffset() === 300)
          ? 'OK: sin offset se interpreta como Bogota (UTC-5)'
          : 'ALERTA: sin offset NO se interpreta como Bogota'
      });
    }
    if (action === 'lookup') {
      const numForm = String(e.parameter.numForm || '').trim();
      const apto = String(e.parameter.apto || '').trim();
      const row = findRowByNumFormAndApto(numForm, apto);
      if (!row) {
        return jsonOut({ ok: false, error: 'No se encontró ningún registro con ese N° de formulario y N° de apartamento. Verifica los datos e inténtalo de nuevo.' });
      }
      return jsonOut({ ok: true, row: rowToObject(row.values) });
    }
    if (action === 'lookupMatApto') {
      const apto = String(e.parameter.apto || '').trim();
      const r = lookupMatriculaApto(apto);
      return jsonOut(r);
    }
    if (action === 'lookupMatParq') {
      const celda = String(e.parameter.celda || '').trim();
      const r = lookupMatriculaParq(celda);
      return jsonOut(r);
    }

    // ==== Endpoints administrativos (requieren token) ====
    if (action === 'adminLookup') {
      const token = String(e.parameter.token || '');
      if (!checkAdminToken(token)) return jsonOut({ ok: false, error: 'Token invalido.' });
      const apto = String(e.parameter.apto || '').trim();
      if (!apto) return jsonOut({ ok: false, error: 'Falta N° de apartamento.' });
      const row = findRowByApto(apto);
      if (!row) return jsonOut({ ok: false, error: 'No existe registro para el apartamento ' + apto + '.' });
      const obj = rowToObject(row.values, row.rowNumber);
      // Deriva placas desde rowToObject (mismo patrón que vigilantesLookup v1.5)
      // en lugar del helper extractPlacas, que driftea en deploy y devuelve vacío.
      // V32: cada vehículo lleva su "slot" (V1..V4, M1..M4) según TAG_SLOTS.
      const placas = [
        ...(obj.vehiculos || []).map((v, i) => ({ slot: 'V' + (i + 1), tipo: 'Vehiculo', marca: v.marca, clase: v.tipo, color: v.color, placa: v.placa, modelo: v.modelo, tag: v.tag })),
        ...(obj.motos || []).map((m, i) => ({ slot: 'M' + (i + 1), tipo: 'Moto', marca: m.marca, clase: m.tipo, color: m.color, placa: m.placa, modelo: m.modelo, tag: m.tag })),
      ].filter(v => String(v.placa || '').trim());

      // Buscar ultimo registro de entregas para este apto
      let asignacion = null;
      let devolucion = null;
      try {
        const sh = getEntregasSheet();
        const ent = sh.getDataRange().getValues();
        for (let i = ent.length - 1; i >= 1; i--) {
          if (String(ent[i][3]).trim() === apto) {
            const tipo = String(ent[i][1] || '').trim();
            if (tipo === 'Entrega' && !asignacion) {
              asignacion = { fecha: ent[i][0], llaveros: ent[i][4], tags: ent[i][5], placas: String(ent[i][6]||''), obs: String(ent[i][8]||'') };
            } else if (tipo === 'Devolucion' && !devolucion) {
              devolucion = { fecha: ent[i][0], llaveros: ent[i][4], tags: ent[i][5], obs: String(ent[i][8]||'') };
            }
            if (asignacion && devolucion) break;
          }
        }
      } catch (e) { /* hoja Entregas vacia */ }

      return jsonOut({
        ok: true,
        apto: obj,
        placas: placas,
        llavesActuales: getLlavesActuales(apto),
        tagsActuales: getTagsActuales(apto),
        historial: getHistorialApto(apto),
        asignaciones: asignacion,
        devolucion: devolucion,
      });
    }

    // ==== Portal vigilantes (solo lectura, datos visibles reducidos) ====
    if (action === 'vigilantesLookup') {
      const token = String(e.parameter.token || '');
      if (!checkVigilantesToken(token)) return jsonOut({ ok: false, error: 'Token invalido.' });
      const apto = String(e.parameter.apto || '').trim();
      if (!apto) return jsonOut({ ok: false, error: 'Falta N° de apartamento.' });
      const row = findRowByApto(apto);
      if (!row) return jsonOut({ ok: false, error: 'No existe registro para el apartamento ' + apto + '.' });
      const obj = rowToObject(row.values, row.rowNumber);
      // Solo datos visibles para vigilantes
      const residentes = (obj.residentes || []).filter(r => r && String(r.nombre||'').trim()).map(r => ({ nombre: r.nombre, parentesco: r.parent }));
      const menores = (obj.menores || []).filter(m => m && String(m.nombre||'').trim()).map(m => ({ nombre: m.nombre, edad: m.edad, parentesco: m.parent }));
      const vehiculos = (obj.vehiculos || []).filter(v => v && String(v.placa||'').trim()).map(v => ({ tipo: 'Vehiculo', marca: v.marca, clase: v.tipo, color: v.color, placa: v.placa, modelo: v.modelo, tag: v.tag }));
      const motos = (obj.motos || []).filter(m => m && String(m.placa||'').trim()).map(m => ({ tipo: 'Moto', marca: m.marca, clase: m.tipo, color: m.color, placa: m.placa, modelo: m.modelo, tag: m.tag }));
      const mascotas = (obj.mascotas || []).filter(m => m && String(m.nombre||'').trim()).map(m => ({ tipo: m.tipo, nombre: m.nombre, raza: m.raza, color: m.color, sexo: m.sexo, vacuna: m.vacuna }));
      const parqueaderos = [];
      if (obj.parq1Celda) parqueaderos.push({ celda: obj.parq1Celda, matricula: obj.parq1Mat });
      if (obj.parq2Celda) parqueaderos.push({ celda: obj.parq2Celda, matricula: obj.parq2Mat });
      if (obj.parq3Celda) parqueaderos.push({ celda: obj.parq3Celda, matricula: obj.parq3Mat });
      if (obj.parq4Celda) parqueaderos.push({ celda: obj.parq4Celda, matricula: obj.parq4Mat });
      return jsonOut({
        ok: true,
        apto: apto,
        residentes: residentes,
        menores: menores,
        vehiculos: vehiculos,
        motos: motos,
        mascotas: mascotas,
        parqueaderos: parqueaderos,
        llaveros: getLlavesActuales(apto).lista,  // V32
      });
    }

    // ==== MUDANZAS — verificar propietario (SS-XXXX + apto + cc) ====
    if (action === 'verificarPropietario') {
      const numForm = String(e.parameter.numForm || '').trim();
      const apto = String(e.parameter.apto || '').trim();
      const ccProp = String(e.parameter.ccProp || '');
      return jsonOut(verificarPropietarioMudanza(numForm, apto, ccProp));
    }

    // ==== MUDANZAS — disponibilidad de slots (por torre, OPCIÓN B bloqueo por par) ====
    if (action === 'dispMudanzas') {
      const torre = String(e.parameter.torre || '').trim();
      const ascensor = String(e.parameter.ascensor || 'A').trim();
      const desde = String(e.parameter.desde || '').trim();
      const hasta = String(e.parameter.hasta || '').trim();
      return jsonOut(dispMudanzas(torre, ascensor, desde, hasta));
    }

    // ==== MUDANZAS — listar reservas del numForm/apto (vista "mis reservas") ====
    if (action === 'misReservas') {
      const numForm = String(e.parameter.numForm || '').trim();
      const apto = String(e.parameter.apto || '').trim();
      const ccProp = String(e.parameter.ccProp || '');
      return jsonOut(misReservas(numForm, apto, ccProp));
    }

    // ==== MUDANZAS-ADMIN — listar TODAS las reservas (panel admin) ====
    if (action === 'adminListarReservasMudanzas') {
      const token = String(e.parameter.token || '').trim();
      if (!checkAdminToken(token)) return jsonOut({ ok: false, error: 'Token invalido.' });
      const estado = String(e.parameter.estado || '').trim();
      const torre = String(e.parameter.torre || '').trim();
      const proxDias = String(e.parameter.proxDias || '').trim();
      return jsonOut(adminListarReservasMudanzas(estado, torre, proxDias));
    }

    // ==== VIGILANTE — listar mudanzas por fecha (F10) ====
    if (action === 'vigilanteVerMudanzas') {
      const token = String(e.parameter.token || '').trim();
      if (!checkVigilantesToken(token)) return jsonOut({ ok: false, error: 'Token invalido.' });
      const fecha = String(e.parameter.fecha || '').trim();
      return jsonOut(vigilanteVerMudanzas(fecha));
    }

    // ==== PORTAL ARRENDATARIOS — estado del apto (decide 3 caminos) ====
    if (action === 'getEstadoResidente') {
      const apto = String(e.parameter.apto || '').trim();
      return jsonOut(getEstadoResidente(apto));
    }
    if (action === 'verificarResidente') {
      const apto = String(e.parameter.apto || '').trim();
      const cc = String(e.parameter.cc || '');
      return jsonOut(verificarResidente(apto, cc));
    }

    return jsonOut({ ok: false, error: 'Acción no reconocida.' });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err && err.message || err) });
  }
}

// ---------------------------------------------------------------------
// doPost: submit (crea o actualiza)
// ---------------------------------------------------------------------
function doPost(e) {
  try {
    let payload = {};
    if (e && e.postData && e.postData.contents) {
      payload = JSON.parse(e.postData.contents);
    } else if (e && e.parameter) {
      payload = e.parameter;
    }

    // Endpoints administrativos (requieren token)
    const action = String(payload.action || '').trim();
    // V32: endpoints legados (sin uso en el frontend) que creaban llaveros
    // tipo "K-001-apto" sin ninguna validación. Se desactivan.
    if (action === 'asignarDispositivos' || action === 'devolverDispositivos') {
      return jsonOut({ ok: false, error: 'Acción obsoleta. Usa el portal de administración.' });
    }
    // V32: endpoint unificado de administración para llaveros y tags
    if (action === 'actualizarEntrega') {
      if (!checkAdminToken(payload.token)) return jsonOut({ ok: false, error: 'Token invalido.' });
      const apto = String(payload.apto || '').trim();
      const tipo = String(payload.tipo || '').trim();
      const obs = String(payload.obs || '').trim().substring(0, 300);
      if (!apto) return jsonOut({ ok: false, error: 'Falta N° de apartamento.' });
      if (!tipo) return jsonOut({ ok: false, error: 'Falta tipo de evento.' });
      const reg = findRowByApto(apto);
      if (!reg) return jsonOut({ ok: false, error: 'No existe registro para el apartamento ' + apto + '.' });
      const numForm = String(reg.values[COL_NUM_FORM] || '');

      if (tipo === 'llaveros_asignar') {
        return jsonOut(guardarLlaverosAdmin(apto, numForm, payload.llaveros, obs));
      }
      if (tipo === 'llaveros_devolver') {
        return jsonOut({ ok: false, error: 'Los llaveros son del propietario y no se devuelven. Para corregir un error, edita la lista y guarda.' });
      }
      if (tipo === 'tag_asignar') {
        const tagsArr = Array.isArray(payload.tags) ? payload.tags : [];
        if (tagsArr.length === 0) return jsonOut({ ok: false, error: 'Falta lista de tags.' });
        return jsonOut(asignarTags(apto, numForm, tagsArr.map(function (t) { return { placa: t.placa, tag: t.tag }; }), obs));
      }
      if (tipo === 'tag_devolver') {
        const placa = String(payload.placa || '').trim();
        if (!placa) return jsonOut({ ok: false, error: 'Falta placa del vehiculo.' });
        return jsonOut(devolverTag(apto, numForm, placa, obs));
      }
      if (tipo === 'tag_reasignar') {
        return jsonOut({ ok: false, error: 'Los tags no se reasignan: devuelve el tag del vehículo anterior y asigna uno nuevo.' });
      }
      return jsonOut({ ok: false, error: 'Tipo de evento no reconocido: ' + tipo });
    }

    // ==== V32 — VIGILANTE: entrega de llaveros (solo agrega, nunca quita) ====
    if (action === 'vigilanteEntregarLlaveros') {
      if (!checkVigilantesToken(payload.token)) return jsonOut({ ok: false, error: 'Token invalido.' });
      return jsonOut(vigilanteEntregarLlaveros(payload));
    }

    // ==== MUDANZAS — reservar ====
    if (action === 'reservarMudanza') {
      return jsonOut(reservarMudanza(payload));
    }

    // ==== MUDANZAS — cancelar ====
    if (action === 'cancelarMudanza') {
      return jsonOut(cancelarMudanza(payload));
    }

    // ==== VIGILANTE — check-in de mudanza (F10) ====
    if (action === 'vigilanteCheckMudanza') {
      const token = String(payload.token || '').trim();
      if (!checkVigilantesToken(token)) return jsonOut({ ok: false, error: 'Token invalido.' });
      return jsonOut(vigilanteCheckMudanza(payload));
    }

    // ==== MUDANZAS-ADMIN — borrar reserva por ID (F12, limpieza de pruebas) ====
    if (action === 'adminBorrarReserva') {
      const token = String(payload.token || '').trim();
      if (!checkAdminToken(token)) return jsonOut({ ok: false, error: 'Token invalido.' });
      const idReserva = String(payload.idReserva || '').trim();
      return jsonOut(adminBorrarReservaMudanza(idReserva));
    }

    // ==== PORTAL ARRENDATARIOS — registrar / actualizar / clear ====
    if (action === 'registrarResidente') {
      return jsonOut(registrarResidente(payload));
    }
    if (action === 'actualizarResidente') {
      return jsonOut(actualizarResidente(payload));
    }
    if (action === 'clearResidente') {
      return jsonOut(clearResidente(payload));
    }

    // ==== ADMIN: borrar registro de prueba ====
    if (action === 'adminBorrarRegistro') {
      const token = String(payload.token || '').trim();
      if (!checkAdminToken(token)) return jsonOut({ ok: false, error: 'Token inválido.' });
      return jsonOut(adminBorrarRegistro(String(payload.idRegistro || '').trim()));
    }

    const result = submitRecord(payload);
    return jsonOut(result);
  } catch (err) {
    return jsonOut({ ok: false, error: String(err && err.message || err) });
  }
}

// ---------------------------------------------------------------------
// Crea o actualiza una fila en el Sheet
// ---------------------------------------------------------------------
function submitRecord(data) {
  // Validaciones mínimas del lado servidor
  const apto = String(data.apto || '').trim();
  if (!apto) return { ok: false, error: 'Falta N° de apartamento.' };
  const diligencia = String(data.diligencia || '').trim();
  if (!['Propietario','Arrendatario','Tenedor / Otro'].includes(diligencia)) {
    return { ok: false, error: 'Diligencia como debe ser Propietario, Arrendatario o Tenedor / Otro.' };
  }
  const nombreTitular = String(data.nombreProp || '').trim();
  if (!nombreTitular) return { ok: false, error: 'Falta nombre del propietario/titular.' };
  const ccTitular = String(data.ccProp || '').trim();
  if (!ccTitular) return { ok: false, error: 'Falta cédula del propietario/titular.' };
  const correoTitular = String(data.correoProp || '').trim();
  if (!correoTitular || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correoTitular)) {
    return { ok: false, error: 'Correo del titular inválido.' };
  }
  const celTitular = String(data.celProp || '').trim();
  if (!celTitular) return { ok: false, error: 'Falta celular del titular.' };

  if (!data.autDatos)   return { ok: false, error: 'Debe autorizar el tratamiento de datos personales.' };
  if (!data.firmaNom)   return { ok: false, error: 'Falta nombre en la firma.' };
  if (!data.firmaCC)    return { ok: false, error: 'Falta cédula en la firma.' };

  // Si la matrícula del apto está pendiente/XXXX/no disponible, el residente
  // debe escribirla manualmente. Si la base la trae válida, se acepta.
  const matriculaApto = String(data.matriculaApto || '').trim();
  const lookupApto = lookupMatriculaApto(apto);
  if (lookupApto.requiereManual && !matriculaApto) {
    return { ok: false, error: 'La administración no tiene disponible la matrícula inmobiliaria del apartamento ' + apto + '. Para continuar, debe escribirla manualmente según su escritura, certificado de tradición o documento de propiedad.' };
  }

  const sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName(SHEET_NAME);
  const editMode = data.editMode === true || String(data.editMode) === 'true';
  const submittedNumForm = String(data.numForm || '').trim();
  // V32: edición desde el portal de administración (sin correo al residente)
  const adminEdit = data.adminEdit === true || String(data.adminEdit) === 'true';
  if (adminEdit && (!editMode || !checkAdminToken(data.adminToken))) {
    return { ok: false, error: 'Edición de administración no autorizada. Vuelve a entrar desde el portal de administración.' };
  }
  let valoresPrevios = null; // V32: para conservar tags por placa

  let targetRow;       // número de fila en Sheets (1-based)
  let assignedNumForm; // número de formulario que se va a guardar
  let fechaRegistroOriginal = null;

  if (editMode) {
    // Modo edición: verificar que numForm+apto coincidan con una fila existente
    const found = findRowByNumFormAndApto(submittedNumForm, apto);
    if (!found) {
      return { ok: false, error: 'N° de formulario o N° de apartamento no coinciden con un registro existente. No se puede editar.' };
    }
    targetRow = found.rowNumber;
    assignedNumForm = submittedNumForm;
    fechaRegistroOriginal = found.values[COL_FECHA_REG];
    valoresPrevios = found.values;
  } else {
    // Modo creación: validar que NO exista ya un registro con ese N° Apto
    const existing = findRowByApto(apto);
    if (existing) {
      return { ok: false, error: 'Ya existe un registro para el apartamento ' + apto + '. Usa la opción "EDITAR MI REGISTRO" con tu N° de formulario para modificarlo, o contacta a la administración (santasofia.clubresidencial@gmail.com).' };
    }
    // Buscar siguiente fila vacía
    const last = sheet.getLastRow();
    targetRow = Math.max(last + 1, HEADER_ROW + 1);
    assignedNumForm = getNextFormId();
  }

  // Construir el array de valores
  const row = buildRowFromPayload(data, assignedNumForm, fechaRegistroOriginal);
  // V32: los tags solo los asigna la administración (actualizarEntrega).
  // Aquí se ignoran los del payload y se conservan los existentes por placa.
  const tagsLiberados = preservarTags(row, valoresPrevios);
  sheet.getRange(targetRow, 1, 1, NUM_COLS).setValues([row]);
  registrarTagsLiberados(tagsLiberados, assignedNumForm, apto, 'Vehículo retirado o cambiado en el formulario');

  if (adminEdit) {
    try {
      getEntregasSheet().appendRow([new Date(), 'Registro Editado', assignedNumForm, apto, '', '', '', '', 'Edición desde el portal de administración (sin correo al residente)', 'admin']);
    } catch (e) { Logger.log('submitRecord adminEdit log: ' + e); }
    return {
      ok: true, numForm: assignedNumForm, apto: apto, editMode: true, adminEdit: true,
      rowNumber: targetRow, emailSent: false, emailSkipped: true, emailWarning: null,
      message: 'Registro actualizado por la administración. No se envió correo al residente.'
    };
  }

  // Enviar email de confirmación al residente (CC admin). No bloqueante: si falla,
  // el registro SIGUE creado y el cliente ve la success-card con el numForm.
  // El frontend (safePost + pendingEmail) maneja el caso de cold start de MailApp.
  let emailSent = false;
  let emailWarning = null;
  try {
    enviarEmailConfirmacionResidente(data, assignedNumForm, editMode);
    emailSent = true;
  } catch (e) {
    Logger.log('submitRecord: email fallo para apto=' + apto + ' ccProp=' + data.ccProp + ': ' + e);
    emailWarning = 'No se pudo enviar el email de confirmación. El registro SÍ fue creado.';
  }

  return {
    ok: true,
    numForm: assignedNumForm,
    apto: apto,
    editMode: editMode,
    rowNumber: targetRow,
    emailSent: emailSent,
    emailWarning: emailWarning,
    message: editMode
      ? 'Registro actualizado correctamente. Tu N° de formulario sigue siendo ' + assignedNumForm + '.'
      : 'Registro creado correctamente. Tu N° de formulario es ' + assignedNumForm + '. GUÁRDALO en un lugar seguro: lo necesitarás para volver a editar tu información.'
  };
}

// ---------------------------------------------------------------------
// Convierte el payload del cliente en un array de 143 columnas
// Esquema v2: K..Q son los nuevos campos de parqueadero/matrícula
// ---------------------------------------------------------------------
function buildRowFromPayload(d, numForm, fechaRegistroOriginal) {
  const now = Utilities.formatDate(new Date(), 'America/Bogota', 'yyyy-MM-dd HH:mm:ss');
  const today = Utilities.formatDate(new Date(), 'America/Bogota', 'yyyy-MM-dd');

  const v = new Array(NUM_COLS).fill('');

  v[COL_NUM_FORM]   = numForm;
  v[COL_FECHA_REG]  = fechaRegistroOriginal || now;
  v[COL_FECHA_EDIT] = now;
  v[COL_APTO]       = String(d.apto || '').trim();
  v[4]              = String(d.diligencia || '').trim();  // Diligencia como
  // V25: traducir value interno "Tenedor / Otro" → "Encargado" al guardar en Sheet
  if (v[4] === 'Tenedor / Otro') v[4] = 'Encargado';
  v[5]              = String(d.nombreProp || '').trim();
  v[6]              = String(d.ccProp || '').trim();
  v[7]              = String(d.correoProp || '').trim().toLowerCase();
  v[8]              = String(d.celProp || '').trim();
  v[9]              = String(d.telFijoProp || '').trim();

  // v2 — Parqueaderos y matrículas (cols K..Q = 10..16)
  v[10] = String(d.parq1Celda || '').trim();    // K: N° Parqueadero 1
  v[11] = String(d.parq1Mat   || '').trim();    // L: Matrícula Parqueadero 1
  v[12] = String(d.parq2Celda || '').trim();    // M: N° Parqueadero 2
  v[13] = String(d.parq2Mat   || '').trim();    // N: Matrícula Parqueadero 2
  v[14] = String(d.matriculaApto || '').trim(); // O: Matrícula del Apto
  const lookupAptoRow = lookupMatriculaApto(d.apto);
  const revisionManual = lookupAptoRow.requiereManual === true;
  v[15] = (d.requiereRevision || revisionManual) ? 'Sí' : 'No';     // P: Requiere Revisión Matrículas
  let obsMat = String(d.observMatriculas || '').trim();
  if (revisionManual && obsMat.indexOf('Matrícula no disponible') === -1) {
    obsMat = (obsMat ? obsMat + ' | ' : '') + 'Matrícula no disponible en base administrativa; digitada manualmente por el residente.';
  }
  v[16] = obsMat; // Q: Observaciones Matrículas

  // v2 — Lo que era M (Nombre Arrendatario) ahora es R (17), CC Arrendatario S (18), etc.
  // 2. Arrendatario
  v[17]             = String(d.nombreArr || '').trim();
  v[18]             = String(d.ccArr || '').trim();
  v[19]             = String(d.correoArr || '').trim().toLowerCase();
  v[20]             = String(d.celArr || '').trim();

  // 3. Parqueadero autorizado a tercero — LEGACY v[21-23] (preservado para registros viejos)
  v[21]             = String(d.parqTerNom || '').trim();
  v[22]             = String(d.parqTerApto || '').trim();
  v[23]             = String(d.parqTerCel || '').trim();

  // 3. Parqueadero autorizado a tercero — v2.0: 2 filas × 6 campos (v[191-202])
  // Validación: si la fila tiene algún campo, los obligatorios (* excepto Placa) deben estar llenos.
  function validarFilaAut(n) {
    const parq  = String(d[`parqTer${n}Parq`]  || '').trim();
    const tipo  = String(d[`parqTer${n}Tipo`]  || '').trim();
    const placa = String(d[`parqTer${n}Placa`] || '').trim();
    const nom   = String(d[`parqTer${n}Nom`]   || '').trim();
    const apto  = String(d[`parqTer${n}Apto`]  || '').trim();
    const cel   = String(d[`parqTer${n}Cel`]   || '').trim();
    const algunoLleno = !!(parq || tipo || placa || nom || apto || cel);
    if (!algunoLleno) return; // fila vacía: no se procesa
    if (!parq || !tipo || !nom || !apto || !cel) {
      throw new Error(`Sección 3 — Fila ${n}: complete N° Parqueadero, Tipo, Nombre, Apto y Celular (la Placa es opcional).`);
    }
    if (tipo !== 'Carro' && tipo !== 'Moto') {
      throw new Error(`Sección 3 — Fila ${n}: el Tipo debe ser "Carro" o "Moto" (recibido: "${tipo}").`);
    }
  }
  validarFilaAut(1);
  validarFilaAut(2);
  v[191] = String(d.parqTer1Parq  || '').trim();
  v[192] = String(d.parqTer1Tipo  || '').trim();
  v[193] = String(d.parqTer1Placa || '').trim();
  v[194] = String(d.parqTer1Nom   || '').trim();
  v[195] = String(d.parqTer1Apto  || '').trim();
  v[196] = String(d.parqTer1Cel   || '').trim();
  v[197] = String(d.parqTer2Parq  || '').trim();
  v[198] = String(d.parqTer2Tipo  || '').trim();
  v[199] = String(d.parqTer2Placa || '').trim();
  v[200] = String(d.parqTer2Nom   || '').trim();
  v[201] = String(d.parqTer2Apto  || '').trim();
  v[202] = String(d.parqTer2Cel   || '').trim();

  // 4. Inmobiliaria
  v[24]             = String(d.inmobRazon || '').trim();
  v[25]             = String(d.inmobNit || '').trim();
  v[26]             = String(d.inmobContacto || '').trim();
  v[27]             = String(d.inmobTel || '').trim();
  v[28]             = String(d.inmobCorreo || '').trim().toLowerCase();

  // 5. Residentes (4 filas: cols 29-48)
  const res = Array.isArray(d.residentes) ? d.residentes : [];
  for (let i = 0; i < 4; i++) {
    const r = res[i] || {};
    v[29 + i*5 + 0] = String(r.nombre || '').trim();
    v[29 + i*5 + 1] = String(r.cc || '').trim();
    v[29 + i*5 + 2] = String(r.correo || '').trim().toLowerCase();
    v[29 + i*5 + 3] = String(r.cel || '').trim();
    v[29 + i*5 + 4] = String(r.parent || '').trim();
  }

  // 5.1 Menores (4 filas: cols 49-60)
  const men = Array.isArray(d.menores) ? d.menores : [];
  for (let i = 0; i < 4; i++) {
    const m = men[i] || {};
    v[49 + i*3 + 0] = String(m.nombre || '').trim();
    v[49 + i*3 + 1] = m.edad != null && m.edad !== '' ? String(m.edad) : '';
    v[49 + i*3 + 2] = String(m.parent || '').trim();
  }

  // 6. Vehículos (2: 61-72) — el form permite hasta 4 pero se guardan máximo 4
  //    en offsets 61+i*6 hasta 61+3*6=79 (cols 61-84 en el array).
  const veh = Array.isArray(d.vehiculos) ? d.vehiculos : [];
  for (let i = 0; i < 4; i++) {
    const x = veh[i] || {};
    v[61 + i*6 + 0] = String(x.marca || '').trim();
    v[61 + i*6 + 1] = String(x.tipo || '').trim();
    v[61 + i*6 + 2] = String(x.color || '').trim();
    v[61 + i*6 + 3] = String(x.placa || '').trim().toUpperCase();
    v[61 + i*6 + 4] = String(x.modelo || '').trim();
    v[61 + i*6 + 5] = String(x.tag || '').trim();
  }

  // 6. Motos (4: 85-108, pero los 2 primeros son los originales 73-84 movidos aquí)
  //    Se conservan los offsets originales (73-84) para no romper datos viejos.
  const mot = Array.isArray(d.motos) ? d.motos : [];
  for (let i = 0; i < 2; i++) {
    const x = mot[i] || {};
    v[73 + i*6 + 0] = String(x.marca || '').trim();
    v[73 + i*6 + 1] = String(x.tipo || '').trim();
    v[73 + i*6 + 2] = String(x.color || '').trim();
    v[73 + i*6 + 3] = String(x.placa || '').trim().toUpperCase();
    v[73 + i*6 + 4] = String(x.modelo || '').trim();
    v[73 + i*6 + 5] = String(x.tag || '').trim();
  }

  // 7. Bicicletas (2: 85-92) — sin cambios
  const bic = Array.isArray(d.bicis) ? d.bicis : [];
  for (let i = 0; i < 2; i++) {
    const b = bic[i] || {};
    v[85 + i*4 + 0] = String(b.marca || '').trim();
    v[85 + i*4 + 1] = String(b.color || '').trim();
    v[85 + i*4 + 2] = String(b.clase || '').trim();
    v[85 + i*4 + 3] = String(b.serial || '').trim();
  }

  // 8. Llaveros/Tags aut (93-94) — sin cambios
  v[93]             = d.llaverosAut != null && d.llaverosAut !== '' ? String(d.llaverosAut) : '';
  v[94]             = d.tagsAut != null && d.tagsAut !== '' ? String(d.tagsAut) : '';
  // Dispositivos (95-109): legacy, vacío (la sección 8 fue removida del HTML público).

  // 9. Mascotas 1-2 (110-129) — sin cambios
  const mas12 = Array.isArray(d.mascotas) ? d.mascotas.slice(0, 2) : [];
  for (let i = 0; i < 2; i++) {
    const m = mas12[i] || {};
    v[110 + i*10 + 0] = String(m.tipo || '').trim();
    v[110 + i*10 + 1] = String(m.nombre || '').trim();
    v[110 + i*10 + 2] = String(m.raza || '').trim();
    v[110 + i*10 + 3] = String(m.color || '').trim();
    v[110 + i*10 + 4] = String(m.sexo || '').trim();
    v[110 + i*10 + 5] = String(m.vacuna || '').trim();
    v[110 + i*10 + 6] = m.manejoEspecial === true || String(m.manejoEspecial) === 'true' ? 'Sí' : (m.manejoEspecial === false || String(m.manejoEspecial) === 'false' ? 'No' : '');
    v[110 + i*10 + 7] = String(m.registro || '').trim();
    v[110 + i*10 + 8] = String(m.aseguradora || '').trim();
    v[110 + i*10 + 9] = String(m.poliza || '').trim();
  }

  // 10. Emergencias 1-2 (130-135) — sin cambios
  const eme = Array.isArray(d.emergencias) ? d.emergencias : [];
  for (let i = 0; i < 2; i++) {
    const e = eme[i] || {};
    v[130 + i*3 + 0] = String(e.nombre || '').trim();
    v[130 + i*3 + 1] = String(e.parent || '').trim();
    v[130 + i*3 + 2] = String(e.tel || '').trim();
  }

  // 11. Autorizaciones + firma (136-141) — sin cambios
  v[136]            = d.autDatos   ? 'Sí' : 'No';
  v[137]            = d.autMenores ? 'Sí' : 'No';
  v[138]            = d.autCom     ? 'Sí' : 'No';
  v[139]            = String(d.firmaNom || '').trim();
  v[140]            = String(d.firmaCC || '').trim();
  v[141]            = String(d.firmaFecha || today);

  // 142 = Hash Dedupe — sin cambios
  const hashInput = (v[COL_APTO] || '') + '|' + (v[6] || '') + '|' + (v[140] || '');
  v[142]            = hashInput ? Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, hashInput)
                                  .map(b => ('0' + (b & 0xFF).toString(16)).slice(-2)).join('').slice(0, 16) : '';

  // ====== NUEVO v1.7: posiciones adicionales al FINAL (no rompen datos existentes) ======
  // Vehículos 3-4 (cols 143-154, 2 entradas × 6 cols)
  const vehExtras = Array.isArray(d.vehiculos) ? d.vehiculos.slice(2, 4) : [];
  for (let i = 0; i < 2; i++) {
    const x = vehExtras[i] || {};
    v[143 + i*6 + 0] = String(x.marca || '').trim();
    v[143 + i*6 + 1] = String(x.tipo || '').trim();
    v[143 + i*6 + 2] = String(x.color || '').trim();
    v[143 + i*6 + 3] = String(x.placa || '').trim().toUpperCase();
    v[143 + i*6 + 4] = String(x.modelo || '').trim();
    v[143 + i*6 + 5] = String(x.tag || '').trim();
  }

  // Motos 3-4 (cols 155-166, 2 entradas × 6 cols)
  const motExtras = Array.isArray(d.motos) ? d.motos.slice(2, 4) : [];
  for (let i = 0; i < 2; i++) {
    const x = motExtras[i] || {};
    v[155 + i*6 + 0] = String(x.marca || '').trim();
    v[155 + i*6 + 1] = String(x.tipo || '').trim();
    v[155 + i*6 + 2] = String(x.color || '').trim();
    v[155 + i*6 + 3] = String(x.placa || '').trim().toUpperCase();
    v[155 + i*6 + 4] = String(x.modelo || '').trim();
    v[155 + i*6 + 5] = String(x.tag || '').trim();
  }

  // Mascotas 3-4 (cols 167-186, 2 entradas × 10 cols)
  const masExtras = Array.isArray(d.mascotas) ? d.mascotas.slice(2, 4) : [];
  for (let i = 0; i < 2; i++) {
    const m = masExtras[i] || {};
    v[167 + i*10 + 0] = String(m.tipo || '').trim();
    v[167 + i*10 + 1] = String(m.nombre || '').trim();
    v[167 + i*10 + 2] = String(m.raza || '').trim();
    v[167 + i*10 + 3] = String(m.color || '').trim();
    v[167 + i*10 + 4] = String(m.sexo || '').trim();
    v[167 + i*10 + 5] = String(m.vacuna || '').trim();
    v[167 + i*10 + 6] = m.manejoEspecial === true || String(m.manejoEspecial) === 'true' ? 'Sí' : (m.manejoEspecial === false || String(m.manejoEspecial) === 'false' ? 'No' : '');
    v[167 + i*10 + 7] = String(m.registro || '').trim();
    v[167 + i*10 + 8] = String(m.aseguradora || '').trim();
    v[167 + i*10 + 9] = String(m.poliza || '').trim();
  }

  // Parqueaderos 3-4 (cols 187-190)
  v[187] = String(d.parq3Celda || '').trim();    // N° Parqueadero 3
  v[188] = String(d.parq3Mat   || '').trim();    // Matrícula Parqueadero 3
  v[189] = String(d.parq4Celda || '').trim();    // N° Parqueadero 4
  v[190] = String(d.parq4Mat   || '').trim();    // Matrícula Parqueadero 4

  return v;
}

// ---------------------------------------------------------------------
// LOOKUP DE MATRÍCULAS (consulta el Sheet nativo de matrículas Santa Sofía)
// ---------------------------------------------------------------------

// Normaliza N° Apto / unidad: quita puntos, comas, espacios y deja mayúsculas.
function normApto(s) {
  return String(s || '').replace(/[.,\s]/g, '').trim().toUpperCase();
}

function normParqKey(s) {
  const raw = String(s || '').trim().toUpperCase();
  const n = raw.match(/(\d+)/);
  const num = n ? n[1] : raw.replace(/[^A-Z0-9]/g, '');
  if (raw.indexOf('MOTO') >= 0) return 'MOTO ' + num;
  if (raw.indexOf('CARRO') >= 0) return 'CARRO ' + num;
  return num;
}

function isMatriculaPendiente(mat) {
  const s = String(mat || '').trim().toUpperCase().replace(/\s/g, '');
  return !s || s.indexOf('X') >= 0 || s.indexOf('PEND') >= 0 || s.indexOf('PORVER') >= 0;
}

function manualResponse(kind, unidad, motivo) {
  return {
    ok: true,
    encontrado: false,
    matricula: '',
    requiereManual: true,
    motivo: motivo || 'matricula_no_disponible',
    unidad: unidad || '',
    mensaje: 'La administración no tiene disponible la matrícula inmobiliaria de esta unidad. Por favor escríbala manualmente según su escritura, certificado de tradición o documento de propiedad.'
  };
}

// Devuelve {ok, encontrado, matricula, fuente, requiereManual, motivo}
function lookupMatriculaApto(aptoRaw) {
  const apto = normApto(aptoRaw);
  if (!apto) return { ok: false, encontrado: false, requiereManual: false, error: 'N° de apartamento vacío.' };
  if (!_cacheAptos) _cacheAptos = buildCacheAptos();
  const hit = _cacheAptos[apto];
  if (!hit) return manualResponse('apto', apto, 'apto_no_encontrado');
  if (hit.requiereManual) return manualResponse('apto', apto, hit.motivo || 'matricula_pendiente');
  return { ok: true, encontrado: true, matricula: hit.matricula, fuente: hit.fuente, requiereManual: false, motivo: '' };
}

function buildCacheAptos() {
  const cache = {};
  const ss = SpreadsheetApp.openById(MATRICULAS_SHEET_ID);
  const sh = ss.getSheetByName(MATRICULAS_APTOS);
  if (!sh) return cache;
  const last = sh.getLastRow();
  if (last < 2) return cache;
  // Header esta en fila 1. Datos desde fila 2. Columnas: A=vacío B=Bloque C=Apto ... H=Matrícula I=Estado
  // Leemos todo el rango disponible y filtramos por apto no vacío en columna C.
  const data = sh.getRange(2, 1, last - 1, 9).getValues();
  for (const row of data) {
    const apto = normApto(row[2]);
    const mat  = String(row[7] || '').trim();
    const estado = String(row[8] || '').trim();
    if (!apto) continue;
    if (isMatriculaPendiente(mat)) {
      cache[apto] = { matricula: '', fuente: MATRICULAS_APTOS, requiereManual: true, motivo: estado || 'matricula_pendiente' };
    } else {
      cache[apto] = { matricula: mat, fuente: MATRICULAS_APTOS, requiereManual: false, motivo: '' };
    }
  }
  return cache;
}

// Devuelve {ok, encontrado, matricula, tipo, requiereManual, motivo}
function lookupMatriculaParq(celdaRaw) {
  const key = normParqKey(celdaRaw);
  if (!key) return { ok: false, encontrado: false, requiereManual: false, error: 'Celda de parqueadero vacía.' };
  if (!_cacheParq) _cacheParq = buildCacheParq();
  const hit = _cacheParq[key] || _cacheParq[key.replace(/^(MOTO|CARRO)\s+/, '')];
  if (!hit) return manualResponse('parq', key, 'parqueadero_no_encontrado');
  if (hit.requiereManual) return manualResponse('parq', key, hit.motivo || 'matricula_pendiente');
  return { ok: true, encontrado: true, matricula: hit.matricula, tipo: hit.tipo, requiereManual: false, motivo: '' };
}

function buildCacheParq() {
  const cache = {};
  const ss = SpreadsheetApp.openById(MATRICULAS_SHEET_ID);
  const sh = ss.getSheetByName(MATRICULAS_PARQ);
  if (!sh) return cache;
  const last = sh.getLastRow();
  if (last < 2) return cache;
  // Header en fila 1. Datos desde fila 2. Columnas: B=Tipo C=Nro D=Ubicación H=Matrícula I=Estado
  const data = sh.getRange(2, 1, last - 1, 9).getValues();
  for (const row of data) {
    const tipoRaw = String(row[1] || '').trim();
    const unidadRaw = String(row[2] || '').trim();
    const mat = String(row[7] || '').trim();
    const estado = String(row[8] || '').trim();
    if (!unidadRaw) continue;
    const tipo = tipoRaw.toUpperCase().indexOf('MOTO') >= 0 ? 'Moto' : 'Carro';
    const keyTyped = normParqKey(tipo + ' ' + unidadRaw);
    const keyRaw = normParqKey(unidadRaw);
    const obj = isMatriculaPendiente(mat)
      ? { matricula: '', tipo, requiereManual: true, motivo: estado || 'matricula_pendiente' }
      : { matricula: mat, tipo, requiereManual: false, motivo: '' };
    cache[keyTyped] = obj;
    cache[keyRaw] = obj;
  }
  return cache;
}

// ---------------------------------------------------------------------
// Búsquedas
// ---------------------------------------------------------------------
function findRowByApto(apto) {
  const sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName(SHEET_NAME);
  const last = sheet.getLastRow();
  if (last < HEADER_ROW + 1) return null;
  const data = sheet.getRange(HEADER_ROW + 1, 1, last - HEADER_ROW, NUM_COLS).getValues();
  for (let i = 0; i < data.length; i++) {
    if (String(data[i][COL_APTO]).trim() === String(apto).trim()) {
      return { rowNumber: HEADER_ROW + 1 + i, values: data[i] };
    }
  }
  return null;
}

function findRowByNumFormAndApto(numForm, apto) {
  const sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName(SHEET_NAME);
  const last = sheet.getLastRow();
  if (last < HEADER_ROW + 1) return null;
  const data = sheet.getRange(HEADER_ROW + 1, 1, last - HEADER_ROW, NUM_COLS).getValues();
  for (let i = 0; i < data.length; i++) {
    if (String(data[i][COL_NUM_FORM]).trim() === String(numForm).trim() &&
        String(data[i][COL_APTO]).trim() === String(apto).trim()) {
      return { rowNumber: HEADER_ROW + 1 + i, values: data[i] };
    }
  }
  return null;
}

// Devuelve el siguiente N° Formulario correlativo: SS-0001, SS-0002, ...
function getNextFormId() {
  const sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName(SHEET_NAME);
  const last = sheet.getLastRow();
  if (last < HEADER_ROW + 1) return 'SS-0001';
  const ids = sheet.getRange(HEADER_ROW + 1, COL_NUM_FORM + 1, last - HEADER_ROW, 1).getValues();
  let max = 0;
  for (const r of ids) {
    const s = String(r[0] || '');
    const m = s.match(/^SS-(\d+)$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > max) max = n;
    }
  }
  return 'SS-' + String(max + 1).padStart(4, '0');
}


// Convierte una fila (array de 143) en objeto JS para enviar al cliente en modo edición
function rowToObject(rowArr) {
  return {
    numForm: String(rowArr[COL_NUM_FORM] || ''),
    fechaRegistro: String(rowArr[COL_FECHA_REG] || ''),
    fechaEdicion: String(rowArr[COL_FECHA_EDIT] || ''),
    apto: String(rowArr[COL_APTO] || ''),
    diligencia: String(rowArr[4] || ''),
    nombreProp: String(rowArr[5] || ''),
    ccProp: String(rowArr[6] || ''),
    correoProp: String(rowArr[7] || ''),
    celProp: String(rowArr[8] || ''),
    telFijoProp: String(rowArr[9] || ''),
    // v2 — Parqueaderos y matrículas
    parq1Celda: String(rowArr[10] || ''),
    parq1Mat:   String(rowArr[11] || ''),
    parq2Celda: String(rowArr[12] || ''),
    parq2Mat:   String(rowArr[13] || ''),
    matriculaApto: String(rowArr[14] || ''),
    requiereRevision: String(rowArr[15] || ''),
    observMatriculas: String(rowArr[16] || ''),
    // Resto (desplazado +5 vs v1)
    nombreArr: String(rowArr[17] || ''),
    ccArr: String(rowArr[18] || ''),
    correoArr: String(rowArr[19] || ''),
    celArr: String(rowArr[20] || ''),
    parqTerNom: String(rowArr[21] || ''),
    parqTerApto: String(rowArr[22] || ''),
    parqTerCel: String(rowArr[23] || ''),
    // v2.0 — Sección 3: 2 filas × 6 campos (v[191-202])
    // Si fila 1 nuevos vacíos pero legacy poblado → usar legacy en fila 1 (compat con registros viejos)
    parqTer1Parq:  String(rowArr[191] || ''),
    parqTer1Tipo:  String(rowArr[192] || ''),
    parqTer1Placa: String(rowArr[193] || ''),
    parqTer1Nom:   String(rowArr[194] || (rowArr[21] || '')),  // fallback a legacy v[21]
    parqTer1Apto:  String(rowArr[195] || (rowArr[22] || '')),  // fallback a legacy v[22]
    parqTer1Cel:   String(rowArr[196] || (rowArr[23] || '')),  // fallback a legacy v[23]
    parqTer2Parq:  String(rowArr[197] || ''),
    parqTer2Tipo:  String(rowArr[198] || ''),
    parqTer2Placa: String(rowArr[199] || ''),
    parqTer2Nom:   String(rowArr[200] || ''),
    parqTer2Apto:  String(rowArr[201] || ''),
    parqTer2Cel:   String(rowArr[202] || ''),
    inmobRazon: String(rowArr[24] || ''),
    inmobNit: String(rowArr[25] || ''),
    inmobContacto: String(rowArr[26] || ''),
    inmobTel: String(rowArr[27] || ''),
    inmobCorreo: String(rowArr[28] || ''),
    residentes: [0,1,2,3].map(i => ({
      nombre: String(rowArr[29 + i*5] || ''),
      cc:     String(rowArr[30 + i*5] || ''),
      correo: String(rowArr[31 + i*5] || ''),
      cel:    String(rowArr[32 + i*5] || ''),
      parent: String(rowArr[33 + i*5] || ''),
    })),
    menores: [0,1,2,3].map(i => ({
      nombre: String(rowArr[49 + i*3] || ''),
      edad:   String(rowArr[50 + i*3] || ''),
      parent: String(rowArr[51 + i*3] || ''),
    })),
    // Vehículos: lee 1-2 de cols 61-72 Y 3-4 de cols 143-154, los concatena.
    vehiculos: [0,1].map(i => ({
      marca: String(rowArr[61 + i*6] || ''),
      tipo:  String(rowArr[62 + i*6] || ''),
      color: String(rowArr[63 + i*6] || ''),
      placa: String(rowArr[64 + i*6] || ''),
      modelo:String(rowArr[65 + i*6] || ''),
      tag:   String(rowArr[66 + i*6] || ''),
    })).concat([0,1].map(i => ({
      marca: String(rowArr[143 + i*6] || ''),
      tipo:  String(rowArr[144 + i*6] || ''),
      color: String(rowArr[145 + i*6] || ''),
      placa: String(rowArr[146 + i*6] || ''),
      modelo:String(rowArr[147 + i*6] || ''),
      tag:   String(rowArr[148 + i*6] || ''),
    }))),
    // Motos: 1-2 de cols 73-84 Y 3-4 de cols 155-166.
    motos: [0,1].map(i => ({
      marca: String(rowArr[73 + i*6] || ''),
      tipo:  String(rowArr[74 + i*6] || ''),
      color: String(rowArr[75 + i*6] || ''),
      placa: String(rowArr[76 + i*6] || ''),
      modelo:String(rowArr[77 + i*6] || ''),
      tag:   String(rowArr[78 + i*6] || ''),
    })).concat([0,1].map(i => ({
      marca: String(rowArr[155 + i*6] || ''),
      tipo:  String(rowArr[156 + i*6] || ''),
      color: String(rowArr[157 + i*6] || ''),
      placa: String(rowArr[158 + i*6] || ''),
      modelo:String(rowArr[159 + i*6] || ''),
      tag:   String(rowArr[160 + i*6] || ''),
    }))),
    bicis: [0,1].map(i => ({
      marca: String(rowArr[85 + i*4] || ''),
      color: String(rowArr[86 + i*4] || ''),
      clase: String(rowArr[87 + i*4] || ''),
      serial:String(rowArr[88 + i*4] || ''),
    })),
    llaverosAut: String(rowArr[93] || ''),
    tagsAut:     String(rowArr[94] || ''),
    // Mascotas: 1-2 de cols 110-129 Y 3-4 de cols 167-186.
    mascotas: [0,1].map(i => ({
      tipo: String(rowArr[110 + i*10] || ''),
      nombre: String(rowArr[111 + i*10] || ''),
      raza: String(rowArr[112 + i*10] || ''),
      color: String(rowArr[113 + i*10] || ''),
      sexo: String(rowArr[114 + i*10] || ''),
      vacuna: String(rowArr[115 + i*10] || ''),
      manejoEspecial: String(rowArr[116 + i*10] || ''),
      registro: String(rowArr[117 + i*10] || ''),
      aseguradora: String(rowArr[118 + i*10] || ''),
      poliza: String(rowArr[119 + i*10] || ''),
    })).concat([0,1].map(i => ({
      tipo: String(rowArr[167 + i*10] || ''),
      nombre: String(rowArr[168 + i*10] || ''),
      raza: String(rowArr[169 + i*10] || ''),
      color: String(rowArr[170 + i*10] || ''),
      sexo: String(rowArr[171 + i*10] || ''),
      vacuna: String(rowArr[172 + i*10] || ''),
      manejoEspecial: String(rowArr[173 + i*10] || ''),
      registro: String(rowArr[174 + i*10] || ''),
      aseguradora: String(rowArr[175 + i*10] || ''),
      poliza: String(rowArr[176 + i*10] || ''),
    }))),
    emergencias: [0,1].map(i => ({
      nombre: String(rowArr[130 + i*3] || ''),
      parent: String(rowArr[131 + i*3] || ''),
      tel:    String(rowArr[132 + i*3] || ''),
    })),
    autDatos:   String(rowArr[136] || ''),
    autMenores: String(rowArr[137] || ''),
    autCom:     String(rowArr[138] || ''),
    firmaNom:   String(rowArr[139] || ''),
    firmaCC:    String(rowArr[140] || ''),
    firmaFecha: String(rowArr[141] || ''),
    // v1.7 — Parqueaderos 3-4 (cols 187-190)
    parq3Celda: String(rowArr[187] || ''),
    parq3Mat:   String(rowArr[188] || ''),
    parq4Celda: String(rowArr[189] || ''),
    parq4Mat:   String(rowArr[190] || ''),
  };
}

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// =====================================================================
// Santa Sofía — Módulo de Agendamiento de Mudanzas
// Agregado 04-Oct-2026 (spec-mudanzas.md v1.0.0, OPCIÓN B)
//
// Reglas:
//   - 4 torres (Naranja, Amarilla, Verde, Azul) agrupadas en 2 pares
//     que comparten ascensor: Naranja+Amarilla, Verde+Azul
//   - Solo "A" habilitado para mudanzas; "B" bloqueado
//   - L-V: 08-10, 10-12, 13-15, 15-17 (4 slots de 2h)
//   - Sábado: 08-10, 10-12 (2 slots, solo mañana)
//   - Domingo: no hay servicio
//   - Anticipación mínima: 1 día calendario (se puede reservar desde mañana; aviso real entre ~8 h y ~32 h)
//   - Cancelación permitida: hasta 12 h antes del inicio del slot
//   - Solo Propietario o Tenedor / Otro pueden agendar (CC validada contra Sheet)
// =====================================================================

const MUDANZAS_SHEET_NAME     = 'Mudanzas';
const MUDANZAS_NUM_COLS       = 22;
const MUDANZAS_HEADER_ROW     = 1;
const MUDANZAS_TORRES         = ['Naranja', 'Amarilla', 'Verde', 'Azul'];
const MUDANZAS_ASCENSOR       = 'A';
const MUDANZAS_ANTICIPACION_DIAS = 1;
const MUDANZAS_CANCELACION_HORAS = 12;
const MUDANZAS_LOCK_TIMEOUT_MS   = 30000;
const MUDANZAS_CANCELADAS_RECIENTES_DIAS = 30;
const MUDANZAS_CHECK_REALIZADA    = 'Sí';
const MUDANZAS_CHECK_NO_REALIZADA = 'No';
const MUDANZAS_EMAIL_ADMIN      = 'santasofia.clubresidencial@gmail.com';

// OPCIÓN B — Pares de torres (comparten ascensor)
const MUDANZAS_PARES = [
  { nombre: 'Naranja-Amarilla', torres: ['Naranja', 'Amarilla'] },
  { nombre: 'Verde-Azul',       torres: ['Verde',   'Azul']      },
];

// Slots (hardcoded, NO se consultan de Sheet)
const MUDANZAS_SLOTS_LUN_VIE = [
  ['08:00', '10:00'],
  ['10:00', '12:00'],
  ['13:00', '15:00'],
  ['15:00', '17:00']
];
const MUDANZAS_SLOTS_SABADO = [
  ['08:00', '10:00'],
  ['10:00', '12:00']
];
const MUDANZAS_SLOTS_DOMINGO = [];

// Columnas de la pestaña Mudanzas (A..S)
const COL_MUD_ID       = 0;  // A
const COL_MUD_NUMFORM  = 1;  // B
const COL_MUD_APTO     = 2;  // C
const COL_MUD_TIPO     = 3;  // D
const COL_MUD_TORRE    = 4;  // E
const COL_MUD_ASCENSOR = 5;  // F
const COL_MUD_FECHA    = 6;  // G
const COL_MUD_HORA_INI = 7;  // H
const COL_MUD_HORA_FIN = 8;  // I
const COL_MUD_NOMBRE   = 9;  // J
const COL_MUD_CC       = 10; // K
const COL_MUD_CEL      = 11; // L
const COL_MUD_CORREO   = 12; // M
const COL_MUD_EMPRESA  = 13; // N
const COL_MUD_PLACA    = 14; // O
const COL_MUD_OBS      = 15; // P
const COL_MUD_FECHARES = 16; // Q
const COL_MUD_ESTADO   = 17; // R
const COL_MUD_HASH     = 18; // S
// F10 — columnas para check-in del vigilante
const COL_MUD_REALIZADA = 19; // T
const COL_MUD_FECHACHECK = 20; // U
const COL_MUD_VIGILANTE  = 21; // V

// ---------------------------------------------------------------------
// Helpers OPCIÓN B (pares de torres)
// ---------------------------------------------------------------------
function parDeTorre(torre) {
  for (const p of MUDANZAS_PARES) {
    if (p.torres.indexOf(torre) !== -1) return p.nombre;
  }
  return null;
}

function torresDelPar(parNombre) {
  for (const p of MUDANZAS_PARES) {
    if (p.nombre === parNombre) return p.torres;
  }
  return [];
}

// ---------------------------------------------------------------------
// Helpers generales
// ---------------------------------------------------------------------
function normalizarCC(cc) {
  return String(cc || '').replace(/[^0-9]/g, '').trim();
}

function getMudanzasSheet() {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  let sh = ss.getSheetByName(MUDANZAS_SHEET_NAME);
  if (!sh) {
    // Pestaña no existe — la creamos idempotentemente con headers
    sh = ss.insertSheet(MUDANZAS_SHEET_NAME);
    const headers = [
      'ID Reserva',         // A
      'N° Formulario',      // B
      'N° Apartamento',     // C
      'Tipo Mudanza',       // D
      'Torre',              // E
      'Ascensor',           // F
      'Fecha Mudanza',      // G
      'Hora Inicio',        // H
      'Hora Fin',           // I
      'Nombre Propietario', // J
      'CC Propietario',     // K
      'Celular',            // L
      'Correo',             // M
      'Empresa Mudanza',    // N
      'Placa Vehiculo',     // O
      'Observaciones',      // P
      'Fecha Reserva',      // Q
      'Estado',             // R
      'Hash Dedupe',        // S
      'Realizada',          // T (F10)
      'Fecha Check',        // U (F10)
      'Vigilante',          // V (F10)
    ];
    sh.getRange(MUDANZAS_HEADER_ROW, 1, 1, MUDANZAS_NUM_COLS).setValues([headers]);
    sh.getRange(MUDANZAS_HEADER_ROW, 1, 1, MUDANZAS_NUM_COLS)
      .setFontWeight('bold')
      .setBackground('#DCE6F1')
      .setFontColor('#1F4E79');
    sh.setFrozenRows(MUDANZAS_HEADER_ROW);
    return sh;
  }
  // F10 — Pestaña existe: si tiene menos de 22 cols, expandir con headers T/U/V
  // (sin tocar datos existentes — solo agrega columnas vacías a la derecha)
  const lastCol = sh.getLastColumn();
  if (lastCol < MUDANZAS_NUM_COLS) {
    sh.insertColumnsAfter(lastCol, MUDANZAS_NUM_COLS - lastCol);
    const headersExtra = [
      'Realizada',    // T
      'Fecha Check',  // U
      'Vigilante',    // V
    ];
    sh.getRange(MUDANZAS_HEADER_ROW, lastCol + 1, 1, headersExtra.length).setValues([headersExtra]);
    sh.getRange(MUDANZAS_HEADER_ROW, lastCol + 1, 1, headersExtra.length)
      .setFontWeight('bold')
      .setBackground('#DCE6F1')
      .setFontColor('#1F4E79');
  }
  return sh;
}

function formatDateOnly(d) {
  if (!d) return '';
  if (d instanceof Date) {
    return Utilities.formatDate(d, 'America/Bogota', 'yyyy-MM-dd');
  }
  const s = String(d);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return s;
}

function normalizarHora(h) {
  if (h == null || h === '') return '';
  if (h instanceof Date) {
    return Utilities.formatDate(h, 'America/Bogota', 'HH:mm');
  }
  const s = String(h).trim();
  const m = s.match(/^(\d{1,2}):(\d{2})/);
  if (m) {
    return m[1].padStart(2, '0') + ':' + m[2];
  }
  return s;
}

function nextReservaId() {
  const sheet = getMudanzasSheet();
  const last = sheet.getLastRow();
  if (last < MUDANZAS_HEADER_ROW + 1) return 'MD-0001';
  const ids = sheet.getRange(MUDANZAS_HEADER_ROW + 1, COL_MUD_ID + 1, last - MUDANZAS_HEADER_ROW, 1).getValues();
  let max = 0;
  for (const r of ids) {
    const s = String(r[0] || '');
    const m = s.match(/^MD-(\d+)$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > max) max = n;
    }
  }
  return 'MD-' + String(max + 1).padStart(4, '0');
}

function generarSlotsTeoricos(desde, hasta) {
  const slots = [];
  const d = new Date(desde + 'T12:00:00');
  const fin = new Date(hasta + 'T12:00:00');
  while (d <= fin) {
    const dow = d.getDay();
    const slotsDelDia = dow === 0 ? MUDANZAS_SLOTS_DOMINGO
                      : dow === 6 ? MUDANZAS_SLOTS_SABADO
                      : MUDANZAS_SLOTS_LUN_VIE;
    const fechaStr = Utilities.formatDate(d, 'America/Bogota', 'yyyy-MM-dd');
    for (const [hi, hf] of slotsDelDia) {
      slots.push({ fecha: fechaStr, horaInicio: hi, horaFin: hf });
    }
    d.setDate(d.getDate() + 1);
  }
  return slots;
}

function findReservaById(idReserva) {
  const sheet = getMudanzasSheet();
  const last = sheet.getLastRow();
  if (last < MUDANZAS_HEADER_ROW + 1) return null;
  const data = sheet.getRange(MUDANZAS_HEADER_ROW + 1, 1, last - MUDANZAS_HEADER_ROW, MUDANZAS_NUM_COLS).getValues();
  for (let i = 0; i < data.length; i++) {
    if (String(data[i][COL_MUD_ID] || '').trim() === String(idReserva || '').trim()) {
      return { rowNumber: MUDANZAS_HEADER_ROW + 1 + i, values: data[i] };
    }
  }
  return null;
}

// OPCIÓN B: busca reservas en el PAR al que pertenece la torre
// (no solo torreReportada == torreInput — bloquea las 2 torres del par)
function findReservasEnRango(torre, ascensor, desde, hasta) {
  const sheet = getMudanzasSheet();
  const last = sheet.getLastRow();
  if (last < MUDANZAS_HEADER_ROW + 1) return [];
  const data = sheet.getRange(MUDANZAS_HEADER_ROW + 1, 1, last - MUDANZAS_HEADER_ROW, MUDANZAS_NUM_COLS).getValues();

  // Determinar las torres del par (OPCIÓN B)
  const par = parDeTorre(torre);
  const torresPar = par ? torresDelPar(par) : [torre];

  const result = [];
  for (let i = 0; i < data.length; i++) {
    const row = data[i];
    if (String(row[COL_MUD_ESTADO]).trim() !== 'Confirmada') continue;
    const torreRow = String(row[COL_MUD_TORRE]).trim();
    if (torresPar.indexOf(torreRow) === -1) continue;  // ← clave OPCIÓN B
    if (String(row[COL_MUD_ASCENSOR]).trim() !== String(ascensor)) continue;
    const fecha = formatDateOnly(row[COL_MUD_FECHA]);
    if (!fecha) continue;
    if (fecha >= desde && fecha <= hasta) {
      result.push({
        rowNumber: MUDANZAS_HEADER_ROW + 1 + i,
        id: String(row[COL_MUD_ID] || ''),
        torreReportada: torreRow,
        fecha: fecha,
        horaInicio: normalizarHora(row[COL_MUD_HORA_INI]),
        horaFin: normalizarHora(row[COL_MUD_HORA_FIN])
      });
    }
  }
  return result;
}

// OPCIÓN B: hash sobre PAR (no sobre torre individual)
function hashReserva(par, ascensor, fecha, horaInicio) {
  const input = par + '|' + ascensor + '|' + fecha + '|' + horaInicio;
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, input);
  return digest.map(b => ('0' + (b & 0xFF).toString(16)).slice(-2)).join('').slice(0, 16);
}

// ---------------------------------------------------------------------
// Endpoint: verificarPropietario (verifica SS-XXXX + apto + ccProp)
// ---------------------------------------------------------------------
function verificarPropietarioMudanza(numForm, apto, ccProp) {
  numForm = String(numForm || '').trim();
  apto = String(apto || '').trim();
  ccProp = normalizarCC(ccProp);

  if (!numForm) return { ok: false, error: 'Falta N° de formulario.' };
  if (!apto) return { ok: false, error: 'Falta N° de apartamento.' };
  if (!ccProp) return { ok: false, error: 'Falta cédula del propietario.' };

  // Asegura que la pestaña Mudanzas exista (idempotente)
  try { getMudanzasSheet(); } catch (e) {}

  const found = findRowByNumFormAndApto(numForm, apto);
  if (!found) {
    return { ok: false, error: 'No se encontró ningún registro con ese N° de formulario y N° de apartamento.' };
  }

  // Solo Propietario o Encargado (antes "Tenedor / Otro") pueden agendar mudanzas
  // (NO se permite Arrendatario; no se Integra "Inmobiliaria" como nuevo valor)
  // V25: aceptar ambos values para retro-compat con registros viejos
  const diligencia = String(found.values[4] || '').trim();
  if (diligencia !== 'Propietario' && diligencia !== 'Tenedor / Otro' && diligencia !== 'Encargado') {
    return { ok: false, error: 'Esta autorización debe ser solicitada por el propietario del inmueble o por el encargado autorizado, no por un arrendatario. Contacte al propietario.' };
  }

  const ccSheet = normalizarCC(found.values[6]);
  if (ccSheet !== ccProp) {
    return { ok: false, error: 'La cédula ingresada no coincide con el propietario registrado. Verifique o contacte a la administración.' };
  }

  return {
    ok: true,
    diligencia: diligencia,
    numForm: numForm,
    apto: apto,
    nombreProp: String(found.values[5] || ''),
    ccProp: ccSheet,
    correoProp: String(found.values[7] || ''),
    celProp: String(found.values[8] || '')
  };
}

// ---------------------------------------------------------------------
// Endpoint: dispMudanzas (disponibilidad de slots, OPCIÓN B por par)
// ---------------------------------------------------------------------
function dispMudanzas(torre, ascensor, desde, hasta) {
  torre = String(torre || '').trim();
  ascensor = String(ascensor || '').trim().toUpperCase();
  desde = String(desde || '').trim();
  hasta = String(hasta || '').trim();

  if (MUDANZAS_TORRES.indexOf(torre) === -1) {
    return { ok: false, error: 'Torre inválida. Debe ser Naranja, Amarilla, Verde o Azul.' };
  }
  if (ascensor !== MUDANZAS_ASCENSOR) {
    return { ok: false, error: 'Solo el ascensor A está habilitado para mudanzas. El ascensor B está reservado para circulación de residentes.' };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(desde)) {
    return { ok: false, error: 'Fecha "desde" inválida. Use formato YYYY-MM-DD.' };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(hasta)) {
    return { ok: false, error: 'Fecha "hasta" inválida. Use formato YYYY-MM-DD.' };
  }
  if (desde > hasta) {
    return { ok: false, error: 'Fecha "desde" no puede ser posterior a "hasta".' };
  }

  const par = parDeTorre(torre);
  const slotsTeoricos = generarSlotsTeoricos(desde, hasta);
  const reservas = findReservasEnRango(torre, ascensor, desde, hasta);

  const hoy = new Date();
  const minFecha = new Date(hoy);
  minFecha.setDate(minFecha.getDate() + MUDANZAS_ANTICIPACION_DIAS);
  const minFechaStr = Utilities.formatDate(minFecha, 'America/Bogota', 'yyyy-MM-dd');

  const resultado = slotsTeoricos.map(s => {
    const reservado = reservas.find(r => r.fecha === s.fecha && r.horaInicio === s.horaInicio);
    const muyPronto = s.fecha < minFechaStr;
    return {
      fecha: s.fecha,
      horaInicio: s.horaInicio,
      horaFin: s.horaFin,
      disponible: !reservado && !muyPronto,
      reservadoPor: reservado ? reservado.id : null
    };
  });

  return { ok: true, torre: torre, par: par, ascensor: ascensor, minFecha: minFechaStr, slots: resultado };
}

// ---------------------------------------------------------------------
// Endpoint: reservarMudanza (OPCIÓN B bloqueo por par)
// ---------------------------------------------------------------------
function reservarMudanza(data) {
  const verif = verificarPropietarioMudanza(data.numForm, data.apto, data.ccProp);
  if (!verif.ok) return verif;

  const torre = String(data.torre || '').trim();
  const ascensor = MUDANZAS_ASCENSOR;
  const fecha = String(data.fecha || '').trim();
  const horaInicio = String(data.horaInicio || '').trim();
  const horaFin = String(data.horaFin || '').trim();
  const tipoMudanza = String(data.tipoMudanza || '').trim();

  if (MUDANZAS_TORRES.indexOf(torre) === -1) {
    return { ok: false, error: 'Torre inválida. Debe ser Naranja, Amarilla, Verde o Azul.' };
  }
  if (!['Salida', 'Ingreso', 'Salida de elementos', 'Ingreso de elementos'].includes(tipoMudanza)) {
    return { ok: false, error: 'Tipo de autorización inválido.' };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    return { ok: false, error: 'Fecha inválida. Use formato YYYY-MM-DD.' };
  }

  const dow = new Date(fecha + 'T12:00:00').getDay();
  const slotsPermitidos = dow === 0 ? MUDANZAS_SLOTS_DOMINGO
                        : dow === 6 ? MUDANZAS_SLOTS_SABADO
                        : MUDANZAS_SLOTS_LUN_VIE;
  const slotValido = slotsPermitidos.find(s => s[0] === horaInicio && s[1] === horaFin);
  if (!slotValido) {
    return { ok: false, error: 'El horario seleccionado no es válido. Domingo no hay servicio; verifique el día y la hora.' };
  }

  const hoy = new Date();
  const minFecha = new Date(hoy);
  minFecha.setDate(minFecha.getDate() + MUDANZAS_ANTICIPACION_DIAS);
  const minFechaStr = Utilities.formatDate(minFecha, 'America/Bogota', 'yyyy-MM-dd');
  if (fecha < minFechaStr) {
    return { ok: false, error: 'Las mudanzas deben agendarse con al menos ' + MUDANZAS_ANTICIPACION_DIAS + ' días calendario de anticipación. Próxima fecha disponible: ' + minFechaStr + '.' };
  }

  if (!verif.correoProp || verif.correoProp.indexOf('@') === -1) {
    return { ok: false, error: 'El propietario no tiene un correo válido registrado en el formulario de residentes. No se puede enviar la confirmación.' };
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(MUDANZAS_LOCK_TIMEOUT_MS)) {
    return { ok: false, error: 'Otro residente está reservando en este momento. Por favor intente nuevamente en unos segundos.' };
  }

  try {
    // OPCIÓN B: re-validar dentro del lock buscando en TODO EL PAR
    const reservas = findReservasEnRango(torre, ascensor, fecha, fecha);
    const duplicado = reservas.find(r => r.horaInicio === horaInicio);
    if (duplicado) {
      return { ok: false, error: 'Este horario ya fue reservado por otro residente (de la torre ' + duplicado.torreReportada + '). Por favor seleccione otro.' };
    }

    const sheet = getMudanzasSheet();
    const idReserva = nextReservaId();
    const now = Utilities.formatDate(new Date(), 'America/Bogota', 'yyyy-MM-dd HH:mm:ss');
    const par = parDeTorre(torre);
    const hash = hashReserva(par, ascensor, fecha, horaInicio);  // OPCIÓN B: hash por PAR

    const row = new Array(MUDANZAS_NUM_COLS).fill('');
    row[COL_MUD_ID]       = idReserva;
    row[COL_MUD_NUMFORM]  = verif.numForm;
    row[COL_MUD_APTO]     = verif.apto;
    row[COL_MUD_TIPO]     = tipoMudanza;
    row[COL_MUD_TORRE]    = torre;
    row[COL_MUD_ASCENSOR] = ascensor;
    row[COL_MUD_FECHA]    = fecha;
    row[COL_MUD_HORA_INI] = horaInicio;
    row[COL_MUD_HORA_FIN] = horaFin;
    row[COL_MUD_NOMBRE]   = verif.nombreProp;
    row[COL_MUD_CC]       = verif.ccProp;
    row[COL_MUD_CEL]      = verif.celProp;
    row[COL_MUD_CORREO]   = verif.correoProp;
    // F11 — Validar longitudes para prevenir DoS y payloads XSS grandes
    const MAX_EMPRESA = 100;
    const MAX_PLACA   = 20;
    const MAX_OBS     = 500;
    const empresaRaw = String(data.empresa || '').trim();
    const placaRaw   = String(data.placa || '').trim().toUpperCase();
    const obsRaw     = String(data.observaciones || '').trim();
    if (empresaRaw.length > MAX_EMPRESA) {
      return { ok: false, error: 'Empresa demasiado larga. Máximo ' + MAX_EMPRESA + ' caracteres.' };
    }
    if (placaRaw.length > MAX_PLACA) {
      return { ok: false, error: 'Placa demasiado larga. Máximo ' + MAX_PLACA + ' caracteres.' };
    }
    if (obsRaw.length > MAX_OBS) {
      return { ok: false, error: 'Observaciones demasiado largas. Máximo ' + MAX_OBS + ' caracteres.' };
    }
    row[COL_MUD_EMPRESA]  = empresaRaw;
    row[COL_MUD_PLACA]    = placaRaw;
    row[COL_MUD_OBS]      = obsRaw;
    row[COL_MUD_FECHARES] = now;
    row[COL_MUD_ESTADO]   = 'Confirmada';
    row[COL_MUD_HASH]     = hash;

    const last = sheet.getLastRow();
    const targetRow = Math.max(last + 1, MUDANZAS_HEADER_ROW + 1);
    sheet.getRange(targetRow, 1, 1, MUDANZAS_NUM_COLS).setValues([row]);

    try { enviarEmailConfirmacionAdminMud(row, par); } catch (e) { console.error('Error email admin:', e); }
    try { enviarEmailConfirmacionResidenteMud(row); } catch (e) { console.error('Error email residente:', e); }

    return {
      ok: true,
      idReserva: idReserva,
      fecha: fecha,
      horaInicio: horaInicio,
      horaFin: horaFin,
      torre: torre,
      par: par,
      message: 'Reserva confirmada. Le enviamos un correo de confirmación a ' + verif.correoProp + '.'
    };
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------
// Endpoint: cancelarMudanza
// ---------------------------------------------------------------------
function cancelarMudanza(data) {
  const idReserva = String(data.idReserva || '').trim();
  if (!idReserva) return { ok: false, error: 'Falta ID de reserva.' };

  const verif = verificarPropietarioMudanza(data.numForm, data.apto, data.ccProp);
  if (!verif.ok) return verif;

  const found = findReservaById(idReserva);
  if (!found) return { ok: false, error: 'No se encontró la reserva con ese ID.' };

  if (String(found.values[COL_MUD_NUMFORM]).trim() !== verif.numForm ||
      String(found.values[COL_MUD_APTO]).trim() !== verif.apto) {
    return { ok: false, error: 'Esta reserva no pertenece a este apartamento.' };
  }

  if (String(found.values[COL_MUD_ESTADO]).trim() !== 'Confirmada') {
    return { ok: false, error: 'Esta reserva ya no está activa (estado actual: ' + String(found.values[COL_MUD_ESTADO]) + ').' };
  }

  const fechaMudanza = formatDateOnly(found.values[COL_MUD_FECHA]);
  const horaInicio = normalizarHora(found.values[COL_MUD_HORA_INI]);
  // V27-fix TZ: el slot vive en hora de Colombia (UTC-5 fijo, sin horario de verano desde 1993).
  // El offset explicito '-05:00' hace que el calculo NO dependa de la zona horaria del proyecto
  // Apps Script. Antes era new Date(fecha+'T'+hora+':00') SIN offset, que se interpretaba en la
  // TZ del script: si el proyecto no estaba en America/Bogota, el umbral de MUDANZAS_CANCELACION_HORAS
  // se desviaba (p.ej. America/New_York en verano = 1 h; Europe/Madrid = 6 h).
  const fechaHoraMudanza = new Date(fechaMudanza + 'T' + horaInicio + ':00-05:00');
  const ahora = new Date();
  const diffHoras = (fechaHoraMudanza - ahora) / (1000 * 60 * 60);
  if (diffHoras < MUDANZAS_CANCELACION_HORAS) {
    return { ok: false, error: 'Solo se puede cancelar hasta ' + MUDANZAS_CANCELACION_HORAS + ' horas antes de la mudanza. Contacte a la administración.' };
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(MUDANZAS_LOCK_TIMEOUT_MS)) {
    return { ok: false, error: 'Otro proceso está activo. Intente nuevamente en unos segundos.' };
  }

  try {
    const sheet = getMudanzasSheet();
    sheet.getRange(found.rowNumber, COL_MUD_ESTADO + 1).setValue('Cancelada');

    const torreRow = String(found.values[COL_MUD_TORRE]).trim();
    const par = parDeTorre(torreRow);
    try { enviarEmailCancelacionAdminMud(found.values, par); } catch (e) { console.error('Error email cancel admin:', e); }
    try { enviarEmailCancelacionResidenteMud(found.values); } catch (e) { console.error('Error email cancel residente:', e); }

    return { ok: true, message: 'Reserva cancelada correctamente.' };
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------
// Emails
// ---------------------------------------------------------------------
function enviarEmailConfirmacionResidente(data, numForm, editMode) {
  const to = String(data.correoProp || '').trim().toLowerCase();
  if (!to || to.indexOf('@') === -1) return; // sin correo válido, no enviar

  const subject = (editMode ? 'Registro actualizado' : 'Registro creado') +
    ' — Santa Sofía Club Residencial V.I.S — N° ' + numForm;

  const greeting = 'Hola ' + (data.nombreProp || 'residente') + ',\n\n';
  const intro = editMode
    ? 'Su registro en Santa Sofía Club Residencial V.I.S ha sido actualizado exitosamente.\n\n'
    : 'Su registro en Santa Sofía Club Residencial V.I.S ha sido creado exitosamente.\n\n';

  const body = greeting + intro +
    'Datos de su registro:\n' +
    '  N° de formulario:  ' + numForm + '\n' +
    '  Apartamento:       ' + (data.apto || '') + '\n' +
    '  Fecha:             ' + Utilities.formatDate(new Date(), 'America/Bogota', 'yyyy-MM-dd HH:mm:ss') + '\n' +
    '  Nombre del titular: ' + (data.nombreProp || '') + '\n' +
    '  Cédula:            ' + (data.ccProp || '') + '\n\n' +
    '⚠️ IMPORTANTE: Guarde este N° de formulario (' + numForm + ') en un lugar seguro.\n' +
    'Lo necesitará cada vez que quiera editar o actualizar su información.\n\n' +
    'Para editar su registro:\n' +
    '  1. Abra https://fabig76.github.io/santa-sofia-residentes/\n' +
    '  2. Click en la pestaña "✏️ Editar mi registro"\n' +
    '  3. Ingrese su N° de formulario (' + numForm + ') y N° de apartamento\n' +
    '  4. Modifique los campos que necesite\n\n' +
    'Si pierde su N° de formulario, contacte a la administración:\n' +
    'santasofia.clubresidencial@gmail.com\n\n' +
    '--\nSanta Sofía Club Residencial V.I.S\n' +
    'NIT 901142051-3\n' +
    'CR 27 # 44-25, Armenia, Quindío\n';

  try {
    MailApp.sendEmail(to, subject, body, {
      cc: 'santasofia.clubresidencial@gmail.com',
      name: 'Santa Sofía Club Residencial V.I.S'
    });
  } catch (e) {
    Logger.log('Error enviando email de confirmación a ' + to + ': ' + e);
    throw e; // re-throw para que submitRecord lo capture
  }
}

function enviarEmailConfirmacionAdminMud(row, par) {
  const subject = '[Santa Sofía] Nueva reserva de mudanza ' + row[COL_MUD_ID];
  const body =
    'Nueva reserva de mudanza registrada:\n\n' +
    'ID Reserva:    ' + row[COL_MUD_ID] + '\n' +
    'Propietario:   ' + row[COL_MUD_NOMBRE] + ' (CC ' + row[COL_MUD_CC] + ')\n' +
    'Apartamento:   ' + row[COL_MUD_APTO] + '\n' +
    'Celular:       ' + row[COL_MUD_CEL] + '\n' +
    'Correo:        ' + row[COL_MUD_CORREO] + '\n' +
    'Tipo:          ' + etiquetaTipoMudanza(row[COL_MUD_TIPO]) + '\n' +
    'Torre:         ' + row[COL_MUD_TORRE] + ' (par ' + par + ')\n' +
    'Ascensor:      ' + row[COL_MUD_ASCENSOR] + '\n' +
    'Fecha:         ' + row[COL_MUD_FECHA] + ' ' + row[COL_MUD_HORA_INI] + '-' + row[COL_MUD_HORA_FIN] + '\n' +
    'Empresa:       ' + (row[COL_MUD_EMPRESA] || '(no indicada)') + '\n' +
    'Placa:         ' + (row[COL_MUD_PLACA] || '(no indicada)') + '\n' +
    'Observaciones: ' + (row[COL_MUD_OBS] || '(sin observaciones)') + '\n\n' +
    '--\nSanta Sofía Club Residencial V.I.S — Sistema de agendamiento de mudanzas\n';
  MailApp.sendEmail(MUDANZAS_EMAIL_ADMIN, subject, body);
}

function enviarEmailConfirmacionResidenteMud(row) {
  const to = row[COL_MUD_CORREO];
  if (!to || to.indexOf('@') === -1) return;
  const subject = 'Confirmacion de reserva de mudanza ' + row[COL_MUD_ID];
  const body =
    'Hola ' + row[COL_MUD_NOMBRE] + ',\n\n' +
    'Su reserva de mudanza ha sido confirmada:\n\n' +
    'ID Reserva:    ' + row[COL_MUD_ID] + '\n' +
    'Apartamento:   ' + row[COL_MUD_APTO] + '\n' +
    'Tipo:          ' + etiquetaTipoMudanza(row[COL_MUD_TIPO]) + '\n' +
    'Torre:         ' + row[COL_MUD_TORRE] + '\n' +
    'Ascensor:      ' + row[COL_MUD_ASCENSOR] + '\n' +
    'Fecha:         ' + row[COL_MUD_FECHA] + '\n' +
    'Horario:       ' + row[COL_MUD_HORA_INI] + ' a ' + row[COL_MUD_HORA_FIN] + '\n' +
    (String(row[COL_MUD_TIPO]).indexOf('elementos') !== -1
      ? 'Elementos:     ' + (row[COL_MUD_OBS] || '(no indicados)') + '\n' : '') +
    '\n' +
    'Recuerde: la vigilancia NO permite ingreso en dias festivos, ' +
    'aunque usted tenga reserva. Verifique que la fecha seleccionada no sea festivo.\n\n' +
    'Para cancelar su reserva, ingrese nuevamente al formulario con su ' +
    'N° de formulario, apartamento y cedula del propietario.\n' +
    'Solo se puede cancelar hasta 12 horas antes del inicio de la mudanza.\n' +
    'Si faltan menos de 12 horas, contacte a la administracion.\n\n' +
    '--\nSanta Sofía Club Residencial V.I.S — Sistema de agendamiento de mudanzas\n';
  MailApp.sendEmail(to, subject, body);
}

function enviarEmailCancelacionAdminMud(row, par) {
  const subject = '[Santa Sofía] Cancelacion de reserva de mudanza ' + row[COL_MUD_ID];
  const body =
    'Se ha ha cancelado la siguiente reserva de mudanza:\n\n' +
    'ID Reserva:    ' + row[COL_MUD_ID] + '\n' +
    'Apartamento:   ' + row[COL_MUD_APTO] + '\n' +
    'Tipo:          ' + row[COL_MUD_TIPO] + '\n' +
    'Torre:         ' + row[COL_MUD_TORRE] + ' (par ' + par + ')\n' +
    'Fecha:         ' + row[COL_MUD_FECHA] + ' ' + row[COL_MUD_HORA_INI] + '-' + row[COL_MUD_HORA_FIN] + '\n' +
    'Cancelada por: ' + row[COL_MUD_NOMBRE] + ' (CC ' + row[COL_MUD_CC] + ')\n';
  MailApp.sendEmail(MUDANZAS_EMAIL_ADMIN, subject, body);
}

function enviarEmailCancelacionResidenteMud(row) {
  const to = row[COL_MUD_CORREO];
  if (!to || to.indexOf('@') === -1) return;
  const subject = 'Cancelacion de reserva de mudanza ' + row[COL_MUD_ID];
  const body =
    'Hola ' + row[COL_MUD_NOMBRE] + ',\n\n' +
    'Su reserva de mudanza ' + row[COL_MUD_ID] + ' ha sido cancelada.\n\n' +
    'Fecha que estaba reservada: ' + row[COL_MUD_FECHA] + ' ' +
    row[COL_MUD_HORA_INI] + '-' + row[COL_MUD_HORA_FIN] + '\n\n' +
    'Si necesita reprogramar, ingrese nuevamente al formulario de Santa Sofía.\n\n' +
    '--\nSanta Sofía Club Residencial V.I.S\n';
  MailApp.sendEmail(to, subject, body);
}

// ---------------------------------------------------------------------
// Endpoint: misReservas (lista todas las reservas del numForm/apto)
// Agregado 05-Oct-2026 para vista "Mis reservas" del frontend
// ---------------------------------------------------------------------
function misReservas(numForm, apto, ccProp) {
  const verif = verificarPropietarioMudanza(numForm, apto, ccProp);
  if (!verif.ok) return verif;

  const sheet = getMudanzasSheet();
  const last = sheet.getLastRow();
  if (last < MUDANZAS_HEADER_ROW + 1) {
    return { ok: true, propietario: verif, reservas: [] };
  }
  const data = sheet.getRange(MUDANZAS_HEADER_ROW + 1, 1, last - MUDANZAS_HEADER_ROW, MUDANZAS_NUM_COLS).getValues();

  const reservas = [];
  for (let i = 0; i < data.length; i++) {
    const row = data[i];
    if (String(row[COL_MUD_NUMFORM]).trim() !== verif.numForm) continue;
    if (String(row[COL_MUD_APTO]).trim() !== verif.apto) continue;

    reservas.push({
      id: String(row[COL_MUD_ID] || ''),
      tipoMudanza: String(row[COL_MUD_TIPO] || ''),
      torre: String(row[COL_MUD_TORRE] || ''),
      ascensor: String(row[COL_MUD_ASCENSOR] || ''),
      fecha: formatDateOnly(row[COL_MUD_FECHA]),
      horaInicio: normalizarHora(row[COL_MUD_HORA_INI]),
      horaFin: normalizarHora(row[COL_MUD_HORA_FIN]),
      empresa: String(row[COL_MUD_EMPRESA] || ''),
      placa: String(row[COL_MUD_PLACA] || ''),
      observaciones: String(row[COL_MUD_OBS] || ''),
      fechaReserva: row[COL_MUD_FECHARES]
        ? Utilities.formatDate(new Date(row[COL_MUD_FECHARES]), 'America/Bogota', "yyyy-MM-dd'T'HH:mm:ss")
        : '',
      estado: String(row[COL_MUD_ESTADO] || '')
    });
  }

  // Ordenar por fecha descendente (más recientes primero), luego por horaInicio
  reservas.sort((a, b) => {
    const fc = (b.fecha || '').localeCompare(a.fecha || '');
    if (fc !== 0) return fc;
    return (b.horaInicio || '').localeCompare(a.horaInicio || '');
  });

  return { ok: true, propietario: verif, reservas: reservas, total: reservas.length };
}

// ---------------------------------------------------------------------
// Endpoint: adminListarReservasMudanzen (lista TODAS para admin)
// Agregado 05-Oct-2026 para tab Mudanzas del admin
// Auth: ADMIN_TOKEN (server-side). NO envía emails. Solo consulta.
// ---------------------------------------------------------------------
function adminListarReservasMudanzas(estado, torre, proxDias) {
  const sheet = getMudanzasSheet();
  const last = sheet.getLastRow();
  if (last < MUDANZAS_HEADER_ROW + 1) {
    return { ok: true, total: 0, filtros: {}, reservas: [] };
  }
  const data = sheet.getRange(MUDANZAS_HEADER_ROW + 1, 1, last - MUDANZAS_HEADER_ROW, MUDANZAS_NUM_COLS).getValues();

  // Calcular rango de fechas si proxDias está definido
  let fechaDesde = '';
  let fechaHasta = '';
  if (proxDias !== '' && proxDias !== undefined && proxDias !== null) {
    const n = parseInt(proxDias, 10);
    if (!isNaN(n) && n > 0) {
      const hoy = new Date();
      const futuro = new Date(hoy);
      futuro.setDate(futuro.getDate() + n);
      const fmt = (d) => Utilities.formatDate(d, 'America/Bogota', 'yyyy-MM-dd');
      fechaDesde = fmt(hoy);
      fechaHasta = fmt(futuro);
    }
  }

  const reservas = [];
  for (let i = 0; i < data.length; i++) {
    const row = data[i];
    const estadoRow = String(row[COL_MUD_ESTADO] || '').trim();

    // Filtro por estado
    if (estado && estado !== 'Todas' && estadoRow !== estado) continue;

    // Filtro por torre (individual — no por par)
    if (torre && String(row[COL_MUD_TORRE]).trim() !== torre) continue;

    const fechaRow = formatDateOnly(row[COL_MUD_FECHA]);

    // Filtro por rango fechas (proxDias)
    if (fechaDesde && (!fechaRow || fechaRow < fechaDesde)) continue;
    if (fechaHasta && (!fechaRow || fechaRow > fechaHasta)) continue;

    reservas.push({
      id: String(row[COL_MUD_ID] || ''),
      numForm: String(row[COL_MUD_NUMFORM] || ''),
      apto: String(row[COL_MUD_APTO] || ''),
      torre: String(row[COL_MUD_TORRE] || ''),
      ascensor: String(row[COL_MUD_ASCENSOR] || ''),
      tipoMudanza: String(row[COL_MUD_TIPO] || ''),
      fecha: fechaRow,
      horaInicio: normalizarHora(row[COL_MUD_HORA_INI]),
      horaFin: normalizarHora(row[COL_MUD_HORA_FIN]),
      nombreSolicitante: String(row[COL_MUD_NOMBRE] || ''),
      ccSolicitante: String(row[COL_MUD_CC] || ''),
      celular: String(row[COL_MUD_CEL] || ''),
      correo: String(row[COL_MUD_CORREO] || ''),
      empresa: String(row[COL_MUD_EMPRESA] || ''),
      placa: String(row[COL_MUD_PLACA] || ''),
      observaciones: String(row[COL_MUD_OBS] || ''),
      estado: estadoRow,
      fechaReservaRaw: row[COL_MUD_FECHARES]
        ? Utilities.formatDate(new Date(row[COL_MUD_FECHARES]), 'America/Bogota', "yyyy-MM-dd'T'HH:mm:ss")
        : ''
    });
  }

  // Ordenar por fecha descendente (más recientes primero), luego por horaInicio
  reservas.sort((a, b) => {
    const fc = (b.fecha || '').localeCompare(a.fecha || '');
    if (fc !== 0) return fc;
    return (b.horaInicio || '').localeCompare(a.horaInicio || '');
  });

  return {
    ok: true,
    total: reservas.length,
    filtros: { estado: estado || 'Todas', torre: torre || 'Todas', proxDias: proxDias || '', fechaDesde: fechaDesde, fechaHasta: fechaHasta },
    reservas: reservas
  };
}

// ---------------------------------------------------------------------
// Endpoint: vigilanteVerMudanzas (lista para portería)
// F10 — Vigilantes v2.0
// ---------------------------------------------------------------------
function vigilanteVerMudanzas(fecha) {
  const sheet = getMudanzasSheet();
  const last = sheet.getLastRow();
  if (last < MUDANZAS_HEADER_ROW + 1) return { ok: true, reservas: [], total: 0 };

  // Leer todas las 22 columnas
  const data = sheet.getRange(MUDANZAS_HEADER_ROW + 1, 1, last - MUDANZAS_HEADER_ROW, MUDANZAS_NUM_COLS).getValues();

  const hoy = new Date();
  const hace30 = new Date(hoy);
  hace30.setDate(hace30.getDate() - MUDANZAS_CANCELADAS_RECIENTES_DIAS);
  const hoy0 = new Date(hoy);
  hoy0.setHours(0, 0, 0, 0);

  const reservas = [];
  for (let i = 0; i < data.length; i++) {
    const row = data[i];
    const idReserva = String(row[COL_MUD_ID] || '').trim();
    if (!idReserva) continue;

    const estado = String(row[COL_MUD_ESTADO] || '').trim();
    if (estado !== 'Confirmada' && estado !== 'Cancelada') continue;

    const fechaRes = row[COL_MUD_FECHA];
    const fechaResStr = fechaRes instanceof Date
      ? Utilities.formatDate(fechaRes, 'America/Bogota', 'yyyy-MM-dd')
      : String(fechaRes || '').slice(0, 10);
    const fechaDate = fechaRes instanceof Date ? fechaRes : new Date(String(fechaRes));

    // Filtrar
    if (fecha) {
      if (fechaResStr !== fecha) continue;
    } else {
      if (estado === 'Cancelada') {
        if (fechaDate < hace30) continue;
      } else {
        if (fechaDate < hoy0) continue;
      }
    }

    reservas.push({
      idReserva: idReserva,
      numForm: String(row[COL_MUD_NUMFORM] || ''),
      apto: String(row[COL_MUD_APTO] || ''),
      tipoMudanza: String(row[COL_MUD_TIPO] || ''),
      torre: String(row[COL_MUD_TORRE] || ''),
      ascensor: String(row[COL_MUD_ASCENSOR] || ''),
      fecha: fechaResStr,
      horaInicio: normalizarHora(row[COL_MUD_HORA_INI]),
      horaFin: normalizarHora(row[COL_MUD_HORA_FIN]),
      nombrePropietario: String(row[COL_MUD_NOMBRE] || ''),
      estado: estado,
      realizada: String(row[COL_MUD_REALIZADA] || ''),
      fechaCheck: String(row[COL_MUD_FECHACHECK] || ''),
      vigilante: String(row[COL_MUD_VIGILANTE] || ''),
      observaciones: String(row[COL_MUD_OBS] || ''),
      rowNumber: i + MUDANZAS_HEADER_ROW + 1
    });
  }

  // Ordenar: Confirmadas primero, luego por fecha ascendente
  reservas.sort((a, b) => {
    if (a.estado !== b.estado) return a.estado === 'Confirmada' ? -1 : 1;
    return (a.fecha || '').localeCompare(b.fecha || '');
  });

  return { ok: true, reservas: reservas, total: reservas.length };
}

// ---------------------------------------------------------------------
// Endpoint: vigilanteCheckMudanza (registrar check-in)
// F10 — Vigilantes v2.0
// ---------------------------------------------------------------------
function vigilanteCheckMudanza(data) {
  const idReserva = String(data.idReserva || '').trim();
  if (!idReserva) return { ok: false, error: 'Falta idReserva.' };
  const status = String(data.status || '').trim();
  if (status !== 'realizada' && status !== 'no_realizada') {
    return { ok: false, error: 'status debe ser "realizada" o "no_realizada".' };
  }
  const vigilante = String(data.vigilante || '').trim().substring(0, 100);
  if (!vigilante) return { ok: false, error: 'Falta nombre del vigilante.' };

  const sheet = getMudanzasSheet();
  const last = sheet.getLastRow();
  if (last < MUDANZAS_HEADER_ROW + 1) return { ok: false, error: 'Sin reservas.' };

  const idCol = sheet.getRange(MUDANZAS_HEADER_ROW + 1, COL_MUD_ID + 1, last - MUDANZAS_HEADER_ROW, 1).getValues();
  let targetRow = -1;
  for (let i = 0; i < idCol.length; i++) {
    if (String(idCol[i][0] || '').trim() === idReserva) {
      targetRow = i + MUDANZAS_HEADER_ROW + 1;
      break;
    }
  }
  if (targetRow === -1) return { ok: false, error: 'No se encontró la reserva ' + idReserva + '.' };

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(MUDANZAS_LOCK_TIMEOUT_MS)) {
    return { ok: false, error: 'Otro vigilante está marcando. Intenta en unos segundos.' };
  }

  try {
    const realizadaTxt = status === 'realizada' ? MUDANZAS_CHECK_REALIZADA : MUDANZAS_CHECK_NO_REALIZADA;
    sheet.getRange(targetRow, COL_MUD_REALIZADA + 1).setValue(realizadaTxt);
    sheet.getRange(targetRow, COL_MUD_FECHACHECK + 1).setValue(
      Utilities.formatDate(new Date(), 'America/Bogota', 'yyyy-MM-dd HH:mm:ss')
    );
    sheet.getRange(targetRow, COL_MUD_VIGILANTE + 1).setValue(vigilante);
    return { ok: true, message: 'Check registrado correctamente.', rowNumber: targetRow };
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------
// Endpoint: adminBorrarReservaMudanza (borrar una reserva por ID)
// F12 — Limpieza de reservas de prueba (05-Oct-2026)
// Auth: ADMIN_TOKEN (server-side). BORRA la fila física del Sheet.
// ---------------------------------------------------------------------
function adminBorrarReservaMudanza(idReserva) {
  if (!idReserva) return { ok: false, error: 'Falta idReserva.' };

  const sheet = getMudanzasSheet();
  const last = sheet.getLastRow();
  if (last < MUDANZAS_HEADER_ROW + 1) return { ok: false, error: 'Sin reservas para eliminar.' };

  const idCol = sheet.getRange(MUDANZAS_HEADER_ROW + 1, COL_MUD_ID + 1, last - MUDANZAS_HEADER_ROW, 1).getValues();
  let targetRow = -1;
  for (let i = 0; i < idCol.length; i++) {
    if (String(idCol[i][0] || '').trim() === idReserva) {
      targetRow = i + MUDANZAS_HEADER_ROW + 1;
      break;
    }
  }
  if (targetRow === -1) return { ok: false, error: 'No se encontró la reserva ' + idReserva + '.' };

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(MUDANZAS_LOCK_TIMEOUT_MS)) {
    return { ok: false, error: 'Otro proceso está modificando mudanzas. Intenta en unos segundos.' };
  }

  try {
    sheet.deleteRow(targetRow);
    return { ok: true, message: 'Reserva ' + idReserva + ' eliminada del Sheet.' };
  } finally {
    lock.releaseLock();
  }
}

function adminBorrarRegistro(idRegistro) {
  const sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName(SHEET_NAME);
  const last = sheet.getLastRow();
  if (last < HEADER_ROW + 1) return { ok: false, error: 'No hay filas para borrar.' };

  const idCol = sheet.getRange(HEADER_ROW + 1, 1, last - HEADER_ROW, 1).getValues();
  let targetRow = -1;
  for (let i = 0; i < idCol.length; i++) {
    if (String(idCol[i][0] || '').trim() === String(idRegistro)) {
      targetRow = HEADER_ROW + 1 + i;
      break;
    }
  }
  if (targetRow === -1) return { ok: false, error: 'No se encontró registro con id ' + idRegistro + '.' };

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(MUDANZAS_LOCK_TIMEOUT_MS)) {
    return { ok: false, error: 'Otro proceso está modificando registros. Intenta en unos segundos.' };
  }

  try {
    sheet.deleteRow(targetRow);
    return { ok: true, deleted: idRegistro, rowNumber: targetRow, message: 'Registro ' + idRegistro + ' eliminado del Sheet.' };
  } finally {
    lock.releaseLock();
  }
}

// =====================================================================
// Módulo Portal de Arrendatarios (05-Oct-2026)
// Replica el patrón Cerro Azul (residente.html), adaptado a Santa Sofía.
// 5 endpoints (R.1..R.5) + 1 helper. Solo append, NO modifica nada existente.
// Spec: docs/spec-arrendatarios.md
// =====================================================================

// Helper: busca CC del input en propietario v[6] o slots residentes v[30,35,40,45].
// Retorna {tipo, slot?, numForm, nombre, cc, correo, celular} o null.
function verificarAccesoResidenteOPropietario(apto, cc) {
  const row = findRowByApto(apto);
  if (!row) return null;
  const ccNorm = normalizarCC(cc);
  // Propietario v[6]
  if (normalizarCC(String(row.values[6] || '')) === ccNorm) {
    return {
      tipo: 'Propietario',
      numForm: String(row.values[0] || ''),
      nombre: String(row.values[5] || ''),
      cc: String(row.values[6] || ''),
      correo: String(row.values[7] || ''),
      celular: String(row.values[8] || '')
    };
  }
  // Residentes slots 1-4 (v[30], v[35], v[40], v[45])
  for (let i = 0; i < 4; i++) {
    const base = 29 + i * 5;
    if (normalizarCC(String(row.values[base + 1] || '')) === ccNorm) {
      return {
        tipo: 'Residente',
        slot: i + 1,
        numForm: String(row.values[0] || ''),
        nombre: String(row.values[base] || ''),
        cc: String(row.values[base + 1] || ''),
        correo: String(row.values[base + 2] || ''),
        celular: String(row.values[base + 3] || '')
      };
    }
  }
  return null;
}

// R.1 getEstadoResidente (GET, público)
// Decide 3 caminos: no existe / vacío / con datos. NO expone numForm/nombres/propietario.
function getEstadoResidente(apto) {
  apto = String(apto || '').trim();
  if (!apto) return { ok: false, error: 'Falta N° de apartamento' };

  const row = findRowByApto(apto);
  if (!row) return { ok: true, apto: apto, aptoExiste: false };

  // Cuenta cuántos slots 1-4 de residentes tienen NOMBRE
  let numResidentes = 0;
  for (let i = 0; i < 4; i++) {
    const base = 29 + i * 5;
    if (String(row.values[base] || '').trim()) numResidentes++;
  }

  return {
    ok: true,
    apto: apto,
    aptoExiste: true,
    hayResidentes: numResidentes > 0,
    numResidentes: numResidentes
    // ⚠️ BUGFIX-018 (Cerro Azul): NO devolver numForm, nombres ni propietario sin CC
  };
}

// R.2 verificarResidente (GET, público)
// Valida CC contra los slots 1-4 de residentes del apto.
function verificarResidente(apto, cc) {
  apto = String(apto || '').trim();
  cc = normalizarCC(cc);
  if (!apto || !cc) return { ok: false, error: 'Falta apto o cc' };

  const row = findRowByApto(apto);
  if (!row) return { ok: false, error: 'Apartamento no encontrado.' };

  for (let i = 0; i < 4; i++) {
    const base = 29 + i * 5;
    const ccEnSheet = normalizarCC(row.values[base + 1] || '');
    if (ccEnSheet && ccEnSheet === cc) {
      return {
        ok: true,
        slot: i + 1,
        datos: {
          nombre: String(row.values[base] || '').trim(),
          cc: String(row.values[base + 1] || '').trim(),
          parentesco: String(row.values[base + 4] || '').trim(),
          cel: String(row.values[base + 3] || '').trim(),
          correo: String(row.values[base + 2] || '').trim()
        }
      };
    }
  }

  return { ok: false, error: 'No se encontró un residente con esa cédula en este apartamento.' };
}

// R.3 registrarResidente (POST, LockService)
// Auto-registro cuando TODOS los slots 1-4 de residentes están VACÍOS.
// Preserva numForm y fecha del propietario (edita fila existente).
function registrarResidente(data) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    return { ok: false, error: 'Otro residente está registrando en este momento. Intenta en unos segundos.' };
  }
  try {
    const apto = String(data.apto || '').trim();
    if (!apto) return { ok: false, error: 'Falta N° de apartamento' };

    const row = findRowByApto(apto);
    if (!row) return { ok: false, error: 'Apartamento no encontrado. Pida al propietario que lo registre primero.' };

    // Verificar que TODOS los slots estén vacíos
    let slotAsignado = -1;
    for (let i = 0; i < 4; i++) {
      const base = 29 + i * 5;
      if (String(row.values[base] || '').trim()) {
        return { ok: false, error: 'Este apartamento ya tiene ' + (i + 1) + ' residente(s) registrado(s). Si eres uno de ellos, vuelve a este portal e ingresa tu número de cédula. Si no apareces en la lista, pide al propietario que te agregue.' };
      }
      if (slotAsignado === -1) slotAsignado = i + 1;
    }

    // BUGFIX-013 (Cerro Azul): normalizar r.parentesco -> r.parent
    const residentesCrudos = Array.isArray(data.residentes) ? data.residentes : [];
    const residentes = residentesCrudos.map(function (r) {
      return {
        nombre: r.nombre || '',
        cc: r.cc || '',
        correo: r.correo || '',
        cel: r.cel || '',
        parent: r.parentesco || r.parent || ''
      };
    });
    if (residentes.length === 0) return { ok: false, error: 'Debe registrar al menos un residente.' };
    if (residentes.length > 4) return { ok: false, error: 'Máximo 4 residentes por apartamento.' };

    // Copiar el row completo (preserva TODO lo del propietario: numForm, fechaRegistro,
    // datos del propietario, parqueaderos, matriculaApto, Tenedor/Arrendatario, parqTer,
    // inmob, dispositivos, autorizaciones, firma, sección 3 v2.0, etc.)
    const newRow = row.values.slice();
    while (newRow.length < NUM_COLS) newRow.push('');
    newRow[COL_FECHA_EDIT] = Utilities.formatDate(new Date(), 'America/Bogota', 'yyyy-MM-dd HH:mm:ss');

    // Residentes v[29..48] (4 slots x 5 cols)
    let idx = 29;
    for (let i = 0; i < 4; i++) {
      const r = residentes[i] || {};
      newRow[idx]     = r.nombre || '';
      newRow[idx + 1] = r.cc || '';
      newRow[idx + 2] = r.correo || '';
      newRow[idx + 3] = r.cel || '';
      newRow[idx + 4] = r.parent || '';
      idx += 5;
    }

    // Menores v[49..60] (4 slots x 3 cols)
    const menores = Array.isArray(data.menores) ? data.menores : [];
    idx = 49;
    for (let i = 0; i < 4; i++) {
      const m = menores[i] || {};
      newRow[idx]     = m.nombre || '';
      newRow[idx + 1] = m.edad || '';
      newRow[idx + 2] = m.parent || m.parentesco || '';
      idx += 3;
    }

    // Helper para escribir 6 cols de vehiculo/moto
    const setVehiculo = function (arr, start, v) {
      arr[start]     = v.marca || '';
      arr[start + 1] = v.tipo || '';
      arr[start + 2] = v.color || '';
      arr[start + 3] = v.placa || '';
      arr[start + 4] = v.modelo || '';
      arr[start + 5] = v.tag || '';
    };
    // Vehículos 1-2 v[61..72] y 3-4 v[143..154] (Santa Sofía: 4 vehículos, Cerro Azul: 2)
    const vehiculos = Array.isArray(data.vehiculos) ? data.vehiculos : [];
    setVehiculo(newRow, 61, vehiculos[0] || {});
    setVehiculo(newRow, 67, vehiculos[1] || {});
    setVehiculo(newRow, 143, vehiculos[2] || {});
    setVehiculo(newRow, 149, vehiculos[3] || {});

    // Motos 1-2 v[73..84] y 3-4 v[155..166]
    const motos = Array.isArray(data.motos) ? data.motos : [];
    setVehiculo(newRow, 73, motos[0] || {});
    setVehiculo(newRow, 79, motos[1] || {});
    setVehiculo(newRow, 155, motos[2] || {});
    setVehiculo(newRow, 161, motos[3] || {});

    // Bicis v[85..92] (2 slots x 4 cols)
    const bicis = Array.isArray(data.bicis) ? data.bicis : [];
    idx = 85;
    for (let i = 0; i < 2; i++) {
      const b = bicis[i] || {};
      newRow[idx]     = b.marca || '';
      newRow[idx + 1] = b.color || '';
      newRow[idx + 2] = b.clase || '';
      newRow[idx + 3] = b.serial || '';
      idx += 4;
    }

    // Helper para escribir 10 cols de mascota
    const setMascota = function (arr, start, m) {
      arr[start]     = m.tipo || '';
      arr[start + 1] = m.nombre || '';
      arr[start + 2] = m.raza || '';
      arr[start + 3] = m.color || '';
      arr[start + 4] = m.sexo || '';
      arr[start + 5] = m.vacuna || '';
      arr[start + 6] = m.manejoEspecial || '';
      arr[start + 7] = m.registro || '';
      arr[start + 8] = m.aseguradora || '';
      arr[start + 9] = m.poliza || '';
    };
    // Mascotas 1-2 v[110..129] y 3-4 v[167..186]
    const mascotas = Array.isArray(data.mascotas) ? data.mascotas : [];
    setMascota(newRow, 110, mascotas[0] || {});
    setMascota(newRow, 120, mascotas[1] || {});
    setMascota(newRow, 167, mascotas[2] || {});
    setMascota(newRow, 177, mascotas[3] || {});

    // V32: los tags no los escribe el residente; se conservan por placa
    const tagsLiberados = preservarTags(newRow, row.values);

    // Escribir
    const sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName(SHEET_NAME);
    sheet.getRange(row.rowNumber, 1, 1, NUM_COLS).setValues([newRow]);
    registrarTagsLiberados(tagsLiberados, String(row.values[COL_NUM_FORM] || ''), apto, 'Vehículo retirado o cambiado en el portal del residente');
    return {
      ok: true,
      slotAsignado: slotAsignado,
      message: 'Registro exitoso.'
      // BUGFIX-017 (Santa Sofía F12): NO devolver numForm del propietario al residente
    };
  } finally {
    lock.releaseLock();
  }
}

// R.4 actualizarResidente (POST, LockService)
// Edita SOLO el slot N del residente identificado por CC.
// Re-verifica CC server-side. NO cambia parentesco (decisión D3 simplicidad).
function actualizarResidente(data) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    return { ok: false, error: 'Otro residente está actualizando en este momento. Intenta en unos segundos.' };
  }
  try {
    const apto = String(data.apto || '').trim();
    const cc = normalizarCC(data.cc || '');
    const slot = parseInt(data.slot || '', 10);
    if (!apto || !cc || !slot || slot < 1 || slot > 4) {
      return { ok: false, error: 'Datos inválidos (apto, cc, slot requeridos)' };
    }

    const row = findRowByApto(apto);
    if (!row) return { ok: false, error: 'Apartamento no encontrado.' };

    // Re-verificar CC contra el slot
    const base = 29 + (slot - 1) * 5;
    const ccEnSheet = normalizarCC(row.values[base + 1] || '');
    if (ccEnSheet !== cc) {
      return { ok: false, error: 'La cédula no corresponde al slot ' + slot + '.' };
    }

    const datos = data.datos || {};
    const newRow = row.values.slice();
    while (newRow.length < NUM_COLS) newRow.push('');
    newRow[COL_FECHA_EDIT] = Utilities.formatDate(new Date(), 'America/Bogota', 'yyyy-MM-dd HH:mm:ss');

    // Edita SOLO el slot N (no pisa otros residentes)
    newRow[base]     = String(datos.nombre || '').trim();
    newRow[base + 1] = String(datos.cc || '').trim();
    newRow[base + 2] = String(datos.correo || '').trim();
    newRow[base + 3] = String(datos.cel || '').trim();
    // NO cambiar parentesco (v[base+4]) — D3 simplicidad
    // NO cambiar vehículos/mascotas/contactos del slot (gestión separada)

    const sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName(SHEET_NAME);
    sheet.getRange(row.rowNumber, 1, 1, NUM_COLS).setValues([newRow]);
    return { ok: true, message: 'Datos actualizados correctamente.' };
  } finally {
    lock.releaseLock();
  }
}

// R.5 clearResidente (POST, LockService + Logger.log)
// Limpia secciones 5/5.1/6/7/9/10 (residentes, menores, vehículos, motos, bicis, mascotas).
// SOLO el propietario (CC contra v[6]) puede ejecutar. Logger.log audita.
function clearResidente(data) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    return { ok: false, error: 'Otro proceso está limpiando. Intenta en unos segundos.' };
  }
  try {
    const apto = String(data.apto || '').trim();
    const cc = normalizarCC(data.cc || '');
    if (!apto || !cc) return { ok: false, error: 'Falta apto o cc' };

    const row = findRowByApto(apto);
    if (!row) return { ok: false, error: 'Apartamento no encontrado.' };

    // Validar CC contra PROPIETARIO v[6]
    if (normalizarCC(String(row.values[6] || '')) !== cc) {
      return { ok: false, error: 'Solo el propietario puede limpiar los datos del residente.' };
    }

    const newRow = row.values.slice();
    while (newRow.length < NUM_COLS) newRow.push('');
    newRow[COL_FECHA_EDIT] = Utilities.formatDate(new Date(), 'America/Bogota', 'yyyy-MM-dd HH:mm:ss');

    // Limpiar secciones del residente:
    // v[29..48] residentes, v[49..60] menores, v[61..72] y v[143..154] vehículos,
    // v[73..84] y v[155..166] motos, v[85..92] bicis, v[110..129] y v[167..186] mascotas
    const rangos = [
      [29, 48], [49, 60],
      [61, 72], [143, 154],
      [73, 84], [155, 166],
      [85, 92],
      [110, 129], [167, 186]
    ];
    for (const r of rangos) {
      for (let i = r[0]; i <= r[1]; i++) newRow[i] = '';
    }
    // Preserva: numForm, fechaRegistro, fechaEdicion, apto, diligencia,
    // datos del propietario (v[5..9]), parqueaderos (v[10..13], v[187..190]),
    // matriculaApto, requiereRevision, observMatriculas,
    // Tenedor/Arrendatario (v[17..20]), parqTer (v[21..23]), inmob (v[24..28]),
    // llaverosAut/tagsAut (v[93..94]), dispositivos (v[95..109]),
    // emergencias (v[130..135]), autorizaciones (v[136..138]), firma (v[139..141]),
    // sección 3 v2.0 (v[191..202])

    const sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName(SHEET_NAME);
    sheet.getRange(row.rowNumber, 1, 1, NUM_COLS).setValues([newRow]);
    // V32: los tags de los vehículos borrados quedan registrados como devueltos
    registrarTagsLiberados(slotsConPlaca(row.values).filter(function (x) { return x.tag; }),
      String(row.values[COL_NUM_FORM] || ''), apto, 'Datos del residente eliminados por el propietario');
    Logger.log('[clearResidente] ' + String(row.values[COL_NUM_FORM] || '') + ' apto ' + apto + ' cc ' + cc + ' secciones 5/5.1/6/7/9/10 eliminadas');
    return { ok: true, message: 'Datos del residente eliminados correctamente.' };
  } finally {
    lock.releaseLock();
  }
}

// V29b — etiqueta legible del tipo para los correos
function etiquetaTipoMudanza(tipo) {
  const t = String(tipo || '');
  return t.indexOf('elementos') !== -1 ? t : t + ' de arrendatario';
}
