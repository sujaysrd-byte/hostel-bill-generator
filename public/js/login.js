var form = document.getElementById('loginForm');
var msg = document.getElementById('msg');
form.addEventListener('submit', function(e) {
    e.preventDefault();
    msg.className = 'msg';
    api('POST', '/api/auth/login', {email: form.email.value, password: form.password.value}).then(function() {
        window.location.href = '/app.html';
    }).catch(function(err) {
        msg.textContent = err.message;
        msg.className = 'msg err';
    });
});
