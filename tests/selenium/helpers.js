// Shared Selenium helpers for the Hostel Bill Generator UI tests.
// Three ways to run (see package.json):
//   npm run test:ui      -> visible Chrome, normal speed
//   npm run test:demo    -> visible Chrome, slowed down, each element highlighted before use
//   npm run test:report  -> hidden (headless) Chrome, writes an HTML report
const fs = require('fs');
const path = require('path');
const { Builder, By, until } = require('selenium-webdriver');
const chrome = require('selenium-webdriver/chrome');

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';
const MODE = process.env.npm_lifecycle_event || '';
const DEMO = MODE === 'test:demo';
const HEADLESS = MODE === 'test:report';
const WAIT_MS = 10000;
const DEMO_PAUSE_MS = 900;
const SHOT_DIR = path.join(__dirname, 'screenshots');

// Demo accounts created by `npm run setup` (insertdata.js).
const USERS = {
  admin: { email: 'admin@hostel.test', password: 'Password@123' },
  student: { email: 'student1@hostel.test', password: 'Password@123' }
};

async function startBrowser() {
  const options = new chrome.Options();
  options.addArguments('--window-size=1366,900', '--disable-search-engine-choice-screen');
  // The demo password is a well-known one, so Chrome would cover the page with its own "change your password" box.
  options.setUserPreferences({ credentials_enable_service: false, 'profile.password_manager_leak_detection': false });
  if (HEADLESS) options.addArguments('--headless=new');
  // Selenium Manager (built into selenium-webdriver 4) downloads the matching ChromeDriver automatically.
  return new Builder().forBrowser('chrome').setChromeOptions(options).build();
}

const PAGE_SETTLE_MS = 1500;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// In demo mode: draw an orange outline around the element and pause, so the audience can follow.
async function show(driver, el) {
  if (!DEMO) return;
  await driver.executeScript(
    "arguments[0].scrollIntoView({block:'center'});arguments[0].style.outline='3px solid #ff7a2f';arguments[0].style.outlineOffset='3px';",
    el
  );
  await sleep(DEMO_PAUSE_MS);
}

async function find(driver, locator) {
  const el = await driver.wait(until.elementLocated(locator), WAIT_MS);
  await driver.wait(until.elementIsVisible(el), WAIT_MS);
  return el;
}

async function type(driver, locator, text) {
  const el = await find(driver, locator);
  await show(driver, el);
  await el.clear();
  await el.sendKeys(text);
}

async function click(driver, locator) {
  const el = await find(driver, locator);
  await show(driver, el);
  await el.click();
}

async function open(driver, pathname) {
  await driver.get(BASE_URL + pathname);
  if (DEMO) await sleep(DEMO_PAUSE_MS);
}

async function login(driver, user) {
  await open(driver, '/login.html');
  await type(driver, By.id('email'), user.email);
  await type(driver, By.id('password'), user.password);
  await click(driver, By.css('#loginForm button[type="submit"]'));
  await driver.wait(until.urlContains('/app.html'), WAIT_MS);
  // The dashboard is ready once the signed-in user's role is shown.
  await driver.wait(until.elementTextMatches(await find(driver, By.id('whoRole')), /\S/), WAIT_MS);
}

async function logout(driver) {
  await click(driver, By.id('logoutBtn'));
  await driver.wait(until.urlContains('/login.html'), WAIT_MS);
}

// Waits until the message pop-up shows text matching the pattern, presses OK and returns the text.
async function waitForMessage(driver, pattern) {
  let found = '';
  await driver.wait(async () => {
    const boxes = await driver.findElements(By.css('#notice[open] #noticeText'));
    found = boxes.length ? await boxes[0].getText().catch(() => '') : '';
    return pattern.test(found);
  }, WAIT_MS, 'Expected a message matching ' + pattern);
  if (DEMO) await sleep(DEMO_PAUSE_MS); // let the audience read it
  // Good news also closes by itself, so the button may already be gone.
  await driver.executeScript("var ok = document.querySelector('#notice[open] #noticeOk'); if (ok) ok.click();");
  await driver.wait(async () => (await driver.findElements(By.css('#notice[open]'))).length === 0, WAIT_MS);
  return found;
}

async function screenshot(driver, name) {
  await sleep(PAGE_SETTLE_MS); // let the page finish moving
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  const file = path.join(SHOT_DIR, name.replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '.png');
  fs.writeFileSync(file, await driver.takeScreenshot(), 'base64');
  return file;
}

module.exports = { BASE_URL, DEMO, USERS, By, until, WAIT_MS, sleep, startBrowser, find, type, click, open, login, logout, waitForMessage, screenshot };
