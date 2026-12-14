var form = document.getElementById('regForm');
var msg = document.getElementById('msg');
form.addEventListener('submit', function(e) {
    e.preventDefault();
    msg.className = 'msg';
    if(form.password.value != form.password2.value) {
        msg.textContent = 'The two passwords do not match';
        msg.className = 'msg err';
        return;
    }
    api('POST', '/api/auth/register', {usn: form.usn.value, email: form.email.value, password: form.password.value}).then(function(d) {
        msg.textContent = d.message;
        msg.className = 'msg okmsg';
        form.reset();
        setTimeout(function() { window.location.href = '/login.html'; }, 1500);
    }).catch(function(err) {
        msg.textContent = err.message;
        msg.className = 'msg err';
    });
});
