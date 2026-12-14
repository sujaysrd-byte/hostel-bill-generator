<div align="center">

# Hostel Bill Generator

**A full-stack web application that turns room rent, mess attendance, shared utility bills and fines into accurate monthly hostel bills, then tracks every payment, receipt and overdue due.**

[Live demo](#live-demo) · [Features](#features) · [Tech stack](#tech-stack) · [Run locally](#run-locally) · [Testing with Selenium](#testing-with-selenium) · [Deployment](#deployment)

![Node.js](https://img.shields.io/badge/Node.js-339933?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-000000?logo=express&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-4479A1?logo=mysql&logoColor=white)
![Selenium](https://img.shields.io/badge/Selenium-43B02A?logo=selenium&logoColor=white)
![Vercel](https://img.shields.io/badge/Vercel-000000?logo=vercel&logoColor=white)

</div>

---

## About

Built as the course project for **Web Technology (26ECS204)** at **KLE Technological University, Hubballi**, by **Sujay R Dhang** (B.E. Computer Science & Engineering).

Hostel billing is repetitive, error-prone arithmetic: mess charges depend on the days each student actually ate, electricity and water bills must be split fairly between roommates, and partial payments are tracked on paper. This system does all of it in one place, with a separate workspace for each role.

| | |
|---|---|
| **42** REST API routes | **12** MySQL tables |
| **4** roles with their own access | **0** front-end frameworks: plain HTML, CSS and JavaScript |

## Live demo

**https://hostel-bill-generator.vercel.app**

The live deployment passes all 14 Selenium UI tests.

Demo accounts (all use the password `Password@123`). These are sample accounts with sample data, for demonstration only:

| Role | Email |
|---|---|
| Admin | `admin@hostel.test` |
| Warden | `warden@hostel.test` |
| Accountant | `accounts@hostel.test` |
| Student | `student1@hostel.test` … `student8@hostel.test` |

## Screenshots

| Admin dashboard | Student view |
|---|---|
| ![Admin dashboard](docs/screenshots/admin-dashboard.png) | ![Student dashboard](docs/screenshots/student-dashboard.png) |

*Captured automatically by the Selenium test suite.*

## Features

- **Automatic bill generation**: choose a month and every active resident gets a Draft bill: room rent, mess days × daily rate, a fair share of the room's electricity and water, maintenance and fines, with a due date.
- **Review and finalise**: correct any line before finalising; every correction is recorded in an audit trail with the old value, the new value and who changed it.
- **Payments and receipts**: cash, UPI, card, bank transfer or cheque. Over-payments are rejected; each payment gets a receipt number and sets the bill to Partial or Paid.
- **Pending dues**: every unpaid or partly paid bill with days overdue, and a confirm-payment dialog right in the list.
- **Reports**: monthly collection, defaulters and a bill archive, all exportable to CSV.
- **Students, rooms and blocks**: room capacity checks, residents assigned to rooms, student self-registration.
- **Mess attendance, room charges and fines**: recorded month by month.
- **Dashboard**: billed vs collected, monthly chart, bill status breakdown and recent bills.
- **Print-ready bills and receipts**: clean print styles, saved as PDF from the browser.

### Roles and permissions

Permissions are enforced on the server for every route, not just hidden in the menu.

| Capability | Admin | Warden | Accountant | Student |
|---|:-:|:-:|:-:|:-:|
| Manage blocks, rooms and rates | ✓ | | | |
| Add and edit students | ✓ | ✓ | | |
| Attendance, room charges and fines | ✓ | ✓ | | |
| Generate, correct and finalise bills | ✓ | ✓ | | |
| Record payments | ✓ | | ✓ | |
| Pending dues and reports | ✓ | ✓ | ✓ | |
| View bills and receipts | ✓ | ✓ | ✓ | Own only |
| Manage user accounts | ✓ | | | |

## Tech stack

| Layer | Technology |
|---|---|
| Client | HTML5, CSS3 (custom properties, Grid, Flexbox, container queries), vanilla JavaScript with `fetch()` |
| Server | Node.js, Express 4, body-parser |
| Database | MySQL (via `mysql2`); any MySQL-compatible host such as TiDB Cloud works in production |
| Testing | Selenium WebDriver 4, Mocha, Mochawesome HTML reports |
| Hosting | Vercel (Express runs as a Vercel Function; `public/` is served from the CDN) |

### Architecture

```
Browser (HTML / CSS / JS)  ──JSON over HTTP──▶  Express (42 routes, sessions, role checks)  ──SQL──▶  MySQL (12 tables)
```

The browser never talks to the database directly. Every request goes through the server, which first checks who is asking.

### Security

- **Passwords** are never stored. Each is hashed with PBKDF2-SHA256 (10,000 iterations) and a random 16-byte salt.
- **Sessions** use random tokens stored in a `sessions` table with an expiry, sent as an `HttpOnly` cookie.
- **Authorisation** is checked on the server for every protected route; students are filtered to their own records.
- **SQL injection**: every user value is escaped by the MySQL driver and numeric ids are parsed as integers.
- **XSS**: all data is escaped before it is written into the page.
- **Secrets**: database credentials come from environment variables and are never committed.

## Project structure

```
hostel-bill-generator/
├── app.js               # Express app: all 42 API routes
├── db.js                # Database settings, read from environment variables
├── createdatabase.js    # Setup step 1: creates the database
├── createtables.js      # Setup step 2: creates the 12 tables
├── insertdata.js        # Setup step 3: demo users, rooms, students and bills
├── public/              # Website: landing page, login, dashboard, bills, CSS, JS, images
├── tests/selenium/      # Selenium UI test suite and demo guide
└── portfolio/           # Course portfolio pages (Google Sites embeds)
```

## Run locally

**Requirements:** Node.js 20 or newer, a MySQL server (WAMP, XAMPP or MySQL Community), and Google Chrome for the tests.

```bash
git clone https://github.com/sujaysrd-byte/hostel-bill-generator.git
cd hostel-bill-generator
npm install
cp .env.example .env      # then put your MySQL password in DB_PASSWORD
npm run setup             # creates the database, the 12 tables and demo data
npm start                 # http://localhost:3000
```

### Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `DB_HOST` | `127.0.0.1` | MySQL host |
| `DB_PORT` | `3306` | MySQL port |
| `DB_USER` | `root` | MySQL user |
| `DB_PASSWORD` | *(empty)* | MySQL password |
| `DB_NAME` | `hostelbill` | Database name |
| `DB_SSL` | *(off)* | Set to `true` for cloud databases that require TLS |
| `PORT` | `3000` | Local server port |

## Testing with Selenium

The `tests/selenium` suite drives a real Chrome browser through the application: **14 automated test cases** covering the landing page, login (valid and invalid), role-based menus, adding, searching and deleting a student (including the browser confirm dialog), logout, and access control for students.

Start the app (`npm start`), then in a second terminal:

| Command | What it does |
|---|---|
| `npm run test:ui` | Runs all tests in a visible Chrome window |
| `npm run test:demo` | Same, but slowed down with each element highlighted, for presentations |
| `npm run test:report` | Runs headless and writes an HTML report to `tests/selenium/report/selenium-report.html` |

Run against any other address, for example the live site, with `BASE_URL`:

```powershell
$env:BASE_URL = "https://hostel-bill-generator.vercel.app"; npm run test:report
```

ChromeDriver is downloaded automatically by Selenium Manager; no manual driver setup is needed. See [tests/selenium/DEMO-GUIDE.md](tests/selenium/DEMO-GUIDE.md) for a step-by-step demonstration script.

## Deployment

Production runs on **Vercel** with a **TiDB Cloud Starter** database (free, MySQL-compatible, TLS). `app.js` exports the Express app, which Vercel runs as a function; `public/` is served from Vercel's CDN.

1. Create a free TiDB Cloud Starter resource, open **Connect**, click **Generate Password** and copy the `mysql://` link.
2. Run `npm run db:connect` and paste the link. The helper writes the `DB_*` settings to `.env`, stores the same values as Production environment variables in the linked Vercel project, and runs `npm run setup` to create the tables and demo data.
3. Deploy with `vercel deploy --prod`.
4. Verify the live site with the Selenium suite: `$env:BASE_URL = "https://hostel-bill-generator.vercel.app"; npm run test:report`.

## Author

**Sujay R Dhang**, B.E. Computer Science & Engineering, KLE Technological University, Hubballi
Course: Web Technology (26ECS204) · Faculty: Ms. Sweta Patil & Ms. Neha P

## License

[MIT](LICENSE)
