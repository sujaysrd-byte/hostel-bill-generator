// Landing page gallery lightbox: opens a tile full size, with previous/next buttons,
// arrow keys, swipe on touch screens, and Esc or a backdrop click to close.
(function() {
    var grid = document.getElementById('galleryGrid');
    var box = document.getElementById('galleryBox');
    if(!grid || !box || typeof box.showModal !== 'function') return;

    var tiles = Array.prototype.slice.call(grid.querySelectorAll('.g-open'));
    var img = document.getElementById('gbImg');
    var title = document.getElementById('gbTitle');
    var area = document.getElementById('gbArea');
    var count = document.getElementById('gbCount');
    var current = 0, lastFocus = null, touchX = null;
    var SWIPE_MIN = 40;

    function show(i) {
        current = (i + tiles.length) % tiles.length;
        var tile = tiles[current], thumb = tile.querySelector('img');
        img.src = thumb.getAttribute('src');
        img.alt = thumb.alt;
        title.textContent = tile.querySelector('.g-cap b').textContent;
        area.textContent = tile.querySelector('.g-cap span').textContent;
        count.textContent = (current + 1) + ' / ' + tiles.length;
    }
    function open(i) {
        lastFocus = document.activeElement;
        show(i);
        box.showModal();
        document.documentElement.classList.add('g-locked');
    }

    grid.addEventListener('click', function(e) {
        var t = e.target.closest('.g-open');
        if(t) open(Number(t.getAttribute('data-index')));
    });
    document.getElementById('gbPrev').addEventListener('click', function() { show(current - 1); });
    document.getElementById('gbNext').addEventListener('click', function() { show(current + 1); });
    document.getElementById('gbClose').addEventListener('click', function() { box.close(); });
    box.addEventListener('click', function(e) { if(e.target === box) box.close(); });
    box.addEventListener('close', function() {
        document.documentElement.classList.remove('g-locked');
        if(lastFocus) lastFocus.focus();
    });
    box.addEventListener('keydown', function(e) {
        if(e.key === 'ArrowLeft') show(current - 1);
        if(e.key === 'ArrowRight') show(current + 1);
    });
    box.addEventListener('touchstart', function(e) { touchX = e.touches[0].clientX; }, {passive: true});
    box.addEventListener('touchend', function(e) {
        if(touchX === null) return;
        var dx = e.changedTouches[0].clientX - touchX;
        touchX = null;
        if(Math.abs(dx) > SWIPE_MIN) show(current + (dx < 0 ? 1 : -1));
    });
})();
