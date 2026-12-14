// Database connection settings, shared by the app and the setup scripts.
// Every value comes from the environment (.env locally, Project Settings on Vercel),
// with defaults that match a local WAMP/XAMPP MySQL install.
function dbConfig(withDatabase) {
    var config = {
        host: process.env.DB_HOST || '127.0.0.1',
        port: Number(process.env.DB_PORT) || 3306,
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || ''
    };
    if(withDatabase) config.database = process.env.DB_NAME || 'hostelbill';
    // Cloud MySQL providers (TiDB Cloud, Aiven, ...) require an encrypted connection.
    if(process.env.DB_SSL === 'true') config.ssl = {minVersion: 'TLSv1.2', rejectUnauthorized: true};
    return config;
}

module.exports = {dbConfig: dbConfig, dbName: process.env.DB_NAME || 'hostelbill'};
