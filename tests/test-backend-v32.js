// Pruebas del backend V32 contra el simulador (datos reales de la base exportada).
// Uso (desde la raíz del repo): TZ=America/Bogota node tests/test-backend-v32.js apps-script/Codigo.gs
const assert = require('assert');
const vm = require('vm');
const { loadGas } = require('./gas-sim');
const seed = require(process.env.SEED || './seed-sintetico.json');
const CODE = process.argv[2];

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('  ✔ ' + name); }
  catch (e) { fail++; console.log('  ✘ ' + name + '\n      ' + (e.message || e).split('\n').join('\n      ')); }
}
function fresh() {
  const g = loadGas(CODE, JSON.parse(JSON.stringify(seed)));
  g.ADMIN = vm.runInContext('ADMIN_TOKEN', g.ctx);
  g.VIG = vm.runInContext('VIGILANTES_TOKEN', g.ctx);
  return g;
}
const H = seed.Registros[0];
const TAGCOLS = [66, 72, 148, 154, 78, 84, 160, 166];

function setupApto2000(g) {
  const r = g.row('2000');
  r[64] = 'AAA111'; r[70] = 'BBB222'; r[146] = 'CCC333';  // carros 1-3
  r[76] = 'MOT11A'; r[158] = 'MOT33C';                     // motos 1 y 3
  r[89] = 'GW'; r[90] = 'Rojo';                            // bici 2
  return r;
}
const admin = (g, extra) => g.post(Object.assign({ token: g.ADMIN, action: 'actualizarEntrega', apto: '2000' }, extra));
const entregas = (g) => g.sheets.Entregas.data.slice(1);

console.log('\nEsquema');
t('TAG_SLOTS coincide con los encabezados reales de la hoja', () => {
  const slots = vm.runInContext('TAG_SLOTS', fresh().ctx);
  for (const s of slots) {
    const tipo = s.tipo === 'Vehiculo' ? 'Vehículo' : 'Moto';
    assert.strictEqual(H[s.placa], tipo + ' ' + s.n + ' Placa');
    assert.strictEqual(H[s.tag], tipo + ' ' + s.n + ' Tag');
  }
});

console.log('\nTags — administración');
t('adminLookup trae cada vehículo con su slot', () => {
  const g = fresh(); setupApto2000(g);
  const lk = g.get({ action: 'adminLookup', token: g.ADMIN, apto: '2000' });
  assert.deepStrictEqual(lk.placas.map(p => p.slot + ':' + p.placa), ['V1:AAA111', 'V2:BBB222', 'V3:CCC333', 'M1:MOT11A', 'M3:MOT33C']);
});
t('Guardar tags escribe cada tag en su columna y no toca nada más', () => {
  const g = fresh(); const r = setupApto2000(g); const antes = r.slice();
  const res = admin(g, { tipo: 'tag_asignar', tags: [
    { placa: 'AAA111', tag: 't-1' }, { placa: 'BBB222', tag: 'T-2' }, { placa: 'CCC333', tag: 'T-3' },
    { placa: 'MOT11A', tag: 'T-4' }, { placa: 'MOT33C', tag: 'T-5' }] });
  assert.ok(res.ok, JSON.stringify(res));
  const r2 = g.row('2000');
  assert.deepStrictEqual([r2[66], r2[72], r2[148], r2[78], r2[160]], ['T-1', 'T-2', 'T-3', 'T-4', 'T-5']);
  for (let i = 0; i < r2.length; i++) {
    if ([66, 72, 148, 78, 160, 2].includes(i)) continue;
    assert.strictEqual(r2[i], antes[i], 'columna ' + i + ' [' + H[i] + '] cambió');
  }
  assert.strictEqual(r2[90], 'Rojo');
});
t('El payload viejo del admin (tipo+index) también queda en la columna correcta', () => {
  const g = fresh(); setupApto2000(g);
  const lk = g.get({ action: 'adminLookup', token: g.ADMIN, apto: '2000' });
  const tags = lk.placas.map((p, i) => ({ placa: p.placa, tag: 'X-' + (i + 1), tipo: p.tipo, index: i + 1 }));
  assert.ok(admin(g, { tipo: 'tag_asignar', tags }).ok);
  const r = g.row('2000');
  assert.deepStrictEqual([r[66], r[72], r[148], r[78], r[160], r[90]], ['X-1', 'X-2', 'X-3', 'X-4', 'X-5', 'Rojo']);
});
t('Un tag de otro apto se rechaza', () => {
  const g = fresh(); setupApto2000(g);
  const otro = g.row('1122'); otro[64] = 'ZZZ999'; otro[66] = 'T-9';
  const res = admin(g, { tipo: 'tag_asignar', tags: [{ placa: 'AAA111', tag: 'T-9' }] });
  assert.ok(!res.ok); assert.strictEqual(res.duplicados[0].aptoDelConflicto, '1122');
  assert.strictEqual(g.row('2000')[66], '');
});
t('El mismo tag dos veces en un guardado se rechaza', () => {
  const g = fresh(); setupApto2000(g);
  const res = admin(g, { tipo: 'tag_asignar', tags: [{ placa: 'AAA111', tag: 'T-1' }, { placa: 'BBB222', tag: 't-1' }] });
  assert.ok(!res.ok && /repetido/.test(res.error), JSON.stringify(res));
});
t('Borrar un tag con "Guardar" se rechaza (hay que usar Devolver)', () => {
  const g = fresh(); setupApto2000(g);
  admin(g, { tipo: 'tag_asignar', tags: [{ placa: 'AAA111', tag: 'T-1' }] });
  const res = admin(g, { tipo: 'tag_asignar', tags: [{ placa: 'AAA111', tag: '' }] });
  assert.ok(!res.ok && /Devolver/.test(res.error));
  assert.strictEqual(g.row('2000')[66], 'T-1');
});
t('Corregir un tag mal escrito lo reemplaza y queda en el historial', () => {
  const g = fresh(); setupApto2000(g);
  admin(g, { tipo: 'tag_asignar', tags: [{ placa: 'AAA111', tag: 'T-99' }] });
  const res = admin(g, { tipo: 'tag_asignar', tags: [{ placa: 'AAA111', tag: 'T-9' }] });
  assert.ok(res.ok); assert.strictEqual(g.row('2000')[66], 'T-9');
  assert.ok(/Corrección: AAA111 antes T-99/.test(entregas(g).slice(-1)[0][8]));
});
t('Intercambiar tags entre dos vehículos del mismo apto está permitido', () => {
  const g = fresh(); setupApto2000(g);
  admin(g, { tipo: 'tag_asignar', tags: [{ placa: 'AAA111', tag: 'T-1' }, { placa: 'BBB222', tag: 'T-2' }] });
  const res = admin(g, { tipo: 'tag_asignar', tags: [{ placa: 'AAA111', tag: 'T-2' }, { placa: 'BBB222', tag: 'T-1' }] });
  assert.ok(res.ok, JSON.stringify(res));
  assert.deepStrictEqual([g.row('2000')[66], g.row('2000')[72]], ['T-2', 'T-1']);
});
t('Devolver el tag de UNA moto solo borra esa celda', () => {
  const g = fresh(); setupApto2000(g);
  admin(g, { tipo: 'tag_asignar', tags: [{ placa: 'AAA111', tag: 'T-1' }, { placa: 'BBB222', tag: 'T-2' }, { placa: 'MOT11A', tag: 'T-4' }, { placa: 'MOT33C', tag: 'T-5' }] });
  const res = admin(g, { tipo: 'tag_devolver', placa: 'MOT11A' });
  assert.ok(res.ok, JSON.stringify(res));
  const r = g.row('2000');
  assert.deepStrictEqual([r[66], r[72], r[78], r[160], r[90]], ['T-1', 'T-2', '', 'T-5', 'Rojo']);
  const ult = entregas(g).slice(-1)[0];
  assert.strictEqual(ult[1], 'Tag Devolver'); assert.strictEqual(ult[7], 'MOT11A=T-4');
});
t('Un tag devuelto no se puede volver a usar', () => {
  const g = fresh(); setupApto2000(g);
  admin(g, { tipo: 'tag_asignar', tags: [{ placa: 'MOT11A', tag: 'T-4' }] });
  admin(g, { tipo: 'tag_devolver', placa: 'MOT11A' });
  const res = admin(g, { tipo: 'tag_asignar', tags: [{ placa: 'AAA111', tag: 'T-4' }] });
  assert.ok(!res.ok && /devuelto/.test(res.error), JSON.stringify(res));
});
t('tag_reasignar queda desactivado', () => {
  const g = fresh(); setupApto2000(g);
  assert.ok(!admin(g, { tipo: 'tag_reasignar', placaOrigen: 'AAA111', placaDestino: 'BBB222', tagNuevo: 'T-7' }).ok);
});

console.log('\nTags — residentes no pueden escribirlos');
function payloadDesdeLookup(g, apto, numForm) {
  const lk = g.get({ action: 'lookup', numForm, apto });
  assert.ok(lk.ok, JSON.stringify(lk));
  const r = lk.row;
  return Object.assign({}, r, {
    editMode: true, diligencia: r.diligencia === 'Encargado' ? 'Tenedor / Otro' : r.diligencia,
    autDatos: true, autMenores: r.autMenores === 'Sí', autCom: r.autCom === 'Sí',
    matriculaApto: r.matriculaApto || 'MAT-PRUEBA', correoProp: r.correoProp || 'prueba@example.com',
    celProp: r.celProp || '3000000000', firmaNom: r.firmaNom || r.nombreProp, firmaCC: r.firmaCC || r.ccProp,
  });
}
t('Edición del residente: el tag que manda en el payload se ignora', () => {
  const g = fresh(); setupApto2000(g);
  admin(g, { tipo: 'tag_asignar', tags: [{ placa: 'AAA111', tag: 'T-1' }] });
  const p = payloadDesdeLookup(g, '2000', 'TEST-2000');
  p.vehiculos[0].tag = 'HACKEADO'; p.vehiculos[1].tag = '1094925493';
  const res = g.post(p); assert.ok(res.ok, JSON.stringify(res));
  const r = g.row('2000');
  assert.deepStrictEqual([r[66], r[72]], ['T-1', '']);
});
t('Edición del residente: si reordena vehículos, el tag sigue a la placa', () => {
  const g = fresh(); setupApto2000(g);
  admin(g, { tipo: 'tag_asignar', tags: [{ placa: 'AAA111', tag: 'T-1' }] });
  const p = payloadDesdeLookup(g, '2000', 'TEST-2000');
  const v = p.vehiculos; [v[0], v[1]] = [v[1], v[0]];
  assert.ok(g.post(p).ok);
  const r = g.row('2000');
  assert.deepStrictEqual([r[64], r[66], r[70], r[72]], ['BBB222', '', 'AAA111', 'T-1']);
});
t('Edición del residente: si quita un vehículo con tag, el tag queda como devuelto', () => {
  const g = fresh(); setupApto2000(g);
  admin(g, { tipo: 'tag_asignar', tags: [{ placa: 'MOT33C', tag: 'T-5' }] });
  const p = payloadDesdeLookup(g, '2000', 'TEST-2000');
  p.motos[2] = { marca: '', tipo: '', color: '', placa: '', modelo: '', tag: '' };
  assert.ok(g.post(p).ok);
  const ult = entregas(g).slice(-1)[0];
  assert.deepStrictEqual([ult[1], ult[7], ult[9]], ['Tag Devolver', 'MOT33C=T-5', 'sistema']);
  assert.ok(!admin(g, { tipo: 'tag_asignar', tags: [{ placa: 'AAA111', tag: 'T-5' }] }).ok);
});
t('Registro nuevo: los tags del payload no se guardan', () => {
  const g = fresh();
  const p = payloadDesdeLookup(g, '2000', 'TEST-2000');
  Object.assign(p, { editMode: false, numForm: '', apto: '8888' });
  p.vehiculos[0] = { marca: 'Kia', tipo: 'Auto', color: 'Gris', placa: 'NEW888', modelo: '2020', tag: 'T-777' };
  const res = g.post(p); assert.ok(res.ok, JSON.stringify(res));
  assert.strictEqual(g.row('8888')[64], 'NEW888'); assert.strictEqual(g.row('8888')[66], '');
});
t('Portal del residente (registrarResidente) conserva el tag de la placa existente', () => {
  const g = fresh(); const r = setupApto2000(g);
  for (let i = 29; i <= 48; i++) r[i] = '';
  admin(g, { tipo: 'tag_asignar', tags: [{ placa: 'AAA111', tag: 'T-1' }] });
  const res = g.post({ action: 'registrarResidente', apto: '2000',
    residentes: [{ nombre: 'Ana', cc: '123', correo: 'a@b.co', cel: '300', parentesco: 'Hija' }],
    vehiculos: [{ placa: 'AAA111', tag: 'OTRO' }, { placa: 'NUE222', tag: 'T-2' }] });
  assert.ok(res.ok, JSON.stringify(res));
  const r2 = g.row('2000');
  assert.deepStrictEqual([r2[64], r2[66], r2[70], r2[72]], ['AAA111', 'T-1', 'NUE222', '']);
});

console.log('\nLlaveros');
t('Los llaveros viejos "K-001" se leen como números', () => {
  const g = fresh();
  const lk = g.get({ action: 'adminLookup', token: g.ADMIN, apto: '2000' });
  assert.strictEqual(lk.llavesActuales.llaveros, '1, 2, 3');
});
t('Admin: guarda solo números y normaliza ceros a la izquierda', () => {
  const g = fresh();
  const res = admin(g, { tipo: 'llaveros_asignar', llaveros: '1, 2, 3, 005 6' });
  assert.ok(res.ok, JSON.stringify(res)); assert.deepStrictEqual(res.lista, ['1', '2', '3', '5', '6']);
});
t('Admin: rechaza letras', () => {
  const g = fresh();
  const res = admin(g, { tipo: 'llaveros_asignar', llaveros: '1, K-002' });
  assert.ok(!res.ok && /solo llevan números/.test(res.error));
});
t('Admin: rechaza números repetidos en la lista ("7" y "007")', () => {
  const g = fresh();
  assert.ok(!admin(g, { tipo: 'llaveros_asignar', llaveros: '7, 007' }).ok);
});
t('Admin: un número de otro apto se rechaza', () => {
  const g = fresh();
  admin(g, { apto: '1122', tipo: 'llaveros_asignar', llaveros: '40' });
  const res = admin(g, { tipo: 'llaveros_asignar', llaveros: '1, 2, 3, 40' });
  assert.ok(!res.ok); assert.deepStrictEqual(res.duplicados, [{ llavero: '40', asignadoA: '1122' }]);
});
t('Admin: corregir (quitar un número) lo libera para otro apto', () => {
  const g = fresh();
  admin(g, { apto: '1122', tipo: 'llaveros_asignar', llaveros: '40, 41' });
  const c = admin(g, { apto: '1122', tipo: 'llaveros_asignar', llaveros: '41' });
  assert.ok(c.ok); assert.ok(/se quitan 40/.test(entregas(g).slice(-1)[0][8]));
  assert.ok(admin(g, { tipo: 'llaveros_asignar', llaveros: '1, 2, 3, 40' }).ok);
});
t('Admin: la devolución de llaveros queda desactivada', () => {
  const g = fresh();
  assert.ok(!admin(g, { tipo: 'llaveros_devolver' }).ok);
});
t('Endpoints legados asignarDispositivos/devolverDispositivos desactivados', () => {
  const g = fresh();
  assert.ok(!g.post({ action: 'asignarDispositivos', token: g.ADMIN, apto: '2000', llaveros: 2 }).ok);
});

console.log('\nLlaveros — vigilantes');
const vig = (g, extra) => g.post(Object.assign({ action: 'vigilanteEntregarLlaveros', token: g.VIG, apto: '2000', vigilante: 'Pedro Pérez' }, extra));
t('Vigilante entrega un llavero nuevo: se agrega a los existentes', () => {
  const g = fresh();
  const res = vig(g, { llaveros: '15', recibe: 'Ana' });
  assert.ok(res.ok, JSON.stringify(res)); assert.deepStrictEqual(res.lista, ['1', '2', '3', '15']);
  const ult = entregas(g).slice(-1)[0];
  assert.deepStrictEqual([ult[1], ult[2], ult[4], ult[9]], ['Llaveros Asignar', 'TEST-2000', '1, 2, 3, 15', 'Vigilante: Pedro Pérez']);
  assert.ok(/Recibe: Ana/.test(ult[8]));
});
t('Vigilante: el mismo número otra vez en el mismo apto se rechaza', () => {
  const g = fresh(); vig(g, { llaveros: '15' });
  const res = vig(g, { llaveros: '015' });
  assert.ok(!res.ok && /Ya registrado/.test(res.error));
});
t('Vigilante: un número de otro apto se rechaza', () => {
  const g = fresh(); vig(g, { apto: '1122', llaveros: '50' });
  const res = vig(g, { llaveros: '50' });
  assert.ok(!res.ok); assert.strictEqual(res.duplicados[0].asignadoA, '1122');
});
t('Vigilante: no puede quitar llaveros (solo agrega)', () => {
  const g = fresh(); vig(g, { llaveros: '15' });
  assert.ok(!g.post({ token: g.VIG, action: 'actualizarEntrega', apto: '2000', tipo: 'llaveros_asignar', llaveros: '' }).ok);
  assert.strictEqual(g.get({ action: 'adminLookup', token: g.ADMIN, apto: '2000' }).llavesActuales.llaveros, '1, 2, 3, 15');
});
t('Vigilante: no puede asignar tags', () => {
  const g = fresh(); setupApto2000(g);
  const res = g.post({ token: g.VIG, action: 'actualizarEntrega', apto: '2000', tipo: 'tag_asignar', tags: [{ placa: 'AAA111', tag: 'T-1' }] });
  assert.ok(!res.ok); assert.strictEqual(g.row('2000')[66], '');
});
t('Vigilante: exige nombre, número y solo dígitos', () => {
  const g = fresh();
  assert.ok(!vig(g, { vigilante: '', llaveros: '15' }).ok);
  assert.ok(!vig(g, { llaveros: '' }).ok);
  assert.ok(!vig(g, { llaveros: 'A15' }).ok);
});
t('Vigilante: token inválido se rechaza', () => {
  const g = fresh();
  assert.ok(!vig(g, { token: 'x', llaveros: '15' }).ok);
});
t('Consulta de vigilantes muestra los llaveros del apto', () => {
  const g = fresh(); vig(g, { llaveros: '15' });
  assert.deepStrictEqual(g.get({ action: 'vigilantesLookup', token: g.VIG, apto: '2000' }).llaveros, ['1', '2', '3', '15']);
});

console.log('\nEdición desde administración');
t('Con token: guarda, no envía correo y deja constancia en el historial', () => {
  const g = fresh();
  const p = payloadDesdeLookup(g, '2000', 'TEST-2000');
  p.celProp = '3110000000'; p.adminEdit = true; p.adminToken = g.ADMIN;
  const res = g.post(p);
  assert.ok(res.ok && res.adminEdit && res.emailSkipped, JSON.stringify(res));
  assert.strictEqual(g.mails.length, 0);
  assert.strictEqual(String(g.row('2000')[8]), '3110000000');
  const ult = entregas(g).slice(-1)[0]; assert.strictEqual(ult[1], 'Registro Editado');
  const h = g.get({ action: 'adminLookup', token: g.ADMIN, apto: '2000' }).historial[0];
  assert.strictEqual(h.tipo, 'Registro Editado'); assert.strictEqual(h.por, 'admin');
});
t('Sin token válido: se rechaza', () => {
  const g = fresh();
  const p = payloadDesdeLookup(g, '2000', 'TEST-2000'); p.adminEdit = true; p.adminToken = 'malo';
  assert.ok(!g.post(p).ok);
});
t('Edición normal del residente sigue enviando el correo', () => {
  const g = fresh();
  assert.ok(g.post(payloadDesdeLookup(g, '2000', 'TEST-2000')).ok);
  assert.strictEqual(g.mails.length, 1);
});

console.log('\n' + pass + ' pruebas OK, ' + fail + ' fallidas');
process.exit(fail ? 1 : 0);
