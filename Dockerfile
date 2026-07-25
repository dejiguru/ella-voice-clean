FROM node:20-slim

RUN apt-get update && apt-get install -y \
    wget curl tar libespeak-ng1 ffmpeg \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Download and extract Piper binary (keep all files together so espeak-ng-data is found)
RUN mkdir -p /opt/piper && \
    curl -sL "https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_linux_x86_64.tar.gz" \
    | tar -xz -C /opt/piper

# Set required env vars
ENV LD_LIBRARY_PATH="/opt/piper/piper"
ENV ESPEAK_DATA_PATH="/opt/piper/piper/espeak-ng-data"
ENV PIPER_BIN="/opt/piper/piper/piper"

# Install node deps
COPY package*.json ./
RUN npm install --production

# Download voice model during build
RUN mkdir -p .piper && \
    curl -L --retry 5 -f \
      "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/amy/low/en_US-amy-low.onnx" \
      -o .piper/en_US-amy-low.onnx && \
    curl -L --retry 5 -f \
      "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/amy/low/en_US-amy-low.onnx.json" \
      -o .piper/en_US-amy-low.onnx.json

# Copy all source files
COPY . .

EXPOSE 8080 3000
CMD ["node", "server.js"]
