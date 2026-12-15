// Asks for the MongoDB Atlas connection link, checks that it works, then saves it in .env and in the
// linked Vercel project and creates the collections and demo data.
// The password stays between this computer, MongoDB Atlas and Vercel.
var fs = require('fs');
var path = require('path');
var readline = require('readline/promises');
var childProcess = require('child_process');
var MongoClient = require('mongodb').MongoClient;

var ROOT = path.join(__dirname, '..');
var ENV_FILE = path.join(ROOT, '.env');
var PLACEHOLDER = /<[^>]*>/; // Atlas shows <db_password> where the password belongs

async function askForLink(rl) {
    var link = (await rl.question('Paste the connection link (it starts with mongodb+srv://) and press Enter:\n> ')).trim().replace(/^["']|["']$/g, '');
    if(!/^mongodb(\+srv)?:\/\/[^:]+:[^@]+@.+/.test(link)) throw new Error('That is not a complete MongoDB link. In Atlas click Connect > Drivers and copy the whole line that starts with mongodb+srv://');
    if(!PLACEHOLDER.test(link)) return link;
    var password = (await rl.question('\nNow paste the password of your database user and press Enter:\n> ')).trim();
    if(!password) throw new Error('No password was entered.');
    return link.replace(PLACEHOLDER, encodeURIComponent(password));
}

// Turns the driver's errors into something a person can act on
function explain(err) {
    var message = String(err.message);
    if(/auth/i.test(message)) return 'The username or password is wrong. In Atlas open Database Access, edit the user, set a new password and try again.';
    if(/querySrv|ENOTFOUND|ECONNREFUSED/i.test(message)) return 'The cluster address could not be found. Check the link and your internet connection. (' + message + ')';
    return 'MongoDB did not answer. In Atlas open Network Access and make sure 0.0.0.0/0 (allow access from anywhere) is listed and Active.';
}

async function checkLink(link) {
    console.log('\nChecking the connection...');
    var client = new MongoClient(link, {serverSelectionTimeoutMS: 15000});
    try {
        await client.connect();
        await client.db('hostelbill').command({ping: 1});
    } catch(err) {
        throw new Error(explain(err));
    } finally { await client.close(); }
    console.log('Connected to MongoDB.');
}

function saveEnvFile(link) {
    var kept = fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/).filter(function(line) {
        return line.trim() && !/^MONGODB_URI=/.test(line);
    }) : [];
    fs.writeFileSync(ENV_FILE, kept.concat('MONGODB_URI="' + link + '"').join('\n') + '\n');
    console.log('Saved in .env');
}

function sendToVercel(link) {
    if(!fs.existsSync(path.join(ROOT, '.vercel', 'project.json'))) { console.log('No Vercel project linked here; skipping the Vercel step.'); return; }
    var result = childProcess.spawnSync('npx --yes vercel@latest env add MONGODB_URI production --force', {cwd: ROOT, input: link, shell: true, encoding: 'utf8'});
    console.log(result.status === 0 ? 'Saved in your Vercel project' : 'Could not save it in Vercel. Add MONGODB_URI by hand under Project Settings > Environment Variables.');
}

async function main() {
    var rl = readline.createInterface({input: process.stdin, output: process.stdout});
    var link;
    try { link = await askForLink(rl); } finally { rl.close(); }
    await checkLink(link);
    saveEnvFile(link);
    sendToVercel(link);
    console.log('\nCreating the collections and demo data...');
    var setup = childProcess.spawnSync('npm run setup', {cwd: ROOT, stdio: 'inherit', shell: true});
    if(setup.status !== 0) throw new Error('Setup failed - see the message above.');
    console.log('\nALL DONE. MongoDB is connected.');
}

main().catch(function(err) {
    console.error('\n' + err.message + '\nThen run this again: npm run db:connect');
    process.exitCode = 1;
});
