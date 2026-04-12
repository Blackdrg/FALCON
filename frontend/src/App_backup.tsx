import React, { useState, useEffect, useRef } from 'react';
import sodium from 'libsodium-wrappers';

// Declare global libsignal
declare global {
    interface Window {
        libsignal: any;
    }
}

interface Message {
    id: string;
    from: string;
    message: string;
    timestamp: Date;
    type: 'text' | 'file' | 'system';
}

interface User {
    id: string;
    username: string;
    isOnline: boolean;
    lastSeen?: Date;
}

const App: React.FC = () => {
    // Auth states
    const [isLoggedIn, setIsLoggedIn] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [loginStatus, setLoginStatus] = useState('');
    const [userId, setUserId] = useState('');
    const [token, setToken] = useState('');
    const [currentUser, setCurrentUser] = useState<User | null>(null);

    // Chat states
    const [recipient, setRecipient] = useState('');
    const [message, setMessage] = useState('');
    const [chatHistory, setChatHistory] = useState<Message[]>([]);
    const [sessions, setSessions] = useState(new Map<string, any>());
    const [ws, setWs] = useState<WebSocket | null>(null);
    const [isConnected, setIsConnected] = useState(false);

    // File upload states
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [uploadStatus, setUploadStatus] = useState('');
    const [isUploading, setIsUploading] = useState(false);

    // AI states
    const [aiMessage, setAiMessage] = useState('');
    const [aiResponse, setAiResponse] = useState('');
    const [isAiLoading, setIsAiLoading] = useState(false);

    // UI states
    const [activeTab, setActiveTab] = useState<'chat' | 'files' | 'ai' | 'settings'>('chat');
    const [showUserList, setShowUserList] = useState(false);
    const [status, setStatus] = useState('');

    // Refs
    const chatContainerRef = useRef<HTMLDivElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    // Helper functions
    const addMessage = (from: string, message: string, type: 'text' | 'file' | 'system' = 'text') => {
        const newMessage: Message = {
            id: Date.now().toString() + Math.random(),
            from,
            message,
            timestamp: new Date(),
            type
        };
        setChatHistory(prev => [...prev, newMessage]);
    };

    const addSystemMessage = (message: string) => {
        addMessage('system', message, 'system');
    };

    // Auto-scroll to bottom of chat
    useEffect(() => {
        if (chatContainerRef.current) {
            chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
        }
    }, [chatHistory]);

    // WebSocket connection management
    useEffect(() => {
        if (token) {
            const newWs = new WebSocket(`ws://localhost:3000/realtime?token=${token}`);
            newWs.onopen = () => {
                setIsConnected(true);
                addSystemMessage('Connected to chat server');
            };
            newWs.onmessage = async (event) => {
                try {
                    const data = JSON.parse(event.data);
                    const { from, encryptedMessage } = data;

                    let sessionData = sessions.get(from);
                    if (!sessionData) {
                        await establishSession(from);
                        sessionData = sessions.get(from);
                    }

                    let decrypted: string;
                    if (encryptedMessage.type === 3) { // PreKeyWhisperMessage
                        decrypted = await sessionData.cipher.decryptPreKeyWhisperMessage(
                            new Uint8Array(encryptedMessage.body),
                            encryptedMessage.registrationId,
                            encryptedMessage.preKeyId,
                            encryptedMessage.signedPreKeyId,
                            new Uint8Array(encryptedMessage.baseKey)
                        );
                    } else { // WhisperMessage
                        decrypted = await sessionData.cipher.decryptWhisperMessage(
                            new Uint8Array(encryptedMessage.body),
                            encryptedMessage.registrationId
                        );
                    }

                    addMessage(from, decrypted, 'text');
                } catch (error) {
                    console.error('Error decrypting message:', error);
                    addSystemMessage('Failed to decrypt message');
                }
            };
            newWs.onclose = () => {
                setIsConnected(false);
                addSystemMessage('Disconnected from chat server');
            };
            newWs.onerror = (error) => {
                console.error('WebSocket error:', error);
                addSystemMessage('Connection error');
            };
            setWs(newWs);

            return () => newWs.close();
        }
    }, [token, sessions]);

    const generateKeys = async () => {
        if (!userId) {
            setStatus('Please login first');
            return;
        }

        setIsLoading(true);
        try {
            // Initialize Signal Protocol Store (in-memory for spike)
            const store = new window.libsignal.SignalProtocolStore();

            // Generate identity key pair
            const identityKeyPair = await window.libsignal.KeyHelper.generateIdentityKeyPair();
            await store.put('identityKey', identityKeyPair);

            // Generate registration ID
            const registrationId = await window.libsignal.KeyHelper.generateRegistrationId();
            await store.put('registrationId', registrationId);

            // Generate prekeys
            const preKeys = await window.libsignal.KeyHelper.generatePreKeys(0, 10);
            for (const preKey of preKeys) {
                await store.storePreKey(preKey.keyId, preKey.keyPair);
            }

            // Generate signed prekey
            const signedPreKey = await window.libsignal.KeyHelper.generateSignedPreKey(identityKeyPair, 1);
            await store.storeSignedPreKey(signedPreKey.keyId, signedPreKey.keyPair);

            // Prepare prekey bundle
            const prekeyBundle = {
                identityKey: identityKeyPair.pubKey,
                registrationId,
                preKeys: preKeys.map(pk => ({ keyId: pk.keyId, publicKey: pk.keyPair.pubKey })),
                signedPreKey: {
                    keyId: signedPreKey.keyId,
                    publicKey: signedPreKey.keyPair.pubKey,
                    signature: signedPreKey.signature
                }
            };

            // Upload prekey bundle to backend
            const response = await fetch('http://localhost:3000/prekey_bundle', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ userId, prekeyBundle })
            });

            if (response.ok) {
                setStatus('✅ Keys generated and uploaded successfully!');
                addSystemMessage('Encryption keys configured');
            } else {
                setStatus('❌ Failed to upload prekeys');
            }
        } catch (error) {
            console.error(error);
            setStatus('❌ Error generating keys');
        } finally {
            setIsLoading(false);
        }
    };

    const establishSession = async (recipientId: string) => {
        try {
            // Fetch prekeys from backend
            const response = await fetch(`http://localhost:3000/prekey_bundle/${recipientId}`);
            const prekeyBundle = await response.json();

            // Initialize Signal Protocol Store (in-memory for spike)
            const store = new window.libsignal.SignalProtocolStore();

            // Generate identity key pair for session
            const identityKeyPair = await window.libsignal.KeyHelper.generateIdentityKeyPair();
            await store.put('identityKey', identityKeyPair);

            // Generate registration ID
            const registrationId = await window.libsignal.KeyHelper.generateRegistrationId();
            await store.put('registrationId', registrationId);

            // Create session builder
            const sessionBuilder = new window.libsignal.SessionBuilder(store, recipientId);

            // Process prekey bundle
            const preKeyBundle = {
                identityKey: new Uint8Array(prekeyBundle.identityKey),
                registrationId: prekeyBundle.registrationId,
                preKey: {
                    keyId: prekeyBundle.preKey.keyId,
                    publicKey: new Uint8Array(prekeyBundle.preKey.publicKey)
                },
                signedPreKey: {
                    keyId: prekeyBundle.signedPreKey.keyId,
                    publicKey: new Uint8Array(prekeyBundle.signedPreKey.publicKey),
                    signature: new Uint8Array(prekeyBundle.signedPreKey.signature)
                }
            };

            await sessionBuilder.processPreKeyBundle(preKeyBundle);

            // Create session cipher
            const sessionCipher = new window.libsignal.SessionCipher(store, recipientId);

            setSessions(prev => new Map(prev).set(recipientId, { cipher: sessionCipher, store }));
            addSystemMessage(`Secure session established with ${recipientId}`);
        } catch (error) {
            console.error('Error establishing session:', error);
            addSystemMessage('Failed to establish secure session');
        }
    };

    const sendMessage = async () => {
        if (!message.trim() || !recipient) {
            setStatus('Please enter a message and recipient');
            return;
        }

        let sessionData = sessions.get(recipient);
        if (!sessionData) {
            await establishSession(recipient);
            sessionData = sessions.get(recipient);
        }

        if (!sessionData) {
            setStatus('Failed to establish session');
            return;
        }

        try {
            const encrypted = await sessionData.cipher.encrypt(message);
            // Debug: log session state after encrypt
            if (sessionData.store && sessionData.store.store) {
                console.log('Session store (after encrypt):', JSON.stringify(sessionData.store.store));
            }
            // Send via WebSocket
            if (ws && ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ to: recipient, encryptedMessage: encrypted }));
                addMessage('me', message, 'text');
                setMessage('');
            } else {
                setStatus('Not connected to chat server');
            }
        } catch (error) {
            console.error('Error sending message:', error);
            setStatus('Failed to send message');
        }
    };

    const encryptAndUploadFile = async () => {
        if (!selectedFile) {
            setUploadStatus('Please select a file first');
            return;
        }

        setIsUploading(true);
        setUploadStatus('Encrypting file...');

        try {
            await sodium.ready;
            const fileData = await selectedFile.arrayBuffer();
            const key = sodium.crypto_secretbox_keygen();
            const nonce = sodium.randombytes_buf(sodium.crypto_secretbox_NONCEBYTES);
            const encrypted = sodium.crypto_secretbox_easy(new Uint8Array(fileData), nonce, key);

            setUploadStatus('Uploading...');

            // Upload encrypted file to backend
            const formData = new FormData();
            formData.append('file', new Blob([encrypted]), selectedFile.name + '.encrypted');
            formData.append('nonce', new Blob([nonce]));
            formData.append('key', new Blob([key])); // In real app, key should be encrypted with recipient's public key

            const response = await fetch('http://localhost:3000/api/v1/upload', {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` },
                body: formData
            });

            if (response.ok) {
                const data = await response.json();
                setUploadStatus('✅ File encrypted and uploaded successfully!');
                addMessage('me', `📎 File uploaded: ${selectedFile.name}`, 'file');
                setSelectedFile(null);
                if (fileInputRef.current) {
                    fileInputRef.current.value = '';
                }
            } else {
                setUploadStatus('❌ Upload failed');
            }
        } catch (error) {
            console.error(error);
            setUploadStatus('❌ Encryption/upload error');
        } finally {
            setIsUploading(false);
        }
    };

    const sendAiMessage = async () => {
        if (!aiMessage.trim()) return;

        setIsAiLoading(true);
        try {
            const response = await fetch('http://localhost:3000/api/v1/ai/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message: aiMessage })
            });
            const data = await response.json();
            setAiResponse(data.response);
            addMessage('ai', data.response, 'text');
        } catch (error) {
            console.error(error);
            setAiResponse('Sorry, I\'m having trouble connecting right now.');
        } finally {
            setIsAiLoading(false);
        }
    };

    const handleLogin = async () => {
        if (!username || !password) {
            setLoginStatus('Please enter username and password');
            return;
        }

        setIsLoading(true);
        try {
            const response = await fetch('http://localhost:3000/api/v1/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password })
            });
            const data = await response.json();
            if (response.ok) {
                setToken(data.token);
                setUserId(data.userId);
                setCurrentUser({ id: data.userId, username, isOnline: true });
                setIsLoggedIn(true);
                setLoginStatus('');
                addSystemMessage('Welcome to Falcon Chat! 🔒');
            } else {
                setLoginStatus(data.error || 'Login failed');
            }
        } catch (error) {
            console.error(error);
            setLoginStatus('Login error - please check your connection');
        } finally {
            setIsLoading(false);
        }
    };

    const handleRegister = async () => {
        if (!username || !password) {
            setLoginStatus('Please enter username and password');
            return;
        }

        if (password.length < 6) {
            setLoginStatus('Password must be at least 6 characters');
            return;
        }

        setIsLoading(true);
        try {
            const response = await fetch('http://localhost:3000/api/v1/register', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password })
            });
            const data = await response.json();
            if (response.ok) {
                setToken(data.token);
                setUserId(data.userId);
                setCurrentUser({ id: data.userId, username, isOnline: true });
                setIsLoggedIn(true);
                setLoginStatus('');
                addSystemMessage('Account created successfully! Welcome to Falcon Chat! 🎉');
            } else {
                setLoginStatus(data.error || 'Registration failed');
            }
        } catch (error) {
            console.error(error);
            setLoginStatus('Registration error - please check your connection');
        } finally {
            setIsLoading(false);
        }
    };

    const handleLogout = () => {
        setIsLoggedIn(false);
        setToken('');
        setUserId('');
        setCurrentUser(null);
        setUsername('');
        setPassword('');
        setChatHistory([]);
        setSessions(new Map());
        if (ws) {
            ws.close();
        }
        setLoginStatus('');
        setStatus('');
    };

    if (!isLoggedIn) {
        return (
            <div className="min-h-screen gradient-bg flex items-center justify-center p-4">
                <div className="card w-full max-w-md fade-in">
                    <div className="text-center mb-8">
                        <div className="w-16 h-16 bg-gradient-to-r from-blue-500 to-purple-600 rounded-full flex items-center justify-center mx-auto mb-4">
                            <i className="fas fa-shield-alt text-white text-2xl"></i>
                        </div>
                        <h1 className="text-3xl font-bold text-gray-800 mb-2">Falcon Chat</h1>
                        <p className="text-gray-600">Privacy-first encrypted messaging</p>
                    </div>

                    <div className="space-y-4">
                        <div>
                            <input
                                type="text"
                                placeholder="Username"
                                value={username}
                                onChange={(e) => setUsername(e.target.value)}
                                className="input-field w-full"
                                disabled={isLoading}
                            />
                        </div>
                        <div>
                            <input
                                type="password"
                                placeholder="Password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                className="input-field w-full"
                                disabled={isLoading}
                                onKeyPress={(e) => e.key === 'Enter' && handleLogin()}
                            />
                        </div>

                        {loginStatus && (
                            <div className={`p-3 rounded-lg text-sm ${loginStatus.includes('success') || loginStatus.includes('Welcome')
                                ? 'bg-green-100 text-green-700'
                                : 'bg-red-100 text-red-700'
                                }`}>
                                {loginStatus}
                            </div>
                        )}

                        <div className="flex gap-3">
                            <button
                                onClick={handleLogin}
                                disabled={isLoading}
                                className="btn-primary flex-1 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {isLoading ? (
                                    <><i className="fas fa-spinner fa-spin mr-2"></i>Signing In...</>
                                ) : (
                                    'Sign In'
                                )}
                            </button>
                            <button
                                onClick={handleRegister}
                                disabled={isLoading}
                                className="btn-secondary flex-1 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                Sign Up
                            </button>
                        </div>
                    </div>

                    <div className="mt-6 pt-6 border-t border-gray-200">
                        <div className="flex items-center justify-center space-x-4 text-sm text-gray-500">
                            <span className="flex items-center">
                                <i className="fas fa-lock mr-1"></i>
                                End-to-end encrypted
                            </span>
                            <span className="flex items-center">
                                <i className="fas fa-shield-alt mr-1"></i>
                                Privacy-first
                            </span>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen chat-bg">
            {/* Header */}
            <header className="bg-white shadow-sm border-b border-gray-200">
                <div className="container mx-auto px-4 py-4">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-4">
                            <div className="w-10 h-10 bg-gradient-to-r from-blue-500 to-purple-600 rounded-full flex items-center justify-center">
                                <i className="fas fa-shield-alt text-white"></i>
                            </div>
                            <div>
                                <h1 className="text-xl font-bold text-gray-800">Falcon Chat</h1>
                                <p className="text-sm text-gray-500">Secure messaging</p>
                            </div>
                        </div>

                        <div className="flex items-center space-x-4">
                            <div className="flex items-center space-x-2">
                                <div className={`status-${isConnected ? 'online' : 'offline'}`}></div>
                                <span className="text-sm text-gray-600">
                                    {isConnected ? 'Connected' : 'Disconnected'}
                                </span>
                            </div>

                            <div className="flex items-center space-x-2">
                                <span className="text-sm text-gray-600">{currentUser?.username}</span>
                                <button
                                    onClick={handleLogout}
                                    className="text-gray-500 hover:text-gray-700 p-2 rounded-lg hover:bg-gray-100"
                                    title="Logout"
                                >
                                    <i className="fas fa-sign-out-alt"></i>
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            </header>

            <div className="container mx-auto px-4 py-6">
                <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
                    {/* Main Chat Area */}
                    <div className="lg:col-span-3">
                        <div className="card h-[600px] flex flex-col">
                            {/* Chat Header */}
                            <div className="border-b border-gray-200 pb-4 mb-4">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center space-x-3">
                                        <div className="w-10 h-10 bg-gray-300 rounded-full flex items-center justify-center">
                                            <i className="fas fa-user text-gray-600"></i>
                                        </div>
                                        <div>
                                            <h2 className="font-semibold text-gray-800">
                                                {recipient || 'Select a recipient'}
                                            </h2>
                                            <p className="text-sm text-gray-500">
                                                {recipient ? 'Online' : 'Choose who to chat with'}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="flex items-center space-x-2">
                                        <input
                                            type="text"
                                            placeholder="Recipient username"
                                            value={recipient}
                                            onChange={(e) => setRecipient(e.target.value)}
                                            className="input-field text-sm w-48"
                                        />
                                        <button
                                            onClick={() => setShowUserList(!showUserList)}
                                            className="p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg"
                                            title="User list"
                                        >
                                            <i className="fas fa-users"></i>
                                        </button>
                                    </div>
                                </div>
                            </div>

                            {/* Messages */}
                            <div
                                ref={chatContainerRef}
                                className="flex-1 overflow-y-auto p-4 space-y-4"
                            >
                                {chatHistory.length === 0 ? (
                                    <div className="text-center text-gray-500 mt-20">
                                        <i className="fas fa-comments text-4xl mb-4 text-gray-300"></i>
                                        <p className="text-lg">No messages yet</p>
                                        <p className="text-sm">Start a conversation by typing a message below</p>
                                    </div>
                                ) : (
                                    chatHistory.map((msg) => (
                                        <div key={msg.id} className={`flex ${msg.from === 'me' ? 'justify-end' : 'justify-start'}`}>
                                            {msg.type === 'system' ? (
                                                <div className="bg-yellow-100 text-yellow-800 px-3 py-1 rounded-full text-sm mx-auto">
                                                    <i className="fas fa-info-circle mr-1"></i>
                                                    {msg.message}
                                                </div>
                                            ) : (
                                                <div className={`max-w-xs lg:max-w-md ${msg.from === 'me' ? 'order-2' : 'order-1'}`}>
                                                    <div className={`message-bubble-${msg.from === 'me' ? 'sent' : 'received'}`}>
                                                        {msg.type === 'file' && <i className="fas fa-paperclip mr-2"></i>}
                                                        {msg.message}
                                                    </div>
                                                    <p className={`text-xs text-gray-500 mt-1 ${msg.from === 'me' ? 'text-right' : 'text-left'}`}>
                                                        {msg.timestamp.toLocaleTimeString()}
                                                    </p>
                                                </div>
                                            )}
                                        </div>
                                    ))
                                )}
                            </div>

                            {/* Message Input */}
                            <div className="border-t border-gray-200 pt-4">
                                <div className="flex items-end space-x-3">
                                    <button
                                        onClick={() => fileInputRef.current?.click()}
                                        className="p-3 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg"
                                        title="Attach file"
                                    >
                                        <i className="fas fa-paperclip"></i>
                                    </button>

                                    <div className="flex-1">
                                        <textarea
                                            placeholder="Type your message..."
                                            value={message}
                                            onChange={(e) => setMessage(e.target.value)}
                                            onKeyPress={(e) => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), sendMessage())}
                                            className="input-field w-full resize-none"
                                            rows={1}
                                            style={{ minHeight: '44px', maxHeight: '120px' }}
                                        />
                                    </div>

                                    <button
                                        onClick={sendMessage}
                                        disabled={!message.trim() || !recipient || !isConnected}
                                        className="btn-primary px-6 py-3 disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        <i className="fas fa-paper-plane"></i>
                                    </button>
                                </div>

                                {status && (
                                    <p className={`mt-2 text-sm ${status.includes('✅') ? 'text-green-600' : 'text-red-600'}`}>
                                        {status}
                                    </p>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Sidebar */}
                    <div className="space-y-4">
                        {/* Navigation Tabs */}
                        <div className="card">
                            <div className="flex space-x-1 mb-4">
                                {[
                                    { id: 'chat', icon: 'fas fa-comments', label: 'Chat' },
                                    { id: 'files', icon: 'fas fa-file', label: 'Files' },
                                    { id: 'ai', icon: 'fas fa-robot', label: 'AI' },
                                    { id: 'settings', icon: 'fas fa-cog', label: 'Settings' }
                                ].map((tab) => (
                                    <button
                                        key={tab.id}
                                        onClick={() => setActiveTab(tab.id as any)}
                                        className={`flex-1 py-2 px-3 rounded-lg text-sm font-medium transition-all ${activeTab === tab.id
                                            ? 'bg-blue-500 text-white'
                                            : 'text-gray-600 hover:bg-gray-100'
                                            }`}
                                    >
                                        <i className={`${tab.icon} mr-1`}></i>
                                        {tab.label}
                                    </button>
                                ))}
                            </div>

                            {/* Tab Content */}
                            {activeTab === 'files' && (
                                <div className="space-y-4">
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-2">
                                            Select File to Encrypt & Upload
                                        </label>
                                        <input
                                            ref={fileInputRef}
                                            type="file"
                                            onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                                            className="hidden"
                                        />
                                        <div
                                            onClick={() => fileInputRef.current?.click()}
                                            className="border-2 border-dashed border-gray-300 rounded-lg p-4 text-center cursor-pointer hover:border-blue-400 transition-colors"
                                        >
                                            {selectedFile ? (
                                                <div>
                                                    <i className="fas fa-file text-blue-500 text-2xl mb-2"></i>
                                                    <p className="text-sm font-medium">{selectedFile.name}</p>
                                                    <p className="text-xs text-gray-500">
                                                        {(selectedFile.size / 1024 / 1024).toFixed(2)} MB
                                                    </p>
                                                </div>
                                            ) : (
                                                <div>
                                                    <i className="fas fa-cloud-upload-alt text-gray-400 text-2xl mb-2"></i>
                                                    <p className="text-sm text-gray-600">Click to select file</p>
                                                    <p className="text-xs text-gray-500">Files are encrypted before upload</p>
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    <button
                                        onClick={encryptAndUploadFile}
                                        disabled={!selectedFile || isUploading}
                                        className="btn-success w-full disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        {isUploading ? (
                                            <><i className="fas fa-spinner fa-spin mr-2"></i>Encrypting...</>
                                        ) : (
                                            <><i className="fas fa-lock mr-2"></i>Encrypt & Upload</>
                                        )}
                                    </button>

                                    {uploadStatus && (
                                        <p className={`text-sm ${uploadStatus.includes('✅') ? 'text-green-600' : 'text-red-600'}`}>
                                            {uploadStatus}
                                        </p>
                                    )}
                                </div>
                            )}

                            {activeTab === 'ai' && (
                                <div className="space-y-4">
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-2">
                                            Ask AI Assistant
                                        </label>
                                        <textarea
                                            placeholder="How can I help you today?"
                                            value={aiMessage}
                                            onChange={(e) => setAiMessage(e.target.value)}
                                            onKeyPress={(e) => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), sendAiMessage())}
                                            className="input-field w-full resize-none"
                                            rows={3}
                                        />
                                    </div>

                                    <button
                                        onClick={sendAiMessage}
                                        disabled={!aiMessage.trim() || isAiLoading}
                                        className="btn-primary w-full disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        {isAiLoading ? (
                                            <><i className="fas fa-spinner fa-spin mr-2"></i>Thinking...</>
                                        ) : (
                                            <><i className="fas fa-robot mr-2"></i>Ask AI</>
                                        )}
                                    </button>

                                    {aiResponse && (
                                        <div className="bg-blue-50 p-3 rounded-lg">
                                            <p className="text-sm text-blue-800">{aiResponse}</p>
                                        </div>
                                    )}
                                </div>
                            )}

                            {activeTab === 'settings' && (
                                <div className="space-y-4">
                                    <div>
                                        <h3 className="font-medium text-gray-800 mb-3">Security Settings</h3>
                                        <button
                                            onClick={generateKeys}
                                            disabled={isLoading}
                                            className="btn-primary w-full disabled:opacity-50 disabled:cursor-not-allowed"
                                        >
                                            {isLoading ? (
                                                <><i className="fas fa-spinner fa-spin mr-2"></i>Generating...</>
                                            ) : (
                                                <><i className="fas fa-key mr-2"></i>Generate Keys</>
                                            )}
                                        </button>

                                        {status && (
                                            <p className={`mt-2 text-sm ${status.includes('✅') ? 'text-green-600' : 'text-red-600'}`}>
                                                {status}
                                            </p>
                                        )}
                                    </div>

                                    <div className="border-t border-gray-200 pt-4">
                                        <h3 className="font-medium text-gray-800 mb-3">Account</h3>
                                        <button
                                            onClick={handleLogout}
                                            className="w-full text-left p-3 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                        >
                                            <i className="fas fa-sign-out-alt mr-2"></i>
                                            Logout
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Connection Status */}
                        <div className="card">
                            <h3 className="font-medium text-gray-800 mb-3">Connection Status</h3>
                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <span className="text-sm text-gray-600">WebSocket</span>
                                    <div className="flex items-center space-x-2">
                                        <div className={`status-${isConnected ? 'online' : 'offline'}`}></div>
                                        <span className="text-sm text-gray-600">
                                            {isConnected ? 'Connected' : 'Disconnected'}
                                        </span>
                                    </div>
                                </div>

                                <div className="flex items-center justify-between">
                                    <span className="text-sm text-gray-600">Encryption</span>
                                    <div className="flex items-center space-x-2">
                                        <div className={`status-${sessions.size > 0 ? 'online' : 'offline'}`}></div>
                                        <span className="text-sm text-gray-600">
                                            {sessions.size > 0 ? 'Active' : 'Inactive'}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default App;

const generateKeys = async () => {
    if (!userId) {
        setStatus('Please enter a user ID');
        return;
    }

    try {
        // Initialize Signal Protocol Store (in-memory for spike)
        const store = new window.libsignal.SignalProtocolStore();

        // Generate identity key pair
        const identityKeyPair = await window.libsignal.KeyHelper.generateIdentityKeyPair();
        await store.put('identityKey', identityKeyPair);

        // Generate registration ID
        const registrationId = await window.libsignal.KeyHelper.generateRegistrationId();
        await store.put('registrationId', registrationId);

        // Generate prekeys
        const preKeys = await window.libsignal.KeyHelper.generatePreKeys(0, 10);
        for (const preKey of preKeys) {
            await store.storePreKey(preKey.keyId, preKey.keyPair);
        }

        // Generate signed prekey
        const signedPreKey = await window.libsignal.KeyHelper.generateSignedPreKey(identityKeyPair, 1);
        await store.storeSignedPreKey(signedPreKey.keyId, signedPreKey.keyPair);

        // Prepare prekey bundle
        const prekeyBundle = {
            identityKey: identityKeyPair.pubKey,
            registrationId,
            preKeys: preKeys.map(pk => ({ keyId: pk.keyId, publicKey: pk.keyPair.pubKey })),
            signedPreKey: {
                keyId: signedPreKey.keyId,
                publicKey: signedPreKey.keyPair.pubKey,
                signature: signedPreKey.signature
            }
        };

        // Upload prekey bundle to backend
        const response = await fetch('http://localhost:3000/api/v1/prekeys', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId, prekeyBundle })
        });

        if (response.ok) {
            setStatus('Keys generated and uploaded successfully!');
        } else {
            setStatus('Failed to upload prekeys');
        }
    } catch (error) {
        console.error(error);
        setStatus('Error generating keys');
    }
};

const testWebSocket = () => {
    setWsStatus('Connecting to WebSocket...');
    const ws = new WebSocket('ws://localhost:3000/realtime');

    ws.onopen = () => {
        setWsStatus('WebSocket connected. Sending test message...');
        ws.send('Hello from frontend!');
    };

    ws.onmessage = (event) => {
        setWsMessage(`Echoed: ${event.data}`);
        setWsStatus('Message received!');
    };

    ws.onclose = () => {
        setWsStatus('WebSocket connection closed');
    };

    ws.onerror = (error) => {
        console.error('WebSocket error:', error);
        setWsStatus('WebSocket error occurred');
    };
};

const encryptAndUploadFile = async () => {
    if (!selectedFile) {
        setUploadStatus('Please select a file first');
        return;
    }

    try {
        await sodium.ready;
        const fileData = await selectedFile.arrayBuffer();
        const key = sodium.crypto_secretbox_keygen();
        const nonce = sodium.randombytes_buf(sodium.crypto_secretbox_NONCEBYTES);
        const encrypted = sodium.crypto_secretbox_easy(new Uint8Array(fileData), nonce, key);

        // Upload encrypted file to backend (placeholder - need backend endpoint)
        const formData = new FormData();
        formData.append('file', new Blob([encrypted]), selectedFile.name + '.encrypted');
        formData.append('nonce', new Blob([nonce]));
        formData.append('key', new Blob([key])); // In real app, key should be encrypted with recipient's public key

        const response = await fetch('http://localhost:3000/api/v1/upload', {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` },
            body: formData
        });

        if (response.ok) {
            setUploadStatus('File encrypted and uploaded successfully!');
        } else {
            setUploadStatus('Upload failed');
        }
    } catch (error) {
        console.error(error);
        setUploadStatus('Encryption/upload error');
    }
};

const handleLogin = async () => {
    if (!username || !password) {
        setLoginStatus('Please enter username and password');
        return;
    }
    try {
        const response = await fetch('http://localhost:3000/api/v1/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password })
        });
        const data = await response.json();
        if (response.ok) {
            setToken(data.token);
            setUserId(data.userId);
            setIsLoggedIn(true);
            setLoginStatus('Login successful!');
        } else {
            setLoginStatus(data.error || 'Login failed');
        }
    } catch (error) {
        console.error(error);
        setLoginStatus('Login error');
    }
};

const handleRegister = async () => {
    if (!username || !password) {
        setLoginStatus('Please enter username and password');
        return;
    }
    try {
        const response = await fetch('http://localhost:3000/api/v1/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password })
        });
        const data = await response.json();
        if (response.ok) {
            setToken(data.token);
            setUserId(data.userId);
            setIsLoggedIn(true);
            setLoginStatus('Registration successful!');
        } else {
            setLoginStatus(data.error || 'Registration failed');
        }
    } catch (error) {
        console.error(error);
        setLoginStatus('Registration error');
    }
};

const sendAiMessage = async () => {
    if (!aiMessage.trim()) return;

    try {
        const response = await fetch('http://localhost:3000/api/v1/ai/chat', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ message: aiMessage })
        });
        const data = await response.json();
        if (response.ok) {
            setAiResponse(data.response);
        } else {
            setAiResponse('Error: ' + data.error);
        }
    } catch (error) {
        console.error(error);
        setAiResponse('Network error occurred');
    }
};

const establishSession = async (recipientId: string) => {
    try {
        // Fetch prekeys from backend
        const response = await fetch(`http://localhost:3000/api/v1/prekeys/${recipientId}`);
        const prekeyBundle = await response.json();

        // Initialize Signal Protocol Store (in-memory for spike)
        const store = new window.libsignal.SignalProtocolStore();

        // Generate identity key pair for session
        const identityKeyPair = await window.libsignal.KeyHelper.generateIdentityKeyPair();
        await store.put('identityKey', identityKeyPair);

        // Generate registration ID
        const registrationId = await window.libsignal.KeyHelper.generateRegistrationId();
        await store.put('registrationId', registrationId);

        // Create session builder
        const sessionBuilder = new window.libsignal.SessionBuilder(store, recipientId);

        // Process prekey bundle
        const preKeyBundle = {
            identityKey: new Uint8Array(prekeyBundle.identityKey),
            registrationId: prekeyBundle.registrationId,
            preKey: {
                keyId: prekeyBundle.preKey.keyId,
                publicKey: new Uint8Array(prekeyBundle.preKey.publicKey)
            },
            signedPreKey: {
                keyId: prekeyBundle.signedPreKey.keyId,
                publicKey: new Uint8Array(prekeyBundle.signedPreKey.publicKey),
                signature: new Uint8Array(prekeyBundle.signedPreKey.signature)
            }
        };

        await sessionBuilder.processPreKeyBundle(preKeyBundle);

        // Create session cipher
        const sessionCipher = new window.libsignal.SessionCipher(store, recipientId);

        setSessions(prev => new Map(prev).set(recipientId, { cipher: sessionCipher, store }));
    } catch (error) {
        console.error('Error establishing session:', error);
    }
};

const sendMessage = async () => {
    if (!recipient || !message) return;

    let sessionData = sessions.get(recipient);
    if (!sessionData) {
        await establishSession(recipient);
        sessionData = sessions.get(recipient);
    }

    try {
        const encrypted = await sessionData.cipher.encrypt(message);
        // Send via WebSocket
        if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ to: recipient, encryptedMessage: encrypted }));
            setChatHistory(prev => [...prev, { from: 'me', message }]);
            setMessage('');
        } else {
            console.error('WebSocket not connected');
        }
    } catch (error) {
        console.error('Error sending message:', error);
    }
};

useEffect(() => {
    if (token) {
        const newWs = new WebSocket(`ws://localhost:3000/realtime?token=${token}`);
        newWs.onopen = () => console.log('WebSocket connected');
        newWs.onmessage = async (event) => {
            try {
                const data = JSON.parse(event.data);
                const { from, encryptedMessage } = data;

                let sessionData = sessions.get(from);
                if (!sessionData) {
                    await establishSession(from);
                    sessionData = sessions.get(from);
                }

                let decrypted: string;
                    if (encryptedMessage.type === 3) { // PreKeyWhisperMessage
                        decrypted = await sessionData.cipher.decryptPreKeyWhisperMessage(
                            new Uint8Array(encryptedMessage.body),
                            encryptedMessage.registrationId,
                            encryptedMessage.preKeyId,
                            encryptedMessage.signedPreKeyId,
                            new Uint8Array(encryptedMessage.baseKey)
                        );
                    } else { // WhisperMessage
                        decrypted = await sessionData.cipher.decryptWhisperMessage(
                            new Uint8Array(encryptedMessage.body),
                            encryptedMessage.registrationId
                        );
                    }
                    // Debug: log session state after decrypt
                    if (sessionData.store && sessionData.store.store) {
                        console.log('Session store (after decrypt):', JSON.stringify(sessionData.store.store));
                    }

                setChatHistory(prev => [...prev, { from, message: decrypted }]);
            } catch (error) {
                console.error('Error decrypting message:', error);
            }
        };
        newWs.onclose = () => console.log('WebSocket closed');
        newWs.onerror = (error) => console.error('WebSocket error:', error);
        setWs(newWs);

        return () => newWs.close();
    }
}, [token, sessions]);
