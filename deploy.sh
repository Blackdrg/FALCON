#!/bin/bash

# Falcon Production Deployment Script

set -e

echo "🚀 Starting Falcon deployment..."

# Check if Docker is running
if ! docker info > /dev/null 2>&1; then
    echo "❌ Docker is not running. Please start Docker and try again."
    exit 1
fi

# Check if .env file exists
if [ ! -f .env ]; then
    echo "⚠️  .env file not found. Copying from .env.example..."
    cp .env.example .env
    echo "✏️  Please edit .env file with your production configuration."
    exit 1
fi

# Build and start services
echo "🔨 Building and starting services..."
docker-compose down || true
docker-compose up --build -d

# Wait for services to be healthy
echo "⏳ Waiting for services to start..."
sleep 10

# Check backend health
echo "🔍 Checking backend health..."
if curl -f http://localhost:3000/health > /dev/null 2>&1; then
    echo "✅ Backend is healthy"
else
    echo "❌ Backend health check failed"
    docker-compose logs backend
    exit 1
fi

# Check if frontend is accessible
echo "🔍 Checking frontend..."
if curl -f http://localhost:5173 > /dev/null 2>&1; then
    echo "✅ Frontend is accessible"
else
    echo "❌ Frontend check failed"
    docker-compose logs frontend
    exit 1
fi

echo "🎉 Deployment successful!"
echo "🌐 Frontend: http://localhost:5173"
echo "🔧 Backend API: http://localhost:3000"
echo "📊 Database: localhost:5432"

echo ""
echo "📋 Next steps:"
echo "1. Configure your domain and SSL certificates"
echo "2. Set up monitoring and logging"
echo "3. Configure backup strategies"
echo "4. Run security audit"