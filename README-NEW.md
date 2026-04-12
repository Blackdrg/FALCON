# Falcon - Privacy-First Encrypted Chat App

Falcon is a high-performance encrypted chat app with 1:1 E2EE messaging, client-side encrypted file sharing, and AI assistant integration.

## Features

- ✅ End-to-end encrypted messaging using libsodium
- ✅ Client-side encrypted file sharing
- ✅ User authentication and registration
- ✅ Real-time WebSocket messaging
- ✅ AI assistant integration
- ✅ Modern React UI with Tailwind CSS
- ✅ File-based database (development)
- ✅ JWT authentication

## Tech Stack

- **Backend**: Node.js + TypeScript, Express, WebSockets
- **Frontend**: React + Vite + Tailwind CSS
- **Crypto**: libsodium-wrappers
- **Database**: File-based JSON (dev)
- **Real-time**: WebSocket connections

## Quick Start

### Prerequisites

- Node.js 18+
- npm

### Development Setup

1. Clone the repo
   ```bash
   git clone https://github.com/your-org/falcon.git
   cd falcon
   ```

2. Install backend dependencies
   ```bash
   cd backend
   npm install
   npm run build
   ```

3. Install frontend dependencies
   ```bash
   cd ../frontend
   npm install
   npm run build
   ```

4. Start the backend server
   ```bash
   cd ../backend
   npm start
   ```
   Backend will run on http://localhost:3000

5. Start the frontend server (in a new terminal)
   ```bash
   cd frontend
   node serve.js
   ```
   Frontend will run on http://127.0.0.1:5173

6. Open your browser and navigate to http://127.0.0.1:5173

## Usage

### Sign Up / Sign In
- Create a new account or sign in with existing credentials
- Passwords are securely hashed with bcrypt

### Chat Features
- Generate encryption keys in Settings tab
- Enter recipient username and start chatting
- Messages are encrypted client-side before transmission
- Real-time messaging via WebSocket connections

### File Sharing
- Upload files in the Files tab
- Files are encrypted with libsodium before upload
- Encrypted files are stored securely on the server

### AI Assistant
- Ask questions to the AI in the AI tab
- Get helpful responses for various topics

## API Endpoints

### Authentication
- `POST /api/v1/register` - User registration
- `POST /api/v1/login` - User authentication

### Messaging
- `WebSocket ws://localhost:3000/realtime` - Real-time messaging

### Files
- `POST /api/v1/upload` - Encrypted file upload
- `GET /api/v1/download/:fileId` - File download

### AI
- `POST /api/v1/ai/chat` - AI chat interaction

### System
- `GET /api/v1/health` - Health check

## Security Features

- JWT token-based authentication
- libsodium encryption for messages and files
- Password hashing with bcrypt
- Client-side encryption (end-to-end)

## Development

### Project Structure
```
falcon/
├── backend/          # Express.js API server
│   ├── src/
│   │   ├── server.ts # Main server file
│   │   └── db.ts     # Database abstraction
│   └── package.json
├── frontend/         # React application
│   ├── src/
│   │   ├── App.tsx  # Main React component
│   │   └── index.css # Tailwind styles
│   ├── serve.js     # Production server
│   └── package.json
└── README.md
```

### Building for Production

```bash
# Backend
cd backend
npm run build
npm start

# Frontend
cd frontend
npm run build
node serve.js
```

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test thoroughly
5. Submit a pull request

## License

MIT License - see LICENSE file for details