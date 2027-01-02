// Step 1 safety net: automated tests for the survey backend (Code.gs) and the three apps.
// Run from the repo root:  node tests/run.js
// Read-only. Never calls Google, the live Apps Script, or the live sheet.
// Code.gs runs against an in-memory copy of the Sheets API, so no real data can change.

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const http = require('http');
const assert = require('assert');

const ROOT = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const APPS = ['index.html', 'kolkata/index.html', 'srinagar/index.html'];

// ---------- in-memory Google Sheets stub ----------
function newSheet(name) {
  const grid = [];
  let maxRows = 1000, maxCols = 26;
  const isBlank = v => v === '' || v === null || v === undefined;
  return {
    getName() { return this.title || name; }, getSheetId() { return this.gid; },
    getLastRow() {
      for (let r = grid.length - 1; r >= 0; r--) if (grid[r] && grid[r].some(v => !isBlank(v))) return r + 1;
      return 0;
    },
    getLastColumn() {
      let m = 0;
      grid.forEach(row => { if (!row) return; for (let c = row.length - 1; c >= 0; c--) if (!isBlank(row[c])) { m = Math.max(m, c + 1); break; } });
      return m;
    },
    getMaxRows: () => maxRows,
    getMaxColumns: () => maxCols,
    insertRowsAfter(after, n) { maxRows += n; },
    insertColumnsAfter(after, n) { maxCols += n; },
    setFrozenRows() {}, showColumns(a, n) { this.shown = (this.shown || []).concat([[a, n]]); }, hideColumns(a, n) { this.hid = (this.hid || []).concat([[a, n]]); }, showRows() { this.rowsShown = true; }, isSheetHidden() { return !!this.tabHidden; }, showSheet() { this.tabHidden = false; },
    getFilter() { return this.filter || null; },
    getRange(row, col, nr = 1, nc = 1) {
      const cell = (r, c) => (grid[r - 1] && grid[r - 1][c - 1] !== undefined ? grid[r - 1][c - 1] : '');
      const put = (r, c, v) => {
        while (grid.length < r) grid.push([]);
        const line = grid[r - 1];
        while (line.length < c) line.push('');
        line[c - 1] = v;
      };
      return {
        getValues() {
          const out = [];
          for (let i = 0; i < nr; i++) { const r = []; for (let j = 0; j < nc; j++) r.push(cell(row + i, col + j)); out.push(r); }
          return out;
        },
        getDisplayValues() { return this.getValues().map(r => r.map(v => String(v))); },
        setValues(vals) { vals.forEach((r, i) => r.forEach((v, j) => put(row + i, col + j, v))); },
        setValue(v) { put(row, col, v); },
        getValue() { return cell(row, col); },
        setFormula(f) { put(row, col, f); },
        setNumberFormat() {},
        getRow: () => row, getColumn: () => col, getNumRows: () => nr, getNumColumns: () => nc,
        createFilter() { const sh = this.sheet; if (sh.filter) throw Error('a filter exists'); const range = this; sh.filter = { getRange: () => range, remove() { sh.filter = null; } }; return sh.filter; },
        sheet: this,
      };
    },
  };
}

function newStore() {
  const books = {};
  const newBook = () => {
    const sheets = {};
    return {
      getSheetByName: n => sheets[n] || null,
      insertSheet: n => (sheets[n] = newSheet(n)),
      getSheets: () => Object.values(sheets),
    };
  };
  return { openById: id => books[id] || (books[id] = newBook()) };
}

// Loads Code.gs into a fresh sandbox with the Apps Script globals stubbed.
function loadCodeGs(props = {}) {
  const store = newStore();
  const ctx = {
    SpreadsheetApp: { openById: id => store.openById(id), flush() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    Utilities: { formatDate: () => '01-01-2026 00:00', newBlob: () => ({}), base64Decode: () => [] },
    ContentService: { createTextOutput: s => ({ text: s, setMimeType() { return this; } }), MimeType: { JSON: 'json' } },
    DriveApp: {}, ScriptApp: {}, Logger: { log() {} }, console: { error() {} },
  };
  vm.createContext(ctx);
  vm.runInContext(read('Code.gs'), ctx);
  // Results come back from the sandbox; JSON round-trip makes them plain objects for assert.
  const call = expr => JSON.parse(JSON.stringify(vm.runInContext(expr, ctx)));
  const parse = out => JSON.parse(out.text);
  return { ctx, store, call, parse };
}

const UID1 = 'AAAA-1111-aaaa', UID2 = 'BBBB-2222-bbbb';
const rec = (uid, extra = {}) => Object.assign({ _uid: uid, sheet: 'OD SP Bus Commuter', mode: 'bus', resp_id: 'GWM-T-' + uid, start_time: '2026-12-25T04:00:00.000Z' }, extra);
// Adds one surveyor on the next free row of the Surveyors tab (never overwrites another surveyor).
const seed = (ctx, id, pin, survey = 'guwahati', active = 'yes') =>
  vm.runInContext(`(function(){var s=surveyorsSheet();var r=s.getLastRow()+1;s.getRange(r,1,1,6).setValues([[${JSON.stringify(id)},${JSON.stringify(pin)},'Tester','${active}',0,'${survey}']]);})()`, ctx);

// ---------- tests ----------
const tests = [];
const test = (name, fn) => tests.push({ name, fn });

// Backend: Code.gs
test('health check answers without a token', () => {
  const { call, parse } = loadCodeGs();
  const out = parse(vm.runInContext('doGet({})', loadCodeGs().ctx));
  assert.strictEqual(out.ok, true);
  assert.strictEqual(out.service, 'gwm-survey');
  assert.ok(typeof out.version === 'string' && out.version.length > 0, 'health must report the code version');
});

test('read API rejects a wrong or missing token', () => {
  const { ctx, parse } = loadCodeGs({ READ_TOKEN: 'secret-123' });
  assert.strictEqual(parse(vm.runInContext('doGet({parameter:{action:"tabs",city:"kolkata",token:"nope"}})', ctx)).ok, false);
  assert.strictEqual(parse(vm.runInContext('doGet({parameter:{action:"tabs",city:"kolkata"}})', ctx)).ok, false);
});

test('read API never lists the Surveyors tab (PINs stay private)', () => {
  const { ctx, call } = loadCodeGs({ READ_TOKEN: 't' });
  vm.runInContext('surveyorsSheet()', ctx);
  const tabs = call('listTabs("guwahati")').map(t => t.name);
  assert.ok(!tabs.includes('Surveyors'));
});

test('a record with an invalid _uid is rejected and nothing is written', () => {
  const { ctx, call } = loadCodeGs();
  const out = call(`writeRecords([{_uid:"x';DROP", sheet:"OD SP Bus Commuter"}], "S1", "guwahati", {})`);
  assert.strictEqual(out.accepted.length, 0);
  assert.strictEqual(out.rejected.length, 1);
  assert.strictEqual(vm.runInContext('targetSS("guwahati").getSheetByName("OD SP Bus Commuter")', ctx), null);
});

test('new records are appended under the question and key rows', () => {
  const { ctx, call, store } = loadCodeGs();
  const out = call(`writeRecords([${JSON.stringify(rec(UID1))},${JSON.stringify(rec(UID2))}], "S1", "guwahati", {})`);
  assert.deepStrictEqual(out.accepted.sort(), [UID1, UID2]);
  const sh = store.openById('1rVeQm7ZsLBw_OsSI6L3qBnDvrligk_v638xMDCv-z9k').getSheetByName('OD SP Bus Commuter');
  assert.strictEqual(sh.getLastRow(), 4, 'row 1 question, row 2 keys, rows 3-4 responses');
  assert.strictEqual(sh.getRange(2, 1).getValue(), '_uid');
  assert.strictEqual(sh.getRange(3, 1).getValue(), UID1);
  assert.strictEqual(sh.getRange(4, 1).getValue(), UID2);
});

// A blank row in the middle (someone cleared a record instead of deleting its row) must never cost another record.
const blankRowCase = (clearCols, newCount) => {
  const { call, store } = loadCodeGs();
  const save = ids => call(`writeRecords(${JSON.stringify(ids.map(id => rec(id)))}, "S1", "guwahati", {})`);
  save(['OLD-REC-0001', 'OLD-REC-0002', 'OLD-REC-0003', 'OLD-REC-0004']);
  const sh = store.openById('1rVeQm7ZsLBw_OsSI6L3qBnDvrligk_v638xMDCv-z9k').getSheetByName('OD SP Bus Commuter');
  const width = clearCols || sh.getLastColumn();
  sh.getRange(4, 1, 1, width).setValues([Array(width).fill('')]);
  const fresh = Array.from({ length: newCount }, (_, i) => 'NEW-REC-000' + (i + 1));
  assert.deepStrictEqual(save(fresh).accepted, fresh);
  return { sh, ids: sh.getRange(3, 1, sh.getLastRow() - 2, 1).getValues().map(r => r[0]) };
};

test('one new record fills a blank row in the middle', () => {
  assert.deepStrictEqual(blankRowCase(0, 1).ids, ['OLD-REC-0001', 'NEW-REC-0001', 'OLD-REC-0003', 'OLD-REC-0004']);
});

test('a batch bigger than the blank gap never overwrites the records below it', () => {
  assert.deepStrictEqual(blankRowCase(0, 3).ids,
    ['OLD-REC-0001', '', 'OLD-REC-0003', 'OLD-REC-0004', 'NEW-REC-0001', 'NEW-REC-0002', 'NEW-REC-0003']);
});

test('a row that lost only its _uid still counts as used', () => {
  const { sh, ids } = blankRowCase(1, 1);
  assert.deepStrictEqual(ids, ['OLD-REC-0001', '', 'OLD-REC-0003', 'OLD-REC-0004', 'NEW-REC-0001']);
  assert.ok(sh.getRange(4, 1, 1, sh.getLastColumn()).getValues()[0].includes('GWM-T-OLD-REC-0002'), 'its answers are still there');
});

test('a batch that does not fit at the end of the grid adds rows', () => {
  const { call, store } = loadCodeGs();
  const save = ids => call(`writeRecords(${JSON.stringify(ids.map(id => rec(id)))}, "S1", "guwahati", {})`);
  const many = Array.from({ length: 997 }, (_, i) => 'OLD-REC-' + (1000 + i)); // rows 3-999 of a 1000-row grid
  save(many);
  save(['NEW-REC-0001', 'NEW-REC-0002', 'NEW-REC-0003']);
  const sh = store.openById('1rVeQm7ZsLBw_OsSI6L3qBnDvrligk_v638xMDCv-z9k').getSheetByName('OD SP Bus Commuter');
  assert.strictEqual(sh.getMaxRows(), 1002);
  assert.deepStrictEqual(sh.getRange(999, 1, 4, 1).getValues().map(r => r[0]), ['OLD-REC-1996', 'NEW-REC-0001', 'NEW-REC-0002', 'NEW-REC-0003']);
});

test('same _uid sent again is not written twice (sync retry is safe)', () => {
  const { ctx, call, store } = loadCodeGs();
  call(`writeRecords([${JSON.stringify(rec(UID1))}], "S1", "guwahati", {})`);
  const again = call(`writeRecords([${JSON.stringify(rec(UID1))}], "S1", "guwahati", {})`);
  assert.deepStrictEqual(again.accepted, [UID1], 'still acknowledged so the phone marks it synced');
  const sh = store.openById('1rVeQm7ZsLBw_OsSI6L3qBnDvrligk_v638xMDCv-z9k').getSheetByName('OD SP Bus Commuter');
  assert.strictEqual(sh.getLastRow(), 3, 'no duplicate row');
});

test('an already-saved answer is never overwritten by a later sync', () => {
  const { call, store } = loadCodeGs();
  call(`writeRecords([${JSON.stringify(rec(UID1, { s1_q9_fare: '20' }))}], "S1", "guwahati", {})`);
  call(`writeRecords([${JSON.stringify(rec(UID1, { s1_q9_fare: '999' }))}], "S1", "guwahati", {})`);
  const sh = store.openById('1rVeQm7ZsLBw_OsSI6L3qBnDvrligk_v638xMDCv-z9k').getSheetByName('OD SP Bus Commuter');
  const keys = sh.getRange(2, 1, 1, sh.getLastColumn()).getValues()[0];
  const fareCol = keys.indexOf('s1_q9_fare') + 1;
  assert.strictEqual(sh.getRange(3, fareCol).getValue(), '20');
});

test('a new answer key adds a column and keeps the old rows', () => {
  const { call, store } = loadCodeGs();
  call(`writeRecords([${JSON.stringify(rec(UID1))}], "S1", "guwahati", {})`);
  call(`writeRecords([${JSON.stringify(rec(UID2, { new_key_q: 'yes' }))}], "S1", "guwahati", {})`);
  const sh = store.openById('1rVeQm7ZsLBw_OsSI6L3qBnDvrligk_v638xMDCv-z9k').getSheetByName('OD SP Bus Commuter');
  const keys = sh.getRange(2, 1, 1, sh.getLastColumn()).getValues()[0];
  assert.ok(keys.includes('new_key_q'));
  assert.strictEqual(sh.getRange(3, 1).getValue(), UID1, 'old row still in place');
});

test('wrong PIN, inactive ID and unknown ID are all refused', () => {
  const { ctx, call } = loadCodeGs();
  seed(ctx, 'SURV-TEST-0001', '4321');
  seed(ctx, 'SURV-OFF-0002', '1111', 'guwahati', 'no');
  assert.strictEqual(call('checkLogin("SURV-TEST-0001","0000")').ok, false);
  assert.strictEqual(call('checkLogin("SURV-OFF-0002","1111")').ok, false);
  assert.strictEqual(call('checkLogin("NOBODY-9999","4321")').ok, false);
  assert.strictEqual(call('checkLogin("SURV-TEST-0001","4321")').ok, true);
});

test('an answer starting with = is stored as text, not a formula', () => {
  const { call } = loadCodeGs();
  assert.strictEqual(call('clean("=2+3")'), "'=2+3");
  assert.strictEqual(call('clean("-5")'), '-5', 'negative numbers are not changed');
  assert.strictEqual(call('clean("plain text")'), 'plain text');
  assert.strictEqual(call('clean(null)'), '');
});

test('CSV export quotes commas and double quotes correctly', () => {
  const { ctx, call } = loadCodeGs();
  call(`writeRecords([${JSON.stringify(rec(UID1, { s1_q2_to: 'Park, "Street"' }))}], "S1", "guwahati", {})`);
  const out = call(`exportTab_({sheet:"OD SP Bus Commuter"}, {survey:"guwahati"})`);
  assert.strictEqual(out.ok, true);
  assert.ok(out.csv.includes('"Park, ""Street"""'), out.csv);
});

test('export refuses the Surveyors tab', () => {
  const { ctx, call } = loadCodeGs();
  seed(ctx, 'SURV-TEST-0001', '4321');
  assert.strictEqual(call('exportTab_({sheet:"Surveyors"}, {survey:"guwahati"})').ok, false);
});

// Target check lives in doPost (the request gate), so these tests call doPost itself.
test('a Kolkata ID is refused by a Guwahati-target request, even an old one with no target', () => {
  const { ctx, parse } = loadCodeGs();
  seed(ctx, 'KOL01', '5392', 'kolkata');
  const oldApp = parse(vm.runInContext(`doPost({postData:{contents:JSON.stringify({id:'KOL01',pin:'5392',action:'verify',sheet:'OD SP Bus Commuter',uids:[]})}})`, ctx));
  assert.strictEqual(oldApp.ok, false, 'old app (no target) must not write a Kolkata ID as Guwahati');
  const guwApp = parse(vm.runInContext(`doPost({postData:{contents:JSON.stringify({id:'KOL01',pin:'5392',target:'guwahati',action:'verify',sheet:'OD SP Bus Commuter',uids:[]})}})`, ctx));
  assert.strictEqual(guwApp.ok, false, 'Guwahati app with a Kolkata ID must be refused');
});

test('a Kolkata ID is accepted by the Kolkata app (target kolkata)', () => {
  const { ctx, parse } = loadCodeGs();
  seed(ctx, 'KOL01', '5392', 'kolkata');
  const kolApp = parse(vm.runInContext(`doPost({postData:{contents:JSON.stringify({id:'KOL01',pin:'5392',target:'kolkata',action:'verify',sheet:'OD SP Bus Commuter',uids:[]})}})`, ctx));
  assert.strictEqual(kolApp.ok, true, 'Kolkata app with a Kolkata ID must work');
});

test('writeRecords refuses to write into the Surveyors tab', () => {
  // Attach/headers/export already block this name; writeRecords must block it too.
  const { ctx, call } = loadCodeGs();
  seed(ctx, 'SURV-TEST-0001', '4321');
  const out = call(`writeRecords([${JSON.stringify(rec(UID1, { sheet: 'Surveyors' }))}], "S1", "guwahati", {})`);
  assert.strictEqual(out.accepted.length, 0, 'must not accept a record for the Surveyors tab');
});

// The tourist form lets the surveyor choose 1-6 legs per person: every leg shown must also be saved.
for (const f of APPS) {
  test(`${f}: today's plan saves all 6 legs for all 10 persons`, () => {
    const src = /function keysOf\(it\)[\s\S]*?default:return\[it\.k\]\}\}/.exec(read(f))[0];
    const plan = /\{k:'tr_question19',[^\n]*?ty:'plan',rows:(\d+),persons:true\}/.exec(read(f));
    const keys = vm.runInNewContext(`const MULT=[];${src};keysOf({k:'tr_question19',ty:'plan',rows:${plan[1]},persons:true})`);
    for (const p of [1, 10]) for (let leg = 1; leg <= 6; leg++) for (const part of ['from', 'to', 'modes', 'min']) {
      assert.ok(keys.includes(`tr_question19_p${p}_${leg}_${part}`), `person ${p}, leg ${leg}, ${part} is not saved`);
    }
  });
}

// Apps: the three HTML files
for (const f of APPS) {
  test(`${f}: inline script parses`, () => {
    const html = read(f);
    const js = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');
    new vm.Script(js, { filename: f }); // throws on syntax error
  });
  test(`${f}: no raw fetch to Apps Script (every call goes through netFetch)`, () => {
    const html = read(f);
    assert.strictEqual((html.match(/await fetch\((url|DEFAULT_URL),/g) || []).length, 0);
    assert.ok(html.includes('function netFetch('));
  });
  test(`${f}: busy watchdog present (stuck sync can recover)`, () => {
    const html = read(f);
    assert.ok(html.includes('busySince=Date.now()'));
    assert.ok(html.includes('Date.now()-busySince<240000'));
  });
}

test('netFetch aborts a request that never gets an answer', async () => {
  const server = http.createServer(() => {}); // accepts, never replies
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  try {
    const html = read('index.html');
    const src = /const NET_TIMEOUT=150000;[\s\S]*?function netFetch\([^\n]*/.exec(html)[0].replace('NET_TIMEOUT=150000', 'NET_TIMEOUT=1500');
    const ctx = { fetch, AbortController, setTimeout, clearTimeout };
    vm.createContext(ctx);
    vm.runInContext(src, ctx);
    const t0 = Date.now();
    await assert.rejects(vm.runInContext(`netFetch("http://127.0.0.1:${server.address().port}/exec",{method:"POST",body:"{}"})`, ctx), { name: 'AbortError' });
    assert.ok(Date.now() - t0 < 5000);
  } finally {
    server.close();
  }
});

// Guwahati app: its own storage keys, so it never shares a queue or draft with the Kolkata app (same origin).
test('Guwahati app uses its own gwm_ keys for queue, draft and language', () => {
  const html = read('index.html');
  assert.ok(html.includes("const RK='gwm_records'"));
  for (const k of ["'kol_draft'", "'kol_keep'", "'kol_lang'"]) assert.ok(!html.includes(k), k + ' must not be used by the Guwahati app');
  assert.strictEqual((html.match(/'kol_records'/g) || []).length, 2, "'kol_records' only in the one-time move (read + write)");
});

test('one-time move sends only Guwahati records out of the shared Kolkata queue', () => {
  const html = read('index.html');
  const lsLine = /^const ls=.*$/m.exec(html)[0];
  const moveLine = /^\(function moveOwnOldRecords.*$/m.exec(html)[0];
  const store = { kol_records: JSON.stringify([
    { rec: { _uid: 'g1', resp_id: 'GWM-S01-261225-100000-AAAA' }, synced: false },
    { rec: { _uid: 'k1', resp_id: 'KOL-KOL01-261226-100000-BBBB' }, synced: false },
  ]) };
  const ctx = { RK: 'gwm_records', localStorage: {
    getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
  } };
  vm.createContext(ctx);
  vm.runInContext(lsLine + '\n' + moveLine, ctx);
  assert.deepStrictEqual(JSON.parse(store.gwm_records).map(r => r.rec._uid), ['g1']);
  assert.deepStrictEqual(JSON.parse(store.kol_records).map(r => r.rec._uid), ['k1']);
});

// ---------- phone storage and sync, run for real ----------
// Each app's own storage + sync code runs here against Code.gs, with a small stand-in for localStorage and IndexedDB.
const LSKEY = { 'index.html': ['guwahati', 'GWM', 'Guwahati'], 'kolkata/index.html': ['kolkata', 'KOL', 'Kolkata'], 'srinagar/index.html': ['srinagar', 'SRI', 'Srinagar'] };
function newPhone(quota = Infinity) {
  const local = {}, dbs = {}, broken = new Set();
  const later = (q, v) => (setImmediate(() => { q.result = v; q.onsuccess && q.onsuccess(); }), q);
  const localStorage = {
    getItem: k => (k in local ? local[k] : null),
    setItem(k, v) { if (String(v).length > quota) throw new Error('QuotaExceededError'); local[k] = String(v); },
    removeItem: k => { delete local[k]; },
  };
  const indexedDB = { open(name) {
    const db = dbs[name] || (dbs[name] = {});
    const q = {};
    setImmediate(() => {
      q.result = {
        createObjectStore() {}, close() {},
        transaction() {
          if (broken.has(name)) { broken.delete(name); throw new Error('InvalidStateError'); } // a connection the browser closed; reopening works
          const tx = { objectStore: () => ({
            put(v, k) { db[k === undefined ? v._uid : k] = JSON.parse(JSON.stringify(v)); },
            get: k => later({}, db[k]), getAll: () => later({}, Object.values(db).map(v => JSON.parse(JSON.stringify(v)))),
            delete(k) { delete db[k]; },
          }) };
          setImmediate(() => tx.oncomplete && tx.oncomplete());
          return tx;
        },
      };
      q.onsuccess();
    });
    return q;
  } };
  return { local, dbs, broken, localStorage, indexedDB };
}
// Loads one app's storage and sync code on a phone. server = loadCodeGs() result, or null for no network.
function appOn(phone, f, server) {
  const html = read(f), [city, prefix, cityName] = LSKEY[f];
  const RK = /const RK='(\w+)'/.exec(html)[1];
  const part = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i >= 0 && j > i, f + ': cannot find ' + a); return html.slice(i, j); };
  const els = {}, asked = [];
  const ctx = {
    window: {}, localStorage: phone.localStorage, indexedDB: phone.indexedDB, RK, CITY: city, CITY_NAME: cityName, PREFIX: prefix, LABELS: {}, CONFIG: { BATCH: 5 }, DEFAULT_URL: 'x',
    document: { getElementById: id => els[id] || (els[id] = { classList: { toggle() {} } }) }, esc: String, AbortController, clearTimeout, setTimeout: () => 0, console,
    authHere: () => ({ id: 'T-' + prefix, pin: '000000' }), sendHeaders_: async () => {},
    navigator: { serviceWorker: { ready: Promise.resolve({ sync: { register: async t => { phone.tags = (phone.tags || []).concat(t); } } }) } },
    fetch: async (u, o) => {
      asked.push(JSON.parse(o.body));
      if (!server) throw new Error('offline');
      server.ctx.__b = o.body;
      return { text: async () => vm.runInContext('doPost({postData:{contents:__b}})', server.ctx).text };
    },
  };
  vm.createContext(ctx);
  vm.runInContext(/^const ls=.*$/m.exec(html)[0] + '\n' + part('function counts()', '/* ---- login:') + '\n' + part('const PHT=', '/* Download/Copy CSV'), ctx);
  return { sync: () => vm.runInContext('sync()', ctx), els, asked, queue: () => JSON.parse(phone.local[RK] || '[]'), setQueue: q => { phone.local[RK] = JSON.stringify(q); }, run: s => vm.runInContext(s, ctx) };
}
const liveServer = () => { const s = loadCodeGs(); Object.values(LSKEY).forEach(([c, p]) => seed(s.ctx, 'T-' + p, '000000', c)); return s; };
const idsIn = (s, city, tab = 'OD SP Bus Commuter') => s.call(`(function(){var h=targetSS("${city}").getSheetByName("${tab}");return h&&h.getLastRow()>2?h.getRange(3,1,h.getLastRow()-2,1).getValues().map(String):[]})()`);
const many = (prefix, n, extra) => Array.from({ length: n }, (_, i) => ({ rec: rec(`${prefix}-${String(i).padStart(8, '0')}`, Object.assign({ resp_id: `${prefix}-T-${i}` }, extra)), synced: false }));

test('one phone, two cities: archived Kolkata records never reach the Guwahati sheet, or the other way round', async () => {
  for (const [a, b] of [['kolkata/index.html', 'index.html'], ['index.html', 'kolkata/index.html']]) {
    const phone = newPhone(), s = liveServer(), A = appOn(phone, a, s), B = appOn(phone, b, s);
    A.setQueue(many(LSKEY[a][1], 105));
    await A.sync();
    assert.strictEqual(idsIn(s, LSKEY[a][0]).length, 105);
    assert.strictEqual(A.queue().length, 100, 'five oldest are archived');
    await B.sync(); await B.sync();
    assert.deepStrictEqual(idsIn(s, LSKEY[b][0]), [], b + ' must not send the other city\'s records');
    assert.strictEqual((await A.run('ARCH.all()')).length, 5, 'the owner still has them');
  }
});

test('an archived record whose sheet names a city belongs to that city, whatever its number says', async () => {
  const phone = newPhone(), G = appOn(phone, 'index.html', null), K = appOn(phone, 'kolkata/index.html', null);
  await K.run(`ARCH.put([{_uid:"odd-000001",resp_id:"GWM-KOL1-1",sheet:"Household Diary Kolkata"}])`);
  assert.strictEqual((await G.run('ARCH.all()')).length, 0);
  assert.strictEqual((await K.run('ARCH.all()')).length, 1);
  // Commuter tabs have the same name in both cities: the GPS decides.
  await K.run(`ARCH.put([{_uid:"odd-000002",resp_id:"GWM-KOL1-2",sheet:"OD SP Bus Commuter",gps_lng:88.36},{_uid:"odd-000003",resp_id:"GWM-S1-3",sheet:"OD SP Bus Commuter",gps_lng:91.74}])`);
  assert.deepStrictEqual((await G.run('ARCH.all()')).map(r => r._uid), ['odd-000003']);
  assert.deepStrictEqual((await K.run('ARCH.all()')).map(r => r._uid).sort(), ['odd-000001', 'odd-000002']);
});

for (const f of APPS) {
  const [city, prefix] = LSKEY[f];
  test(`${f}: phone full while re-sending: archived copies are kept`, async () => {
    const phone = newPhone(60000), s = liveServer(), app = appOn(phone, f, s);
    const old = many(prefix, 60, { note: 'x'.repeat(2000) }).map(r => r.rec);
    await app.run(`ARCH.put(${JSON.stringify(old)})`);
    app.setQueue([]);
    await app.sync();
    const left = new Set([...(await app.run('ARCH.all()')).map(r => r._uid), ...app.queue().map(r => r.rec._uid)]);
    assert.strictEqual(left.size, 60, 'every record is still on the phone');
  });
  test(`${f}: records missing from the sheet are all sent again, in steps`, async () => {
    const phone = newPhone(), s = liveServer(), app = appOn(phone, f, s);
    await app.run(`ARCH.put(${JSON.stringify(many(prefix, 120).map(r => r.rec))})`);
    app.setQueue([]);
    for (let i = 0; i < 5; i++) await app.sync();
    assert.strictEqual(new Set(idsIn(s, city)).size, 120);
    assert.strictEqual(idsIn(s, city).length, 120, 'no duplicates');
  });
  test(`${f}: a photo that cannot be read once is tried again, not dropped`, async () => {
    const phone = newPhone(), s = liveServer(), app = appOn(phone, f, s), r = many(prefix, 1)[0];
    r.rec.hh_photo = 'stored';
    await app.run(`PHT.put("${r.rec._uid}","data:image/jpeg;base64,AA")`);
    app.setQueue([r]);
    phone.broken.add(/indexedDB\.open\('(\w+_photos)'/.exec(read(f))[1]);
    await app.sync();
    assert.strictEqual(app.queue()[0].rec.hh_photo, 'stored', 'still marked as waiting');
    await app.sync();
    assert.ok(app.asked.some(b => b.action === 'photo' && b._uid === r.rec._uid), 'sent on the next sync');
  });
  test(`${f}: offline and lost replies keep the record and never duplicate it`, async () => {
    const phone = newPhone(), s = liveServer(), off = appOn(phone, f, null);
    off.setQueue(many(prefix, 3));
    await off.sync();
    assert.strictEqual(off.queue().filter(r => !r.synced).length, 3);
    s.ctx.__b = JSON.stringify({ id: 'T-' + prefix, pin: '000000', target: city, records: off.queue().map(r => r.rec) });
    vm.runInContext('doPost({postData:{contents:__b}})', s.ctx); // written, but the phone never heard back
    const on = appOn(phone, f, s);
    await on.sync();
    assert.strictEqual(on.queue().filter(r => !r.synced).length, 0);
    assert.strictEqual(idsIn(s, city).length, 3);
  });
  test(`${f}: removed people and legs are cleared, person 1 never is`, () => {
    const line = /^ Object\.keys\(rec\)\.forEach.*$/m.exec(read(f))[0];
    const left = (people, legs) => { const r = {}; for (const p of [1, 2, 10]) for (const l of [1, 2]) r[`tr_question19_p${p}_${l}_from`] = 'x'; new Function('rec', 'personCount', 'legCount', line)(r, () => people, () => legs); return Object.keys(r).filter(k => r[k]).map(k => k.slice(14, -5)); };
    assert.deepStrictEqual(left(0, 1), ['p1_1']);
    assert.deepStrictEqual(left(2, 2), ['p1_1', 'p1_2', 'p2_1', 'p2_2']);
  });
  test(`${f}: a photo write the phone aborts gives an error, so Save works again`, async () => {
    const app = appOn(newPhone(), f, null);
    app.run(`PHT.db={transaction(){const t={objectStore:()=>({put(){}}),error:new Error('full')};Promise.resolve().then(()=>t.onabort&&t.onabort());return t}}`);
    await assert.rejects(Promise.race([app.run(`PHT.put('a','b')`), new Promise(r => setTimeout(r, 200))]), /full/);
  });
  test(`${f}: changing a price-game answer clears the later steps in every form`, () => {
    const re = eval(/const lk=el\.name\.match\((\/.*?\/)\)/.exec(read(f))[1]);
    for (const k of ['sp_red', 'tr_sp_red', 'hh_s1_sp_fare', 'hh_s3_sp_fac']) assert.strictEqual((re.exec(k + '_2') || [])[1], k);
    for (const k of ['hh_p1_2', 'tr_question19_p1_2']) assert.strictEqual(re.exec(k), null);
  });
  test(`${f}: GPS, resume and start-up behave the same in every city`, () => {
    const html = read(f);
    assert.ok(html.includes('if(hi){tryFix(false);return}'), 'falls back to network location');
    assert.ok(/visibilitychange',\(\)=>\{if\(!document\.hidden&&authHere\(\)/.test(html), 'sends when the app is shown again');
    assert.ok(html.includes('showAuth();startGeo();if(authHere()&&ls.get(RK,[]).some(r=>!r.synced||r.rec.hh_photo))sync();'), 'sends pending records and photos at start-up');
    assert.ok(html.includes('Math.min(backoff*2,60000)'), 'retries within a minute');
  });
}

for (const f of ['sw.js', 'kolkata/sw.js', 'srinagar/sw.js']) {
  test(`${f}: every offline file exists (one missing file would stop the update)`, () => {
    const list = eval(/const SHELL = (\[.*?\])/.exec(read(f))[1]);
    for (const x of list) assert.ok(fs.existsSync(path.join(ROOT, path.dirname(f), x)), x);
  });
  test(`${f}: a server error page never replaces the offline form`, async () => {
    const on = {}, cache = {};
    let net = async () => ({ ok: true, body: 'FORM', clone() { return this; } });
    const c = { put: async (q, r) => { cache[q.url] = r; }, addAll: async () => {} };
    const ctx = { self: { addEventListener: (n, h) => { on[n] = h; }, skipWaiting() {}, clients: {} }, location: { origin: 'http://a' }, URL, fetch: q => net(q), caches: { open: async () => c, match: async q => cache[q.url], keys: async () => [] } };
    vm.createContext(ctx);
    vm.runInContext(read(f).replace(/^\uFEFF/, ''), ctx);
    assert.ok(/fetch\(e\.request, \{ cache: 'no-cache' \}\)/.test(read(f)) && /new Request\(u, \{ cache: 'reload' \}\)/.test(read(f)), 'a new version is not held back by the browser cache');
    const get = async () => { let p; on.fetch({ request: { url: 'http://a/x', method: 'GET' }, respondWith: x => { p = x; } }); const r = await p; await new Promise(z => setImmediate(z)); return r.body; };
    assert.strictEqual(await get(), 'FORM');
    net = async () => ({ ok: false, body: 'ERROR', clone() { return this; } });
    assert.strictEqual(await get(), 'FORM', 'the saved form is shown instead of the error');
    net = async () => { throw new Error('offline'); };
    assert.strictEqual(await get(), 'FORM');
  });
}

test('every write is flushed to the sheet before the lock is released', () => {
  const s = loadCodeGs(), log = [];
  s.ctx.SpreadsheetApp.flush = () => log.push('flush');
  s.ctx.LockService = { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => log.push('release') }) };
  s.ctx.photoUrl_ = () => 'https://drive.google.com/x';
  vm.runInContext('photoUrl_=function(){return "https://drive.google.com/x"}', s.ctx);
  seed(s.ctx, 'S1', '000000');
  const post = b => { s.ctx.__b = JSON.stringify(Object.assign({ id: 'S1', pin: '000000', target: 'guwahati' }, b)); return s.parse(vm.runInContext('doPost({postData:{contents:__b}})', s.ctx)); };
  assert.ok(post({ action: 'headers', sheet: 'New tab', keys: ['_uid'], labels: ['ID'] }).ok);
  assert.ok(post({ records: [rec(UID1)] }).ok);
  assert.ok(post({ action: 'photo', sheet: 'OD SP Bus Commuter', _uid: UID1, photo: 'data:image/jpeg;base64,AA' }).ok);
  assert.deepStrictEqual(log.filter((x, i) => x !== log[i - 1]), ['flush', 'release', 'flush', 'release', 'flush', 'release']);
});

test('read API: column codes are the headers, rows start at row 3, helper tabs are not listed', () => {
  const s = loadCodeGs({ READ_TOKEN: 't' });
  s.call(`writeRecords([${JSON.stringify(rec(UID1))},${JSON.stringify(rec(UID2))}], "S1", "guwahati", {_uid:"Unique ID"})`);
  vm.runInContext('targetSS("guwahati").insertSheet("Dashboard").getRange(1,1,3,1).setValues([["a"],["b"],["c"]])', s.ctx);
  assert.deepStrictEqual(s.call('listTabs("guwahati")'), [{ name: 'OD SP Bus Commuter', rows: 2 }]);
  const out = s.call('readRows("guwahati","OD SP Bus Commuter",0,1000)');
  assert.strictEqual(out.headers[0], '_uid');
  assert.strictEqual(out.total, 2);
  assert.deepStrictEqual(out.rows.map(r => r[0]), [UID1, UID2]);
  assert.deepStrictEqual(s.call('readRows("guwahati","OD SP Bus Commuter",1,1000)').rows.map(r => r[0]), [UID2]);
});

for (const f of APPS) {
  test(`${f}: the thank-you token is optional and runs only after the survey is stored`, () => {
    const html = read(f), src = /<script src="([^"]*fx\.js)"/.exec(html)[1];
    assert.ok(fs.existsSync(path.join(ROOT, path.dirname(f), src)));
    assert.ok(read(path.join(path.dirname(f), 'sw.js')).includes(`'${src}'`), 'kept for offline use');
    assert.ok(html.indexOf('window.cheer?.(') > html.indexOf('R.push({rec,synced:false})'), 'optional call, after the save');
  });
}

test('the save card counts one surveyor, one day, and names the number correctly', () => {
  const src = read('fx.js'), pick = n => new RegExp('^  const ' + n + ' = (.*);$', 'm').exec(src)[1];
  const nth = eval(pick('nth')), mine = eval(pick('mine'));
  assert.deepStrictEqual([1, 2, 3, 4, 10, 11, 12, 13, 21, 22, 101, 111].map(nth), ['1st', '2nd', '3rd', '4th', '10th', '11th', '12th', '13th', '21st', '22nd', '101st', '111th']);
  const q = [['A', '2026-12-28'], ['A ', '2026-12-28'], ['B', '2026-12-28'], ['A', '2026-12-27']].map(([surveyor_name, date]) => ({ rec: { surveyor_name, date } }));
  assert.strictEqual(mine(q, 'A', '2026-12-28').length, 2);
});

test('a very quick survey is questioned, never blocked, and a normal one is not asked', async () => {
  const src = 'const FAST = ' + /const FAST = (\d+);/.exec(read('fx.js'))[1] + ';' + read('fx.js').slice(read('fx.js').indexOf('  window.tooFast = ')), a = 0, b = src.indexOf('  // Called after a survey is safely stored');
  const make = answer => { const asked = [], window = {}; new Function('window', 'document', 'confirm', src.slice(a, b))(window, { createElement: () => ({}) }, t => { asked.push(t); return answer; }); return { ask: s => window.tooFast(new Date(Date.now() - s * 1000).toISOString()), raw: window.tooFast, asked }; };
  const yes = make(true), no = make(false);
  assert.strictEqual(await no.ask(100), false);
  assert.strictEqual(await yes.ask(100), true);
  assert.ok(/1 min 40 sec/.test(yes.asked[0]) && !/3 min/.test(yes.asked[0]), 'says the time taken, not the limit');
  assert.strictEqual(await no.ask(200), true);
  assert.strictEqual(no.asked.length, 1);
  assert.strictEqual(await no.raw(undefined), true, 'a missing start time never blocks a save');
  for (const f of APPS) { const h = read(f); assert.ok(h.indexOf('window.tooFast(A._first||A._start)') < h.indexOf('R.push({rec,synced:false})')); }
});

test('the voyage moves one terminal for every three careful surveys, and goes round again', () => {
  const src = read('fx.js'), a = src.indexOf('  const STOP = '), b = src.indexOf('  const LINES = [');
  const v = new Function('window', 'FAST', src.slice(a, b) + '; return voyage;')({ STOPS: ['A', 'B'] }, 180000);
  assert.deepStrictEqual([1, 2, 3, 4, 6, 7, 9].map(v), ['Next stop A: 2 careful surveys away.', 'Next stop A: 1 careful survey away.', 'You have reached A!', 'Next stop B: 2 careful surveys away.', 'You have reached B!', 'Next stop A: 2 careful surveys away.', 'You have reached A!']);
  for (const f of APPS) assert.ok(/window\.STOPS=TERM(\.map\(shown\))?;/.test(read(f)), f);
});

// GPS, run for real with a stand-in phone and a clock the test controls.
function gpsOn(f) {
  const html = read(f), part = (a, b) => html.slice(html.indexOf(a), html.indexOf(b, html.indexOf(a)));
  const st = { now: Date.parse('2026-12-28T05:00:00Z'), get: [], timers: [], watch: null };
  class D extends Date { constructor(...a) { super(...(a.length ? a : [st.now])); } static now() { return st.now; } }
  const L = {};
  const ctx = { Date: D, F: {}, say() {}, console, CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o.detail; } },
    window: { addEventListener: (t, h) => { L[t] = h; }, dispatchEvent: e => L[e.type](e) }, document: { hidden: false, getElementById: () => null, addEventListener() {} },
    navigator: { geolocation: { clearWatch() {}, watchPosition: (ok, no) => { st.watch = { ok, no }; return 1; }, getCurrentPosition: (ok, no) => st.get.push({ ok, no }) } },
    setInterval: (h, ms) => st.timers.push({ h, ms, every: ms, at: st.now + ms }), setTimeout: (h, ms) => st.timers.push({ h, at: st.now + ms }), clearInterval: i => { st.timers[i - 1].h = null; }, clearTimeout: i => { st.timers[i - 1].h = null; } };
  vm.createContext(ctx);
  vm.runInContext(part("let GEO={lat", '/* ---- render') + '\nstartGeo();', ctx);
  st.tick = ms => { for (let e = st.now + ms; st.now < e;) { st.now += 100; st.timers.forEach(t => { if (t.h && t.at <= st.now) { const h = t.h; if (t.every) t.at += t.every; else t.h = null; h(); } }); } };
  st.fix = (lat, acc, ageMs = 0) => ({ coords: { latitude: lat, longitude: 91, accuracy: acc }, timestamp: st.now - ageMs });
  st.geo = () => JSON.parse(vm.runInContext('JSON.stringify(GEO)', ctx));
  st.run = s => vm.runInContext(s, ctx);
  return st;
}
for (const f of APPS) {
  test(`${f}: GPS keeps the sharper reading and the time it was really measured`, () => {
    const g = gpsOn(f);
    g.watch.ok(g.fix(26.1, 5, 40000));
    assert.strictEqual(Date.parse(g.geo().t), g.now - 40000, 'an older fix is not passed off as new');
    g.watch.ok(g.fix(26.1, 5)); g.tick(1000); g.watch.ok(g.fix(26.9, 2000));
    assert.strictEqual(g.geo().lat, 26.1, 'a rough reading does not replace a sharp one');
    g.tick(60000); g.watch.ok(g.fix(26.9, 60));
    assert.strictEqual(g.geo().lat, 26.9, 'but a newer place wins once the sharp one is old');
  });
  test(`${f}: a short loss of signal does not lock the form, a long one does`, () => {
    const g = gpsOn(f);
    g.watch.ok(g.fix(26.1, 5)); g.tick(30000); g.watch.no({ code: 3 });
    assert.strictEqual(g.geo().status, 'ok');
    g.tick(600000); g.watch.no({ code: 3 });
    assert.strictEqual(g.geo().status, 'unavailable');
  });
  test(`${f}: Save takes a fresh reading when the last one is old, and never waits more than 8 seconds`, async () => {
    const g = gpsOn(f);
    g.watch.ok(g.fix(26.1, 5)); g.tick(300000); g.get.length = 0;
    let done = 0;
    g.run('freshFix()').then(() => { done = 1; });
    await null; assert.strictEqual(done, 0);
    g.get.at(-1).ok(g.fix(26.5, 6)); g.tick(300); await new Promise(r => setImmediate(r));
    assert.strictEqual(done, 1); assert.strictEqual(g.geo().lat, 26.5, 'the place of this survey, not of the last one');
    g.tick(300000); done = 0; g.run('freshFix()').then(() => { done = 1; });
    g.tick(8200); await new Promise(r => setImmediate(r));
    assert.strictEqual(done, 1, 'no signal: the save still goes ahead');
    g.watch.ok(g.fix(26.5, 2000)); done = 0; g.run('freshFix()').then(() => { done = 1; }); await new Promise(r => setImmediate(r));
    assert.strictEqual(done, 1, 'approximate location only: no pointless wait');
  });
}

test('the boarding pass shows only the two terminals, in full in every language, and says it is no ticket', () => {
  const src = read('fx.js'), a = src.indexOf('  const PASS = {'), b = src.indexOf('  const LOCAL = ');
  const P = new Function(src.slice(a, b) + '; return PASS;')();
  assert.deepStrictEqual(Object.keys(P), ['as', 'bn', 'ur', 'hi', 'en']);
  for (const l of Object.values(P)) for (const k of ['name', 'head', 'from', 'to', 'thanks', 'note']) assert.ok(l[k]);
  const code = src.slice(b, src.indexOf('// "3 today" pill'));
  assert.deepStrictEqual([...new Set(code.match(/rec\.\w+/g))], ['rec.s1_question18_term_o', 'rec.s1_question19_term_d']);
  assert.ok(!/localStorage|fetch\(/.test(code), 'kept nowhere, sent nowhere');
});

// ---------- questions, as in the approved questionnaires (Final_Formats_print_ready, December 2026) ----------
function formOf(f, A) {
  const h = read(f).replace(/\r/g, ''), a = h.indexOf('<script>\n{') + 10, b = h.indexOf('\nlet A=ls.get(', a);
  const none = { getElementById: () => null, querySelectorAll: () => [], querySelector: () => null, addEventListener() {} };
  const ctx = { localStorage: { getItem: () => null, setItem() {} }, document: none, window: { addEventListener() {} }, navigator: {}, console, A };
  vm.createContext(ctx);
  return vm.runInContext(`(()=>{${h.slice(a, b)}\n${/^.*PLACES_TOUR *=.*$/m.exec(h)[0]}
    const v=x=>typeof x==='function'?x(A):x;
    return JSON.stringify(spec(A).filter(s=>!s.show||s.show(A)).flatMap(s=>s.items.filter(i=>!i.show||i.show(A)).map(i=>({k:i.k,n:v(i.n),t:v(i.t),ty:i.ty,o:v(i.o)}))))})()`, ctx);
}
const form = (f, A) => JSON.parse(formOf(f, A));
for (const f of APPS) {
  test(`${f}: a tourist who fails the screening is not interviewed`, () => {
    const keys = A => form(f, A).map(i => i.k);
    for (const A of [{ mode: 'tourist', tr_s1: 'No' }, { mode: 'bus', scr_local: 'No', tr_s1: 'Yes', tr_s2: 'No' }]) assert.ok(keys(A).every(k => ['scr_local', 'tr_s1', 'tr_s2'].includes(k)), 'only the screening is left');
    assert.ok(keys({ mode: 'tourist', tr_s1: 'Yes', tr_s2: 'Yes' }).includes('tr_question12'));
    assert.ok(keys({ mode: 'bus', scr_local: 'Yes', tr_s1: 'No' }).includes('s1_question1_from'), 'a local is not affected');
    assert.ok(/if\(stopTour\(A\)\)\{say\([^)]*\);return\}\r?\n const items=visibleItems/.test(read(f)), 'and cannot be saved');
  });
  test(`${f}: fare, waiting time, first and last mile are asked as Q7 to Q10, with waiting time in bands`, () => {
    for (const mode of f.startsWith('srinagar') ? ['bus', 'ipt', 'riverfront'] : ['bus', 'metro', 'rail', 'ipt', 'ghat', 'ferry']) {
      const q = form(f, { mode, scr_local: 'Yes' }), x = mode === 'ferry' ? ['fer_fare', 'fer_question10', 'fer_question7', 'fer_question8'] : ['s1_question9_fare', 's1_question10', 's1_question7', 's1_question8'];
      const at = x.map(k => q.findIndex(i => i.k === k));
      assert.deepStrictEqual(at, [0, 1, 2, 3].map(i => at[0] + i), mode);
      assert.deepStrictEqual(at.map(i => q[i].n), [7, '8A/8B', 9, 10], mode);
      assert.strictEqual(q[at[1]].o.length, 8, mode);
    }
  });
  test(`${f}: tourist Q9 is a mode code, and the car question follows a Yes`, () => {
    const leg = f.startsWith('srinagar') ? 'tr_question19b_leg' : 'tr_b_leg';
    const A = { mode: 'tourist', tr_s1: 'Yes', tr_s2: 'Yes', tr_c18_mode: 'Other', tr_question18_mode: 'Other', [leg]: 'Leg 1', tr_b_att: 'Faster for this leg' };
    assert.strictEqual(form(f, A).find(i => i.k === 'tr_question23').ty, 'select');
    const asks = x => form(f, Object.assign({}, A, x)).some(i => i.k === 'tr_b_car');
    assert.strictEqual(asks({ tr_sp_ba_1: 'No', tr_sp_ba_2: 'No' }), false);
    assert.strictEqual(asks({ tr_sp_ba_1: 'No', tr_sp_ba_2: 'Yes' }), true);
    assert.strictEqual(asks({ tr_sp_bb_1: 'Yes' }), false, 'a Yes left over from another choice does not count');
  });
}
test('options that differ between forms follow the questionnaire', () => {
  const o = (f, A, k) => form(f, A).find(i => i.k === k).o, L = 'Ladies-only compartments / ferries', com = 'More comfort, convenience and safety';
  const K = 'kolkata/index.html', R = 'srinagar/index.html', G = 'index.html', loc = (mode, x) => Object.assign({ mode, scr_local: 'Yes' }, x);
  assert.strictEqual(o(K, loc('metro'), 's1_question15_problem')[0], 'Traffic jam on way to metro station');
  assert.strictEqual(o(K, loc('rail'), 's1_question15_problem')[0], 'Traffic jam on way to station');
  for (const m of ['metro', 'rail', 'ipt']) assert.ok(o(K, loc(m, { s2_question23_attract: com }), 's2_question23_fac').includes(L), m);
  assert.ok(!o(K, loc('bus', { s2_question23_attract: com }), 's2_question23_fac').includes(L));
  assert.ok(!o(K, loc('ipt'), 's1_question11_why').includes('Free') && o(K, loc('bus'), 's1_question11_why').includes('Free'));
  assert.ok(!o(R, loc('riverfront'), 's1_question11_why').includes('Free') && o(R, loc('bus'), 's1_question11_why').includes('Free'));
  assert.ok(!o(G, loc('ferry', { fer_attr: com }), 'fer_fac').includes('Assured Seating'));
  assert.ok(o(R, { mode: 'hh', hh_people: '1', hh_s1_lk: 'Yes', hh_s1_at: com }, 'hh_s1_fac').includes(L));
  assert.ok(form(R, loc('riverfront')).some(i => i.k === 's1_question6_mode'));
});

// ---------- a clean start for every survey ----------
for (const f of APPS) {
  test(`${f}: the first answer starts the clock and the start location, and both leave with the form`, () => {
    const h = read(f).replace(/\r/g, ''), ctx = { A: {}, GEO: { status: 'ok', lat: 1, lng: 2 }, fixAge: () => 0 };
    vm.createContext(ctx);
    vm.runInContext(/^function markStart.*$/m.exec(h)[0], ctx);
    ctx.markStart();
    assert.ok(Date.now() - Date.parse(ctx.A._first) < 5000);
    assert.strictEqual(ctx.A._at.lat, 1);
    ctx.GEO.lat = 9; ctx.A._first = 'kept'; ctx.markStart();
    assert.strictEqual(ctx.A._first + ctx.A._at.lat, 'kept1', 'later answers change neither');
    ctx.A = {}; ctx.fixAge = () => 3e5; ctx.markStart();
    assert.strictEqual(ctx.A._at, undefined, 'an old fix is not a start location');
    assert.ok(!/\bSTART\b/.test(h.slice(h.indexOf('<script>'))), 'nothing about the start is kept outside the form');
    assert.ok(/Date\.parse\(A\._start\)>864e5/.test(h), 'the one-day ID check still counts from when the form was made');
  });
  test(`${f}: every survey carries the app version, the phone and its number`, () => {
    const h = read(f), v = /const VERSION = '([^']+)'/.exec(read(f.replace('index.html', 'sw.js')))[1];
    assert.strictEqual(/const APP_VERSION='([^']+)'/.exec(h)[1], v, 'same version as sw.js');
    assert.ok(h.indexOf("_seq',seq)") > h.indexOf('R.push({rec,synced:false})'), 'a survey that was not stored uses no number');
  });
}

test('index.html: the IIT terminal is shown as IIT/Amingaon and still saved as IIT', () => {
  const ctx = {}; vm.createContext(ctx);
  const shown = vm.runInContext(/^const shown=(.*);\r?$/m.exec(read('index.html'))[1], ctx);
  assert.strictEqual(shown('IIT'), 'IIT/Amingaon');
  assert.strictEqual(shown('between IIT and IIT/Amingaon?'), 'between IIT/Amingaon and IIT/Amingaon?');
  assert.strictEqual(shown('Pandu Port'), 'Pandu Port');
  assert.ok(form('index.html', { mode: 'bus', scr_local: 'Yes' }).find(i => i.k === 's1_question18_term_o').o.includes('IIT'), 'the value in the sheet does not change');
});

// ---------- no survey stays hidden ----------
const postTo = (s, body) => s.call(`JSON.parse(doPost({postData:{contents:${JSON.stringify(JSON.stringify(body))}}}).text)`);
test('a filter left on a tab is cleared when a survey arrives, over all rows, and never costs a survey', () => {
  const s = loadCodeGs(); seed(s.ctx, 'T1', '111111');
  const send = uid => postTo(s, { id: 'T1', pin: '111111', records: [rec(uid)] });
  assert.strictEqual(send('uid-0000001').ok, true);
  const tab = n => vm.runInContext(`targetSS("guwahati").getSheetByName("${n}")`, s.ctx), sh = tab('OD SP Bus Commuter');
  sh.getRange(1, 1, 3, 5).createFilter().hides = true;
  let out = send('uid-0000002');
  assert.deepStrictEqual(out.accepted, ['uid-0000002']);
  assert.strictEqual(out.sheets, undefined, 'nothing internal goes to the phone');
  assert.ok(sh.filter && !sh.filter.hides, 'buttons stay, nothing is hidden');
  assert.deepStrictEqual([sh.filter.getRange().getRow(), sh.filter.getRange().getNumRows(), sh.filter.getRange().getNumColumns()], [1, 4, 5], 'covers the new row');
  sh.getFilter = () => { throw Error('service error'); };
  assert.deepStrictEqual(send('uid-0000003').accepted, ['uid-0000003']);
  delete sh.getFilter;
});
test('the hourly run shows hidden rows on response tabs and leaves the dashboards alone', () => {
  const s = loadCodeGs(); seed(s.ctx, 'T1', '111111');
  postTo(s, { id: 'T1', pin: '111111', records: [rec('uid-0000001')] });
  const dash = vm.runInContext('targetSS("guwahati").insertSheet("Dashboard")', s.ctx); dash.getRange(1, 1, 3, 2).setValues([['a', 'b'], ['c', 'd'], ['e', 'f']]);
  dash.getRange(1, 1, 3, 2).createFilter().hides = true;
  const sh = vm.runInContext('targetSS("guwahati").getSheetByName("OD SP Bus Commuter")', s.ctx); sh.getRange(1, 1, 3, 5).createFilter().hides = true;
  vm.runInContext('hideUnusedColumns()', s.ctx);
  assert.ok(sh.rowsShown && !sh.filter.hides);
  assert.ok(!dash.rowsShown && dash.filter.hides);
});

test('the first surveys of a tab open the columns they have answers in, and an error there costs no survey', () => {
  const s = loadCodeGs(); seed(s.ctx, 'T1', '111111');
  const send = (uid, extra) => postTo(s, { id: 'T1', pin: '111111', records: [rec(uid, extra)] });
  send('uid-0000001', { q_a: 'x', q_b: '', q_c: 'z' });
  const sh = vm.runInContext('targetSS("guwahati").getSheetByName("OD SP Bus Commuter")', s.ctx), head = sh.getRange(2, 1, 1, sh.getLastColumn()).getValues()[0];
  const open = () => new Set(sh.shown.flatMap(([a, n]) => Array.from({ length: n }, (_, i) => head[a - 1 + i])));
  assert.ok(open().has('q_a') && open().has('q_c') && open().has('_uid'));
  assert.ok(!open().has('q_b'), 'a column without an answer stays hidden');
  sh.showColumns = () => { throw Error('service error'); };
  assert.deepStrictEqual(send('uid-0000002', { q_b: 'y' }).accepted, ['uid-0000002']);
});

test('the hourly run brings back a hidden tab, and a tab without surveys shows all its questions', () => {
  const s = loadCodeGs(); seed(s.ctx, 'T1', '111111');
  postTo(s, { id: 'T1', pin: '111111', records: [rec('uid-0000001', { q_a: 'x', q_b: '' })] });
  const at = n => vm.runInContext(`targetSS("guwahati").getSheetByName("${n}")`, s.ctx), sh = at('OD SP Bus Commuter');
  sh.tabHidden = true;
  vm.runInContext('e=targetSS("guwahati").insertSheet("OD SP IPT Commuter");e.getRange(1,1,2,3).setValues([["ID","Q1","Q2"],["_uid","q_1","q_2"]]);e.getLastRow=()=>1000', s.ctx); // formula cells below the headers
  vm.runInContext('hideUnusedColumns()', s.ctx);
  assert.strictEqual(sh.tabHidden, false);
  const col = sh.getRange(2, 1, 1, sh.getLastColumn()).getValues()[0].indexOf('q_b') + 1;
  assert.ok(sh.hid.some(([a, n]) => a <= col && col < a + n), 'a column without answers is still hidden where there are surveys');
  assert.strictEqual(at('OD SP IPT Commuter').hid, undefined);
});
test('a busy tab opens new answer columns too, and the lock is free before the display work', () => {
  const s = loadCodeGs(), log = []; seed(s.ctx, 'T1', '111111');
  const many = Array.from({ length: 50 }, (_, i) => i);
  for (let b = 0; b < 5; b++) postTo(s, { id: 'T1', pin: '111111', records: many.map(i => rec(`uid-${b}-${i}-00000`)) });
  const sh = vm.runInContext('targetSS("guwahati").getSheetByName("OD SP Bus Commuter")', s.ctx);
  assert.ok(sh.getLastRow() > 200); sh.shown = [];
  s.ctx.LockService = { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => log.push('free') }) };
  const show = sh.showColumns; sh.showColumns = function (a, n) { log.push('show'); return show.call(this, a, n); };
  postTo(s, { id: 'T1', pin: '111111', records: [rec('uid-new-000001', { q_new: 'y' })] });
  const col = sh.getRange(2, 1, 1, sh.getLastColumn()).getValues()[0].indexOf('q_new') + 1;
  assert.ok(sh.shown.some(([a, n]) => a <= col && col < a + n));
  assert.strictEqual(log[0], 'free');
});

// ---------- sync never stops ----------
for (const f of APPS) {
  const [city, prefix] = LSKEY[f], bus = n => many(prefix, n);
  test(`${f}: one bad record does not hold up the surveys behind it`, async () => {
    const s = liveServer(), p = newPhone(), app = appOn(p, f, s);
    vm.runInContext('w0=writeRecords;writeRecords=function(r,a,b,c){if(r.some(x=>x.bad))throw Error("cannot write");return w0(r,a,b,c)}', s.ctx);
    const q = bus(12); q[2].rec.bad = 'x'; app.setQueue(q);
    await app.sync();
    assert.strictEqual(idsIn(s, city).length, 11);
    assert.deepStrictEqual(app.queue().filter(r => !r.synced).map(r => r.rec._uid), [q[2].rec._uid], 'the bad one stays on the phone');
  });
  test(`${f}: an unexpected error frees the sync, and the minute timer starts it again`, async () => {
    const s = liveServer(), p = newPhone(), app = appOn(p, f, s); app.setQueue(bus(2));
    app.run('v0=verifySynced;verifySynced=async()=>{throw Error("storage")}');
    await app.sync();
    assert.strictEqual(app.run('busy'), false);
    app.run('verifySynced=v0;heartbeat()'); await new Promise(z => setTimeout(z, 60));
    assert.strictEqual(app.queue().filter(r => !r.synced).length, 0);
    const n = app.asked.length; app.run('heartbeat()'); await new Promise(z => setTimeout(z, 20));
    assert.strictEqual(app.asked.length, n, 'nothing waiting, nothing asked');
    assert.ok(/setInterval\(heartbeat,60000\)/.test(read(f)));
  });
  test(`${f}: with the app closed the browser sends the surveys, and the next open doubles nothing`, async () => {
    const s = liveServer(), p = newPhone(), q = bus(7); q[0].rec.hh_photo = 'data:image/jpeg;base64,AAAA';
    const off = appOn(p, f, null); off.setQueue(q); await off.sync();
    await new Promise(z => setTimeout(z, 20));
    assert.ok(p.tags.includes('send'));
    const on = {}, sent = [], ctx = { self: { addEventListener: (n, h) => { on[n] = h; }, clients: {} }, caches: {}, location: {}, URL, Request: class {}, indexedDB: p.indexedDB,
      fetch: async (u, o) => { sent.push(o.body); s.ctx.__b = o.body; const t = vm.runInContext('doPost({postData:{contents:__b}})', s.ctx).text; return { json: async () => JSON.parse(t) }; } };
    vm.createContext(ctx); vm.runInContext(read(f.replace('index.html', 'sw.js')).replace(/^\uFEFF/, ''), ctx);
    let done; on.sync({ tag: 'send', waitUntil: x => { done = x; } }); await done;
    assert.strictEqual(idsIn(s, city).length, 7);
    assert.ok(!sent.join('').includes('base64,AAAA'), 'the photo waits for the app');
    const open = appOn(p, f, s); await open.sync();
    assert.strictEqual(idsIn(s, city).length, 7);
    assert.strictEqual(open.queue().filter(r => !r.synced).length, 0);
    assert.strictEqual(p.dbs[city + '_outbox'].now, undefined, 'PIN and answers do not stay in the outbox');
  });
  test(`${f}: a phone without a service worker, or with a stuck database, still syncs`, async () => {
    for (const broken of ['navigator.serviceWorker.ready=new Promise(()=>{})', 'navigator.serviceWorker=undefined', 'OUT.open=()=>new Promise(()=>{});setTimeout=f=>{f();return 0}']) {
      const s = liveServer(), app = appOn(newPhone(), f, s); app.setQueue(bus(2)); app.run(broken);
      await app.sync();
      assert.strictEqual(idsIn(s, city).length, 2, broken);
    }
  });
  test(`${f}: a wrong PIN or a refused record is tried again`, () => {
    const h = read(f);
    assert.ok(h.includes('rq||waiting())retryT='));
    assert.ok(/function heartbeat\(\)\{if\(waiting\(\)&&authHere\(\)/.test(h));
  });
}

test('a renamed tab keeps getting its surveys, and no second tab appears', () => {
  const s = loadCodeGs(); seed(s.ctx, 'S1', '111111', 'srinagar');
  const N = 'OD SP Riverfront AN Local', send = b => postTo(s, Object.assign({ id: 'S1', pin: '111111', target: 'srinagar' }, b));
  send({ records: [rec('uid-0000001', { sheet: N })] });
  const ss = vm.runInContext('targetSS("srinagar")', s.ctx), sh = ss.getSheetByName(N); sh.gid = 1920751352;
  const byName = ss.getSheetByName; ss.getSheetByName = n => (n === N ? null : byName(n)); ss.insertSheet = () => { throw Error('a second tab'); }; // renamed in Google Sheets
  assert.deepStrictEqual(send({ records: [rec('uid-0000002', { sheet: N })] }).accepted, ['uid-0000002']);
  assert.strictEqual(sh.getLastRow(), 4);
  assert.deepStrictEqual(send({ action: 'verify', sheet: N, uids: ['uid-0000001', 'uid-0000002'] }).missing, [], 'phones do not send old surveys again');
});
test('every tab the apps write to is known by its id', () => {
  for (const f of APPS) {
    const h = read(f), city = LSKEY[f][0], ids = vm.runInContext('TAB_IDS', loadCodeGs().ctx)[city];
    const names = new Set([...h.matchAll(/"?sheet"?: ?["']((?:OD SP|Tourist|Household)[^"']*)["']/g), ...h.matchAll(/'((?:Tourist|Household Diary) [^']*(?:Guwahati|Kolkata|Srinagar))'/g)].map(m => m[1]));
    assert.ok(names.size >= 5);
    names.forEach(n => assert.ok(ids[n], f + ': ' + n));
  }
});

// ---------- runner ----------
(async () => {
  let pass = 0, fail = 0;
  for (const t of tests) {
    try {
      await t.fn();
      pass++;
      console.log('PASS  ' + t.name);
    } catch (e) {
      fail++;
      console.log('FAIL  ' + t.name + '\n      ' + String(e.message || e).split('\n')[0]);
    }
  }
  console.log(`\n${pass} passed, ${fail} failed (of ${tests.length})`);
  process.exit(fail ? 1 : 0);
})();
