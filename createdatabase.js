var mysql = require('mysql2');

var db = require('./db');
var con = mysql.createConnection(db.dbConfig(false));

con.connect(function(err) {
    if(err) throw err;
    console.log("Connected!");
    con.query("CREATE DATABASE IF NOT EXISTS " + mysql.escapeId(db.dbName), function(err, result) {
        if(err) throw err;
        console.log("Database created");
        con.end();
    });
});
