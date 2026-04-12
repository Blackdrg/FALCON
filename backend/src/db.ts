import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { Pool } from 'pg';

let db: Pool | null = null;

export const setupDatabase = async () => {
    try {
        const pool = new Pool({
            host: process.env.DB_HOST || 'localhost',
            port: parseInt(process.env.DB_PORT || '5432'),
            database: process.env.DB_NAME || 'falcon',
            user: process.env.DB_USER || 'postgres',
            password: process.env.DB_PASSWORD || 'password',
        });
        db = pool;
        // Postgres: run each CREATE TABLE separately for better error reporting
        const tableQueries = [
                `CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY,
                    username TEXT UNIQUE NOT NULL,
                    password_hash TEXT NOT NULL,
                    email TEXT,
                    display_name TEXT,
                    avatar_url TEXT,
                    status_message TEXT,
                    is_online BOOLEAN DEFAULT FALSE,
                    last_seen TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    identity_key BYTEA,
                    role TEXT DEFAULT 'user',
                    permissions TEXT
                )`,
                `CREATE TABLE IF NOT EXISTS password_reset_tokens (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    token TEXT NOT NULL,
                    expires_at TIMESTAMP NOT NULL,
                    used BOOLEAN DEFAULT FALSE,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (user_id) REFERENCES users (id)
                )`,
                `CREATE TABLE IF NOT EXISTS messages (
                    id TEXT PRIMARY KEY,
                    sender_id TEXT NOT NULL,
                    recipient_id TEXT,
                    group_id TEXT,
                    content TEXT NOT NULL,
                    message_type TEXT DEFAULT 'text',
                    is_encrypted BOOLEAN DEFAULT FALSE,
                    timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    edited_at TIMESTAMP,
                    reply_to_id TEXT,
                    FOREIGN KEY (sender_id) REFERENCES users (id),
                    FOREIGN KEY (recipient_id) REFERENCES users (id),
                    FOREIGN KEY (reply_to_id) REFERENCES messages (id)
                )`,
                `CREATE TABLE IF NOT EXISTS message_reactions (
                    id TEXT PRIMARY KEY,
                    message_id TEXT NOT NULL,
                    user_id TEXT NOT NULL,
                    emoji TEXT NOT NULL,
                    timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (message_id) REFERENCES messages (id),
                    FOREIGN KEY (user_id) REFERENCES users (id),
                    UNIQUE(message_id, user_id, emoji)
                )`,
                `CREATE TABLE IF NOT EXISTS user_contacts (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    contact_id TEXT NOT NULL,
                    status TEXT DEFAULT 'pending',
                    added_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (user_id) REFERENCES users (id),
                    FOREIGN KEY (contact_id) REFERENCES users (id),
                    UNIQUE(user_id, contact_id)
                )`,
                `CREATE TABLE IF NOT EXISTS groups (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    description TEXT,
                    created_by TEXT NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (created_by) REFERENCES users (id)
                )`,
                `CREATE TABLE IF NOT EXISTS group_members (
                    id TEXT PRIMARY KEY,
                    group_id TEXT NOT NULL,
                    user_id TEXT NOT NULL,
                    role TEXT DEFAULT 'member',
                    joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (group_id) REFERENCES groups (id),
                    FOREIGN KEY (user_id) REFERENCES users (id),
                    UNIQUE(group_id, user_id)
                )`,
                `CREATE TABLE IF NOT EXISTS files (
                    id TEXT PRIMARY KEY,
                    filename TEXT NOT NULL,
                    original_name TEXT NOT NULL,
                    mime_type TEXT NOT NULL,
                    size INTEGER NOT NULL,
                    encrypted_data BYTEA,
                    encryption_key TEXT,
                    encryption_nonce TEXT,
                    uploaded_by TEXT NOT NULL,
                    uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (uploaded_by) REFERENCES users (id)
                )`,
                `CREATE TABLE IF NOT EXISTS prekeys (
                    id SERIAL PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    key_id INTEGER NOT NULL,
                    public_key BYTEA NOT NULL,
                    private_key BYTEA NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (user_id) REFERENCES users (id),
                    UNIQUE(user_id, key_id)
                )`,
                `CREATE TABLE IF NOT EXISTS signed_prekeys (
                    id SERIAL PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    key_id INTEGER NOT NULL,
                    public_key BYTEA NOT NULL,
                    private_key BYTEA NOT NULL,
                    signature BYTEA NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (user_id) REFERENCES users (id),
                    UNIQUE(user_id, key_id)
                )`,
                `CREATE TABLE IF NOT EXISTS audit_logs (
                    id TEXT PRIMARY KEY,
                    user_id TEXT,
                    action TEXT NOT NULL,
                    details TEXT,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (user_id) REFERENCES users (id)
                )`
            ];
        for (const q of tableQueries) {
            await pool.query(q);
        }
        console.log('Database initialized successfully');
    } catch (err) {
        console.error('Database initialization failed:', err);
        throw err;
    }
};

// Helper functions for database operations (Postgres only)
const runQuery = async (query: string, params: any[] = []) => {
    if (!db) throw new Error('Database not initialized');
    try {
        return await (db as Pool).query(replaceParams(query), params);
    } catch (err) {
        console.error('runQuery error:', err, query, params);
        throw err;
    }
};

const replaceParams = (query: string) => {
    let idx = 0;
    return query.replace(/\?/g, () => `$${++idx}`);
};

const getQuery = async (query: string, params: any[] = []) => {
    if (!db) throw new Error('Database not initialized');
    try {
        const result = await (db as Pool).query(replaceParams(query), params);
        return result.rows[0] || null;
    } catch (err) {
        console.error('getQuery error:', err, query, params);
        throw err;
    }
};

const allQuery = async (query: string, params: any[] = []) => {
    if (!db) throw new Error('Database not initialized');
    try {
        const result = await (db as Pool).query(replaceParams(query), params);
        return result.rows;
    } catch (err) {
        console.error('allQuery error:', err, query, params);
        throw err;
    }
};

export const getDb = () => {
    if (!db) {
        throw new Error('Database not initialized');
    }
    return db;
};

// User management functions
export const createUser = async (username: string, passwordHash: string, email?: string) => {
    const userId = uuidv4();
    try {
        await runQuery(
            'INSERT INTO users (id, username, password_hash, email) VALUES (?, ?, ?, ?)',
            [userId, username, passwordHash, email]
        );
        return userId;
    } catch (err) {
        console.error('createUser error:', err);
        throw err;
    }
};

export const getUserByUsername = async (username: string) => {
    try {
        return await getQuery('SELECT * FROM users WHERE username = ?', [username]);
    } catch (err) {
        console.error('getUserByUsername error:', err);
        throw err;
    }
};

export const getUserById = async (userId: string) => {
    try {
        return await getQuery('SELECT * FROM users WHERE id = ?', [userId]);
    } catch (err) {
        console.error('getUserById error:', err);
        throw err;
    }
};

export const updateUserOnlineStatus = async (userId: string, isOnline: boolean) => {
    try {
        await runQuery(
            'UPDATE users SET is_online = ?, last_seen = CURRENT_TIMESTAMP WHERE id = ?',
            [isOnline ? 1 : 0, userId]
        );
    } catch (err) {
        console.error('updateUserOnlineStatus error:', err);
        throw err;
    }
};

export const searchUsers = async (query: string, currentUserId: string) => {
    try {
        return await allQuery(
            `SELECT id, username, display_name, is_online, last_seen
             FROM users
             WHERE (username LIKE ? OR display_name LIKE ?)
             AND id != ?
             LIMIT 20`,
            [`%${query}%`, `%${query}%`, currentUserId]
        );
    } catch (err) {
        console.error('searchUsers error:', err);
        throw err;
    }
};

export const getOnlineUsers = async (currentUserId: string) => {
    try {
        return await allQuery(
            `SELECT id, username, display_name, status_message, last_seen
             FROM users
             WHERE is_online = 1 AND id != ?
             ORDER BY last_seen DESC`,
            [currentUserId]
        );
    } catch (err) {
        console.error('getOnlineUsers error:', err);
        throw err;
    }
};

// Message functions
export const saveMessage = async (senderId: string, recipientId: string | null, content: string, messageType: string = 'text', groupId?: string, replyToId?: string) => {
    const messageId = uuidv4();
    try {
        await runQuery(
            `INSERT INTO messages (id, sender_id, recipient_id, group_id, content, message_type, reply_to_id)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [messageId, senderId, recipientId, groupId, content, messageType, replyToId]
        );
        return messageId;
    } catch (err) {
        console.error('saveMessage error:', err);
        throw err;
    }
};

export const getMessagesBetweenUsers = async (userId1: string, userId2: string, limit: number = 50, offset: number = 0) => {
    try {
        return await allQuery(
            `SELECT m.*, u.username as sender_username, u.display_name as sender_display_name
             FROM messages m
             JOIN users u ON m.sender_id = u.id
             WHERE ((m.sender_id = ? AND m.recipient_id = ?) OR (m.sender_id = ? AND m.recipient_id = ?))
             AND m.group_id IS NULL
             ORDER BY m.timestamp DESC
             LIMIT ? OFFSET ?`,
            [userId1, userId2, userId2, userId1, limit, offset]
        );
    } catch (err) {
        console.error('getMessagesBetweenUsers error:', err);
        throw err;
    }
};

export const getGroupMessages = async (groupId: string, limit: number = 50, offset: number = 0) => {
    try {
        return await allQuery(
            `SELECT m.*, u.username as sender_username, u.display_name as sender_display_name
             FROM messages m
             JOIN users u ON m.sender_id = u.id
             WHERE m.group_id = ?
             ORDER BY m.timestamp DESC
             LIMIT ? OFFSET ?`,
            [groupId, limit, offset]
        );
    } catch (err) {
        console.error('getGroupMessages error:', err);
        throw err;
    }
};

export const searchMessages = async (userId: string, query: string, limit: number = 20) => {
    try {
        return await allQuery(
            `SELECT m.*, u.username as sender_username, u.display_name as sender_display_name
             FROM messages m
             JOIN users u ON m.sender_id = u.id
             WHERE m.content LIKE ?
             AND (m.sender_id = ? OR m.recipient_id = ?)
             ORDER BY m.timestamp DESC
             LIMIT ?`,
            [`%${query}%`, userId, userId, limit]
        );
    } catch (err) {
        console.error('searchMessages error:', err);
        throw err;
    }
};

// Contact functions
export const addContact = async (userId: string, contactId: string) => {
    try {
        await runQuery(
            'INSERT OR REPLACE INTO user_contacts (id, user_id, contact_id, status) VALUES (?, ?, ?, ?)',
            [uuidv4(), userId, contactId, 'accepted']
        );
    } catch (err) {
        console.error('addContact error:', err);
        throw err;
    }
};

export const getContacts = async (userId: string) => {
    try {
        return await allQuery(
            `SELECT u.id, u.username, u.display_name, u.is_online, u.last_seen, u.status_message
             FROM user_contacts uc
             JOIN users u ON uc.contact_id = u.id
             WHERE uc.user_id = ? AND uc.status = 'accepted'
             ORDER BY u.is_online DESC, u.last_seen DESC`,
            [userId]
        );
    } catch (err) {
        console.error('getContacts error:', err);
        throw err;
    }
};

// File functions
export const saveFile = async (filename: string, originalName: string, mimeType: string, size: number, encryptedData: Buffer, encryptionKey: string, encryptionNonce: string, uploadedBy: string) => {
    const fileId = uuidv4();
    try {
        await runQuery(
            `INSERT INTO files (id, filename, original_name, mime_type, size, encrypted_data, encryption_key, encryption_nonce, uploaded_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [fileId, filename, originalName, mimeType, size, encryptedData, encryptionKey, encryptionNonce, uploadedBy]
        );
        return fileId;
    } catch (err) {
        console.error('saveFile error:', err);
        throw err;
    }
};

export const getFile = async (fileId: string) => {
    try {
        return await getQuery('SELECT * FROM files WHERE id = ?', [fileId]);
    } catch (err) {
        console.error('getFile error:', err);
        throw err;
    }
};

// Reaction functions
export const addReaction = async (messageId: string, userId: string, emoji: string) => {
    try {
        await runQuery(
            'INSERT OR REPLACE INTO message_reactions (id, message_id, user_id, emoji) VALUES (?, ?, ?, ?)',
            [uuidv4(), messageId, userId, emoji]
        );
    } catch (err) {
        console.error('addReaction error:', err);
        throw err;
    }
};

export const removeReaction = async (messageId: string, userId: string, emoji: string) => {
    try {
        await runQuery(
            'DELETE FROM message_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?',
            [messageId, userId, emoji]
        );
    } catch (err) {
        console.error('removeReaction error:', err);
        throw err;
    }
};

export const getMessageReactions = async (messageId: string) => {
    try {
        return await allQuery(
            `SELECT mr.emoji, COUNT(*) as count, GROUP_CONCAT(u.username) as users
             FROM message_reactions mr
             JOIN users u ON mr.user_id = u.id
             WHERE mr.message_id = ?
             GROUP BY mr.emoji`,
            [messageId]
        );
    } catch (err) {
        console.error('getMessageReactions error:', err);
        throw err;
    }
};

export const storePrekeyBundle = async (userId: string, prekeyBundle: any) => {
    try {
        // Store identity key
        await runQuery('UPDATE users SET identity_key = ? WHERE id = ?', [Buffer.from(prekeyBundle.identityKey), userId]);

        // Store prekeys
        for (const preKey of prekeyBundle.preKeys) {
            await runQuery(
                'INSERT INTO prekeys (user_id, key_id, public_key, private_key) VALUES (?, ?, ?, ?)',
                [userId, preKey.keyId, Buffer.from(preKey.publicKey), Buffer.from(preKey.privateKey)]
            );
        }

        // Store signed prekey
        await runQuery(
            'INSERT INTO signed_prekeys (user_id, key_id, public_key, private_key, signature) VALUES (?, ?, ?, ?, ?)',
            [userId, prekeyBundle.signedPreKey.keyId, Buffer.from(prekeyBundle.signedPreKey.publicKey), Buffer.from(prekeyBundle.signedPreKey.privateKey), Buffer.from(prekeyBundle.signedPreKey.signature)]
        );
    } catch (err) {
        console.error('storePrekeyBundle error:', err);
        throw err;
    }
};

export const getPrekeyBundle = async (userId: string) => {
    try {
        const userResult = await getQuery('SELECT identity_key FROM users WHERE id = ?', [userId]);
        const preKeysResult = await allQuery('SELECT key_id, public_key FROM prekeys WHERE user_id = ? ORDER BY created_at DESC LIMIT 1', [userId]);
        const signedPreKeyResult = await getQuery('SELECT key_id, public_key, signature FROM signed_prekeys WHERE user_id = ? ORDER BY created_at DESC LIMIT 1', [userId]);

        if (!userResult || preKeysResult.length === 0 || !signedPreKeyResult) {
            return null;
        }

        return {
            identityKey: userResult.identity_key,
            preKey: preKeysResult[0],
            signedPreKey: signedPreKeyResult
        };
    } catch (err) {
        console.error('getPrekeyBundle error:', err);
        throw err;
    }
};

// Password reset token functions
export const createPasswordResetToken = async (userId: string, token: string, expiresAt: Date) => {
    try {
        await runQuery(
            'INSERT INTO password_reset_tokens (id, user_id, token, expires_at) VALUES (?, ?, ?, ?)',
            [uuidv4(), userId, token, expiresAt.toISOString()]
        );
    } catch (err) {
        console.error('createPasswordResetToken error:', err);
        throw err;
    }
};

export const getPasswordResetToken = async (token: string) => {
    try {
        return await getQuery('SELECT * FROM password_reset_tokens WHERE token = ?', [token]);
    } catch (err) {
        console.error('getPasswordResetToken error:', err);
        throw err;
    }
};

export const markPasswordResetTokenUsed = async (token: string) => {
    try {
        await runQuery('UPDATE password_reset_tokens SET used = 1 WHERE token = ?', [token]);
    } catch (err) {
        console.error('markPasswordResetTokenUsed error:', err);
        throw err;
    }
};

export const updateUserPassword = async (userId: string, passwordHash: string) => {
    try {
        await runQuery('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, userId]);
    } catch (err) {
        console.error('updateUserPassword error:', err);
        throw err;
    }
};

// --- RBAC (Role-Based Access Control) helpers ---
export const setUserRole = async (userId: string, role: string, permissions?: string) => {
    try {
        await runQuery(
            'UPDATE users SET role = ?, permissions = ? WHERE id = ?',
            [role, permissions || null, userId]
        );
    } catch (err) {
        console.error('setUserRole error:', err);
        throw err;
    }
};

export const getUserRole = async (userId: string) => {
    try {
        const user = await getQuery('SELECT role, permissions FROM users WHERE id = ?', [userId]);
        return user ? { role: user.role, permissions: user.permissions } : null;
    } catch (err) {
        console.error('getUserRole error:', err);
        throw err;
    }
};

export const checkUserPermission = async (userId: string, permission: string) => {
    try {
        const user = await getQuery('SELECT role, permissions FROM users WHERE id = ?', [userId]);
        if (!user) return false;
        if (user.role === 'admin') return true; // admin bypass
        if (user.permissions) {
            const perms = user.permissions.split(',').map((p: string) => p.trim());
            return perms.includes(permission);
        }
        return false;
    } catch (err) {
        console.error('checkUserPermission error:', err);
        throw err;
    }
};

// --- Audit Logging ---
export const logAuditEvent = async (userId: string | null, action: string, details?: string) => {
    try {
        await runQuery(
            'INSERT INTO audit_logs (id, user_id, action, details) VALUES (?, ?, ?, ?)',
            [uuidv4(), userId, action, details || null]
        );
    } catch (err) {
        console.error('logAuditEvent error:', err);
        throw err;
    }
};
