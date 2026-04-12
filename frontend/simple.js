import http from 'http';

const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('Hello, World!');
});

server.listen(8080, '127.0.0.1', () => {
    console.log('Server started on port 8080');
});
