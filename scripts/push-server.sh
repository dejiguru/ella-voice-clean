#!/bin/bash
# push-server.sh - Push only server files to git (save user's data)

echo "🚀 Pushing server files only..."

cd /home/dejiguru/Arduino/ellabox

# Add only server files
git add server.js package.json render.yaml

# Commit with timestamp
git commit -m "Server update: $(date '+%Y-%m-%d %H:%M:%S')"

# Push to origin
git push origin main

echo "✅ Server files pushed successfully!"
