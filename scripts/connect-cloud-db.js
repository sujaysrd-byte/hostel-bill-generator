// Asks for a cloud MySQL connection link (for example from TiDB Cloud's "Connect" button),
// writes the DB_* settings into .env, stores them in the linked Vercel project,
// and creates the tables and demo data. The password stays between this computer, TiDB and Vercel.
var fs = require('fs');
var path = require('path');
var readline = require('readline');
var childProcess = require('child_process');

var ROOT = path.join(__dirname, '..');
var ENV_FILE = path.join(ROOT, '.env');

function parseLink(text) {
    var url;
    try { url = new URL(text.trim()); } catch(e) { return null; }
    if(url.protocol !== 'mysql:' || !url.hostname || !url.username || !url.password) return null;
    return {
        DB_HOST: url.hostname,
        DB_PORT: url.port || '4000',
        DB_USER: decodeURIComponent(url.username),
        DB_PASSWORD: decodeURIComponent(url.password),
        DB_NAME: 'hostelbill',
        DB_SSL: 'true'
    };
}

function saveEnvFile(settings) {
    // Keep any other lines already in .env (for example PORT), replace the DB_* ones.
    var kept = fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/).filter(function(line) {
        return line.trim() && !/^DB_[A-Z]+=/.test(line);
    }) : [];
    var lines = kept.concat(Object.keys(settings).map(function(k) { return k + '=' + settings[k]; }));
    fs.writeFileSync(ENV_FILE, lines.join('\n') + '\n');
}

// Stores the same settings in the linked Vercel project (Production), so the live site can reach the database.
function sendToVercel(settings) {
    if(!fs.existsSync(path.join(ROOT, '.vercel', 'project.json'))) {
        console.log('No Vercel project linked here; skipping the Vercel step.');
        return;
    }
    console.log('\nSaving the settings in your Vercel project...');
    Object.keys(settings).forEach(function(key) {
        var result = childProcess.spawnSync('npx', ['--yes', 'vercel', 'env', 'add', key, 'production', '--force'],
            {cwd: ROOT, input: settings[key], shell: true, encoding: 'utf8'});
        console.log((result.status === 0 ? '  saved   ' : '  FAILED  ') + key);
    });
}

var rl = readline.createInterface({input: process.stdin, output: process.stdout});
rl.question('Paste the connection link (it starts with mysql://) and press Enter:\n> ', function(answer) {
    rl.close();
    var settings = parseLink(answer);
    if(!settings) {
        console.error('\nThat is not a complete mysql:// link (it needs the password in it).');
        console.error('In TiDB Cloud click "Generate Password", copy the link again, and re-run: npm run db:connect');
        process.exit(1);
    }
    saveEnvFile(settings);
    console.log('\nSaved. .env now points at ' + settings.DB_HOST + ' (password hidden).');
    sendToVercel(settings);
    console.log('\nCreating the tables and demo data in the cloud database...');
    var setup = childProcess.spawnSync('npm', ['run', 'setup'], {cwd: ROOT, stdio: 'inherit', shell: true});
    console.log(setup.status === 0 ? '\nAll done. You can close this window.' : '\nSetup failed - see the message above.');
});
