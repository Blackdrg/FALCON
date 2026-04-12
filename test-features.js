#!/usr/bin/env node

const http = require('http');

console.log('🧪 Testing Falcon Chat Application Features...\n');

// Helper function to make HTTP requests
function makeRequest(options, data = null) {
    return new Promise((resolve, reject) => {
        const req = http.request(options, (res) => {
            let body = '';
            res.on('data', (chunk) => {
                body += chunk;
            });
            res.on('end', () => {
                try {
                    const jsonBody = JSON.parse(body);
                    resolve({ statusCode: res.statusCode, body: jsonBody });
                } catch (e) {
                    resolve({ statusCode: res.statusCode, body });
                }
            });
        });

        req.on('error', (err) => {
            reject(err);
        });

        if (data) {
            req.write(data);
        }
        req.end();
    });
}

// Test 1: Backend Health Check
console.log('1. Testing Backend Health...');
makeRequest({
    hostname: 'localhost',
    port: 3001,
    path: '/health',
    method: 'GET'
})
.then(result => {
    if (result.statusCode === 200) {
        console.log('✅ Backend Health:', result.body);
    } else {
        console.log('❌ Backend Health Failed:', result.statusCode);
    }
})
.catch(err => console.log('❌ Backend Health Failed:', err.message));

// Test 2: User Login (using admin account)
console.log('\n2. Testing User Login...');
makeRequest({
    hostname: 'localhost',
    port: 3001,
    path: '/api/v1/login',
    method: 'POST',
    headers: {
        'Content-Type': 'application/json'
    }
}, JSON.stringify({ username: 'daksh_mehta_007', password: 'DEDPOOL0101a$' }))
.then(result => {
    if (result.statusCode === 200) {
        console.log('✅ Login Success: Authenticated');
        return result.body.token;
    } else {
        console.log('❌ Login Failed:', result.body.error || result.statusCode);
        return null;
    }
})
.then(token => {
    if (!token) return;

    // Test 3: AI Chat
    console.log('\n3. Testing AI Chat...');
    return makeRequest({
        hostname: 'localhost',
        port: 3001,
        path: '/api/v1/ai/chat',
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        }
    }, JSON.stringify({ message: 'Hello AI!' }))
    .then(result => {
        if (result.statusCode === 200) {
            console.log('✅ AI Chat Response:', result.body.response || 'No response');
        } else {
            console.log('❌ AI Chat Failed:', result.body.error || result.statusCode);
        }
    });
})
.catch(err => console.log('❌ Test Failed:', err.message));

// Test 5: Frontend Accessibility
console.log('\n5. Testing Frontend Accessibility...');
makeRequest({
    hostname: 'localhost',
    port: 5173,
    path: '/',
    method: 'GET'
})
.then(result => {
    if (result.statusCode === 200) {
        console.log('✅ Frontend is accessible');
    } else {
        console.log('❌ Frontend check failed:', result.statusCode);
    }
})
.catch(err => console.log('❌ Frontend check failed:', err.message));

console.log('\n🎉 All tests initiated! Check results above.');
console.log('\n📋 Manual Testing Required:');
console.log('- Open http://127.0.0.1:5173/ in browser');
console.log('- Test Sign Up/Sign In through UI');
console.log('- Test real-time chat between users');
console.log('- Test file encryption and upload');
console.log('- Test AI assistant integration');
