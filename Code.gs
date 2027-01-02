// Guwahati OD-SP survey receiver (Google Apps Script).
// Bind this to a NEW Google Sheet (not the Srinagar one).
// Setup: Extensions > Apps Script > paste this > Deploy > New deployment > Web app
//        Execute as: Me | Who has access: Anyone > copy the /exec URL into the app's Records dialog.
// Surveyors log in with ID + PIN. Their rows live in the "Surveyors" tab (created on first run).
// Surveyors need NO Google account: the script writes to the sheet as you (Execute as: Me).

// Bump this on every deploy. The health check (open /exec) shows it, so you can see which version is live.
const CODE_VERSION = '2027-01-02-tabid';
const UID_RE = /^[A-Za-z0-9-]{8,80}$/; // accepted record id (crypto.randomUUID or fallback)
const MAX_BATCH = 50;                  // phone sends 20 per request
const SURV_TAB = 'Surveyors';          // columns: id | pin | name | active (yes/no) | fails | survey (guwahati/kolkata/srinagar)

// Each city writes to its OWN Google Sheet. The survey comes from the surveyor's row (column F),
// NOT from the phone, so a Kolkata ID can never write into the Guwahati sheet.
// Surveyors login always lives in the Guwahati sheet (the bound one).
const TARGET_SHEETS = {
  guwahati: '1rVeQm7ZsLBw_OsSI6L3qBnDvrligk_v638xMDCv-z9k', // Guwahati OD-SP Responses
  kolkata: '1jBqOrjchaCrHJe34EmXnncyUWVJEBguoVDesMnZywBQ',  // Kolkata OD-SP Responses
  srinagar: '1FtLHhirflbG2zFpwuuxxXFzw5dYRk3rKg6lXrHxrDgg'  // Srinagar OD-SP Responses
};
// Each survey tab by its permanent id. A tab can be renamed in Google Sheets: phones go on using the name on the left.
// (2 Jan: a renamed tab made the server start a second one, and phones sent their old surveys again into it.)
const TAB_IDS = {
  guwahati: { 'Household Diary Guwahati': 981034548, 'Tourist OD Guwahati': 1123071747, 'OD SP Ferry Commuter': 1059794989, 'OD SP Bus Commuter': 1586228829,
    'OD SP Metro Commuter': 1084043710, 'OD SP Rail Commuter': 1727334508, 'OD SP IPT Commuter': 1941767590, 'OD SP Ghat_AN': 2064708342,
    'Tourist Bus Guwahati': 281710013, 'Tourist IPT Guwahati': 86327958, 'Tourist Ferry Guwahati': 1033508468, 'Tourist Ghat Guwahati': 705863681,
    'Tourist Metro Guwahati': 1180882451, 'Tourist Rail Guwahati': 1675059465 },
  kolkata: { 'Household Diary Kolkata': 469620982, 'Tourist OD Kolkata': 830632431, 'OD SP Ferry Commuter': 1569350450, 'OD SP Bus Commuter': 878483536,
    'OD SP Metro Commuter': 598299222, 'OD SP Rail Commuter': 90204708, 'OD SP IPT Commuter': 60702700, 'OD SP Ghat': 1275698228,
    'Tourist Bus Kolkata': 2118533915, 'Tourist IPT Kolkata': 61742168, 'Tourist Ferry Kolkata': 519095478, 'Tourist Ghat Kolkata': 1113465535,
    'Tourist Metro Kolkata': 429195750, 'Tourist Rail Kolkata': 546133241 },
  srinagar: { 'Household Diary Srinagar': 539585936, 'Tourist OD Srinagar': 1400302352, 'OD SP Riverfront AN Local': 1920751352, 'OD SP Bus Commuter': 1567154885,
    'OD SP IPT Commuter': 204050700, 'Tourist Bus Srinagar': 895259148, 'Tourist IPT Srinagar': 1198801659, 'Tourist Riverfront Srinagar': 672009425 },
};
// The tab for a name the app sends: by id, then by name (a deleted tab, or one not listed above).
function tab_(survey, name) {
  const ss = targetSS(survey), id = (TAB_IDS[survey || 'guwahati'] || {})[name];
  return (id !== undefined && ss.getSheets().find(s => s.getSheetId() === id)) || ss.getSheetByName(name);
}
function targetSS(survey) {
  const id = TARGET_SHEETS[survey || 'guwahati'];
  if (!id) throw new Error('unknown survey: ' + survey);
  return SpreadsheetApp.openById(id);
}

// Health check: open the /exec URL in a browser -> {"ok":true,...}
// Read API for the dashboard (needs READ_TOKEN from Script Properties):
//   ?action=tabs&city=kolkata&token=...            -> list of response tabs
//   ?action=rows&city=kolkata&tab=OD%20SP%20Bus%20Commuter&offset=0&limit=1000&token=...  -> one page of rows
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (!p.action) return json({ ok: true, service: 'gwm-survey', version: CODE_VERSION, time: new Date().toISOString() });
  try {
    if (!checkReadToken(p.token)) return json({ ok: false, error: 'bad token' });
    if (p.action === 'tabs') return json({ ok: true, tabs: listTabs(p.city) });
    if (p.action === 'rows') return json(readRows(p.city, p.tab, Number(p.offset) || 0, Math.min(Number(p.limit) || 1000, 2000)));
    return json({ ok: false, error: 'unknown action' });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  }
}

// The token lives in Script Properties (Project Settings > Script properties > READ_TOKEN), never in the code.
function checkReadToken(t) {
  const want = PropertiesService.getScriptProperties().getProperty('READ_TOKEN');
  return !!want && String(t || '') === want;
}

// Response tabs only (the Surveyors tab with PINs is never exposed).
function listTabs(city) {
  const ss = targetSS(city);
  return ss.getSheets()
    .filter(s => s.getName() !== SURV_TAB && s.getLastRow() >= 2 && String(s.getRange(2, 1).getValue()) === '_uid') // skips dashboards and helper tabs
    .map(s => ({ name: s.getName(), rows: s.getLastRow() - 2 }));
}

// One page of rows. Row 1 = question text, row 2 = column codes (the headers), row 3 on = responses; returns total so the dashboard knows when to stop.
function readRows(city, tab, offset, limit) {
  const sh = targetSS(city).getSheetByName(String(tab || ''));
  if (!sh) return { ok: false, error: 'no such tab' };
  if (tab === SURV_TAB) return { ok: false, error: 'not allowed' };
  const lastRow = sh.getLastRow();
  const lastCol = sh.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return { ok: true, headers: [], rows: [], total: 0 };
  const headers = sh.getRange(2, 1, 1, lastCol).getValues()[0].map(String);
  const total = lastRow - 2;
  const n = Math.max(0, Math.min(limit, total - offset));
  const rows = n > 0 ? sh.getRange(3 + offset, 1, n, lastCol).getValues().map(r => r.map(v => (v instanceof Date ? v.toISOString() : String(v)))) : [];
  return { ok: true, headers: headers, rows: rows, total: total };
}

// Phone sends {action:'login', id, pin}  -> {ok, name} or {ok:false, error}
// Phone sends {id, pin, records:[...]}   -> {ok, accepted:[_uid...]}
// The phone marks a record "synced" ONLY if its _uid is in "accepted".
function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    // Login check reads only (plus a wrong-PIN counter), so it runs outside the lock.
    const who = checkLogin(body.id, body.pin);
    if (!who.ok) return json(who);
    if (body.action === 'login') return json({ ok: true, name: who.name, survey: who.survey });
    // The app's survey must match the surveyor's own survey. An app that sends no target is an old
    // Guwahati build, so a missing target counts as guwahati: an old app can't write a Kolkata ID into Kolkata's sheet.
    const target = String(body.target || 'guwahati').toLowerCase();
    if (target !== who.survey) return json({ ok: false, error: 'this ID belongs to ' + who.survey + ' survey' });
    if (body.action === 'photo') return json(attachPhoto(body, who));
    if (body.action === 'verify') return json(verifyUids_(body, who));
    if (body.action === 'headers') return json(writeHeaders_(body, who));
    if (body.action === 'export') return json(exportTab_(body, who));
    const recs = (body.records || []).slice(0, MAX_BATCH);
    // Only the sheet write is serialized. Wait up to 90 s for the lock (6 min is the script run limit)
    // so queued phones wait instead of getting "busy". Apps Script docs: tryLock returns false on timeout.
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(90000)) return json({ ok: false, error: 'busy, retry' });
    let out;
    try {
      out = writeRecords(recs, who.id, who.survey, body.labels || {});
      SpreadsheetApp.flush(); // finish writing before the next phone gets the lock
    } finally {
      lock.releaseLock();
    }
    // The surveys are safe by now, and the next phone does not wait for this.
    out.sheets.forEach(s => { resetFilter_(s.sh); showAnswered_(s.sh, s.rows, s.links); });
    return json({ ok: true, accepted: out.accepted, rejected: out.rejected });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  }
}

// Checks ID + PIN against the Surveyors tab. No wrong-PIN lock: a shared team ID must never be blocked by one typo.
function checkLogin(id, pin) {
  const sh = surveyorsSheet();
  const last = sh.getLastRow();
  const rows = last > 1 ? sh.getRange(2, 1, last - 1, 6).getValues() : [];
  const want = String(id || '').trim().toLowerCase();
  const idx = rows.findIndex(r => String(r[0]).trim().toLowerCase() === want);
  if (!want || idx < 0) return { ok: false, error: 'ID not found' };
  const row = idx + 2; // sheet row number
  const name = String(rows[idx][2] || want);
  if (String(rows[idx][3]).trim().toLowerCase() !== 'yes') return { ok: false, error: 'ID inactive, ask supervisor' };
  // Old rows have no survey value: they belong to Guwahati.
  const survey = String(rows[idx][5] || 'guwahati').trim().toLowerCase();
  if (!TARGET_SHEETS[survey]) return { ok: false, error: 'unknown survey for this ID, ask supervisor' };
  // No lock and no wrong-PIN counter: one ID is shared by a whole team, so one mistyped PIN must never block everyone.
  if (String(rows[idx][1]).trim() !== String(pin || '').trim()) return { ok: false, error: 'wrong PIN' };
  return { ok: true, id: String(rows[idx][0]).trim(), name: name, survey: survey };
}

// Exports one response tab exactly as the sheet shows it: row 1 = question text, row 2 = keys, then responses.
// Needs the surveyor's own ID + PIN (checked in doPost). Read only: nothing is written to the sheet.
function exportTab_(body, who) {
  const name = String(body.sheet || '');
  if (!name || name === SURV_TAB || name === 'Sheet1' || name === 'Viewer') return { ok: false, error: 'not allowed' };
  const sh = tab_(who.survey, name);
  if (!sh || sh.getLastRow() < 1 || sh.getLastColumn() < 1) return { ok: false, error: 'no such tab' };
  // getDisplayValues = the text the sheet shows (dates, HYPERLINK "Open", numbers as typed).
  const vals = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getDisplayValues();
  const esc = v => /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  return { ok: true, sheet: name, csv: vals.map(r => r.map(esc).join(',')).join('\r\n') };
}

// Creates the Surveyors tab with headers on first use. PIN column is plain text so "0123" keeps its zeros.
function surveyorsSheet() {
  // Opened by ID so it works even when this script is standalone (not bound to a sheet).
  const ss = SpreadsheetApp.openById(TARGET_SHEETS.guwahati);
  let sh = ss.getSheetByName(SURV_TAB);
  if (!sh) {
    sh = ss.insertSheet(SURV_TAB);
    sh.getRange(1, 1, 1, 6).setValues([['id', 'pin', 'name', 'active', 'fails', 'survey']]);
    sh.getRange('B:B').setNumberFormat('@');
    sh.getRange(2, 4, 1, 1).setValue('yes');
  }
  return sh;
}

// Writes each record to the sheet named by rec.sheet (e.g. "OD SP Bus Commuter").
// surveyorId comes from the verified login, never from the phone's record.
// labels: { column_key: "question text" } sent by the app. Row 1 shows the question for every column.
// Returns { accepted: [_uid...], rejected: [{_uid, reason}] }. A rejected record is not saved and the app keeps it to retry.
// Skips a record already in the sheet (same _uid in column A) and still acknowledges it.
function writeRecords(recs, surveyorId, target, labels) {
  const ss = targetSS(target);
  const rejected = [];
  const groups = {};
  recs.forEach(r => {
    if (!r || !UID_RE.test(String(r._uid || ''))) { if (r && r._uid) rejected.push({ _uid: String(r._uid), reason: 'invalid id' }); return; }
    r.surveyor_id = surveyorId;
    // Readable India-time columns next to the UTC start_time/end_time the app sends.
    // A bad time value must not fail the whole batch: the readable column is just left blank.
    const ist = t => { try { return Utilities.formatDate(new Date(t), 'Asia/Kolkata', 'dd-MM-yyyy HH:mm'); } catch (e) { return ''; } };
    if (r.start_time) r.start_ist = ist(r.start_time);
    if (r.end_time) r.end_ist = ist(r.end_time);
    const name = String(r.sheet || 'Responses').replace(/[\[\]*?\/\\:]/g, ' ').slice(0, 99);
    // Never write survey answers into the PIN tab or the other reserved tabs (same list as the other handlers).
    if (name === SURV_TAB || name === 'Sheet1' || name === 'Viewer') { rejected.push({ _uid: String(r._uid), reason: 'reserved tab name' }); return; }
    (groups[name] = groups[name] || []).push(r);
  });
  const accepted = [];
  const sheets = []; // tabs that got new rows
  const lbl = labels || {};
  Object.keys(groups).forEach(name => {
    const list = groups[name];
    const sh = tab_(target, name) || ss.insertSheet(name);
    // Layout: row 1 = question text for every column, row 2 = column codes (keys), row 3 onward = responses.
    // Column A is always _uid. A key the sheet does not have yet is added as a new column at the end.
    const headers = sh.getLastRow() >= 2 ? sh.getRange(2, 1, 1, sh.getLastColumn()).getValues()[0].map(String) : [];
    if (!headers.length) headers.push('_uid');
    list.forEach(r => Object.keys(r).forEach(k => { if (headers.indexOf(k) < 0) headers.push(k) }));
    // Sheet grid must have room for every column and row, or the write fails. Grow it first.
    if (sh.getMaxColumns() < headers.length) sh.insertColumnsAfter(sh.getMaxColumns(), headers.length - sh.getMaxColumns());
    sh.getRange(2, 1, 1, headers.length).setValues([headers]);
    // Row 1: keep an existing question text; otherwise use the app's question text; last resort the key name.
    const labels1 = sh.getRange(1, 1, 1, headers.length).getValues()[0];
    sh.getRange(1, 1, 1, headers.length).setValues([headers.map((h, i) => labels1[i] || lbl[h] || h)]);
    // Existing ids in column A, for de-duplication.
    const seen = new Set();
    if (sh.getLastRow() > 2) {
      sh.getRange(3, 1, sh.getLastRow() - 2, 1).getValues().forEach(v => seen.add(String(v[0])));
    }
    const rows = [];
    const links = []; // HYPERLINK cells, set as formulas after the values are written
    list.forEach(r => {
      if (!seen.has(String(r._uid))) {
        // Household photo: save it to Drive and keep only the link. On failure the record is rejected with a reason, so the app retries.
        if (/^data:image/.test(String(r.hh_photo || ''))) {
          try { r.hh_photo = photoUrl_(r.hh_photo, r._uid); }
          catch (err) { rejected.push({ _uid: String(r._uid), reason: 'photo upload failed: ' + String(err).slice(0, 120) }); return; }
        }
        seen.add(String(r._uid));
        // *_map / *_photo fields hold a Google Maps or Drive URL: stored as a clickable HYPERLINK.
        rows.push(headers.map((h, ci) => {
          const v = r[h];
          if (/_map$|_photo$/.test(h) && /^https:\/\/(www\.google\.com\/maps|drive\.google\.com)/.test(String(v))) {
            links.push({ row: rows.length, col: ci + 1, url: String(v) });
            return '';
          }
          return clean(v);
        }));
      }
      accepted.push(String(r._uid));
    });
    if (rows.length) {
      sheets.push({ sh: sh, rows: rows, links: links });
      // setValues stores every answer as literal text, so no answer can turn into a formula and show #ERROR!
      const first = nextRow_(sh, rows.length);
      if (sh.getMaxRows() < first + rows.length - 1) sh.insertRowsAfter(sh.getMaxRows(), first + rows.length - 1 - sh.getMaxRows());
      sh.getRange(first, 1, rows.length, headers.length).setValues(rows);
      links.forEach(l => sh.getRange(first + l.row, l.col).setFormula('=HYPERLINK("' + l.url + '","Open")'));
    }
  });
  return { accepted: accepted, rejected: rejected, sheets: sheets };
}

// The hourly run hides columns without answers, so an answer in such a column would stay hidden for up to an hour.
// Opens the columns these new rows have answers in.
function showAnswered_(sh, rows, links) {
  try {
    const has = c => rows.some(r => r[c] !== '' && r[c] !== undefined) || links.some(l => l.col === c + 1); // a link is blank in rows
    for (let c = 0, n = rows[0].length; c < n; c++) {
      if (!has(c)) continue;
      let end = c;
      while (end + 1 < n && has(end + 1)) end++;
      sh.showColumns(c + 1, end - c + 1);
      c = end;
    }
    SpreadsheetApp.flush();
  } catch (e) { console.error('showAnswered_ ' + sh.getName() + ': ' + e); }
}

// A filter left on a response tab hides surveys from everyone, while the dashboard still counts them (29 Dec: 104 of 107 hidden).
// Clears what the filter hides and keeps its buttons, over all rows. To look at a part only, use Data > Filter views: those are never touched.
function resetFilter_(sh) {
  try {
    const f = sh.getFilter();
    if (!f) return;
    const r = f.getRange(), top = r.getRow();
    f.remove();
    sh.getRange(top, r.getColumn(), Math.max(sh.getLastRow() - top + 1, r.getNumRows()), r.getNumColumns()).createFilter();
    SpreadsheetApp.flush();
  } catch (e) { console.error('resetFilter_ ' + sh.getName() + ': ' + e); }
}

// First row (from row 3; rows 1-2 are headers) where n records fit without touching another record.
// A gap smaller than n is skipped, or the batch would overwrite the records below it. Using the last filled row
// instead sends new records below any stray record far down the sheet.
// A row is free only if its first 6 columns are blank: a row that lost just its _uid still holds answers.
// Not the whole row, because the calc_ formula columns at the end can be filled on empty rows.
function nextRow_(sh, n) {
  const rows = sh.getRange(3, 1, Math.max(1, sh.getMaxRows() - 2), Math.min(6, sh.getMaxColumns())).getValues();
  let free = 0; // blank rows in a row, up to and including row i
  for (let i = 0; i < rows.length; i++) {
    free = rows[i].every(v => String(v).trim() === '') ? free + 1 : 0;
    if (free === n) return i + 3 - n + 1;
  }
  return rows.length + 3 - free; // blank rows at the very end; the caller adds the missing ones
}

// Writes row 1 (question text) and row 2 (column keys) to a response tab, but ONLY if row 2 is still empty.
// Tabs that already have keys (e.g. the old Ferry tab) are never changed. Called once per phone by the app.
function writeHeaders_(body, who) {
  const name = String(body.sheet || '').replace(/[\[\]*?\/\\:]/g, ' ').slice(0, 99);
  if (!name || name === SURV_TAB || name === 'Sheet1' || name === 'Viewer') return { ok: false, error: 'not allowed' };
  const keys = (body.keys || []).map(String);
  const labels = (body.labels || []).map(String);
  if (!keys.length || keys.length !== labels.length || keys.length > 1000 || keys[0] !== '_uid') return { ok: false, error: 'bad headers' };
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(90000)) return { ok: false, error: 'busy, retry' };
  try {
    const ss = targetSS(who.survey);
    const sh = tab_(who.survey, name) || ss.insertSheet(name);
    if (sh.getLastRow() >= 2 && sh.getRange(2, 1, 1, sh.getLastColumn()).getValues()[0].some(v => String(v).trim() !== '')) {
      return { ok: true, headers: true, skipped: name };
    }
    if (sh.getMaxColumns() < keys.length) sh.insertColumnsAfter(sh.getMaxColumns(), keys.length - sh.getMaxColumns());
    sh.getRange(1, 1, 1, keys.length).setValues([labels]);
    sh.getRange(2, 1, 1, keys.length).setValues([keys]);
    sh.setFrozenRows(2);
    SpreadsheetApp.flush();
    return { ok: true, headers: true, written: name, columns: keys.length };
  } finally {
    lock.releaseLock();
  }
}

// Attaches ONE household photo to a record that is already in the sheet, matched by _uid.
// The app sends records first, then each photo in its own request, so a big photo never blocks the record.
// If the record is not in the sheet yet, the app keeps the photo on the phone and tries again later.
function attachPhoto(body, who) {
  const uid = String(body._uid || '');
  if (!UID_RE.test(uid)) return { ok: false, error: 'invalid id' };
  if (!/^data:image/.test(String(body.photo || ''))) return { ok: false, error: 'bad photo' };
  const name = String(body.sheet || '').replace(/[\[\]*?\/\\:]/g, ' ').slice(0, 99);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(90000)) return { ok: false, error: 'busy, retry' };
  try {
    const sh = tab_(who.survey, name);
    if (!sh || sh.getLastRow() < 3) return { ok: false, error: 'record not synced yet' };
    const headers = sh.getRange(2, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
    let iPhoto = headers.indexOf('hh_photo');
    if (iPhoto < 0) { // the sheet has no photo column yet: add it at the end, with its question text
      iPhoto = headers.length;
      if (sh.getMaxColumns() < iPhoto + 1) sh.insertColumnsAfter(sh.getMaxColumns(), iPhoto + 1 - sh.getMaxColumns());
      sh.getRange(2, iPhoto + 1).setValue('hh_photo');
      sh.getRange(1, iPhoto + 1).setValue('Photo of the household');
    }
    const ids = sh.getRange(3, 1, sh.getLastRow() - 2, 1).getValues();
    const idx = ids.findIndex(r => String(r[0]) === uid);
    if (idx < 0) return { ok: false, error: 'record not synced yet' };
    const url = photoUrl_(body.photo, uid);
    sh.getRange(idx + 3, iPhoto + 1).setFormula('=HYPERLINK("' + url + '","Open")');
    SpreadsheetApp.flush();
    return { ok: true, accepted: [uid] };
  } catch (err) {
    return { ok: false, error: 'photo upload failed: ' + String(err).slice(0, 120) };
  } finally {
    lock.releaseLock();
  }
}

// Empty values become blank cells. Values are written with setValues, so text is never read as a formula.
// Apps Script docs: setValues treats a string starting with "=" as a formula. A survey answer like "=2+3"
// would then be changed in the sheet. A leading apostrophe makes the cell plain text (the usual Sheets way).
// Only "=" is handled, as the docs confirm it; "+", "-" and "@" are left alone so negative numbers stay numbers.
function clean(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string' && v.charAt(0) === '=') return "'" + v;
  return v;
}

// Meta columns that always stay visible.
const KEEP_VISIBLE = ['_uid', 'sheet', 'mode', 'start_time', 'end_time', 'resp_id', 'date'];

// Shows a column if it has at least one answer (rows 3+), or is a meta column. Empty columns are hidden, never deleted.
// Runs hourly from the trigger below. Every sheet is checked on every run: a size-based skip missed content
// that changed without changing the size (e.g. a restore), which left household answers hidden.
// Visibility is set in runs of equal state, so a 900-column sheet takes a few calls, not 900.
function hideUnusedColumns() {
  Object.keys(TARGET_SHEETS).forEach(city => {
    targetSS(city).getSheets().forEach(sh => {
      const name = sh.getName();
      if (name === SURV_TAB || name === 'Sheet1' || name === 'Viewer') return;
      const lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
      if (lastRow < 2 || lastCol < 1) return;
      const codes = sh.getRange(2, 1, 1, lastCol).getValues()[0];
      if (codes[0] === '_uid') { // response tabs only: no survey row stays hidden, by a filter or by hand
        if (sh.isSheetHidden()) sh.showSheet();
        resetFilter_(sh);
        sh.showRows(1, sh.getMaxRows());
      }
      const data = lastRow > 2 ? sh.getRange(3, 1, lastRow - 2, lastCol).getValues() : [];
      // By _uid, not by row count: formula cells that show nothing still count as rows.
      const noSurvey = codes[0] === '_uid' && !data.some(r => String(r[0]).trim() !== '');
      const show = [];
      for (let c = 0; c < lastCol; c++) {
        const keep = KEEP_VISIBLE.indexOf(String(codes[c])) >= 0;
        const answered = data.some(r => String(r[c]).trim() !== '');
        show.push(keep || answered || (noSurvey && String(codes[c]) !== '')); // a tab without surveys shows all its questions
      }
      // One API call per run of equal state (not per column). Re-hiding a hidden column is harmless.
      let start = 0;
      while (start < lastCol) {
        let end = start;
        while (end + 1 < lastCol && show[end + 1] === show[start]) end++;
        if (show[start]) sh.showColumns(start + 1, end - start + 1);
        else sh.hideColumns(start + 1, end - start + 1);
        start = end + 1;
      }
    });
  });
}

// Run this once from the editor (Run > installHideTrigger). It replaces any old copy of the trigger.
function installHideTrigger() {
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'hideUnusedColumns') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('hideUnusedColumns').timeBased().everyHours(1).create();
}

// Read-only: which of the given record ids are NOT in this sheet yet. Used by the app to re-send anything the sheet lacks.
function verifyUids_(body, who) {
  const name = String(body.sheet || '').replace(/[\[\]*?\/\\:]/g, ' ').slice(0, 99);
  if (!name || name === SURV_TAB) return { ok: false, error: 'not allowed' };
  const want = (body.uids || []).map(String).filter(u => UID_RE.test(u)).slice(0, 300);
  const sh = tab_(who.survey, name);
  if (!sh || sh.getLastRow() < 3) return { ok: true, missing: want };
  const have = new Set(sh.getRange(3, 1, sh.getLastRow() - 2, 1).getValues().map(r => String(r[0])));
  return { ok: true, missing: want.filter(u => !have.has(u)) };
}
const PHOTO_FOLDER = 'Household photos (OD-SP)';
// Saves one photo (data:image/...;base64) into a private Drive folder and returns its link.
function photoUrl_(dataUrl, name) {
  const m = /^data:(image\/[a-z]+);base64,(.+)$/.exec(String(dataUrl));
  if (!m) throw new Error('bad image');
  const it = DriveApp.getFoldersByName(PHOTO_FOLDER);
  const folder = it.hasNext() ? it.next() : DriveApp.createFolder(PHOTO_FOLDER); // created private to the script owner
  return folder.createFile(Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], name + '.jpg')).getUrl();
}

// Read-only check of all three sheets. Changes nothing. Run it from the editor (Run > auditSheets) and read the Execution log.
// Flags: a column with an answer key but no question text, duplicate keys, duplicate response ids,
// and a row saved under a different tab than the one it sits in (a cross-survey overlap).
function auditSheets() {
  const report = [];
  Object.keys(TARGET_SHEETS).forEach(city => {
    targetSS(city).getSheets().forEach(sh => {
      const name = sh.getName();
      if (name === SURV_TAB || name === 'Sheet1' || name === 'Viewer') return;
      const lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
      const item = { city: city, tab: name, rows: Math.max(0, lastRow - 2), problems: [] };
      if (lastRow < 2 || lastCol < 1) { item.problems.push('empty tab (rows 1-2 missing)'); report.push(item); return; }
      const labels = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
      const keys = sh.getRange(2, 1, 1, lastCol).getValues()[0].map(String);
      if (keys[0] !== '_uid') item.problems.push('column A is not _uid');
      const seenKey = {};
      keys.forEach((k, c) => {
        if (!k) return;
        if (seenKey[k]) item.problems.push('duplicate key ' + k + ' (cols ' + seenKey[k] + ' and ' + (c + 1) + ')');
        seenKey[k] = c + 1;
        if (!labels[c].trim()) item.problems.push('no question text above key ' + k + ' (col ' + (c + 1) + ')');
      });
      if (lastRow > 2) {
        const data = sh.getRange(3, 1, lastRow - 2, lastCol).getValues();
        const uids = {}, iSheet = keys.indexOf('sheet');
        data.forEach((row, i) => {
          const u = String(row[0]);
          if (u) { if (uids[u]) item.problems.push('duplicate _uid at row ' + (i + 3)); uids[u] = 1; }
          if (iSheet >= 0 && String(row[iSheet]).trim() && String(row[iSheet]) !== name) item.problems.push('row ' + (i + 3) + ' is saved under tab "' + row[iSheet] + '"');
        });
      }
      item.problemCount = item.problems.length;
      item.problems = item.problems.slice(0, 10); // first 10 only, the count shows the total
      report.push(item);
    });
  });
  Logger.log(JSON.stringify(report, null, 1));
  return report;
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
