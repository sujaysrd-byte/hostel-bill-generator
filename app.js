var mysql = require('mysql2');
var dbConfig = require('./db').dbConfig;
var express = require('express');
var bodyParser = require('body-parser');
var path = require('path');
var crypto = require('crypto');

var app = express();
var urlencodedParser = bodyParser.urlencoded({extended:true});
var jsonParser = bodyParser.json();
app.use(urlencodedParser);
app.use(jsonParser);
app.use(express.static(path.join(__dirname, 'public')));

// A pool reconnects on its own, so the app also works as a serverless function on Vercel.
var con = mysql.createPool(Object.assign(dbConfig(true), {dateStrings: true, connectionLimit: 5, waitForConnections: true}));

con.getConnection(function(err, conn) {
    if(err) { console.error("Could not connect to MySQL:", err.message); return; }
    console.log("Connected to MySQL");
    conn.release();
});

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
function getUser(req, res, next) {
    var token = (req.headers.cookie || '').split(';').map(function(x) { return x.trim(); }).filter(function(x) { return x.indexOf('sid=') == 0; })[0];
    if(!token) { req.user = null; return next(); }
    token = token.substring(4);
    con.query("SELECT users.* FROM users JOIN sessions ON users.user_id=sessions.user_id WHERE sessions.token=" + con.escape(token) + " AND sessions.expires_at > NOW() AND users.status='Active'", function(err, rows) {
        if(err) return res.status(500).json({error:err.message});
        req.user = rows[0] || null;
        req.token = token;
        next();
    });
}
app.use(getUser);
function needLogin(req,res) { if(!req.user) { res.status(401).json({error:'Please log in'}); return false; } return true; }
function allow(req,res,roles) {
    if(!needLogin(req,res)) return false;
    if(roles.indexOf(req.user.role_key) < 0) { res.status(403).json({error:'You do not have permission for this action'}); return false; }
    return true;
}
function sendError(res,err) {
    if(err.code == 'ER_DUP_ENTRY') return res.status(400).json({error:'This record already exists'});
    res.status(500).json({error:err.message});
}
function bad(res,msg) { res.status(400).json({error:msg}); }
function q(res, sql, cb) { con.query(sql, function(err, rows) { if(err) return sendError(res, err); cb(rows); }); }
function validMonth(m) { return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(m || '')); }
function validDate(d) { return /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')); }
function num(v) { var n = Number(v); return isNaN(n) ? 0 : n; }
function esc(v) { return con.escape(v); }
function csvCell(v) {
    if(v === null || v === undefined) return '';
    if(v instanceof Date) v = v.toISOString().slice(0,10);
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
// Finds the student row that belongs to the logged-in student user
function myStudent(req, res, cb) {
    q(res, "SELECT * FROM students WHERE user_id=" + req.user.user_id, function(rows) {
        if(!rows.length) return res.status(400).json({error:'No student record is linked to this login'});
        cb(rows[0]);
    });
}

// ---------- LOGIN, LOGOUT AND REGISTRATION (FR-01, FR-02) ----------
app.post('/api/auth/login', function(req,res) {
    var email = String(req.body.email || '').toLowerCase();
    var password = String(req.body.password || '');
    con.query("SELECT * FROM users WHERE email=" + esc(email) + " AND status='Active'", function(err,result) {
        if(err) return sendError(res,err);
        if(result.length == 0 || !checkPassword(password, result[0].password_hash)) return res.status(401).json({error:'Incorrect email or password'});
        var token = crypto.randomBytes(24).toString('hex');
        con.query("INSERT INTO sessions(token,user_id,expires_at) VALUES(" + esc(token) + "," + result[0].user_id + ",DATE_ADD(NOW(),INTERVAL 8 HOUR))", function(err2) {
            if(err2) return sendError(res,err2);
            res.setHeader('Set-Cookie','sid=' + token + '; Path=/; HttpOnly; SameSite=Lax');
            res.json({user:{user_id:result[0].user_id,name:result[0].name,email:result[0].email,role_key:result[0].role_key}});
        });
    });
});
app.post('/api/auth/logout', function(req,res) {
    if(!req.token) { res.json({message:'Logged out'}); return; }
    con.query("DELETE FROM sessions WHERE token=" + esc(req.token), function(err) {
        if(err) return sendError(res,err);
        res.setHeader('Set-Cookie','sid=; Path=/; HttpOnly; Max-Age=0');
        res.json({message:'Logged out'});
    });
});
app.get('/api/auth/me', function(req,res) {
    if(!needLogin(req,res)) return;
    res.json({user:{user_id:req.user.user_id,name:req.user.name,email:req.user.email,role_key:req.user.role_key}});
});
// A student registers with the USN the warden already entered, so only real hostel students get a login
app.post('/api/auth/register', function(req,res) {
    var b = req.body;
    var email = String(b.email || '').toLowerCase().trim();
    var usn = String(b.usn || '').toLowerCase().trim();
    var password = String(b.password || '');
    if(!email || !usn) return bad(res, 'Email and USN are required');
    if(password.length < 8) return bad(res, 'Password must have at least 8 characters');
    if(email.indexOf('@') < 1) return bad(res, 'Enter a valid email address');
    q(res, "SELECT * FROM students WHERE LOWER(usn)=" + esc(usn), function(rows) {
        if(!rows.length) return bad(res, 'No hostel student with this USN. Please contact the warden.');
        if(rows[0].user_id) return bad(res, 'This USN already has a login');
        var student = rows[0];
        con.query("INSERT INTO users(name,email,password_hash,role_key) VALUES(" + [student.name, email, hashPassword(password), 'student'].map(esc).join(',') + ")", function(err, r) {
            if(err) return sendError(res, err);
            q(res, "UPDATE students SET user_id=" + r.insertId + ", email=" + esc(email) + " WHERE student_id=" + student.student_id, function() {
                res.json({message:'Registration complete. You can log in now.'});
            });
        });
    });
});

// ---------- DASHBOARD ----------
app.get('/api/dashboard', function(req,res) {
    if(!needLogin(req,res)) return;
    if(req.user.role_key == 'student') {
        return myStudent(req, res, function(st) {
            q(res, "SELECT COUNT(*) AS bills, IFNULL(SUM(total_amount),0) AS billed, IFNULL(SUM(paid_amount),0) AS paid, IFNULL(SUM(total_amount-paid_amount),0) AS due, IFNULL(SUM(CASE WHEN status IN ('Unpaid','Partial') AND due_date < CURDATE() THEN 1 ELSE 0 END),0) AS overdue FROM bills WHERE student_id=" + st.student_id + " AND status<>'Draft'", function(s) {
                var stats = [
                    {label:'Bills issued', value:s[0].bills, tone:''},
                    {label:'Total billed', value:s[0].billed, tone:'', money:true},
                    {label:'Paid', value:s[0].paid, tone:'ok', money:true},
                    {label:'Amount due', value:s[0].due, tone:Number(s[0].due) > 0 ? 'warn' : 'ok', money:true},
                    {label:'Overdue bills', value:s[0].overdue, tone:Number(s[0].overdue) > 0 ? 'warn' : 'ok'}
                ];
                dashExtras(res, 'b.student_id=' + Number(st.student_id) + ' AND ', function(extra) {
                    extra.stats = stats;
                    res.json(extra);
                });
            });
        });
    }
    var sql = "SELECT (SELECT COUNT(*) FROM students WHERE status='Active') AS students, (SELECT IFNULL(SUM(capacity),0) FROM rooms) AS beds, " +
        "(SELECT COUNT(*) FROM bills WHERE status='Draft') AS drafts, " +
        "(SELECT IFNULL(SUM(total_amount),0) FROM bills WHERE status<>'Draft') AS billed, (SELECT IFNULL(SUM(paid_amount),0) FROM bills WHERE status<>'Draft') AS collected, " +
        "(SELECT COUNT(*) FROM bills WHERE status IN ('Unpaid','Partial') AND due_date < CURDATE()) AS overdue";
    q(res, sql, function(s) {
        dashExtras(res, '', function(extra) {
            var x = s[0];
            extra.stats = [
                {label:'Active students', value:x.students, tone:''},
                {label:'Beds in hostel', value:x.beds, tone:''},
                {label:'Total billed', value:x.billed, tone:'', money:true},
                {label:'Collected', value:x.collected, tone:'ok', money:true},
                {label:'Pending', value:Math.round((Number(x.billed) - Number(x.collected)) * 100) / 100, tone:'warn', money:true},
                {label:'Overdue bills', value:x.overdue, tone:Number(x.overdue) > 0 ? 'warn' : 'ok'},
                {label:'Draft bills', value:x.drafts, tone:''}
            ];
            res.json(extra);
        });
    });
});

// Chart, cost breakdown and latest bills for the dashboard. `scope` is a trusted SQL prefix built from an integer id.
function dashExtras(res, scope, cb) {
    var issued = scope + "b.status<>'Draft'";
    q(res, "SELECT b.bill_month, SUM(b.total_amount) AS billed, SUM(b.paid_amount) AS collected FROM bills b WHERE " + issued + " GROUP BY b.bill_month ORDER BY b.bill_month DESC LIMIT 12", function(m) {
        q(res, "SELECT IFNULL(SUM(b.room_rent),0) AS rent, IFNULL(SUM(b.mess_amount),0) AS mess, IFNULL(SUM(b.electricity_share + b.water_share),0) AS utilities, " +
            "IFNULL(SUM(b.other_share + b.maintenance),0) AS upkeep, IFNULL(SUM(b.fines),0) AS fines FROM bills b WHERE " + issued, function(k) {
            q(res, "SELECT b.bill_id, b.bill_month, b.total_amount, b.paid_amount, b.status, b.due_date, s.name, " +
                "CASE WHEN b.status IN ('Unpaid','Partial') AND b.due_date < CURDATE() THEN 1 ELSE 0 END AS is_overdue " +
                "FROM bills b JOIN students s ON s.student_id=b.student_id WHERE " + issued + " ORDER BY b.bill_month DESC, b.bill_id DESC LIMIT 4", function(r) {
                cb({monthly:m.reverse(), breakdown:k[0], recent:r});
            });
        });
    });
}

// ---------- BLOCKS AND ROOMS (FR-04) ----------
app.get('/api/blocks', function(req,res) {
    if(!allow(req,res,['admin','warden','accountant'])) return;
    q(res, "SELECT * FROM blocks ORDER BY block_name", function(rows) { res.json({blocks:rows}); });
});
app.post('/api/blocks', function(req,res) {
    if(!allow(req,res,['admin'])) return;
    var name = String(req.body.block_name || '').trim();
    if(!name) return bad(res, 'Block name is required');
    q(res, "INSERT INTO blocks(block_name) VALUES(" + esc(name) + ")", function() { res.json({message:'Block added'}); });
});
app.get('/api/rooms', function(req,res) {
    if(!allow(req,res,['admin','warden','accountant'])) return;
    q(res, "SELECT r.*, b.block_name, (SELECT COUNT(*) FROM students s WHERE s.room_id=r.room_id AND s.status='Active') AS occupants FROM rooms r JOIN blocks b ON b.block_id=r.block_id ORDER BY b.block_name, r.room_number", function(rows) { res.json({rooms:rows}); });
});
app.post('/api/rooms', function(req,res) {
    if(!allow(req,res,['admin'])) return;
    var b = req.body;
    if(!b.block_id || !String(b.room_number || '').trim()) return bad(res, 'Block and room number are required');
    if(num(b.capacity) < 1) return bad(res, 'Capacity must be at least 1');
    if(num(b.monthly_rent) < 0) return bad(res, 'Rent cannot be negative');
    q(res, "INSERT INTO rooms(block_id,room_number,room_type,capacity,monthly_rent) VALUES(" + [parseInt(b.block_id), String(b.room_number).trim(), b.room_type || 'Double', parseInt(b.capacity), num(b.monthly_rent)].map(esc).join(',') + ")", function() { res.json({message:'Room added'}); });
});
app.put('/api/rooms/:id', function(req,res) {
    if(!allow(req,res,['admin'])) return;
    var b = req.body; var id = parseInt(req.params.id);
    if(num(b.capacity) < 1) return bad(res, 'Capacity must be at least 1');
    if(num(b.monthly_rent) < 0) return bad(res, 'Rent cannot be negative');
    q(res, "SELECT COUNT(*) AS n FROM students WHERE room_id=" + id + " AND status='Active'", function(c) {
        if(Number(c[0].n) > parseInt(b.capacity)) return bad(res, 'Capacity cannot be less than the ' + c[0].n + ' students already in this room');
        q(res, "UPDATE rooms SET room_type=" + esc(b.room_type) + ", capacity=" + parseInt(b.capacity) + ", monthly_rent=" + num(b.monthly_rent) + " WHERE room_id=" + id, function() { res.json({message:'Room updated'}); });
    });
});
app.delete('/api/rooms/:id', function(req,res) {
    if(!allow(req,res,['admin'])) return;
    var id = parseInt(req.params.id);
    q(res, "SELECT COUNT(*) AS n FROM students WHERE room_id=" + id, function(c) {
        if(Number(c[0].n) > 0) return bad(res, 'Move the students out of this room before deleting it');
        q(res, "DELETE FROM rooms WHERE room_id=" + id, function() { res.json({message:'Room deleted'}); });
    });
});

// ---------- STUDENTS (FR-03) ----------
var studentSelect = "SELECT s.*, r.room_number, r.room_type, b.block_name FROM students s LEFT JOIN rooms r ON r.room_id=s.room_id LEFT JOIN blocks b ON b.block_id=r.block_id";
app.get('/api/students', function(req,res) {
    if(!allow(req,res,['admin','warden','accountant'])) return;
    q(res, studentSelect + " ORDER BY s.name", function(rows) { res.json({students:rows}); });
});
function checkRoomSpace(res, roomId, studentId, cb) {
    if(!roomId) return cb();
    q(res, "SELECT capacity, (SELECT COUNT(*) FROM students WHERE room_id=" + roomId + " AND status='Active' AND student_id<>" + (studentId || 0) + ") AS used FROM rooms WHERE room_id=" + roomId, function(rows) {
        if(!rows.length) return bad(res, 'Room not found');
        if(Number(rows[0].used) >= Number(rows[0].capacity)) return bad(res, 'Room capacity cannot be exceeded');
        cb();
    });
}
app.post('/api/students', function(req,res) {
    if(!allow(req,res,['admin','warden'])) return;
    var b = req.body;
    var name = String(b.name || '').trim(); var usn = String(b.usn || '').trim().toLowerCase();
    if(!name || !usn) return bad(res, 'Name and USN are required');
    var roomId = parseInt(b.room_id) || null;
    checkRoomSpace(res, roomId, 0, function() {
        var sql = "INSERT INTO students(name,usn,phone,email,parent_name,parent_phone,room_id,status,joined_on) VALUES(" +
            [name, usn, b.phone || '', b.email || '', b.parent_name || '', b.parent_phone || '', roomId, 'Active', validDate(b.joined_on) ? b.joined_on : new Date().toISOString().slice(0,10)].map(esc).join(',') + ")";
        q(res, sql, function() { res.json({message:'Student added'}); });
    });
});
app.put('/api/students/:id', function(req,res) {
    if(!allow(req,res,['admin','warden'])) return;
    var b = req.body; var id = parseInt(req.params.id);
    var roomId = parseInt(b.room_id) || null;
    var status = b.status == 'Left' ? 'Left' : 'Active';
    var done = function() {
        q(res, "UPDATE students SET name=" + esc(b.name) + ", phone=" + esc(b.phone || '') + ", parent_name=" + esc(b.parent_name || '') + ", parent_phone=" + esc(b.parent_phone || '') + ", room_id=" + esc(roomId) + ", status=" + esc(status) + " WHERE student_id=" + id, function() { res.json({message:'Student updated'}); });
    };
    if(status == 'Active') checkRoomSpace(res, roomId, id, done); else done();
});
app.delete('/api/students/:id', function(req,res) {
    if(!allow(req,res,['admin','warden'])) return;
    var id = parseInt(req.params.id);
    q(res, "SELECT COUNT(*) AS n FROM bills WHERE student_id=" + id, function(c) {
        if(Number(c[0].n) > 0) return bad(res, 'This student has bills. Edit the student and set the status to Left instead of deleting.');
        q(res, "DELETE FROM mess_attendance WHERE student_id=" + id, function() {
            q(res, "DELETE FROM fines WHERE student_id=" + id, function() {
                q(res, "DELETE FROM students WHERE student_id=" + id, function() { res.json({message:'Student deleted'}); });
            });
        });
    });
});

// ---------- RATE CONFIGURATION (FR-05) ----------
app.get('/api/rates', function(req,res) {
    if(!allow(req,res,['admin','warden','accountant'])) return;
    q(res, "SELECT * FROM rates ORDER BY rate_group, rate_id", function(rows) { res.json({rates:rows}); });
});
app.put('/api/rates/:key', function(req,res) {
    if(!allow(req,res,['admin'])) return;
    var value = Number(req.body.rate_value);
    if(isNaN(value) || value < 0) return bad(res, 'Enter a rate of zero or more');
    q(res, "UPDATE rates SET rate_value=" + value + " WHERE rate_key=" + esc(req.params.key), function() { res.json({message:'Rate saved'}); });
});

// ---------- MESS ATTENDANCE (FR-06) ----------
app.get('/api/attendance', function(req,res) {
    if(!allow(req,res,['admin','warden'])) return;
    var date = req.query.date;
    if(!validDate(date)) return bad(res, 'Choose a valid date');
    q(res, "SELECT s.student_id, s.name, s.usn, r.room_number, a.present FROM students s LEFT JOIN rooms r ON r.room_id=s.room_id LEFT JOIN mess_attendance a ON a.student_id=s.student_id AND a.att_date=" + esc(date) + " WHERE s.status='Active' ORDER BY s.name", function(rows) {
        res.json({date:date, records:rows});
    });
});
app.post('/api/attendance', function(req,res) {
    if(!allow(req,res,['admin','warden'])) return;
    var date = req.body.date; var records = req.body.records || [];
    if(!validDate(date)) return bad(res, 'Choose a valid date');
    if(!records.length) return bad(res, 'No attendance records were sent');
    var values = records.map(function(r) { return "(" + parseInt(r.student_id) + "," + esc(date) + "," + (r.present ? 1 : 0) + ")"; });
    q(res, "INSERT INTO mess_attendance(student_id,att_date,present) VALUES " + values.join(',') + " ON DUPLICATE KEY UPDATE present=VALUES(present)", function() { res.json({message:'Attendance saved for ' + records.length + ' students'}); });
});
app.get('/api/attendance/summary', function(req,res) {
    if(!allow(req,res,['admin','warden'])) return;
    if(!validMonth(req.query.month)) return bad(res, 'Choose a valid month');
    q(res, "SELECT s.student_id, s.name, s.usn, IFNULL(SUM(a.present),0) AS days_present, COUNT(a.att_id) AS days_marked FROM students s LEFT JOIN mess_attendance a ON a.student_id=s.student_id AND DATE_FORMAT(a.att_date,'%Y-%m')=" + esc(req.query.month) + " WHERE s.status='Active' GROUP BY s.student_id, s.name, s.usn ORDER BY s.name", function(rows) { res.json({summary:rows}); });
});

// ---------- ROOM CHARGES: ELECTRICITY, WATER, OTHER (FR-07) ----------
app.get('/api/charges', function(req,res) {
    if(!allow(req,res,['admin','warden'])) return;
    if(!validMonth(req.query.month)) return bad(res, 'Choose a valid month');
    q(res, "SELECT r.room_id, b.block_name, r.room_number, (SELECT COUNT(*) FROM students s WHERE s.room_id=r.room_id AND s.status='Active') AS occupants, IFNULL(c.electricity,0) AS electricity, IFNULL(c.water,0) AS water, IFNULL(c.other,0) AS other FROM rooms r JOIN blocks b ON b.block_id=r.block_id LEFT JOIN room_charges c ON c.room_id=r.room_id AND c.bill_month=" + esc(req.query.month) + " ORDER BY b.block_name, r.room_number", function(rows) { res.json({charges:rows}); });
});
app.post('/api/charges', function(req,res) {
    if(!allow(req,res,['admin','warden'])) return;
    var b = req.body;
    if(!validMonth(b.bill_month)) return bad(res, 'Choose a valid month');
    if(num(b.electricity) < 0 || num(b.water) < 0 || num(b.other) < 0) return bad(res, 'Charges cannot be negative');
    q(res, "SELECT COUNT(*) AS n FROM bills b JOIN students s ON s.student_id=b.student_id WHERE s.room_id=" + parseInt(b.room_id) + " AND b.bill_month=" + esc(b.bill_month), function(c) {
        if(Number(c[0].n) > 0) return bad(res, 'Bills already exist for this room and month. Delete the draft bills first to change the charges.');
        q(res, "INSERT INTO room_charges(room_id,bill_month,electricity,water,other) VALUES(" + [parseInt(b.room_id), b.bill_month, num(b.electricity), num(b.water), num(b.other)].map(esc).join(',') + ") ON DUPLICATE KEY UPDATE electricity=VALUES(electricity), water=VALUES(water), other=VALUES(other)", function() { res.json({message:'Room charges saved'}); });
    });
});

// ---------- FINES ----------
app.get('/api/fines', function(req,res) {
    if(!allow(req,res,['admin','warden'])) return;
    var where = validMonth(req.query.month) ? " WHERE f.bill_month=" + esc(req.query.month) : "";
    q(res, "SELECT f.*, s.name, s.usn FROM fines f JOIN students s ON s.student_id=f.student_id" + where + " ORDER BY f.fine_id DESC", function(rows) { res.json({fines:rows}); });
});
app.post('/api/fines', function(req,res) {
    if(!allow(req,res,['admin','warden'])) return;
    var b = req.body;
    if(!validMonth(b.bill_month)) return bad(res, 'Choose a valid month');
    if(num(b.amount) <= 0) return bad(res, 'Fine amount must be more than zero');
    q(res, "SELECT COUNT(*) AS n FROM bills WHERE student_id=" + parseInt(b.student_id) + " AND bill_month=" + esc(b.bill_month), function(c) {
        if(Number(c[0].n) > 0) return bad(res, 'A bill already exists for this month. Delete the draft bill, add the fine, then generate the bill again.');
        q(res, "INSERT INTO fines(student_id,bill_month,amount,reason,created_by) VALUES(" + [parseInt(b.student_id), b.bill_month, num(b.amount), b.reason || 'Fine', req.user.name].map(esc).join(',') + ")", function() { res.json({message:'Fine added'}); });
    });
});
app.delete('/api/fines/:id', function(req,res) {
    if(!allow(req,res,['admin','warden'])) return;
    q(res, "SELECT f.* FROM fines f WHERE f.fine_id=" + parseInt(req.params.id), function(rows) {
        if(!rows.length) return res.status(404).json({error:'Fine not found'});
        q(res, "SELECT COUNT(*) AS n FROM bills WHERE student_id=" + rows[0].student_id + " AND bill_month=" + esc(rows[0].bill_month), function(c) {
            if(Number(c[0].n) > 0) return bad(res, 'A bill already exists for this month, so this fine cannot be removed');
            q(res, "DELETE FROM fines WHERE fine_id=" + rows[0].fine_id, function() { res.json({message:'Fine removed'}); });
        });
    });
});

// ---------- BILL CALCULATION AND BILLS (FR-08, FR-09, FR-10) ----------
// Bill = room rent + (days present x mess rate) + electricity, water and other shares + maintenance + fines
function billSql(month) {
    var m = esc(month);
    return "INSERT IGNORE INTO bills(student_id,bill_month,room_rent,mess_days,mess_rate,mess_amount,electricity_share,water_share,other_share,maintenance,fines,total_amount,status,due_date) " +
    "SELECT x.student_id, x.bill_month, x.room_rent, x.mess_days, x.mess_rate, ROUND(x.mess_days*x.mess_rate,2), x.e, x.w, x.o, x.maint, x.fines, " +
    "ROUND(x.room_rent + x.mess_days*x.mess_rate + x.e + x.w + x.o + x.maint + x.fines, 2), 'Draft', " +
    "DATE_ADD(LAST_DAY(CONCAT(x.bill_month,'-01')), INTERVAL CAST(x.due_days AS SIGNED) DAY) " +
    "FROM (SELECT s.student_id AS student_id, " + m + " AS bill_month, r.monthly_rent AS room_rent, " +
    "(SELECT COUNT(*) FROM mess_attendance a WHERE a.student_id=s.student_id AND a.present=1 AND DATE_FORMAT(a.att_date,'%Y-%m')=" + m + ") AS mess_days, " +
    "(SELECT rate_value FROM rates WHERE rate_key='mess_rate_per_day') AS mess_rate, " +
    "ROUND(IFNULL(rc.electricity,0)/(SELECT COUNT(*) FROM students s2 WHERE s2.room_id=s.room_id AND s2.status='Active'),2) AS e, " +
    "ROUND(IFNULL(rc.water,0)/(SELECT COUNT(*) FROM students s2 WHERE s2.room_id=s.room_id AND s2.status='Active'),2) AS w, " +
    "ROUND(IFNULL(rc.other,0)/(SELECT COUNT(*) FROM students s2 WHERE s2.room_id=s.room_id AND s2.status='Active'),2) AS o, " +
    "(SELECT rate_value FROM rates WHERE rate_key='maintenance_fee') AS maint, " +
    "(SELECT IFNULL(SUM(f.amount),0) FROM fines f WHERE f.student_id=s.student_id AND f.bill_month=" + m + ") AS fines, " +
    "(SELECT rate_value FROM rates WHERE rate_key='due_days') AS due_days " +
    "FROM students s JOIN rooms r ON r.room_id=s.room_id " +
    "LEFT JOIN room_charges rc ON rc.room_id=s.room_id AND rc.bill_month=" + m + " " +
    "WHERE s.status='Active' AND s.joined_on <= LAST_DAY(CONCAT(" + m + ",'-01'))) x";
}
var billSelect = "SELECT b.*, (b.total_amount-b.paid_amount) AS balance, (b.status IN ('Unpaid','Partial') AND b.due_date < CURDATE()) AS is_overdue, s.name, s.usn, s.phone, s.parent_name, r.room_number, r.room_type, bl.block_name " +
    "FROM bills b JOIN students s ON s.student_id=b.student_id LEFT JOIN rooms r ON r.room_id=s.room_id LEFT JOIN blocks bl ON bl.block_id=r.block_id";

app.post('/api/bills/generate', function(req,res) {
    if(!allow(req,res,['admin','warden'])) return;
    var month = req.body.month;
    if(!validMonth(month)) return bad(res, 'Choose a valid month');
    q(res, billSql(month), function(r) {
        res.json({message:r.affectedRows + ' draft bills generated for ' + month + '. Students that already had a bill were skipped.', created:r.affectedRows});
    });
});
app.get('/api/bills', function(req,res) {
    if(!needLogin(req,res)) return;
    var where = []; var mine = req.user.role_key == 'student';
    var run = function() {
        if(validMonth(req.query.month)) where.push("b.bill_month=" + esc(req.query.month));
        if(req.query.status) where.push("b.status=" + esc(req.query.status));
        if(!mine && req.query.student_id) where.push("b.student_id=" + parseInt(req.query.student_id));
        if(req.query.q && !mine) where.push("(s.name LIKE " + esc('%' + req.query.q + '%') + " OR s.usn LIKE " + esc('%' + req.query.q + '%') + ")");
        q(res, billSelect + (where.length ? " WHERE " + where.join(' AND ') : "") + " ORDER BY b.bill_month DESC, s.name", function(rows) { res.json({bills:rows}); });
    };
    if(mine) return myStudent(req, res, function(st) { where.push("b.student_id=" + st.student_id); where.push("b.status<>'Draft'"); run(); });
    run();
});
app.get('/api/bills/:id', function(req,res) {
    if(!needLogin(req,res)) return;
    var id = parseInt(req.params.id);
    q(res, billSelect + " WHERE b.bill_id=" + id, function(rows) {
        if(!rows.length) return res.status(404).json({error:'Bill not found'});
        var bill = rows[0];
        var send = function() {
            q(res, "SELECT * FROM payments WHERE bill_id=" + id + " ORDER BY payment_id", function(pays) {
                q(res, "SELECT * FROM bill_changes WHERE bill_id=" + id + " ORDER BY change_id", function(changes) {
                    res.json({bill:bill, payments:pays, changes:req.user.role_key == 'student' ? [] : changes});
                });
            });
        };
        if(req.user.role_key == 'student') {
            return myStudent(req, res, function(st) {
                if(st.student_id != bill.student_id || bill.status == 'Draft') return res.status(403).json({error:'You can only view your own bills'});
                send();
            });
        }
        send();
    });
});
// Correct a draft bill. Every changed value is written to the change log.
app.put('/api/bills/:id', function(req,res) {
    if(!allow(req,res,['admin','warden'])) return;
    var id = parseInt(req.params.id); var b = req.body;
    q(res, "SELECT * FROM bills WHERE bill_id=" + id, function(rows) {
        if(!rows.length) return res.status(404).json({error:'Bill not found'});
        var old = rows[0];
        if(old.status != 'Draft') return bad(res, 'Only draft bills can be corrected');
        var fields = ['mess_days','electricity_share','water_share','other_share','maintenance','fines'];
        var nw = {};
        for(var i = 0; i < fields.length; i++) {
            var f = fields[i];
            nw[f] = (b[f] === undefined || b[f] === '') ? Number(old[f]) : Number(b[f]);
            if(isNaN(nw[f]) || nw[f] < 0) return bad(res, 'Enter zero or a positive number for ' + f.replace('_', ' '));
        }
        nw.mess_days = Math.round(nw.mess_days);
        var messAmount = Math.round(nw.mess_days * Number(old.mess_rate) * 100) / 100;
        var total = Math.round((Number(old.room_rent) + messAmount + nw.electricity_share + nw.water_share + nw.other_share + nw.maintenance + nw.fines) * 100) / 100;
        var logs = [];
        fields.forEach(function(f) { if(Number(old[f]) != nw[f]) logs.push("(" + [id, f, old[f], nw[f], req.user.name, b.note || ''].map(esc).join(',') + ")"); });
        if(!logs.length) return res.json({message:'No changes to save'});
        q(res, "UPDATE bills SET mess_days=" + nw.mess_days + ", mess_amount=" + messAmount + ", electricity_share=" + nw.electricity_share + ", water_share=" + nw.water_share + ", other_share=" + nw.other_share + ", maintenance=" + nw.maintenance + ", fines=" + nw.fines + ", total_amount=" + total + " WHERE bill_id=" + id, function() {
            q(res, "INSERT INTO bill_changes(bill_id,field_name,old_value,new_value,changed_by,note) VALUES " + logs.join(','), function() { res.json({message:'Bill corrected and change logged', total_amount:total}); });
        });
    });
});
app.patch('/api/bills/:id/finalize', function(req,res) {
    if(!allow(req,res,['admin','warden'])) return;
    q(res, "UPDATE bills SET status='Unpaid', finalized_at=NOW() WHERE bill_id=" + parseInt(req.params.id) + " AND status='Draft'", function(r) {
        if(!r.affectedRows) return bad(res, 'Only a draft bill can be finalised');
        res.json({message:'Bill finalised'});
    });
});
app.post('/api/bills/finalize-month', function(req,res) {
    if(!allow(req,res,['admin','warden'])) return;
    if(!validMonth(req.body.month)) return bad(res, 'Choose a valid month');
    q(res, "UPDATE bills SET status='Unpaid', finalized_at=NOW() WHERE bill_month=" + esc(req.body.month) + " AND status='Draft'", function(r) { res.json({message:r.affectedRows + ' bills finalised'}); });
});
app.delete('/api/bills/:id', function(req,res) {
    if(!allow(req,res,['admin','warden'])) return;
    var id = parseInt(req.params.id);
    q(res, "DELETE FROM bills WHERE bill_id=" + id + " AND status='Draft'", function(r) {
        if(!r.affectedRows) return bad(res, 'Only a draft bill can be deleted');
        q(res, "DELETE FROM bill_changes WHERE bill_id=" + id, function() { res.json({message:'Draft bill deleted. Generate bills again to rebuild it.'}); });
    });
});

// ---------- PAYMENTS AND RECEIPTS (FR-12) ----------
app.get('/api/payments', function(req,res) {
    if(!needLogin(req,res)) return;
    var sql = "SELECT p.*, s.name, s.usn, b.bill_month FROM payments p JOIN students s ON s.student_id=p.student_id JOIN bills b ON b.bill_id=p.bill_id";
    var finish = function(where) { q(res, sql + where + " ORDER BY p.payment_id DESC", function(rows) { res.json({payments:rows}); }); };
    if(req.user.role_key == 'student') return myStudent(req, res, function(st) { finish(" WHERE p.student_id=" + st.student_id); });
    finish("");
});
app.post('/api/payments', function(req,res) {
    if(!allow(req,res,['admin','accountant'])) return;
    var b = req.body; var amount = Math.round(num(b.amount) * 100) / 100;
    var mode = ['Cash','UPI','Card','Bank Transfer','Cheque'].indexOf(b.pay_mode) >= 0 ? b.pay_mode : 'Cash';
    if(amount <= 0) return bad(res, 'Payment amount must be more than zero');
    if(!validDate(b.paid_on)) return bad(res, 'Choose the payment date');
    q(res, "SELECT * FROM bills WHERE bill_id=" + parseInt(b.bill_id), function(rows) {
        if(!rows.length) return res.status(404).json({error:'Bill not found'});
        var bill = rows[0];
        if(bill.status == 'Draft') return bad(res, 'Finalise the bill before taking payment');
        var balance = Math.round((Number(bill.total_amount) - Number(bill.paid_amount)) * 100) / 100;
        if(amount > balance) return bad(res, 'Amount is more than the balance due (Rs ' + balance.toFixed(2) + ')');
        q(res, "INSERT INTO payments(bill_id,student_id,amount,pay_mode,paid_on,note,received_by) VALUES(" + [bill.bill_id, bill.student_id, amount, mode, b.paid_on, b.note || '', req.user.name].map(esc).join(',') + ")", function(r) {
            var receipt = 'RC' + ('000000' + r.insertId).slice(-6);
            var newPaid = Math.round((Number(bill.paid_amount) + amount) * 100) / 100;
            var status = newPaid >= Number(bill.total_amount) ? 'Paid' : 'Partial';
            q(res, "UPDATE payments SET receipt_no=" + esc(receipt) + " WHERE payment_id=" + r.insertId, function() {
                q(res, "UPDATE bills SET paid_amount=" + newPaid + ", status=" + esc(status) + " WHERE bill_id=" + bill.bill_id, function() {
                    res.json({message:'Payment recorded. Receipt ' + receipt, payment_id:r.insertId, receipt_no:receipt, status:status});
                });
            });
        });
    });
});
app.get('/api/payments/:id', function(req,res) {
    if(!needLogin(req,res)) return;
    q(res, "SELECT p.*, s.name, s.usn, s.user_id, b.bill_month, b.total_amount, b.paid_amount, (b.total_amount-b.paid_amount) AS balance, r.room_number, bl.block_name FROM payments p JOIN students s ON s.student_id=p.student_id JOIN bills b ON b.bill_id=p.bill_id LEFT JOIN rooms r ON r.room_id=s.room_id LEFT JOIN blocks bl ON bl.block_id=r.block_id WHERE p.payment_id=" + parseInt(req.params.id), function(rows) {
        if(!rows.length) return res.status(404).json({error:'Receipt not found'});
        if(req.user.role_key == 'student' && rows[0].user_id != req.user.user_id) return res.status(403).json({error:'You can only view your own receipts'});
        delete rows[0].user_id;
        res.json({payment:rows[0]});
    });
});

// ---------- DUES (FR-13) ----------
app.get('/api/dues', function(req,res) {
    if(!allow(req,res,['admin','warden','accountant'])) return;
    q(res, billSelect + " WHERE b.status IN ('Unpaid','Partial') ORDER BY is_overdue DESC, b.due_date, s.name", function(rows) {
        rows.forEach(function(r) { r.days_overdue = r.is_overdue ? Math.max(0, Math.floor((Date.now() - new Date(r.due_date).getTime()) / 86400000)) : 0; });
        res.json({dues:rows});
    });
});

// ---------- REPORTS (FR-14) ----------
function collectionSql(month) {
    return "SELECT b.bill_month AS month, bl.block_name AS block, COUNT(*) AS bills, SUM(b.total_amount) AS billed, SUM(b.paid_amount) AS collected, SUM(b.total_amount-b.paid_amount) AS pending " +
        "FROM bills b JOIN students s ON s.student_id=b.student_id LEFT JOIN rooms r ON r.room_id=s.room_id LEFT JOIN blocks bl ON bl.block_id=r.block_id " +
        "WHERE b.status<>'Draft'" + (month ? " AND b.bill_month=" + esc(month) : "") + " GROUP BY b.bill_month, bl.block_name ORDER BY b.bill_month DESC, bl.block_name";
}
var defaultersSql = "SELECT s.name, s.usn, s.phone, s.parent_phone, bl.block_name AS block, r.room_number AS room, COUNT(*) AS overdue_bills, SUM(b.total_amount-b.paid_amount) AS amount_due, MIN(b.due_date) AS oldest_due_date " +
    "FROM bills b JOIN students s ON s.student_id=b.student_id LEFT JOIN rooms r ON r.room_id=s.room_id LEFT JOIN blocks bl ON bl.block_id=r.block_id " +
    "WHERE b.status IN ('Unpaid','Partial') AND b.due_date < CURDATE() GROUP BY s.student_id, s.name, s.usn, s.phone, s.parent_phone, bl.block_name, r.room_number ORDER BY amount_due DESC";
app.get('/api/reports/collection', function(req,res) {
    if(!allow(req,res,['admin','warden','accountant'])) return;
    var month = validMonth(req.query.month) ? req.query.month : '';
    q(res, collectionSql(month), function(rows) {
        if(req.query.format == 'csv') return sendCsv(res, 'collection-report' + (month ? '-' + month : '') + '.csv', rows);
        res.json({rows:rows});
    });
});
app.get('/api/reports/defaulters', function(req,res) {
    if(!allow(req,res,['admin','warden','accountant'])) return;
    q(res, defaultersSql, function(rows) {
        if(req.query.format == 'csv') return sendCsv(res, 'defaulters-report.csv', rows);
        res.json({rows:rows});
    });
});
// Bill archive: every past bill stays searchable and can be exported
app.get('/api/reports/archive', function(req,res) {
    if(!allow(req,res,['admin','warden','accountant'])) return;
    var where = [];
    if(validMonth(req.query.month)) where.push("b.bill_month=" + esc(req.query.month));
    if(req.query.q) where.push("(s.name LIKE " + esc('%' + req.query.q + '%') + " OR s.usn LIKE " + esc('%' + req.query.q + '%') + ")");
    var sql = "SELECT b.bill_month AS month, s.name, s.usn, bl.block_name AS block, r.room_number AS room, b.room_rent, b.mess_days, b.mess_amount, b.electricity_share, b.water_share, b.other_share, b.maintenance, b.fines, b.total_amount, b.paid_amount, b.status, b.due_date " +
        "FROM bills b JOIN students s ON s.student_id=b.student_id LEFT JOIN rooms r ON r.room_id=s.room_id LEFT JOIN blocks bl ON bl.block_id=r.block_id" +
        (where.length ? " WHERE " + where.join(' AND ') : "") + " ORDER BY b.bill_month DESC, s.name";
    q(res, sql, function(rows) {
        if(req.query.format == 'csv') return sendCsv(res, 'bill-archive.csv', rows);
        res.json({rows:rows});
    });
});

// ---------- USER ACCOUNTS (admin) ----------
app.get('/api/users', function(req,res) {
    if(!allow(req,res,['admin'])) return;
    q(res, "SELECT user_id, name, email, role_key, status, created_at FROM users ORDER BY role_key, name", function(rows) { res.json({users:rows}); });
});
app.post('/api/users', function(req,res) {
    if(!allow(req,res,['admin'])) return;
    var b = req.body;
    if(['admin','warden','accountant'].indexOf(b.role_key) < 0) return bad(res, 'Choose admin, warden or accountant. Students register themselves.');
    if(!b.name || !b.email) return bad(res, 'Name and email are required');
    if(String(b.password || '').length < 8) return bad(res, 'Password must have at least 8 characters');
    q(res, "INSERT INTO users(name,email,password_hash,role_key) VALUES(" + [b.name, String(b.email).toLowerCase(), hashPassword(b.password), b.role_key].map(esc).join(',') + ")", function() { res.json({message:'User account created'}); });
});
app.patch('/api/users/:id/status', function(req,res) {
    if(!allow(req,res,['admin'])) return;
    var id = parseInt(req.params.id);
    if(id == req.user.user_id) return bad(res, 'You cannot deactivate your own account');
    var status = req.body.status == 'Inactive' ? 'Inactive' : 'Active';
    q(res, "UPDATE users SET status=" + esc(status) + " WHERE user_id=" + id, function() { res.json({message:'User is now ' + status}); });
});

// Vercel imports the app and runs it as a function; locally we start our own server.
module.exports = app;
if(require.main === module) {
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
