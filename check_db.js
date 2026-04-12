const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('./data/falcon.db');

db.get('SELECT * FROM users WHERE username = ?', ['daksh_mehta_007'], (err, row) => {
    if (err) {
        console.error('Error:', err);
    } else {
        console.log('User data:', row);
    }
    db.close();
});
