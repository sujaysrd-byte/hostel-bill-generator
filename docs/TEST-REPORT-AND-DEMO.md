# MongoDB test report and demonstration guide

Tested on 15 December 2026. Live site: https://hostel-bill-generator.vercel.app

## 1. Test report

| Check | Where it ran | Result |
|---|---|---|
| Records copied from MySQL to MongoDB (11 collections, sessions excluded) | Atlas | All counts match |
| Money totals: billed 1,21,780.02 and paid 69,000.85 | Atlas | Match exactly |
| 280 read responses (admin, warden, 2 students), MySQL version vs MongoDB version | Atlas | 274 identical; 6 differ only in search (see below) |
| The same 280 responses, live site vs local app | Live site | 280 identical |
| Role permissions: admin, warden, student | Live site | All correct |
| 55 checks on writes: bills, payments, over-payment, duplicates, two people saving at once, injection attempts | Separate test database on Atlas, since removed | 55 of 55 passed |
| Selenium UI tests | Local app and live site | 14 of 14 passed on both |
| Message pop-ups: centred, close by themselves, errors stay until OK, Esc key | Browser, desktop and phone size | All correct |
| Independent code review | Server and database files | No serious faults in the MongoDB code; amount limit and HTTPS-only login cookie added |

**Search difference:** search now ignores capital letters (`01FE` finds `01fe`) and treats `%` and `_` as ordinary characters.

## 2. Test it yourself (5 minutes)

**Practise on a separate database first.** The app on your computer and the live site share one real database, and finalised bills and payments cannot be deleted from the website. In PowerShell, in the project folder:

```powershell
$env:MONGODB_DB = "hostelbill_practice"
npm run setup
npm start
```

Open http://localhost:3000. Nothing you do there changes the real data. When you finish, **close that PowerShell window**; a new window uses the real database again.

For the real demonstration, use the live site. All demo accounts use the password `Password@123`.

1. Open the website and log in as `warden@hostel.test`. Open **Students** and search for a name.
2. Open **Bills**, choose **November 2026** and press **Generate bills**. 8 draft bills are created.
3. Press **Generate bills** again. No new bills are created, because a unique index blocks duplicates.
4. Open one draft, correct a value and finalise it. The change log shows the old and new values.
5. Log out, log in as `admin@hostel.test`, open **Pending dues** and record a small payment. A receipt number appears.
6. Try to pay more than the balance. It is refused.
   After each action, point out the pop-up in the centre of the screen: green tick for success, red mark for a problem.
   On the dashboard, switch **Billed** and **Collected**: the liquid in the monthly tubes moves to the new level. On the login page, the **Admin**, **Warden** and **Student** buttons fill in the demo login for you.
7. Log out, log in as `student1@hostel.test`. Only that student's own bills are shown.

## 3. Show that the data is in MongoDB (2 minutes)

1. Log in at https://cloud.mongodb.com and open **Data Explorer** in the left menu.
2. Open your cluster, then the **hostelbill** database. The collections are listed there. Ignore any `sample_...` databases.
3. Open **payments**. Record a payment on the website, then refresh this page: the new document appears.
4. Open **bills** and look at its **Indexes** tab: the unique index on `student_id + bill_month` is there.

Do not show the Database Users page, the connection link or the `.env` file while presenting.

## 4. Show the Selenium tests (3 minutes)

In the project folder, window 1: `npm start`. Window 2: `npm run test:demo`. Chrome then works through the 14 tests by itself.
For the report: `npm run test:report`, then `start tests\selenium\report\selenium-report.html`.
The full script and viva questions are in [tests/selenium/DEMO-GUIDE.md](../tests/selenium/DEMO-GUIDE.md).

## 5. Likely questions about MongoDB

- **What is a cluster?** A group of servers that hold copies of the same data. If one fails, another takes over. Atlas runs it in the cloud.
- **Collection and document?** A collection is like a table; a document is like a row, stored in a JSON-like format called BSON.
- **Why not WAMP any more?** WAMP runs MySQL on one computer. Atlas is online, so the local app and the live website share one database.
- **How do you stop duplicate bills?** A unique index on `student_id` and `bill_month`.
- **How do you join data?** With `$lookup` in an aggregation pipeline.
- **How are payments kept safe?** The receipt and the bill's new balance are saved in one transaction: both or neither.
- **Where is the password?** In environment variables (`.env` here, project settings on Vercel), never in the code.
