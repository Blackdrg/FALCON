@echo off
REM Falcon Production Deployment Script

echo 🚀 Starting Falcon deployment...

REM Check if Docker is running
docker info >nul 2>&1
if %errorlevel% neq 0 (
    echo ❌ Docker is not running. Please start Docker and try again.
    exit /b 1
)

REM Check if .env file exists
if not exist .env (
    echo ⚠️  .env file not found. Copying from .env.example...
    copy .env.example .env
    echo ✏️  Please edit .env file with your production configuration.
    exit /b 1
)

REM Build and start services
echo 🔨 Building and starting services...
docker-compose down >nul 2>&1
docker-compose up --build -d

REM Wait for services to be healthy
echo ⏳ Waiting for services to start...
timeout /t 10 /nobreak >nul

REM Check backend health
echo 🔍 Checking backend health...
curl -f http://localhost:3000/health >nul 2>&1
if %errorlevel% equ 0 (
    echo ✅ Backend is healthy
) else (
    echo ❌ Backend health check failed
    docker-compose logs backend
    exit /b 1
)

REM Check if frontend is accessible
echo 🔍 Checking frontend...
curl -f http://localhost:5173 >nul 2>&1
if %errorlevel% equ 0 (
    echo ✅ Frontend is accessible
) else (
    echo ❌ Frontend check failed
    docker-compose logs frontend
    exit /b 1
)

echo 🎉 Deployment successful!
echo 🌐 Frontend: http://localhost:5173
echo 🔧 Backend API: http://localhost:3000
echo 📊 Database: localhost:5432

echo.
echo 📋 Next steps:
echo 1. Configure your domain and SSL certificates
echo 2. Set up monitoring and logging
echo 3. Configure backup strategies
echo 4. Run security audit

pause