// Selenium UI tests for the Hostel Bill Generator.
// Start the app first (npm start), then run: npm run test:ui  (or test:demo / test:report)
const assert = require('assert');
const {
  USERS, By, until, WAIT_MS, startBrowser, find, type, click, open, login, logout, waitForToast, waitForNoToasts, screenshot
} = require('./helpers');

describe('Hostel Bill Generator - Selenium UI tests', function () {
  this.timeout(90000);
  let driver;

  before(async function () {
    driver = await startBrowser();
  });

  after(async function () {
    if (driver) await driver.quit();
  });

  // Keep a screenshot of every failed test as evidence.
  afterEach(async function () {
    if (this.currentTest.state === 'failed' && driver) {
      await screenshot(driver, 'FAILED ' + this.currentTest.title);
    }
  });

  describe('1. Landing page', function () {
    it('TC-01: opens the home page with the correct title', async function () {
      await open(driver, '/');
      assert.strictEqual(await driver.getTitle(), 'Hostel Bill Generator');
    });

    it('TC-02: the "Log in" link takes the user to the login page', async function () {
      await click(driver, By.css('a[href="/login.html"]'));
      await driver.wait(until.urlContains('/login.html'), WAIT_MS);
      assert.ok(await find(driver, By.id('loginForm')));
    });
  });

  describe('2. Login', function () {
    it('TC-03: rejects a wrong password and shows an error message', async function () {
      await open(driver, '/login.html');
      await type(driver, By.id('email'), USERS.admin.email);
      await type(driver, By.id('password'), 'WrongPassword1');
      await click(driver, By.css('#loginForm button[type="submit"]'));
      const msg = await find(driver, By.css('#msg.err'));
      assert.ok((await msg.getText()).length > 0, 'an error message should be shown');
      assert.ok((await driver.getCurrentUrl()).includes('/login.html'), 'user should stay on the login page');
      await screenshot(driver, 'TC-03 wrong password');
    });

    it('TC-04: logs in an admin and opens the dashboard', async function () {
      await login(driver, USERS.admin);
      assert.strictEqual(await (await find(driver, By.id('whoRole'))).getText(), 'Admin');
      assert.strictEqual(await (await find(driver, By.id('pageTitle'))).getText(), 'Overview');
      await screenshot(driver, 'TC-04 admin dashboard');
    });
  });

  describe('3. Navigation', function () {
    it('TC-05: the admin sidebar shows the admin-only "User accounts" menu', async function () {
      const labels = await Promise.all((await driver.findElements(By.css('#nav a span'))).map((s) => s.getText()));
      assert.ok(labels.includes('Students'), 'Students menu missing');
      assert.ok(labels.includes('User accounts'), 'User accounts menu missing');
    });

    it('TC-06: clicking "Students" opens the Students page', async function () {
      await click(driver, By.css('#nav a[data-v="students"]'));
      await driver.wait(until.elementTextIs(await find(driver, By.id('pageTitle')), 'Students'), WAIT_MS);
      assert.ok(await find(driver, By.id('sSearch')));
    });
  });

  describe('4. Students: add, search and delete', function () {
    const usn = 'SEL' + Date.now().toString().slice(-6); // unique on every run
    const name = 'Selenium Test Student';

    it('TC-07: shows a validation error when the name is empty', async function () {
      await type(driver, By.id('sUsn'), usn);
      await click(driver, By.id('sSave'));
      assert.match(await waitForToast(driver, /required/), /Name and USN are required/);
    });

    it('TC-08: adds a new student', async function () {
      await type(driver, By.id('sName'), name);
      await type(driver, By.id('sUsn'), usn);
      await type(driver, By.id('sPhone'), '9876543210');
      const oldPage = await find(driver, By.id('sSearch'));
      await click(driver, By.id('sSave'));
      assert.match(await waitForToast(driver, /added/), /Student added/);
      await driver.wait(until.stalenessOf(oldPage), WAIT_MS); // the list reloads with the new student
    });

    it('TC-09: finds the new student with the search box', async function () {
      await type(driver, By.id('sSearch'), usn);
      const rows = await driver.findElements(By.css('#sTable tbody tr'));
      assert.strictEqual(rows.length, 1, 'exactly one matching row expected');
      assert.ok((await rows[0].getText()).includes(name));
      await screenshot(driver, 'TC-09 student found');
    });

    it('TC-10: deletes the student after accepting the confirm dialog', async function () {
      await waitForNoToasts(driver); // earlier pop-up messages can cover the Delete button
      const oldPage = await find(driver, By.id('sSearch'));
      await click(driver, By.css('#sTable [data-del]'));
      await driver.wait(until.alertIsPresent(), WAIT_MS);
      const alert = await driver.switchTo().alert();
      assert.strictEqual(await alert.getText(), 'Delete this student?');
      await alert.accept();
      await waitForToast(driver, /Student deleted/);
      await driver.wait(until.stalenessOf(oldPage), WAIT_MS);
      await type(driver, By.id('sSearch'), usn);
      const empty = await find(driver, By.css('#sTable .empty'));
      assert.strictEqual(await empty.getText(), 'No students found.');
    });
  });

  describe('5. Logout and access control', function () {
    it('TC-11: logs out and returns to the login page', async function () {
      await logout(driver);
      assert.ok(await find(driver, By.id('loginForm')));
    });

    it('TC-12: a logged-out user cannot open the dashboard', async function () {
      await open(driver, '/app.html');
      await driver.wait(until.urlContains('/login.html'), WAIT_MS);
    });

    it('TC-13: a student sees only their own menu', async function () {
      await login(driver, USERS.student);
      const labels = await Promise.all((await driver.findElements(By.css('#nav a span'))).map((s) => s.getText()));
      assert.deepStrictEqual(labels, ['Dashboard', 'My bills', 'My payments']);
      await screenshot(driver, 'TC-13 student menu');
    });

    it('TC-14: a student typing an admin page address is sent back to the dashboard', async function () {
      // Same as typing #users at the end of the address bar.
      await driver.executeScript("window.location.hash = 'users';");
      await driver.sleep(1000);
      assert.strictEqual(await (await find(driver, By.id('pageTitle'))).getText(), 'Overview');
      assert.strictEqual((await driver.findElements(By.id('uAdd'))).length, 0, 'the Users form must not appear');
      await screenshot(driver, 'TC-14 student blocked from users page');
    });
  });
});
