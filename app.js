var express = require('express');
var bodyParser = require('body-parser');
var path = require('path');
var crypto = require('crypto');
var dbTools = require('./db');
var billing = require('./billing');

var getDb = dbTools.getDb, transaction = dbTools.transaction, nextId = dbTools.nextId, round2 = dbTools.round2;

var SESSION_HOURS = 8;
var DUPLICATE_KEY = 11000;
var OPEN_STATUSES = ['Unpaid', 'Partial'];
var IGNORE_CASE = {collation: {locale: 'en', strength: 2}}; // compares and sorts names the way people expect

var app = express();
app.set('query parser', 'simple'); // ?status[$ne]=x stays plain text instead of becoming a MongoDB operator
app.use(bodyParser.urlencoded({extended:false}));
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'public')));

// ---------- HELPERS ----------
function hashPassword(password) {
    var salt = crypto.randomBytes(16).toString('hex');
    var hash = crypto.pbkdf2Sync(password, salt, 10000, 32, 'sha256').toString('hex');
    return salt + ':' + hash;
}
function checkPassword(password, stored) {
    var parts = String(stored || '').split(':');
    if(parts.length != 2) return false;
    return crypto.pbkdf2Sync(password, parts[0], 10000, 32, 'sha256').toString('hex') == parts[1];
}

// Throwing fail(...) anywhere in a route sends that status and message to the browser
function fail(status, message) { var err = new Error(message); err.status = status; return err; }
function bad(message) { return fail(400, message); }
function sendError(res, err) {
    if(err.status) return res.status(err.status).json({error:err.message});
    if(err.code === DUPLICATE_KEY) return res.status(400).json({error:'This record already exists'});
    console.error(err);
    res.status(500).json({error:'Something went wrong on the server. Please try again.'});
}
// Wraps a route: checks the login and role first, then runs it and reports any error.
// roles: 'public', 'any' (every logged-in user) or a list of role names.
function route(roles, handler) {
    return async function(req, res) {
        try {
            if(roles != 'public' && !req.user) throw fail(401, 'Please log in');
            if(Array.isArray(roles) && roles.indexOf(req.user.role_key) < 0) throw fail(403, 'You do not have permission for this action');
            await handler(req, res, await getDb());
        } catch(err) { sendError(res, err); }
    };
}

// Only text and numbers get through, so a request can never put a MongoDB operator object into a query
function text(v) { return typeof v == 'string' || typeof v == 'number' ? String(v).trim() : ''; }
var MAX_AMOUNT = 10000000; // one crore: far above any real hostel amount, so a larger number is a typing mistake
function num(v) {
    var n = Number(v);
    if(Math.abs(n) > MAX_AMOUNT) throw bad('That amount is too large');
    return isFinite(n) ? n : 0;
}
function int(v) { return parseInt(v, 10); }
function validMonth(m) { return typeof m == 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m); }
function validDate(d) {
    if(typeof d != 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
    var date = new Date(d + 'T00:00:00Z');
    return !isNaN(date) && date.toISOString().slice(0, 10) == d;
}
function today() { return new Date().toISOString().slice(0, 10); }
function contains(v) { return new RegExp(text(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); }

// Money is sent as text with two decimals ("3500.00") and times as "YYYY-MM-DD HH:MM:SS"
var MONEY = ['room_rent','mess_rate','mess_amount','electricity_share','water_share','other_share','maintenance','fines','total_amount','paid_amount','balance',
    'amount','monthly_rent','rate_value','electricity','water','other','billed','collected','pending','amount_due','rent','mess','utilities','upkeep'];
function money(n) { return round2(n || 0).toFixed(2); }
function clean(doc) {
    var out = {};
    Object.keys(doc).forEach(function(k) {
        if(k == '_id') return;
        var v = doc[k];
        if(v instanceof Date) out[k] = v.toISOString().slice(0, 19).replace('T', ' ');
        else out[k] = MONEY.indexOf(k) >= 0 && typeof v == 'number' ? money(v) : v;
    });
    return out;
}
function csvCell(v) {
    if(v === null || v === undefined) return '';
    v = String(v);
    return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
}
function sendCsv(res, filename, rows) {
    var lines = [];
    if(rows.length) {
        var cols = Object.keys(rows[0]);
        lines.push(cols.join(','));
        rows.forEach(function(r) { lines.push(cols.map(function(c) { return csvCell(r[c]); }).join(',')); });
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="' + filename + '"');
    res.send(lines.join('\r\n'));
}

// ---------- SHARED PIPELINE STAGES ----------
// $lookup is MongoDB's join. Adds the matching document as `as`; with optional, rows without a match are kept.
function join(from, localField, foreignField, as, optional) {
    return [{$lookup: {from: from, localField: localField, foreignField: foreignField, as: as}},
        {$unwind: {path: '$' + as, preserveNullAndEmptyArrays: !!optional}}];
}
function orNull(field) { return {$ifNull: [field, null]}; }
var WITH_STUDENT = join('students', 'student_id', 'student_id', 's');
var WITH_ROOM = [].concat(join('rooms', 's.room_id', 'room_id', 'r', true), join('blocks', 'r.block_id', 'block_id', 'bl', true));
var WITH_STUDENT_AND_ROOM = WITH_STUDENT.concat(WITH_ROOM);
var BALANCE = {$subtract: ['$total_amount', '$paid_amount']};

function isOverdue() { return {$cond: [{$and: [{$in: ['$status', OPEN_STATUSES]}, {$lt: ['$due_date', today()]}]}, 1, 0]}; }

// Bills with their balance, overdue flag, student and room. match filters bills; studentMatch filters on s.*
async function findBills(db, match, studentMatch, sort) {
    var rows = await db.collection('bills').aggregate([{$match: match}].concat(WITH_STUDENT, studentMatch ? [{$match: studentMatch}] : [], WITH_ROOM, [
        {$set: {balance: BALANCE, is_overdue: isOverdue(), name: '$s.name', usn: '$s.usn', phone: orNull('$s.phone'), parent_name: orNull('$s.parent_name'),
            room_number: orNull('$r.room_number'), room_type: orNull('$r.room_type'), block_name: orNull('$bl.block_name')}},
        {$unset: ['s', 'r', 'bl']},
        {$sort: sort}
    ]), IGNORE_CASE).toArray();
    return rows.map(clean);
}
function nameOrUsn(q) { return text(q) ? {$or: [{'s.name': contains(q)}, {'s.usn': contains(q)}]} : null; }

// The student record that belongs to the logged-in student user
async function myStudent(db, req) {
    var student = await db.collection('students').findOne({user_id: req.user.user_id});
    if(!student) throw bad('No student record is linked to this login');
    return student;
}
async function billExists(db, studentIds, month) {
    return await db.collection('bills').countDocuments({student_id: {$in: studentIds}, bill_month: month}) > 0;
}

// ---------- WHO IS ASKING ----------
app.use(async function(req, res, next) {
    var cookie = (req.headers.cookie || '').split(';').map(function(x) { return x.trim(); }).find(function(x) { return x.indexOf('sid=') == 0; });
    req.user = null;
    if(!cookie) return next();
    try {
        var db = await getDb();
        var session = await db.collection('sessions').findOne({token: cookie.substring(4), expires_at: {$gt: new Date()}});
        if(session) {
            req.user = await db.collection('users').findOne({user_id: session.user_id, status: 'Active'});
            req.token = session.token;
        }
        next();
    } catch(err) { sendError(res, err); }
});
function publicUser(u) { return {user_id:u.user_id, name:u.name, email:u.email, role_key:u.role_key}; }

// ---------- LOGIN, LOGOUT AND REGISTRATION (FR-01, FR-02) ----------
app.post('/api/auth/login', route('public', async function(req, res, db) {
    var user = await db.collection('users').findOne({email: text(req.body.email).toLowerCase(), status: 'Active'});
    if(!user || !checkPassword(String(req.body.password || ''), user.password_hash)) throw fail(401, 'Incorrect email or password');
    var token = crypto.randomBytes(24).toString('hex');
    await db.collection('sessions').insertOne({token: token, user_id: user.user_id, created_at: new Date(), expires_at: new Date(Date.now() + SESSION_HOURS * 3600000)});
    res.setHeader('Set-Cookie', 'sid=' + token + '; Path=/; HttpOnly; SameSite=Lax' + (req.headers['x-forwarded-proto'] == 'https' ? '; Secure' : ''));
    res.json({user:publicUser(user)});
}));
app.post('/api/auth/logout', route('public', async function(req, res, db) {
    if(req.token) {
        await db.collection('sessions').deleteOne({token: req.token});
        res.setHeader('Set-Cookie', 'sid=; Path=/; HttpOnly; Max-Age=0');
    }
    res.json({message:'Logged out'});
}));
app.get('/api/auth/me', route('any', async function(req, res) { res.json({user:publicUser(req.user)}); }));
// A student registers with the USN the warden already entered, so only real hostel students get a login
app.post('/api/auth/register', route('public', async function(req, res) {
    var email = text(req.body.email).toLowerCase(), usn = text(req.body.usn).toLowerCase(), password = String(req.body.password || '');
    if(!email || !usn) throw bad('Email and USN are required');
    if(password.length < 8) throw bad('Password must have at least 8 characters');
    if(email.indexOf('@') < 1) throw bad('Enter a valid email address');
    var hash = hashPassword(password);
    await transaction(async function(db, session) {
        var student = await db.collection('students').findOne({usn: usn}, {session: session});
        if(!student) throw bad('No hostel student with this USN. Please contact the warden.');
        if(student.user_id) throw bad('This USN already has a login');
        var id = await nextId(db, 'users', 1, session);
        await db.collection('users').insertOne({user_id: id, name: student.name, email: email, password_hash: hash, role_key: 'student', status: 'Active', created_at: new Date()}, {session: session});
        await db.collection('students').updateOne({student_id: student.student_id}, {$set: {user_id: id, email: email}}, {session: session});
    });
    res.json({message:'Registration complete. You can log in now.'});
}));

// ---------- DASHBOARD ----------
async function billTotals(db, match) {
    var rows = await db.collection('bills').aggregate([{$match: match}, {$group: {_id: null, bills: {$sum: 1}, billed: {$sum: '$total_amount'}, paid: {$sum: '$paid_amount'}, overdue: {$sum: isOverdue()}}}]).toArray();
    return rows[0] || {bills: 0, billed: 0, paid: 0, overdue: 0};
}
async function studentStats(db, match) {
    var t = await billTotals(db, match), due = round2(t.billed - t.paid);
    return [
        {label:'Bills issued', value:t.bills, tone:''},
        {label:'Total billed', value:money(t.billed), tone:'', money:true},
        {label:'Paid', value:money(t.paid), tone:'ok', money:true},
        {label:'Amount due', value:money(due), tone:due > 0 ? 'warn' : 'ok', money:true},
        {label:'Overdue bills', value:t.overdue, tone:t.overdue > 0 ? 'warn' : 'ok'}
    ];
}
async function staffStats(db, match) {
    var r = await Promise.all([
        billTotals(db, match),
        db.collection('students').countDocuments({status: 'Active'}),
        db.collection('rooms').aggregate([{$group: {_id: null, beds: {$sum: '$capacity'}}}]).toArray(),
        db.collection('bills').countDocuments({status: 'Draft'})
    ]);
    var t = r[0];
    return [
        {label:'Active students', value:r[1], tone:''},
        {label:'Beds in hostel', value:r[2].length ? r[2][0].beds : 0, tone:''},
        {label:'Total billed', value:money(t.billed), tone:'', money:true},
        {label:'Collected', value:money(t.paid), tone:'ok', money:true},
        {label:'Pending', value:round2(t.billed - t.paid), tone:'warn', money:true},
        {label:'Overdue bills', value:t.overdue, tone:t.overdue > 0 ? 'warn' : 'ok'},
        {label:'Draft bills', value:r[3], tone:''}
    ];
}
// Chart, cost breakdown and latest bills shown under the numbers
async function dashExtras(db, issued) {
    var bills = db.collection('bills');
    var r = await Promise.all([
        bills.aggregate([{$match: issued}, {$group: {_id: '$bill_month', billed: {$sum: '$total_amount'}, collected: {$sum: '$paid_amount'}}}, {$sort: {_id: -1}}, {$limit: 12}]).toArray(),
        bills.aggregate([{$match: issued}, {$group: {_id: null, rent: {$sum: '$room_rent'}, mess: {$sum: '$mess_amount'}, utilities: {$sum: {$add: ['$electricity_share', '$water_share']}},
            upkeep: {$sum: {$add: ['$other_share', '$maintenance']}}, fines: {$sum: '$fines'}}}]).toArray(),
        bills.aggregate([{$match: issued}, {$sort: {bill_month: -1, bill_id: -1}}, {$limit: 4}].concat(WITH_STUDENT,
            [{$project: {_id: 0, bill_id: 1, bill_month: 1, total_amount: 1, paid_amount: 1, status: 1, due_date: 1, name: '$s.name', is_overdue: isOverdue()}}])).toArray()
    ]);
    return {
        monthly: r[0].reverse().map(function(m) { return {bill_month: m._id, billed: money(m.billed), collected: money(m.collected)}; }),
        breakdown: clean(r[1][0] || {rent: 0, mess: 0, utilities: 0, upkeep: 0, fines: 0}),
        recent: r[2].map(clean)
    };
}
app.get('/api/dashboard', route('any', async function(req, res, db) {
    var student = req.user.role_key == 'student' ? await myStudent(db, req) : null;
    var issued = Object.assign({status: {$ne: 'Draft'}}, student ? {student_id: student.student_id} : {});
    var r = await Promise.all([student ? studentStats(db, issued) : staffStats(db, issued), dashExtras(db, issued)]);
    res.json(Object.assign({stats: r[0]}, r[1]));
}));

// ---------- BLOCKS AND ROOMS (FR-04) ----------
app.get('/api/blocks', route(['admin','warden'], async function(req, res, db) {
    var rows = await db.collection('blocks').find({}, IGNORE_CASE).sort({block_name: 1}).toArray();
    res.json({blocks:rows.map(clean)});
}));
app.post('/api/blocks', route(['admin'], async function(req, res, db) {
    var name = text(req.body.block_name);
    if(!name) throw bad('Block name is required');
    if(await db.collection('blocks').findOne({block_name: name}, IGNORE_CASE)) throw bad('This record already exists');
    await db.collection('blocks').insertOne({block_id: await nextId(db, 'blocks'), block_name: name});
    res.json({message:'Block added'});
}));
// Rooms with their block name and number of active students, sorted by block and room number
async function roomList(db) {
    var r = await Promise.all([
        db.collection('rooms').aggregate(join('blocks', 'block_id', 'block_id', 'b').concat([{$set: {block_name: '$b.block_name'}}, {$unset: 'b'}, {$sort: {block_name: 1, room_number: 1}}]), IGNORE_CASE).toArray(),
        billing.occupancy(db)
    ]);
    return r[0].map(function(room) { return Object.assign({}, room, {occupants: r[1].get(room.room_id) || 0}); });
}
app.get('/api/rooms', route(['admin','warden'], async function(req, res, db) { res.json({rooms:(await roomList(db)).map(clean)}); }));
function checkRoomValues(b) {
    if(!(int(b.capacity) >= 1)) throw bad('Capacity must be at least 1');
    if(num(b.monthly_rent) < 0) throw bad('Rent cannot be negative');
    return {room_type: text(b.room_type) || 'Double', capacity: int(b.capacity), monthly_rent: round2(num(b.monthly_rent))};
}
app.post('/api/rooms', route(['admin'], async function(req, res, db) {
    var b = req.body, number = text(b.room_number), blockId = int(b.block_id);
    if(!blockId || !number) throw bad('Block and room number are required');
    var values = checkRoomValues(b);
    if(!await db.collection('blocks').findOne({block_id: blockId})) throw bad('Block not found');
    if(await db.collection('rooms').findOne({block_id: blockId, room_number: number}, IGNORE_CASE)) throw bad('This record already exists');
    await db.collection('rooms').insertOne(Object.assign({room_id: await nextId(db, 'rooms'), block_id: blockId, room_number: number}, values));
    res.json({message:'Room added'});
}));
app.put('/api/rooms/:id', route(['admin'], async function(req, res, db) {
    var id = int(req.params.id), values = checkRoomValues(req.body);
    var used = await db.collection('students').countDocuments({room_id: id, status: 'Active'});
    if(used > values.capacity) throw bad('Capacity cannot be less than the ' + used + ' students already in this room');
    await db.collection('rooms').updateOne({room_id: id}, {$set: values});
    res.json({message:'Room updated'});
}));
app.delete('/api/rooms/:id', route(['admin'], async function(req, res, db) {
    var id = int(req.params.id);
    if(await db.collection('students').countDocuments({room_id: id}) > 0) throw bad('Move the students out of this room before deleting it');
    await db.collection('rooms').deleteOne({room_id: id});
    res.json({message:'Room deleted'});
}));

// ---------- STUDENTS (FR-03) ----------
app.get('/api/students', route(['admin','warden'], async function(req, res, db) {
    var rows = await db.collection('students').aggregate([].concat(
        join('rooms', 'room_id', 'room_id', 'r', true), join('blocks', 'r.block_id', 'block_id', 'bl', true),
        [{$set: {room_number: orNull('$r.room_number'), room_type: orNull('$r.room_type'), block_name: orNull('$bl.block_name')}}, {$unset: ['r', 'bl']}, {$sort: {name: 1}}]
    ), IGNORE_CASE).toArray();
    res.json({students:rows.map(clean)});
}));
async function checkRoomSpace(db, roomId, studentId) {
    if(!roomId) return;
    var room = await db.collection('rooms').findOne({room_id: roomId});
    if(!room) throw bad('Room not found');
    var used = await db.collection('students').countDocuments({room_id: roomId, status: 'Active', student_id: {$ne: studentId}});
    if(used >= room.capacity) throw bad('Room capacity cannot be exceeded');
}
app.post('/api/students', route(['admin','warden'], async function(req, res, db) {
    var b = req.body, name = text(b.name), usn = text(b.usn).toLowerCase(), roomId = int(b.room_id) || null;
    if(!name || !usn) throw bad('Name and USN are required');
    await checkRoomSpace(db, roomId, 0);
    await db.collection('students').insertOne({student_id: await nextId(db, 'students'), user_id: null, name: name, usn: usn, phone: text(b.phone), email: text(b.email), parent_name: text(b.parent_name),
        parent_phone: text(b.parent_phone), room_id: roomId, status: 'Active', joined_on: validDate(b.joined_on) ? b.joined_on : today(), created_at: new Date()});
    res.json({message:'Student added'});
}));
app.put('/api/students/:id', route(['admin','warden'], async function(req, res, db) {
    var b = req.body, id = int(req.params.id), name = text(b.name), roomId = int(b.room_id) || null;
    var status = b.status == 'Left' ? 'Left' : 'Active';
    if(!name) throw bad('Name is required');
    if(status == 'Active') await checkRoomSpace(db, roomId, id);
    await db.collection('students').updateOne({student_id: id}, {$set: {name: name, phone: text(b.phone), parent_name: text(b.parent_name), parent_phone: text(b.parent_phone), room_id: roomId, status: status}});
    res.json({message:'Student updated'});
}));
app.delete('/api/students/:id', route(['admin','warden'], async function(req, res) {
    var id = int(req.params.id);
    await transaction(async function(db, session) {
        if(await db.collection('bills').countDocuments({student_id: id}, {session: session}) > 0) throw bad('This student has bills. Edit the student and set the status to Left instead of deleting.');
        for(var name of ['mess_attendance', 'fines', 'students']) await db.collection(name).deleteMany({student_id: id}, {session: session});
    });
    res.json({message:'Student deleted'});
}));

// ---------- RATE CONFIGURATION (FR-05) ----------
app.get('/api/rates', route(['admin','warden'], async function(req, res, db) {
    res.json({rates:(await db.collection('rates').find().sort({rate_group: 1, rate_id: 1}).toArray()).map(clean)});
}));
app.put('/api/rates/:key', route(['admin'], async function(req, res, db) {
    var value = Number(req.body.rate_value);
    if(!isFinite(value) || value < 0) throw bad('Enter a rate of zero or more');
    await db.collection('rates').updateOne({rate_key: req.params.key}, {$set: {rate_value: round2(num(value))}});
    res.json({message:'Rate saved'});
}));

// ---------- MESS ATTENDANCE (FR-06) ----------
function activeStudents(db) { return db.collection('students').find({status: 'Active'}, IGNORE_CASE).sort({name: 1}).toArray(); }
app.get('/api/attendance', route(['admin','warden'], async function(req, res, db) {
    var date = req.query.date;
    if(!validDate(date)) throw bad('Choose a valid date');
    var r = await Promise.all([activeStudents(db), db.collection('rooms').find().toArray(), db.collection('mess_attendance').find({att_date: date}).toArray()]);
    var rooms = new Map(r[1].map(function(x) { return [x.room_id, x.room_number]; }));
    var marks = new Map(r[2].map(function(x) { return [x.student_id, x.present]; }));
    res.json({date:date, records:r[0].map(function(s) {
        return {student_id: s.student_id, name: s.name, usn: s.usn, room_number: rooms.get(s.room_id) || null, present: marks.has(s.student_id) ? marks.get(s.student_id) : null};
    })});
}));
app.post('/api/attendance', route(['admin','warden'], async function(req, res, db) {
    var date = req.body.date, records = Array.isArray(req.body.records) ? req.body.records : [];
    if(!validDate(date)) throw bad('Choose a valid date');
    if(!records.length) throw bad('No attendance records were sent');
    if(records.some(function(r) { return !r || !int(r.student_id); })) throw bad('An attendance record has no student');
    await db.collection('mess_attendance').bulkWrite(records.map(function(r) {
        return {updateOne: {filter: {student_id: int(r.student_id), att_date: date}, update: {$set: {present: r.present ? 1 : 0}}, upsert: true}};
    }));
    res.json({message:'Attendance saved for ' + records.length + ' students'});
}));
app.get('/api/attendance/summary', route(['admin','warden'], async function(req, res, db) {
    var month = req.query.month;
    if(!validMonth(month)) throw bad('Choose a valid month');
    var r = await Promise.all([activeStudents(db), db.collection('mess_attendance').aggregate([
        {$match: {att_date: {$gte: month + '-01', $lte: month + '-31'}}},
        {$group: {_id: '$student_id', present: {$sum: '$present'}, marked: {$sum: 1}}}
    ]).toArray()]);
    var days = new Map(r[1].map(function(x) { return [x._id, x]; }));
    res.json({summary:r[0].map(function(s) {
        var d = days.get(s.student_id) || {present: 0, marked: 0};
        return {student_id: s.student_id, name: s.name, usn: s.usn, days_present: d.present, days_marked: d.marked};
    })});
}));

// ---------- ROOM CHARGES: ELECTRICITY, WATER, OTHER (FR-07) ----------
app.get('/api/charges', route(['admin','warden'], async function(req, res, db) {
    if(!validMonth(req.query.month)) throw bad('Choose a valid month');
    var r = await Promise.all([roomList(db), db.collection('room_charges').find({bill_month: req.query.month}).toArray()]);
    var charges = new Map(r[1].map(function(c) { return [c.room_id, c]; }));
    res.json({charges:r[0].map(function(room) {
        var c = charges.get(room.room_id) || {electricity: 0, water: 0, other: 0};
        return clean({room_id: room.room_id, block_name: room.block_name, room_number: room.room_number, occupants: room.occupants, electricity: c.electricity, water: c.water, other: c.other});
    })});
}));
app.post('/api/charges', route(['admin','warden'], async function(req, res, db) {
    var b = req.body, roomId = int(b.room_id);
    if(!validMonth(b.bill_month)) throw bad('Choose a valid month');
    if(num(b.electricity) < 0 || num(b.water) < 0 || num(b.other) < 0) throw bad('Charges cannot be negative');
    if(!await db.collection('rooms').findOne({room_id: roomId})) throw bad('Room not found');
    var students = await db.collection('students').distinct('student_id', {room_id: roomId});
    if(await billExists(db, students, b.bill_month)) throw bad('Bills already exist for this room and month. Delete the draft bills first to change the charges.');
    await db.collection('room_charges').updateOne({room_id: roomId, bill_month: b.bill_month},
        {$set: {electricity: round2(num(b.electricity)), water: round2(num(b.water)), other: round2(num(b.other))}}, {upsert: true});
    res.json({message:'Room charges saved'});
}));

// ---------- FINES ----------
app.get('/api/fines', route(['admin','warden'], async function(req, res, db) {
    var match = validMonth(req.query.month) ? {bill_month: req.query.month} : {};
    var rows = await db.collection('fines').aggregate([{$match: match}].concat(WITH_STUDENT, [{$set: {name: '$s.name', usn: '$s.usn'}}, {$unset: 's'}, {$sort: {fine_id: -1}}])).toArray();
    res.json({fines:rows.map(clean)});
}));
app.post('/api/fines', route(['admin','warden'], async function(req, res, db) {
    var b = req.body, studentId = int(b.student_id), amount = round2(num(b.amount));
    if(!validMonth(b.bill_month)) throw bad('Choose a valid month');
    if(amount <= 0) throw bad('Fine amount must be more than zero');
    if(!await db.collection('students').findOne({student_id: studentId})) throw bad('Student not found');
    if(await billExists(db, [studentId], b.bill_month)) throw bad('A bill already exists for this month. Delete the draft bill, add the fine, then generate the bill again.');
    await db.collection('fines').insertOne({fine_id: await nextId(db, 'fines'), student_id: studentId, bill_month: b.bill_month, amount: amount, reason: text(b.reason) || 'Fine', created_by: req.user.name, created_at: new Date()});
    res.json({message:'Fine added'});
}));
app.delete('/api/fines/:id', route(['admin','warden'], async function(req, res, db) {
    var fine = await db.collection('fines').findOne({fine_id: int(req.params.id)});
    if(!fine) throw fail(404, 'Fine not found');
    if(await billExists(db, [fine.student_id], fine.bill_month)) throw bad('A bill already exists for this month, so this fine cannot be removed');
    await db.collection('fines').deleteOne({fine_id: fine.fine_id});
    res.json({message:'Fine removed'});
}));

// ---------- BILLS (FR-08, FR-09, FR-10) - the calculation itself is in billing.js ----------
app.post('/api/bills/generate', route(['admin','warden'], async function(req, res, db) {
    var month = req.body.month;
    if(!validMonth(month)) throw bad('Choose a valid month');
    var created = await billing.generateBills(db, month);
    res.json({message:created + ' draft bills generated for ' + month + '. Students that already had a bill were skipped.', created:created});
}));
app.get('/api/bills', route('any', async function(req, res, db) {
    var mine = req.user.role_key == 'student', and = [];
    if(mine) and.push({student_id: (await myStudent(db, req)).student_id, status: {$ne: 'Draft'}});
    if(validMonth(req.query.month)) and.push({bill_month: req.query.month});
    if(text(req.query.status)) and.push({status: text(req.query.status)});
    if(!mine && req.query.student_id) and.push({student_id: int(req.query.student_id)});
    res.json({bills:await findBills(db, and.length ? {$and: and} : {}, mine ? null : nameOrUsn(req.query.q), {bill_month: -1, name: 1})});
}));
app.get('/api/bills/:id', route('any', async function(req, res, db) {
    var id = int(req.params.id), student = req.user.role_key == 'student';
    var bill = (await findBills(db, {bill_id: id}, null, {bill_id: 1}))[0];
    if(!bill) throw fail(404, 'Bill not found');
    if(student && ((await myStudent(db, req)).student_id != bill.student_id || bill.status == 'Draft')) throw fail(403, 'You can only view your own bills');
    var r = await Promise.all([
        db.collection('payments').find({bill_id: id}).sort({payment_id: 1}).toArray(),
        student ? [] : db.collection('bill_changes').find({bill_id: id}).sort({change_id: 1}).toArray()
    ]);
    res.json({bill:bill, payments:r[0].map(clean), changes:r[1].map(clean)});
}));
// Works out a corrected draft bill from the values sent; a field left out keeps its old value
var EDITABLE = ['mess_days','electricity_share','water_share','other_share','maintenance','fines'];
function correctedBill(old, sent) {
    var nw = {};
    EDITABLE.forEach(function(f) {
        nw[f] = round2(sent[f] === undefined || sent[f] === '' ? old[f] : Number(sent[f]));
        if(!(nw[f] >= 0 && nw[f] <= MAX_AMOUNT)) throw bad('Enter zero or a positive number for ' + f.replace('_', ' '));
    });
    nw.mess_days = Math.round(nw.mess_days);
    if(!billing.validMessDays(nw.mess_days, old.bill_month)) throw bad('Mess days cannot be more than ' + billing.daysInMonth(old.bill_month) + ' for this month');
    nw.mess_amount = round2(nw.mess_days * old.mess_rate);
    nw.total_amount = round2(old.room_rent + nw.mess_amount + nw.electricity_share + nw.water_share + nw.other_share + nw.maintenance + nw.fines);
    return nw;
}
// Correct a draft bill. Every changed value is written to the change log.
app.put('/api/bills/:id', route(['admin','warden'], async function(req, res) {
    var id = int(req.params.id);
    var answer = await transaction(async function(db, session) {
        var old = await db.collection('bills').findOne({bill_id: id}, {session: session});
        if(!old) throw fail(404, 'Bill not found');
        if(old.status != 'Draft') throw bad('Only draft bills can be corrected');
        var nw = correctedBill(old, req.body);
        var changed = EDITABLE.filter(function(f) { return old[f] != nw[f]; });
        if(!changed.length) return {message:'No changes to save'};
        var show = function(f, v) { return f == 'mess_days' ? String(v) : money(v); };
        var firstId = await nextId(db, 'bill_changes', changed.length, session);
        await db.collection('bills').updateOne({bill_id: id}, {$set: nw}, {session: session});
        await db.collection('bill_changes').insertMany(changed.map(function(f, i) {
            return {change_id: firstId + i, bill_id: id, field_name: f, old_value: show(f, old[f]), new_value: show(f, nw[f]), changed_by: req.user.name, note: text(req.body.note), changed_at: new Date()};
        }), {session: session});
        return {message:'Bill corrected. The change is saved in its history.', total_amount:nw.total_amount};
    });
    res.json(answer);
}));
app.patch('/api/bills/:id/finalize', route(['admin','warden'], async function(req, res, db) {
    var r = await db.collection('bills').updateOne({bill_id: int(req.params.id), status: 'Draft'}, {$set: {status: 'Unpaid', finalized_at: new Date()}});
    if(!r.modifiedCount) throw bad('Only a draft bill can be finalised');
    res.json({message:'Bill finalised'});
}));
app.post('/api/bills/finalize-month', route(['admin','warden'], async function(req, res, db) {
    if(!validMonth(req.body.month)) throw bad('Choose a valid month');
    var r = await db.collection('bills').updateMany({bill_month: req.body.month, status: 'Draft'}, {$set: {status: 'Unpaid', finalized_at: new Date()}});
    res.json({message:r.modifiedCount + ' bills finalised'});
}));
app.delete('/api/bills/:id', route(['admin','warden'], async function(req, res) {
    var id = int(req.params.id);
    await transaction(async function(db, session) {
        var r = await db.collection('bills').deleteOne({bill_id: id, status: 'Draft'}, {session: session});
        if(!r.deletedCount) throw bad('Only a draft bill can be deleted');
        await db.collection('bill_changes').deleteMany({bill_id: id}, {session: session});
    });
    res.json({message:'Draft bill deleted. Generate bills again to rebuild it.'});
}));

// ---------- PAYMENTS AND RECEIPTS (FR-12) ----------
app.get('/api/payments', route('any', async function(req, res, db) {
    var match = req.user.role_key == 'student' ? {student_id: (await myStudent(db, req)).student_id} : {};
    var rows = await db.collection('payments').aggregate([{$match: match}].concat(WITH_STUDENT, join('bills', 'bill_id', 'bill_id', 'b'), [
        {$set: {name: '$s.name', usn: '$s.usn', bill_month: '$b.bill_month'}}, {$unset: ['s', 'b']}, {$sort: {payment_id: -1}}
    ])).toArray();
    res.json({payments:rows.map(clean)});
}));
// The payment and the bill's new balance are saved in one transaction, so they can never disagree
app.post('/api/payments', route(['admin'], async function(req, res) {
    var b = req.body, amount = round2(num(b.amount));
    var mode = ['Cash','UPI','Card','Bank Transfer','Cheque'].indexOf(b.pay_mode) >= 0 ? b.pay_mode : 'Cash';
    if(amount <= 0) throw bad('Payment amount must be more than zero');
    if(!validDate(b.paid_on)) throw bad('Choose the payment date');
    var answer = await transaction(async function(db, session) {
        var bill = await db.collection('bills').findOne({bill_id: int(b.bill_id)}, {session: session});
        if(!bill) throw fail(404, 'Bill not found');
        if(bill.status == 'Draft') throw bad('Finalise the bill before taking payment');
        var balance = round2(bill.total_amount - bill.paid_amount);
        if(amount > balance) throw bad('Amount is more than the balance due (Rs ' + balance.toFixed(2) + ')');
        var id = await nextId(db, 'payments', 1, session);
        var receipt = 'RC' + String(id).padStart(6, '0');
        var paid = round2(bill.paid_amount + amount);
        var status = paid >= bill.total_amount ? 'Paid' : 'Partial';
        await db.collection('payments').insertOne({payment_id: id, bill_id: bill.bill_id, student_id: bill.student_id, amount: amount, pay_mode: mode, paid_on: b.paid_on,
            receipt_no: receipt, note: text(b.note), received_by: req.user.name, created_at: new Date()}, {session: session});
        await db.collection('bills').updateOne({bill_id: bill.bill_id}, {$set: {paid_amount: paid, status: status}}, {session: session});
        return {message:'Payment recorded. Receipt ' + receipt, payment_id:id, receipt_no:receipt, status:status};
    });
    res.json(answer);
}));
app.get('/api/payments/:id', route('any', async function(req, res, db) {
    var row = (await db.collection('payments').aggregate([{$match: {payment_id: int(req.params.id)}}].concat(WITH_STUDENT_AND_ROOM, join('bills', 'bill_id', 'bill_id', 'b'), [
        {$set: {name: '$s.name', usn: '$s.usn', user_id: '$s.user_id', bill_month: '$b.bill_month', total_amount: '$b.total_amount', paid_amount: '$b.paid_amount',
            balance: {$subtract: ['$b.total_amount', '$b.paid_amount']}, room_number: orNull('$r.room_number'), block_name: orNull('$bl.block_name')}},
        {$unset: ['s', 'r', 'bl', 'b']}
    ])).toArray())[0];
    if(!row) throw fail(404, 'Receipt not found');
    if(req.user.role_key == 'student' && row.user_id != req.user.user_id) throw fail(403, 'You can only view your own receipts');
    var payment = clean(row);
    delete payment.user_id;
    res.json({payment:payment});
}));

// ---------- DUES (FR-13) ----------
app.get('/api/dues', route(['admin','warden'], async function(req, res, db) {
    var rows = await findBills(db, {status: {$in: OPEN_STATUSES}}, null, {is_overdue: -1, due_date: 1, name: 1});
    res.json({dues:rows.map(function(r) {
        return Object.assign({}, r, {days_overdue: r.is_overdue ? Math.max(0, Math.floor((Date.now() - new Date(r.due_date).getTime()) / 86400000)) : 0});
    })});
}));

// ---------- REPORTS (FR-14) ----------
function sendReport(req, res, filename, rows) {
    if(req.query.format == 'csv') return sendCsv(res, filename + '.csv', rows);
    res.json({rows:rows});
}
app.get('/api/reports/collection', route(['admin','warden'], async function(req, res, db) {
    var month = validMonth(req.query.month) ? req.query.month : '';
    var match = Object.assign({status: {$ne: 'Draft'}}, month ? {bill_month: month} : {});
    var rows = await db.collection('bills').aggregate([{$match: match}].concat(WITH_STUDENT_AND_ROOM, [
        {$group: {_id: {month: '$bill_month', block: orNull('$bl.block_name')}, bills: {$sum: 1}, billed: {$sum: '$total_amount'}, collected: {$sum: '$paid_amount'}}},
        {$sort: {'_id.month': -1, '_id.block': 1}}
    ])).toArray();
    sendReport(req, res, 'collection-report' + (month ? '-' + month : ''), rows.map(function(r) {
        return clean({month: r._id.month, block: r._id.block, bills: r.bills, billed: r.billed, collected: r.collected, pending: r.billed - r.collected});
    }));
}));
app.get('/api/reports/defaulters', route(['admin','warden'], async function(req, res, db) {
    var rows = await db.collection('bills').aggregate([{$match: {status: {$in: OPEN_STATUSES}, due_date: {$lt: today()}}}].concat(WITH_STUDENT_AND_ROOM, [
        {$group: {_id: '$student_id', s: {$first: '$s'}, block: {$first: orNull('$bl.block_name')}, room: {$first: orNull('$r.room_number')},
            overdue_bills: {$sum: 1}, amount_due: {$sum: BALANCE}, oldest: {$min: '$due_date'}}},
        {$sort: {amount_due: -1, 's.name': 1}}
    ])).toArray();
    sendReport(req, res, 'defaulters-report', rows.map(function(r) {
        return clean({name: r.s.name, usn: r.s.usn, phone: r.s.phone, parent_phone: r.s.parent_phone, block: r.block, room: r.room, overdue_bills: r.overdue_bills, amount_due: r.amount_due, oldest_due_date: r.oldest});
    }));
}));
// Bill archive: every past bill stays searchable and can be exported
var ARCHIVE_FIELDS = ['room_rent','mess_days','mess_amount','electricity_share','water_share','other_share','maintenance','fines','total_amount','paid_amount','status','due_date'];
app.get('/api/reports/archive', route(['admin','warden'], async function(req, res, db) {
    var bills = await findBills(db, validMonth(req.query.month) ? {bill_month: req.query.month} : {}, nameOrUsn(req.query.q), {bill_month: -1, name: 1});
    sendReport(req, res, 'bill-archive', bills.map(function(b) {
        var row = {month: b.bill_month, name: b.name, usn: b.usn, block: b.block_name, room: b.room_number};
        ARCHIVE_FIELDS.forEach(function(f) { row[f] = b[f]; });
        return row;
    }));
}));

// ---------- USER ACCOUNTS (admin) ----------
app.get('/api/users', route(['admin'], async function(req, res, db) {
    var rows = await db.collection('users').find({}, IGNORE_CASE).project({_id: 0, user_id: 1, name: 1, email: 1, role_key: 1, status: 1, created_at: 1}).sort({role_key: 1, name: 1}).toArray();
    res.json({users:rows.map(clean)});
}));
app.post('/api/users', route(['admin'], async function(req, res, db) {
    var b = req.body, name = text(b.name), email = text(b.email).toLowerCase();
    if(['admin','warden'].indexOf(b.role_key) < 0) throw bad('Choose admin or warden. Students register themselves.');
    if(!name || !email) throw bad('Name and email are required');
    if(String(b.password || '').length < 8) throw bad('Password must have at least 8 characters');
    await db.collection('users').insertOne({user_id: await nextId(db, 'users'), name: name, email: email, password_hash: hashPassword(String(b.password)), role_key: b.role_key, status: 'Active', created_at: new Date()});
    res.json({message:'User account created'});
}));
app.patch('/api/users/:id/status', route(['admin'], async function(req, res, db) {
    var id = int(req.params.id), status = req.body.status == 'Inactive' ? 'Inactive' : 'Active';
    if(id == req.user.user_id) throw bad('You cannot deactivate your own account');
    await db.collection('users').updateOne({user_id: id}, {$set: {status: status}});
    res.json({message:'User is now ' + status});
}));

// Vercel imports the app and runs it as a function; locally we start our own server.
module.exports = app;
if(require.main === module) {
    getDb().then(function() { console.log('Connected to MongoDB'); }, function(err) { console.error('Could not connect to MongoDB:', err.message); });
    var PORT = Number(process.env.PORT) || 3000;
    app.listen(PORT, function() {
        console.log("Hostel Bill Generator running at http://localhost:" + PORT);
    }).on('error', function(err) {
        if(err.code === 'EADDRINUSE') {
            console.error("Port " + PORT + " is already in use, probably by another copy of this app that is still running.");
            console.error("Close that terminal (or stop that process), or start on another port by setting PORT=3001 in .env.");
        } else {
            console.error("Server failed to start:", err.message);
        }
        process.exit(1);
    });
}
