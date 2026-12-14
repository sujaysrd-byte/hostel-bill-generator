/* Shared motion and interaction for every portfolio embed.
   Built for life inside a Google Sites iframe: the parent page owns scrolling, so all
   scroll effects use IntersectionObserver (no scroll listeners, no rootMargin). */
(function () {
  'use strict';
  var doc = document.documentElement;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  doc.classList.add('js');

  /* Page links. Fill SITE_URL in config at the top of each page to make the
     chapter buttons open your Google Sites pages; empty means links are hidden. */
  var cfg = window.PORTFOLIO || {};
  document.querySelectorAll('[data-page]').forEach(function (a) {
    var slug = a.getAttribute('data-page');
    if (!cfg.SITE_URL) { a.removeAttribute('href'); a.setAttribute('aria-disabled', 'true'); return; }
    a.href = cfg.SITE_URL.replace(/\/+$/, '') + '/' + slug;
    a.target = '_blank';
    a.rel = 'noopener';
  });

  /* Word-by-word headline reveal */
  document.querySelectorAll('.split').forEach(function (el) {
    var words = el.textContent.trim().split(/\s+/);
    var keep = el.innerHTML;
    var html = '';
    var i = 0;
    /* Keep inline markup (like the gradient span) by walking child nodes */
    el.textContent = '';
    var tmp = document.createElement('div');
    tmp.insertAdjacentHTML('afterbegin', keep);
    Array.prototype.forEach.call(tmp.childNodes, function (node) {
      var text = node.textContent;
      var cls = node.nodeType === 1 ? node.className : '';
      text.split(/(\s+)/).forEach(function (part) {
        if (!part) return;
        if (/^\s+$/.test(part)) { html += ' '; return; }
        html += '<span class="w"><span style="--i:' + (i++) + '"' + (cls ? ' class="' + cls + '"' : '') + '>' + part.replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }) + '</span></span>';
      });
    });
    el.insertAdjacentHTML('afterbegin', html);
    el.setAttribute('aria-label', words.join(' '));
    if (!el.hasAttribute('data-reveal')) el.setAttribute('data-reveal', '');
  });

  /* Count-up numbers */
  function countUp(el) {
    var end = parseFloat(el.getAttribute('data-count'));
    var dec = (el.getAttribute('data-count').split('.')[1] || '').length;
    var suffix = el.getAttribute('data-suffix') || '';
    if (reduce) { el.textContent = end.toFixed(dec) + suffix; return; }
    var start = null;
    var DURATION = 1600;
    function frame(t) {
      if (start === null) start = t;
      var p = Math.min((t - start) / DURATION, 1);
      var eased = 1 - Math.pow(1 - p, 4);
      el.textContent = (end * eased).toFixed(dec) + suffix;
      if (p < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  /* Reveal on scroll. A stagger comes from data-stagger on a parent. */
  document.querySelectorAll('[data-stagger]').forEach(function (group) {
    var step = parseFloat(group.getAttribute('data-stagger')) || 0.08;
    Array.prototype.forEach.call(group.children, function (child, n) {
      child.setAttribute('data-reveal', '');
      child.style.setProperty('--d', (n * step).toFixed(2) + 's');
    });
  });
  var targets = document.querySelectorAll('[data-reveal], [data-count]');
  function show(el) {
    el.classList.add('in');
    if (el.hasAttribute('data-count')) countUp(el);
    el.querySelectorAll('[data-count]').forEach(function (n) { if (!n.dataset.done) { n.dataset.done = '1'; countUp(n); } });
  }
  if ('IntersectionObserver' in window && !reduce) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { show(e.target); io.unobserve(e.target); }
      });
    }, { threshold: 0.12 });
    targets.forEach(function (el) { io.observe(el); });
    /* Safety net: if the host never reports intersection, show everything */
    setTimeout(function () { targets.forEach(function (el) { if (!el.classList.contains('in')) show(el); }); }, 6000);
  } else {
    targets.forEach(show);
  }

  /* Liquid highlight that follows the pointer, plus a gentle 3D tilt */
  if (finePointer && !reduce) {
    document.querySelectorAll('.glass').forEach(function (card) {
      var tilt = card.classList.contains('tilt');
      var MAX = 5;
      card.addEventListener('pointermove', function (e) {
        var r = card.getBoundingClientRect();
        var x = (e.clientX - r.left) / r.width;
        var y = (e.clientY - r.top) / r.height;
        card.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
        card.style.setProperty('--my', (y * 100).toFixed(1) + '%');
        if (tilt) card.style.transform = 'perspective(900px) rotateX(' + ((0.5 - y) * MAX).toFixed(2) + 'deg) rotateY(' + ((x - 0.5) * MAX).toFixed(2) + 'deg) translateY(-3px)';
      });
      card.addEventListener('pointerleave', function () { card.style.transform = ''; });
    });
  }

  /* Copy buttons. Clipboard access is often blocked inside a Sites iframe,
     so fall back to selecting the text and asking for Ctrl+C. */
  var toast = document.createElement('div');
  toast.className = 'toast';
  toast.setAttribute('role', 'status');
  document.body.appendChild(toast);
  var hideTimer;
  function say(msg) {
    toast.textContent = msg;
    toast.classList.add('on');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(function () { toast.classList.remove('on'); }, 2200);
  }
  function selectText(node) {
    var range = document.createRange();
    range.selectNodeContents(node);
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-copy]');
    if (!btn) return;
    var src = document.getElementById(btn.getAttribute('data-copy'));
    if (!src) return;
    var text = src.innerText;
    var fallback = function () { selectText(src); say('Selected. Press Ctrl+C to copy'); };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () { say('Copied to clipboard'); }, fallback);
    } else {
      fallback();
    }
  });
})();

/* Tiny syntax highlighter for <code data-lang="js|html|css|sql"> blocks */
(function () {
  var RULES = {
    js: [[/\/\/[^\n]*|\/\*[\s\S]*?\*\//, 'c'], [/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/, 's'], [/\b(?:var|let|const|function|return|if|else|for|while|new|true|false|null|this|async|await|require|module|exports)\b/, 'k'], [/\b\d+(?:\.\d+)?\b/, 'n'], [/\b[A-Za-z_$][\w$]*(?=\()/, 'f']],
    sql: [[/--[^\n]*/, 'c'], [/'(?:''|[^'])*'/, 's'], [/\b(?:SELECT|INSERT|IGNORE|INTO|UPDATE|SET|FROM|WHERE|JOIN|LEFT|ON|AND|OR|AS|CREATE|TABLE|IF|NOT|EXISTS|PRIMARY|KEY|UNIQUE|DEFAULT|INT|VARCHAR|DECIMAL|DATE|DATETIME|CHAR|TIMESTAMP|AUTO_INCREMENT|GROUP|BY|ORDER|DESC|VALUES|NULL|CURRENT_TIMESTAMP)\b/, 'k'], [/\b(?:COUNT|SUM|ROUND|IFNULL|DATE_ADD|LAST_DAY|CONCAT|DATE_FORMAT|NOW)\b/, 'f'], [/\b\d+(?:\.\d+)?\b/, 'n']],
    css: [[/\/\*[\s\S]*?\*\//, 'c'], [/@[\w-]+/, 'k'], [/"[^"]*"|'[^']*'/, 's'], [/--[\w-]+|[\w-]+(?=\s*:[^{]*;)/, 'a'], [/\b(?:var|clamp|min|max|calc|linear-gradient|radial-gradient|blur|saturate|repeat|minmax|rgba|cubic-bezier|translate3d|scale)(?=\()/, 'f'], [/-?\d*\.?\d+(?:px|rem|em|vw|vh|%|s|ms|fr|deg)?\b/, 'n']],
    html: [[/<!--[\s\S]*?-->/, 'c'], [/<\/?[\w-]+|\/?>/, 't'], [/"[^"]*"/, 's'], [/\b[\w-]+(?==)/, 'a']]
  };
  var esc = function (s) { return s.replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); };
  document.querySelectorAll('code[data-lang]').forEach(function (el) {
    var rules = RULES[el.getAttribute('data-lang')];
    if (!rules) return;
    var re = new RegExp(rules.map(function (r) { return '(' + r[0].source + ')'; }).join('|'), 'g');
    var src = el.textContent.replace(/^\n/, '');
    var out = '', last = 0, m;
    while ((m = re.exec(src))) {
      if (!m[0]) { re.lastIndex++; continue; }
      out += esc(src.slice(last, m.index));
      for (var g = 1; g < m.length; g++) if (m[g] !== undefined) { out += '<span class="t-' + rules[g - 1][1] + '">' + esc(m[0]) + '</span>'; break; }
      last = re.lastIndex;
    }
    el.textContent = '';
    el.insertAdjacentHTML('afterbegin', out + esc(src.slice(last)));
  });
})();
