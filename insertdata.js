// Setup step 2: demo users, blocks, rooms, rates, students and three months of billing history.
// Safe to run again: records that already exist are left alone.
var crypto = require('crypto');
var dbTools = require('./db');
var generateBills = require('./billing').generateBills;
var round2 = dbTools.round2;

// Passwords are stored as salt:hash (PBKDF2), never as plain text
function hashPassword(password) {
    var salt = crypto.randomBytes(16).toString('hex');
    var hash = crypto.pbkdf2Sync(password, salt, 10000, 32, 'sha256').toString('hex');
    return salt + ':' + hash;
}

var blocks = ['Block A', 'Block B'];
var rooms = [
    ['Block A','A-101','Double',2,3500],
    ['Block A','A-102','Triple',3,2800],
    ['Block B','B-201','Single',1,5000],
    ['Block B','B-202','Double',2,3500]
];
var rates = [
    ['mess_rate_per_day','Mess charge per day present','Fee',120],
    ['maintenance_fee','Monthly maintenance fee','Fee',200],
    ['due_days','Days allowed to pay after month end','Setting',10],
    ['fine_late_entry','Fine: late entry to hostel','Fine',100],
    ['fine_room_damage','Fine: room property damage','Fine',500],
    ['fine_rule_violation','Fine: hostel rule violation','Fine',200]
];
var students = [
    ['Aarav Kulkarni','01fe25bcs101','9880011101','Suresh Kulkarni','9880022201','A-101'],
    ['Rohan Patil','01fe25bcs102','9880011102','Mahadev Patil','9880022202','A-101'],
    ['Sahil Naik','01fe25bcs103','9880011103','Ganesh Naik','9880022203','A-102'],
    ['Pranav Hegde','01fe25bcs104','9880011104','Ramesh Hegde','9880022204','A-102'],
    ['Karthik Desai','01fe25bcs105','9880011105','Anand Desai','9880022205','A-102'],
    ['Mahesh Gouda','01fe25bcs106','9880011106','Basavaraj Gouda','9880022206','B-201'],
    ['Vinay Shetty','01fe25bcs107','9880011107','Prakash Shetty','9880022207','B-202'],
    ['Nikhil Madar','01fe25bcs108','9880011108','Shankar Madar','9880022208','B-202']
];

// Returns the record matching `key`, adding it with a new id first if it does not exist yet
async function ensure(db, name, idField, key, rest) {
    var found = await db.collection(name).findOne(key);
    if(found) return found;
    var doc = Object.assign({}, key, rest);
    doc[idField] = await dbTools.nextId(db, name);
    await db.collection(name).insertOne(doc);
    return doc;
}

async function addBasics(db) {
    var pw = hashPassword('Password@123');
    var now = new Date();
    var user = function(name, email, role) {
        return ensure(db, 'users', 'user_id', {email: email}, {name: name, password_hash: pw, role_key: role, status: 'Active', created_at: now});
    };
    await user('Dr. Meena Joshi', 'admin@hostel.test', 'admin');
    await user('Ravi Warden', 'warden@hostel.test', 'warden');
    var blockIds = {}, roomIds = {};
    for(var name of blocks) blockIds[name] = (await ensure(db, 'blocks', 'block_id', {block_name: name}, {})).block_id;
    for(var r of rooms) {
        roomIds[r[1]] = (await ensure(db, 'rooms', 'room_id', {block_id: blockIds[r[0]], room_number: r[1]}, {room_type: r[2], capacity: r[3], monthly_rent: r[4]})).room_id;
    }
    for(var t of rates) await ensure(db, 'rates', 'rate_id', {rate_key: t[0]}, {rate_label: t[1], rate_group: t[2], rate_value: t[3]});
    for(var i = 0; i < students.length; i++) {
        var s = students[i], email = 'student' + (i + 1) + '@hostel.test';
        var login = await user(s[0], email, 'student');
        await ensure(db, 'students', 'student_id', {usn: s[1]}, {user_id: login.user_id, name: s[0], phone: s[2], email: email, parent_name: s[3], parent_phone: s[4], room_id: roomIds[s[5]], status: 'Active', joined_on: '2026-06-15', created_at: now});
    }
    console.log('Users, blocks, rooms, rates and students ready');
}

// Inserts many records and skips the ones already there (the unique indexes reject duplicates)
async function addMissing(db, name, docs) {
    try { await db.collection(name).insertMany(docs, {ordered: false}); }
    catch(err) { if(err.code !== 11000) throw err; }
}

async function addMonthInputs(db, month, days, studentIds, roomIds) {
    // About one day in ten is absent
    var attendance = studentIds.flatMap(function(id) {
        return Array.from({length: days}, function(_, i) {
            var d = i + 1;
            return {student_id: id, att_date: month + '-' + String(d).padStart(2, '0'), present: (d * 7 + id * 3) % 10 != 0 ? 1 : 0};
        });
    });
    await addMissing(db, 'mess_attendance', attendance);
    await addMissing(db, 'room_charges', roomIds.map(function(id) {
        return {room_id: id, bill_month: month, electricity: 900 + id * 40, water: 300 + id * 10, other: id % 2 == 0 ? 100 : 0};
    }));
}

async function pay(db, bill, amount, mode, paidOn) {
    var id = await dbTools.nextId(db, 'payments');
    await db.collection('payments').insertOne({payment_id: id, bill_id: bill.bill_id, student_id: bill.student_id, amount: amount, pay_mode: mode, paid_on: paidOn, receipt_no: 'RC' + String(id).padStart(6, '0'), note: null, received_by: 'Dr. Meena Joshi', created_at: new Date()});
    await db.collection('bills').updateOne({bill_id: bill.bill_id}, {$set: {paid_amount: amount, status: amount >= bill.total_amount ? 'Paid' : 'Partial'}});
}

async function addDemoHistory(db) {
    if(await db.collection('bills').countDocuments({bill_month: '2026-09'}) > 0) { console.log('Demo billing history already exists'); return; }
    var studentIds = (await db.collection('students').find().sort({student_id: 1}).toArray()).map(function(s) { return s.student_id; });
    var roomIds = (await db.collection('rooms').find().sort({room_id: 1}).toArray()).map(function(r) { return r.room_id; });
    for(var m of [['2026-09', 30], ['2026-10', 31], ['2026-11', 30]]) await addMonthInputs(db, m[0], m[1], studentIds, roomIds);
    // One fine for October so the bill shows a fine line
    await db.collection('fines').insertOne({fine_id: await dbTools.nextId(db, 'fines'), student_id: studentIds[3], bill_month: '2026-10', amount: 100, reason: 'Fine: late entry to hostel', created_by: 'Ravi Warden', created_at: new Date()});
    // September and October bills are finalised; November is left for the warden to generate
    for(var b of [['2026-09', '2026-10-01T10:00:00Z'], ['2026-10', '2026-11-01T10:00:00Z']]) {
        await generateBills(db, b[0]);
        await db.collection('bills').updateMany({bill_month: b[0]}, {$set: {status: 'Unpaid', finalized_at: new Date(b[1])}});
    }
    // By student id modulo 3: 2 paid both bills in full, 1 paid half of September only, 0 paid nothing,
    // so the dues, overdue flags and defaulter report have real rows to show
    var bills = await db.collection('bills').find({bill_month: {$in: ['2026-09', '2026-10']}}).sort({bill_id: 1}).toArray();
    for(var bill of bills) {
        var september = bill.bill_month == '2026-09', group = bill.student_id % 3;
        if(group == 2) await pay(db, bill, bill.total_amount, 'UPI', september ? '2026-10-05' : '2026-11-04');
        if(group == 1 && september) await pay(db, bill, round2(bill.total_amount / 2), 'Cash', '2026-10-08');
    }
    console.log('Demo attendance, room charges, fines, bills and payments inserted for Sep-Nov 2026');
}

dbTools.getDb().then(async function(db) {
    await addBasics(db);
    await addDemoHistory(db);
}).catch(function(err) {
    console.error('Setup failed:', err.message);
    process.exitCode = 1;
}).finally(dbTools.closeDb);
