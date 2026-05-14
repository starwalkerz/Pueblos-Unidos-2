#!/bin/bash
# ================================================================
# Pueblos Unidos 2 - Automated Installation Script
# For Linux/macOS systems
# ================================================================

set -e

echo "============================================================"
echo "Pueblos Unidos 2 - Installation Script"
echo "============================================================"

# Check Node.js
if ! command -v node &> /dev/null; then
    echo "❌ Node.js not found. Please install Node.js v18+"
    echo "   Visit: https://nodejs.org/"
    exit 1
fi

NODE_VERSION=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
if [ "$NODE_VERSION" -lt 18 ]; then
    echo "❌ Node.js version $NODE_VERSION detected. Please upgrade to v18+"
    exit 1
fi
echo "✅ Node.js $(node -v) detected"

# Check npm
if ! command -v npm &> /dev/null; then
    echo "❌ npm not found. Please reinstall Node.js"
    exit 1
fi
echo "✅ npm $(npm -v) detected"

# Check Python (optional)
if command -v python3 &> /dev/null; then
    PYTHON_VERSION=$(python3 -c 'import sys; print(sys.version_info[0])')
    if [ "$PYTHON_VERSION" -ge 3 ]; then
        echo "✅ Python $(python3 --version) detected"
    else
        echo "⚠️ Python 3.x recommended for some utilities"
    fi
else
    echo "⚠️ Python 3.x not found (optional for some scripts)"
fi

# Create .env if not exists
if [ ! -f .env ]; then
    echo "📝 Creating .env from .env.example..."
    cp .env.example .env
    echo "⚠️ Please edit .env with your API keys and addresses"
else
    echo "✅ .env already exists"
fi

# Install dependencies
echo "📦 Installing npm dependencies..."
npm install

# Compile contracts
echo "🔨 Compiling smart contracts..."
npx hardhat compile

# Run tests
echo "🧪 Running tests..."
npx hardhat test

# Interface setup
echo "🌐 Setting up interface..."
cd interface
if [ ! -d node_modules ]; then
    npm install
fi
cd ..

echo ""
echo "============================================================"
echo "✅ Installation complete!"
echo "============================================================"
echo ""
echo "Next steps:"
echo "1. Edit .env with your API keys"
echo "2. Deploy contracts: npx hardhat run scripts/deploy.js --network base"
echo "3. Update interface/app.js with deployed addresses"
echo "4. Start interface: cd interface && npx serve . -p 3000"
echo "5. Open browser to http://localhost:3000"
echo ""