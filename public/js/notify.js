// The pop-up that tells the user what just happened, shown in the middle of the screen.
// Used by app.html and bill.html. Good news closes by itself; a problem stays until the user closes it.
var NOTICE_MS = 3500;       // how long good news stays on screen
var NOTICE_CLOSE_MS = 220;  // matches the closing animation in style.css
var notice = null, noticeTimer = null;

function buildNotice() {
    notice = document.createElement('dialog');
    notice.id = 'notice';
    notice.setAttribute('aria-labelledby', 'noticeTitle');
    notice.setAttribute('aria-describedby', 'noticeText');
    notice.insertAdjacentHTML('beforeend', '<svg class="notice-icon" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="29"/><path class="notice-tick" d="M19 33l9 9 18-19"/><path class="notice-bang" d="M32 18v18M32 45v.5"/></svg>' +
        '<h2 id="noticeTitle"></h2><p id="noticeText"></p><button class="btn" type="button" id="noticeOk">OK</button><span class="notice-bar" aria-hidden="true"></span>');
    document.body.appendChild(notice);
    document.getElementById('noticeOk').onclick = closeNotice;
    notice.addEventListener('click', function(e) { if(e.target === notice) closeNotice(); });
    notice.addEventListener('cancel', function(e) { e.preventDefault(); closeNotice(); }); // Esc key
}

function closeNotice() {
    if(!notice.open || notice.classList.contains('closing')) return;
    clearTimeout(noticeTimer);
    notice.classList.add('closing');
    noticeTimer = setTimeout(function() { notice.classList.remove('closing'); notice.close(); }, NOTICE_CLOSE_MS);
}

// onClose is optional and runs once the pop-up has gone
function toast(msg, isErr, onClose) {
    if(!notice) buildNotice();
    clearTimeout(noticeTimer);
    if(notice.open) { notice.classList.remove('closing'); notice.close(); }
    notice.className = isErr ? 'err' : 'ok';
    notice.setAttribute('role', isErr ? 'alertdialog' : 'dialog');
    document.getElementById('noticeTitle').textContent = isErr ? 'Please check this' : 'Done';
    document.getElementById('noticeText').textContent = msg;
    notice.onclose = function() { if(!notice.open && onClose) onClose(); };
    notice.showModal();
    if(!isErr) noticeTimer = setTimeout(closeNotice, NOTICE_MS);
}
