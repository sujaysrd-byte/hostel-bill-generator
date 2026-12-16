// Unit tests for the billing rules. No browser and no database needed: npm test
var assert = require('assert');
var billing = require('../../billing');

// Room A-101 in October 2026: two students share the electricity and water
function sampleMonth() {
    return {
        rooms: new Map([[1, {room_id: 1, monthly_rent: 3500}]]),
        charges: new Map([[1, {electricity: 940, water: 310, other: 0}]]),
        rates: {mess_rate_per_day: 120, maintenance_fee: 200, due_days: 10},
        days: new Map([[1, {days: 27}]]), fines: new Map(), occupants: new Map([[1, 2]])
    };
}
var student = {student_id: 1, room_id: 1};

describe('Billing rules - unit tests', function() {
    describe('Days in a month (limit for mess days)', function() {
        it('UT-01: November has 30 days', function() { assert.strictEqual(billing.daysInMonth('2026-11'), 30); });
        it('UT-02: February has 28 days, 29 in a leap year', function() {
            assert.strictEqual(billing.daysInMonth('2026-02'), 28);
            assert.strictEqual(billing.daysInMonth('2028-02'), 29);
        });
        it('UT-03: accepts 0 and 30 mess days for November', function() {
            assert.strictEqual(billing.validMessDays(0, '2026-11'), true);
            assert.strictEqual(billing.validMessDays(30, '2026-11'), true);
        });
        it('UT-04: rejects -1 and 31 mess days for November', function() {
            assert.strictEqual(billing.validMessDays(-1, '2026-11'), false);
            assert.strictEqual(billing.validMessDays(31, '2026-11'), false);
        });
    });
    describe('Bill calculation', function() {
        it('UT-05: adds rent, mess, shares and maintenance', function() {
            var bill = billing.calculateBill(student, '2026-10', sampleMonth());
            assert.strictEqual(bill.mess_amount, 3240);
            assert.strictEqual(bill.electricity_share, 470);
            assert.strictEqual(bill.water_share, 155);
            assert.strictEqual(bill.total_amount, 7565);
        });
        it('UT-06: adds a fine to the total', function() {
            var month = Object.assign(sampleMonth(), {fines: new Map([[1, {total: 100}]])});
            assert.strictEqual(billing.calculateBill(student, '2026-10', month).total_amount, 7665);
        });
        it('UT-07: rounds a three-way share to two decimals', function() {
            var month = Object.assign(sampleMonth(), {charges: new Map([[1, {electricity: 980, water: 320, other: 100}]]), occupants: new Map([[1, 3]])});
            var bill = billing.calculateBill(student, '2026-10', month);
            assert.strictEqual(bill.electricity_share, 326.67);
            assert.strictEqual(bill.water_share, 106.67);
        });
        it('UT-08: the due date is 10 days after the month ends', function() {
            assert.strictEqual(billing.calculateBill(student, '2026-11', sampleMonth()).due_date, '2026-12-10');
        });
    });
});
