// Overview bento for every role: KPI strip, billing chart, calendar, summary, cost donut, recent bills.
// Relies on helpers from app.js (api, h, ME, NAV, main, isRole, setTitle, badge, monthLabel) at call time.
// Every value from the server goes through h() or a number formatter before it reaches the markup.

var ICONS = {
    dashboard: '<path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2h-4v-7H9v7H5a2 2 0 0 1-2-2z"/>',
    students: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    rooms: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M12 6h.01M16 6h.01M8 10h.01M12 10h.01M16 10h.01M8 14h.01M12 14h.01M16 14h.01"/>',
    rates: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
    attendance: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M9 16l2 2 4-4"/>',
    charges: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
    fines: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/>',
    bills: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    payments: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
    dues: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    reports: '<path d="M3 3v18h18"/><path d="M18 17V9M13 17V5M8 17v-3"/>',
    users: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    sparkle: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    arrow: '<path d="M7 17 17 7M8 7h9v9"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    close: '<path d="M18 6 6 18M6 6l12 12"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>'
};
function icon(name) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[name] || ICONS.dashboard) + '</svg>'; }

function inr(n) { return '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN'); }
function short(n, noSign) {
    n = Number(n) || 0;
    var s = n >= 1e7 ? (n / 1e7).toFixed(1) + 'Cr' : n >= 1e5 ? (n / 1e5).toFixed(1) + 'L' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(Math.round(n));
    return (noSign ? '' : '₹') + s.replace('.0', '');
}
function statOf(stats, label) {
    for(var i = 0; i < stats.length; i++) if(stats[i].label == label) return Number(stats[i].value) || 0;
    return 0;
}
function pct(a, b) { return b > 0 ? Math.round(a / b * 100) : 0; }
function fillInto(id, html) { var el = $(id); el.replaceChildren(); el.insertAdjacentHTML('beforeend', html); }

// Chart scale: round the top of the axis up to a tidy number.
function niceMax(max) {
    if(max <= 0) return 4000;
    var raw = max / 4, p = Math.pow(10, Math.floor(Math.log10(raw))), steps = [1, 2, 2.5, 5, 10];
    for(var i = 0; i < steps.length; i++) if(steps[i] * p >= raw) return steps[i] * p * 4;
    return 40 * p;
}

// Always show a full 12-month window ending this month (or the latest bill month), zero-filled.
function fillYear(monthly) {
    var byMonth = {}, now = new Date(), end = now.getFullYear() + '-' + ('0' + (now.getMonth() + 1)).slice(-2);
    monthly.forEach(function(m) { byMonth[m.bill_month] = m; if(m.bill_month > end) end = m.bill_month; });
    var y = Number(end.slice(0, 4)), mo = Number(end.slice(5, 7)), out = [];
    for(var i = 11; i >= 0; i--) {
        var d = new Date(y, mo - 1 - i, 1), key = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2);
        out.push(byMonth[key] || {bill_month: key, billed: 0, collected: 0});
    }
    return out;
}

function chartHtml(monthly, key) {
    if(!monthly.length) return '<div class="rev-empty">No finalised bills yet. Once bills are generated and finalised, monthly totals appear here.</div>';
    var vals = monthly.map(function(m) { return Number(m[key]) || 0; });
    var top = niceMax(Math.max.apply(null, vals));
    var y = [4, 3, 2, 1, 0].map(function(i) { return '<span>' + short(top * i / 4, true) + '</span>'; }).join('');
    var last = vals.length - 1;
    while(last > 0 && !vals[last]) last--;
    var change = last > 0 && vals[last - 1] > 0 ? Math.round((vals[last] - vals[last - 1]) / vals[last - 1] * 100) : null;
    var cols = monthly.map(function(m, i) {
        var hi = i == last, height = vals[i] > 0 ? Math.max(4, Math.round(vals[i] / top * 100)) : 0;
        var tag = hi && change !== null ? '<span class="rev-tag">' + (change >= 0 ? '▲ +' : '▼ ') + change + '%</span>' : '';
        return '<div class="rev-col' + (hi ? ' is-hi' : '') + '"><div class="rev-track"><div class="rev-bar' + (hi ? ' hi' : '') + (vals[i] > 0 ? '' : ' nil') + '" style="height:' + height + '%;animation-delay:' + (150 + i * 45) + 'ms">' +
            '<span class="rev-tip">' + inr(vals[i]) + '</span>' + tag + (hi ? '<span class="rev-val">' + short(vals[i]) + '</span>' : '') + '</div></div>' +
            '<div class="rev-x">' + h(monthLabel(m.bill_month).slice(0, 3)) + '</div></div>';
    }).join('');
    return '<div class="rev-chart"><div class="rev-y">' + y + '</div><div class="rev-cols">' + cols + '</div></div>';
}

// Swaps Billed and Collected: the liquid moves from its old level to the new one.
function pourChart(monthly, series) {
    var levels = Array.prototype.map.call(main.querySelectorAll('.rev-bar'), function(b) { return b.style.height; });
    fillInto('revChart', chartHtml(monthly, series));
    Array.prototype.forEach.call(main.querySelectorAll('.rev-bar'), function(bar, i) {
        var level = bar.style.height;
        bar.style.animation = 'none';
        bar.style.height = levels[i] || '0%';
        void bar.offsetHeight; // let the browser see the old level first
        bar.style.height = level;
    });
}

function revenueHead(monthly, key) {
    var total = monthly.reduce(function(s, m) { return s + (Number(m[key]) || 0); }, 0);
    var billed = monthly.reduce(function(s, m) { return s + (Number(m.billed) || 0); }, 0);
    var collected = monthly.reduce(function(s, m) { return s + (Number(m.collected) || 0); }, 0);
    var rate = pct(collected, billed);
    return '<strong>' + inr(total) + '</strong><span class="pill' + (rate >= 80 ? '' : ' down') + '">' + rate + '% collected</span>' +
        '<span class="sub">of ' + inr(billed) + ' billed' + ' · last 12 months' + '</span>';
}

function calendarHtml(offset, dueDays) {
    var now = new Date(), base = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    var year = base.getFullYear(), month = base.getMonth();
    var lead = (base.getDay() + 6) % 7, days = new Date(year, month + 1, 0).getDate();
    var cells = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(function(d) { return '<div class="dow">' + d + '</div>'; }).join('');
    for(var i = 0; i < lead; i++) cells += '<div class="d x" aria-hidden="true"></div>';
    for(var d = 1; d <= days; d++) {
        var key = year + '-' + ('0' + (month + 1)).slice(-2) + '-' + ('0' + d).slice(-2);
        var isToday = offset == 0 && d == now.getDate();
        cells += '<div class="d' + (isToday ? ' today' : '') + (dueDays[key] ? ' due' : '') + '"' + (dueDays[key] ? ' title="Bill due"' : '') + '>' + d + '</div>';
    }
    var tail = (7 - (lead + days) % 7) % 7;
    for(var j = 0; j < tail; j++) cells += '<div class="d x" aria-hidden="true"></div>';
    var label = base.toLocaleDateString('en-IN', {month: 'long', year: 'numeric'});
    return '<div class="cal-head"><button class="iconbtn" type="button" data-cal="-1" aria-label="Previous month">' + icon('left') + '</button><strong>' + h(label) + '</strong>' +
        '<button class="iconbtn" type="button" data-cal="1" aria-label="Next month">' + icon('right') + '</button></div><div class="cal">' + cells + '</div>';
}

var DONUT = [['rent', 'Room rent', '#f2691f'], ['mess', 'Mess charges', '#2f9e62'], ['utilities', 'Electricity & water', '#f3b33d'], ['upkeep', 'Maintenance & other', '#3f86c9'], ['fines', 'Fines', '#8d73d6']];
function donutHtml(br) {
    var parts = DONUT.map(function(c) { return {label: c[1], color: c[2], value: Number(br[c[0]]) || 0}; });
    var total = parts.reduce(function(s, p) { return s + p.value; }, 0);
    // Exact proportional ring: a conic gradient, with a thin clear gap between segments.
    var stops = [], at = 0, GAP = 0.8;
    parts.forEach(function(p) {
        if(!p.value) return;
        var share = p.value / total * 100, endAt = at + share;
        stops.push(p.color + ' ' + at.toFixed(2) + '% ' + Math.max(at, endAt - GAP).toFixed(2) + '%', 'transparent ' + Math.max(at, endAt - GAP).toFixed(2) + '% ' + endAt.toFixed(2) + '%');
        at = endAt;
    });
    var ring = total > 0 ? 'conic-gradient(' + stops.join(',') + ')' : 'rgba(96,62,32,.12)';
    var legend = parts.map(function(p) { return '<li><i style="background:' + p.color + '"></i>' + p.label + '<b>' + pct(p.value, total) + '%</b></li>'; }).join('');
    var ranked = parts.slice().sort(function(a, b) { return b.value - a.value; });
    var note = total > 0 ? 'Most of the billing comes from ' + ranked[0].label.toLowerCase() + ' and ' + ranked[1].label.toLowerCase() + '. Fines make up ' + pct(Number(br.fines) || 0, total) + '% of the total.' : 'The breakdown appears once bills are finalised.';
    return '<div class="donut-wrap"><div class="donut"><div class="ring" style="background:' + ring + '" aria-hidden="true"></div><div class="donut-mid"><strong>' + short(total) + '</strong><span>Total billed</span></div></div>' +
        '<ul class="lgd">' + legend + '</ul></div><div class="insight">' + icon('info') + '<span>' + note + '</span></div>';
}

function dueText(b) {
    if(String(b.status) == 'Paid') return 'Settled';
    if(!b.due_date) return 'No due date';
    var due = new Date(String(b.due_date).slice(0, 10) + 'T00:00:00'), now = new Date();
    now.setHours(0, 0, 0, 0);
    var days = Math.round((due - now) / 864e5);
    if(isNaN(days)) return '';
    if(days < 0) return Math.abs(days) + ' day' + (days == -1 ? '' : 's') + ' late';
    if(days == 0) return 'Due today';
    return 'Due in ' + days + ' day' + (days == 1 ? '' : 's');
}

function invoicesHtml(recent, billed, collected) {
    var score = pct(collected, billed);
    var rows = recent.length ? recent.map(function(b) {
        return '<li><span class="when">' + h(monthLabel(b.bill_month)) + '<small>' + h(dueText(b)) + '</small></span>' + badge(b) +
            '<span class="name">' + h(b.name) + '</span><span class="amt">' + inr(b.total_amount) + '</span></li>';
    }).join('') : '<li><span class="when">No bills yet<small>Finalised bills show here</small></span></li>';
    return '<div class="score">Collection score<span class="meter" aria-hidden="true"><i style="width:' + score + '%"></i></span><strong>' + score + '</strong></div><ul class="inv">' + rows + '</ul>';
}

function summaryHtml(stats) {
    var tiles, text;
    if(isRole('student')) {
        var due = statOf(stats, 'Amount due'), late = statOf(stats, 'Overdue bills');
        text = 'You have ' + statOf(stats, 'Bills issued') + ' bills issued. ' + inr(statOf(stats, 'Paid')) + ' paid of ' + inr(statOf(stats, 'Total billed')) + ' billed' +
            (due > 0 ? ', with ' + inr(due) + ' still due.' : ', and nothing is due right now.') + (late > 0 ? ' Please clear the overdue bill first.' : '');
        tiles = [['Bills issued', statOf(stats, 'Bills issued'), 'Total', 'blue'], ['Overdue bills', late, late > 0 ? 'Pay now' : 'Clear', late > 0 ? 'red' : '']];
    } else {
        var od = statOf(stats, 'Overdue bills'), drafts = statOf(stats, 'Draft bills'), billed = statOf(stats, 'Total billed'), got = statOf(stats, 'Collected');
        text = statOf(stats, 'Active students') + ' active students across ' + statOf(stats, 'Beds in hostel') + ' beds. ' + inr(got) + ' collected of ' + inr(billed) + ' billed (' + pct(got, billed) + '%). ' +
            (od > 0 ? od + ' overdue bill' + (od == 1 ? ' needs' : 's need') + ' follow-up.' : 'No bills are overdue.');
        tiles = [['Overdue bills', od, od > 0 ? 'Follow up' : 'Clear', od > 0 ? 'red' : ''], ['Draft bills', drafts, drafts > 0 ? 'To finalise' : 'None', drafts > 0 ? 'orange' : '']];
    }
    var quick = NAV[ME.role_key].slice(1, 4).map(function(n) { return '<a href="#' + n[0] + '">' + icon(n[0]) + n[1] + '</a>'; }).join('');
    return '<p class="sum-text">' + h(text) + '</p><div class="tiles">' + tiles.map(function(t) {
        return '<div class="tile"><span>' + t[0] + '</span><div><strong>' + h(t[1]) + '</strong><span class="tag ' + t[3] + '">' + t[2] + '</span></div></div>';
    }).join('') + '</div><div class="quick">' + quick + '</div>';
}

var ROUTINE = [['Attendance', 'Mark mess attendance every day.'], ['Room charges', 'Enter electricity, water and other charges at month end.'], ['Fines', 'Add any fines for the month.'], ['Generate', 'Generate bills, preview and correct, then finalise.'], ['Collect', 'The admin records payments and issues receipts.']];

function dashboardHtml(d) {
    var stats = d.stats || [], monthly = fillYear(d.monthly || []), recent = d.recent || [];
    var shownElsewhere = {'Pending': 1, 'Overdue bills': 1, 'Draft bills': 1};
    var billed = monthly.reduce(function(s, m) { return s + (Number(m.billed) || 0); }, 0);
    var collected = monthly.reduce(function(s, m) { return s + (Number(m.collected) || 0); }, 0);
    var focus = isRole('student') ? ['Amount due', statOf(stats, 'Amount due')] : ['Pending collection', statOf(stats, 'Pending')];
    var cards = '<div class="cards kpi">' + stats.filter(function(s) { return !shownElsewhere[s.label]; }).map(function(s) {
        return '<div class="stat ' + h(s.tone) + '"><span>' + h(s.label) + '</span><strong>' + (s.money ? inr(s.value) : h(s.value)) + '</strong></div>';
    }).join('') + '</div>';
    return cards + '<div class="bento">' +
        '<section class="panel span-8"><div class="ph"><h2>' + (isRole('student') ? 'My billing' : 'Billing') + '</h2><div class="seg"><button type="button" class="on" data-series="billed">Billed</button><button type="button" data-series="collected">Collected</button></div></div>' +
            '<div class="big" id="revHead">' + revenueHead(monthly, 'billed') + '</div><div id="revChart">' + chartHtml(monthly, 'billed') + '</div></section>' +
        '<section class="panel span-4 cal-card"><div id="calBox">' + calendarHtml(0, d.dueDays) + '</div>' +
            '<div class="cal-foot"><span class="ico">' + icon('chart') + '</span><div><strong>' + inr(focus[1]) + '</strong><small>' + focus[0] + '</small></div>' +
            '<span class="pill ' + (focus[1] > 0 ? 'orange' : '') + '" style="margin-left:auto">' + (focus[1] > 0 ? 'Open' : 'Clear') + '</span></div></section>' +
        '<section class="panel span-4 sum-card"><div class="ph"><h2 class="sum-title">' + icon('sparkle') + 'At a glance</h2></div>' + summaryHtml(stats) + '</section>' +
        '<section class="panel span-4 donut-card"><div class="ph"><h2>Where it goes</h2><span class="chip">All bills</span></div>' + donutHtml(d.breakdown || {}) + '</section>' +
        '<section class="panel span-4 inv-card"><div class="ph"><h2>Recent bills</h2><a class="iconbtn" href="#bills" aria-label="Open bills">' + icon('plus') + '</a></div>' +
            invoicesHtml(recent, billed, collected) + '<a class="more" href="#bills">View all bills ' + icon('arrow') + '</a></section>' +
        (isRole('admin', 'warden') ? '<section class="panel span-12"><div class="ph"><h2>Monthly routine</h2></div><ol class="steps">' +
            ROUTINE.map(function(r) { return '<li><strong>' + r[0] + '</strong>' + r[1] + '</li>'; }).join('') + '</ol></section>' : '') +
        '</div>';
}

var FOOT = {
    student: ['Pay on time', 'Bills are due by the date shown. Open My bills to see each charge and print a receipt.']
};
function setFoot() {
    var f = FOOT[ME.role_key], el = document.querySelector('.sidebar .foot');
    if(!f || !el) return;
    el.replaceChildren();
    var b = document.createElement('b'); b.textContent = f[0];
    el.append(b, f[1]);
}

function renderDashboard() {
    setTitle('Overview');
    setFoot();
    return api('GET', '/api/dashboard').then(function(d) {
        var monthly = fillYear(d.monthly || []), calOffset = 0;
        d.dueDays = {};
        (d.recent || []).forEach(function(b) { if(b.due_date && b.status != 'Paid') d.dueDays[String(b.due_date).slice(0, 10)] = 1; });
        main.replaceChildren();
        main.insertAdjacentHTML('beforeend', dashboardHtml(d));
        main.onclick = function(e) {
            var seg = e.target.closest('[data-series]');
            if(seg) {
                var series = seg.getAttribute('data-series');
                Array.prototype.forEach.call(main.querySelectorAll('[data-series]'), function(b) { b.classList.toggle('on', b === seg); });
                fillInto('revHead', revenueHead(monthly, series));
                pourChart(monthly, series);
                return;
            }
            var cal = e.target.closest('[data-cal]');
            if(cal) {
                var turn = cal.getAttribute('data-cal');
                calOffset += Number(turn);
                fillInto('calBox', calendarHtml(calOffset, d.dueDays));
                $('calBox').style.setProperty('--turn', turn); // the month slides in from that side
                main.querySelector('[data-cal="' + turn + '"]').focus();
            }
        };
    });
}
