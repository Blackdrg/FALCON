const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcrypt');

const db = new sqlite3.Database('../data/falcon.db');

async function createAdminUser() {
    const username = 'daksh_mehta_007';
    const password = 'DEDPOOL0101a$';
    const hashedPassword = await bcrypt.hash(password, 10);

    db.run(
        'INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)',
        [require('uuid').v4(), username, hashedPassword, new Date().toISOString()],
        function(err) {
            if (err) {
                console.error('Error creating admin user:', err);
            } else {
                console.log('Admin user created successfully!');
            }
            db.close();
        }
    );
}

createAdminUser();
