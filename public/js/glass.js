// The moving parts of the liquid glass theme, shared by every page after the landing page.
// Nothing here changes data or blocks a click: if this file fails to load, the app still works.
(function() {
    var root = document.documentElement;
    var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var LIT = '.panel, .cards, .sheet, .authbox, .sidebar';
    var FIGURES = '.stat strong, .tile strong, .big strong, .cal-foot strong';
    var COUNT_MS = 750;

    // ---------- The colour of the sky follows the time of day ----------
    var hour = new Date().getHours();
    root.setAttribute('data-sky', hour >= 5 && hour < 11 ? 'morning' : hour >= 11 && hour < 17 ? 'day' : 'evening');

    // ---------- Light that follows the pointer ----------
    var lastLit = null, pointer = null;
    function moveLight() {
        var e = pointer, el = e.target.closest ? e.target.closest(LIT) : null;
        pointer = null;
        if(lastLit && lastLit !== el) lastLit.classList.remove('near');
        lastLit = el;
        if(!el) return;
        var box = el.getBoundingClientRect();
        el.style.setProperty('--mx', (e.clientX - box.left) + 'px');
        el.style.setProperty('--my', (e.clientY - box.top) + 'px');
        if(!el.classList.contains('near')) el.classList.add('lit', 'near');
    }
    if(!calm && window.matchMedia('(hover: hover)').matches) {
        document.addEventListener('pointermove', function(e) {
            if(!pointer) requestAnimationFrame(moveLight);
            pointer = e;
        }, {passive: true});
    }

    // ---------- The drop that slides to the current choice (menu, tabs, switches) ----------
    function placeDrop(box, instant) {
        var on = box.querySelector(':scope > .on'), drop = box.querySelector(':scope > .drop');
        if(!on || !on.offsetWidth) return;
        if(!drop) {
            drop = document.createElement('i');
            drop.className = 'drop';
            drop.setAttribute('aria-hidden', 'true');
            box.prepend(drop);
            instant = true;
        }
        var x = on.offsetLeft, y = on.offsetTop, key = [x, y, on.offsetWidth, box.clientHeight].join();
        if(drop.getAttribute('data-at') == key) return;
        // The leading edge arrives first and the trailing edge catches up, so the drop stretches.
        var forward = y > drop.offsetTop || x > drop.offsetLeft;
        drop.setAttribute('data-at', key);
        drop.style.transitionDuration = instant ? '0s' : forward ? '.62s, .3s, .62s, .3s' : '.3s, .62s, .3s, .62s';
        drop.style.top = y + 'px';
        drop.style.bottom = (box.clientHeight - y - on.offsetHeight) + 'px';
        drop.style.left = x + 'px';
        drop.style.right = (box.clientWidth - x - on.offsetWidth) + 'px';
    }
    function placeDrops(instant) {
        Array.prototype.forEach.call(document.querySelectorAll('#nav, .seg, .tabs'), function(box) { placeDrop(box, instant); });
    }

    // ---------- Figures count up to their exact value ----------
    var counted = new WeakSet();
    function countUp(el) {
        if(counted.has(el)) return;
        counted.add(el);
        var text = el.textContent, parts = /^(₹?)([\d,]+)$/.exec(text), node = el.firstChild;
        if(!parts || calm || document.hidden) return;
        var end = Number(parts[2].replace(/,/g, '')), begin = performance.now();
        if(end < 5) return;
        function step(now) {
            var t = Math.min(1, (now - begin) / COUNT_MS), eased = 1 - Math.pow(1 - t, 4);
            node.nodeValue = t < 1 ? parts[1] + Math.round(end * (.5 + eased / 2)).toLocaleString('en-IN') : text;
            if(t < 1) requestAnimationFrame(step);
        }
        requestAnimationFrame(step);
        setTimeout(function() { node.nodeValue = text; }, COUNT_MS + 100); // exact even if the tab was hidden half way
    }

    // Pages are drawn by app.js, so watch for new content instead of changing every view.
    function refresh() {
        placeDrops(false);
        Array.prototype.forEach.call(document.querySelectorAll(FIGURES), countUp);
    }
    ['main', 'nav'].forEach(function(id) {
        var el = document.getElementById(id);
        if(el) new MutationObserver(refresh).observe(el, {childList: true, subtree: true, attributes: true, attributeFilter: ['class']});
    });
    window.addEventListener('resize', function() { placeDrops(true); });
    if(document.fonts && document.fonts.ready) document.fonts.ready.then(function() { placeDrops(true); });

    // ---------- Phone menu: tap outside or press Esc to close ----------
    var sidebar = document.getElementById('sidebar'), menuBtn = document.getElementById('menuBtn');
    if(sidebar && menuBtn) {
        document.addEventListener('click', function(e) {
            if(sidebar.classList.contains('open') && !sidebar.contains(e.target) && !menuBtn.contains(e.target)) sidebar.classList.remove('open');
        });
        document.addEventListener('keydown', function(e) { if(e.key == 'Escape') sidebar.classList.remove('open'); });
    }

    // ---------- Edges that bend what is behind them ----------
    // A map of the slab is drawn once per size: grey in the middle (no change), coloured near the rim (shift inwards).
    // Only Chromium browsers can use an SVG filter on a backdrop; the others keep the plain blur from style.css.
    var LENSES = [
        {slab: '.authbox', rim: 46, bend: 120, blur: 10},
        {slab: '.pagebar', rim: 22, bend: 60, blur: 9},
        {slab: '.actions', rim: 18, bend: 50, blur: 9}
    ];
    var RESIZE_WAIT_MS = 180;
    var canBend = navigator.userAgentData && navigator.userAgentData.brands.some(function(b) { return b.brand == 'Chromium'; });

    function rimMap(w, h, radius, rim) {
        var canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        var ctx = canvas.getContext('2d'), image = ctx.createImageData(w, h), data = image.data;
        for(var y = 0; y < h; y++) for(var x = 0; x < w; x++) {
            // distance to the edge of a rounded rectangle, and the direction of that edge
            var px = x + .5 - w / 2, py = y + .5 - h / 2;
            var qx = Math.abs(px) - (w / 2 - radius), qy = Math.abs(py) - (h / 2 - radius);
            var ox = Math.max(qx, 0), oy = Math.max(qy, 0), length = Math.hypot(ox, oy);
            var inside = radius - length - Math.min(Math.max(qx, qy), 0);
            var nx = length ? ox / length : qx > qy ? 1 : 0, ny = length ? oy / length : qx > qy ? 0 : 1;
            var bend = inside < rim ? Math.pow(1 - Math.max(inside, 0) / rim, 2) : 0;
            var i = (y * w + x) * 4;
            data[i] = 128 - 127 * bend * nx * Math.sign(px);
            data[i + 1] = 128 - 127 * bend * ny * Math.sign(py);
            data[i + 2] = 128; data[i + 3] = 255;
        }
        ctx.putImageData(image, 0, 0);
        return canvas.toDataURL();
    }

    function addLens(el, lens, n) {
        var id = 'lens' + n, size = '', timer = null, svg = null;
        function build() {
            var w = el.offsetWidth, h = el.offsetHeight, box = 'x="0" y="0" width="' + w + '" height="' + h + '"';
            if(!w || !h || size == box) return;
            size = box;
            var radius = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, h / 2);
            if(svg) svg.remove();
            document.body.insertAdjacentHTML('beforeend', '<svg class="sr" aria-hidden="true" width="0" height="0"><filter id="' + id + '" filterUnits="userSpaceOnUse" ' + box + ' color-interpolation-filters="sRGB">' +
                '<feImage href="' + rimMap(w, h, radius, lens.rim) + '" ' + box + ' result="map"/>' +
                '<feDisplacementMap in="SourceGraphic" in2="map" scale="' + lens.bend + '" xChannelSelector="R" yChannelSelector="G"/></filter></svg>');
            svg = document.body.lastElementChild;
            el.style.backdropFilter = 'url(#' + id + ') blur(' + lens.blur + 'px) saturate(1.7)';
        }
        build();
        new ResizeObserver(function() { clearTimeout(timer); timer = setTimeout(build, RESIZE_WAIT_MS); }).observe(el);
    }
    if(canBend && !window.matchMedia('(prefers-reduced-transparency: reduce)').matches) {
        LENSES.forEach(function(lens, n) {
            var el = document.querySelector(lens.slab);
            if(el) addLens(el, lens, n);
        });
    }
    refresh();
})();
