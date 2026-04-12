import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import logger from './logger';
import multer from 'multer';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { WebSocketServer } from 'ws';
import { IncomingMessage } from 'http';
import nodemailer from 'nodemailer';
import {
  setupDatabase,
  createUser,
  getUserByUsername,
  getUserById,
  updateUserOnlineStatus,
  searchUsers,
  getOnlineUsers,
  saveMessage,
  getMessagesBetweenUsers,
  getGroupMessages,
  searchMessages,
  addContact,
  getContacts,
  saveFile,
  getFile,
  addReaction,
  removeReaction,
  getMessageReactions,
    storePrekeyBundle,
    getPrekeyBundle,
    createPasswordResetToken,
    getPasswordResetToken,
    markPasswordResetTokenUsed,
    updateUserPassword
} from './db';
import path from 'path';
import fs from 'fs';

const app = express();
app.use(helmet());
// Basic rate limiting: 100 requests per 15 minutes per IP
app.use(rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    standardHeaders: true,
    legacyHeaders: false,
}));
app.use((req, res, next) => {
    logger.info(`${req.method} ${req.url}`);
    next();
});
app.use(cors({
    origin: true,
    credentials: true
}));
app.use(express.json());
const port = parseInt(process.env.PORT || '3002');
const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key';

// Configure multer for file uploads
const upload = multer({ storage: multer.memoryStorage() });


// Health check endpoint
app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ...existing endpoints and logic...

// Signal Prekey Bundle Endpoints
app.post('/prekey_bundle', async (req, res) => {
    try {
        const { userId, prekeyBundle } = req.body;
        if (!userId || !prekeyBundle) {
            return res.status(400).json({ error: 'Missing userId or prekeyBundle' });
        }
        await storePrekeyBundle(userId, prekeyBundle);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: 'Failed to store prekey bundle' });
    }
});

app.get('/prekey_bundle/:userId', async (req, res) => {
    try {
        const { userId } = req.params;
        const bundle = await getPrekeyBundle(userId);
        if (!bundle) {
            return res.status(404).json({ error: 'Prekey bundle not found' });
        }
        res.json(bundle);
    } catch (err) {
        res.status(500).json({ error: 'Failed to fetch prekey bundle' });
    }
});

// Start HTTP server only if not in test environment
if (process.env.NODE_ENV !== 'test') {
    // Start HTTP server
    const server = app.listen(port, '0.0.0.0', async () => {
        console.log(`Backend server running on http://0.0.0.0:${port}`);
        await setupDatabase();
    });

    // WebSocket server for messaging
    const wss = new WebSocketServer({ server, path: '/realtime' });
    const userSockets = new Map<string, WebSocket>();
    const typingUsers = new Map<string, Set<string>>(); // recipient -> Set of typing users

    wss.on('connection', (ws: any, request: IncomingMessage) => {
        const url = new URL(request.url || '', 'http://localhost');
        const token = url.searchParams.get('token');

        if (!token) {
            ws.close(1008, 'Missing token');
            return;
        }

        try {
            const decoded = jwt.verify(token, JWT_SECRET) as { userId: string; username: string };
            const userId = decoded.userId;
            userSockets.set(userId, ws);

            // Update online status
            updateUserOnlineStatus(userId, true);

            console.log(`WebSocket connection established for user: ${userId}`);

            ws.on('message', async (message: Buffer) => {
                try {
                    const data = JSON.parse(message.toString());
                    const { to, encryptedMessage, type = 'text', replyToId } = data;

                    if (type === 'typing_start') {
                        // Handle typing indicators
                        if (!typingUsers.has(to)) {
                            typingUsers.set(to, new Set());
                        }
                        typingUsers.get(to)!.add(userId);

                        // Notify recipient
                        const recipientWs = userSockets.get(to);
                        if (recipientWs && recipientWs.readyState === WebSocket.OPEN) {
                            recipientWs.send(JSON.stringify({
                                type: 'typing',
                                from: userId,
                                isTyping: true
                            }));
                        }
                        return;
                    }

                    if (type === 'typing_stop') {
                        // Handle typing stop
                        if (typingUsers.has(to)) {
                            typingUsers.get(to)!.delete(userId);
                        }

                        // Notify recipient
                        const recipientWs = userSockets.get(to);
                        if (recipientWs && recipientWs.readyState === WebSocket.OPEN) {
                            recipientWs.send(JSON.stringify({
                                type: 'typing',
                                from: userId,
                                isTyping: false
                            }));
                        }
                        return;
                    }

                    // Save message to database
                    const messageId = await saveMessage(userId, to, encryptedMessage, type, undefined, replyToId);

                    const recipientWs = userSockets.get(to);
                    if (recipientWs && recipientWs.readyState === WebSocket.OPEN) {
                        recipientWs.send(JSON.stringify({
                            from: userId,
                            encryptedMessage,
                            messageId,
                            timestamp: new Date().toISOString(),
                            type
                        }));
                    } else {
                        console.log(`Recipient ${to} not connected`);
                    }
                } catch (error) {
                    console.error('Error parsing message:', error);
                }
            });

            ws.on('close', async () => {
                userSockets.delete(userId);
                // Update offline status
                await updateUserOnlineStatus(userId, false);
                console.log(`WebSocket connection closed for user: ${userId}`);
            });
        } catch (error) {
            ws.close(1008, 'Invalid token');
        }
    });
}



// Health check endpoint
// Password reset request endpoint
app.post('/api/v1/password-reset/request', async (req, res) => {
    const { email } = req.body;
    if (!email) {
        return res.status(400).json({ error: 'Email required' });
    }
    try {
        // Find user by email
        const user = await getUserByUsername(email) || (await getOnlineUsers('')).find((u: any) => u.email === email);
        if (!user) {
            // Do not reveal if email exists
            return res.json({ success: true });
        }
        // Generate token
        const token = require('crypto').randomBytes(32).toString('hex');
        const expiresAt = new Date(Date.now() + 1000 * 60 * 30); // 30 min
        await createPasswordResetToken(user.id, token, expiresAt);

        // Send email
        const transporter = nodemailer.createTransport({
            host: process.env.SMTP_HOST || 'smtp.ethereal.email',
            port: parseInt(process.env.SMTP_PORT || '587'),
            auth: {
                user: process.env.SMTP_USER || '',
                pass: process.env.SMTP_PASS || ''
            }
        });
        const resetUrl = `${process.env.FRONTEND_URL || 'http://localhost:5173'}/reset-password?token=${token}`;
        await transporter.sendMail({
            from: process.env.SMTP_FROM || 'no-reply@falcon.local',
            to: user.email,
            subject: 'Falcon Password Reset',
            text: `Reset your password: ${resetUrl}`,
            html: `<p>Reset your password: <a href="${resetUrl}">${resetUrl}</a></p>`
        });
        res.json({ success: true });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Failed to send reset email' });
    }
});

// Password reset confirm endpoint
app.post('/api/v1/password-reset/confirm', async (req, res) => {
    const { token, newPassword } = req.body;
    if (!token || !newPassword) {
        return res.status(400).json({ error: 'Token and new password required' });
    }
    try {
        const resetToken = await getPasswordResetToken(token);
        if (!resetToken || resetToken.used || new Date(resetToken.expires_at) < new Date()) {
            return res.status(400).json({ error: 'Invalid or expired token' });
        }
        const passwordHash = await bcrypt.hash(newPassword, 10);
        await updateUserPassword(resetToken.user_id, passwordHash);
        await markPasswordResetTokenUsed(token);
        res.json({ success: true });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Failed to reset password' });
    }
});
app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Prekey upload endpoint
app.post('/api/v1/prekeys', async (req, res) => {
    const { userId, prekeyBundle } = req.body;
    if (!userId || !prekeyBundle) {
        return res.status(400).json({ error: 'userId and prekeyBundle required' });
    }
    try {
        await storePrekeyBundle(userId, prekeyBundle);
        res.json({ success: true });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Fetch prekeys endpoint
app.get('/api/v1/prekeys/:userId', async (req, res) => {
    const { userId } = req.params;
    try {
        const prekeyBundle = await getPrekeyBundle(userId);
        if (!prekeyBundle) {
            return res.status(404).json({ error: 'Prekey bundle not found' });
        }
        res.json({
            identityKey: Array.from(prekeyBundle.identityKey),
            preKey: {
                keyId: prekeyBundle.preKey.key_id,
                publicKey: Array.from(prekeyBundle.preKey.public_key)
            },
            signedPreKey: {
                keyId: prekeyBundle.signedPreKey.key_id,
                publicKey: Array.from(prekeyBundle.signedPreKey.public_key),
                signature: Array.from(prekeyBundle.signedPreKey.signature)
            }
        });
    } catch (error: any) {
        // If the error is specifically about DB not initialized, treat as 500
        if (error && error.message && error.message.includes('Database not initialized')) {
            console.error(error);
            return res.status(500).json({ error: 'Internal server error' });
        }
        // If error is about not found, return 404
        if (error && error.message && (error.message.includes('not found') || error.message.includes('No such user'))) {
            return res.status(404).json({ error: 'Prekey bundle not found' });
        }
        // Otherwise, log and return 500
        console.error(error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Register endpoint
app.post('/api/v1/register', async (req, res) => {
    const { username, password, email } = req.body;
    if (!username || !password) {
        return res.status(400).json({ error: 'Username and password required' });
    }
    try {
        const existingUser = await getUserByUsername(username);
        if (existingUser) {
            return res.status(409).json({ error: 'Username already exists' });
        }
        const passwordHash = await bcrypt.hash(password, 10);
        const userId = await createUser(username, passwordHash, email);
        const token = jwt.sign({ userId, username }, JWT_SECRET);
        res.json({ token, userId });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Login endpoint
app.post('/api/v1/login', async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
        return res.status(400).json({ error: 'Username and password required' });
    }
    try {
        const user = await getUserByUsername(username);
        if (!user) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }
        if (!(await bcrypt.compare(password, user.password_hash))) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        // Update online status
        await updateUserOnlineStatus(user.id, true);

        const token = jwt.sign({ userId: user.id, username }, JWT_SECRET);
        res.json({ token, userId: user.id });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// File upload endpoint (placeholder - stores in memory for spike)
const uploadedFiles = new Map<string, { data: Buffer, nonce: Buffer, key: Buffer }>();
app.post('/api/v1/upload', upload.fields([
    { name: 'file', maxCount: 1 },
    { name: 'nonce', maxCount: 1 },
    { name: 'key', maxCount: 1 }
]), async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Unauthorized' });
    }

    try {
        const token = authHeader.substring(7);
        const decoded = jwt.verify(token, JWT_SECRET) as { userId: string };

        const files = req.files as { [fieldname: string]: Express.Multer.File[] };
        if (!files.file || !files.nonce || !files.key) {
            return res.status(400).json({ error: 'Missing file data' });
        }

        const file = files.file[0];
        const fileId = await saveFile(
            file.originalname,
            file.originalname,
            file.mimetype,
            file.size,
            file.buffer,
            files.key[0].buffer.toString(),
            files.nonce[0].buffer.toString(),
            decoded.userId
        );

        res.json({ fileId, message: 'File uploaded successfully' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Upload failed' });
    }
});

// File download endpoint
app.get('/api/v1/download/:fileId', async (req, res) => {
    const { fileId } = req.params;
    try {
        const file = await getFile(fileId);
        if (!file) {
            return res.status(404).json({ error: 'File not found' });
        }
        res.json({
            data: file.encrypted_data.toString('base64'),
            nonce: file.encryption_nonce,
            key: file.encryption_key,
            filename: file.original_name,
            mimeType: file.mime_type
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Download failed' });
    }
});

// User management endpoints
app.get('/api/v1/users/search', async (req, res) => {
    const { q } = req.query;
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Unauthorized' });
    }

    try {
        const token = authHeader.substring(7);
        const decoded = jwt.verify(token, JWT_SECRET) as { userId: string };
        const users = await searchUsers(q as string, decoded.userId);
        res.json({ users });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Search failed' });
    }
});

app.get('/api/v1/users/online', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Unauthorized' });
    }

    try {
        const token = authHeader.substring(7);
        const decoded = jwt.verify(token, JWT_SECRET) as { userId: string };
        const users = await getOnlineUsers(decoded.userId);
        res.json({ users });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Failed to get online users' });
    }
});

app.get('/api/v1/users/:userId', async (req, res) => {
    const { userId } = req.params;
    try {
        const user = await getUserById(userId);
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        // Don't send sensitive information
        const { password_hash, ...userData } = user;
        res.json({ user: userData });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Failed to get user' });
    }
});

app.put('/api/v1/users/profile', async (req, res) => {
    const { displayName, statusMessage } = req.body;
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Unauthorized' });
    }

    try {
        const token = authHeader.substring(7);
        const decoded = jwt.verify(token, JWT_SECRET) as { userId: string };

        const db = require('./db').getDb();
        await db.run(
            'UPDATE users SET display_name = ?, status_message = ? WHERE id = ?',
            [displayName, statusMessage, decoded.userId]
        );

        res.json({ success: true });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Failed to update profile' });
    }
});

// Contact management endpoints
app.post('/api/v1/contacts/:contactId', async (req, res) => {
    const { contactId } = req.params;
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Unauthorized' });
    }
    try {
        const token = authHeader.substring(7);
        const decoded = jwt.verify(token, JWT_SECRET) as { userId: string };
        await addContact(decoded.userId, contactId);
        res.json({ success: true });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Failed to add contact' });
    }
});

// Logout endpoint to update online status
app.post('/api/v1/logout', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Unauthorized' });
    }

    try {
        const token = authHeader.substring(7);
        const decoded = jwt.verify(token, JWT_SECRET) as { userId: string };
        await updateUserOnlineStatus(decoded.userId, false);
        res.json({ success: true });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Logout failed' });
    }
});

// AI chat endpoint
app.post('/api/v1/ai/chat', async (req, res) => {
    const { message } = req.body;
    if (!message) {
        return res.status(400).json({ error: 'Message required' });
    }
    // Rule-based responses for MVP
    let response = 'I\'m sorry, I don\'t understand.';
    if (message.toLowerCase().includes('hello')) {
        response = 'Hello! How can I help you today?';
    } else if (message.toLowerCase().includes('help')) {
        response = 'I can assist with basic questions. What do you need?';
    } else if (message.toLowerCase().includes('time')) {
        response = `The current time is ${new Date().toLocaleTimeString()}.`;
    }
    res.json({ response });
});

// Export app for testing

// Initialize database in test mode
if (process.env.NODE_ENV === 'test') {
    (async () => {
        await setupDatabase();
    })();
}

export default app;
