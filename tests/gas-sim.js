// Simulador mínimo de Google Apps Script para probar Codigo.gs en Node.
// Ejecutar con TZ=America/Bogota.
'use strict';
const fs = require('fs');
const vm = require('vm');
const crypto = require('crypto');

function pad(n, w) { return String(n).padStart(w || 2, '0'); }

function makeSheet(name, rows) {
  const sh = {
    name,
    data: rows.map(r => r.slice()),
    width() { return this.data.reduce((m, r) => Math.max(m, r.length), 0); },
    ensure(r, c) {
      while (this.data.length < r) this.data.push([]);
      for (const row of this.data) while (row.length < c) row.push('');
    },
    getLastRow() {
      for (let i = this.data.length - 1; i >= 0; i--) {
        if (this.data[i].some(v => v !== '' && v !== null && v !== undefined)) return i + 1;
      }
      return 0;
    },
    getLastColumn() { return this.width(); },
    getRange(row, col, nr, nc) {
      nr = nr || 1; nc = nc || 1;
      const s = this;
      const range = {
        getValues() {
          s.ensure(row + nr - 1, col + nc - 1);
          const out = [];
          for (let i = 0; i < nr; i++) out.push(s.data[row - 1 + i].slice(col - 1, col - 1 + nc));
          return out;
        },
        setValues(vals) {
          if (vals.length !== nr || vals.some(r => r.length !== nc)) {
            throw new Error('setValues: dimensiones no coinciden (' + vals.length + 'x' + (vals[0] || []).length + ' vs ' + nr + 'x' + nc + ')');
          }
          s.ensure(row + nr - 1, col + nc - 1);
          for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) s.data[row - 1 + i][col - 1 + j] = vals[i][j];
          return range;
        },
        setValue(v) { s.ensure(row, col); s.data[row - 1][col - 1] = v; return range; },
        setFontWeight() { return range; }, setBackground() { return range; }, setFontColor() { return range; },
      };
      return range;
    },
    getDataRange() { return this.getRange(1, 1, Math.max(this.getLastRow(), 1), Math.max(this.width(), 1)); },
    appendRow(r) { const last = this.getLastRow(); this.ensure(last + 1, r.length); this.data[last] = r.slice(); while (this.data[last].length < this.width()) this.data[last].push(''); },
    deleteRow(n) { this.data.splice(n - 1, 1); },
    insertColumnsAfter() {}, setFrozenRows() {},
  };
  return sh;
}

function revive(v) { return (v && typeof v === 'object' && v.$date) ? new Date(v.$date) : v; }

function loadGas(codePath, seed) {
  const sheets = {};
  for (const [k, rows] of Object.entries(seed)) sheets[k] = makeSheet(k, rows.map(r => r.map(revive)));
  const spreadsheet = {
    getSheetByName(n) { return sheets[n] || null; },
    insertSheet(n) { sheets[n] = makeSheet(n, []); return sheets[n]; },
  };
  const mails = [];
  const logs = [];
  const ctx = {
    console, Date, JSON, Math, String, Number, Array, Object, parseInt, isNaN, RegExp, Error, Set, Map,
    SpreadsheetApp: { openById() { return spreadsheet; } },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest(alg, s) { return Array.from(crypto.createHash('sha256').update(s).digest()).map(b => (b > 127 ? b - 256 : b)); },
      formatDate(d, tz, fmt) {
        d = new Date(d);
        return fmt
          .replace("'T'", 'T')
          .replace('yyyy', d.getFullYear()).replace('MM', pad(d.getMonth() + 1)).replace('dd', pad(d.getDate()))
          .replace('HH', pad(d.getHours())).replace('mm', pad(d.getMinutes())).replace('ss', pad(d.getSeconds()));
      },
    },
    LockService: { getScriptLock() { return { tryLock() { return true; }, releaseLock() {} }; } },
    MailApp: { sendEmail() { mails.push(Array.from(arguments)); } },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput(s) { return { content: s, setMimeType() { return this; } }; } },
    Logger: { log(m) { logs.push(m); } },
    Session: { getScriptTimeZone() { return 'America/Bogota'; } },
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(codePath, 'utf8') + '\n;this.__fns = { doGet, doPost };', ctx, { filename: codePath });
  return {
    sheets, mails, logs, ctx,
    get(params) { return JSON.parse(ctx.__fns.doGet({ parameter: params }).content); },
    post(payload) { return JSON.parse(ctx.__fns.doPost({ postData: { contents: JSON.stringify(payload) } }).content); },
    row(apto) { return sheets.Registros.data.find(r => String(r[3]).trim() === String(apto)); },
  };
}

module.exports = { loadGas };
