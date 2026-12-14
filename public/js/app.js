// Single page dashboard. Every view below calls the REST routes in app.js on the server.
var ME = null;
var main = document.getElementById('main');

var NAV = {
    admin: [['dashboard','Dashboard'],['students','Students'],['rooms','Rooms and blocks'],['rates','Rates and fines'],['attendance','Mess attendance'],['charges','Room charges'],['fines','Fines'],['bills','Bills'],['payments','Payments'],['dues','Pending dues'],['reports','Reports'],['users','User accounts']],
    warden: [['dashboard','Dashboard'],['students','Students'],['rooms','Rooms and blocks'],['rates','Rates and fines'],['attendance','Mess attendance'],['charges','Room charges'],['fines','Fines'],['bills','Bills'],['dues','Pending dues'],['reports','Reports']],
    accountant: [['dashboard','Dashboard'],['bills','Bills'],['payments','Payments'],['dues','Pending dues'],['reports','Reports']],
    student: [['dashboard','Dashboard'],['bills','My bills'],['payments','My payments']]
};
var ROLE_NAMES = {admin:'Admin', warden:'Warden', accountant:'Accountant', student:'Student'};

// ---------- small helpers ----------
function $(id) { return document.getElementById(id); }
function h(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function(c) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
function money(n) { return 'Rs ' + Number(n || 0).toLocaleString('en-IN', {minimumFractionDigits: 2, maximumFractionDigits: 2}); }
function pad(n) { return ('0' + n).slice(-2); }
function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function monthNow(offset) { var d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + offset); return d.getFullYear() + '-' + pad(d.getMonth() + 1); }
function monthLabel(m) { var n = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']; return n[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(0, 4); }
function isRole() { return Array.prototype.indexOf.call(arguments, ME.role_key) >= 0; }
function toast(msg, isErr) {
    var d = document.createElement('div');
    d.textContent = msg;
    if(isErr) d.className = 'err';
    $('toast').appendChild(d);
    setTimeout(function() { if(d.parentNode) d.parentNode.removeChild(d); }, 4500);
}
function fail(err) {
    if(err.status == 401) { window.location.href = '/login.html'; return; }
    toast(err.message, true);
}
function badge(b) {
    var overdue = Number(b.is_overdue) == 1;
    return '<span class="badge ' + (overdue ? 'overdue' : h(String(b.status).toLowerCase())) + '">' + (overdue ? 'Overdue' : h(b.status)) + '</span>';
}
function setTitle(t) { $('pageTitle').textContent = t; document.title = t + ' - Hostel Bill Generator'; }
function options(list, valueKey, labelFn, selected) {
    return list.map(function(x) { return '<option value="' + h(x[valueKey]) + '"' + (String(x[valueKey]) == String(selected) ? ' selected' : '') + '>' + h(labelFn(x)) + '</option>'; }).join('');
}
// Builds a table from column definitions: [key, label, 'money' | 'text' | 'num']
function dataTable(rows, cols) {
    if(!rows.length) return '<p class="empty">No records found.</p>';
    return '<div class="tablewrap"><table><thead><tr>' + cols.map(function(c) { return '<th' + (c[2] == 'money' || c[2] == 'num' ? ' class="r"' : '') + '>' + c[1] + '</th>'; }).join('') + '</tr></thead><tbody>' +
        rows.map(function(r) {
            return '<tr>' + cols.map(function(c) {
                var v = r[c[0]];
                if(c[2] == 'money') return '<td class="r">' + money(v) + '</td>';
                if(c[2] == 'num') return '<td class="r">' + h(v) + '</td>';
                return '<td>' + h(v) + '</td>';
            }).join('') + '</tr>';
        }).join('') + '</tbody></table></div>';
}

// ---------- DASHBOARD ----------
// The overview bento lives in dashboard.js (renderDashboard).
function dashboard() { return renderDashboard(); }

// ---------- STUDENTS (FR-03) ----------
function students() {
    setTitle('Students');
    var canEdit = isRole('admin', 'warden');
    return Promise.all([api('GET', '/api/students'), api('GET', '/api/rooms')]).then(function(r) {
        var list = r[0].students, rooms = r[1].rooms;
        function roomLabel(x) { return x.block_name + ' / ' + x.room_number + ' (' + x.occupants + '/' + x.capacity + ' beds)'; }
        var html = '';
        if(canEdit) {
            html += '<div class="panel"><h2 id="formTitle">Add a student</h2><input type="hidden" id="sId"><div class="formgrid">' +
                '<div><label>Name</label><input id="sName"></div><div><label>USN</label><input id="sUsn"></div>' +
                '<div><label>Phone</label><input id="sPhone"></div><div><label>Parent name</label><input id="sParent"></div>' +
                '<div><label>Parent phone</label><input id="sParentPhone"></div>' +
                '<div><label>Room</label><select id="sRoom"><option value="">No room yet</option>' + options(rooms, 'room_id', roomLabel, '') + '</select></div>' +
                '<div><label>Joined on</label><input id="sJoined" type="date" value="' + today() + '"></div>' +
                '<div><label>Status</label><select id="sStatus"><option>Active</option><option>Left</option></select></div></div>' +
                '<p><button class="btn" id="sSave" type="button">Save student</button> <button class="btn ghost" id="sClear" type="button">Clear form</button></p></div>';
        }
        html += '<div class="panel"><div class="toolbar"><div><label>Search name or USN</label><input id="sSearch"></div></div><div id="sTable"></div></div>';
        main.innerHTML = html;

        function draw() {
            var term = $('sSearch').value.toLowerCase();
            var rows = list.filter(function(s) { return !term || s.name.toLowerCase().indexOf(term) >= 0 || s.usn.toLowerCase().indexOf(term) >= 0; });
            $('sTable').innerHTML = !rows.length ? '<p class="empty">No students found.</p>' : '<div class="tablewrap"><table><thead><tr><th>Name</th><th>USN</th><th>Block / room</th><th>Phone</th><th>Parent phone</th><th>Status</th>' + (canEdit ? '<th></th>' : '') + '</tr></thead><tbody>' +
                rows.map(function(s) {
                    return '<tr><td>' + h(s.name) + '</td><td>' + h(s.usn) + '</td><td>' + h(s.block_name || '-') + ' / ' + h(s.room_number || '-') + '</td><td>' + h(s.phone) + '</td><td>' + h(s.parent_phone) + '</td><td><span class="badge ' + h(s.status.toLowerCase()) + '">' + h(s.status) + '</span></td>' +
                        (canEdit ? '<td><button class="btn small ghost" data-edit="' + s.student_id + '">Edit</button> <button class="btn small danger" data-del="' + s.student_id + '">Delete</button></td>' : '') + '</tr>';
                }).join('') + '</tbody></table></div>';
        }
        draw();
        $('sSearch').oninput = draw;
        if(!canEdit) return;
        function clearForm() {
            ['sId','sName','sUsn','sPhone','sParent','sParentPhone'].forEach(function(id) { $(id).value = ''; });
            $('sRoom').value = ''; $('sStatus').value = 'Active'; $('sUsn').disabled = false; $('sJoined').value = today();
            $('formTitle').textContent = 'Add a student';
        }
        $('sClear').onclick = clearForm;
        $('sTable').onclick = function(e) {
            var edit = e.target.getAttribute('data-edit'), del = e.target.getAttribute('data-del');
            if(edit) {
                var s = list.filter(function(x) { return x.student_id == edit; })[0];
                $('sId').value = s.student_id; $('sName').value = s.name; $('sUsn').value = s.usn; $('sUsn').disabled = true;
                $('sPhone').value = s.phone || ''; $('sParent').value = s.parent_name || ''; $('sParentPhone').value = s.parent_phone || '';
                $('sRoom').value = s.room_id || ''; $('sStatus').value = s.status;
                $('formTitle').textContent = 'Edit student'; window.scrollTo(0, 0);
            }
            if(del && confirm('Delete this student?')) api('DELETE', '/api/students/' + del).then(function(d) { toast(d.message); students(); }).catch(fail);
        };
        $('sSave').onclick = function() {
            var id = $('sId').value;
            var body = {name: $('sName').value, usn: $('sUsn').value, phone: $('sPhone').value, parent_name: $('sParent').value, parent_phone: $('sParentPhone').value, room_id: $('sRoom').value, joined_on: $('sJoined').value, status: $('sStatus').value};
            api(id ? 'PUT' : 'POST', '/api/students' + (id ? '/' + id : ''), body).then(function(d) { toast(d.message); students(); }).catch(fail);
        };
    });
}

// ---------- ROOMS AND BLOCKS (FR-04) ----------
function rooms() {
    setTitle('Rooms and blocks');
    var admin = isRole('admin');
    return Promise.all([api('GET', '/api/blocks'), api('GET', '/api/rooms')]).then(function(r) {
        var blocks = r[0].blocks, list = r[1].rooms;
        var types = ['Single', 'Double', 'Triple', 'Dormitory'];
        var html = '';
        if(admin) {
            html += '<div class="panel"><h2>Add block</h2><div class="toolbar"><div><label>Block name</label><input id="bName"></div><button class="btn" id="bAdd" type="button">Add block</button></div>' +
                '<h2>Add room</h2><div class="formgrid"><div><label>Block</label><select id="rBlock">' + options(blocks, 'block_id', function(b) { return b.block_name; }, '') + '</select></div>' +
                '<div><label>Room number</label><input id="rNum"></div><div><label>Room type</label><select id="rType">' + types.map(function(t) { return '<option>' + t + '</option>'; }).join('') + '</select></div>' +
                '<div><label>Capacity</label><input id="rCap" type="number" min="1" value="2"></div><div><label>Rent per student per month (Rs)</label><input id="rRent" type="number" min="0" step="0.01" value="3500"></div>' +
                '<div><button class="btn" id="rAdd" type="button">Add room</button></div></div></div>';
        }
        html += '<div class="panel"><h2>Rooms</h2>' + (!list.length ? '<p class="empty">No rooms yet.</p>' : '<div class="tablewrap"><table><thead><tr><th>Block</th><th>Room</th><th>Type</th><th>Capacity</th><th>Occupied</th><th class="r">Rent / student</th>' + (admin ? '<th></th>' : '') + '</tr></thead><tbody>' +
            list.map(function(x) {
                if(!admin) return '<tr><td>' + h(x.block_name) + '</td><td>' + h(x.room_number) + '</td><td>' + h(x.room_type) + '</td><td>' + x.capacity + '</td><td>' + x.occupants + '</td><td class="r">' + money(x.monthly_rent) + '</td></tr>';
                return '<tr><td>' + h(x.block_name) + '</td><td>' + h(x.room_number) + '</td><td><select id="t' + x.room_id + '">' + types.map(function(t) { return '<option' + (t == x.room_type ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select></td>' +
                    '<td><input id="c' + x.room_id + '" type="number" min="1" value="' + x.capacity + '"></td><td>' + x.occupants + '</td><td class="r"><input id="m' + x.room_id + '" type="number" min="0" step="0.01" value="' + x.monthly_rent + '"></td>' +
                    '<td><button class="btn small" data-save="' + x.room_id + '">Save</button> <button class="btn small danger" data-del="' + x.room_id + '">Delete</button></td></tr>';
            }).join('') + '</tbody></table></div>') + '</div>';
        main.innerHTML = html;
        if(!admin) return;
        $('bAdd').onclick = function() { api('POST', '/api/blocks', {block_name: $('bName').value}).then(function(d) { toast(d.message); rooms(); }).catch(fail); };
        $('rAdd').onclick = function() { api('POST', '/api/rooms', {block_id: $('rBlock').value, room_number: $('rNum').value, room_type: $('rType').value, capacity: $('rCap').value, monthly_rent: $('rRent').value}).then(function(d) { toast(d.message); rooms(); }).catch(fail); };
        main.onclick = function(e) {
            var save = e.target.getAttribute('data-save'), del = e.target.getAttribute('data-del');
            if(save) api('PUT', '/api/rooms/' + save, {room_type: $('t' + save).value, capacity: $('c' + save).value, monthly_rent: $('m' + save).value}).then(function(d) { toast(d.message); rooms(); }).catch(fail);
            if(del && confirm('Delete this room?')) api('DELETE', '/api/rooms/' + del).then(function(d) { toast(d.message); rooms(); }).catch(fail);
        };
    });
}

// ---------- RATES (FR-05) ----------
function rates() {
    setTitle('Rates and fines');
    var admin = isRole('admin');
    return api('GET', '/api/rates').then(function(d) {
        main.innerHTML = '<div class="panel"><h2>Billing rates</h2>' + (admin ? '<p class="note" style="margin-top:0">New rates apply to bills generated after you save. Existing bills are not changed.</p>' : '') +
            '<div class="tablewrap"><table><thead><tr><th>Group</th><th>Rate</th><th class="r">Value (Rs or days)</th>' + (admin ? '<th></th>' : '') + '</tr></thead><tbody>' +
            d.rates.map(function(x) {
                return '<tr><td>' + h(x.rate_group) + '</td><td>' + h(x.rate_label) + '</td>' + (admin ? '<td class="r"><input type="number" min="0" step="0.01" id="v_' + h(x.rate_key) + '" value="' + x.rate_value + '"></td><td><button class="btn small" data-key="' + h(x.rate_key) + '">Save</button></td>' : '<td class="r">' + h(x.rate_value) + '</td>') + '</tr>';
            }).join('') + '</tbody></table></div></div>';
        if(admin) main.onclick = function(e) {
            var key = e.target.getAttribute('data-key');
            if(key) api('PUT', '/api/rates/' + key, {rate_value: $('v_' + key).value}).then(function(r) { toast(r.message); }).catch(fail);
        };
    });
}

// ---------- MESS ATTENDANCE (FR-06) ----------
function attendance() {
    setTitle('Mess attendance');
    main.innerHTML = '<div class="panel"><div class="toolbar"><div><label>Date</label><input type="date" id="aDate" value="' + today() + '"></div><button class="btn ghost" id="aLoad" type="button">Load</button>' +
        '<button class="btn ghost" id="aAll" type="button">Mark all present</button><button class="btn ghost" id="aNone" type="button">Mark all absent</button><button class="btn" id="aSave" type="button">Save attendance</button></div><div id="aTable"></div></div>' +
        '<div class="panel"><h2>Monthly days present</h2><div class="toolbar"><div><label>Month</label><input type="month" id="mMonth" value="' + monthNow(-1) + '"></div><button class="btn ghost" id="mLoad" type="button">Show</button></div><div id="mTable"></div></div>';
    function load() {
        api('GET', '/api/attendance?date=' + $('aDate').value).then(function(d) {
            $('aTable').innerHTML = !d.records.length ? '<p class="empty">No active students.</p>' : '<div class="tablewrap"><table><thead><tr><th>Present</th><th>Name</th><th>USN</th><th>Room</th></tr></thead><tbody>' +
                d.records.map(function(r) { return '<tr><td><input type="checkbox" class="aChk" data-id="' + r.student_id + '"' + (r.present === null || Number(r.present) == 1 ? ' checked' : '') + '></td><td>' + h(r.name) + '</td><td>' + h(r.usn) + '</td><td>' + h(r.room_number || '-') + '</td></tr>'; }).join('') + '</tbody></table></div>';
        }).catch(fail);
    }
    function summary() {
        api('GET', '/api/attendance/summary?month=' + $('mMonth').value).then(function(d) {
            $('mTable').innerHTML = dataTable(d.summary, [['name','Name'],['usn','USN'],['days_present','Days present','num'],['days_marked','Days marked','num']]);
        }).catch(fail);
    }
    function setAll(v) { Array.prototype.forEach.call(document.querySelectorAll('.aChk'), function(c) { c.checked = v; }); }
    $('aLoad').onclick = load; $('mLoad').onclick = summary;
    $('aAll').onclick = function() { setAll(true); }; $('aNone').onclick = function() { setAll(false); };
    $('aSave').onclick = function() {
        var records = Array.prototype.map.call(document.querySelectorAll('.aChk'), function(c) { return {student_id: c.getAttribute('data-id'), present: c.checked}; });
        api('POST', '/api/attendance', {date: $('aDate').value, records: records}).then(function(d) { toast(d.message); summary(); }).catch(fail);
    };
    load(); summary();
    return Promise.resolve();
}

// ---------- ROOM CHARGES (FR-07) ----------
function charges() {
    setTitle('Room charges');
    main.innerHTML = '<div class="panel"><p style="margin-top:0">Enter the monthly electricity, water and other charges for each room. The amount is split equally among the students living in the room.</p>' +
        '<div class="toolbar"><div><label>Billing month</label><input type="month" id="cMonth" value="' + monthNow(-1) + '"></div><button class="btn ghost" id="cLoad" type="button">Load rooms</button></div><div id="cTable"></div></div>';
    function load() {
        api('GET', '/api/charges?month=' + $('cMonth').value).then(function(d) {
            $('cTable').innerHTML = '<div class="tablewrap"><table><thead><tr><th>Block</th><th>Room</th><th>Students</th><th>Electricity (Rs)</th><th>Water (Rs)</th><th>Other (Rs)</th><th class="r">Share per student</th><th></th></tr></thead><tbody>' +
                d.charges.map(function(c) {
                    return '<tr><td>' + h(c.block_name) + '</td><td>' + h(c.room_number) + '</td><td>' + c.occupants + '</td>' +
                        ['electricity', 'water', 'other'].map(function(f) { return '<td><input type="number" min="0" step="0.01" class="cIn" data-room="' + c.room_id + '" data-f="' + f + '" data-n="' + c.occupants + '" value="' + c[f] + '"></td>'; }).join('') +
                        '<td class="r" id="sh' + c.room_id + '">' + shareText(c) + '</td><td><button class="btn small" data-save="' + c.room_id + '">Save</button></td></tr>';
                }).join('') + '</tbody></table></div>';
        }).catch(fail);
    }
    function shareText(c) { return c.occupants > 0 ? money((Number(c.electricity) + Number(c.water) + Number(c.other)) / c.occupants) : '-'; }
    function rowValues(room) {
        var o = {}; Array.prototype.forEach.call(document.querySelectorAll('.cIn[data-room="' + room + '"]'), function(i) { o[i.getAttribute('data-f')] = i.value || 0; }); return o;
    }
    $('cLoad').onclick = load;
    $('cTable').oninput = function(e) {
        var room = e.target.getAttribute('data-room'); if(!room) return;
        var v = rowValues(room), n = Number(e.target.getAttribute('data-n'));
        $('sh' + room).textContent = n > 0 ? money((Number(v.electricity) + Number(v.water) + Number(v.other)) / n) : '-';
    };
    $('cTable').onclick = function(e) {
        var room = e.target.getAttribute('data-save'); if(!room) return;
        var v = rowValues(room);
        api('POST', '/api/charges', {room_id: room, bill_month: $('cMonth').value, electricity: v.electricity, water: v.water, other: v.other}).then(function(d) { toast(d.message); }).catch(fail);
    };
    load();
    return Promise.resolve();
}

// ---------- FINES ----------
function fines() {
    setTitle('Fines');
    return Promise.all([api('GET', '/api/students'), api('GET', '/api/rates'), api('GET', '/api/fines')]).then(function(r) {
        var studs = r[0].students.filter(function(s) { return s.status == 'Active'; });
        var rules = r[1].rates.filter(function(x) { return x.rate_group == 'Fine'; });
        main.innerHTML = '<div class="panel"><h2>Add a fine</h2><div class="formgrid"><div><label>Student</label><select id="fStudent">' + options(studs, 'student_id', function(s) { return s.name + ' (' + s.usn + ')'; }, '') + '</select></div>' +
            '<div><label>Bill month</label><input type="month" id="fMonth" value="' + monthNow(0) + '"></div>' +
            '<div><label>Fine rule</label><select id="fRule"><option value="">Other</option>' + rules.map(function(x) { return '<option value="' + x.rate_value + '" data-label="' + h(x.rate_label) + '">' + h(x.rate_label) + ' (Rs ' + x.rate_value + ')</option>'; }).join('') + '</select></div>' +
            '<div><label>Amount (Rs)</label><input type="number" min="1" step="0.01" id="fAmount"></div><div><label>Reason</label><input id="fReason" placeholder="Short note"></div><div><button class="btn" id="fAdd" type="button">Add fine</button></div></div>' +
            '<p class="note">A fine is included in the bill of the month you choose. Add it before the bill for that month is generated.</p></div>' +
            '<div class="panel"><h2>Fines entered</h2>' + (!r[2].fines.length ? '<p class="empty">No fines yet.</p>' : '<div class="tablewrap"><table><thead><tr><th>Month</th><th>Student</th><th>Reason</th><th class="r">Amount</th><th>Added by</th><th></th></tr></thead><tbody>' +
                r[2].fines.map(function(f) { return '<tr><td>' + h(f.bill_month) + '</td><td>' + h(f.name) + ' (' + h(f.usn) + ')</td><td>' + h(f.reason) + '</td><td class="r">' + money(f.amount) + '</td><td>' + h(f.created_by) + '</td><td><button class="btn small danger" data-del="' + f.fine_id + '">Remove</button></td></tr>'; }).join('') + '</tbody></table></div>') + '</div>';
        $('fRule').onchange = function() {
            var o = $('fRule').options[$('fRule').selectedIndex];
            if($('fRule').value) { $('fAmount').value = $('fRule').value; $('fReason').value = o.getAttribute('data-label'); }
        };
        $('fAdd').onclick = function() {
            api('POST', '/api/fines', {student_id: $('fStudent').value, bill_month: $('fMonth').value, amount: $('fAmount').value, reason: $('fReason').value}).then(function(d) { toast(d.message); fines(); }).catch(fail);
        };
        main.onclick = function(e) {
            var del = e.target.getAttribute('data-del');
            if(del && confirm('Remove this fine?')) api('DELETE', '/api/fines/' + del).then(function(d) { toast(d.message); fines(); }).catch(fail);
        };
    });
}

// ---------- BILLS (FR-08, FR-09, FR-10, FR-11) ----------
function bills() {
    var student = isRole('student');
    var canGen = isRole('admin', 'warden');
    setTitle(student ? 'My bills' : 'Bills');
    var html = '';
    if(canGen) {
        html += '<div class="panel"><h2>Generate monthly bills</h2><p style="margin-top:0">Creates a draft bill for every active student from room rent, mess days present, room charges, maintenance fee and fines. Review or correct a draft, then finalise it.</p>' +
            '<div class="toolbar"><div><label>Month to bill</label><input type="month" id="gMonth" value="' + monthNow(-1) + '"></div><button class="btn" id="gGo" type="button">Generate bills</button><button class="btn ghost" id="gFinal" type="button">Finalise all drafts of this month</button></div></div>';
    }
    html += '<div class="panel"><div class="toolbar"><div><label>Month</label><input type="month" id="fMonth"></div>' +
        '<div><label>Status</label><select id="fStatus"><option value="">All</option>' + (student ? '' : '<option>Draft</option>') + '<option>Unpaid</option><option>Partial</option><option>Paid</option></select></div>' +
        (student ? '' : '<div><label>Search name or USN</label><input id="fSearch"></div>') +
        '<button class="btn ghost" id="fGo" type="button">Show</button></div><div id="bTable"></div></div>';
    main.innerHTML = html;

    function load() {
        var qs = '?month=' + encodeURIComponent($('fMonth').value) + '&status=' + encodeURIComponent($('fStatus').value) + (student ? '' : '&q=' + encodeURIComponent($('fSearch').value));
        api('GET', '/api/bills' + qs).then(function(d) {
            $('bTable').innerHTML = !d.bills.length ? '<p class="empty">No bills found.</p>' : '<div class="tablewrap"><table><thead><tr><th>Month</th>' + (student ? '' : '<th>Student</th><th>USN</th>') + '<th class="r">Total</th><th class="r">Paid</th><th class="r">Balance</th><th>Due date</th><th>Status</th><th></th></tr></thead><tbody>' +
                d.bills.map(function(b) {
                    return '<tr class="' + (Number(b.is_overdue) ? 'overdue' : '') + '"><td>' + monthLabel(b.bill_month) + '</td>' + (student ? '' : '<td>' + h(b.name) + '</td><td>' + h(b.usn) + '</td>') +
                        '<td class="r">' + money(b.total_amount) + '</td><td class="r">' + money(b.paid_amount) + '</td><td class="r">' + money(b.balance) + '</td><td>' + h(b.due_date) + '</td><td>' + badge(b) + '</td>' +
                        '<td><a class="btn small ghost" href="/bill.html?id=' + b.bill_id + '">' + (b.status == 'Draft' && canGen ? 'Preview / correct' : 'View bill') + '</a>' +
                        (b.status == 'Draft' && canGen ? ' <button class="btn small" data-fin="' + b.bill_id + '">Finalise</button> <button class="btn small danger" data-del="' + b.bill_id + '">Delete</button>' : '') + '</td></tr>';
                }).join('') + '</tbody></table></div>';
        }).catch(fail);
    }
    $('fGo').onclick = load;
    $('bTable').onclick = function(e) {
        var fin = e.target.getAttribute('data-fin'), del = e.target.getAttribute('data-del');
        if(fin) api('PATCH', '/api/bills/' + fin + '/finalize').then(function(d) { toast(d.message); load(); }).catch(fail);
        if(del && confirm('Delete this draft bill?')) api('DELETE', '/api/bills/' + del).then(function(d) { toast(d.message); load(); }).catch(fail);
    };
    if(canGen) {
        $('gGo').onclick = function() { api('POST', '/api/bills/generate', {month: $('gMonth').value}).then(function(d) { toast(d.message); $('fMonth').value = $('gMonth').value; load(); }).catch(fail); };
        $('gFinal').onclick = function() {
            if(!confirm('Finalise every draft bill of ' + $('gMonth').value + '? Finalised bills cannot be corrected.')) return;
            api('POST', '/api/bills/finalize-month', {month: $('gMonth').value}).then(function(d) { toast(d.message); $('fMonth').value = $('gMonth').value; load(); }).catch(fail);
        };
    }
    load();
    return Promise.resolve();
}

// ---------- PAYMENTS (FR-12) ----------
function payments() {
    var canPay = isRole('admin', 'accountant');
    setTitle(isRole('student') ? 'My payments' : 'Payments');
    var calls = [api('GET', '/api/payments')];
    if(canPay) calls.push(api('GET', '/api/dues'));
    return Promise.all(calls).then(function(r) {
        var list = r[0].payments, html = '';
        if(canPay) {
            var dues = r[1].dues.filter(function(b) { return b.status != 'Draft'; });
            html += '<div class="panel"><h2>Record a payment</h2>' + (!dues.length ? '<p class="empty">There are no pending bills.</p>' :
                '<div class="formgrid"><div><label>Bill</label><select id="pBill">' + dues.map(function(b) { return '<option value="' + b.bill_id + '" data-bal="' + b.balance + '">' + monthLabel(b.bill_month) + ' - ' + h(b.name) + ' (' + h(b.usn) + ') - due ' + money(b.balance) + '</option>'; }).join('') + '</select></div>' +
                '<div><label>Amount (Rs)</label><input type="number" min="1" step="0.01" id="pAmount"></div><div><label>Date</label><input type="date" id="pDate" value="' + today() + '"></div>' +
                '<div><label>Mode</label><select id="pMode"><option>Cash</option><option>UPI</option><option>Card</option><option>Bank Transfer</option><option>Cheque</option></select></div>' +
                '<div><label>Note</label><input id="pNote"></div><div><button class="btn" id="pSave" type="button">Save payment</button></div></div>' +
                '<p class="note">Enter a smaller amount for a partial payment. The balance stays on the bill.</p>') + '</div>';
        }
        html += '<div class="panel"><h2>Receipts</h2>' + (!list.length ? '<p class="empty">No payments recorded yet.</p>' : '<div class="tablewrap"><table><thead><tr><th>Receipt</th><th>Date</th><th>Student</th><th>Bill month</th><th>Mode</th><th class="r">Amount</th><th></th></tr></thead><tbody>' +
            list.map(function(p) { return '<tr><td>' + h(p.receipt_no) + '</td><td>' + h(p.paid_on) + '</td><td>' + h(p.name) + ' (' + h(p.usn) + ')</td><td>' + monthLabel(p.bill_month) + '</td><td>' + h(p.pay_mode) + '</td><td class="r">' + money(p.amount) + '</td><td><a class="btn small ghost" href="/bill.html?receipt=' + p.payment_id + '">Receipt</a></td></tr>'; }).join('') + '</tbody></table></div>') + '</div>';
        main.innerHTML = html;
        if(canPay && $('pBill')) {
            function fill() { $('pAmount').value = $('pBill').options[$('pBill').selectedIndex].getAttribute('data-bal'); }
            $('pBill').onchange = fill; fill();
            $('pSave').onclick = function() {
                api('POST', '/api/payments', {bill_id: $('pBill').value, amount: $('pAmount').value, paid_on: $('pDate').value, pay_mode: $('pMode').value, note: $('pNote').value}).then(function(d) { toast(d.message); payments(); }).catch(fail);
            };
        }
    });
}

// ---------- PENDING DUES (FR-13) ----------
// Pending dues lives in dues.js (renderDues), including the confirm-payment dialog.
function dues() { return renderDues(); }

// ---------- REPORTS (FR-14) ----------
function reports() {
    setTitle('Reports');
    var tab = 'collection';
    main.innerHTML = '<div class="tabs"><button data-tab="collection" class="on">Collection by block</button><button data-tab="defaulters">Defaulters</button><button data-tab="archive">Bill archive</button></div>' +
        '<div class="panel"><div class="toolbar"><div id="rMonthBox"><label>Month (optional)</label><input type="month" id="rMonth"></div><div id="rSearchBox" style="display:none"><label>Search name or USN</label><input id="rSearch"></div><button class="btn ghost" id="rGo" type="button">Show</button><a class="btn" id="rExport" href="#">Export Excel (CSV)</a></div><div id="rTable"></div></div>';
    var defs = {
        collection: {url: '/api/reports/collection', cols: [['month','Month'],['block','Block'],['bills','Bills','num'],['billed','Billed','money'],['collected','Collected','money'],['pending','Pending','money']]},
        defaulters: {url: '/api/reports/defaulters', cols: [['name','Name'],['usn','USN'],['block','Block'],['room','Room'],['phone','Phone'],['parent_phone','Parent phone'],['overdue_bills','Overdue bills','num'],['amount_due','Amount due','money'],['oldest_due_date','Oldest due date']]},
        archive: {url: '/api/reports/archive', cols: [['month','Month'],['name','Name'],['usn','USN'],['block','Block'],['room','Room'],['room_rent','Rent','money'],['mess_days','Mess days','num'],['mess_amount','Mess','money'],['electricity_share','Electricity','money'],['water_share','Water','money'],['other_share','Other','money'],['maintenance','Maintenance','money'],['fines','Fines','money'],['total_amount','Total','money'],['paid_amount','Paid','money'],['status','Status']]}
    };
    function query() {
        var qs = [];
        if(tab != 'defaulters' && $('rMonth').value) qs.push('month=' + encodeURIComponent($('rMonth').value));
        if(tab == 'archive' && $('rSearch').value) qs.push('q=' + encodeURIComponent($('rSearch').value));
        return qs.join('&');
    }
    function load() {
        var d = defs[tab], qs = query();
        $('rExport').href = d.url + '?format=csv' + (qs ? '&' + qs : '');
        api('GET', d.url + (qs ? '?' + qs : '')).then(function(r) { $('rTable').innerHTML = dataTable(r.rows, d.cols); }).catch(fail);
    }
    $('rGo').onclick = load;
    document.querySelector('.tabs').onclick = function(e) {
        var t = e.target.getAttribute('data-tab'); if(!t) return;
        tab = t;
        Array.prototype.forEach.call(document.querySelectorAll('.tabs button'), function(b) { b.className = b.getAttribute('data-tab') == tab ? 'on' : ''; });
        $('rMonthBox').style.display = tab == 'defaulters' ? 'none' : '';
        $('rSearchBox').style.display = tab == 'archive' ? '' : 'none';
        load();
    };
    load();
    return Promise.resolve();
}

// ---------- USER ACCOUNTS (FR-02) ----------
function users() {
    setTitle('User accounts');
    return api('GET', '/api/users').then(function(d) {
        main.innerHTML = '<div class="panel"><h2>Create a staff account</h2><div class="formgrid"><div><label>Name</label><input id="uName"></div><div><label>Email</label><input id="uEmail" type="email"></div>' +
            '<div><label>Role</label><select id="uRole"><option value="warden">Warden</option><option value="accountant">Accountant</option><option value="admin">Admin</option></select></div>' +
            '<div><label>Password (8+ characters)</label><input id="uPass" type="password"></div><div><button class="btn" id="uAdd" type="button">Create account</button></div></div><p class="note">Students create their own login on the registration page using their USN.</p></div>' +
            '<div class="panel"><h2>All accounts</h2><div class="tablewrap"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th></th></tr></thead><tbody>' +
            d.users.map(function(u) {
                var self = u.user_id == ME.user_id;
                return '<tr><td>' + h(u.name) + '</td><td>' + h(u.email) + '</td><td>' + h(ROLE_NAMES[u.role_key] || u.role_key) + '</td><td><span class="badge ' + h(u.status.toLowerCase()) + '">' + h(u.status) + '</span></td><td>' +
                    (self ? '' : '<button class="btn small ghost" data-toggle="' + u.user_id + '" data-to="' + (u.status == 'Active' ? 'Inactive' : 'Active') + '">' + (u.status == 'Active' ? 'Deactivate' : 'Activate') + '</button>') + '</td></tr>';
            }).join('') + '</tbody></table></div></div>';
        $('uAdd').onclick = function() { api('POST', '/api/users', {name: $('uName').value, email: $('uEmail').value, role_key: $('uRole').value, password: $('uPass').value}).then(function(r) { toast(r.message); users(); }).catch(fail); };
        main.onclick = function(e) {
            var id = e.target.getAttribute('data-toggle');
            if(id) api('PATCH', '/api/users/' + id + '/status', {status: e.target.getAttribute('data-to')}).then(function(r) { toast(r.message); users(); }).catch(fail);
        };
    });
}

// ---------- ROUTER ----------
var VIEWS = {dashboard: dashboard, students: students, rooms: rooms, rates: rates, attendance: attendance, charges: charges, fines: fines, bills: bills, payments: payments, dues: dues, reports: reports, users: users};

function route() {
    var name = (window.location.hash || '#dashboard').slice(1);
    var allowed = NAV[ME.role_key].map(function(n) { return n[0]; });
    if(allowed.indexOf(name) < 0) name = 'dashboard';
    Array.prototype.forEach.call(document.querySelectorAll('#nav a'), function(a) { a.className = a.getAttribute('data-v') == name ? 'on' : ''; });
    $('sidebar').classList.remove('open');
    main.onclick = null; main.oninput = null;
    main.innerHTML = '<p class="empty">Loading...</p>';
    var result = VIEWS[name]();
    if(result && result.catch) result.catch(fail);
}

api('GET', '/api/auth/me').then(function(d) {
    ME = d.user;
    $('whoName').textContent = ME.name;
    $('whoRole').textContent = ROLE_NAMES[ME.role_key];
    $('whoInitials').textContent = String(ME.name || '?').split(/\s+/).map(function(p) { return p.charAt(0); }).join('').slice(0, 2).toUpperCase();
    $('today').textContent = new Date().toLocaleDateString('en-IN', {weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'});
    // Nav labels and icons are constants from NAV / ICONS, never user data.
    $('nav').insertAdjacentHTML('beforeend', NAV[ME.role_key].map(function(n) { return '<a href="#' + n[0] + '" data-v="' + n[0] + '">' + icon(n[0]) + '<span>' + n[1] + '</span></a>'; }).join(''));
    window.addEventListener('hashchange', route);
    route();
}).catch(function() { window.location.href = '/login.html'; });

$('logoutBtn').onclick = function() { api('POST', '/api/auth/logout').then(function() { window.location.href = '/login.html'; }); };
$('menuBtn').onclick = function() { $('sidebar').classList.toggle('open'); };
