(function () {
  'use strict';

  // 1. Sticky Navbar glass state on scroll
  var navWrap = document.getElementById('navWrap');
  function syncNav() {
    if (!navWrap) return;
    if (window.scrollY > 18) {
      navWrap.classList.add('is-scrolled');
    } else {
      navWrap.classList.remove('is-scrolled');
    }
  }
  window.addEventListener('scroll', syncNav, { passive: true });
  syncNav();

  // 2. Smooth Scroll Reveal via IntersectionObserver
  var reveals = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
    );
    reveals.forEach(function (el) {
      io.observe(el);
    });
  } else {
    reveals.forEach(function (el) {
      el.classList.add('is-visible');
    });
  }

  // 3. Interactive Workflow Steps ("One front door to accurate bills")
  var stepData = {
    attendance: {
      tag: 'Step 01 · Daily Mess Attendance',
      title: 'Track meals present for every student',
      desc: 'Wardens mark daily mess attendance in seconds. At month end, total days present are multiplied automatically by the configured daily mess rate.',
      metricValue: 'Days × Rate',
      metricLabel: 'Automatic mess calculation',
      rows: [
        ['Active Students Marked', '8 students'],
        ['Mess Rate per Day', '₹120 / day'],
        ['Sample Attendance', '26 days present']
      ]
    },
    charges: {
      tag: 'Step 02 · Room Charges',
      title: 'Split room utilities fairly & automatically',
      desc: 'Enter monthly electricity, water, and other charges per room. The system divides each room’s charges equally among the active students allotted to it.',
      metricValue: 'Equal Split',
      metricLabel: 'Per active room occupant',
      rows: [
        ['Electricity Share', 'Room total ÷ occupants'],
        ['Water & Utilities', 'Room total ÷ occupants'],
        ['Maintenance Fee', 'Fixed monthly rate']
      ]
    },
    generate: {
      tag: 'Step 03 · Bill Generation & Audit',
      title: 'Preview, correct with change log, and finalise',
      desc: 'Generate draft bills for an entire month in one click. Review itemised totals, apply corrections if needed (logged in bill_changes), and finalise.',
      metricValue: '100%',
      metricLabel: 'Audited bill corrections',
      rows: [
        ['Draft Preview', 'Editable before finalising'],
        ['Change Log', 'Saves old vs new values'],
        ['Due Date', 'Month end + due days']
      ]
    },
    collect: {
      tag: 'Step 04 · Payments, Receipts & CSV',
      title: 'Record payments and export reports',
      desc: 'Accountants record full or partial payments with instant receipt numbers, track overdue dues, and export collection or defaulter reports to Excel (CSV).',
      metricValue: 'PDF + CSV',
      metricLabel: 'Receipts & Excel reports',
      rows: [
        ['Partial Payments', 'Tracked against balance'],
        ['Printable Bills', 'One-click Save as PDF'],
        ['Excel Export', 'Collection & defaulters']
      ]
    }
  };

  var stepButtons = document.querySelectorAll('.workflow-step');
  var previewCard = document.getElementById('workflowPreviewCard');
  var previewTag = document.getElementById('wfTag');
  var previewTitle = document.getElementById('wfTitle');
  var previewDesc = document.getElementById('wfDesc');
  var previewRows = document.getElementById('wfRows');
  var previewMetricVal = document.getElementById('wfMetricVal');
  var previewMetricLabel = document.getElementById('wfMetricLabel');

  function setWorkflowStep(key) {
    var data = stepData[key];
    if (!data || !previewCard) return;

    stepButtons.forEach(function (btn) {
      btn.classList.toggle('is-active', btn.getAttribute('data-step') === key);
    });

    previewCard.classList.add('is-switching');
    window.setTimeout(function () {
      previewTag.textContent = data.tag;
      previewTitle.textContent = data.title;
      previewDesc.textContent = data.desc;
      previewMetricVal.textContent = data.metricValue;
      previewMetricLabel.textContent = data.metricLabel;
      previewRows.innerHTML = data.rows
        .map(function (r) {
          return '<div class="bill-mock-row"><span>' + r[0] + '</span><strong>' + r[1] + '</strong></div>';
        })
        .join('');
      previewCard.classList.remove('is-switching');
    }, 180);
  }

  stepButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      setWorkflowStep(btn.getAttribute('data-step'));
    });
  });

  // 4. Smooth FAQ Accordion
  var faqItems = document.querySelectorAll('.faq-item');
  faqItems.forEach(function (item) {
    var trigger = item.querySelector('.faq-trigger');
    if (!trigger) return;
    trigger.addEventListener('click', function () {
      var wasOpen = item.classList.contains('is-open');
      faqItems.forEach(function (other) {
        other.classList.remove('is-open');
        var btn = other.querySelector('.faq-trigger');
        if (btn) btn.setAttribute('aria-expanded', 'false');
      });
      if (!wasOpen) {
        item.classList.add('is-open');
        trigger.setAttribute('aria-expanded', 'true');
      }
    });
  });
})();
