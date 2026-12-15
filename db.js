// MongoDB connection and small helpers shared by the app and the setup scripts.
// MONGODB_URI comes from the environment: .env on this computer, Project Settings on Vercel.
var MongoClient = require('mongodb').MongoClient;

var DB_NAME = process.env.MONGODB_DB || 'hostelbill';
var client = null;
var connecting = null;

// One client is shared by every request, so a warm Vercel function reuses its connections.
function getDb() {
    if(connecting) return connecting;
    var uri = process.env.MONGODB_URI;
    if(!uri) return Promise.reject(new Error('MONGODB_URI is not set. Run "npm run db:connect" first.'));
    client = new MongoClient(uri, {maxPoolSize: 5, serverSelectionTimeoutMS: 10000});
    connecting = client.connect().then(function(c) { return c.db(DB_NAME); }).catch(function(err) {
        connecting = null; // let the next request try again
        throw err;
    });
    return connecting;
}

async function closeDb() {
    if(client) await client.close();
    client = null;
    connecting = null;
}

// Runs work(db, session) as one transaction: either every write is saved or none is.
async function transaction(work) {
    var db = await getDb();
    return client.withSession(function(session) {
        return session.withTransaction(function() { return work(db, session); });
    });
}

// MongoDB has no AUTO_INCREMENT, so the counters collection hands out the 1, 2, 3... ids
// used in web addresses and receipt numbers. Returns the first id of a block of `count` ids.
async function nextId(db, name, count, session) {
    var n = count || 1;
    var doc = await db.collection('counters').findOneAndUpdate({_id: name}, {$inc: {seq: n}}, {upsert: true, returnDocument: 'after', session: session});
    return doc.seq - n + 1;
}

// Rounds to paise the way a person would: 3413.335 becomes 3413.34 (plain floating point gives 3413.33).
function round2(value) {
    return Math.round(Number(Number(value).toFixed(8) + 'e2')) / 100;
}

module.exports = {getDb: getDb, closeDb: closeDb, transaction: transaction, nextId: nextId, round2: round2, dbName: DB_NAME};
