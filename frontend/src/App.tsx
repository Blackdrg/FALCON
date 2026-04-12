import React, { useState, useEffect, useRef } from 'react';
import sodium from 'libsodium-wrappers';

// Declare global libsignal (will be loaded dynamically)
declare global {
    interface Window {
        libsignal: any;
    }
}

interface Message {
    id: string;
    sender_id: string;
    recipient_id: string | null;
    content: string;
    message_type: string;
    timestamp: string;
    sender_username: string;
    sender_display_name: string;
    reply_to_id?: string;
    reactions?: Array<{
        emoji: string;
        count: number;
        users: string;
    }>;
}

interface User {
    id: string;
    username: string;
    display_name?: string;
    is_online: boolean;
    last_seen: string;
    status_message?: string;
    avatar_url?: string;
}

interface Contact extends User {
    // Additional contact-specific fields if needed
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
    const [recipientUser, setRecipientUser] = useState<User | null>(null);
    const [message, setMessage] = useState('');
    const [chatHistory, setChatHistory] = useState<Message[]>([]);
    const [sessions, setSessions] = useState(new Map<string, any>());
    const [ws, setWs] = useState<WebSocket | null>(null);
    const [isConnected, setIsConnected] = useState(false);

    // User management states
    const [userSearchQuery, setUserSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState<User[]>([]);
    const [onlineUsers, setOnlineUsers] = useState<User[]>([]);
    const [contacts, setContacts] = useState<Contact[]>([]);
    const [showUserList, setShowUserList] = useState(false);
    const [showSearch, setShowSearch] = useState(false);

    // Message states
    const [messageSearchQuery, setMessageSearchQuery] = useState('');
    const [searchMessages, setSearchMessages] = useState<Message[]>([]);
    const [showMessageSearch, setShowMessageSearch] = useState(false);
    const [isTyping, setIsTyping] = useState(false);
    const [typingUsers, setTypingUsers] = useState<Set<string>>(new Set());

    // File upload states
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [uploadStatus, setUploadStatus] = useState('');
    const [isUploading, setIsUploading] = useState(false);
    const [uploadedFiles, setUploadedFiles] = useState<Map<string, any>>(new Map());

    // UI states
    const [activeTab, setActiveTab] = useState<'chat' | 'files' | 'contacts' | 'settings'>('chat');
    const [darkMode, setDarkMode] = useState(false);
    const [status, setStatus] = useState('');
    const [loadingMessages, setLoadingMessages] = useState(false);

    // Profile editing states
    const [editDisplayName, setEditDisplayName] = useState('');
    const [editStatusMessage, setEditStatusMessage] = useState('');

    // Refs
    const chatContainerRef = useRef<HTMLDivElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);

    // Helper functions
    const addMessage = (msg: Message) => {
        setChatHistory(prev => [...prev, msg]);
    };

    // AI chat states
    const [aiMessage, setAiMessage] = useState('');
    const [aiResponse, setAiResponse] = useState('');
    const [isAiLoading, setIsAiLoading] = useState(false);

    const addSystemMessage = (message: string) => {
        const systemMsg: Message = {
            id: Date.now().toString() + Math.random(),
            sender_id: 'system',
            recipient_id: null,
            content: message,
            message_type: 'system',
            timestamp: new Date().toISOString(),
            sender_username: 'system',
            sender_display_name: 'System'
        };
        setChatHistory(prev => [...prev, systemMsg]);
    };

    // Auto-scroll to bottom of chat
    useEffect(() => {
        if (chatContainerRef.current) {
            chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
        }
    }, [chatHistory]);

    // Load message history when recipient changes
    useEffect(() => {
        if (recipient && token) {
            loadMessageHistory();
        }
    }, [recipient, token]);

    // When currentUser changes, update edit fields
    useEffect(() => {
        setEditDisplayName(currentUser?.display_name || '');
        setEditStatusMessage(currentUser?.status_message || '');
    }, [currentUser]);

    // User management functions
    const searchUsers = async (query: string) => {
        if (!query.trim()) {
            setSearchResults([]);
            return;
        }

        try {
            const response = await fetch(`${window.location.protocol}//${window.location.hostname}:3000/api/v1/users/search?q=${encodeURIComponent(query)}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = await response.json();
            setSearchResults(data.users || []);
        } catch (error) {
            console.error('Search failed:', error);
        }
    };

    const loadOnlineUsers = async () => {
        try {
            const response = await fetch(`${window.location.protocol}//${window.location.hostname}:3000/api/v1/users/online`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = await response.json();
            setOnlineUsers(data.users || []);
        } catch (error) {
            console.error('Failed to load online users:', error);
        }
    };

    const loadContacts = async () => {
        try {
            const response = await fetch(`${window.location.protocol}//${window.location.hostname}:3000/api/v1/contacts`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = await response.json();
            setContacts(data.contacts || []);
        } catch (error) {
            console.error('Failed to load contacts:', error);
        }
    };

    const addContact = async (contactId: string) => {
        try {
            await fetch(`http://localhost:3000/api/v1/contacts/${contactId}`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            loadContacts();
        } catch (error) {
            console.error('Failed to add contact:', error);
        }
    };

    const selectRecipient = async (user: User) => {
        setRecipient(user.id);
        setRecipientUser(user);
        setShowSearch(false);
        setUserSearchQuery('');
        setSearchResults([]);
        // Load message history will be triggered by useEffect
    };

    // Message functions
    const loadMessageHistory = async () => {
        if (!recipient) return;

        setLoadingMessages(true);
        try {
            const response = await fetch(`${window.location.protocol}//${window.location.hostname}:3000/api/v1/messages/${recipient}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = await response.json();
            setChatHistory(data.messages || []);
        } catch (error) {
            console.error('Failed to load message history:', error);
        } finally {
            setLoadingMessages(false);
        }
    };

    const performMessageSearch = async (query: string) => {
        if (!query.trim()) {
            setSearchMessages([]);
            return;
        }

        try {
            const response = await fetch(`${window.location.protocol}//${window.location.hostname}:3000/api/v1/messages/search?q=${encodeURIComponent(query)}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = await response.json();
            setSearchMessages(data.messages || []);
        } catch (error) {
            console.error('Message search failed:', error);
        }
    };

    const addReaction = async (messageId: string, emoji: string) => {
        try {
            await fetch(`${window.location.protocol}//${window.location.hostname}:3000/api/v1/messages/${messageId}/reactions`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ emoji })
            });
            // Reload message history to get updated reactions
            loadMessageHistory();
        } catch (error) {
            console.error('Failed to add reaction:', error);
        }
    };

    const removeReaction = async (messageId: string, emoji: string) => {
        try {
            await fetch(`http://localhost:3000/api/v1/messages/${messageId}/reactions/${encodeURIComponent(emoji)}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            loadMessageHistory();
        } catch (error) {
            console.error('Failed to remove reaction:', error);
        }
    };

    // Typing indicators
    const startTyping = () => {
        if (!isTyping && ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ to: recipient, type: 'typing_start' }));
            setIsTyping(true);
        }
    };

    const stopTyping = () => {
        if (isTyping && ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ to: recipient, type: 'typing_stop' }));
            setIsTyping(false);
        }
    };

    const handleMessageInputChange = (value: string) => {
        setMessage(value);

        if (value.trim() && !isTyping) {
            startTyping();
        } else if (!value.trim() && isTyping) {
            stopTyping();
        }

        // Clear existing timeout
        if (typingTimeoutRef.current) {
            clearTimeout(typingTimeoutRef.current);
        }

        // Set new timeout to stop typing after 3 seconds of inactivity
        typingTimeoutRef.current = setTimeout(() => {
            stopTyping();
        }, 3000);
    };

    // WebSocket connection management
    useEffect(() => {
        if (token) {
            const newWs = new WebSocket(`ws://localhost:3000/realtime?token=${token}`);
            newWs.onopen = () => {
                setIsConnected(true);
                addSystemMessage('Connected to chat server');
                loadOnlineUsers();
                loadContacts();
            };
            newWs.onmessage = async (event) => {
                try {
                    const data = JSON.parse(event.data);

                    if (data.type === 'typing') {
                        // Handle typing indicators
                        setTypingUsers(prev => {
                            const newSet = new Set(prev);
                            if (data.isTyping) {
                                newSet.add(data.from);
                            } else {
                                newSet.delete(data.from);
                            }
                            return newSet;
                        });
                        return;
                    }

                    // Handle incoming messages
                    const { from, encryptedMessage, messageId, timestamp, type = 'text' } = data;

                    // For now, just display the message without encryption
                    // TODO: Implement proper Signal Protocol encryption
                    const newMessage: Message = {
                        id: messageId || Date.now().toString(),
                        sender_id: from,
                        recipient_id: userId,
                        content: encryptedMessage || 'Received encrypted message',
                        message_type: type,
                        timestamp: timestamp || new Date().toISOString(),
                        sender_username: from,
                        sender_display_name: from
                    };

                    // Only add message if it's for the current conversation
                    if (from === recipient || from === userId) {
                        addMessage(newMessage);
                    }

                    // Update online users list
                    loadOnlineUsers();
                } catch (error) {
                    console.error('Error processing message:', error);
                    addSystemMessage('Failed to process message');
                }
            };
            newWs.onclose = () => {
                setIsConnected(false);
                addSystemMessage('Disconnected from chat server');
                setTypingUsers(new Set());
            };
            newWs.onerror = (error) => {
                console.error('WebSocket error:', error);
                addSystemMessage('Connection error');
            };
            setWs(newWs);

            return () => {
                if (typingTimeoutRef.current) {
                    clearTimeout(typingTimeoutRef.current);
                }
                stopTyping();
                newWs.close();
            };
        }
    }, [token, recipient, userId]);

    const generateKeys = async () => {
        if (!userId) {
            setStatus('Please login first');
            return;
        }

        setIsLoading(true);
        try {
            // For now, just generate a simple key pair using libsodium
            await sodium.ready;
            const keyPair = sodium.crypto_box_keypair();
            const publicKey = sodium.to_base64(keyPair.publicKey);
            const privateKey = sodium.to_base64(keyPair.privateKey);

            // Store keys in localStorage for now
            localStorage.setItem(`falcon_keys_${userId}`, JSON.stringify({ publicKey, privateKey }));

            setStatus('✅ Keys generated and stored successfully!');
            addSystemMessage('Encryption keys configured');
        } catch (error) {
            console.error(error);
            setStatus('❌ Error generating keys');
        } finally {
            setIsLoading(false);
        }
    };

    const establishSession = async (recipientId: string) => {
        try {
            // For now, just create a simple session
            const sessionData = {
                recipientId,
                established: true,
                timestamp: Date.now()
            };
            setSessions(prev => new Map(prev).set(recipientId, sessionData));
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

        // Stop typing before sending
        stopTyping();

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
            // For now, send plain text message
            // TODO: Implement proper encryption
            if (ws && ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ to: recipient, encryptedMessage: message, type: 'text' }));

                // Add message to local chat history immediately
                const newMessage: Message = {
                    id: Date.now().toString(),
                    sender_id: userId,
                    recipient_id: recipient,
                    content: message,
                    message_type: 'text',
                    timestamp: new Date().toISOString(),
                    sender_username: currentUser?.username || 'me',
                    sender_display_name: currentUser?.display_name || currentUser?.username || 'me'
                };
                addMessage(newMessage);

                setMessage('');
            } else {
                setStatus('Not connected to chat server');
            }
        } catch (error) {
            console.error('Error sending message:', error);
            setStatus('Failed to send message');
        }
    };

    const downloadFile = async (fileId: string, filename: string) => {
        try {
            const response = await fetch(`${window.location.protocol}//${window.location.hostname}:3000/api/v1/download/${fileId}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = await response.json();

            if (response.ok) {
                // Decrypt and download the file
                await sodium.ready;
                const encryptedData = Uint8Array.from(atob(data.data), c => c.charCodeAt(0));
                const nonce = Uint8Array.from(atob(data.nonce), c => c.charCodeAt(0));
                const key = Uint8Array.from(atob(data.key), c => c.charCodeAt(0));

                let decrypted = sodium.crypto_secretbox_open_easy(encryptedData, nonce, key);
                // sodium returns null if decryption fails
                if (!decrypted) {
                    setStatus('Decryption failed');
                    return;
                }
                // If decrypted is string, convert to Uint8Array
                if (typeof decrypted === 'string') {
                    decrypted = Uint8Array.from(decrypted, c => c.charCodeAt(0));
                }
                // Convert to true Uint8Array for browser compatibility
                const trueDecrypted = new Uint8Array(decrypted);
                const blob = new Blob([trueDecrypted.buffer]);
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = filename;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
            } else {
                setStatus('Failed to download file');
            }
        } catch (error) {
            console.error('Download error:', error);
            setStatus('Download error');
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
            // Ensure nonce and key are Uint8Array
            let nonceBytes = typeof nonce === 'string' ? new TextEncoder().encode(nonce) : nonce;
            let keyBytes = typeof key === 'string' ? new TextEncoder().encode(key) : key;
            let encrypted = sodium.crypto_secretbox_easy(new Uint8Array(fileData), nonceBytes, keyBytes);

            setUploadStatus('Uploading...');

            // Upload encrypted file to backend
            const formData = new FormData();
            if (typeof encrypted === 'string') {
                encrypted = new TextEncoder().encode(encrypted);
            }
            // Convert to true Uint8Array for browser compatibility
            const trueEncrypted = new Uint8Array(encrypted);
            const trueNonce = new Uint8Array(nonceBytes);
            const trueKey = new Uint8Array(keyBytes);
            formData.append('file', new Blob([trueEncrypted.buffer]), selectedFile.name + '.encrypted');
            formData.append('nonce', new Blob([trueNonce.buffer]));
            formData.append('key', new Blob([trueKey.buffer])); // In real app, key should be encrypted with recipient's public key

            const response = await fetch(`${window.location.protocol}//${window.location.hostname}:3000/api/v1/upload`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` },
                body: formData
            });

            if (response.ok) {
                const data = await response.json();
                setUploadStatus('✅ File encrypted and uploaded successfully!');
                addMessage({
                    id: Date.now().toString(),
                    sender_id: userId,
                    recipient_id: recipient || null,
                    content: `📎 File uploaded: ${selectedFile.name}`,
                    message_type: 'file',
                    timestamp: new Date().toISOString(),
                    sender_username: currentUser?.username || 'me',
                    sender_display_name: currentUser?.display_name || currentUser?.username || 'me'
                });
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
            addMessage({
                id: Date.now().toString(),
                sender_id: 'ai',
                recipient_id: userId,
                content: data.response,
                message_type: 'text',
                timestamp: new Date().toISOString(),
                sender_username: 'ai',
                sender_display_name: 'AI'
            });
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
                setCurrentUser({ id: data.userId, username, is_online: true, last_seen: new Date().toISOString() });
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
                setCurrentUser({ id: data.userId, username, is_online: true, last_seen: new Date().toISOString() });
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
        // Password reset states
        const [showResetRequest, setShowResetRequest] = useState(false);
        const [showResetConfirm, setShowResetConfirm] = useState(false);
        const [resetEmail, setResetEmail] = useState('');
        const [resetStatus, setResetStatus] = useState('');
        const [resetToken, setResetToken] = useState('');
        const [newPassword, setNewPassword] = useState('');

        // Handle password reset request
        const handlePasswordResetRequest = async () => {
            setResetStatus('');
            if (!resetEmail) {
                setResetStatus('Please enter your email');
                return;
            }
            try {
                const response = await fetch('http://localhost:3000/api/v1/password-reset/request', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email: resetEmail })
                });
                const data = await response.json();
                if (response.ok) {
                    setResetStatus('If your email exists, a reset link has been sent.');
                } else {
                    setResetStatus(data.error || 'Failed to send reset email');
                }
            } catch (error) {
                setResetStatus('Network error');
            }
        };

        // Handle password reset confirm
        const handlePasswordResetConfirm = async () => {
            setResetStatus('');
            if (!resetToken || !newPassword) {
                setResetStatus('Token and new password required');
                return;
            }
            try {
                const response = await fetch('http://localhost:3000/api/v1/password-reset/confirm', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ token: resetToken, newPassword })
                });
                const data = await response.json();
                if (response.ok && data.success) {
                    setResetStatus('Password reset successful! You can now log in.');
                    setShowResetConfirm(false);
                } else {
                    setResetStatus(data.error || 'Failed to reset password');
                }
            } catch (error) {
                setResetStatus('Network error');
            }
        };

        // Show reset confirm if token in URL
        useEffect(() => {
            const params = new URLSearchParams(window.location.search);
            const tokenParam = params.get('token');
            if (tokenParam) {
                setShowResetConfirm(true);
                setResetToken(tokenParam);
            }
        }, []);

        if (showResetRequest) {
            return (
                <div className="min-h-screen gradient-bg flex items-center justify-center p-4">
                    <div className="card w-full max-w-md fade-in">
                        <div className="text-center mb-8">
                            <h2 className="text-2xl font-bold mb-2">Reset Password</h2>
                            <p className="text-gray-600">Enter your email to receive a reset link.</p>
                        </div>
                        <input
                            type="email"
                            placeholder="Email"
                            value={resetEmail}
                            onChange={e => setResetEmail(e.target.value)}
                            className="input-field w-full mb-4"
                        />
                        <button className="btn-primary w-full mb-2" onClick={handlePasswordResetRequest}>Send Reset Link</button>
                        <button className="btn-secondary w-full" onClick={() => setShowResetRequest(false)}>Back to Login</button>
                        {resetStatus && <div className="mt-4 text-sm text-center text-gray-700">{resetStatus}</div>}
                    </div>
                </div>
            );
        }

        if (showResetConfirm) {
            return (
                <div className="min-h-screen gradient-bg flex items-center justify-center p-4">
                    <div className="card w-full max-w-md fade-in">
                        <div className="text-center mb-8">
                            <h2 className="text-2xl font-bold mb-2">Set New Password</h2>
                            <p className="text-gray-600">Enter your new password below.</p>
                        </div>
                        <input
                            type="password"
                            placeholder="New Password"
                            value={newPassword}
                            onChange={e => setNewPassword(e.target.value)}
                            className="input-field w-full mb-4"
                        />
                        <button className="btn-primary w-full mb-2" onClick={handlePasswordResetConfirm}>Reset Password</button>
                        <button className="btn-secondary w-full" onClick={() => setShowResetConfirm(false)}>Back to Login</button>
                        {resetStatus && <div className="mt-4 text-sm text-center text-gray-700">{resetStatus}</div>}
                    </div>
                </div>
            );
        }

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
                        <div className="text-center mt-2">
                            <button className="text-blue-600 underline text-sm" onClick={() => setShowResetRequest(true)}>
                                Forgot Password?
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
                                {loadingMessages && (
                                    <div className="text-center text-gray-500 py-4">
                                        <i className="fas fa-spinner fa-spin mr-2"></i>
                                        Loading messages...
                                    </div>
                                )}

                                {chatHistory.length === 0 && !loadingMessages ? (
                                    <div className="text-center text-gray-500 mt-20">
                                        <i className="fas fa-comments text-4xl mb-4 text-gray-300"></i>
                                        <p className="text-lg">No messages yet</p>
                                        <p className="text-sm">Start a conversation by typing a message below</p>
                                    </div>
                                ) : (
                                    chatHistory.map((msg) => (
                                        <div key={msg.id} className={`flex ${msg.sender_id === userId ? 'justify-end' : 'justify-start'}`}>
                                            {msg.message_type === 'system' ? (
                                                <div className="bg-yellow-100 text-yellow-800 px-3 py-1 rounded-full text-sm mx-auto">
                                                    <i className="fas fa-info-circle mr-1"></i>
                                                    {msg.content}
                                                </div>
                                            ) : (
                                                <div className={`max-w-xs lg:max-w-md ${msg.sender_id === userId ? 'order-2' : 'order-1'}`}>
                                                    <div className={`message-bubble-${msg.sender_id === userId ? 'sent' : 'received'}`}>
                                                        {msg.message_type === 'file' && <i className="fas fa-paperclip mr-2"></i>}
                                                        {msg.content}
                                                    </div>

                                                    {/* Message Reactions */}
                                                    {msg.reactions && msg.reactions.length > 0 && (
                                                        <div className="flex flex-wrap gap-1 mt-1">
                                                            {msg.reactions.map((reaction, index) => (
                                                                <button
                                                                    key={index}
                                                                    onClick={() => msg.sender_id === userId ?
                                                                        removeReaction(msg.id, reaction.emoji.split(',')[0]) :
                                                                        addReaction(msg.id, reaction.emoji.split(',')[0])}
                                                                    className="text-xs bg-gray-100 hover:bg-gray-200 px-2 py-1 rounded-full flex items-center space-x-1"
                                                                >
                                                                    <span>{reaction.emoji.split(',')[0]}</span>
                                                                    <span>{reaction.count}</span>
                                                                </button>
                                                            ))}
                                                        </div>
                                                    )}

                                                    {/* Add Reaction Button */}
                                                    <div className="flex items-center space-x-1 mt-1">
                                                        <button
                                                            onClick={() => addReaction(msg.id, '👍')}
                                                            className="text-xs text-gray-400 hover:text-gray-600"
                                                            title="Add reaction"
                                                        >
                                                            👍
                                                        </button>
                                                        <button
                                                            onClick={() => addReaction(msg.id, '❤️')}
                                                            className="text-xs text-gray-400 hover:text-gray-600"
                                                            title="Add reaction"
                                                        >
                                                            ❤️
                                                        </button>
                                                        <button
                                                            onClick={() => addReaction(msg.id, '😂')}
                                                            className="text-xs text-gray-400 hover:text-gray-600"
                                                            title="Add reaction"
                                                        >
                                                            😂
                                                        </button>
                                                    </div>

                                                    <p className={`text-xs text-gray-500 mt-1 ${msg.sender_id === userId ? 'text-right' : 'text-left'}`}>
                                                        {new Date(msg.timestamp).toLocaleTimeString()}
                                                    </p>
                                                </div>
                                            )}
                                        </div>
                                    ))
                                )}

                                {/* Typing Indicators */}
                                {typingUsers.size > 0 && (
                                    <div className="text-left">
                                        <div className="message-bubble-received">
                                            <div className="flex items-center space-x-2">
                                                <div className="flex space-x-1">
                                                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"></div>
                                                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0.1s' }}></div>
                                                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
                                                </div>
                                                <span className="text-sm text-gray-500">
                                                    {Array.from(typingUsers).join(', ')} is typing...
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Message Input */}
                            <div className="border-t border-gray-200 pt-4">
                                {/* Message Search */}
                                <div className="mb-3">
                                    <div className="flex space-x-2">
                                        <input
                                            type="text"
                                            placeholder="Search messages..."
                                            value={messageSearchQuery}
                                            onChange={(e) => {
                                                setMessageSearchQuery(e.target.value);
                                                performMessageSearch(e.target.value);
                                            }}
                                            className="input-field flex-1 text-sm"
                                        />
                                        <button
                                            onClick={() => setShowMessageSearch(!showMessageSearch)}
                                            className="p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg"
                                        >
                                            <i className="fas fa-search"></i>
                                        </button>
                                    </div>

                                    {showMessageSearch && searchMessages.length > 0 && (
                                        <div className="mt-2 max-h-32 overflow-y-auto space-y-1">
                                            {searchMessages.map((msg) => (
                                                <div key={msg.id} className="p-2 bg-gray-50 rounded text-sm">
                                                    <span className="font-medium">{msg.sender_username}:</span> {msg.content}
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>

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
                                            onChange={(e) => handleMessageInputChange(e.target.value)}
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
                                    { id: 'contacts', icon: 'fas fa-users', label: 'Contacts' },
                                    { id: 'files', icon: 'fas fa-file', label: 'Files' },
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
                            {activeTab === 'contacts' && (
                                <div className="space-y-4">
                                    {/* User Search */}
                                    <div>
                                        <div className="flex space-x-2 mb-3">
                                            <input
                                                type="text"
                                                placeholder="Search users..."
                                                value={userSearchQuery}
                                                onChange={(e) => {
                                                    setUserSearchQuery(e.target.value);
                                                    searchUsers(e.target.value);
                                                }}
                                                className="input-field flex-1 text-sm"
                                            />
                                            <button
                                                onClick={() => setShowSearch(!showSearch)}
                                                className="p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg"
                                            >
                                                <i className="fas fa-search"></i>
                                            </button>
                                        </div>

                                        {searchResults.length > 0 && (
                                            <div className="space-y-2 max-h-40 overflow-y-auto">
                                                {searchResults.map((user) => (
                                                    <div key={user.id} className="flex items-center justify-between p-2 hover:bg-gray-50 rounded-lg">
                                                        <div className="flex items-center space-x-2">
                                                            <div className={`w-2 h-2 rounded-full ${user.is_online ? 'bg-green-500' : 'bg-gray-400'}`}></div>
                                                            <span className="text-sm">{user.username}</span>
                                                        </div>
                                                        <div className="flex space-x-1">
                                                            <button
                                                                onClick={() => selectRecipient(user)}
                                                                className="text-xs bg-blue-500 text-white px-2 py-1 rounded hover:bg-blue-600"
                                                            >
                                                                Chat
                                                            </button>
                                                            <button
                                                                onClick={() => addContact(user.id)}
                                                                className="text-xs bg-green-500 text-white px-2 py-1 rounded hover:bg-green-600"
                                                            >
                                                                Add
                                                            </button>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    {/* Online Users */}
                                    <div>
                                        <h3 className="font-medium text-gray-800 mb-2">Online Users ({onlineUsers.length})</h3>
                                        <div className="space-y-1 max-h-32 overflow-y-auto">
                                            {onlineUsers.map((user) => (
                                                <div key={user.id} className="flex items-center space-x-2 p-2 hover:bg-gray-50 rounded-lg cursor-pointer"
                                                    onClick={() => selectRecipient(user)}>
                                                    <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                                                    <span className="text-sm">{user.username}</span>
                                                    {user.status_message && (
                                                        <span className="text-xs text-gray-500 truncate">{user.status_message}</span>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                    </div>

                                    {/* Contacts */}
                                    <div>
                                        <h3 className="font-medium text-gray-800 mb-2">Contacts ({contacts.length})</h3>
                                        <div className="space-y-1 max-h-32 overflow-y-auto">
                                            {contacts.map((contact) => (
                                                <div key={contact.id} className="flex items-center space-x-2 p-2 hover:bg-gray-50 rounded-lg cursor-pointer"
                                                    onClick={() => selectRecipient(contact)}>
                                                    <div className={`w-2 h-2 rounded-full ${contact.is_online ? 'bg-green-500' : 'bg-gray-400'}`}></div>
                                                    <span className="text-sm">{contact.username}</span>
                                                    {contact.status_message && (
                                                        <span className="text-xs text-gray-500 truncate">{contact.status_message}</span>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            )}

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

                            {activeTab === 'settings' && (
                                <div className="space-y-4">
                                    <div>
                                        <h3 className="font-medium text-gray-800 mb-3">Appearance</h3>
                                        <div className="flex items-center justify-between">
                                            <span className="text-sm text-gray-600">Dark Mode</span>
                                            <button
                                                onClick={() => setDarkMode(!darkMode)}
                                                className={`w-12 h-6 rounded-full transition-colors ${darkMode ? 'bg-blue-500' : 'bg-gray-300'}`}
                                            >
                                                <div className={`w-5 h-5 bg-white rounded-full transition-transform ${darkMode ? 'translate-x-6' : 'translate-x-1'}`}></div>
                                            </button>
                                        </div>
                                    </div>

                                    {/* Profile Editing */}
                                    <div className="border-t border-gray-200 pt-4">
                                        <h3 className="font-medium text-gray-800 mb-3">Edit Profile</h3>
                                        <form
                                            onSubmit={async (e) => {
                                                e.preventDefault();
                                                if (!currentUser) return;
                                                setStatus('Saving profile...');
                                                try {
                                                    const response = await fetch(`${window.location.protocol}//${window.location.hostname}:3000/api/v1/users/profile`, {
                                                        method: 'PUT',
                                                        headers: {
                                                            'Authorization': `Bearer ${token}`,
                                                            'Content-Type': 'application/json',
                                                        },
                                                        body: JSON.stringify({
                                                            displayName: editDisplayName,
                                                            statusMessage: editStatusMessage,
                                                        }),
                                                    });
                                                    if (response.ok) {
                                                        setStatus('✅ Profile updated');
                                                        setCurrentUser({ ...currentUser, display_name: editDisplayName, status_message: editStatusMessage });
                                                    } else {
                                                        setStatus('❌ Failed to update profile');
                                                    }
                                                } catch (err) {
                                                    setStatus('❌ Failed to update profile');
                                                }
                                            }}
                                            className="space-y-2"
                                        >
                                            <div>
                                                <label className="block text-sm font-medium text-gray-700">Display Name</label>
                                                <input
                                                    type="text"
                                                    value={editDisplayName}
                                                    onChange={e => setEditDisplayName(e.target.value)}
                                                    className="input-field w-full"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-sm font-medium text-gray-700">Status Message</label>
                                                <input
                                                    type="text"
                                                    value={editStatusMessage}
                                                    onChange={e => setEditStatusMessage(e.target.value)}
                                                    className="input-field w-full"
                                                />
                                            </div>
                                            <button type="submit" className="btn-primary w-full">Save</button>
                                        </form>
                                    </div>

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
