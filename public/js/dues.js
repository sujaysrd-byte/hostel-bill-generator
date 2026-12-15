// Pending dues: list bills with a balance, filter to overdue, and confirm a payment for a bill.
// Confirming calls the existing POST /api/payments route, which writes the receipt, adds to paid_amount
// and sets the bill to Paid (or Partial). The dashboard reads the same tables, so it updates on its own.
// Relies on app.js helpers (api, h, money, monthLabel, badge, setTitle, main, isRole, today, fail, $)
// and dashboard.js helpers (icon, inr, fillInto).

var PAY_MODES = ['Cash', 'UPI', 'Card', 'Bank Transfer', 'Cheque'];

function duesStats(list) {
    var overdue = list.filter(function(b) { return Number(b.is_overdue); });
    var sum = function(rows) { return rows.reduce(function(s, b) { return s + Number(b.balance); }, 0); };
    return '<div class="cards kpi">' +
        '<div class="stat"><span>Bills with balance</span><strong>' + list.length + '</strong></div>' +
        '<div class="stat warn"><span>Total pending</span><strong>' + inr(sum(list)) + '</strong></div>' +
        '<div class="stat warn"><span>Overdue bills</span><strong>' + overdue.length + '</strong></div>' +
        '<div class="stat warn"><span>Overdue amount</span><strong>' + inr(sum(overdue)) + '</strong></div></div>';
}

function duesRows(list, canPay) {
    if(!list.length) return '<p class="empty">Nothing to show here. Every finalised bill in this view is paid.</p>';
    return '<div class="tablewrap"><table><thead><tr><th>Student</th><th>Block / room</th><th>Month</th><th>Due date</th><th class="r">Balance</th><th>Status</th><th></th></tr></thead><tbody>' +
        list.map(function(b) {
            var late = Number(b.is_overdue);
            var status = late ? '<span class="badge overdue">Overdue ' + Number(b.days_overdue) + 'd</span>' : badge(b);
            var pay = canPay ? '<button class="btn small" type="button" data-pay="' + Number(b.bill_id) + '">Confirm payment</button> ' : '';
            return '<tr class="' + (late ? 'overdue' : '') + '"><td class="who-cell"><b>' + h(b.name) + '</b><small>' + h(b.usn) + '</small></td><td>' + h(b.block_name || '-') + ' / ' + h(b.room_number || '-') + '</td>' +
                '<td>' + h(monthLabel(b.bill_month)) + '</td><td>' + h(b.due_date) + '</td><td class="r">' + money(b.balance) + '</td><td>' + status + '</td>' +
                '<td class="row-actions">' + pay + '<a class="btn small ghost" href="/bill.html?id=' + Number(b.bill_id) + '">View</a></td></tr>';
        }).join('') + '</tbody></table></div>';
}

// The confirm dialog. Full balance is pre-filled, so one click marks the bill as paid;
// a smaller amount records a partial payment instead.
function payDialogHtml(b) {
    var balance = Number(b.balance).toFixed(2);
    return '<dialog class="modal" id="payDialog" aria-labelledby="payTitle"><form method="dialog" id="payForm" novalidate>' +
        '<div class="modal-head"><div><span class="modal-kicker">Confirm payment</span><h2 id="payTitle">' + h(b.name) + '</h2></div>' +
        '<button class="iconbtn" type="button" data-close aria-label="Close">' + icon('close') + '</button></div>' +
        '<dl class="modal-facts"><div><dt>USN</dt><dd>' + h(b.usn) + '</dd></div><div><dt>Bill month</dt><dd>' + h(monthLabel(b.bill_month)) + '</dd></div>' +
        '<div><dt>Due date</dt><dd>' + h(b.due_date) + '</dd></div><div><dt>Balance due</dt><dd class="strong">' + money(b.balance) + '</dd></div></dl>' +
        '<div class="formgrid modal-grid"><div><label for="payAmount">Amount received (Rs)</label><input id="payAmount" type="number" min="0.01" step="0.01" max="' + balance + '" value="' + balance + '" required></div>' +
        '<div><label for="payMode">Payment mode</label><select id="payMode">' + PAY_MODES.map(function(m) { return '<option>' + m + '</option>'; }).join('') + '</select></div>' +
        '<div><label for="payDate">Paid on</label><input id="payDate" type="date" value="' + today() + '" max="' + today() + '" required></div>' +
        '<div><label for="payNote">Reference or note (optional)</label><input id="payNote" maxlength="200" placeholder="UPI ref, cheque no."></div></div>' +
        '<p class="modal-hint" id="payHint">The full balance will be recorded and the bill marked <b>Paid</b>.</p>' +
        '<p class="msg" id="payMsg" role="alert"></p>' +
        '<div class="modal-actions"><button class="btn ghost" type="button" data-close>Cancel</button><button class="btn" type="submit" id="paySubmit">Confirm and mark paid</button></div>' +
        '</form></dialog>';
}

function paySuccessHtml(r, b) {
    return '<div class="modal-done"><span class="done-tick" aria-hidden="true">' + icon('check') + '</span>' +
        '<h2>Payment recorded</h2><p>' + h(b.name) + ', ' + h(monthLabel(b.bill_month)) + '. Receipt <b>' + h(r.receipt_no) + '</b>. Bill status is now <b>' + h(r.status) + '</b>.</p>' +
        '<div class="modal-actions"><a class="btn ghost" href="/bill.html?receipt=' + Number(r.payment_id) + '">Open receipt</a><button class="btn" type="button" data-close>Done</button></div></div>';
}

function setHint(full, value) {
    var partial = value > 0 && value < full;
    $('payHint').replaceChildren();
    $('payHint').insertAdjacentHTML('beforeend', partial ? 'This records a <b>partial</b> payment. ' + money(full - value) + ' will stay due.' : 'The full balance will be recorded and the bill marked <b>Paid</b>.');
    $('paySubmit').textContent = partial ? 'Record partial payment' : 'Confirm and mark paid';
}

function openPayDialog(b, onPaid) {
    var old = $('payDialog');
    if(old) old.remove();
    document.body.insertAdjacentHTML('beforeend', payDialogHtml(b));
    var dlg = $('payDialog'), form = $('payForm'), amount = $('payAmount'), submit = $('paySubmit'), msg = $('payMsg');
    var full = Number(b.balance), paid = false;
    dlg.addEventListener('close', function() { dlg.remove(); if(paid) onPaid(); });
    dlg.addEventListener('click', function(e) { if(e.target === dlg || e.target.closest('[data-close]')) dlg.close(); });
    amount.addEventListener('input', function() { setHint(full, Number(amount.value)); });
    form.addEventListener('submit', function(e) {
        e.preventDefault();
        var v = Math.round(Number(amount.value) * 100) / 100;
        msg.className = 'msg';
        if(!(v > 0) || v > full) { msg.textContent = 'Enter an amount between Rs 0.01 and ' + money(full) + '.'; msg.className = 'msg err'; amount.focus(); return; }
        if(!$('payDate').value) { msg.textContent = 'Choose the date the payment was received.'; msg.className = 'msg err'; return; }
        submit.disabled = true; submit.textContent = 'Saving...';
        api('POST', '/api/payments', {bill_id: b.bill_id, amount: v, pay_mode: $('payMode').value, paid_on: $('payDate').value, note: $('payNote').value.trim()})
            .then(function(r) {
                paid = true;
                form.replaceChildren();
                form.insertAdjacentHTML('beforeend', paySuccessHtml(r, b));
            })
            .catch(function(err) {
                msg.textContent = (err && err.message) || 'Could not record the payment. Try again.';
                msg.className = 'msg err';
                submit.disabled = false;
                setHint(full, v);
            });
    });
    dlg.showModal();
    amount.select();
}

function renderDues() {
    setTitle('Pending dues');
    var canPay = isRole('admin'), filter = 'all', all = [];
    function rows() {
        return duesRows(filter == 'overdue' ? all.filter(function(b) { return Number(b.is_overdue); }) : all, canPay);
    }
    function draw() {
        main.replaceChildren();
        main.insertAdjacentHTML('beforeend', duesStats(all) + '<div class="panel"><div class="ph"><h2>Bills awaiting payment</h2>' +
            '<div class="seg"><button type="button" data-f="all" class="' + (filter == 'all' ? 'on' : '') + '">All</button><button type="button" data-f="overdue" class="' + (filter == 'overdue' ? 'on' : '') + '">Overdue only</button></div></div>' +
            (canPay ? '' : '<p class="note" style="margin-top:0">Payments are confirmed by the admin.</p>') + '<div id="duesTable">' + rows() + '</div></div>');
    }
    function load() {
        return api('GET', '/api/dues').then(function(d) { all = d.dues || []; draw(); });
    }
    main.onclick = function(e) {
        var f = e.target.closest('[data-f]');
        if(f) {
            filter = f.getAttribute('data-f');
            Array.prototype.forEach.call(main.querySelectorAll('[data-f]'), function(b) { b.classList.toggle('on', b === f); });
            fillInto('duesTable', rows());
            return;
        }
        var p = e.target.closest('[data-pay]');
        if(!p) return;
        var id = Number(p.getAttribute('data-pay'));
        var bill = all.filter(function(b) { return Number(b.bill_id) === id; })[0];
        if(bill) openPayDialog(bill, function() { load().catch(fail); });
    };
    return load();
}
