#!/bin/bash

# Web Cloner - Local Server Helper
# Opens cloned website with local HTTP server

SITE_DIR="$HOME/Downloads/toca.social"

if [ ! -d "$SITE_DIR" ]; then
    echo "Error: Site directory not found at $SITE_DIR"
    echo "Please run the cloner first: node clone.js <URL>"
    exit 1
fi

echo "Starting local server for cloned site..."
echo "Site directory: $SITE_DIR"
echo ""
echo "Server will be available at: http://localhost:8000"
echo "Press Ctrl+C to stop the server"
echo ""

cd "$SITE_DIR"

# Try different server options in order of preference
if command -v python3 &> /dev/null; then
    echo "Using Python HTTP Server"
    python3 -m http.server 8000
elif command -v php &> /dev/null; then
    echo "Using PHP Built-in Server"
    php -S localhost:8000
elif command -v npx &> /dev/null; then
    echo "Using Node.js http-server"
    npx http-server -p 8000
else
    echo "Error: No HTTP server available"
    echo "Please install Python 3, PHP, or Node.js"
    exit 1
fi
