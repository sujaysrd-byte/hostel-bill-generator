var pageNumber = 0; // goes up each time the dashboard app opens another page

// Small helper used by every page: calls the server and returns the JSON answer
function api(method, url, body) {
    var options = {method: method, credentials: 'same-origin', headers: {'Content-Type': 'application/json'}};
    if(body !== undefined) options.body = JSON.stringify(body);
    var askedFrom = pageNumber;
    var answer = fetch(url, options).then(function(res) {
        return res.json().catch(function() { return {}; }).then(function(data) {
            if(!res.ok) {
                var err = new Error(data.error || 'Request failed');
                err.status = res.status;
                throw err;
            }
            return data;
        });
    });
    if(method != 'GET') return answer;
    // A slow answer for a page the user has already left must not overwrite the page they are on now.
    function ifStillHere(use) { return function(value) { return askedFrom == pageNumber ? use(value) : new Promise(function() {}); }; }
    return answer.then(ifStillHere(function(data) { return data; }), ifStillHere(function(err) { throw err; }));
}
