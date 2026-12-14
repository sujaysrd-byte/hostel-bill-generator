// Small helper used by every page: calls the server and returns the JSON answer
function api(method, url, body) {
    var options = {method: method, credentials: 'same-origin', headers: {'Content-Type': 'application/json'}};
    if(body !== undefined) options.body = JSON.stringify(body);
    return fetch(url, options).then(function(res) {
        return res.json().catch(function() { return {}; }).then(function(data) {
            if(!res.ok) {
                var err = new Error(data.error || 'Request failed');
                err.status = res.status;
                throw err;
            }
            return data;
        });
    });
}
