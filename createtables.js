var mysql = require('mysql2');

var con = mysql.createConnection(require('./db').dbConfig(true));

var tables = [
    "CREATE TABLE IF NOT EXISTS users (user_id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100), email VARCHAR(150) UNIQUE, password_hash VARCHAR(255), role_key VARCHAR(30), status VARCHAR(20) DEFAULT 'Active', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)",
    'CREATE TABLE IF NOT EXISTS sessions (token VARCHAR(100) PRIMARY KEY, user_id INT, expires_at DATETIME, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)',
    'CREATE TABLE IF NOT EXISTS blocks (block_id INT AUTO_INCREMENT PRIMARY KEY, block_name VARCHAR(60) UNIQUE)',
    "CREATE TABLE IF NOT EXISTS rooms (room_id INT AUTO_INCREMENT PRIMARY KEY, block_id INT, room_number VARCHAR(20), room_type VARCHAR(30), capacity INT DEFAULT 1, monthly_rent DECIMAL(10,2) DEFAULT 0, UNIQUE KEY uq_room (block_id, room_number))",
    "CREATE TABLE IF NOT EXISTS students (student_id INT AUTO_INCREMENT PRIMARY KEY, user_id INT, name VARCHAR(100), usn VARCHAR(30) UNIQUE, phone VARCHAR(30), email VARCHAR(150), parent_name VARCHAR(100), parent_phone VARCHAR(30), room_id INT, status VARCHAR(20) DEFAULT 'Active', joined_on DATE, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)",
    "CREATE TABLE IF NOT EXISTS rates (rate_id INT AUTO_INCREMENT PRIMARY KEY, rate_key VARCHAR(40) UNIQUE, rate_label VARCHAR(100), rate_group VARCHAR(20), rate_value DECIMAL(10,2) DEFAULT 0)",
    'CREATE TABLE IF NOT EXISTS mess_attendance (att_id INT AUTO_INCREMENT PRIMARY KEY, student_id INT, att_date DATE, present TINYINT DEFAULT 1, UNIQUE KEY uq_att (student_id, att_date))',
    'CREATE TABLE IF NOT EXISTS room_charges (charge_id INT AUTO_INCREMENT PRIMARY KEY, room_id INT, bill_month CHAR(7), electricity DECIMAL(10,2) DEFAULT 0, water DECIMAL(10,2) DEFAULT 0, other DECIMAL(10,2) DEFAULT 0, UNIQUE KEY uq_charge (room_id, bill_month))',
    'CREATE TABLE IF NOT EXISTS fines (fine_id INT AUTO_INCREMENT PRIMARY KEY, student_id INT, bill_month CHAR(7), amount DECIMAL(10,2), reason VARCHAR(150), created_by VARCHAR(100), created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)',
    "CREATE TABLE IF NOT EXISTS bills (bill_id INT AUTO_INCREMENT PRIMARY KEY, student_id INT, bill_month CHAR(7), room_rent DECIMAL(10,2) DEFAULT 0, mess_days INT DEFAULT 0, mess_rate DECIMAL(10,2) DEFAULT 0, mess_amount DECIMAL(10,2) DEFAULT 0, electricity_share DECIMAL(10,2) DEFAULT 0, water_share DECIMAL(10,2) DEFAULT 0, other_share DECIMAL(10,2) DEFAULT 0, maintenance DECIMAL(10,2) DEFAULT 0, fines DECIMAL(10,2) DEFAULT 0, total_amount DECIMAL(12,2) DEFAULT 0, paid_amount DECIMAL(12,2) DEFAULT 0, status VARCHAR(20) DEFAULT 'Draft', due_date DATE, generated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, finalized_at DATETIME, UNIQUE KEY uq_bill (student_id, bill_month))",
    'CREATE TABLE IF NOT EXISTS bill_changes (change_id INT AUTO_INCREMENT PRIMARY KEY, bill_id INT, field_name VARCHAR(40), old_value VARCHAR(40), new_value VARCHAR(40), changed_by VARCHAR(100), note VARCHAR(255), changed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)',
    "CREATE TABLE IF NOT EXISTS payments (payment_id INT AUTO_INCREMENT PRIMARY KEY, bill_id INT, student_id INT, amount DECIMAL(12,2), pay_mode VARCHAR(20), paid_on DATE, receipt_no VARCHAR(30), note VARCHAR(255), received_by VARCHAR(100), created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)"
];

con.connect(function(err) {
    if(err) throw err;
    console.log("Connected!");
    var i = 0;
    function createNext() {
        if(i == tables.length) {
            console.log("All tables created");
            con.end();
        } else {
            con.query(tables[i], function(err, result) {
                if(err) throw err;
                console.log("Table created");
                i++;
                createNext();
            });
        }
    }
    createNext();
});
