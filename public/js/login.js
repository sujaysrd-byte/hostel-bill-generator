var form = document.getElementById('loginForm');
var msg = document.getElementById('msg');
var box = document.querySelector('.authbox');
form.addEventListener('submit', function(e) {
    e.preventDefault();
    var button = form.querySelector('button[type=submit]');
    msg.className = 'msg';
    button.disabled = true;
    button.textContent = 'Logging in...';
    api('POST', '/api/auth/login', {email: form.email.value, password: form.password.value}).then(function() {
        window.location.href = '/app.html';
    }).catch(function(err) {
        msg.textContent = err.message;
        msg.className = 'msg err';
        button.disabled = false;
        button.textContent = 'Log in';
        box.classList.remove('shake');
        void box.offsetWidth; // restart the shake if the last one is still set
        box.classList.add('shake');
    });
});

// The demo buttons fill in the form, so a visitor can look around with one tap.
var DEMO_PASSWORD = 'Password@123';
document.querySelector('.demo-pick').addEventListener('click', function(e) {
    var email = e.target.getAttribute('data-demo');
    if(!email) return;
    form.email.value = email;
    form.password.value = DEMO_PASSWORD;
    [form.email, form.password].forEach(function(input) {
        input.classList.remove('filled');
        void input.offsetWidth;
        input.classList.add('filled');
    });
    form.querySelector('button[type=submit]').focus();
});
