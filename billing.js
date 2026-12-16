// Bill calculation, used by the app and by the demo data script.
// Bill = room rent + (days present x mess rate) + electricity, water and other shares + maintenance + fines
var dbTools = require('./db');
var round2 = dbTools.round2;

var DUPLICATE_KEY = 11000;

function lastDayOfMonth(month) {
    var parts = month.split('-').map(Number);
    return new Date(Date.UTC(parts[0], parts[1], 0)); // day 0 of the next month
}
function daysInMonth(month) { return lastDayOfMonth(month).getUTCDate(); }
function validMessDays(days, month) { return days >= 0 && days <= daysInMonth(month); }
function isoDate(date) { return date.toISOString().slice(0, 10); }
function dueDate(month, dueDays) {
    var d = lastDayOfMonth(month);
    d.setUTCDate(d.getUTCDate() + Math.round(dueDays));
    return isoDate(d);
}
function toMap(rows, key) { return new Map(rows.map(function(r) { return [r[key], r]; })); }

// Number of active students in each room: Map of room_id to count
async function occupancy(db) {
    var rows = await db.collection('students').aggregate([
        {$match: {status: 'Active', room_id: {$ne: null}}},
        {$group: {_id: '$room_id', n: {$sum: 1}}}
    ]).toArray();
    return new Map(rows.map(function(r) { return [r._id, r.n]; }));
}

// Everything needed to calculate one month, read once instead of once per student
async function loadMonth(db, month) {
    var results = await Promise.all([
        db.collection('students').find({status: 'Active', room_id: {$ne: null}, joined_on: {$ne: null, $lte: isoDate(lastDayOfMonth(month))}}).sort({student_id: 1}).toArray(),
        db.collection('bills').distinct('student_id', {bill_month: month}),
        db.collection('rooms').find().toArray(),
        db.collection('room_charges').find({bill_month: month}).toArray(),
        db.collection('rates').find().toArray(),
        db.collection('mess_attendance').aggregate([
            {$match: {present: 1, att_date: {$gte: month + '-01', $lte: month + '-31'}}},
            {$group: {_id: '$student_id', days: {$sum: 1}}}
        ]).toArray(),
        db.collection('fines').aggregate([
            {$match: {bill_month: month}},
            {$group: {_id: '$student_id', total: {$sum: '$amount'}}}
        ]).toArray(),
        occupancy(db)
    ]);
    var rates = {};
    results[4].forEach(function(r) { rates[r.rate_key] = r.rate_value; });
    ['mess_rate_per_day', 'maintenance_fee', 'due_days'].forEach(function(key) {
        if(rates[key] === undefined) throw new Error('Rate "' + key + '" is missing. Run npm run setup.');
    });
    var billed = new Set(results[1]);
    var rooms = toMap(results[2], 'room_id');
    return {
        students: results[0].filter(function(s) { return !billed.has(s.student_id) && rooms.has(s.room_id); }),
        rooms: rooms, charges: toMap(results[3], 'room_id'), rates: rates,
        days: toMap(results[5], '_id'), fines: toMap(results[6], '_id'), occupants: results[7]
    };
}

function calculateBill(student, month, data) {
    var charge = data.charges.get(student.room_id) || {electricity: 0, water: 0, other: 0};
    var sharedBy = data.occupants.get(student.room_id);
    var rent = data.rooms.get(student.room_id).monthly_rent;
    var messDays = (data.days.get(student.student_id) || {days: 0}).days;
    var messRate = data.rates.mess_rate_per_day;
    var messAmount = round2(messDays * messRate);
    var electricity = round2(charge.electricity / sharedBy);
    var water = round2(charge.water / sharedBy);
    var other = round2(charge.other / sharedBy);
    var maintenance = data.rates.maintenance_fee;
    var fines = round2((data.fines.get(student.student_id) || {total: 0}).total);
    return {
        student_id: student.student_id, bill_month: month, room_rent: rent,
        mess_days: messDays, mess_rate: messRate, mess_amount: messAmount,
        electricity_share: electricity, water_share: water, other_share: other,
        maintenance: maintenance, fines: fines,
        total_amount: round2(rent + messAmount + electricity + water + other + maintenance + fines),
        paid_amount: 0, status: 'Draft', due_date: dueDate(month, data.rates.due_days),
        generated_at: new Date(), finalized_at: null
    };
}

// Creates draft bills for a month and returns how many were made. Students who already have a bill are skipped;
// the unique index on (student_id, bill_month) guarantees that even if two people press the button together.
async function generateBills(db, month) {
    var data = await loadMonth(db, month);
    if(!data.students.length) return 0;
    var firstId = await dbTools.nextId(db, 'bills', data.students.length);
    var bills = data.students.map(function(s, i) { return Object.assign({bill_id: firstId + i}, calculateBill(s, month, data)); });
    try {
        return (await db.collection('bills').insertMany(bills, {ordered: false})).insertedCount;
    } catch(err) {
        if(err.code !== DUPLICATE_KEY) throw err;
        return err.insertedCount;
    }
}

module.exports = {generateBills: generateBills, occupancy: occupancy, calculateBill: calculateBill, daysInMonth: daysInMonth, validMessDays: validMessDays};
