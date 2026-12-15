# Selenium demonstration guide

A script for presenting the automated UI tests of the Hostel Bill Generator in about 5 minutes.

## 1. What to say first: what Selenium is

- **Selenium WebDriver** is a tool that controls a real web browser from code. It clicks buttons, types into fields and reads what appears on the page, exactly as a user would.
- We use it for **automated UI (end-to-end) testing**: instead of checking every screen by hand after each change, a script checks them in seconds and reports pass or fail.
- Our stack: **selenium-webdriver** (JavaScript) controls **Chrome**; **Mocha** organises the tests and prints the results; **Mochawesome** turns them into an HTML report.
- **ChromeDriver** is the bridge between Selenium and Chrome. Selenium Manager downloads the right version automatically.

## 2. Before the demo (2 minutes, do this before you are called)

1. Make sure you are connected to the internet (the MongoDB database is online) and open two PowerShell windows in the project folder.
2. Window 1: start the app.
   ```powershell
   npm start
   ```
3. Window 2: run the suite once to warm up Chrome.
   ```powershell
   npm run test:report
   ```
   You should see **14 passing**.

## 3. The live demo

**Step 1: show the code (1 minute).** Open `tests/selenium/hostel.test.js` and point out:

| Selenium concept | Where it appears |
|---|---|
| Starting a browser | `startBrowser()` in `helpers.js` (`new Builder().forBrowser('chrome')`) |
| Opening a page | `driver.get(url)` |
| Finding elements (locators) | `By.id('email')`, `By.css('#nav a[data-v="students"]')` |
| Typing and clicking | `sendKeys(...)`, `click()` |
| Explicit waits | `driver.wait(until.urlContains('/app.html'))` (waits for the page instead of a fixed sleep) |
| Handling a browser dialog | TC-10: `switchTo().alert()` then `accept()` |
| Assertions | `assert.strictEqual(...)`: the test fails if the page shows the wrong thing |
| Screenshots | `driver.takeScreenshot()`, saved in `tests/selenium/screenshots/` |

**Step 2: run it in slow motion (1 minute).**
```powershell
npm run test:demo
```
Chrome opens and runs through the website by itself. Each field and button gets an orange outline just before Selenium uses it, so the audience can follow. Narrate as it runs:

| Test | What the audience sees |
|---|---|
| TC-01, TC-02 | The landing page opens and the Log in link is followed |
| TC-03 | A wrong password is typed; the error message appears |
| TC-04 | Admin logs in and the dashboard loads |
| TC-05, TC-06 | The admin menu is checked; Students opens |
| TC-07 | Save with an empty name; the "Please check this" pop-up appears and Selenium presses OK |
| TC-08, TC-09 | A new student is added (green "Done" pop-up), then found with the search box |
| TC-10 | Delete is clicked; Selenium accepts the confirm dialog; the student is gone |
| TC-11, TC-12 | Logout; opening the dashboard without logging in is refused |
| TC-13, TC-14 | A student logs in, sees only 3 menu items, and cannot open the admin Users page |

**Step 3: show the report (1 minute).**
```powershell
npm run test:report
```
```powershell
start tests\selenium\report\selenium-report.html
```
The report shows each test, its duration, and the pass/fail chart.

**Step 4 (optional): show a failure.** Change one expected value, for example `'Overview'` to `'Home'` in TC-04, run `npm run test:ui`, and show the red failure and the screenshot saved in `tests/selenium/screenshots/`. Change it back afterwards.

**Step 5 (optional): test the live website.** The same tests run against the deployed site:
```powershell
$env:BASE_URL = "https://hostel-bill-generator.vercel.app"; npm run test:report
```

## 4. Likely viva questions

- **Why explicit waits instead of `sleep`?** The page loads data from the server at different speeds. `driver.wait(until...)` continues as soon as the condition is true and fails with a clear message if it never becomes true.
- **What is a locator?** How Selenium finds an element: by `id`, CSS selector, XPath, name or link text. We prefer `id` because it is unique and stable.
- **Does the test leave junk data?** No. TC-08 adds a student with a unique USN and TC-10 deletes it again.
- **Headless mode?** `test:report` runs Chrome without a window (`--headless=new`), which is how tests run on servers and in CI.
- **Selenium vs manual testing?** Selenium repeats the same checks exactly, every time, in seconds; manual testing is slower and easy to skip after a small change.

## 5. If something goes wrong

| Problem | Fix |
|---|---|
| `ECONNREFUSED` / all tests fail at once | The app is not running. Start it with `npm start`, and check your internet connection, because the MongoDB database is online. |
| `SessionNotCreatedError` | Chrome updated mid-way. Run the command again; Selenium Manager fetches the matching driver. |
| Login tests fail | Demo data missing. Run `npm run setup` once. |
| Port 3000 busy | Start the app with another port and point the tests at it: `$env:BASE_URL = "http://localhost:3001"`. |
