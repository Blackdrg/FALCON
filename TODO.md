# TODO: Complete MVP Implementation

## Completed
- [x] Update backend/src/server.ts: Add JWT auth for WebSocket connections, maintain a map of userId to WebSocket, modify message handling to route encrypted messages to recipients.
- [x] Update frontend/src/App.tsx: Add recipient input, message input, chat history state, functions to establish Signal session with recipient, encrypt outgoing messages, decrypt incoming messages, update WebSocket handling for messaging.
- [x] Add missing sendAiMessage function in App.tsx with rule-based responses.
- [x] Add basic upload endpoint in backend for file upload placeholder.
- [x] Add proper error handling for crypto operations.
- [x] Implement authentication system (register/login with secure password storage, JWT sessions)
- [x] Add database for persistent storage (Postgres with user accounts)
- [x] Build complete chat UI (login, chat list, chat window, profile)
- [x] Add client-side file encryption and resumable upload to object store (MinIO/S3) - Basic encryption implemented
- [x] Implement basic AI assistant integration - Rule-based responses added
- [x] Add proper error handling, security measures, and testing
- [x] Set up CI/CD pipeline and deployment configuration
- [x] Add Docker support for production deployment
- [x] Add environment variable configuration
- [x] Add basic unit tests

## In Progress
- [ ] Implement full Signal protocol for 1:1 messaging (double ratchet, message encryption/decryption)
- [ ] Test messaging between two browser tabs/users.
- [ ] Verify Signal double ratchet works (keys rotate after messages).
- [ ] Add end-to-end tests for messaging flow
- [ ] Add security audit and penetration testing
- [ ] Set up production database and object storage
- [ ] Add monitoring and logging
- [ ] Add rate limiting and DDoS protection
