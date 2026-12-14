var mysql = require('mysql2');
var crypto = require('crypto');

var con = mysql.createConnection(require('./db').dbConfig(true));

// Passwords are stored as salt:hash (PBKDF2), never as plain text
function hashPassword(password) {
    var salt = crypto.randomBytes(16).toString('hex');
    var hash = crypto.pbkdf2Sync(password, salt, 10000, 32, 'sha256').toString('hex');
    return salt + ':' + hash;
}

// Runs a list of SQL statements one after another, then calls done()
function runAll(list, done) {
    var i = 0;
    function next() {
        if(i >= list.length) { done(); return; }
        con.query(list[i++], function(err) {
            if(err) throw err;
            next();
        });
    }
    next();
}

// Same bill calculation that app.js uses when the warden presses "Generate bills"
function billSql(month) {
    var m = "'" + month + "'";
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

var students = [
    ['Aarav Kulkarni','01fe25bcs101','9880011101','Suresh Kulkarni','9880022201','Block A','A-101'],
    ['Rohan Patil','01fe25bcs102','9880011102','Mahadev Patil','9880022202','Block A','A-101'],
    ['Sahil Naik','01fe25bcs103','9880011103','Ganesh Naik','9880022203','Block A','A-102'],
    ['Pranav Hegde','01fe25bcs104','9880011104','Ramesh Hegde','9880022204','Block A','A-102'],
    ['Karthik Desai','01fe25bcs105','9880011105','Anand Desai','9880022205','Block A','A-102'],
    ['Mahesh Gouda','01fe25bcs106','9880011106','Basavaraj Gouda','9880022206','Block B','B-201'],
    ['Vinay Shetty','01fe25bcs107','9880011107','Prakash Shetty','9880022207','Block B','B-202'],
    ['Nikhil Madar','01fe25bcs108','9880011108','Shankar Madar','9880022208','Block B','B-202']
];

function roomSub(block, room) {
    return "(SELECT room_id FROM rooms WHERE room_number=" + con.escape(room) + " AND block_id=(SELECT block_id FROM blocks WHERE block_name=" + con.escape(block) + "))";
}

function addBasics() {
    var list = [];
    var pw = hashPassword('Password@123');
    list.push("INSERT IGNORE INTO users(name,email,password_hash,role_key,status) VALUES " +
        "('Dr. Meena Joshi','admin@hostel.test'," + con.escape(pw) + ",'admin','Active')," +
        "('Ravi Warden','warden@hostel.test'," + con.escape(pw) + ",'warden','Active')," +
        "('Rohit Accountant','accounts@hostel.test'," + con.escape(pw) + ",'accountant','Active')");
    students.forEach(function(s, i) {
        list.push("INSERT IGNORE INTO users(name,email,password_hash,role_key,status) VALUES (" +
            [s[0], 'student' + (i + 1) + '@hostel.test', pw, 'student', 'Active'].map(function(v) { return con.escape(v); }).join(',') + ")");
    });
    list.push("INSERT IGNORE INTO blocks(block_name) VALUES ('Block A'),('Block B')");
    list.push("INSERT IGNORE INTO rooms(block_id,room_number,room_type,capacity,monthly_rent) VALUES " +
        "((SELECT block_id FROM blocks WHERE block_name='Block A'),'A-101','Double',2,3500)," +
        "((SELECT block_id FROM blocks WHERE block_name='Block A'),'A-102','Triple',3,2800)," +
        "((SELECT block_id FROM blocks WHERE block_name='Block B'),'B-201','Single',1,5000)," +
        "((SELECT block_id FROM blocks WHERE block_name='Block B'),'B-202','Double',2,3500)");
    list.push("INSERT IGNORE INTO rates(rate_key,rate_label,rate_group,rate_value) VALUES " +
        "('mess_rate_per_day','Mess charge per day present','Fee',120)," +
        "('maintenance_fee','Monthly maintenance fee','Fee',200)," +
        "('due_days','Days allowed to pay after month end','Setting',10)," +
        "('fine_late_entry','Fine: late entry to hostel','Fine',100)," +
        "('fine_room_damage','Fine: room property damage','Fine',500)," +
        "('fine_rule_violation','Fine: hostel rule violation','Fine',200)");
    students.forEach(function(s, i) {
        list.push("INSERT IGNORE INTO students(user_id,name,usn,phone,email,parent_name,parent_phone,room_id,status,joined_on) VALUES (" +
            "(SELECT user_id FROM users WHERE email='student" + (i + 1) + "@hostel.test')," +
            [s[0], s[1], s[2], 'student' + (i + 1) + '@hostel.test', s[3], s[4]].map(function(v) { return con.escape(v); }).join(',') +
            "," + roomSub(s[5], s[6]) + ",'Active','2026-06-15')");
    });
    runAll(list, function() {
        console.log("Users, blocks, rooms, rates and students inserted");
        addDemoHistory();
    });
}

function addDemoHistory() {
    con.query("SELECT COUNT(*) AS n FROM bills WHERE bill_month='2026-09'", function(err, rows) {
        if(err) throw err;
        if(Number(rows[0].n) > 0) {
            console.log("Demo billing history already exists");
            con.end();
            return;
        }
        con.query("SELECT student_id FROM students ORDER BY student_id", function(e, studs) {
            if(e) throw e;
            con.query("SELECT room_id FROM rooms ORDER BY room_id", function(e2, rooms) {
                if(e2) throw e2;
                var months = [['2026-09', 30], ['2026-10', 31], ['2026-11', 30]];
                var list = [];
                // Mess attendance for September to November (about one day in ten is absent)
                months.forEach(function(m) {
                    var values = [];
                    studs.forEach(function(s) {
                        for(var d = 1; d <= m[1]; d++) {
                            var present = ((d * 7 + s.student_id * 3) % 10 != 0) ? 1 : 0;
                            values.push("(" + s.student_id + ",'" + m[0] + "-" + (d < 10 ? '0' + d : d) + "'," + present + ")");
                        }
                    });
                    list.push("INSERT IGNORE INTO mess_attendance(student_id,att_date,present) VALUES " + values.join(','));
                    var charges = rooms.map(function(r) {
                        return "(" + r.room_id + ",'" + m[0] + "'," + (900 + r.room_id * 40) + "," + (300 + r.room_id * 10) + "," + (r.room_id % 2 == 0 ? 100 : 0) + ")";
                    });
                    list.push("INSERT IGNORE INTO room_charges(room_id,bill_month,electricity,water,other) VALUES " + charges.join(','));
                });
                // One fine for October so the bill shows a fine line
                list.push("INSERT INTO fines(student_id,bill_month,amount,reason,created_by) VALUES (" + studs[3].student_id + ",'2026-10',100,'Fine: late entry to hostel','Ravi Warden')");
                // September and October bills are finalised; November is left for the warden to generate
                list.push(billSql('2026-09'));
                list.push(billSql('2026-10'));
                list.push("UPDATE bills SET status='Unpaid', finalized_at='2026-10-01 10:00:00' WHERE bill_month='2026-09'");
                list.push("UPDATE bills SET status='Unpaid', finalized_at='2026-11-01 10:00:00' WHERE bill_month='2026-10'");
                // Payments: students with id MOD 3 = 2 paid both bills in full, MOD 3 = 1 paid half of September only, MOD 3 = 0 paid nothing
                // (so the dues, overdue flags and defaulter report have real rows to show)
                list.push("INSERT INTO payments(bill_id,student_id,amount,pay_mode,paid_on,received_by) SELECT bill_id,student_id,total_amount,'UPI','2026-10-05','Rohit Accountant' FROM bills WHERE bill_month='2026-09' AND MOD(student_id,3)=2");
                list.push("INSERT INTO payments(bill_id,student_id,amount,pay_mode,paid_on,received_by) SELECT bill_id,student_id,ROUND(total_amount/2,2),'Cash','2026-10-08','Rohit Accountant' FROM bills WHERE bill_month='2026-09' AND MOD(student_id,3)=1");
                list.push("INSERT INTO payments(bill_id,student_id,amount,pay_mode,paid_on,received_by) SELECT bill_id,student_id,total_amount,'UPI','2026-11-04','Rohit Accountant' FROM bills WHERE bill_month='2026-10' AND MOD(student_id,3)=2");
                list.push("UPDATE payments SET receipt_no=CONCAT('RC',LPAD(payment_id,6,'0')) WHERE receipt_no IS NULL");
                list.push("UPDATE bills b SET b.paid_amount=IFNULL((SELECT SUM(p.amount) FROM payments p WHERE p.bill_id=b.bill_id),0) WHERE b.bill_month IN ('2026-09','2026-10')");
                list.push("UPDATE bills SET status=CASE WHEN paid_amount>=total_amount THEN 'Paid' WHEN paid_amount>0 THEN 'Partial' ELSE 'Unpaid' END WHERE bill_month IN ('2026-09','2026-10')");
                runAll(list, function() {
                    console.log("Demo attendance, room charges, fines, bills and payments inserted for Sep-Nov 2026");
                    con.end();
                });
            });
        });
    });
}

con.connect(function(err) {
    if(err) throw err;
    console.log("Connected!");
    addBasics();
});
