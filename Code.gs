// Guwahati OD-SP survey receiver (Google Apps Script).
// Bind this to a NEW Google Sheet (not the Srinagar one).
// Setup: Extensions > Apps Script > paste this > set TOKEN below > Deploy > New deployment > Web app
//        Execute as: Me | Who has access: Anyone > copy the /exec URL into the app's Records dialog.

const TOKEN = 'PASTE_SAME_TOKEN_AS_INDEX_HTML'; // must match CONFIG.TOKEN in index.html
const UID_RE = /^[A-Za-z0-9-]{8,80}$/;          // accepted id format (crypto.randomUUID or fallback)
const MAX_BATCH = 50;                           // phone sends 20 per request

// Health check: open the /exec URL in a browser -> {"ok":true,...}
function doGet() {
  return json({ ok: true, service: 'gwm-survey', time: new Date().toISOString() });
}

// Phone sends {token, records:[...]}. We reply {ok, accepted:[_uid...]}.
// The phone marks a record "synced" ONLY if its _uid is in "accepted".
function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (body.token !== TOKEN) return json({ ok: false, error: 'bad token' });
    const recs = (body.records || []).slice(0, MAX_BATCH);
    const lock = LockService.getScriptLock();
    // Two phones writing at once: second one waits up to 25 s, else asks the phone to retry later.
    if (!lock.tryLock(25000)) return json({ ok: false, error: 'busy, retry' });
    try {
      return json({ ok: true, accepted: writeRecords(recs) });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return json({ ok: false, error: String(err) });
  }
}

// Writes each record to the sheet named by rec.sheet (e.g. "OD SP Bus Commuter").
// Skips a record already in the sheet (same _uid in column A) but still acknowledges it.
function writeRecords(recs) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const groups = {};
  recs.forEach(r => {
    if (!r || !UID_RE.test(String(r._uid || ''))) return; // no valid id: not saved, not acknowledged
    const name = String(r.sheet || 'Responses').replace(/[\[\]*?\/\\:]/g, ' ').slice(0, 99);
    (groups[name] = groups[name] || []).push(r);
  });
  const accepted = [];
  Object.keys(groups).forEach(name => {
    const list = groups[name];
    const sh = ss.getSheetByName(name) || ss.insertSheet(name);
    // Header row: column A is always _uid. New form questions are added as new columns.
    const headers = sh.getLastRow() ? sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String) : [];
    if (!headers.length) headers.push('_uid');
    list.forEach(r => Object.keys(r).forEach(k => { if (headers.indexOf(k) < 0) headers.push(k) }));
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    // Existing ids in column A, for de-duplication.
    const seen = new Set();
    if (sh.getLastRow() > 1) {
      sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().forEach(v => seen.add(String(v[0])));
    }
    const rows = [];
    list.forEach(r => {
      if (!seen.has(String(r._uid))) {
        seen.add(String(r._uid));
        rows.push(headers.map(h => clean(r[h])));
      }
      accepted.push(String(r._uid));
    });
    if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, headers.length).setValues(rows);
  });
  return accepted;
}

// Stops formula injection: text starting with = + - @ is stored as plain text.
function clean(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string' && /^[=+\-@]/.test(v)) return "'" + v;
  return v;
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
