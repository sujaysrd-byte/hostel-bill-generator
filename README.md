<div align="center">

# Hostel Bill Generator

**A full-stack web application that turns room rent, mess attendance, shared utility bills and fines into accurate monthly hostel bills, then tracks every payment, receipt and overdue due.**

[Live demo](#live-demo) · [Features](#features) · [Tech stack](#tech-stack) · [Run locally](#run-locally) · [Testing with Selenium](#testing-with-selenium) · [Deployment](#deployment)

![Node.js](https://img.shields.io/badge/Node.js-339933?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-000000?logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-47A248?logo=mongodb&logoColor=white)
![Selenium](https://img.shields.io/badge/Selenium-43B02A?logo=selenium&logoColor=white)
![Vercel](https://img.shields.io/badge/Vercel-000000?logo=vercel&logoColor=white)

</div>

---

## About

Built as the course project for **Web Technology (26ECS204)** at **KLE Technological University, Hubballi**, by **Sujay R Dhang** (B.E. Computer Science & Engineering).

Hostel billing is repetitive, error-prone arithmetic: mess charges depend on the days each student actually ate, electricity and water bills must be split fairly between roommates, and partial payments are tracked on paper. This system does all of it in one place, with a separate workspace for each role.

| | |
|---|---|
| **42** REST API routes | **12** MongoDB collections |
| **3** roles with their own access | **0** front-end frameworks: plain HTML, CSS and JavaScript |

## Live demo

**https://hostel-bill-generator.vercel.app**

The live deployment passes all 14 Selenium UI tests.

Demo accounts (all use the password `Password@123`). These are sample accounts with sample data, for demonstration only:

| Role | Email |
|---|---|
| Admin | `admin@hostel.test` |
| Warden | `warden@hostel.test` |
| Student | `student1@hostel.test` … `student8@hostel.test` |

## Screenshots

| Admin dashboard | Student view |
|---|---|
| ![Admin dashboard](docs/screenshots/admin-dashboard.png) | ![Student dashboard](docs/screenshots/student-dashboard.png) |
| ![Login page](docs/screenshots/login.png) | ![Confirming a payment](docs/screenshots/payment.png) |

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
- **Clear pop-up messages**: every action shows an animated message in the centre of the screen. Good news closes by itself; a problem stays until the user presses OK.
- **Print-ready bills and receipts**: clean print styles, saved as PDF from the browser.

### Roles and permissions

Permissions are enforced on the server for every route, not just hidden in the menu.

| Capability | Admin | Warden | Student |
|---|:-:|:-:|:-:|
| Manage blocks, rooms and rates | ✓ | | |
| Add and edit students | ✓ | ✓ | |
| Attendance, room charges and fines | ✓ | ✓ | |
| Generate, correct and finalise bills | ✓ | ✓ | |
| Record payments | ✓ | | |
| Pending dues and reports | ✓ | ✓ | |
| View bills and receipts | ✓ | ✓ | Own only |
| Manage user accounts | ✓ | | |

## Tech stack

| Layer | Technology |
|---|---|
| Client | HTML5, CSS3 (custom properties, Grid, Flexbox, container queries), vanilla JavaScript with `fetch()` |
| Server | Node.js, Express 4, body-parser |
| Database | MongoDB Atlas, through the official `mongodb` driver: unique indexes, schema validation, aggregation pipelines and transactions |
| Testing | Selenium WebDriver 4, Mocha, Mochawesome HTML reports |
| Hosting | Vercel (Express runs as a Vercel Function; `public/` is served from the CDN) |

### Architecture

```
Browser (HTML / CSS / JS)  ──JSON over HTTP──▶  Express (42 routes, sessions, role checks)  ──mongodb driver──▶  MongoDB Atlas (12 collections)
```

The browser never talks to the database directly. Every request goes through the server, which first checks who is asking.

### Security

- **Passwords** are never stored. Each is hashed with PBKDF2-SHA256 (10,000 iterations) and a random 16-byte salt.
- **Sessions** use random tokens stored in a `sessions` collection with an expiry (MongoDB deletes expired ones itself), sent as an `HttpOnly` cookie.
- **Authorisation** is checked on the server for every protected route; students are filtered to their own records.
- **NoSQL injection**: only text and numbers from a request can reach a query, so operators such as `$ne` are never accepted; ids are parsed as integers.
- **Payments** are saved in a transaction: the receipt and the bill's new balance are stored together or not at all.
- **XSS**: all data is escaped before it is written into the page.
- **Secrets**: database credentials come from environment variables and are never committed.

## Project structure

```
hostel-bill-generator/
├── app.js               # Express app: all 42 API routes
├── billing.js           # Bill calculation
├── db.js                # MongoDB connection, transactions and id counters
├── createcollections.js # Setup step 1: 12 collections, unique indexes, validation rules
├── insertdata.js        # Setup step 2: demo users, rooms, students and bills
├── scripts/             # npm run db:connect helper
├── public/              # Website: landing page, login, dashboard, bills, CSS, JS, images
├── tests/selenium/      # Selenium UI test suite and demo guide
└── portfolio/           # Course portfolio pages (Google Sites embeds)
```

## Run locally

**Requirements:** Node.js 22.9 or newer, a free MongoDB Atlas cluster (nothing to install), and Google Chrome for the tests.

```bash
git clone https://github.com/sujaysrd-byte/hostel-bill-generator.git
cd hostel-bill-generator
npm install
npm run db:connect        # paste your Atlas link: saves it, then creates the collections and demo data
npm start                 # http://localhost:3000
```

### Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `MONGODB_URI` | *(required)* | MongoDB connection link, including the database user's password |
| `MONGODB_DB` | `hostelbill` | Database name |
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

See [docs/TEST-REPORT-AND-DEMO.md](docs/TEST-REPORT-AND-DEMO.md) for the latest test results and a demonstration of the MongoDB version.

## Deployment

Production runs on **Vercel** with a free **MongoDB Atlas** cluster (encrypted connection). `app.js` exports the Express app, which Vercel runs as a function; `public/` is served from Vercel's CDN.

1. In [MongoDB Atlas](https://www.mongodb.com/atlas) create a free cluster and a database user. Under **Network Access** allow `0.0.0.0/0`, because Vercel has no fixed address. Then open **Connect > Drivers** and copy the `mongodb+srv://` link.
2. Run `npm run db:connect` and paste the link. The helper checks the connection, writes `MONGODB_URI` to `.env`, stores it as a Production environment variable in the linked Vercel project, and runs `npm run setup` to create the collections and demo data.
3. Deploy with `vercel deploy --prod`.
4. Verify the live site with the Selenium suite: `$env:BASE_URL = "https://hostel-bill-generator.vercel.app"; npm run test:report`.

## Author

**Sujay R Dhang**, B.E. Computer Science & Engineering, KLE Technological University, Hubballi
Course: Web Technology (26ECS204) · Faculty: Ms. Sweta Patil & Ms. Neha P

## License

[MIT](LICENSE)
