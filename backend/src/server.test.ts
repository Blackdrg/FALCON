import request from 'supertest';
import app from '../src/server';
import { getUserByUsername } from '../src/db';

describe('API Tests', () => {
    test('POST /prekey_bundle stores prekey bundle', async () => {
        const username = 'testuser1';
        await request(app).post('/api/v1/register').send({ username, password: 'testpass' });
        const user = await getUserByUsername(username);
        const userId = user.id;
        const prekeyBundle = {
            identityKey: [1,2,3],
            preKeys: [{ keyId: 1, publicKey: [4,5,6], privateKey: [7,8,9] }],
            signedPreKey: { keyId: 1, publicKey: [10,11,12], privateKey: [13,14,15], signature: [16,17,18] }
        };
        const response = await request(app)
            .post('/prekey_bundle')
            .send({ userId, prekeyBundle });
        expect([200,201]).toContain(response.status);
        expect(response.body.success).toBe(true);
    });

    test('GET /prekey_bundle/:userId returns prekey bundle if exists', async () => {
        const username = 'testuser1';
        await request(app).post('/api/v1/register').send({ username, password: 'testpass' });
        const user = await getUserByUsername(username);
        const userId = user.id;
        const prekeyBundle = {
            identityKey: [1,2,3],
            preKeys: [{ keyId: 1, publicKey: [4,5,6], privateKey: [7,8,9] }],
            signedPreKey: { keyId: 1, publicKey: [10,11,12], privateKey: [13,14,15], signature: [16,17,18] }
        };
        await request(app).post('/prekey_bundle').send({ userId, prekeyBundle });
        const response = await request(app)
            .get(`/prekey_bundle/${userId}`);
        expect(response.status).toBe(200);
        expect(response.body.identityKey).toBeDefined();
        expect(response.body.preKey).toBeDefined();
        expect(response.body.signedPreKey).toBeDefined();
    });

    test('End-to-end: two users exchange prekey bundles', async () => {
        const usernameA = 'userA';
        const usernameB = 'userB';
        await request(app).post('/api/v1/register').send({ username: usernameA, password: 'testpass' });
        await request(app).post('/api/v1/register').send({ username: usernameB, password: 'testpass' });
        const userA = await getUserByUsername(usernameA);
        const userB = await getUserByUsername(usernameB);
        const userIdA = userA.id;
        const userIdB = userB.id;
        const prekeyBundleA = {
            identityKey: [1,2,3],
            preKeys: [{ keyId: 1, publicKey: [4,5,6], privateKey: [7,8,9] }],
            signedPreKey: { keyId: 1, publicKey: [10,11,12], privateKey: [13,14,15], signature: [16,17,18] }
        };
        const prekeyBundleB = {
            identityKey: [21,22,23],
            preKeys: [{ keyId: 2, publicKey: [24,25,26], privateKey: [27,28,29] }],
            signedPreKey: { keyId: 2, publicKey: [30,31,32], privateKey: [33,34,35], signature: [36,37,38] }
        };
        await request(app).post('/prekey_bundle').send({ userId: userIdA, prekeyBundle: prekeyBundleA });
        await request(app).post('/prekey_bundle').send({ userId: userIdB, prekeyBundle: prekeyBundleB });
        const resA = await request(app).get(`/prekey_bundle/${userIdB}`);
        const resB = await request(app).get(`/prekey_bundle/${userIdA}`);
        expect(resA.status).toBe(200);
        expect(resB.status).toBe(200);
    });

    test('GET /api/v1/prekeys/:userId returns 404 for non-existent user', async () => {
        const response = await request(app).get('/api/v1/prekeys/nonexistent');
        expect(response.status).toBe(404);
        expect(response.body.error).toBe('Prekey bundle not found');
    });

    test('POST /api/v1/register requires username and password', async () => {
        const response = await request(app).post('/api/v1/register').send({});
        expect(response.status).toBe(400);
        expect(response.body.error).toBe('Username and password required');
    });

    test('POST /api/v1/login requires username and password', async () => {
        const response = await request(app).post('/api/v1/login').send({});
        expect(response.status).toBe(400);
        expect(response.body.error).toBe('Username and password required');
    });

    test('POST /api/v1/ai/chat requires message', async () => {
        const response = await request(app).post('/api/v1/ai/chat').send({});
        expect(response.status).toBe(400);
        expect(response.body.error).toBe('Message required');
    });

    test('POST /api/v1/ai/chat returns response for hello', async () => {
        const response = await request(app).post('/api/v1/ai/chat').send({ message: 'hello' });
        expect(response.status).toBe(200);
        expect(response.body.response).toContain('Hello');
    });
});