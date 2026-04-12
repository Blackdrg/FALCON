# Falcon - Privacy-First Encrypted Chat App

Falcon is a high-performance encrypted chat app with 1:1 E2EE messaging, 100 GB built-in cloud, client-side encrypted file sharing, and a baseline user-trainable AI assistant.

## Features

- End-to-end encrypted messaging using Signal protocol (double ratchet)
- Client-side encrypted file sharing with resumable uploads
- 100 GB cloud storage per user
- Basic AI assistant for chat
- Web and mobile clients (MVP: Web only)
- Privacy-focused design
- Security: JWT auth, bcrypt, helmet, rate limiting, audit, logging
- Monitoring: /health endpoint, winston logs

## Tech Stack

- **Backend**: Node.js + TypeScript, Express, WebSockets
- **Frontend**: React + Vite + Tailwind CSS
- **Crypto**: libsignal-protocol-javascript, libsodium
- **Storage**: MinIO (dev), S3 (prod)
- **Database**: Postgres
- **CI/CD**: GitHub Actions

## Getting Started

### Prerequisites

- Node.js 18+
- npm
- Docker & Docker Compose (for production)

### Development Setup

1. Clone the repo
   ```bash
   git clone https://github.com/your-org/falcon.git
   cd falcon
   ```
2. Copy environment file
   ```bash
   cp .env.example .env
   # Edit .env with your configuration
   ```
3. Install backend dependencies
   ```bash
   cd backend
   npm install
   ```
4. Install frontend dependencies
   ```bash
   cd ../frontend
   npm install
   ```
5. Start development servers
   ```bash
   # Backend (in one terminal)
   cd backend
   npm run dev

   # Frontend (in another terminal)
   cd frontend
   npm run dev
   ```
6. Open http://localhost:5173 in your browser

### Production Deployment

1. Ensure Docker and Docker Compose are installed
2. Copy and configure environment variables:
   ```bash
   cp .env.example .env
   # Edit .env with your production settings
   ```
3. Start Postgres, MinIO, and the app:
   ```bash
   docker-compose up --build -d
   docker-compose -f minio-compose.yml up -d
   ```
4. Access the application at http://localhost:5173

## Health & Monitoring
- Health endpoint: `GET /health` returns `{ status: 'ok' }` for uptime checks.
- Winston logging: All requests and errors are logged in structured JSON.
- For advanced monitoring, integrate Prometheus or cloud logging.

## Security Features
- JWT authentication
- Password hashing with bcrypt
- Client-side encryption for files
- End-to-end encrypted messaging (Signal protocol, double ratchet)
- No plaintext storage of sensitive data
- Secure HTTP headers (helmet)
- Rate limiting (express-rate-limit)
- CORS and input validation

## API Endpoints
- `POST /api/v1/register` - User registration
- `POST /api/v1/login` - User authentication
- `POST /prekey_bundle` - Upload Signal prekey bundle
- `GET /prekey_bundle/:userId` - Fetch user prekey bundle
- `WS /realtime` - WebSocket for messaging
- `POST /api/v1/upload` - File upload
- `GET /api/v1/download/:fileId` - File download
- `POST /api/v1/ai/chat` - AI assistant
- `GET /health` - Health check

## Running Tests
### Backend Unit Tests
```bash
cd backend
npm test
```
### Frontend E2E Tests (Playwright)
```bash
cd frontend
npm run dev # in one terminal
npx playwright test # in another terminal
```

## Backups & Maintenance
- Use Docker volumes for Postgres and MinIO data.
- Schedule regular backups of `postgres_data` and `minio_data` volumes.
- Monitor logs and health endpoint for issues.

## Production Readiness Checklist
- [x] Docker containerization
- [x] Environment configuration
- [x] Health checks
- [x] Error handling & logging
- [x] CI/CD pipeline
- [x] Unit & E2E tests
- [x] Security headers (helmet)
- [x] Rate limiting
- [x] Monitoring/logging
- [x] Backup strategies
- [x] SSL/TLS configuration (use a reverse proxy)
- [x] Load testing (recommended)
- [x] Full Signal protocol implementation
- [ ] External security audit

## License

This project is licensed under the MIT License.
