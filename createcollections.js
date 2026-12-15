// Setup step 1: creates the collections, their unique indexes and their validation rules.
// Safe to run again: existing collections and data are kept.
var dbTools = require('./db');

var AMOUNT = {bsonType: ['int', 'long', 'double'], minimum: 0};
var ID = {bsonType: ['int', 'long', 'double']};
var MONTH = {bsonType: 'string', pattern: '^\\d{4}-(0[1-9]|1[0-2])$'};
var DAY = {bsonType: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$'};

// unique: each entry is one unique index.  index: ordinary indexes for common lookups.  rules: required fields and their types.
var collections = {
    users: {unique: [{user_id: 1}, {email: 1}], rules: {user_id: ID, name: {bsonType: 'string'}, email: {bsonType: 'string'}, password_hash: {bsonType: 'string'}, role_key: {enum: ['admin', 'warden', 'student']}, status: {enum: ['Active', 'Inactive']}}},
    sessions: {unique: [{token: 1}], rules: {token: {bsonType: 'string'}, user_id: ID, expires_at: {bsonType: 'date'}}},
    blocks: {unique: [{block_id: 1}, {block_name: 1}], rules: {block_id: ID, block_name: {bsonType: 'string'}}},
    rooms: {unique: [{room_id: 1}, {block_id: 1, room_number: 1}], rules: {room_id: ID, block_id: ID, room_number: {bsonType: 'string'}, capacity: {bsonType: ['int', 'long', 'double'], minimum: 1}, monthly_rent: AMOUNT}},
    students: {unique: [{student_id: 1}, {usn: 1}], index: [{room_id: 1, status: 1}, {user_id: 1}], rules: {student_id: ID, name: {bsonType: 'string'}, usn: {bsonType: 'string'}, status: {enum: ['Active', 'Left']}}},
    rates: {unique: [{rate_key: 1}], rules: {rate_key: {bsonType: 'string'}, rate_value: AMOUNT}},
    mess_attendance: {unique: [{student_id: 1, att_date: 1}], index: [{att_date: 1}], rules: {student_id: ID, att_date: DAY, present: {enum: [0, 1]}}},
    room_charges: {unique: [{room_id: 1, bill_month: 1}], rules: {room_id: ID, bill_month: MONTH, electricity: AMOUNT, water: AMOUNT, other: AMOUNT}},
    fines: {unique: [{fine_id: 1}], index: [{bill_month: 1, student_id: 1}], rules: {fine_id: ID, student_id: ID, bill_month: MONTH, amount: AMOUNT}},
    bills: {unique: [{bill_id: 1}, {student_id: 1, bill_month: 1}], index: [{bill_month: 1, status: 1}], rules: {bill_id: ID, student_id: ID, bill_month: MONTH, total_amount: AMOUNT, paid_amount: AMOUNT, status: {enum: ['Draft', 'Unpaid', 'Partial', 'Paid']}, due_date: DAY}},
    bill_changes: {unique: [{change_id: 1}], index: [{bill_id: 1}], rules: {change_id: ID, bill_id: ID, field_name: {bsonType: 'string'}}},
    payments: {unique: [{payment_id: 1}, {receipt_no: 1}], index: [{bill_id: 1}, {student_id: 1}], rules: {payment_id: ID, bill_id: ID, student_id: ID, amount: AMOUNT, paid_on: DAY, receipt_no: {bsonType: 'string'}}}
};

async function createCollections(db) {
    var existing = (await db.listCollections({}, {nameOnly: true}).toArray()).map(function(c) { return c.name; });
    if(existing.indexOf('counters') < 0) await db.createCollection('counters'); // last id used in each collection
    for(var name of Object.keys(collections)) {
        var spec = collections[name];
        var validator = {$jsonSchema: {bsonType: 'object', required: Object.keys(spec.rules), properties: spec.rules}};
        if(existing.indexOf(name) < 0) await db.createCollection(name, {validator: validator});
        else await db.command({collMod: name, validator: validator});
        for(var key of spec.unique) await db.collection(name).createIndex(key, {unique: true});
        for(var other of spec.index || []) await db.collection(name).createIndex(other);
        console.log('Collection ready: ' + name);
    }
    // MongoDB deletes expired logins by itself
    await db.collection('sessions').createIndex({expires_at: 1}, {expireAfterSeconds: 0});
}

module.exports = {createCollections: createCollections, names: Object.keys(collections)};

if(require.main === module) {
    dbTools.getDb().then(createCollections).then(function() {
        console.log('All 12 collections created');
    }).catch(function(err) {
        console.error('Setup failed:', err.message);
        process.exitCode = 1;
    }).finally(dbTools.closeDb);
}
