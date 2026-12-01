# Cập nhật Google Apps Script

Tài liệu này hướng dẫn thay Apps Script kết nối Google Sheets để khôi phục lượt quay trong `DailyReveals` vào `AppState`, tránh app yêu cầu quay lại khi hai sheet bị lệch.

## Cách cập nhật

1. Mở Google Sheet đang kết nối với app.
2. Chọn **Tiện ích mở rộng → Apps Script**.
3. Thay toàn bộ nội dung file script hiện tại bằng mã ở dưới. Nếu đang dùng `SPREADSHEET_ID` hoặc `SECRET_PASSCODE`, điền lại giá trị tương ứng.
4. Nhấn **Lưu**.
5. Chọn **Triển khai → Quản lý bản triển khai**, nhấn biểu tượng chỉnh sửa ở Web App, chọn **Phiên bản mới**, rồi **Triển khai**.
6. Nếu Google yêu cầu cấp quyền, xem lại quyền và chấp thuận để script tiếp tục truy cập Google Sheet.
7. Mở lại app và tải lại dữ liệu. Trong lần đọc đầu tiên, script sẽ phục hồi snapshot từ các sheet rồi lưu lại vào `AppState`.

> Cần triển khai phiên bản mới của Web App. Chỉ lưu code trong Apps Script chưa cập nhật endpoint mà app đang gọi.

## Apps Script

```javascript// Dán vào Tiện ích mở rộng (Extensions) -> Apps Script trên file Google Sheet của riêng 2 bạn
var SPREADSHEET_ID = ''; // Để trống nếu mở Apps Script trực tiếp từ Google Sheet (tự động nhận diện)
var SECRET_PASSCODE = '';

function getSpreadsheet(payloadId) {
  try {
    var active = SpreadsheetApp.getActiveSpreadsheet();
    if (active) return active;
  } catch (e) {}
  return SpreadsheetApp.openById((payloadId || SPREADSHEET_ID || '').trim());
}
function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function checkPass(p) { return !SECRET_PASSCODE || String(p || '').trim() === SECRET_PASSCODE; }

function sendPush(wp) {
  if (!wp || !wp.endpoint || !wp.bodyBase64) return null;
  try {
    if (wp.delayMs && Number(wp.delayMs) > 0) Utilities.sleep(Math.min(15000, Number(wp.delayMs)));
    var rawBytes = Utilities.base64Decode(wp.bodyBase64);
    var r = UrlFetchApp.fetch(wp.endpoint, {
      method: 'post',
      headers: wp.headers || {},
      payload: rawBytes,
      muteHttpExceptions: true
    });
    return { sent: true, status: r.getResponseCode() };
  } catch (err) { return { sent: false, error: String(err) }; }
}

function readMessagesTable(ss) {
  var mSheet = ss.getSheetByName('Messages');
  if (!mSheet || mSheet.getLastRow() < 2) return [];
  var rows = mSheet.getRange(2, 1, mSheet.getLastRow() - 1, 6).getValues();
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (!r[0]) continue;
    var rb = String(r[4] || '').split(',').map(function(s) { return s.trim(); }).filter(Boolean);
    out.push({ id: String(r[0]), at: String(r[1]), sender: String(r[2]) === 'b' ? 'b' : 'a', text: String(r[3] || ''), readBy: rb.length ? rb : [String(r[2]) === 'b' ? 'b' : 'a'] });
  }
  return out;
}

function mergeAppState(existing, incoming, tblMsgs) {
  if (!existing || !existing.journey) return incoming;
  if (!incoming || !incoming.journey) return existing;
  var resetAt = String(existing.dataResetAt || '') >= String(incoming.dataResetAt || '') ? String(existing.dataResetAt || '') : String(incoming.dataResetAt || '');
  function withoutPreResetData(source) {
    var copy = JSON.parse(JSON.stringify(source));
    if (resetAt) {
      function keepAfter(list, field) { return (list || []).filter(function(item) { return String(item[field] || '') >= resetAt; }); }
      copy.reveals = keepAfter(copy.reveals, 'createdAt');
      copy.contributions = keepAfter(copy.contributions, 'createdAt');
      copy.activity = keepAfter(copy.activity, 'at');
      copy.notifications = keepAfter(copy.notifications, 'at');
      copy.customChallenges = keepAfter(copy.customChallenges, 'createdAt');
      copy.messages = keepAfter(copy.messages, 'at');
      copy.chanceEvents = keepAfter(copy.chanceEvents, 'createdAt');
      copy.fortuneCards = keepAfter(copy.fortuneCards, 'acquiredAt');
      copy.completedAt = Object.keys(copy.completedAt || {}).reduce(function(out, key) {
        if (String(copy.completedAt[key]) >= resetAt) out[key] = copy.completedAt[key];
        return out;
      }, {});
      if (!(copy.activity || []).some(function(item) { return item.type === 'challenge'; })) copy.challengeStatus = {};
      if (!(copy.activity || []).some(function(item) { return item.type === 'milestone'; })) copy.milestonesReached = [];
    }
    copy.dataResetAt = resetAt || undefined;
    return copy;
  }
  existing = withoutPreResetData(existing);
  incoming = withoutPreResetData(incoming);
  tblMsgs = (tblMsgs || []).filter(function(m) { return !resetAt || String(m.at || '') >= resetAt; });
  var out = JSON.parse(JSON.stringify(incoming));
  out.dataResetAt = resetAt || undefined;
  var revByDate = {};
  (existing.reveals || []).concat(incoming.reveals || []).forEach(function(r) {
    if (!r || !r.date) return;
    var prev = revByDate[r.date];
    var createdAt = String(r.createdAt || '');
    var prevCreatedAt = prev ? String(prev.createdAt || '') : '';
    var sameRoll = prev && String(prev.id) === String(r.id);
    var updatedAt = String(r.updatedAt || r.createdAt || '');
    var prevUpdatedAt = prev ? String(prev.updatedAt || prev.createdAt || '') : '';
    if (!prev || createdAt < prevCreatedAt || (createdAt === prevCreatedAt && (sameRoll ? updatedAt >= prevUpdatedAt : true))) revByDate[r.date] = r;
  });
  out.reveals = Object.keys(revByDate).sort().map(function(d) { return revByDate[d]; });

  var rank = { pending: 0, confirmed: 1, voided: 2 };
  var cMap = {};
  (existing.contributions || []).concat(incoming.contributions || []).forEach(function(raw) {
    if (!raw) return;
    var canonRev = raw.revealId ? revByDate[raw.date] : null;
    var c = canonRev ? Object.assign({}, raw, { id: 'ct_' + canonRev.id + '_' + raw.member, revealId: canonRev.id, amount: canonRev.amounts[raw.member] }) : raw;
    var key = c.revealId ? ('rev:' + c.date + ':' + c.member) : ('id:' + c.id);
    var prev = cMap[key];
    if (!prev) { cMap[key] = c; } else {
      var resetAt = [prev.confirmationResetAt, c.confirmationResetAt].filter(Boolean).sort().slice(-1)[0] || null;
      var prevSameEpoch = !resetAt || prev.confirmationResetAt === resetAt;
      var cSameEpoch = !resetAt || c.confirmationResetAt === resetAt;
      var byMap = {};
      (prevSameEpoch ? (prev.confirmedBy || (prev.status === 'confirmed' ? ['a', 'b'] : [])) : [])
        .concat(cSameEpoch ? (c.confirmedBy || (c.status === 'confirmed' ? ['a', 'b'] : [])) : [])
        .forEach(function(m) { if (m) byMap[m] = true; });
      var unionBy = Object.keys(byMap);
      var st = (rank[c.status] || 0) >= (rank[prev.status] || 0) ? c.status : prev.status;
      if (resetAt) st = cSameEpoch ? c.status : prev.status;
      if (st !== 'voided' && byMap.a && byMap.b) st = 'confirmed';
      cMap[key] = Object.assign({}, prev, c, {
        status: st,
        confirmedBy: unionBy,
        confirmationResetAt: resetAt,
        confirmedAt: (cSameEpoch ? c.confirmedAt : (prevSameEpoch ? prev.confirmedAt : null)) || (st === 'confirmed' ? new Date().toISOString() : null)
      });
    }
  });
  out.contributions = Object.keys(cMap).map(function(k) { return cMap[k]; });

  var msgMap = {};
  (tblMsgs || []).concat(existing.messages || []).concat(incoming.messages || []).forEach(function(m) {
    if (!m || !m.id) return;
    var prev = msgMap[m.id];
    if (!prev) { msgMap[m.id] = m; } else {
      var rb = {};
      (prev.readBy || [prev.sender]).concat(m.readBy || [m.sender]).forEach(function(id) { if (id) rb[id] = true; });
      msgMap[m.id] = Object.assign({}, prev, m, { readBy: Object.keys(rb) });
    }
  });
  out.messages = Object.keys(msgMap).map(function(k) { return msgMap[k]; }).sort(function(a, b) { return String(a.at).localeCompare(String(b.at)); }).slice(-100);
  return out;
}

function readSheetRows(ss, name) {
  var sheet = ss.getSheetByName(name);
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues();
}

function isoValue(value) {
  return value instanceof Date ? value.toISOString() : String(value || '');
}

function dateValue(value, timezone) {
  if (value instanceof Date) return Utilities.formatDate(value, timezone || 'Asia/Ho_Chi_Minh', 'yyyy-MM-dd');
  return String(value || '').slice(0, 10);
}

function memberIdFromSheetName(journey, value) {
  var raw = String(value || '').trim();
  if (raw === 'a' || raw === 'b') return raw;
  if (journey && journey.members) {
    if (journey.members.a && raw === journey.members.a.name) return 'a';
    if (journey.members.b && raw === journey.members.b.name) return 'b';
  }
  return null;
}

function doGet(e) {
  if (!checkPass(e && e.parameter ? e.parameter.key : '')) return jsonOut({ ok: false, error: 'Sai mã khoá' });
  var lock = LockService.getScriptLock();
  lock.waitLock(12000);
  try {
    var ss = getSpreadsheet(e && e.parameter ? e.parameter.id : '');
    var sheet = ss.getSheetByName('AppState') || ss.insertSheet('AppState');
    var val = sheet.getRange('C2').getValue();
    var updated = sheet.getRange('B2').getValue();
    if (!val) return jsonOut({ ok: true, empty: true });
    var state = JSON.parse(val);
    var timezone = state.journey && state.journey.timezone || 'Asia/Ho_Chi_Minh';
    var activityRows = readSheetRows(ss, 'ActivityLog');

    // Recover the reset epoch from ActivityLog if a prior write updated that tab but
    // failed before AppState. This prevents pre-reset rows in the stale JSON from returning.
    var resetAt = String(state.dataResetAt || '');
    activityRows.forEach(function(row) {
      var at = isoValue(row[1]);
      var type = String(row[2] || '');
      var title = String(row[5] || '');
      if (type === 'system' && title.indexOf('🌱 Đã làm mới toàn bộ dữ liệu tiết kiệm') === 0 && at > resetAt) resetAt = at;
    });
    if (resetAt) {
      state.dataResetAt = resetAt;
      function keepAfter(list, key) { return (list || []).filter(function(item) { return isoValue(item[key]) >= resetAt; }); }
      state.reveals = keepAfter(state.reveals, 'createdAt');
      state.contributions = keepAfter(state.contributions, 'createdAt');
      state.activity = keepAfter(state.activity, 'at');
      state.notifications = keepAfter(state.notifications, 'at');
      state.chanceEvents = keepAfter(state.chanceEvents, 'createdAt');
      state.fortuneCards = keepAfter(state.fortuneCards, 'acquiredAt');
      state.messages = keepAfter(state.messages, 'at');
      state.customChallenges = (state.customChallenges || []).filter(function(item) { return isoValue(item.createdAt) >= resetAt; });
      state.completedAt = Object.keys(state.completedAt || {}).reduce(function(out, key) {
        if (isoValue(state.completedAt[key]) >= resetAt) out[key] = state.completedAt[key];
        return out;
      }, {});
      if (!(state.activity || []).some(function(item) { return item.type === 'challenge'; })) state.challengeStatus = {};
      if (!(state.activity || []).some(function(item) { return item.type === 'milestone'; })) state.milestonesReached = [];
    }

    // Display tabs are normally projections of AppState. If an interrupted Apps Script
    // write left them newer, reconcile their current rows back into the canonical state.
    var revealByDate = {};
    (state.reveals || []).forEach(function(reveal) { revealByDate[reveal.date] = reveal; });
    readSheetRows(ss, 'DailyReveals').forEach(function(row) {
      var date = dateValue(row[1], timezone);
      var createdAt = isoValue(row[6]);
      if (!date || !createdAt || (resetAt && createdAt < resetAt)) return;
      var opener = memberIdFromSheetName(state.journey, row[2]) || 'a';
      var candidate = {
        id: String(row[0] || ''), date: date, initiatedBy: opener, status: 'revealed',
        amounts: { a: Number(row[3]) || 0, b: Number(row[4]) || 0 },
        metadata: { algorithm: 'recovered-from-daily-reveals-sheet', source: 'server', daysLeft: 0, remaining: { a: 0, b: 0 }, bounds: { a: [0, 0], b: [0, 0] }, monthBudget: { a: 0, b: 0 } },
        createdAt: createdAt, updatedAt: createdAt
      };
      var previous = revealByDate[date];
      if (!previous || createdAt >= String(previous.createdAt || '')) revealByDate[date] = candidate;
    });
    state.reveals = Object.keys(revealByDate).sort().map(function(date) { return revealByDate[date]; });

    var contributionMap = {};
    (state.contributions || []).forEach(function(item) { contributionMap[item.id] = item; });
    readSheetRows(ss, 'Contributions').forEach(function(row) {
      var member = memberIdFromSheetName(state.journey, row[2]);
      var id = String(row[0] || '');
      var date = dateValue(row[1], timezone);
      var createdAt = isoValue(row[8]);
      var source = String(row[6] || '');
      if (!member || !id || !date || !createdAt || (resetAt && createdAt < resetAt)) return;
      var item = {
        id: id, member: member, revealId: source && source !== 'Nạp thêm' ? source : null,
        amount: Number(row[3]) || 0, date: date, status: String(row[4] || 'pending'),
        confirmedBy: String(row[5] || '').split(',').filter(Boolean), notes: String(row[7] || ''),
        createdAt: createdAt, confirmedAt: isoValue(row[9]) || null
      };
      if (!contributionMap[id] || createdAt >= String(contributionMap[id].createdAt || '')) contributionMap[id] = item;
    });
    state.contributions = Object.keys(contributionMap).map(function(id) { return contributionMap[id]; });

    var activityMap = {};
    (state.activity || []).forEach(function(item) { activityMap[item.id] = item; });
    activityRows.forEach(function(row) {
      var id = String(row[0] || '');
      var at = isoValue(row[1]);
      if (!id || !at || (resetAt && at < resetAt)) return;
      var member = memberIdFromSheetName(state.journey, row[3]);
      activityMap[id] = {
        id: id, at: at, type: String(row[2] || 'system'), member: member || undefined,
        amount: row[4] === '' ? undefined : Number(row[4]), title: String(row[5] || ''),
        description: String(row[6] || ''), status: row[7] ? String(row[7]) : 'done'
      };
    });
    state.activity = Object.keys(activityMap).map(function(id) { return activityMap[id]; }).sort(function(a, b) { return String(b.at).localeCompare(String(a.at)); }).slice(0, 100);

    var tblMsgs = readMessagesTable(ss).filter(function(m) { return !resetAt || String(m.at || '') >= resetAt; });
    if (tblMsgs.length) {
      var msgMap = {};
      (state.messages || []).concat(tblMsgs).forEach(function(m) { if (m && m.id) msgMap[m.id] = m; });
      state.messages = Object.keys(msgMap).map(function(k) { return msgMap[k]; }).sort(function(a, b) { return String(a.at).localeCompare(String(b.at)); }).slice(-100);
    }

    // Persist read-repair so later devices receive the same canonical snapshot.
    var compact = Object.assign({}, state, { activity: (state.activity || []).slice(0, 50), notifications: (state.notifications || []).slice(0, 35), messages: (state.messages || []).slice(-50) });
    sheet.getRange(2, 2, 1, 2).setValues([[new Date().toISOString(), JSON.stringify(compact)]]);
    return jsonOut({ ok: true, updatedAt: new Date().toISOString(), state: state });
  } finally { lock.releaseLock(); }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(12000);
  try {
    var payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (!checkPass(payload.passcode)) return jsonOut({ ok: false, error: 'Sai mã khoá' });
    if (payload.pushOnly && payload.webPush) return jsonOut({ ok: true, webPushResult: sendPush(payload.webPush) });
    var incoming = payload.state;
    if (!incoming) return jsonOut({ ok: false, error: 'Missing state' });
    var ss = getSpreadsheet(payload.spreadsheetId);
    var now = new Date().toISOString();
    var appSheet = ss.getSheetByName('AppState') || ss.insertSheet('AppState');
    var existingJson = appSheet.getRange('C2').getValue();
    var existing = existingJson ? JSON.parse(existingJson) : null;
    var tblMsgs = payload.forceReplace ? [] : readMessagesTable(ss);
    var state = (payload.forceReplace || !existing) ? incoming : mergeAppState(existing, incoming, tblMsgs);
    var j = state.journey;

    // AppState is the source of truth. Commit it before writing the derived display tabs
    // so a later sheet formatting/write error cannot leave ActivityLog ahead of the data.
    var compact = Object.assign({}, state, { activity: (state.activity || []).slice(0, 50), notifications: (state.notifications || []).slice(0, 35), messages: (state.messages || []).slice(-50) });
    appSheet.clearContents();
    appSheet.getRange(1, 1, 2, 3).setValues([['key', 'updated_at', 'json_state'], ['piggy_duo_state_v2', now, JSON.stringify(compact)]]);

    // 1. Bảng Journey
    var jSheet = ss.getSheetByName('Journey') || ss.insertSheet('Journey');
    jSheet.clearContents();
    var jRows = [['Trường cấu hình', 'Giá trị', 'Ghi chú'], ['ID hành trình', j ? j.id : '', 'ID'], ['Tên hành trình', j ? j.name : '', 'Tên'], ['Mục tiêu (VND)', j ? j.goal : 0, 'VND'], ['Ngày bắt đầu', j ? j.startDate : '', 'YYYY-MM-DD'], ['Ngày kết thúc', j ? j.endDate : '', 'YYYY-MM-DD'], ['Tên heo đất', j ? j.pig.name : '', 'Mascot'], ['Cập nhật lần cuối', now, 'ISO']];
    jSheet.getRange(1, 1, jRows.length, 3).setValues(jRows);

    // 2. Bảng Members (Tách riêng 2 thành viên)
    var memSheet = ss.getSheetByName('Members') || ss.insertSheet('Members');
    memSheet.clearContents();
    var memRows = [['ID', 'Tên', 'Giới tính', 'Thu nhập/tháng', 'Đã bật Push']];
    if (j && j.members) {
      ['a', 'b'].forEach(function(id) {
        var m = j.members[id];
        if (m) memRows.push([m.id, m.name, m.gender === 'male' ? 'Nam' : 'Nữ', m.income, m.pushSubscription && m.pushSubscription.endpoint ? 'Đã bật' : 'Chưa bật']);
      });
    }
    memSheet.getRange(1, 1, memRows.length, 5).setValues(memRows);

    // 3. Bảng DailyReveals
    var rSheet = ss.getSheetByName('DailyReveals') || ss.insertSheet('DailyReveals');
    rSheet.clearContents();
    var rRows = [['Mã mở số', 'Ngày', 'Người mở', 'Số tiền Người 1', 'Số tiền Người 2', 'Tổng', 'Tạo lúc']];
    (state.reveals || []).forEach(function(r) { rRows.push([r.id, r.date, j ? j.members[r.initiatedBy].name : r.initiatedBy, r.amounts.a, r.amounts.b, r.amounts.a + r.amounts.b, r.createdAt]); });
    rSheet.getRange(1, 1, rRows.length, 7).setValues(rRows);

    // 4. Bảng Contributions
    var cSheet = ss.getSheetByName('Contributions') || ss.insertSheet('Contributions');
    cSheet.clearContents();
    var cRows = [['Mã khoản góp', 'Ngày', 'Thành viên', 'Số tiền', 'Trạng thái', 'Duyệt bởi', 'Nguồn', 'Ghi chú', 'Tạo lúc', 'Xác nhận lúc']];
    (state.contributions || []).forEach(function(c) { cRows.push([c.id, c.date, j ? j.members[c.member].name : c.member, c.amount, c.status, (c.confirmedBy || []).join(','), c.revealId || 'Nạp thêm', c.notes || '', c.createdAt, c.confirmedAt || '']); });
    cSheet.getRange(1, 1, cRows.length, 10).setValues(cRows);

    // 5. Bảng Messages (Tách riêng toàn bộ tin nhắn Chat)
    var mSheet = ss.getSheetByName('Messages') || ss.insertSheet('Messages');
    mSheet.clearContents();
    var mRows = [['Mã tin nhắn', 'Thời gian', 'Mã người gửi', 'Nội dung', 'Đã xem bởi', 'Tên người gửi']];
    (state.messages || []).forEach(function(m) { mRows.push([m.id, m.at, m.sender, m.text, (m.readBy || [m.sender]).join(','), j && j.members[m.sender] ? j.members[m.sender].name : m.sender]); });
    mSheet.getRange(1, 1, mRows.length, 6).setValues(mRows);

    // 6. Bảng Notifications & ActivityLog
    var nSheet = ss.getSheetByName('Notifications') || ss.insertSheet('Notifications');
    nSheet.clearContents();
    var nRows = [['Mã thông báo', 'Thời gian', 'Loại', 'Người nhận', 'Tiêu đề', 'Nội dung', 'Đã đọc']];
    (state.notifications || []).slice(0, 60).forEach(function(n) { nRows.push([n.id, n.at, n.type, n.target || 'all', n.title, n.message, String(Boolean(n.read))]); });
    nSheet.getRange(1, 1, nRows.length, 7).setValues(nRows);

    var aSheet = ss.getSheetByName('ActivityLog') || ss.insertSheet('ActivityLog');
    aSheet.clearContents();
    var aRows = [['Mã sự kiện', 'Thời gian', 'Loại', 'Thành viên', 'Số tiền', 'Tiêu đề', 'Mô tả']];
    (state.activity || []).slice(0, 100).forEach(function(a) { aRows.push([a.id, a.at, a.type, a.member ? (j ? j.members[a.member].name : a.member) : '', a.amount != null ? a.amount : '', a.title, a.description || '']); });
    aSheet.getRange(1, 1, aRows.length, 7).setValues(aRows);

    var wpRes = payload.webPush ? sendPush(payload.webPush) : null;
    return jsonOut({ ok: true, syncedAt: now, state: state, webPushResult: wpRes });
  } finally { lock.releaseLock(); }
}
```
