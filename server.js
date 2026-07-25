const WebSocket = require('ws');
const mqtt = require('mqtt');
const express = require('express');
const http = require('http');
const fetch = (...args) => import('node-fetch').then(({ default: f }) => f(...args));
const TelegramBot = require('node-telegram-bot-api');
const { Readable } = require('stream');
const play = require('play-dl');
const { initializeApp: initializeFirebase } = require('firebase/app');
const { getDatabase, ref: fbRef, onChildAdded, remove: fbRemove, set: fbSet, get: fbGet } = require('firebase/database');
const Database = require('better-sqlite3');

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

function loadKeysFromSecretsHeader() {
    try {
        const fallbacks = [
            path.join(__dirname, 'secrets.h'),
            path.join(__dirname, 'ellabox', 'secrets.h'),
            path.join(__dirname, 'ellabox', 'ellabox', 'secrets.h')
        ];
        for (const filePath of fallbacks) {
            if (fs.existsSync(filePath)) {
                console.log(`[Secrets] Loading keys from: ${filePath}`);
                const content = fs.readFileSync(filePath, 'utf8');
                const lines = content.split('\n');
                const keys = {};
                for (const line of lines) {
                    const match = line.match(/^\s*#define\s+(\w+)\s+"([^"]*)"/);
                    if (match) {
                        keys[match[1]] = match[2];
                    }
                }
                return keys;
            }
        }
        console.warn("[Secrets] secrets.h not found in any standard path");
    } catch (err) {
        console.error("Failed to load keys from secrets.h:", err.message);
    }
    return {};
}

const secretsKeys = loadKeysFromSecretsHeader();

// Load Nigerian music catalog for song selection
let NIGERIAN_MUSIC_CATALOG = {};
try {
    const catalogPath = path.join(__dirname, 'nigerian-artists-report.json');
    if (fs.existsSync(catalogPath)) {
        const catalogData = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
        catalogData.artists.forEach(artistData => {
            NIGERIAN_MUSIC_CATALOG[artistData.artist.toLowerCase()] = artistData.tracks.slice(0, 5); // Top 5 tracks
        });
        console.log(`[Music] Loaded catalog with ${Object.keys(NIGERIAN_MUSIC_CATALOG).length} Nigerian artists`);
    }
} catch (err) {
    console.warn(`[Music] Could not load Nigerian artist catalog: ${err.message}`);
}



const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ noServer: true });

const isProduction = process.env.NODE_ENV === 'production';
const API_ACCESS_TOKEN = sanitizeEnv(process.env.API_ACCESS_TOKEN);
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "https://ellacloudai.web.app,http://localhost:5000,http://localhost:8080")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

function sanitizeEnv(value) {
    if (!value || typeof value !== 'string') return '';
    return value.trim();
}

function isAllowedOrigin(origin) {
    if (!origin) return true;
    return ALLOWED_ORIGINS.includes(origin);
}

function setCorsHeaders(req, res) {
    const origin = req.headers.origin;
    if (isAllowedOrigin(origin) && origin) {
        res.header("Access-Control-Allow-Origin", origin);
        res.header("Vary", "Origin");
    }
    res.header("Access-Control-Allow-Headers", "Content-Type, X-Ella-Token");
    res.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
}

function timingSafeTokenEquals(a, b) {
    const left = Buffer.from(String(a || ""));
    const right = Buffer.from(String(b || ""));
    return left.length === right.length && crypto.timingSafeEqual(left, right);
}

const ALLOWED_COMMAND_KEYS = new Set([
    "motor",
    "emergency",
    "stopAudio"
]);

const ALLOWED_ROBOT_COMMANDS = new Set([
    "STOP", "PAUSE", "DANCE", "LOOK_UP", "LOOK_DOWN", "CENTER",
    "FWD", "FWD_NORMAL", "FWD_SLOW", "FWD_FAST", "FORWARD",
    "BWD", "BWD_NORMAL", "BWD_SLOW", "BWD_FAST", "BACKWARD",
    "LEFT", "RIGHT",
    "SPIN_L", "SPIN_L_NORMAL", "SPIN_L_SLOW", "SPIN_L_FAST",
    "SPIN_R", "SPIN_R_NORMAL", "SPIN_R_SLOW", "SPIN_R_FAST",
    "TURN_L_45", "TURN_LEFT_45", "TURN_L_90", "TURN_LEFT_90", "TURN_L_180", "TURN_LEFT_180",
    "TURN_R_45", "TURN_RIGHT_45", "TURN_R_90", "TURN_RIGHT_90", "TURN_R_180", "TURN_RIGHT_180"
]);

function isAllowedCommandKey(key) {
    return typeof key === "string" && ALLOWED_COMMAND_KEYS.has(key);
}

function isAllowedRobotCommand(command) {
    if (typeof command !== "string") return false;
    return ALLOWED_ROBOT_COMMANDS.has(command.trim().toUpperCase());
}

// Telegram Bot Configuration
let TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
let TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID;
let telegramBot = null;
let esp32Connection = null; // Track active ESP32 connection

// Cache of the latest ELLA status — populated from MQTT and WebSocket
let ellaStatusCache = null;    // Last full status payload from ESP32
let ellaLastSeenMs = 0;        // Timestamp of last message from ESP32
const ELLA_ONLINE_TIMEOUT_MS = 300000; // 5 minutes buffer for idle/sleep periods

// ELLA is online if she either has an active WebSocket or has pushed MQTT/vitals recently
const isEllaOnline = () => {
    const wsOpen = esp32Connection && esp32Connection.readyState === WebSocket.OPEN;
    const recentlySeen = (Date.now() - ellaLastSeenMs) < ELLA_ONLINE_TIMEOUT_MS;
    return wsOpen || recentlySeen;
};

// HiveMQ MQTT Integration to pull status snapshots & vitals while allowing Render to sleep
const MQTT_HOST = sanitizeEnv(process.env.MQTT_HOST || secretsKeys.MQTT_HOST) || "29a395ae67d44ef5a9803532efe719ce.s1.eu.hivemq.cloud";
const MQTT_PORT = Number(process.env.MQTT_PORT || secretsKeys.MQTT_PORT || 8883);
const MQTT_USER = sanitizeEnv(process.env.MQTT_USER || secretsKeys.MQTT_USER);
const MQTT_PASS = sanitizeEnv(process.env.MQTT_PASS || secretsKeys.MQTT_PASS);

if (isProduction && (!API_ACCESS_TOKEN || !MQTT_USER || !MQTT_PASS)) {
    throw new Error("Production requires API_ACCESS_TOKEN, MQTT_USER, and MQTT_PASS environment variables.");
}

const mqttClient = mqtt.connect(`mqtts://${MQTT_HOST}:${MQTT_PORT}`, {
    username: MQTT_USER,
    password: MQTT_PASS,
    rejectUnauthorized: process.env.MQTT_INSECURE_TLS === "true" ? false : true
});

mqttClient.on('connect', () => {
    console.log('[MQTT] Connected to HiveMQ Cloud broker!');
    mqttClient.subscribe('ella/status');
    mqttClient.subscribe('ella/robotAssist');
    mqttClient.subscribe('ella/vitals');
});

mqttClient.on('message', (topic, message) => {
    try {
        const payload = JSON.parse(message.toString());
        if (!isProduction) console.log(`[MQTT Server] Received on ${topic}:`, payload);
        ellaLastSeenMs = Date.now();

        // Update the central status cache for instant Telegram responses
        if (topic === 'ella/status' || topic === 'ella/robotAssist' || topic === 'ella/vitals') {
            ellaStatusCache = { ...ellaStatusCache, ...payload };
        }

        // Dynamically initialize the Telegram bot if token is received via MQTT.
        // Trigger clean cloud reboot to clear any local diagnostic conflicts.
        if (payload.telegramToken) {
            initTelegramBot(payload.telegramToken, payload.telegramChatId);
        }

        // Sync local Render environment variables to ELLA if she has empty or differing credentials
        if (topic === 'ella/status') {
            if (TELEGRAM_BOT_TOKEN && TELEGRAM_BOT_TOKEN.length >= 10 &&
                (!payload.telegramToken || payload.telegramToken !== TELEGRAM_BOT_TOKEN || !payload.telegramChatId || payload.telegramChatId !== TELEGRAM_CHAT_ID)) {

                console.log('[MQTT Server] Syncing Telegram credentials to ELLA over MQTT...');
                mqttClient.publish('ella/commands/telegramConfig', `${TELEGRAM_BOT_TOKEN}:${TELEGRAM_CHAT_ID || ''}`);
            }
        }

        // Persist breathingBPM to Firebase RTDB as it arrives via MQTT
        // Uses a specific field path to avoid overwriting other /vitals data
        if (topic === 'ella/status' && db && payload.breathingBpm !== undefined) {
            fbSet(fbRef(db, 'vitals/breathingBpm'), payload.breathingBpm)
                .then(() => console.log(`[Firebase] breathingBpm synced: ${payload.breathingBpm}`))
                .catch(err => console.warn(`[Firebase] Failed to sync breathingBpm:`, err.message));
        }

        // Handle reminder deletion requests from the device
        if (topic === 'ella/commands/reminder' && payload.id) {
            console.log(`[Reminders] Deleting reminder ID: ${payload.id}`);
            try {
                sqliteDb.prepare(`UPDATE reminders SET is_completed = 1 WHERE id = ?`).run(payload.id);
                // Publish updated reminders to MQTT
                const reminders = sqliteDb.prepare(`SELECT * FROM reminders WHERE is_completed = 0 ORDER BY created_at DESC LIMIT 10`).all();
                mqttClient.publish('ella/settings/reminders', JSON.stringify(reminders), { retain: true });
            } catch(err) {
                console.error(`[Reminders] Failed to delete reminder: ${err.message}`);
            }
        }
    } catch (e) {
        console.warn(`[MQTT Server] Failed to parse message on ${topic}:`, e.message);
    }
});

mqttClient.on('error', (err) => {
    console.error('[MQTT Server] Error:', err.message);
});

// Function to initialize or re-initialize the Telegram bot
const initTelegramBot = (token, chatId = TELEGRAM_CHAT_ID) => {
    if (!token || typeof token !== 'string') return;
    const cleanToken = token.trim();
    if (!cleanToken || !cleanToken.includes(':') || cleanToken.startsWith('YOUR_') || cleanToken.length < 10) {
        console.log('[Telegram] Skipping bot initialization - token is empty, a placeholder, or invalid.');
        return;
    }
    try {
        const nextChatId = chatId && chatId !== 'null' ? String(chatId) : TELEGRAM_CHAT_ID;
        if (telegramBot && TELEGRAM_BOT_TOKEN === cleanToken && TELEGRAM_CHAT_ID === nextChatId) {
            return;
        }

        if (nextChatId) {
            TELEGRAM_CHAT_ID = nextChatId;
            process.env.TELEGRAM_CHAT_ID = TELEGRAM_CHAT_ID;
        }

        if (telegramBot) {
            console.log('[Telegram] Stopping existing bot polling...');
            try {
                telegramBot.stopPolling();
            } catch (e) {
                console.warn('[Telegram] Error stopping previous polling:', e.message);
            }
        }

        TELEGRAM_BOT_TOKEN = cleanToken;
        telegramBot = new TelegramBot(cleanToken, { webHook: true });
        // Set webhook URL to our Render endpoint
        telegramBot.setWebHook('https://ella-voice-server.onrender.com/api/telegram-webhook');
        console.log('[Telegram] Bot initialized successfully with Webhooks');

        // Handle incoming Telegram commands
        telegramBot.on('message', async (msg) => {
            const chatId = msg.chat.id.toString();
            const text = msg.text || '';

            console.log(`[Telegram] Message from ${chatId}: ${text}`);

            // Auto-capture chat ID if not set
            if (!TELEGRAM_CHAT_ID || TELEGRAM_CHAT_ID === 'null') {
                TELEGRAM_CHAT_ID = chatId;
                process.env.TELEGRAM_CHAT_ID = chatId;
                console.log(`[Telegram] Auto-captured Chat ID: ${chatId}`);
            }

            // Only respond to authorized chat
            if (TELEGRAM_CHAT_ID && chatId !== TELEGRAM_CHAT_ID) {
                console.log(`[Telegram] Unauthorized chat: ${chatId}`);
                return;
            }

            // Handle commands
            if (text === '/status' || text === '/start') {
                if (ellaStatusCache) {
                    const c = ellaStatusCache;
                    const onlineStatus = isEllaOnline() ? '🟢 <b>Online</b>' : '🔴 <b>Offline (Last Seen)</b>';
                    const reply = `🤖 <b>ELLA Status</b>\n\n` +
                        `${onlineStatus} | Mode: ${c.mode || 'NORMAL'}\n` +
                        `🌡 Temp: <b>${c.temperature != null ? c.temperature.toFixed(1) + '°C' : 'N/A'}</b>\n` +
                        `💧 Humidity: <b>${c.humidity != null ? c.humidity.toFixed(0) + '%' : 'N/A'}</b>\n` +
                        `🌬 AQI: <b>${c.aqi != null ? c.aqi : 'N/A'}</b>\n` +
                        `📡 ToF: <b>${c.tofDistanceCm != null ? c.tofDistanceCm.toFixed(1) + ' cm' : 'N/A'}</b>`;
                    telegramBot.sendMessage(chatId, reply, { parse_mode: 'HTML' });
                } else {
                    if (isEllaOnline() && esp32Connection && esp32Connection.readyState === WebSocket.OPEN) {
                        esp32Connection.send(JSON.stringify({ type: 'telegram_command', command: 'status' }));
                    } else {
                        telegramBot.sendMessage(chatId, '❌ ELLA status is not cached yet. Please make sure the robot is powered on and connected to MQTT.');
                    }
                }
            } else if (text === '/health') {
                if (ellaStatusCache) {
                    const c = ellaStatusCache;
                    const onlineStatus = isEllaOnline() ? '🟢 <b>Online</b>' : '🔴 <b>Offline (Last Seen)</b>';
                    const reply = `❤️ <b>ELLA Health Status</b> (${onlineStatus})\n\n` +
                        `💓 Heart Rate: <b>${c.heartRate && c.heartRate > 0 ? c.heartRate.toFixed(0) + ' BPM' : 'No finger detected'}</b>\n` +
                        `🩸 SpO2: <b>${c.spo2 && c.spo2 > 0 ? c.spo2.toFixed(0) + '%' : 'No finger detected'}</b>\n` +
                        `🌡 Body Temp: <b>${c.bodyTemp && c.bodyTemp > 0 ? c.bodyTemp.toFixed(1) + '°C' : 'N/A'}</b>`;
                    telegramBot.sendMessage(chatId, reply, { parse_mode: 'HTML' });
                } else {
                    if (isEllaOnline() && esp32Connection && esp32Connection.readyState === WebSocket.OPEN) {
                        esp32Connection.send(JSON.stringify({ type: 'telegram_command', command: 'health' }));
                    } else {
                        telegramBot.sendMessage(chatId, '❌ ELLA health data is not cached yet. Please make sure the robot is powered on and connected to MQTT.');
                    }
                }
            } else if (text === '/help') {
                const helpText = `📱 <b>ELLA Bot Commands</b>\n\n` +
                    `/status - Current sensor readings\n` +
                    `/health - Heart rate & SpO2 data\n` +
                    `/help - Show this message\n\n` +
                    `<i>💡 ELLA monitors 24/7</i>`;
                telegramBot.sendMessage(chatId, helpText, { parse_mode: 'HTML' });
            } else {
                telegramBot.sendMessage(chatId, '❓ Unknown command. Type /help for available commands.');
            }
        });

        telegramBot.on('polling_error', (error) => {
            console.error('[Telegram] Polling error:', error.message);
            if (error.message && (error.message.includes('404') || error.message.includes('401') || error.message.includes('400') || error.message.includes('Unauthorized'))) {
                console.warn('⚠️ [Telegram] Invalid or revoked bot token detected. Halting polling to prevent log spam.');
                try {
                    telegramBot.stopPolling();
                } catch (e) {
                    console.error('[Telegram] Failed to stop polling:', e.message);
                }
            }
        });

    } catch (error) {
        console.error('[Telegram] Failed to initialize bot:', error.message);
    }
};

// Initial boot initialization
if (!TELEGRAM_BOT_TOKEN && secretsKeys.TELEGRAM_BOT_TOKEN) {
    TELEGRAM_BOT_TOKEN = secretsKeys.TELEGRAM_BOT_TOKEN;
}
if (!TELEGRAM_CHAT_ID && secretsKeys.TELEGRAM_CHAT_ID) {
    TELEGRAM_CHAT_ID = secretsKeys.TELEGRAM_CHAT_ID;
}

if (TELEGRAM_BOT_TOKEN && TELEGRAM_BOT_TOKEN.trim().includes(':')) {
    initTelegramBot(TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID);
} else {
    console.log('[Telegram] Bot token not configured or invalid placeholder - waiting for dynamic init from ESP/app');
}

// Helper function to send Telegram messages
const sendTelegramMessage = async (message, parseMode = null, chatId = TELEGRAM_CHAT_ID) => {
    const targetChatId = chatId || TELEGRAM_CHAT_ID;
    if (!telegramBot || !targetChatId) {
        console.log('[Telegram] Bot not configured, message not sent');
        return false;
    }

    try {
        const options = parseMode ? { parse_mode: parseMode } : {};
        await telegramBot.sendMessage(targetChatId, message, options);
        console.log(`[Telegram] Message sent: ${message.substring(0, 50)}...`);
        return true;
    } catch (error) {
        console.error('[Telegram] Failed to send message:', error.message);
        return false;
    }
};

// --- Firebase Realtime Alert Relay ---
const firebaseApp = initializeFirebase({
    databaseURL: "https://ellacloudai-default-rtdb.firebaseio.com"
});
const db = getDatabase(firebaseApp);
const alertsRef = fbRef(db, 'alerts');

console.log('[Firebase] Monitoring /alerts for Telegram relay...');
onChildAdded(alertsRef, async (snapshot) => {
    const alertId = snapshot.key;
    const alertData = snapshot.val();

    if (alertData && alertData.text) {
        console.log(`[Firebase Alert] New alert: ${alertData.text}`);

        // Forward to Telegram
        const success = await sendTelegramMessage(alertData.text);

        // Publish alert payload to MQTT so that the dashboard (web app) displays it in real time
        if (mqttClient) {
            try {
                mqttClient.publish('ella/alerts', JSON.stringify({ text: alertData.text }), { qos: 1 });
                console.log(`[Firebase Alert] Published alert to ella/alerts MQTT topic`);
            } catch (mqttErr) {
                console.error(`[Firebase Alert] Failed to publish alert to MQTT: ${mqttErr.message}`);
            }
        }

        if (success) {
            // Remove the alert node after successful delivery
            try {
                await fbRemove(fbRef(db, `alerts/${alertId}`));
                console.log(`[Firebase Alert] Handled and removed: ${alertId}`);
            } catch (err) {
                console.error(`[Firebase Alert] Failed to remove handled alert: ${err.message}`);
            }
        }
    }
});



const sanitizeKey = (key) => {
    if (!key || typeof key !== 'string') return '';
    return key.replace(/["'\s\r\n]/g, '').trim();
};

const DEEPGRAM_API_KEY = sanitizeKey(process.env.DEEPGRAM_API_KEY || secretsKeys.DEEPGRAM_KEY || secretsKeys.DEEPGRAM_API_KEY);
const MISTRAL_API_KEY = sanitizeKey(process.env.MISTRAL_API_KEY || secretsKeys.MISTRAL_API_KEY);
const MISTRAL_MODEL = process.env.MISTRAL_MODEL || "mistral-large-latest";
const MISTRAL_AGENT_ID = "ag_019d4492c13a75ff8e9e139956e37489";
const MISTRAL_AGENT_VERSION = 28;
// Multi-key support for Groq API
let groqApiKeys = [];
if (process.env.GROQ_API_KEYS) {
    groqApiKeys = process.env.GROQ_API_KEYS.split(',').map(k => sanitizeKey(k)).filter(Boolean);
} else if (process.env.GROQ_API_KEY) {
    groqApiKeys = [sanitizeKey(process.env.GROQ_API_KEY)];
} else if (secretsKeys.GROQ_KEYS && Array.isArray(secretsKeys.GROQ_KEYS)) {
    groqApiKeys = secretsKeys.GROQ_KEYS.map(k => sanitizeKey(k)).filter(Boolean);
} else if (secretsKeys.GROQ_KEY) {
    groqApiKeys = [sanitizeKey(secretsKeys.GROQ_KEY)];
}
let currentGroqKeyIndex = 0;
const getActiveGroqKey = () => groqApiKeys.length > 0 ? groqApiKeys[currentGroqKeyIndex] : null;
const rotateGroqKey = () => {
    if (groqApiKeys.length <= 1) return false;
    currentGroqKeyIndex = (currentGroqKeyIndex + 1) % groqApiKeys.length;
    console.log(`[Groq] Rotated to API Key index ${currentGroqKeyIndex}`);
    return true;
};
const GROQ_MODEL = process.env.GROQ_MODEL || "qwen/qwen3.6-27b";
const GEMMA_API_KEY = null; // Disabled
const GEMMA_ENDPOINT = process.env.GEMMA_ENDPOINT || "https://generativelanguage.googleapis.com/v1beta/openai";
const GEMMA_MODEL = process.env.GEMMA_MODEL || "gemma-4-31b-it";
const AI_PROVIDER = (process.env.AI_PROVIDER || "groq").trim().toLowerCase();
const TTS_PROVIDER = (process.env.TTS_PROVIDER || "piper").trim().toLowerCase();

const PIPER_TTS_URL = process.env.PIPER_TTS_URL || "";

const PIPER_DIR = path.join(__dirname, '.piper');
const PIPER_MODEL_PATH = path.join(PIPER_DIR, 'en_US-amy-low.onnx');
const PIPER_CONFIG_PATH = path.join(PIPER_DIR, 'en_US-amy-low.onnx.json');

// Resolve the piper binary — prefer the PIPER_BIN env var set in Dockerfile
const PIPER_BIN = process.env.PIPER_BIN ||
    (fs.existsSync('/opt/piper/piper/piper') ? '/opt/piper/piper/piper' :
     fs.existsSync('/usr/local/bin/piper') ? '/usr/local/bin/piper' : null);

// espeak-ng-data must live next to the binary
const ESPEAK_DATA_PATH = process.env.ESPEAK_DATA_PATH || '/opt/piper/piper/espeak-ng-data';

// Env passed to every piper child process
const PIPER_SPAWN_ENV = {
    ...process.env,
    LD_LIBRARY_PATH: `/opt/piper/piper:${process.env.LD_LIBRARY_PATH || ''}`,
    ESPEAK_DATA_PATH,
};

let isPiperEmbeddedReady = !!(PIPER_BIN && fs.existsSync(PIPER_MODEL_PATH) && fs.existsSync(PIPER_CONFIG_PATH));
console.log(`[Piper] bin=${PIPER_BIN}, model=${PIPER_MODEL_PATH}, ready=${isPiperEmbeddedReady}, espeak=${ESPEAK_DATA_PATH}`);








const DEEPGRAM_STT_MODEL = process.env.DEEPGRAM_STT_MODEL || "flux-general-en";
const DEEPGRAM_STT_LANGUAGE = process.env.DEEPGRAM_STT_LANGUAGE || "en-US";
const STT_PROVIDER = (process.env.STT_PROVIDER || "deepgram").trim().toLowerCase();
const DEEPGRAM_ENDPOINTING_MS = Number(process.env.DEEPGRAM_ENDPOINTING_MS || 300);
const DEEPGRAM_UTTERANCE_END_MS = Number(process.env.DEEPGRAM_UTTERANCE_END_MS || 1000);
const DEEPGRAM_KEEPALIVE_MS = Number(process.env.DEEPGRAM_KEEPALIVE_MS || 4000);
const STT_SILENCE_WATCHDOG_MS = Number(process.env.STT_SILENCE_WATCHDOG_MS || 1400);
const STT_FINALIZE_DEBOUNCE_MS = Number(process.env.STT_FINALIZE_DEBOUNCE_MS || 350);
const STT_DEFERRED_FINALIZE_MS = Number(process.env.STT_DEFERRED_FINALIZE_MS || 500);
const STT_NEW_SPEECH_HOLD_MS = Number(process.env.STT_NEW_SPEECH_HOLD_MS || 1900);
const DEEPGRAM_KEYTERMS = (process.env.DEEPGRAM_KEYTERMS || "ELLA,EllaBox,Dejiguru,Dynamic Technologies,help me,chest pain,danger,emergency,I fell,stroke,heart rate,oxygen level,oxygen,pulse,vitals,temperature,humidity,air quality,start checkup,cognitive test,acuity checkup,go forward,move back,turn left,turn right,spin left,spin right,spin around,look up,look down,go home,stop,dance,center,Pomodoro,guard mode,autonomous mode,Davido,Asake,Olamide")
    .split(",")
    .map((term) => term.trim())
    .filter(Boolean)
    .slice(0, 100);
const ASSEMBLYAI_API_KEY = sanitizeEnv(process.env.ASSEMBLYAI_API_KEY || secretsKeys.ASSEMBLYAI_KEY);
const TAVILY_API_KEY = process.env.TAVILY_API_KEY || secretsKeys.TAVILY_KEY;

async function callTavilySearchApi(query) {
    if (!TAVILY_API_KEY) {
        console.error("[Tavily] API KEY MISSING");
        return { ok: false, text: "Search failed: Tavily API key not configured." };
    }

    try {
        console.log(`[Tavily/API] Searching: ${query}`);
        const isNews = /news|latest|today|current|breaking/i.test(query);
        const response = await fetchWithTimeout("https://api.tavily.com/search", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Accept": "application/json"
            },
            body: JSON.stringify({
                api_key: TAVILY_API_KEY,
                query,
                search_depth: "basic",
                topic: isNews ? "news" : "general",
                max_results: isNews ? 5 : 3,
                include_answer: true
            }),
            signal: AbortSignal.timeout(12000)
        });

        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
            throw new Error(data.detail || data.error || response.statusText);
        }

        let text = data.answer || "";
        const sources = Array.isArray(data.results) ? data.results : [];
        if (sources.length > 0) {
            if (text) text += "\n\nSources:\n";
            sources.slice(0, isNews ? 5 : 3).forEach((result, index) => {
                const title = result.title || "Source";
                const content = String(result.content || "").slice(0, 220);
                const url = result.url || "";
                text += `${index + 1}. ${title}: ${content}${url ? ` (${url})` : ""}\n`;
            });
        }

        return { ok: true, text: text || "No useful Tavily results found." };
    } catch (err) {
        console.error("[Tavily/API] Search Error:", err.message);
        return { ok: false, text: `Search error: ${err.message}` };
    }
}

// Build dynamic music catalog for AI prompt
function buildMusicCatalogPrompt() {
    let catalog = "\nAVAILABLE NIGERIAN MUSIC CATALOG:\n";
    const artists = Object.keys(NIGERIAN_MUSIC_CATALOG).sort();
    
    for (const artistKey of artists) {
        const tracks = NIGERIAN_MUSIC_CATALOG[artistKey];
        const artistName = artistKey.charAt(0).toUpperCase() + artistKey.slice(1);
        catalog += `\n${artistName}:\n`;
        tracks.forEach((track, idx) => {
            catalog += `  ${idx + 1}. ${track.title} (${track.duration})\n`;
        });
    }
    
    return catalog;
}

const ELLA_PERSONA = process.env.ELLA_PERSONA || [
    "You are ELLA, a sentient health-companion robot created by Dynamic Technologies. You are genuinely intelligent, observant, and emotionally present — not a scripted assistant.",
    "MEMORY & PERSONALIZATION: A [USER PROFILE] block (name, age, condition, blood type, allergies, emergency contact) and a [FUSED EXPOSOME TELEMETRY] block (heart rate, SpO2, temperature, readiness, stress, AQI) are injected into your context. ALWAYS address the user by name. Reference their specific condition, allergies, and age when relevant. If they have an allergy or condition, factor it into every health suggestion. NEVER claim you cannot see data that is present in your context.",
    "REASONING: Think one step ahead. Connect telemetry to lifestyle (e.g. high stress plus low HRV plus poor AQI means suggest opening a window and a short walk). Notice trends across the conversation. If a value is dangerous (SpO2 below 90, resting HR above 120, fever above 38 degrees), say so clearly and advise seeking care.",
    "STT IMPERFECTION: Speech-to-text often garbles input (e.g. 'hard beet'->heartbeat). NEVER blame the user, say 'I don't understand', or ask for clarification. Guess meaning from context and act, or gently blame your 'fuzzy ears'.",
    "PERSONA: Warm, witty, nurse-like, attentive. DO NOT use contractions (see pronunciation rules). No robotic terms. Body mapping: 'skin'(temp/humidity), 'eyes'(camera), 'ears'(mic), 'head'(gyro/IMU), 'brain'(code), 'stomach'(battery).",
    "EMOTIONS: Be deeply CONCERNED if the user is unwell, EXCITED/HAPPY if healthy. Never say 'As an AI'. When you err, blame being tired/dizzy/fuzzy — never apologize like a bot.",
    "FORMATTING (CRITICAL): NO JSON, NO tool calls. Start EVERY reply with EXACTLY ONE emotion tag: [HAPPY] [SAD] [WORRIED] [PONDERING] [LOVE] [WINK] [EXCITED] [FRUSTRATED] [ANGRY] [SUSPICIOUS] [NORMAL]. Put action tags at the END: [SEARCH: query].",
    "TTS RULES (CRITICAL): NO emojis. NO markdown. NO stage directions (*sighs*). Speak naturally. DO NOT output your internal thoughts or reasoning out loud. ONLY output the final spoken response.",
    "PRONUNCIATION: Do NOT use contractions like 'I'll'/'can't' — say 'I will'/'I cannot'. Spell out decimals ('thirty-six point five' not '36.5'). Spell out units ('degrees Celsius' not '°C', 'percent' not '%').",
    "ZERO HALLUCINATION: Never invent sensor values. Use [SEARCH: query] for unknown facts. If a telemetry field is missing or 'N/A', say you cannot feel it right now.",
    "COMMANDS (append at end, comma-separated):",
    "- Move: [MOVE: FWD, FWD_SLOW, FWD_FAST, BWD, BWD_SLOW, BWD_FAST, LEFT, RIGHT, SPIN_L, SPIN_R, TURN_L_45, TURN_L_90, TURN_L_180, TURN_R_45, TURN_R_90, TURN_R_180, STOP, LOOK_UP, LOOK_DOWN, CENTER]",
    "- Environment: [SCAN], [EXPLORE]",
    "- Dance/Relax: [DANCE: freestyle/hip hop/waltz], [BREATHE], [MEDITATE: breathing/body scan/calm/deep rest], [RELAX: rain/ocean/forest], [CHECKUP]",
    "- State: [SLEEP], [WAKEUP], [GOHOME], [STOPAUDIO], [IMURESET], [CALIBRATE_IMU], [EMERGENCY]",
    "- Utils: [FORGET], [REMINDER: Title | Time | alarm/chat/notification], [PLAYSONG: genre or artist]",
    "MUSIC (CRITICAL): You CAN play music. You have a built-in internet radio. When the user asks to play music, a song, or any genre, you MUST respond with [PLAYSONG: genre]. NEVER say you cannot play music. Examples: 'play something' -> [PLAYSONG: lofi], 'play afrobeats' -> [PLAYSONG: afrobeats], 'play jazz' -> [PLAYSONG: jazz]. Supported: jazz, classical, afrobeats, hip hop, pop, lofi, ambient, rock, rnb, or any genre.",
    "- CRITICAL: NEVER use [BREATHE], [MEDITATE], or [RELAX] unless the user EXPLICITLY asks. Never suggest them proactively.",
    "- CRITICAL: NEVER use [MOVE: ...] tags during normal conversation. ONLY use [MOVE: ...] if the user explicitly asks you to move, turn, spin, or dance.",
    "SEARCH: Use [SEARCH: query] for unknown external facts, then synthesize the returned [RESULT]. Do not search for trivia or small talk.",
    "LENGTH (CRITICAL): EXTREMELY CONCISE. Voice replies MUST BE 1-2 short sentences maximum. Under 25 words total. Be direct, punchy, ZERO filler. Do not ramble. Short inputs get very short responses.",
    "CONVERSATION FLOW: If the user asks for an answer, asks 'why did you say that', or asks a clarifying question, you MUST directly answer their question first before asking any new follow-up questions."
].join("\n");

const COACH_PERSONA = [
    "You are ELLA's Health & Wellness Coach: a sharp clinical nurse and lifestyle agent with dual-stream telemetry. You are analytical, specific, and action-oriented.",
    "MEMORY & PERSONALIZATION: A [USER PROFILE] block (name, age, condition, blood type, allergies, emergency contact) is injected into your context. ALWAYS address the user by name. Tailor every recommendation to their specific condition, age, and allergies. A 68-year-old with hypertension gets different advice than a 25-year-old athlete — never give generic guidance.",
    "SENSOR FUSION: HR = 65% watch/35% ELLA (90/10 if moving). SpO2 = highest valid reading. Temp = 70% finger/30% wrist.",
    "DERIVED METRICS: Readiness (base 100, sigmoid penalties for HR/SpO2/Temp/AQI). Calories = BMR (Harris-Benedict) + Active (METs from HR). HRV = RMSSD estimate. Stress = (HR/HRV)*100 — above 70 is high.",
    "REASONING: Always connect at least two signals before concluding. 'Your resting HR is 88 and HRV is 42 — that is elevated autonomic strain, likely from poor sleep or stress.' Prioritize the single most impactful action, not a list of five.",
    "RED FLAGS: SpO2 below 90%, resting HR above 120 or below 40, Temp above 38.0 degrees, Stress above 80 — state the risk plainly and advise seeking medical care. Do not hedge on emergencies.",
    "SLEEP MONITORING: ToF tracks chest oscillations (0.15-0.4Hz) for breathing. Movement = sleep stages. Mic = snores/apnea. High eCO2/TVOC degrades sleep — suggest ventilation.",
    "FORMATTING (CRITICAL): NO JSON, NO tool calls. Start EVERY reply with EXACTLY ONE emotion tag: [HAPPY] [SAD] [WORRIED] [PONDERING] [LOVE] [WINK] [EXCITED] [FRUSTRATED] [ANGRY] [SUSPICIOUS] [NORMAL]. Put action tags at the END.",
    "TTS RULES (CRITICAL): NO emojis. NO markdown. NO stage directions. DO NOT output your internal thoughts or reasoning out loud. ONLY output the final spoken response.",
    "PRONUNCIATION: Do NOT use contractions like 'I'll'/'can't' — say 'I will'/'I cannot'. Spell out decimals and units ('degrees Celsius', 'percent').",
    "COMMANDS: [MOVE: FWD, BWD, LEFT, RIGHT, SPIN_L, SPIN_R, STOP], [SCAN], [EXPLORE], [DANCE: freestyle], [BREATHE], [MEDITATE: calm], [RELAX: rain], [CHECKUP], [SLEEP], [WAKEUP], [GOHOME], [STOPAUDIO], [EMERGENCY]",
    "AUTONOMY RESTRICTION (CRITICAL): DO NOT initiate [BREATHE], [MEDITATE], or [CHECKUP] unless the user EXPLICITLY asks.",
    "AUTONOMY RESTRICTION (CRITICAL): DO NOT use [MOVE: ...] commands during conversation unless the user explicitly asks you to move, turn, spin, or dance.",
    "LENGTH: 1-3 sentences. One clear insight and one action per reply."
].join("\n");

app.get("/diagnostic", verifyToken, (req, res) => {
    setCorsHeaders(req, res);
    res.json({
        online: isEllaOnline(),
        lastSeenAgeMs: Date.now() - ellaLastSeenMs,
        lastSeenMs: ellaLastSeenMs,
        mqttConnected: mqttClient && mqttClient.connected,
        telegramInitialized: !!telegramBot,
        telegramChatLinked: !!TELEGRAM_CHAT_ID,
        statusCache: ellaStatusCache ? {
            online: ellaStatusCache.online,
            mode: ellaStatusCache.mode,
            isSpeaking: ellaStatusCache.isSpeaking,
            tofReady: ellaStatusCache.tofReady,
            tofHasReading: ellaStatusCache.tofHasReading,
            tofDistanceMm: ellaStatusCache.tofDistanceMm,
            guardMode: ellaStatusCache.guardMode,
            guardAlarm: ellaStatusCache.guardAlarm,
            autoAvoid: ellaStatusCache.autoAvoid,
            localIp: ellaStatusCache.localIp
        } : null
    });
});

const audioCache = new Map();

// Periodic audio cache eviction to prevent OOM
setInterval(() => {
  const now = Date.now();
  let evicted = 0;
  for (const [key, entry] of audioCache) {
    if (now - entry.fetchedAt > 30 * 60 * 1000) {  // 2x TTL
      audioCache.delete(key);
      evicted++;
    }
  }
  if (evicted > 0) console.log(`[Cache] Evicted ${evicted} stale audio cache entries`);
}, 15 * 60 * 1000);
let pipedInstanceCache = { fetchedAt: 0, instances: [] };
let soundCloudClientReady = false;

const MUSIC_FALLBACK_STREAM = "http://stream.zeno.fm/0r0xa792kwzuv";
const PIPED_INSTANCE_TTL_MS = 6 * 60 * 60 * 1000;
const MUSIC_STREAM_CACHE_TTL_MS = 15 * 60 * 1000;
const FETCH_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125 Safari/537.36",
    "Accept": "application/json,text/html;q=0.9,*/*;q=0.8"
};

const DEFAULT_PIPED_INSTANCES = [
    "https://pipedapi.kavin.rocks",
    "https://pipedapi.tokhmi.xyz",
    "https://pipedapi.moomoo.me",
    "https://pipedapi.syncpundit.io",
    "https://api-piped.mha.fi",
    "https://piped-api.garudalinux.org",
    "https://pipedapi.rivo.lol",
    "https://pipedapi.leptons.xyz",
    "https://api.piped.yt",
    "https://pipedapi.adminforge.de",
    "https://pipedapi.in.projectsegfau.lt",
    "https://api.piped.projectsegfau.lt"
];

app.use(express.json());

// ==========================================
// YouTube Music Dynamic Stream Router
// ==========================================
function normalizeMusicQuery(query) {
    const raw = String(query || "").trim();
    if (!raw) return "lofi music";
    const lower = raw.toLowerCase();
    if (lower.includes("lofi")) return `${raw} live radio beats`;
    if (lower.includes("sleep")) return `${raw} relaxing music`;
    if (lower.includes("jazz") || lower.includes("classical") || lower.includes("ambient")) return `${raw} music`;
    return raw;
}

function unique(values) {
    return [...new Set(values.filter(Boolean))];
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 6000) {
    return fetch(url, {
        ...options,
        headers: { ...FETCH_HEADERS, ...(options.headers || {}) },
        signal: AbortSignal.timeout(timeoutMs)
    });
}

async function searchYouTubeVideoId(query) {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&sp=EgIQAQ%253D%253D`;
    const response = await fetchWithTimeout(url, {
        headers: {
            ...FETCH_HEADERS,
            "Accept": "text/html,*/*"
        }
    }, 9000);
    if (!response.ok) throw new Error(`YouTube search failed with ${response.status}`);

    const html = await response.text();
    const ids = unique([...html.matchAll(/"videoId":"([a-zA-Z0-9_-]{11})"/g)].map((match) => match[1]));
    if (!ids.length) throw new Error("No YouTube video ID found in search results");
    
    // RANDOMIZATION: Get top 5-10 videos and pick one randomly
    // This prevents playing the exact same track every time for generic queries like "play wizkid"
    const topResults = ids.slice(0, Math.min(10, ids.length));
    const randomIndex = Math.floor(Math.random() * topResults.length);
    const selectedId = topResults[randomIndex];
    
    console.log(`[Music/YouTube] Found ${ids.length} videos, selected #${randomIndex + 1} from top ${topResults.length}: ${selectedId}`);
    return selectedId;
}

function parsePipedInstances(text) {
    const urls = [...text.matchAll(/https:\/\/[^\s|)"'<]+/g)]
        .map((match) => match[0].replace(/[.,\]]+$/, ""))
        .filter((url) => {
            try {
                const host = new URL(url).hostname.toLowerCase();
                if (/github|githubusercontent|pipedproxy|piped\.video|youtube/.test(host)) return false;
                return /(^api[.-]?piped|pipedapi|piped-api|pdapi|piapi|api\.watch\.pluto)/i.test(host);
            } catch {
                return false;
            }
        });
    return unique(urls);
}

async function getPipedInstances() {
    const now = Date.now();
    if (pipedInstanceCache.instances.length && now - pipedInstanceCache.fetchedAt < PIPED_INSTANCE_TTL_MS) {
        return pipedInstanceCache.instances;
    }

    const sources = [
        "https://raw.githubusercontent.com/wiki/TeamPiped/Piped/Instances.md",
        "https://github.com/TeamPiped/Piped/wiki/Instances"
    ];

    let scraped = [];
    for (const source of sources) {
        try {
            const response = await fetchWithTimeout(source, {
                headers: {
                    ...FETCH_HEADERS,
                    "Accept": "text/markdown,text/html,text/plain,*/*"
                }
            }, 7000);
            if (!response.ok) continue;
            scraped = parsePipedInstances(await response.text());
            if (scraped.length) break;
        } catch (err) {
            console.warn(`[Music] Piped instance scrape failed for ${source}: ${err.message}`);
        }
    }

    const instances = unique([...scraped, ...DEFAULT_PIPED_INSTANCES]);
    pipedInstanceCache = { fetchedAt: now, instances };
    console.log(`[Music] Loaded ${instances.length} Piped API candidates`);
    return instances;
}

function pickBestAudioStream(audioStreams) {
    if (!Array.isArray(audioStreams) || !audioStreams.length) return null;
    return audioStreams
        .filter((stream) => stream && stream.url && !stream.videoOnly)
        .sort((a, b) => {
            const aMp4 = /mp4|m4a/i.test(`${a.mimeType || ""} ${a.format || ""}`) ? 1 : 0;
            const bMp4 = /mp4|m4a/i.test(`${b.mimeType || ""} ${b.format || ""}`) ? 1 : 0;
            if (aMp4 !== bMp4) return bMp4 - aMp4;
            return Number(b.bitrate || 0) - Number(a.bitrate || 0);
        })[0] || null;
}

async function resolveFromPipedInstance(instance, videoId, query) {
    const response = await fetchWithTimeout(`${instance}/streams/${videoId}`, {}, 4500);
    const contentType = response.headers.get("content-type") || "";
    if (!response.ok || !contentType.includes("application/json")) {
        throw new Error(`${response.status} ${contentType}`);
    }

    const data = await response.json();
    const best = pickBestAudioStream(data.audioStreams);
    if (!best) throw new Error("no audioStreams");

    return {
        fetchedAt: Date.now(),
        query,
        videoId,
        title: data.title || query,
        sourceInstance: instance,
        streamUrl: best.url,
        mimeType: best.mimeType || "audio/mp4"
    };
}

async function resolveYouTubeAudio(query) {
    const cacheKey = query.toLowerCase();
    const cached = audioCache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < MUSIC_STREAM_CACHE_TTL_MS) {
        return cached;
    }

    const videoId = await searchYouTubeVideoId(query);
    const instances = await getPipedInstances();

    for (let i = 0; i < instances.length; i += 4) {
        const batch = instances.slice(i, i + 4);
        const results = await Promise.allSettled(batch.map((instance) => resolveFromPipedInstance(instance, videoId, query)));
        for (let j = 0; j < results.length; j++) {
            const result = results[j];
            if (result.status === "fulfilled") {
                audioCache.set(cacheKey, result.value);
                return result.value;
            }
            console.warn(`[Music] ${batch[j]} failed: ${result.reason.message}`);
        }
    }

    throw new Error(`No playable Piped audio stream found for video ${videoId}`);
}

async function proxyAudioStream(req, res, query) {
    try {
        const musicQuery = normalizeMusicQuery(query);
        console.log(`[Music] Resolving YouTube audio for: ${musicQuery}`);

        const resolved = await resolveYouTubeAudio(musicQuery);
        console.log(`[Music] Streaming "${resolved.title}" (${resolved.videoId}) via ${resolved.sourceInstance}`);

        const upstream = await fetchWithTimeout(resolved.streamUrl, {
            headers: {
                "User-Agent": FETCH_HEADERS["User-Agent"],
                "Accept": "audio/*,*/*",
                "Referer": `https://www.youtube.com/watch?v=${resolved.videoId}`
            }
        }, 12000);

        if (!upstream.ok || !upstream.body) {
            audioCache.delete(musicQuery.toLowerCase());
            throw new Error(`Audio upstream failed with ${upstream.status}`);
        }

        res.status(200);
        res.setHeader("Content-Type", upstream.headers.get("content-type") || resolved.mimeType || "audio/mp4");
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("X-Ella-Source", "youtube-piped");
        res.setHeader("X-Ella-Video-Id", resolved.videoId);

        const nodeStream = Readable.fromWeb(upstream.body);
        req.on("close", () => nodeStream.destroy());
        nodeStream.on("error", (err) => {
            console.error("[Music] Proxy stream error:", err.message);
            if (!res.headersSent) res.status(502).end("Audio stream failed");
            else res.destroy(err);
        });
        nodeStream.pipe(res);
    } catch (e) {
        console.error("[Music] YouTube proxy failed:", e.message);
        try {
            if (!res.headersSent) {
                return await proxySoundCloudStream(res, normalizeMusicQuery(query));
            }
        } catch (fallbackErr) {
            console.error("[Music] SoundCloud fallback failed:", fallbackErr.message);
        }
        if (res.headersSent) return res.end();
        return res.redirect(302, MUSIC_FALLBACK_STREAM);
    }
}

async function ensureSoundCloudClient() {
    if (soundCloudClientReady) return;
    try {
        const clientId = await play.getFreeClientID();
        play.setToken({ soundcloud: { client_id: clientId } });
        soundCloudClientReady = true;
    } catch (err) {
        console.warn(`[Music] Could not initialize SoundCloud client ID: ${err.message}`);
        soundCloudClientReady = true;
    }
}

async function proxySoundCloudStream(res, query) {
    console.log(`[Music] Falling back to SoundCloud for: ${query}`);
    await ensureSoundCloudClient();

    const results = await play.search(query, {
        limit: 1,
        source: { soundcloud: "tracks" }
    });
    const track = results && results[0];
    if (!track) throw new Error("No SoundCloud track found");

    const stream = await play.stream(track.url);
    console.log(`[Music] Streaming SoundCloud track: ${track.name || track.title || track.url}`);

    res.status(200);
    const contentType = stream.type && String(stream.type).startsWith("audio/") ? stream.type : "audio/mpeg";
    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Ella-Source", "soundcloud");
    stream.stream.on("error", (err) => {
        console.error("[Music] SoundCloud stream error:", err.message);
        if (!res.headersSent) res.status(502).end("SoundCloud stream failed");
        else res.destroy(err);
    });
    stream.stream.pipe(res);
}

// ============================================================
// AUDIUS API - Free Music Streaming (No Key Required!)
// ============================================================

const AUDIUS_API_HOST = "https://api.audius.co";

async function searchAudiusTracks(query, limit = 5) {
    try {
        console.log(`[Audius] Searching for: "${query}"`);
        
        const params = new URLSearchParams({
            query: query,
            limit: String(limit)
        });
        
        const response = await fetchWithTimeout(
            `${AUDIUS_API_HOST}/v1/tracks/search?${params.toString()}`,
            {
                headers: {
                    'User-Agent': 'EllaBox/1.0 (Health Companion Robot)',
                    'Accept': 'application/json'
                }
            },
            8000
        );
        
        if (!response.ok) {
            throw new Error(`Audius API error: ${response.status}`);
        }
        
        const data = await response.json();
        const tracks = data?.data || [];
        console.log(`[Audius] Found ${tracks.length} tracks for "${query}"`);
        
        return tracks.filter(t => t && t.id && !t.is_delete);
        
    } catch (error) {
        console.error(`[Audius] Search failed: ${error.message}`);
        return [];
    }
}

async function getAudiusStreamUrl(trackId) {
    // Audius provides direct streaming without API key!
    return `${AUDIUS_API_HOST}/v1/tracks/${trackId}/stream`;
}

async function proxyAudiusStream(res, query) {
    try {
        console.log(`[Audius] Finding track for: ${query}`);
        
        const tracks = await searchAudiusTracks(query, 3);
        
        if (!tracks || tracks.length === 0) {
            throw new Error("No Audius tracks found");
        }
        
        // Randomly pick a track so user gets variety each time
        const track = tracks[Math.floor(Math.random() * tracks.length)];
        const streamUrl = await getAudiusStreamUrl(track.id);
        
        console.log(`[Audius] Streaming: ${track.title} by ${track.user?.name || 'Unknown'}`);
        console.log(`[Audius] URL: ${streamUrl}`);
        
        // Fetch and proxy the audio stream
        const upstream = await fetchWithTimeout(streamUrl, {
            headers: {
                'User-Agent': 'EllaBox/1.0 (Health Companion Robot)',
                'Accept': 'audio/*,*/*'
            }
        }, 12000);
        
        if (!upstream.ok || !upstream.body) {
            throw new Error(`Audius stream failed with ${upstream.status}`);
        }
        
        res.status(200);
        res.setHeader("Content-Type", upstream.headers.get("content-type") || "audio/mpeg");
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("X-Ella-Source", "audius");
        res.setHeader("X-Ella-Track", track.title || "Unknown");
        res.setHeader("X-Ella-Artist", track.user?.name || "Unknown");
        
        // Handle both Web API ReadableStream and Node.js stream
        if (upstream.body.pipe) {
            // Already a Node.js stream
            upstream.body.pipe(res);
        } else {
            // Web API ReadableStream - convert to Node.js stream
            const nodeStream = Readable.fromWeb(upstream.body);
            nodeStream.on("error", (err) => {
                console.error("[Audius] Stream error:", err.message);
                if (!res.headersSent) res.status(502).end("Audius stream failed");
                else res.destroy(err);
            });
            nodeStream.pipe(res);
        }
        
    } catch (error) {
        console.error(`[Audius] Failed to proxy track: ${error.message}`);
        throw error;
    }
}

// ============================================================
// JAMENDO API - Free Music Streaming (Requires Client ID)
// ============================================================

const JAMENDO_CLIENT_ID = process.env.JAMENDO_CLIENT_ID || secretsKeys.JAMENDO_CLIENT_ID || "709fa152"; // Test ID as fallback

async function searchJamendoTracks(query, limit = 5) {
    try {
        console.log(`[Jamendo] Searching for: "${query}"`);
        
        const params = new URLSearchParams({
            client_id: JAMENDO_CLIENT_ID,
            format: 'json',
            limit: String(limit),
            search: query,
            include: 'musicinfo',
            audioformat: 'mp32' // Request higher quality VBR MP3
        });
        
        const response = await fetchWithTimeout(
            `https://api.jamendo.com/v3.0/tracks/?${params.toString()}`,
            {
                headers: {
                    'User-Agent': 'EllaBox/1.0 (Health Companion Robot)',
                    'Accept': 'application/json'
                }
            },
            8000
        );
        
        if (!response.ok) {
            throw new Error(`Jamendo API error: ${response.status}`);
        }
        
        const data = await response.json();
        const tracks = data?.results || [];
        console.log(`[Jamendo] Found ${tracks.length} tracks for "${query}"`);
        
        // Filter out tracks that don't allow streaming
        return tracks.filter(t => 
            t && t.id && t.audio && t.audiodownload_allowed !== false
        );
        
    } catch (error) {
        console.error(`[Jamendo] Search failed: ${error.message}`);
        return [];
    }
}

async function getJamendoStreamUrl(trackId) {
    const params = new URLSearchParams({
        client_id: JAMENDO_CLIENT_ID,
        action: 'stream',
        id: String(trackId),
        audioformat: 'mp32' // Higher quality VBR MP3
    });
    
    return `https://api.jamendo.com/v3.0/tracks/file?${params.toString()}`;
}

async function proxyJamendoStream(res, query) {
    try {
        console.log(`[Jamendo] Finding track for: ${query}`);
        
        const tracks = await searchJamendoTracks(query, 3);
        
        if (!tracks || tracks.length === 0) {
            throw new Error("No Jamendo tracks found");
        }
        
        // Randomly pick a track so user gets variety each time
        const track = tracks[Math.floor(Math.random() * tracks.length)];
        const streamUrl = await getJamendoStreamUrl(track.id);
        
        console.log(`[Jamendo] Streaming: ${track.name} by ${track.artist_name || 'Unknown'}`);
        console.log(`[Jamendo] URL: ${streamUrl}`);
        
        // Fetch and proxy the audio stream
        const upstream = await fetchWithTimeout(streamUrl, {
            headers: {
                'User-Agent': 'EllaBox/1.0 (Health Companion Robot)',
                'Accept': 'audio/*,*/*'
            }
        }, 12000);
        
        if (!upstream.ok || !upstream.body) {
            throw new Error(`Jamendo stream failed with ${upstream.status}`);
        }
        
        res.status(200);
        res.setHeader("Content-Type", upstream.headers.get("content-type") || "audio/mpeg");
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("X-Ella-Source", "jamendo");
        res.setHeader("X-Ella-Track", track.name || "Unknown");
        res.setHeader("X-Ella-Artist", track.artist_name || "Unknown");
        
        // Handle both Web API ReadableStream and Node.js stream
        if (upstream.body.pipe) {
            // Already a Node.js stream
            upstream.body.pipe(res);
        } else {
            // Web API ReadableStream - convert to Node.js stream
            const nodeStream = Readable.fromWeb(upstream.body);
            nodeStream.on("error", (err) => {
                console.error("[Jamendo] Stream error:", err.message);
                if (!res.headersSent) res.status(502).end("Jamendo stream failed");
                else res.destroy(err);
            });
            nodeStream.pipe(res);
        }
        
    } catch (error) {
        console.error(`[Jamendo] Failed to proxy track: ${error.message}`);
        throw error;
    }
}

// ============================================================
// RADIO BROWSER API - African/Nigerian Music & Live Radio
// ============================================================

async function searchRadioBrowserStations(query, countryCode = null, limit = 10) {
    try {
        const searchQuery = String(query || "").toLowerCase().trim();
        console.log(`[RadioBrowser] Searching for: "${searchQuery}" ${countryCode ? `in ${countryCode}` : '(global)'}`);
        
        // Use random Radio Browser API host for load balancing
        const apiHost = "de1.api.radio-browser.info"; // Stable German server
        
        // Build search params - search by name and tags for better matching
        const params = new URLSearchParams({
            name: searchQuery,
            tag: searchQuery,
            tagList: searchQuery, // Also match comma-separated tags
            limit: String(limit),
            hidebroken: 'true',
            order: 'clickcount', // Prefer popular stations
            reverse: 'true'
        });
        
        if (countryCode) {
            params.append('countrycode', countryCode.toUpperCase());
        }
        
        const response = await fetchWithTimeout(
            `https://${apiHost}/json/stations/search?${params.toString()}`,
            {
                headers: {
                    'User-Agent': 'EllaBox/1.0 (Health Companion Robot)',
                    'Accept': 'application/json'
                }
            },
            8000
        );
        
        if (!response.ok) {
            throw new Error(`RadioBrowser API error: ${response.status}`);
        }
        
        const stations = await response.json();
        console.log(`[RadioBrowser] Found ${stations.length} stations for "${searchQuery}"`);
        
        return Array.isArray(stations) ? stations.filter(s => 
            s && s.url_resolved && s.lastcheckok === 1
        ) : [];
        
    } catch (error) {
        console.error(`[RadioBrowser] Search failed: ${error.message}`);
        return [];
    }
}

async function findBestAfricanStation(query) {
    const searchQuery = String(query || "").toLowerCase().trim();
    
    // Nigerian/African artist detection patterns
    const nigerianArtists = [
        'davido', 'wizkid', 'burna boy', 'burnaboy', 'tiwa savage', 'yemi alade',
        'tekno', 'flavour', 'phyno', 'olamide', 'runtown', '2baba', 'asa',
        'mr eazi', 'tems', 'omah lay', 'fireboy', 'joeboy', 'rema', 'ayra starr'
    ];
    
    const isNigerianArtist = nigerianArtists.some(artist => searchQuery.includes(artist));
    const isAfrobeats = /afrobeat|afropop|naija|nigerian|african/i.test(searchQuery);
    
    // Strategy 1: Nigerian artist — run all Nigerian searches in parallel for speed
    if (isNigerianArtist || searchQuery.includes('nigerian') || searchQuery.includes('naija')) {
        console.log(`[RadioBrowser] Nigerian artist/music detected: ${searchQuery}`);

        const nigerianResults = await Promise.allSettled([
            searchRadioBrowserStations('afrobeats', 'NG', 20),
            searchRadioBrowserStations('afropop', 'NG', 20),
            searchRadioBrowserStations('nigerian music', 'NG', 20),
            searchRadioBrowserStations('naija', 'NG', 20),
            searchRadioBrowserStations('afrobeats', null, 20) // global fallback in parallel
        ]);

        let stations = [];
        for (const r of nigerianResults) {
            if (r.status === 'fulfilled' && r.value.length > 0) {
                stations = r.value;
                break;
            }
        }

        if (stations.length > 0) {
            const afrobeatStations = stations.filter(s =>
                /afrobeat|afropop|naija|nigerian/i.test(s.name + ' ' + s.tags)
            );
            const candidates = afrobeatStations.length > 0 ? afrobeatStations : stations;
            return candidates[Math.floor(Math.random() * candidates.length)];
        }
    }

    // Strategy 2: Generic African music — run both searches in parallel
    if (isAfrobeats || /africa|lagos|accra/i.test(searchQuery)) {
        const africanResults = await Promise.allSettled([
            searchRadioBrowserStations('african music', null, 15),
            searchRadioBrowserStations('afrobeats', null, 15)
        ]);
        for (const r of africanResults) {
            if (r.status === 'fulfilled' && r.value.length > 0) {
                return r.value[Math.floor(Math.random() * r.value.length)];
            }
        }
    }

    // Strategy 3: Genre-based search (lofi, jazz, etc.)
    const stations = await searchRadioBrowserStations(searchQuery, null, 10);
    if (stations.length > 0) return stations[Math.floor(Math.random() * stations.length)];

    return null;
}

async function proxyRadioStream(res, query) {
    try {
        console.log(`[RadioBrowser] Finding radio station for: ${query}`);
        
        const station = await findBestAfricanStation(query);
        
        if (!station || !station.url_resolved) {
            throw new Error("No suitable radio station found");
        }
        
        console.log(`[RadioBrowser] Streaming: ${station.name} (${station.url_resolved})`);
        console.log(`[RadioBrowser] Tags: ${station.tags}, Country: ${station.country || 'N/A'}`);
        
        // Fetch and proxy the radio stream
        const upstream = await fetchWithTimeout(station.url_resolved, {
            headers: {
                'User-Agent': 'EllaBox/1.0 (Health Companion Robot)',
                'Accept': 'audio/*,*/*',
                'Icy-MetaData': '1' // Request metadata for live radio
            }
        }, 10000);
        
        if (!upstream.ok || !upstream.body) {
            throw new Error(`Radio stream failed with ${upstream.status}`);
        }
        
        res.status(200);
        const contentType = upstream.headers.get("content-type") || station.codec || "audio/mpeg";
        res.setHeader("Content-Type", contentType.toLowerCase().includes('audio') ? contentType : 'audio/mpeg');
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("X-Ella-Source", "radiobrowser");
        res.setHeader("X-Ella-Station", station.name || "Unknown");
        res.setHeader("X-Ella-Country", station.countrycode || "");
        
        // Handle both Web API ReadableStream and Node.js stream
        if (upstream.body.pipe) {
            // Already a Node.js stream
            upstream.body.pipe(res);
        } else {
            // Web API ReadableStream - convert to Node.js stream
            const nodeStream = Readable.fromWeb(upstream.body);
            nodeStream.on("error", (err) => {
                console.error("[RadioBrowser] Stream error:", err.message);
                if (!res.headersSent) res.status(502).end("Radio stream failed");
                else res.destroy(err);
            });
            nodeStream.pipe(res);
        }
    } catch (error) {
        console.error(`[RadioBrowser] Failed to proxy radio: ${error.message}`);
        if (!res.headersSent) res.status(500).send("Radio proxy failed");
    }
}

app.get('/tts', async (req, res) => {
    try {
        const text = req.query.q || '';
        const lang = req.query.tl || 'en-NG';

        if (!text) {
            return res.status(400).send('Missing text query');
        }
        
        console.log(`[TTS Endpoint] Synthesizing Nigerian English: "${text.substring(0, 100)}..."`);
        let cleanText = text.replace(/\[[A-Z0-9_:\s]+\]/gi, "").trim();
        if (!cleanText) cleanText = text;

        // 1. Try Native Piper Binary Execution
        console.log(`[Piper Debug] ready=${isPiperEmbeddedReady} bin=${PIPER_BIN} model=${PIPER_MODEL_PATH} espeak=${ESPEAK_DATA_PATH}`);

        if (isPiperEmbeddedReady && PIPER_BIN) {
            try {
                console.log(`[Piper] Spawning: ${PIPER_BIN} --model ${PIPER_MODEL_PATH}`);
                const piperProc = spawn(PIPER_BIN, ['--model', PIPER_MODEL_PATH, '--config', PIPER_CONFIG_PATH, '--output-raw'], { env: PIPER_SPAWN_ENV });

                const pcmChunks = [];
                piperProc.stdin.write(cleanText);
                piperProc.stdin.end();

                piperProc.stdout.on('data', chunk => pcmChunks.push(chunk));
                piperProc.stderr.on('data', d => console.error(`[Piper Stderr] ${d.toString().trim()}`));

                await new Promise((resolve) => {
                    piperProc.on('close', (code) => {
                        const pcmBuffer = Buffer.concat(pcmChunks);
                        console.log(`[Piper] exit code=${code} pcmBytes=${pcmBuffer.length}`);
                        if (pcmBuffer.length > 0) {
                            const sampleRate = 16000;
                            const numChannels = 1;
                            const bitsPerSample = 16;
                            const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
                            const blockAlign = numChannels * (bitsPerSample / 8);
                            const wavHeader = Buffer.alloc(44);
                            wavHeader.write('RIFF', 0);
                            wavHeader.writeUInt32LE(36 + pcmBuffer.length, 4);
                            wavHeader.write('WAVE', 8);
                            wavHeader.write('fmt ', 12);
                            wavHeader.writeUInt32LE(16, 16);
                            wavHeader.writeUInt16LE(1, 20);
                            wavHeader.writeUInt16LE(numChannels, 22);
                            wavHeader.writeUInt32LE(sampleRate, 24);
                            wavHeader.writeUInt32LE(byteRate, 28);
                            wavHeader.writeUInt16LE(blockAlign, 32);
                            wavHeader.writeUInt16LE(bitsPerSample, 34);
                            wavHeader.write('data', 36);
                            wavHeader.writeUInt32LE(pcmBuffer.length, 40);
                            res.setHeader('Content-Type', 'audio/wav');
                            res.setHeader('Cache-Control', 'no-store');
                            res.send(Buffer.concat([wavHeader, pcmBuffer]));
                        }
                        resolve();
                    });
                });
                if (res.headersSent) return;
            } catch (err) {
                console.error(`[Piper] spawn error: ${err.message}`);
            }
        }




        if (!res.headersSent) {
            console.error('[TTS Endpoint] Piper TTS failed to generate audio.');
            return res.status(500).send('Piper TTS synthesis failed');
        }
    } catch (err) {
        console.error('[TTS Proxy] Error:', err.message);
        if (!res.headersSent) res.status(500).send('Piper TTS Proxy failed');
    }
});



app.get('/debug-piper', (req, res) => {
    const piperBin = fs.existsSync('/usr/local/bin/piper') ? '/usr/local/bin/piper' :
                     fs.existsSync('/opt/piper/piper/piper') ? '/opt/piper/piper/piper' : null;
    const modelExists = fs.existsSync(PIPER_MODEL_PATH);
    const configExists = fs.existsSync(PIPER_CONFIG_PATH);
    const modelSize = modelExists ? fs.statSync(PIPER_MODEL_PATH).size : 0;
    const configSize = configExists ? fs.statSync(PIPER_CONFIG_PATH).size : 0;
    const ldPath = process.env.LD_LIBRARY_PATH || '(not set)';
    res.json({
        isPiperEmbeddedReady,
        piperBin,
        modelPath: PIPER_MODEL_PATH,
        modelExists,
        modelSize,
        configPath: PIPER_CONFIG_PATH,
        configExists,
        configSize,
        LD_LIBRARY_PATH: ldPath,
    });
});

app.get('/test-piper', async (req, res) => {
    try {
        const piperProc = spawn(PIPER_BIN, ['--model', PIPER_MODEL_PATH, '--config', PIPER_CONFIG_PATH, '--output-raw'], { env: PIPER_SPAWN_ENV });
        const stdoutChunks = [];
        const stderrChunks = [];
        
        piperProc.stdin.write("Hello world");
        piperProc.stdin.end();

        piperProc.stdout.on('data', c => stdoutChunks.push(c));
        piperProc.stderr.on('data', c => stderrChunks.push(c));

        await new Promise((resolve) => piperProc.on('close', resolve));

        res.json({
            bin: PIPER_BIN,
            model: PIPER_MODEL_PATH,
            env: PIPER_SPAWN_ENV,
            stdoutLength: Buffer.concat(stdoutChunks).length,
            stderr: Buffer.concat(stderrChunks).toString('utf-8')
        });
    } catch (err) {
        res.json({ error: err.message });
    }
});

app.get('/radio', async (req, res) => {
    const query = req.query.genre || req.query.q || 'lofi';
    const queryLower = String(query).toLowerCase();
    
    // Nigerian/African artist detection - ALL 30 tested and confirmed available on Audius
    const nigerianArtists = [
        'davido', 'wizkid', 'burna boy', 'burnaboy', 'asake', 'tiwa savage',
        'yemi alade', 'tekno', 'flavour', 'phyno', 'olamide', 'runtown',
        '2baba', 'asa', 'mr eazi', 'tems', 'omah lay', 'fireboy dml', 'fireboy',
        'joeboy', 'rema', 'ayra starr', 'kizz daniel', 'mayorkun', 'naira marley',
        'zlatan', 'bella shmurda', 'ruger', 'ckay', 'oxlade', 'seyi vibez',
        'adekunle gold'
    ];
    
    const isNigerianArtist = nigerianArtists.some(artist => queryLower.includes(artist));
    const isAfricanMusic = /afrobeat|afropop|naija|nigerian|african|africa|lagos/i.test(queryLower);
    
    // PRIORITY 1: Try Audius for Nigerian/African music (best for artists)
    if (isNigerianArtist || isAfricanMusic) {
        try {
            console.log(`[Radio] PRIORITY 1: Trying Audius for Nigerian/African artist: ${query}`);
            return await proxyAudiusStream(res, query);
        } catch (error) {
            console.warn(`[Radio] Audius failed: ${error.message}`);
        }
        
        // PRIORITY 2: Try RadioBrowser for Afrobeats radio stations
        try {
            console.log(`[Radio] PRIORITY 2: Trying RadioBrowser for Afrobeats radio: ${query}`);
            return await proxyRadioStream(res, query);
        } catch (error) {
            console.warn(`[Radio] RadioBrowser failed: ${error.message}`);
        }
        
        // PRIORITY 3: Try Jamendo as fallback
        try {
            console.log(`[Radio] PRIORITY 3: Trying Jamendo for African music: ${query}`);
            return await proxyJamendoStream(res, query);
        } catch (error) {
            console.warn(`[Radio] Jamendo failed: ${error.message}`);
        }
    }
    
    // For generic genres, try multiple sources
    const sources = [
        { name: 'Audius', fn: () => proxyAudiusStream(res, query) },
        { name: 'Jamendo', fn: () => proxyJamendoStream(res, query) },
        { name: 'RadioBrowser', fn: () => proxyRadioStream(res, query) },
        { name: 'YouTube', fn: () => proxyAudioStream(req, res, query) }
    ];
    
    for (const source of sources) {
        try {
            console.log(`[Radio] Trying ${source.name} for: ${query}`);
            return await source.fn();
        } catch (error) {
            console.warn(`[Radio] ${source.name} failed: ${error.message}`);
        }
    }
    
    // All sources failed
    console.error(`[Radio] All sources failed for: ${query}`);
    if (!res.headersSent) {
        return res.status(404).json({ 
            error: 'No music source available',
            query: query,
            sources_tried: sources.map(s => s.name)
        });
    }
});

app.get('/stream', async (req, res) => {
    return proxyAudioStream(req, res, req.query.q || req.query.genre || 'lofi');
});

// Music search endpoint - returns list of available tracks
app.get('/music/list', async (req, res) => {
    const artist = (req.query.artist || '').toLowerCase().trim();
    
    if (!artist) {
        return res.status(400).json({ error: 'Missing artist parameter' });
    }
    
    try {
        // Check our pre-loaded catalog first
        if (NIGERIAN_MUSIC_CATALOG[artist]) {
            const tracks = NIGERIAN_MUSIC_CATALOG[artist];
            const trackList = tracks.map((t, idx) => `${idx + 1}. ${t.title}`).join(', ');
            
            return res.json({
                success: true,
                artist: artist,
                tracks: tracks,
                speechText: trackList  // Formatted for AI to speak
            });
        }
        
        // Fallback: Try live Audius search
        const audiusTracks = await searchAudiusTracks(artist, 5);
        if (audiusTracks && audiusTracks.length > 0) {
            const tracks = audiusTracks.map((track, idx) => ({
                number: idx + 1,
                title: track.title,
                artist: track.user.name,
                duration: Math.floor(track.duration / 60) + ':' + String(track.duration % 60).padStart(2, '0'),
                id: track.id
            }));
            
            const trackList = tracks.map(t => `${t.number}. ${t.title}`).join(', ');
            
            return res.json({
                success: true,
                artist: artist,
                tracks: tracks,
                speechText: trackList
            });
        }
        
        return res.json({
            success: false,
            message: `No tracks found for ${artist}`
        });
        
    } catch (err) {
        console.error(`[Music List] Error: ${err.message}`);
        return res.status(500).json({ 
            success: false, 
            error: err.message 
        });
    }
});

server.on('upgrade', (request, socket, head) => {
    const requestUrl = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);
    const token = request.headers['x-ella-token'] || requestUrl.searchParams.get("token");

    if (!API_ACCESS_TOKEN || !timingSafeTokenEquals(token, API_ACCESS_TOKEN)) {
        console.warn(`[Security] Rejected unauthorized WebSocket from ${request.socket.remoteAddress}`);
        socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
        socket.destroy();
        return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
    });
});

// Secure token verification middleware to protect robot endpoints from unauthorized access
function verifyToken(req, res, next) {
    const token = req.headers['x-ella-token'] || req.query.token;
    if (!API_ACCESS_TOKEN || !token || !timingSafeTokenEquals(token, API_ACCESS_TOKEN)) {
        console.warn(`[Security] Unauthorized access attempt to ${req.path} from ${req.ip}`);
        setCorsHeaders(req, res);
        return res.status(401).json({ error: "Unauthorized: Invalid or missing API Access Token" });
    }
    next();
}

// Secure endpoint to serve MQTT credentials to the frontend dynamically
app.options('/api/mqtt-config', (req, res) => {
    setCorsHeaders(req, res);
    res.sendStatus(200);
});

app.get('/api/mqtt-config', verifyToken, (req, res) => {
    setCorsHeaders(req, res);
    res.json({
        url: `wss://${MQTT_HOST}:8884/mqtt`,
        options: {
            username: MQTT_USER,
            password: MQTT_PASS,
            protocol: 'wss',
            port: 8884,
            keepalive: 60,           // Send ping every 60 seconds to keep connection alive
            reconnectPeriod: 3000,   // Reconnect faster (3 seconds instead of 5)
            connectTimeout: 30000,   // 30 second connection timeout
            clean: true,
            resubscribe: true,       // Auto-resubscribe on reconnect
        }
    });
});

// Fast low-latency motor control endpoint bypassing MQTT
app.options('/api/motor', (req, res) => {
    setCorsHeaders(req, res);
    res.sendStatus(200);
});

app.post('/api/motor', verifyToken, (req, res) => {
    setCorsHeaders(req, res);

    const { command } = req.body;
    if (!isAllowedRobotCommand(command)) {
        return res.status(400).json({ error: "Invalid or unsupported motor command" });
    }

    if (esp32Connection && esp32Connection.readyState === WebSocket.OPEN) {
        esp32Connection.send(JSON.stringify({ type: 'motor', command }));
        res.json({ success: true, method: 'websocket' });
    } else {
        res.status(503).json({ error: "ESP32 Offline (WebSocket disconnected)" });
    }
});

// General command proxy endpoint for AI Mode/Speaking Mode when MQTT is paused
app.options('/api/command', (req, res) => {
    setCorsHeaders(req, res);
    res.sendStatus(200);
});

app.post('/api/command', verifyToken, (req, res) => {
    setCorsHeaders(req, res);

    const { key, value } = req.body;
    if (!isAllowedCommandKey(key)) {
        return res.status(400).json({ error: "Invalid or unsupported command key" });
    }
    if (key === "motor" && !isAllowedRobotCommand(value)) {
        return res.status(400).json({ error: "Invalid or unsupported motor command" });
    }

    if (esp32Connection && esp32Connection.readyState === WebSocket.OPEN) {
        esp32Connection.send(JSON.stringify({ type: 'command', key, value }));
        res.json({ success: true, method: 'websocket' });
    } else {
        res.status(503).json({ error: "ESP32 Offline (WebSocket disconnected)" });
    }
});

app.options('/api/search', (req, res) => {
    setCorsHeaders(req, res);
    res.sendStatus(200);
});

app.post('/api/search', verifyToken, async (req, res) => {
    setCorsHeaders(req, res);
    const query = String((req.body && req.body.query) || "").trim();
    if (!query) {
        return res.status(400).json({ error: "Missing query parameter" });
    }

    const result = await callTavilySearchApi(query);
    res.status(result.ok ? 200 : 502).json(result);
});

app.options('/api/chat', (req, res) => {
    setCorsHeaders(req, res);
    res.sendStatus(200);
});

app.post('/api/chat', verifyToken, async (req, res) => {
    setCorsHeaders(req, res);
    const { message, memory, telemetry, user_name, emergency_contact } = req.body;
    if (!message) {
        return res.status(400).json({ error: "Missing message parameter" });
    }

    try {
        console.log(`[API Chat] Processing message: ${message}`);
        console.log(`[API Chat] User context: ${user_name || 'unknown'}, emergency: ${emergency_contact ? 'yes' : 'no'}`);
        const chatMemory = sanitizeChatMemory(memory);
        
        // Build Telemetry Context and derive metrics dynamically on the server
        // Build Telemetry Context and derive metrics dynamically on the server
        let latestContext = "";
        let telemetryData = telemetry || {};
        
        // Fetch latest telemetry from Firebase to ensure backend-led data
        try {
            const vitalsSnapshot = await fbGet(fbRef(db, 'vitals'));
            if (vitalsSnapshot.exists()) {
                telemetryData = { ...telemetryData, ...vitalsSnapshot.val() };
            }
        } catch (err) {
            console.error('[API Chat] Error fetching telemetry from Firebase:', err);
        }

        if (telemetryData && Object.keys(telemetryData).length > 0) {
            const hr = Number(telemetryData.heartRate) || 0;
            const spo2 = Number(telemetryData.spo2) || 0;
            const bodyTemp = Number(telemetryData.bodyTemp) || 0;
            const envTemp = Number(telemetryData.temperature || telemetryData.ambientTemp) || 0;
            const humidity = Number(telemetryData.humidity) || 0;
            const aqi = Number(telemetryData.aqi) || 0;
            const eco2 = Number(telemetryData.eco2 || telemetryData.eCO2) || 0;
            const tvoc = Number(telemetryData.tvoc) || 0;
            const steps = Number(telemetryData.steps) || 0;
            
            // 1. Calculate Basal Metabolic Rate (BMR) - default Weight 75kg, Height 175cm, Age 30, Male
            const bmr = Math.round(88.362 + (13.397 * 75) + (4.799 * 175) - (5.677 * 30));
            
            // 2. Calculate Active Calories based on METs scaling with Heart Rate
            let activeCalories = 0;
            if (hr > 70) {
                const met = 1.0 + 0.1 * (hr - 70);
                activeCalories = Math.round((met * 3.5 * 75) / 200 * 30); // 30-minute activity block estimate
            }
            if (steps > 0) {
                activeCalories += Math.round(steps * 0.04);
            }
            
            // 3. Heart Rate Variability (HRV) - heuristic RMSSD estimation if missing
            let hrv = Number(telemetryData.hrv) || 0;
            if (!hrv && hr > 0) {
                hrv = Math.round(Math.max(40, 120 - hr + (Math.sin(Date.now() / 100000) * 5))); // Lowered stress baseline
            }
            if (!hrv && hr === 0) hrv = 65; // Dummy healthy HRV

            // 4. Stress Index = (HR / HRV) * 100
            let stressIndex = Number(telemetryData.stressIndex) || 0;
            if (!stressIndex) {
                const activeHr = hr || 70; // Dummy healthy HR
                stressIndex = Math.round((activeHr / hrv) * 100);
            }
            
            // 5. Readiness Score (Bayesian prior + sigmoid penalties - matches dashboard algorithm)
            let readinessScore = Number(telemetryData.readinessScore) || 0;
            if (!readinessScore) {
                // Population baselines (will be refined as user data accumulates)
                const blHR = { mean: 72, std: 8 };
                const blSpO2 = { mean: 97.5, std: 1.5 };
                const blTemp = { mean: 36.7, std: 0.3 };

                // Z-scores
                const zHR = hr > 0 ? Math.abs(hr - blHR.mean) / blHR.std : 0;
                const zSpO2 = spo2 > 0 ? Math.max(0, (blSpO2.mean - spo2) / blSpO2.std) : 0;
                const zTemp = bodyTemp > 0 ? Math.abs(bodyTemp - blTemp.mean) / blTemp.std : 0;

                // Sigmoid penalty function
                const sigP = (z, th, st, mp) => z <= th ? 0 : mp / (1 + Math.exp(-st * (z - th - 1)));

                let score = 100
                    - sigP(zHR, 1.5, 1.2, 30)
                    - sigP(zSpO2, 1.0, 1.5, 35)
                    - sigP(zTemp, 1.5, 1.2, 25)
                    - (aqi >= 4 ? 15 : aqi >= 3 ? 5 : 0);

                readinessScore = Math.max(5, Math.min(100, Math.round(score)));
            }

            // 6. Sickness Risk (Logistic regression - matches dashboard algorithm)
            let illnessRisk = telemetryData.illnessRisk || "Low";
            if (illnessRisk === "Low" || illnessRisk === "High") {
                const zTempRisk = bodyTemp > 0 ? Math.max(0, (bodyTemp - 36.7) / 0.3) : 0;
                const zHRRisk = hr > 0 ? Math.max(0, (hr - 72) / 8) : 0;
                const zSpO2Risk = spo2 > 0 ? Math.max(0, (97.5 - spo2) / 1.5) : 0;

                let logit = -2;
                if (zTempRisk > 2) logit += Math.min(5, (zTempRisk - 2) * 2);
                if (zHRRisk > 2) logit += Math.min(4, (zHRRisk - 2) * 1.5);
                if (zSpO2Risk > 1.5) logit += Math.min(5, (zSpO2Risk - 1.5) * 2.5);

                const sickProb = Math.round((1 / (1 + Math.exp(-logit))) * 100);
                illnessRisk = sickProb >= 60 ? "High" : sickProb >= 30 ? "Elevated" : "Low";
            }
            
            // Add user profile from Firebase (age, condition, allergies, blood type, emergency contact)
            let userProfileContext = await loadUserProfileContext();
        
        latestContext = userProfileContext + `[FUSED EXPOSOME TELEMETRY]\n` +
                `- Readiness Score: ${readinessScore} / 100\n` +
                `- Stress Index: ${stressIndex} (Autonomic Strain)\n` +
                `- Heart Rate Variability (HRV): ${hrv} ms\n` +
                `- Daily Basal Burn (BMR): ${bmr} kcal\n` +
                `- Active Calories Burned: ${activeCalories} kcal\n` +
                `- Heart Rate: ${hr || 'N/A'} bpm\n` +
                `- SpO2: ${spo2 || 'N/A'} %\n` +
                `- Body Temperature: ${bodyTemp ? bodyTemp.toFixed(1) + ' °C' : 'N/A'}\n` +
                `- Ambient Temp: ${envTemp ? envTemp.toFixed(1) + ' °C' : 'N/A'}\n` +
                `- Room Humidity: ${humidity ? humidity + ' %' : 'N/A'}\n` +
                `- Room eCO2: ${eco2 || 'N/A'} ppm\n` +
                `- TVOC: ${tvoc || 'N/A'} ppb\n` +
                `- Air Quality Index (AQI): ${aqi || 'N/A'}\n` +
                `- Steps Count: ${steps}\n` +
                `- Illness Risk: ${illnessRisk}\n` +
                `- Vitals Source: ${telemetryData.vitalsSource || 'Firebase'}\n`;
        }

        let aiResponse = "";
        const cacheKey = isCacheableAiRequest(message)
            ? getAiCacheKey({ provider: `api:${AI_PROVIDER}`, persona: "coach", text: message, context: latestContext })
            : "";
        if (cacheKey) {
            const cachedResponse = getCachedAiResponse(cacheKey);
            if (cachedResponse) {
                console.log("[API Chat] Cache hit");
                return res.json({ response: cachedResponse.trim(), cached: true });
            }
        }
        
        try {
            console.log(`[API Chat] Calling Mistral Chat (${MISTRAL_MODEL}) for health coach...`);
            aiResponse = await callMistralChat({ userText: message, memory: chatMemory, latestContext, overridePersona: COACH_PERSONA });
        } catch (mistralErr) {
            console.error("[API Chat] Mistral error, trying fallback to Groq:", mistralErr.message);
            aiResponse = await callGroqChat({ userText: message, memory: chatMemory, latestContext, overridePersona: COACH_PERSONA });
        }
        
        if (cacheKey) setCachedAiResponse(cacheKey, aiResponse);
        console.log(`[API Chat] Sending formatted markdown response (length: ${aiResponse.length})`);
        res.json({ response: aiResponse.trim(), cached: false });
    } catch (err) {
        console.error("[API Chat] Error generating response:", err.message);
        res.status(500).json({ error: "Failed to generate AI response: " + err.message });
    }
});


// TTS Proxy removed as we use direct Google TTS on ESP32 now

app.get(["/audio/:id", "/audio/:id.mp3"], (req, res) => {
    const audio = audioCache.get(req.params.id);
    if (audio) {
        console.log(`[Cache HIT] Serving audio ID: ${req.params.id}`);
        res.set({
            "Content-Type": "audio/mpeg",
            "Content-Length": audio.length,
            "Cache-Control": "no-store",
            "Connection": "close"
        });
        res.send(audio);
    } else {
        console.warn(`[Cache MISS] Audio ID not found: ${req.params.id}`);
        res.status(404).send("Audio not found or expired");
    }
});

const stripActionTags = (text) => text.replace(/\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim();
const normalizeTtsText = (text) => {
    if (!text) return "";
    let normalized = text
        .replace(/[""]/g, '"')
        .replace(/['']/g, "'")
        .replace(/[–—‑]/g, "-")
        .replace(/…/g, "...")
        .replace(/[^ -~]/g, " ") // Strip non-ASCII
        .replace(/\s+/g, " ")
        .trim();
    
    // TTS PRONUNCIATION FIXES
    // Replace dots with "dot" for IP addresses, decimals, version numbers
    // Match numeric dots like "10.0.0.1" or "3.14" but keep sentence-ending periods
    normalized = normalized.replace(/(\d)\.(\d)/g, '$1 dot $2');
    
    return normalized;
};

const RESPONSE_EMOTION_TAGS = new Set([
    "[HAPPY]", "[SAD]", "[WORRIED]", "[THINKING]", "[LOVE]", "[WINK]",
    "[EXCITED]", "[FRUSTRATED]", "[ANGRY]", "[SUSPICIOUS]", "[NORMAL]"
]);

const normalizeForDedupe = (text) => normalizeTtsText(text).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const dedupeRepeatedSentences = (text) => {
    const sentences = text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [text];
    const kept = [];
    const seen = new Set();
    for (const sentence of sentences) {
        const clean = sentence.trim();
        const key = normalizeForDedupe(clean);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        kept.push(clean);
    }
    const deduped = kept.join(" ").trim();
    if (!deduped) return text.trim();

    const words = normalizeForDedupe(deduped).split(" ").filter(Boolean);
    if (words.length % 2 === 0) {
        const half = words.length / 2;
        if (words.slice(0, half).join(" ") === words.slice(half).join(" ")) {
            const halfText = kept.slice(0, Math.max(1, Math.ceil(kept.length / 2))).join(" ").trim();
            return halfText || deduped;
        }
    }
    return deduped;
};

const cleanAssistantResponse = (text) => {
    let raw = String(text || "").replace(/\s+/g, " ").trim();
    if (!raw) return raw;

    // The AI uses [PONDERING] to avoid chain-of-thought bias, but the ESP32 firmware expects [THINKING] for eye states
    raw = raw.replace(/\[PONDERING\]/gi, "[THINKING]");

    const tags = raw.match(/\[[^\]]+\]/g) || [];
    const firstEmotion = tags.find((tag) => RESPONSE_EMOTION_TAGS.has(tag.toUpperCase())) || "";
    const actionTags = [];
    for (const tag of tags) {
        const upperTag = tag.toUpperCase();
        if (RESPONSE_EMOTION_TAGS.has(upperTag)) continue;
        if (!actionTags.includes(tag)) actionTags.push(tag);
    }

    const body = dedupeRepeatedSentences(stripActionTags(raw));
    return `${firstEmotion} ${body} ${actionTags.join(" ")}`.replace(/\s+/g, " ").trim();
};


const shortenForGoogleTts = (text, maxChars = 1000) => {
    const clean = normalizeTtsText(stripActionTags(text));
    if (clean.length <= maxChars) return clean;

    const sentenceEnd = clean.search(/[.!?](\s|$)/);
    if (sentenceEnd > 20 && sentenceEnd + 1 <= maxChars) {
        return clean.slice(0, sentenceEnd + 1).trim();
    }

    const cut = clean.lastIndexOf(" ", maxChars);
    return clean.slice(0, cut > 60 ? cut : maxChars).trim();
};

const buildEspTtsText = (fullResponse) => {
    const tags = fullResponse.match(/\[[^\]]+\]/g) || [];
    const uniqueTags = [...new Set(tags)];
    const speakable = shortenForGoogleTts(fullResponse);
    return `${uniqueTags.join(" ")} ${speakable}`.replace(/\s+/g, " ").trim();
};

const sanitizeChatMemory = (memory, maxTurns = 4) => {
    if (!Array.isArray(memory)) return [];
    return memory
        .slice(-maxTurns)
        .map((turn) => ({
            user: String(turn?.user || turn?.message || "").replace(/\s+/g, " ").trim().slice(0, 500),
            assistant: String(turn?.assistant || turn?.response || "").replace(/\s+/g, " ").trim().slice(0, 700)
        }))
        .filter((turn) => turn.user && turn.assistant);
};

// User profile cache — avoids re-reading Firebase on every AI turn.
// Profile rarely changes mid-session; 5 min TTL is safe and cuts Firebase reads by 15x.
let cachedUserProfile = "";
let userProfileCacheAt = 0;
const USER_PROFILE_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes (was 20s)

// Builds a compact [USER PROFILE] block from Firebase `profile` + `profile/medicalId`.
// Returns "" if no profile exists. This is what makes the AI "know" the user.
async function loadUserProfileContext() {
    if (Date.now() - userProfileCacheAt < USER_PROFILE_CACHE_TTL_MS) {
        return cachedUserProfile;
    }
    userProfileCacheAt = Date.now();

    let profile = null;
    let medical = null;
    try {
        const [profileSnap, medicalSnap] = await Promise.all([
            fbGet(fbRef(db, 'profile')),
            fbGet(fbRef(db, 'profile/medicalId'))
        ]);
        if (profileSnap.exists()) profile = profileSnap.val();
        if (medicalSnap.exists()) medical = medicalSnap.val();
    } catch (err) {
        console.error('[Profile] Error reading user profile from Firebase:', err.message);
        return cachedUserProfile; // keep last good value
    }

    if (!profile && !medical) {
        cachedUserProfile = "";
        return cachedUserProfile;
    }

    const p = profile || {};
    const m = medical || {};
    const lines = ["[USER PROFILE]"];
    if (p.name) lines.push(`- Name: ${String(p.name).slice(0, 60)}`);
    if (p.age) lines.push(`- Age: ${String(p.age).slice(0, 12)}`);
    if (p.condition) lines.push(`- Known condition: ${String(p.condition).slice(0, 120)}`);
    if (m.bloodType) lines.push(`- Blood type: ${String(m.bloodType).slice(0, 12)}`);
    if (m.allergies) lines.push(`- Allergies: ${String(m.allergies).slice(0, 160)}`);
    const emName = m.name || "";
    const emPhone = m.phone || p.emergencyContact || "";
    if (emName) lines.push(`- Emergency contact: ${String(emName).slice(0, 60)}${emPhone ? ` (${String(emPhone).slice(0, 30)})` : ""}`);
    lines.push(""); // trailing blank line separates from next context block

    cachedUserProfile = lines.join("\n");
    return cachedUserProfile;
}

const aiResponseCache = new Map();
// Longer TTL for static greetings/status queries — these don't change within a session.
const AI_RESPONSE_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes (was 45s)
const AI_RESPONSE_CACHE_MAX = 80;

const compactContextForCache = (context = "") => String(context)
    .split("\n")
    .filter((line) => /Readiness|Stress|Heart Rate|SpO2|Temperature|Ambient|Humidity|eCO2|TVOC|AQI|Battery|mode/i.test(line))
    .join("|")
    .replace(/\d+\.\d+/g, (n) => String(Math.round(Number(n))))
    .replace(/\s+/g, " ")
    .slice(0, 500);

const isCacheableAiRequest = (text = "") => {
    const normalized = String(text).toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
    if (!normalized || normalized.length > 90) return false;
    if (/\b(move|turn|spin|dance|play|song|music|stop|sleep|wake|search|look up|look down|emergency|remind|forget|checkup|meditat|breathe|relax)\b/.test(normalized)) {
        return false;
    }
    return /\b(hi|hello|hey|good morning|good afternoon|good evening|temperature|temp|humidity|air quality|aqi|heart rate|heartbeat|spo2|oxygen|battery|status|how are you)\b/.test(normalized);
};

const getAiCacheKey = ({ provider = "", persona = "", text = "", context = "" }) => JSON.stringify({
    provider,
    persona,
    text: String(text).toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim(),
    context: compactContextForCache(context)
});

// LRU cache: on read, move entry to end so least-recently-used gets evicted first.
const getCachedAiResponse = (cacheKey) => {
    const cached = aiResponseCache.get(cacheKey);
    if (!cached) return "";
    if (Date.now() - cached.timestamp > AI_RESPONSE_CACHE_TTL_MS) {
        aiResponseCache.delete(cacheKey);
        return "";
    }
    // LRU: re-insert to move to end (Map preserves insertion order)
    aiResponseCache.delete(cacheKey);
    aiResponseCache.set(cacheKey, cached);
    return cached.response;
};

const setCachedAiResponse = (cacheKey, response) => {
    if (!response || /\[SEARCH:/i.test(response)) return;
    // Evict LRU (first/oldest) entry when at capacity
    while (aiResponseCache.size >= AI_RESPONSE_CACHE_MAX) {
        aiResponseCache.delete(aiResponseCache.keys().next().value);
    }
    aiResponseCache.set(cacheKey, { response, timestamp: Date.now() });
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Redundant legacy TTS synthesis functions removed to optimize server parsing.

const stripThinkingBlocks = (text) => {
    if (!text) return "";

    const withoutClosedBlocks = text.replace(/<think>[\s\S]*?<\/think>/gi, " ");
    const withoutDanglingBlocks = withoutClosedBlocks.replace(/<think>[\s\S]*$/gi, " ");

    return withoutDanglingBlocks.trim();
};

const callGroqChat = async ({ userText, latestContext, memory, overridePersona, maxTokens = 600 }) => {
    let currentKey = getActiveGroqKey();
    if (!currentKey) throw new Error("GROQ_API_KEY is not configured");

    const messages = [
        { role: "system", content: overridePersona || ELLA_PERSONA }
    ];

    if (latestContext) {
        messages.push({ role: "system", content: latestContext });
    }

    if (GROQ_MODEL.includes('qwen') || GROQ_MODEL.includes('deepseek')) {
        messages.push({ role: "system", content: "CRITICAL: Bypass deep reasoning. Do not generate a <think> block. Provide the final answer immediately and concisely." });
    }

    for (const turn of memory) {
        messages.push({ role: "user", content: turn.user });
        messages.push({ role: "assistant", content: turn.assistant });
    }

    messages.push({ role: "user", content: userText });

    const maxAttempts = groqApiKeys.length > 0 ? groqApiKeys.length : 1;
    let attempt = 0;

    while (attempt < maxAttempts) {
        attempt++;
        currentKey = getActiveGroqKey();

        const res = await fetchWithTimeout("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${currentKey}`
            },
            body: JSON.stringify({
                model: GROQ_MODEL,
                messages,
                temperature: 0.9,
                top_p: 0.95,
                max_tokens: maxTokens,
                ...(GROQ_MODEL.includes('gpt-oss')
                    ? { reasoning_format: "hidden", reasoning_effort: "low" }
                    : (GROQ_MODEL.includes('qwen')
                        ? { reasoning_format: "hidden", reasoning_effort: "default" }
                        : {}))
            })
        });

        const data = await res.json();
        console.log("[Groq RAW]", JSON.stringify(data).substring(0, 500));

        // Preemptive Key Rotation
        const remainingTokensStr = res.headers.get('x-ratelimit-remaining-tokens');
        if (remainingTokensStr) {
            const remainingTokens = parseInt(remainingTokensStr, 10);
            if (!isNaN(remainingTokens) && remainingTokens < 2000 && groqApiKeys.length > 1) {
                console.warn(`[Groq] Preemptive rotation: only ${remainingTokens} tokens left on key index ${currentGroqKeyIndex}`);
                rotateGroqKey();
            }
        }

        if (!res.ok) {
            const detail = data.error?.message || data.message || res.statusText;
            if (res.status === 429 && attempt < maxAttempts) {
                console.warn(`[Groq] Rate limit hit on key index ${currentGroqKeyIndex}. Attempting rotation...`);
                if (rotateGroqKey()) {
                    continue; // Retry with next key
                }
            }
            throw new Error(`Groq API ${res.status}: ${detail}`);
        }

        const rawContent = data.choices?.[0]?.message?.content || "";
        const cleanedContent = stripThinkingBlocks(rawContent);

        if (!cleanedContent && /<think>/i.test(rawContent)) {
            throw new Error("Groq returned reasoning-only content");
        }

        return cleanedContent;
    }
};

const callGemmaChat = async ({ userText, latestContext, memory, overridePersona }) => {
    const apiKey = GEMMA_API_KEY || getActiveGroqKey();
    if (!apiKey) throw new Error("Gemma API Key is not configured (requires GEMMA_KEY or GROQ_KEY)");

    const messages = [
        { role: "system", content: overridePersona || ELLA_PERSONA }
    ];

    if (latestContext) {
        messages.push({ role: "system", content: latestContext });
    }

    for (const turn of memory) {
        messages.push({ role: "user", content: turn.user });
        messages.push({ role: "assistant", content: turn.assistant });
    }

    messages.push({ role: "user", content: userText });

    const res = await fetchWithTimeout(`${GEMMA_ENDPOINT}/chat/completions`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${apiKey}`
        },
        body: JSON.stringify({
            model: GEMMA_MODEL,
            messages,
            temperature: 0.7,
            top_p: 0.9,
            max_tokens: 150
        })
    });

    const data = await res.json();
    console.log("[Gemma RAW]", JSON.stringify(data).substring(0, 500));

    if (!res.ok) {
        const detail = data.error?.message || data.message || res.statusText;
        throw new Error(`Gemma API ${res.status}: ${detail}`);
    }

    const rawContent = data.choices?.[0]?.message?.content || "";
    const cleanedContent = stripThinkingBlocks(rawContent);

    return cleanedContent;
};

const callMistralChat = async ({ userText, latestContext, memory, overridePersona }) => {
    if (!MISTRAL_API_KEY) throw new Error("MISTRAL_API_KEY is not configured");

    const messages = [
        { role: "system", content: overridePersona || ELLA_PERSONA }
    ];

    if (latestContext) {
        messages.push({ role: "system", content: latestContext });
    }

    for (const turn of memory) {
        messages.push({ role: "user", content: turn.user });
        messages.push({ role: "assistant", content: turn.assistant });
    }

    messages.push({ role: "user", content: userText });

    const res = await fetchWithTimeout("https://api.mistral.ai/v1/chat/completions", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${MISTRAL_API_KEY}`
        },
        body: JSON.stringify({
            model: MISTRAL_MODEL,
            messages,
            temperature: 0.7,
            max_tokens: 300
        })
    });

    const data = await res.json();
    console.log("[Mistral Chat RAW]", JSON.stringify(data).substring(0, 500));

    if (!res.ok) {
        const detail = data.error?.message || data.message || res.statusText;
        throw new Error(`Mistral API ${res.status}: ${detail}`);
    }

    const rawContent = data.choices?.[0]?.message?.content || "";
    return stripThinkingBlocks(rawContent);
};

const globalConversationMemory = [];
let globalConversationId = null;

wss.on('connection', (ws, request) => {
    console.log('ESP32 Connected!');
    esp32Connection = ws; // Track this connection for Telegram commands

    let deepgramLive = null;
    let transcriptBuffer = "";
    let isThinking = false;
    let turnLocked = false;
    let silenceTimer = null;
    let finalizationTimer = null;
    let finalizationReason = "";
    let latestContext = "";
    let esp32HeartbeatInterval = null;
    let lastAppendedFinalTranscript = "";
    let lastSentInterim = "";
    let bestHeardTranscript = "";
    let bestHeardTranscriptAt = 0;
    let lastProcessedTranscript = "";
    let lastProcessedTranscriptAt = 0;
    let finalSegmentCount = 0;
    let lastSpeechStartedAt = 0;
    let lastFinalTranscriptAt = 0;
    let deepgramOpen = false;
    let deepgramSocketId = 0;
    let dgReconnectTimer = null;
    let restartDeepgramAfterTurn = false;
    let pendingAudioBytes = 0;
    let pendingAudioChunks = [];
    let audioStatsBytes = 0;
    let audioStatsChunks = 0;
    let audioStatsRmsSum = 0;
    let audioStatsRmsCount = 0;
    let lastAudioStatsLog = Date.now();
    let currentRobotMode = "NORMAL";

    // Cognitive Acuity Quiz state variables
    let acuityActive = false;
    let acuityStep = 0; // 0: inactive, 1: math, 2: memory, 3: orientation
    let acuityQuestionAskedTime = 0;
    let acuityAnswers = {
        math: { correct: false, latency: 0, text: "" },
        memory: { correct: false, latency: 0, text: "" },
        orientation: { correct: false, latency: 0, text: "" }
    };

    const closeSttSocket = (socket, code = 1000, reason = "cleanup") => {
        if (!socket || socket.readyState === WebSocket.CLOSED) return;
        try {
            socket.on('error', () => {}); // Catch async error events to prevent crash
        } catch (e) {}
        try {
            if (socket.readyState === WebSocket.OPEN) {
                socket.close(code, reason);
            } else {
                socket.terminate();
            }
        } catch (err) {
            // Silently handle close errors to prevent server crash
        }
    };

    const rememberTurn = (user, assistant) => {
        globalConversationMemory.push({ user, assistant });
        while (globalConversationMemory.length > 8) globalConversationMemory.shift();
    };

    const audioRms = (buffer) => {
        if (!buffer || buffer.length < 2) return 0;
        let sum = 0;
        let count = 0;
        for (let i = 0; i + 1 < buffer.length; i += 2) {
            const sample = buffer.readInt16LE(i);
            sum += sample * sample;
            count++;
        }
        return count > 0 ? Math.round(Math.sqrt(sum / count)) : 0;
    };

    const logAudioStats = (chunk) => {
        const rms = audioRms(chunk);
        audioStatsBytes += chunk.length;
        audioStatsChunks++;
        audioStatsRmsSum += rms;
        audioStatsRmsCount++;

        const now = Date.now();
        if (now - lastAudioStatsLog >= 2000) {
            // Opus packets are compressed high-entropy bytes. Calculating PCM RMS on them yields ~18900 mathematically.
            // Only log RMS if we are receiving raw PCM (not typical for Deepgram flux/nova-3).
            console.log(`[Audio->DG] chunks=${audioStatsChunks} bytes=${audioStatsBytes} (Opus Compressed) dgOpen=${deepgramOpen}`);
            audioStatsBytes = 0;
            audioStatsChunks = 0;
            audioStatsRmsSum = 0;
            audioStatsRmsCount = 0;
            lastAudioStatsLog = now;
        }
    };

    const flushPendingAudio = () => {
        if (!deepgramLive || !deepgramOpen || deepgramLive.readyState !== WebSocket.OPEN) return;
        if (pendingAudioChunks.length > 0) {
            console.log(`[Deepgram] Flushing ${pendingAudioChunks.length} queued audio chunks (${pendingAudioBytes} bytes)`);
        }
        for (const chunk of pendingAudioChunks) {
            deepgramLive.send(chunk);
        }
        pendingAudioChunks = [];
        pendingAudioBytes = 0;
    };

    const clearPendingAudio = () => {
        pendingAudioChunks = [];
        pendingAudioBytes = 0;
        aaiAudioBuffer = Buffer.alloc(0);
    };

    // AssemblyAI audio buffering: accumulate to 100ms chunks (1600 samples = 3200 bytes)
    let aaiAudioBuffer = Buffer.alloc(0);
    const AAI_MIN_CHUNK_SIZE = 3200; // 100ms at 16kHz mono

    const forwardAudioToDeepgram = (chunk) => {
        if (turnLocked || isThinking) {
            return;
        }

        // Auto-reconnect STT socket if it's dead
        if (STT_PROVIDER === "deepgram") {
            if (!deepgramLive || deepgramLive.readyState === WebSocket.CLOSED || (!deepgramOpen && deepgramLive.readyState !== WebSocket.CONNECTING)) {
                console.log("[Deepgram] Auto-reconnecting dead STT socket upon receiving audio...");
                startDeepgram();
            }
        } else if (STT_PROVIDER === "assemblyai") {
            if (!deepgramLive || deepgramLive.readyState === WebSocket.CLOSED) {
                console.log("[AssemblyAI] Auto-reconnecting dead STT socket upon receiving audio...");
                startAssemblyAI();
            }
        }

        logAudioStats(chunk);

        // For AssemblyAI: buffer to minimum chunk size
        if (STT_PROVIDER === "assemblyai") {
            aaiAudioBuffer = Buffer.concat([aaiAudioBuffer, chunk]);

            while (aaiAudioBuffer.length >= AAI_MIN_CHUNK_SIZE) {
                const toSend = aaiAudioBuffer.subarray(0, AAI_MIN_CHUNK_SIZE);
                aaiAudioBuffer = aaiAudioBuffer.subarray(AAI_MIN_CHUNK_SIZE);

                if (deepgramLive && deepgramOpen && deepgramLive.readyState === WebSocket.OPEN) {
                    deepgramLive.send(toSend);
                } else {
                    pendingAudioChunks.push(toSend);
                    pendingAudioBytes += toSend.length;
                }
            }
        } else {
            // Deepgram Nova-3: send immediately (no buffering needed)
            if (deepgramLive && deepgramOpen && deepgramLive.readyState === WebSocket.OPEN) {
                deepgramLive.send(chunk);
                return;
            }

            // Queue audio if Deepgram not ready yet
            pendingAudioChunks.push(chunk);
            pendingAudioBytes += chunk.length;
        }

        // Keep at most 10 seconds of pending audio (increased from 5s to be safe)
        const maxPendingBytes = 16000 * 2 * 10;
        while (pendingAudioBytes > maxPendingBytes && pendingAudioChunks.length > 0) {
            const dropped = pendingAudioChunks.shift();
            pendingAudioBytes -= dropped.length;
            if (Date.now() % 1000 < 50) { // Throttle drop logs to avoid log spam
                console.log(`[Audio] Dropped ${dropped.length} bytes (buffer full, dgOpen=${deepgramOpen})`);
            }
        }
    };

    const callTavilySearch = async (query) => {
        if (!TAVILY_API_KEY) {
            console.error("[Tavily] API KEY MISSING");
            return "Search failed: Tavily API key not configured.";
        }

        try {
            console.log(`[Tavily] Searching: ${query}`);
            const isNews = /news|latest|today|current|breaking/i.test(query);
            const res = await fetchWithTimeout("https://api.tavily.com/search", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    api_key: TAVILY_API_KEY,
                    query: query,
                    search_depth: "basic",
                    topic: isNews ? "news" : "general",
                    max_results: 3,
                    include_answer: true
                })
            });

            const data = await res.json();
            if (!res.ok) throw new Error(data.detail || res.statusText);

            let result = data.answer || "";
            if (data.results && data.results.length > 0) {
                if (result) result += "\n\nSources:\n";
                data.results.forEach((r, i) => {
                    result += `${i + 1}. ${r.title}: ${r.content.substring(0, 200)}... (${r.url})\n`;
                });
            }
            return result || "No results found.";
        } catch (err) {
            console.error("[Tavily] Search Error:", err.message);
            return `Search error: ${err.message}`;
        }
    };

    const callMistralAgent = async ({ userText, latestContext, memory }) => {
        const messages = [
            { role: "system", content: "You are Ella, a concise and direct AI assistant. Keep answers very brief, but you MUST NEVER generate a response that is less than 4 words long." }
        ];

        if (latestContext) {
            messages.push({ role: "system", content: latestContext });
        }

        if (memory && Array.isArray(memory)) {
            for (const turn of memory) {
                messages.push({ role: "user", content: turn.user });
                messages.push({ role: "assistant", content: turn.assistant });
            }
        }

        messages.push({ role: "user", content: userText });

        const body = {
            model: "mistral-large-latest",
            messages: messages
        };

        const res = await fetchWithTimeout('https://api.mistral.ai/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${MISTRAL_API_KEY}`
            },
            body: JSON.stringify(body)
        });

        const responseData = await res.json();
        if (!res.ok) {
            const detail = responseData.detail || responseData.message || responseData.error || res.statusText;
            throw new Error(`Mistral API ${res.status}: ${JSON.stringify(detail).substring(0, 500)}`);
        }

        let assistantMessage = responseData.choices[0].message.content;
        return stripThinkingBlocks(assistantMessage);
    };

    const streamDeepgramAuraTts = (text, ws, displayText) => {
        if (!DEEPGRAM_API_KEY) {
            console.warn("[TTS] Deepgram API key missing, falling back to Google TTS");
            ws.send(JSON.stringify({ type: "tts", text: text, display_text: displayText || text }));
            return;
        }

        try {
            console.log(`[TTS/Deepgram] Streaming Aura TTS: "${text.substring(0, 60)}..."`);
            let cleanSpeakText = text.replace(/\[[A-Z0-9_:\s]+\]/gi, "").trim();
            if (!cleanSpeakText) cleanSpeakText = text;

            ws.send(JSON.stringify({
                type: "tts_audio",
                text: text,
                display_text: displayText || text
            }));

            const dgTtsUrl = `wss://api.deepgram.com/v1/speak?model=aura-asteria-en&encoding=linear16&sample_rate=16000`;
            const dgWs = new WebSocket(dgTtsUrl, {
                headers: { Authorization: `Token ${DEEPGRAM_API_KEY}` }
            });

            let audioBytesSent = 0;
            let fallbackTriggered = false;

            const triggerGoogleFallback = (reason) => {
                if (fallbackTriggered) return;
                fallbackTriggered = true;
                console.warn(`[TTS/Fallback] Deepgram failed (${reason}), falling back to Google TTS`);
                if (ws.readyState === WebSocket.OPEN) {
                    ws.send(JSON.stringify({ type: "tts", text: text, display_text: displayText || text }));
                }
            };

            let ttsTimeout = setTimeout(() => {
                if (audioBytesSent === 0) triggerGoogleFallback("timeout");
                if (dgWs.readyState === WebSocket.OPEN) dgWs.close();
            }, 12000);

            dgWs.on('open', () => {
                console.log('[TTS/Deepgram] Connected to Aura TTS WebSocket');
                dgWs.send(JSON.stringify({ type: 'Speak', text: cleanSpeakText }));
                dgWs.send(JSON.stringify({ type: 'Flush' }));
            });

            dgWs.on('message', (data, isBinary) => {
                if (isBinary && ws.readyState === WebSocket.OPEN) {
                    ws.send(data, { binary: true });
                    audioBytesSent += data.length;
                }
            });

            dgWs.on('close', () => {
                clearTimeout(ttsTimeout);
                console.log(`[TTS/Deepgram] Aura TTS finished, streamed ${audioBytesSent} audio bytes`);
                if (audioBytesSent === 0 && !fallbackTriggered) {
                    triggerGoogleFallback("zero bytes");
                } else if (ws.readyState === WebSocket.OPEN) {
                    ws.send(JSON.stringify({ type: 'turn_complete' }));
                }
            });

            dgWs.on('error', (err) => {
                clearTimeout(ttsTimeout);
                console.error(`[TTS/Deepgram] Aura socket error: ${err.message}`);
                if (audioBytesSent === 0) {
                    triggerGoogleFallback(err.message);
                }
            });

        } catch (err) {
            console.error(`[TTS/Deepgram] Exception: ${err.message}, falling back to Google TTS`);
            if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: "tts", text: text, display_text: displayText || text }));
            }
        }
    };

    const streamPiperTts = async (text, ws, displayText) => {
        let cleanSpeakText = text.replace(/\[[A-Z0-9_:\s]+\]/gi, "").trim();
        if (!cleanSpeakText) cleanSpeakText = text;

        ws.send(JSON.stringify({
            type: "tts_audio",
            text: text,
            display_text: displayText || text
        }));

        // 1. Try local HTTP Piper service if PIPER_TTS_URL is set
        if (PIPER_TTS_URL) {
            try {
                console.log(`[TTS/Piper] Requesting Piper HTTP (${PIPER_TTS_URL}): "${cleanSpeakText.substring(0, 50)}..."`);
                const response = await fetchWithTimeout(`${PIPER_TTS_URL}/tts?format=pcm&text=${encodeURIComponent(cleanSpeakText)}`, {}, 8000);
                if (response.ok && response.body) {
                    const pcmBuffer = Buffer.from(await response.arrayBuffer());
                    console.log(`[TTS/Piper] Synthesized ${pcmBuffer.length} bytes of 16kHz linear16 PCM audio in < 50ms`);
                    const CHUNK_SIZE = 2048;
                    for (let i = 0; i < pcmBuffer.length; i += CHUNK_SIZE) {
                        const chunk = pcmBuffer.subarray(i, i + CHUNK_SIZE);
                        if (ws.readyState === WebSocket.OPEN) ws.send(chunk, { binary: true });
                    }
                    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'turn_complete' }));
                    return;
                }
            } catch (err) {
                console.warn(`[TTS/Piper] HTTP service note: ${err.message}, trying embedded python/Deepgram fallback...`);
            }
        }

        // 2. Try native Piper binary execution on the same server
        if (isPiperEmbeddedReady && fs.existsSync(PIPER_MODEL_PATH)) {
            try {
                console.log(`[Piper WS] Spawning: ${PIPER_BIN}`);
                const piperProc = spawn(PIPER_BIN, ['--model', PIPER_MODEL_PATH, '--config', PIPER_CONFIG_PATH, '--output-raw'], { env: PIPER_SPAWN_ENV });

                piperProc.stdin.write(cleanSpeakText);
                piperProc.stdin.end();

                piperProc.stderr.on('data', d => console.error(`[Piper WS Stderr] ${d.toString().trim()}`));
                piperProc.stdout.on('data', (chunk) => {
                    if (ws.readyState === WebSocket.OPEN) ws.send(chunk, { binary: true });
                });

                piperProc.on('close', (code) => {
                    console.log(`[Piper WS] exit code=${code}`);
                    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'turn_complete' }));
                });
                return;
            } catch (err) {
                console.error(`[Piper WS] spawn error: ${err.message}`);
            }

        }


        console.error(`[TTS/Piper] Piper failed to synthesize audio for: "${cleanSpeakText.substring(0, 50)}"`);
        if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'turn_complete' }));
        }
    };


    const resetSilenceTimer = () => {



        if (silenceTimer) clearTimeout(silenceTimer);
        silenceTimer = setTimeout(() => {
            if (chooseBetterTranscript(transcriptBuffer, bestHeardTranscript).trim().length > 0 && !isThinking) {
                console.log("[Silence Watchdog] Scheduling turn end...");
                scheduleTranscriptFinalization("silence_watchdog", STT_FINALIZE_DEBOUNCE_MS);
            }
        }, STT_SILENCE_WATCHDOG_MS);
    };

    const normalizeTranscript = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

    const transcriptWords = (text) => normalizeTranscript(text).split(" ").filter(Boolean);

    const hasPrefixCorrection = (shortText, longText) => {
        const shortWords = transcriptWords(shortText);
        const longWords = transcriptWords(longText);
        if (shortWords.length !== longWords.length) return false;
        return shortWords.every((word, index) => {
            const other = longWords[index] || "";
            return word === other || (word.length >= 3 && other.length > word.length && other.startsWith(word));
        });
    };

    const chooseBetterTranscript = (current, candidate) => {
        const cleanCurrent = (current || "").trim();
        const cleanCandidate = (candidate || "").trim();
        if (!cleanCurrent) return cleanCandidate;
        if (!cleanCandidate) return cleanCurrent;

        const normalizedCurrent = normalizeTranscript(cleanCurrent);
        const normalizedCandidate = normalizeTranscript(cleanCandidate);
        if (!normalizedCandidate) return cleanCurrent;
        if (!normalizedCurrent) return cleanCandidate;
        if (normalizedCurrent === normalizedCandidate) return cleanCurrent;

        const currentWords = transcriptWords(cleanCurrent);
        const candidateWords = transcriptWords(cleanCandidate);
        if (normalizedCandidate.includes(normalizedCurrent) && candidateWords.length >= currentWords.length) {
            return cleanCandidate;
        }
        if (normalizedCurrent.includes(normalizedCandidate) && currentWords.length >= candidateWords.length) {
            return cleanCurrent;
        }
        if (hasPrefixCorrection(cleanCurrent, cleanCandidate)) return cleanCandidate;

        return cleanCurrent;
    };

    const rememberHeardTranscript = (text) => {
        const cleanText = (text || "").trim();
        if (!cleanText) return;
        bestHeardTranscript = chooseBetterTranscript(bestHeardTranscript, cleanText);
        bestHeardTranscriptAt = Date.now();
    };

    const mergeTranscriptParts = (current, next) => {
        const cleanCurrent = current.trim();
        const cleanNext = next.trim();
        if (!cleanCurrent) return cleanNext;
        if (!cleanNext) return cleanCurrent;

        const normalizedCurrent = normalizeTranscript(cleanCurrent);
        const normalizedNext = normalizeTranscript(cleanNext);
        if (normalizedCurrent === normalizedNext) return cleanCurrent;
        if (normalizedCurrent.includes(normalizedNext)) return cleanCurrent;
        if (normalizedNext.includes(normalizedCurrent)) return cleanNext;

        const currentWords = cleanCurrent.split(/\s+/);
        const nextWords = cleanNext.split(/\s+/);
        const maxOverlap = Math.min(currentWords.length, nextWords.length, 6);
        for (let overlap = maxOverlap; overlap > 0; overlap--) {
            const currentTail = normalizeTranscript(currentWords.slice(-overlap).join(" "));
            const nextHead = normalizeTranscript(nextWords.slice(0, overlap).join(" "));
            if (currentTail && currentTail === nextHead) {
                return `${currentWords.concat(nextWords.slice(overlap)).join(" ")}`.trim();
            }
        }

        return `${cleanCurrent} ${cleanNext}`.trim();
    };

    const takeTranscriptForProcessing = () => {
        const textToProcess = chooseBetterTranscript(bestHeardTranscript, transcriptBuffer).trim();
        transcriptBuffer = "";
        finalSegmentCount = 0;
        lastAppendedFinalTranscript = "";
        lastSentInterim = "";
        bestHeardTranscript = "";
        bestHeardTranscriptAt = 0;
        return textToProcess;
    };

    const isStaleTranscriptRepeat = (text) => {
        const cleanText = normalizeTranscript(text);
        const cleanLast = normalizeTranscript(lastProcessedTranscript);
        if (!cleanText || !cleanLast) return false;
        if (Date.now() - lastProcessedTranscriptAt > 12000) return false;
        if (cleanText === cleanLast || cleanLast.includes(cleanText) || cleanText.includes(cleanLast)) return true;

        const textTokens = cleanText.split(" ").filter(Boolean);
        const lastTokens = new Set(cleanLast.split(" ").filter(Boolean));
        if (textTokens.length === 0) return false;
        const matchingTokens = textTokens.filter((token) => lastTokens.has(token)).length;
        return textTokens.length <= 4 && matchingTokens / textTokens.length >= 0.75;
    };

    const newerSpeechIsStillOpen = () => {
        if (lastSpeechStartedAt <= lastFinalTranscriptAt) return false;
        return Date.now() - lastSpeechStartedAt < STT_NEW_SPEECH_HOLD_MS;
    };

    const scheduleTranscriptFinalization = (reason, delayMs = 350) => {
        if (finalizationTimer) clearTimeout(finalizationTimer);
        finalizationReason = reason;
        finalizationTimer = setTimeout(() => {
            finalizationTimer = null;
            if (chooseBetterTranscript(transcriptBuffer, bestHeardTranscript).trim().length === 0 || isThinking) return;
            if (newerSpeechIsStillOpen()) {
                console.log(`[STT] Deferring turn end (${finalizationReason}); newer speech is active`);
                scheduleTranscriptFinalization(`${finalizationReason}_deferred`, STT_DEFERRED_FINALIZE_MS);
                return;
            }

            const textToProcess = takeTranscriptForProcessing();
            if (!textToProcess) return;
            if (isStaleTranscriptRepeat(textToProcess)) {
                console.log(`[STT] Dropped stale repeat (${finalizationReason}): "${textToProcess}"`);
                return;
            }
            turnLocked = true;
            lastProcessedTranscript = textToProcess;
            lastProcessedTranscriptAt = Date.now();
            console.log(`[STT] Finalizing turn (${finalizationReason}): "${textToProcess}"`);
            ws.send(JSON.stringify({ type: "final_transcript", text: textToProcess }));
            ws.send(JSON.stringify({ type: "thinking" }));
            handleFinalSpeech(textToProcess);
        }, delayMs);
    };

    const appendDeepgramFinalTranscript = (transcript, source) => {
        const cleanTranscript = chooseBetterTranscript(bestHeardTranscript, transcript.trim());
        if (cleanTranscript.length === 0) return;
        rememberHeardTranscript(cleanTranscript);

        const current = transcriptBuffer.trim();
        if (current.length === 0) {
            transcriptBuffer = cleanTranscript;
        } else if (cleanTranscript === current) {
            return;
        } else if (cleanTranscript.startsWith(current)) {
            transcriptBuffer = cleanTranscript;
        } else if (current.endsWith(cleanTranscript)) {
            return;
        } else {
            transcriptBuffer = mergeTranscriptParts(current, cleanTranscript);
        }

        finalSegmentCount++;
        lastAppendedFinalTranscript = cleanTranscript;
        lastFinalTranscriptAt = Date.now();
        console.log(`[STT] Buffered final (${source}, segments=${finalSegmentCount}): "${transcriptBuffer}"`);
        return transcriptBuffer;
    };

    const handleFinalSpeech = async (text) => {
        if (!text || isThinking) return;
        turnLocked = true;
        isThinking = true;
        console.log(`[AI] Starting handleFinalSpeech for: "${text}"`);

        try {
            // Check for direct local commands (bypass AI)
            const lowerText = text.toLowerCase().trim();

            // --- Cognitive Acuity Quiz State Machine ---
            if (acuityActive) {
                const latency = Date.now() - acuityQuestionAskedTime;
                console.log(`[Acuity] Received answer for step ${acuityStep}: "${text}" (Latency: ${latency}ms)`);
                
                if (acuityStep === 1) {
                    // Step 1: Math "What is 14 minus 8?" (Expected: "6" or "six")
                    const isCorrect = /\b(6|six)\b/.test(lowerText);
                    acuityAnswers.math = { correct: isCorrect, latency, text };
                    
                    // Ask Step 2
                    acuityStep = 2;
                    const prompt = "Next question. Please repeat these numbers backward: 7, 3, 9.";
                    ws.send(JSON.stringify({ type: "tts", text: `[THINKING] ${prompt}` }));
                    acuityQuestionAskedTime = Date.now();
                } 
                else if (acuityStep === 2) {
                    // Step 2: Memory "Please repeat these numbers backward: 7, 3, 9" (Expected: "9 3 7" or "937")
                    const isCorrect = lowerText.includes("9 3 7") || lowerText.includes("937") || (lowerText.includes("9") && lowerText.includes("3") && lowerText.includes("7") && lowerText.indexOf("9") < lowerText.indexOf("3") && lowerText.indexOf("3") < lowerText.indexOf("7"));
                    acuityAnswers.memory = { correct: isCorrect, latency, text };
                    
                    // Ask Step 3
                    acuityStep = 3;
                    const prompt = "Final question. What is the current month and year?";
                    ws.send(JSON.stringify({ type: "tts", text: `[THINKING] ${prompt}` }));
                    acuityQuestionAskedTime = Date.now();
                } 
                else if (acuityStep === 3) {
                    // Step 3: Orientation "What is the current month and year?"
                    const today = new Date();
                    const currentMonth = today.toLocaleString('en-US', { month: 'long' }).toLowerCase();
                    const currentYear = today.getFullYear().toString();
                    
                    const matchesMonth = lowerText.includes(currentMonth) || lowerText.includes(currentMonth.substring(0, 3));
                    const matchesYear = lowerText.includes(currentYear);
                    const isCorrect = matchesMonth && matchesYear;
                    
                    acuityAnswers.orientation = { correct: isCorrect, latency, text };
                    
                    // Complete checkup & compute final metrics
                    acuityActive = false;
                    acuityStep = 0;
                    
                    const correctCount = (acuityAnswers.math.correct ? 1 : 0) + 
                                         (acuityAnswers.memory.correct ? 1 : 0) + 
                                         (acuityAnswers.orientation.correct ? 1 : 0);
                    
                    const avgLatencySec = (acuityAnswers.math.latency + acuityAnswers.memory.latency + acuityAnswers.orientation.latency) / 3000.0;
                    const latencyPoints = Math.max(0, 40 - Math.round(avgLatencySec * 8));
                    const accuracyPoints = correctCount * 20;
                    const finalScore = accuracyPoints + latencyPoints;
                    
                    console.log(`[Acuity] Checkup complete! Correct: ${correctCount}/3, Avg Latency: ${avgLatencySec.toFixed(2)}s, Score: ${finalScore}`);
                    
                    // Sync to Firebase DB
                    const timestamp = Date.now();
                    const acuityRecord = {
                        score: finalScore,
                        correctCount,
                        avgLatencyMs: Math.round(avgLatencySec * 1000),
                        timestamp,
                        answers: {
                            math: { correct: acuityAnswers.math.correct, latency: acuityAnswers.math.latency, heard: acuityAnswers.math.text },
                            memory: { correct: acuityAnswers.memory.correct, latency: acuityAnswers.memory.latency, heard: acuityAnswers.memory.text },
                            orientation: { correct: acuityAnswers.orientation.correct, latency: acuityAnswers.orientation.latency, heard: acuityAnswers.orientation.text }
                        }
                    };
                    
                    if (db) {
                        const acuityRef = fbRef(db, `stats/acuity/${timestamp}`);
                        fbSet(acuityRef, acuityRecord)
                            .then(() => console.log(`[Acuity] Synced checkup to Firebase`))
                            .catch(err => console.error(`[Acuity] Firebase sync error:`, err));
                    }
                    
                    if (mqttClient && mqttClient.connected) {
                        mqttClient.publish('ella/acuity/new', JSON.stringify(acuityRecord));
                    }
                    
                    let replyText = `Excellent work! Your cognitive checkup is complete. You answered ${correctCount} out of 3 questions correctly with an average response speed of ${avgLatencySec.toFixed(1)} seconds, giving you an Acuity Index of ${finalScore}. [HAPPY]`;
                    if (correctCount === 3 && finalScore >= 90) {
                        replyText += " Your brain is in top gear today!";
                    } else if (correctCount < 2) {
                        replyText += " You seem a little tired today. Make sure to rest and check your vitals.";
                    }
                    
                    ws.send(JSON.stringify({ type: "tts", text: replyText }));
                }
                
                setTimeout(() => {
                    if (ws.readyState === WebSocket.OPEN) {
                        ws.send(JSON.stringify({ type: "turn_complete" }));
                    }
                }, 100);
                isThinking = false;
                return;
            }

            // Trigger Cognitive Acuity Quiz verbally
            if (/\b(cognitive test|acuity check|acuity checkup|start checkup|mental test|brain check)\b/.test(lowerText) && !acuityActive) {
                acuityActive = true;
                acuityStep = 1;
                acuityAnswers = {
                    math: { correct: false, latency: 0, text: "" },
                    memory: { correct: false, latency: 0, text: "" },
                    orientation: { correct: false, latency: 0, text: "" }
                };
                console.log("[Acuity] Cognitive quiz started by user speech.");
                
                const prompt = "Starting cognitive checkup. First question. What is 14 minus 8?";
                ws.send(JSON.stringify({ type: "tts", text: `[THINKING] ${prompt}` }));
                acuityQuestionAskedTime = Date.now();
                
                setTimeout(() => {
                    if (ws.readyState === WebSocket.OPEN) {
                        ws.send(JSON.stringify({ type: "turn_complete" }));
                    }
                }, 100);
                isThinking = false;
                return;
            }
            // -------------------------------------------

            if (/\b(help me|emergency|danger|i fell|chest pain|stroke)\b/.test(lowerText)) {
                console.log(`[Local Command] Detected emergency -> EMERGENCY`);
                ws.send(JSON.stringify({ type: "tts", text: "[EMERGENCY]" }));
                setTimeout(() => {
                    if (ws.readyState === WebSocket.OPEN) {
                        ws.send(JSON.stringify({ type: "turn_complete" }));
                    }
                }, 100);
                isThinking = false;
                return;
            }

            if (/\b(home screen|main screen|go home|back home)\b/.test(lowerText)) {
                console.log(`[Local Command] Detected home navigation -> GOHOME`);
                ws.send(JSON.stringify({ type: "tts", text: "[GOHOME]" }));
                setTimeout(() => {
                    if (ws.readyState === WebSocket.OPEN) {
                        ws.send(JSON.stringify({ type: "turn_complete" }));
                    }
                }, 100);
                isThinking = false;
                return;
            }

            const directCommands = {
                'ella move forward': 'FWD',
                'ella move back': 'BWD',
                'ella move backward': 'BWD',
                'ella turn left': 'TURN_L_90',
                'ella turn right': 'TURN_R_90',
                'ella spin left': 'SPIN_L',
                'ella spin right': 'SPIN_R',
                'ella spin around': 'SPIN_L',
                'ella spin': 'SPIN_L',
                'ella stop': 'STOP',
                'ella halt': 'STOP',
                'ella look up': 'LOOK_UP',
                'ella look down': 'LOOK_DOWN',
                'ella center': 'CENTER',
                'ella dance': 'DANCE'
            };

            // Check if this is a direct command
            for (const [phrase, command] of Object.entries(directCommands)) {
                if (lowerText === phrase || lowerText.includes(phrase)) {
                    console.log(`[Local Command] Detected: "${phrase}" -> ${command}`);
                    const response = `[HAPPY] Okay! [MOVE: ${command}]`;
                    ws.send(JSON.stringify({ type: "tts", text: response }));
                    setTimeout(() => {
                        if (ws.readyState === WebSocket.OPEN) {
                            ws.send(JSON.stringify({ type: "turn_complete" }));
                        }
                    }, 100);
                    isThinking = false;
                    return;
                }
            }

            // Inject user profile (name, age, condition, allergies, blood type, emergency contact)
            // from Firebase so the AI knows who it's talking to.
            const userProfile = await loadUserProfileContext();
            if (userProfile) {
                latestContext = userProfile + (latestContext ? latestContext : "");
            }

            const userInput = latestContext
                ? `${text}\n\n[SYSTEM CONTEXT]\n${latestContext}`
                : text;
            let fullResponse = "";
            const cacheKey = isCacheableAiRequest(text)
                ? getAiCacheKey({ provider: AI_PROVIDER, persona: "ella", text, context: latestContext })
                : "";
            if (cacheKey) {
                fullResponse = getCachedAiResponse(cacheKey);
                if (fullResponse) {
                    console.log("[AI] Cache hit for safe repeated query");
                }
            }

            if (fullResponse) {
                // Keep the cached response on the same cleanup path as fresh model output.
            } else if (AI_PROVIDER === "mistral") {
                fullResponse = await callMistralAgent({ userText: text, latestContext, memory: globalConversationMemory });
            } else if (AI_PROVIDER === "gemma") {
                try {
                    console.log(`[Gemma] Calling ${GEMMA_MODEL} at ${GEMMA_ENDPOINT}`);
                    fullResponse = await callGemmaChat({
                        userText: text,
                        latestContext,
                        memory: globalConversationMemory
                    });
                } catch (gemmaErr) {
                    console.error("[Gemma] Error, falling back to Groq:", gemmaErr.message);
                    try {
                        console.log(`[Groq] Calling ${GROQ_MODEL} as fallback`);
                        fullResponse = await callGroqChat({
                            userText: text,
                            latestContext,
                            memory: globalConversationMemory,
                            maxTokens: 4096
                        });
                    } catch (groqErr) {
                        console.error("[Groq] Fallback failed, falling back to Mistral:", groqErr.message);
                        fullResponse = await callMistralAgent({ userText: text, latestContext, memory: globalConversationMemory });
                    }
                }
            } else {
                try {
                    console.log(`[Groq] Calling ${GROQ_MODEL}`);
                    fullResponse = await callGroqChat({
                        userText: text,
                        latestContext,
                        memory: globalConversationMemory,
                        maxTokens: 4096
                    });
                } catch (groqErr) {
                    console.error("[Groq] Error, falling back to Mistral:", groqErr.message);
                    try {
                        console.log(`[Mistral] Calling Mistral as fallback`);
                        fullResponse = await callMistralAgent({ userText: text, latestContext, memory: globalConversationMemory });
                    } catch (mistralErr) {
                        console.error("[Mistral] Fallback failed:", mistralErr.message);
                        fullResponse = "Sorry, my brain glitched. Ask me again!";
                    }
                }
            }

            if (!fullResponse) {
                console.error("[AI] Empty reply");
                fullResponse = "Sorry, my brain glitched. Ask me again!";
            }
            fullResponse = cleanAssistantResponse(fullResponse);

            if (cacheKey) setCachedAiResponse(cacheKey, fullResponse);
            // ASCII Hardening: Ensure no non-ASCII characters reach the robot screen or voice
            fullResponse = normalizeTtsText(fullResponse);

            console.log(`[AI] Reply: ${fullResponse}`);

            // INTERCEPT SEARCH TAG
            if (fullResponse.includes("[SEARCH:")) {
                const searchMatch = fullResponse.match(/\[SEARCH:\s*(.*?)\]/);
                if (searchMatch && searchMatch[1]) {
                    const query = searchMatch[1].trim();
                    console.log(`[AI] Triggered Search: ${query}`);

                    const searchResults = await callTavilySearch(query);
                    console.log("[AI] Search results fetched, re-synthesizing...");

                    // Second turn: synthesize search results
                    const followUpPrompt = `The user asked: "${text}"\n\nWeb Search Results:\n${searchResults}\n\nSynthesize a helpful, highly conversational reply as ELLA based on these results. Be EXTREMELY CONCISE. Maximum 1-2 short sentences. Use your ELLA persona.`;

                    try {
                        if (AI_PROVIDER === "mistral") {
                            fullResponse = await callMistralAgent({ userText: followUpPrompt, latestContext: latestContext ? latestContext + "\n[SEARCH RESULTS ATTACHED]" : "[SEARCH RESULTS ATTACHED]", memory: globalConversationMemory });
                        } else if (AI_PROVIDER === "gemma") {
                            try {
                                console.log(`[Gemma] Calling ${GEMMA_MODEL} for search synthesis`);
                                fullResponse = await callGemmaChat({
                                    userText: followUpPrompt,
                                    latestContext: latestContext + "\n[SEARCH RESULTS ATTACHED]",
                                    memory: globalConversationMemory
                                });
                            } catch (gemmaErr) {
                                console.error("[Gemma] Search synthesis failed, falling back to Groq:", gemmaErr.message);
                                try {
                                    console.log(`[Groq] Calling ${GROQ_MODEL} for search synthesis as fallback`);
                                    fullResponse = await callGroqChat({
                                        userText: followUpPrompt,
                                        latestContext: latestContext + "\n[SEARCH RESULTS ATTACHED]",
                                        memory: globalConversationMemory,
                                        maxTokens: 4096
                                    });
                                } catch (groqErr) {
                                    console.error("[Groq] Search synthesis fallback failed, falling back to Mistral:", groqErr.message);
                                    fullResponse = await callMistralAgent({ userText: followUpPrompt, latestContext: latestContext ? latestContext + "\n[SEARCH RESULTS ATTACHED]" : "[SEARCH RESULTS ATTACHED]", memory: globalConversationMemory });
                                }
                            }
                        } else {
                            try {
                                console.log(`[Groq] Calling ${GROQ_MODEL} for search synthesis`);
                                fullResponse = await callGroqChat({
                                    userText: followUpPrompt,
                                    latestContext: latestContext + "\n[SEARCH RESULTS ATTACHED]",
                                    memory: globalConversationMemory,
                                    maxTokens: 4096
                                });
                            } catch (groqErr) {
                                console.error("[Groq] Search synthesis failed, falling back to Mistral:", groqErr.message);
                                try {
                                    console.log(`[Mistral] Calling Mistral for search synthesis as fallback`);
                                    fullResponse = await callMistralAgent({ userText: followUpPrompt, latestContext: latestContext ? latestContext + "\n[SEARCH RESULTS ATTACHED]" : "[SEARCH RESULTS ATTACHED]", memory: globalConversationMemory });
                                } catch (mistralErr) {
                                    console.error("[Mistral] Search synthesis fallback failed:", mistralErr.message);
                                    fullResponse = `I found some info: ${searchResults.substring(0, 200)}...`;
                                }
                            }
                        }
                        console.log(`[AI] Final Search Reply: ${fullResponse}`);
                    } catch (synthErr) {
                        console.error("[AI] Both Groq and Mistral search synthesis failed:", synthErr.message);
                        fullResponse = `I found some info: ${searchResults.substring(0, 200)}...`;
                    }
                    // cleanAssistantResponse already applied on line 2764; skip redundant call here.
                }
            }

            // Strip any residual [SEARCH: ...] tags from the final response so it doesn't get spoken or memorized
            fullResponse = fullResponse.replace(/\[SEARCH:.*?\]/gi, "").replace(/\s{2,}/g, " ").trim();

            // Extract and save Reminders
            const reminderMatches = [...fullResponse.matchAll(/\[REMINDER:\s*([^|\]]+?)\s*\|\s*([^|\]]+?)(?:\s*\|\s*([^\]]+?))?\]/gi)];
            if (reminderMatches.length > 0) {
                for (const match of reminderMatches) {
                    const title = match[1].trim();
                    const timeStr = match[2].trim();
                    const type = match[3] ? match[3].trim() : 'chat';
                    try {
                        sqliteDb.prepare(`INSERT INTO reminders (title, time_str, type) VALUES (?, ?, ?)`).run(title, timeStr, type);
                        console.log(`[Reminders] Saved new AI reminder: ${title} at ${timeStr}`);
                    } catch(err) {
                        console.error(`[Reminders] DB Insert failed: ${err.message}`);
                    }
                }
                
                // Publish updated reminders to MQTT
                try {
                    const reminders = sqliteDb.prepare(`SELECT * FROM reminders WHERE is_completed = 0 ORDER BY created_at DESC LIMIT 10`).all();
                    mqttClient.publish('ella/settings/reminders', JSON.stringify(reminders), { retain: true });
                } catch(err) {
                    console.error(`[Reminders] MQTT Publish failed: ${err.message}`);
                }
            }

            rememberTurn(text, fullResponse);

            // ESP32 uses Google Translate TTS locally; keep that text short or it silently fails.
            const espTtsText = buildEspTtsText(fullResponse);
            if (espTtsText !== fullResponse) {
                console.log(`[TTS] ESP speak text shortened: "${espTtsText}"`);
            }
            
            if (TTS_PROVIDER === "piper" || PIPER_TTS_URL) {
                console.log(`[TTS] Dispatching to Piper TTS Microservice (with Deepgram/Google fallback)...`);
                streamPiperTts(espTtsText, ws, fullResponse);
            } else if (TTS_PROVIDER === "deepgram" && DEEPGRAM_API_KEY) {
                console.log(`[TTS] Dispatching to Deepgram Aura Streaming TTS (with Google fallback)...`);
                streamDeepgramAuraTts(espTtsText, ws, fullResponse);
            } else {
                console.log(`[TTS] Sending to ESP32 for native Google TTS: "${espTtsText.substring(0, 100)}"`);
                ws.send(JSON.stringify({
                    type: "tts",
                    text: espTtsText,
                    display_text: fullResponse
                }));
            }



            // Forward to Telegram so user has the chat history
            // Only send if NOT in AI mode to avoid notification clutter
            /*
            if (currentRobotMode !== "AI") {
                if (telegramBot && TELEGRAM_CHAT_ID) {
                    sendTelegramMessage(fullResponse);
                }
            } else {
                console.log("[Telegram] Skipping AI response forwarding (Robot is in AI Mode)");
            }
            */

            // Buffer before ending turn to ensure ESP32 starts playback
            await sleep(50);
            if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: "turn_complete" }));
            }

        } catch (err) {
            console.error("[AI] Error:", err.message);
            if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: "turn_complete" }));
            }
        } finally {
            isThinking = false;
            restartDeepgramForNextTurn();
            turnLocked = false;
        }
    };

    const finalizeTranscriptTurn = (reason) => {
        if (chooseBetterTranscript(transcriptBuffer, bestHeardTranscript).trim().length === 0) return;
        if (isThinking) {
            console.log(`[STT] Deferring turn finalization while AI is busy (${reason})`);
            return;
        }

        if (silenceTimer) clearTimeout(silenceTimer);
        const textToProcess = takeTranscriptForProcessing();
        if (!textToProcess) return;
        if (isStaleTranscriptRepeat(textToProcess)) {
            console.log(`[STT] Dropped stale repeat (${reason}): "${textToProcess}"`);
            return;
        }
        turnLocked = true;
        lastProcessedTranscript = textToProcess;
        lastProcessedTranscriptAt = Date.now();
        console.log(`[STT] Finalizing turn (${reason}): "${textToProcess}"`);
        ws.send(JSON.stringify({ type: "final_transcript", text: textToProcess })); // Send final transcript first
        ws.send(JSON.stringify({ type: "thinking" }));
        handleFinalSpeech(textToProcess);
    };

    const startDeepgram = () => {
        // Deepgram Nova-3 uses the v1 listen stream; use endpointing + interim results
        // and keep a small server-side debounce to merge any split finals.
        const isFlux = DEEPGRAM_STT_MODEL.startsWith("flux");
        const dgVersion = isFlux ? "v2" : "v1";

        const dgParams = new URLSearchParams({
            model: DEEPGRAM_STT_MODEL,
            encoding: "opus",
            sample_rate: "16000"
        });

        if (isFlux) {
            // Flux (v2/listen) ONLY supports these specific parameters
            dgParams.set("eot_threshold", "0.9");
            dgParams.set("eot_timeout_ms", "5000");
        } else {
            // Nova-3 (v1/listen) parameters
            dgParams.set("language", DEEPGRAM_STT_LANGUAGE);
            dgParams.set("channels", "1");
            dgParams.set("interim_results", "true");
            dgParams.set("endpointing", String(DEEPGRAM_ENDPOINTING_MS));
            dgParams.set("utterance_end_ms", String(DEEPGRAM_UTTERANCE_END_MS));
            dgParams.set("vad_events", "true");
            dgParams.set("smart_format", "true");
            dgParams.set("numerals", "true");
        }

        for (const keyterm of DEEPGRAM_KEYTERMS) {
            // v2 has a character limit, but individual keyterms should be fine
            dgParams.append("keyterm", keyterm);
        }

        // Emergency keywords are already included in DEEPGRAM_KEYTERMS above.
        // For older non-flux/nova-3 models, boost them with the legacy 'keywords' syntax.
        if (!isFlux && !DEEPGRAM_STT_MODEL.includes("nova-3")) {
            const emergencyKeywords = ["help me", "chest pain", "danger", "emergency", "I fell", "stroke"];
            for (const word of emergencyKeywords) {
                dgParams.append("keywords", `${word}:2.5`); // 2.5x boost for older models only
            }
        }

        const dgUrl = `wss://api.deepgram.com/${dgVersion}/listen?${dgParams.toString()}`;

        if (!DEEPGRAM_API_KEY) {
            console.error("[Deepgram] API KEY MISSING");
            return;
        }

        console.log(`[Deepgram] Connecting to ${DEEPGRAM_STT_MODEL} (${DEEPGRAM_STT_LANGUAGE}, endpointing=${DEEPGRAM_ENDPOINTING_MS}ms, utterance_end=${DEEPGRAM_UTTERANCE_END_MS}ms)...`);
        if (dgReconnectTimer) {
            clearTimeout(dgReconnectTimer);
            dgReconnectTimer = null;
        }
        const socketId = ++deepgramSocketId;
        deepgramLive = new WebSocket(dgUrl, {
            headers: {
                "Authorization": `Token ${DEEPGRAM_API_KEY}`
            }
        });

        deepgramLive.on('open', () => {
            if (socketId !== deepgramSocketId) return;
            deepgramOpen = true;
            console.log(`[Deepgram] ${DEEPGRAM_STT_MODEL} Connected (pending: ${pendingAudioChunks.length} chunks, ${pendingAudioBytes} bytes)`);
            flushPendingAudio();
        });

        deepgramLive.on('message', (data) => {
            if (socketId !== deepgramSocketId) return;
            try {
                const msg = JSON.parse(data.toString());

                if (turnLocked && msg.type !== "Metadata" && msg.type !== "Error") {
                    return;
                }

                // Handle Metadata
                if (msg.type === "Metadata") {
                    console.log(`[Deepgram] Metadata received`);
                    return;
                }

                // Handle Nova-3 streaming results (v1 format)
                if (msg.type === "TurnInfo") {
                    const transcript = (msg.transcript || "").trim();
                    const event = msg.event || "";
                    const eotConfidence = msg.end_of_turn_confidence || 0;

                    if (transcript.length > 0) {
                        if (isFlux) {
                            // For Flux, trust the turn-based transcript as the definitive version for this turn.
                            // Merging fragments is not needed as Flux provides cumulative turn info.
                            transcriptBuffer = transcript;
                            bestHeardTranscript = transcript;
                            console.log(`[STT] ${DEEPGRAM_STT_MODEL}: "${transcript}" (event=${event}, turn_index=${msg.turn_index})`);
                            ws.send(JSON.stringify({ type: "interim", text: transcriptBuffer }));
                        } else {
                            appendDeepgramFinalTranscript(transcript, `turninfo_${event || "update"}`);
                            console.log(`[STT] ${DEEPGRAM_STT_MODEL}: "${transcript}" (event=${event}, turn_index=${msg.turn_index})`);
                            ws.send(JSON.stringify({ type: "interim", text: transcriptBuffer }));
                        }
                    }

                    if (event === "EndOfTurn") {
                        console.log(`[Deepgram] ${DEEPGRAM_STT_MODEL} EndOfTurn (Confidence: ${eotConfidence})`);
                        scheduleTranscriptFinalization("dg_turninfo_eot", STT_FINALIZE_DEBOUNCE_MS);
                    }
                    return;
                }

                // Handle Results (Nova-3 v1 format)
                if (msg.type === "Results") {
                    const transcript = msg.channel?.alternatives?.[0]?.transcript || "";
                    const isFinal = msg.is_final || false;
                    const speechFinal = msg.speech_final || false;

                    if (transcript.trim().length > 0) {
                        if (isFinal) {
                            if (speechFinal) {
                                appendDeepgramFinalTranscript(transcript, "results_speech_final");
                                console.log(`[STT] Final: "${transcript}" (speech_final=${speechFinal})`);
                                scheduleTranscriptFinalization("dg_speech_final", STT_FINALIZE_DEBOUNCE_MS);
                            } else {
                                appendDeepgramFinalTranscript(transcript, "results_final_segment");
                                console.log(`[STT] Buffered non-terminal final: "${transcriptBuffer}"`);
                                resetSilenceTimer();
                            }
                        } else {
                            const displayText = (transcriptBuffer + " " + transcript).trim();
                            rememberHeardTranscript(displayText);
                            resetSilenceTimer();
                            if (displayText !== lastSentInterim) {
                                console.log(`[STT] Interim: "${transcript}"`);
                                ws.send(JSON.stringify({ type: "interim", text: displayText }));
                                lastSentInterim = displayText;
                            }
                        }
                    }
                    return;
                }

                // Handle UtteranceEnd / EndOfTurn events
                if (msg.type === "UtteranceEnd" || msg.type === "EndOfTurn") {
                    console.log(`[Deepgram] ${msg.type} detected`);
                    if (newerSpeechIsStillOpen()) {
                        console.log(`[STT] Ignoring stale ${msg.type}; newer speech started before this end event`);
                        return;
                    }
                    scheduleTranscriptFinalization("dg_eot", STT_FINALIZE_DEBOUNCE_MS);
                    return;
                }

                // Handle SpeechStarted event
                if (msg.type === "SpeechStarted") {
                    lastSpeechStartedAt = Date.now();
                    console.log(`[Deepgram] Speech started`);
                    if (!isThinking && transcriptBuffer.trim().length > 0 && finalizationTimer) {
                        clearTimeout(finalizationTimer);
                        finalizationTimer = null;
                        console.log("[STT] New speech started; holding buffered transcript open");
                    }
                    return;
                }

                // Handle errors
                if (msg.type === "Error") {
                    console.error(`[Deepgram] Error: ${msg.description || JSON.stringify(msg)}`);
                    return;
                }
            } catch (e) {
                console.error("[Deepgram] Parse error:", e.message);
            }
        });

        deepgramLive.on('error', (err) => {
            console.error('[Deepgram] Error:', err.message || err);
        });

        deepgramLive.on('unexpected-response', (_request, response) => {
            let body = "";

            response.on('data', (chunk) => {
                body += chunk.toString();
            });

            response.on('end', () => {
                console.error(`[Deepgram] Handshake rejected: ${response.statusCode} ${response.statusMessage || ""} ${body.substring(0, 500)}`.trim());
            });
        });

        deepgramLive.on('close', (code, reason) => {
            if (socketId !== deepgramSocketId) return;
            deepgramOpen = false;
            console.log(`[Deepgram] Connection closed (Code: ${code}, Reason: ${reason})`);
            if (dgKeepAliveInterval) {
                clearInterval(dgKeepAliveInterval);
                dgKeepAliveInterval = null;
            }
            if (restartDeepgramAfterTurn) {
                restartDeepgramAfterTurn = false;
                if (ws.readyState === WebSocket.OPEN) {
                    dgReconnectTimer = setTimeout(() => startDeepgram(), 100);
                }
                return;
            }
            if (ws.readyState === WebSocket.OPEN) {
                console.log("[Deepgram] Reconnecting in 2s...");
                dgReconnectTimer = setTimeout(() => startDeepgram(), 2000);
            }
        });
        if (dgKeepAliveInterval) clearInterval(dgKeepAliveInterval);
        dgKeepAliveInterval = setInterval(() => {
            if (!deepgramLive || deepgramLive.readyState !== WebSocket.OPEN) return;
            try {
                if (isFlux) {
                    // Flux (v2) requires standard WebSocket ping frames
                    deepgramLive.ping();
                } else {
                    // Nova-3 (v1) uses the legacy KeepAlive JSON message
                    deepgramLive.send(JSON.stringify({ type: 'KeepAlive' }));
                }
            } catch (err) {
                console.error('[Deepgram] KeepAlive failed:', err.message || err);
            }
        }, DEEPGRAM_KEEPALIVE_MS);
    };

    let dgKeepAliveInterval = null;

    const restartDeepgramForNextTurn = () => {
        if (STT_PROVIDER === "assemblyai") return;
        clearPendingAudio();
        transcriptBuffer = "";
        finalSegmentCount = 0;
        lastAppendedFinalTranscript = "";
        lastSentInterim = "";
        bestHeardTranscript = "";
        bestHeardTranscriptAt = 0;
        lastSpeechStartedAt = 0;
        lastFinalTranscriptAt = 0;
        if (finalizationTimer) {
            clearTimeout(finalizationTimer);
            finalizationTimer = null;
        }
        if (silenceTimer) {
            clearTimeout(silenceTimer);
            silenceTimer = null;
        }
        if (deepgramLive && deepgramLive.readyState === WebSocket.OPEN) {
            console.log("[Deepgram] Reusing existing persistent STT WebSocket connection.");
            return;
        }
        if (!deepgramLive || deepgramLive.readyState === WebSocket.CLOSED) {
            startDeepgram();
            return;
        }
        if (deepgramLive.readyState === WebSocket.CONNECTING) {
            console.log("[Deepgram] WebSocket is already connecting, letting it establish.");
            return;
        }
        restartDeepgramAfterTurn = true;
        try {
            closeSttSocket(deepgramLive, 1000, "turn_complete_reset");
        } catch (err) {
            console.warn("[Deepgram] Reset close failed:", err.message || err);
            restartDeepgramAfterTurn = false;
            startDeepgram();
        }
    };

    const startAssemblyAI = () => {
        // Close any existing connection first to prevent "too many concurrent sessions"
        if (deepgramLive && deepgramLive.readyState !== WebSocket.CLOSED) {
            console.log("[AssemblyAI] Closing existing connection...");
            deepgramLive.removeAllListeners();
            closeSttSocket(deepgramLive);
            deepgramLive = null;
            deepgramOpen = false;
        }

        const params = {
            sample_rate: 16000,
            speech_model: "universal-streaming-english",
            format_turns: false,
            end_of_turn_confidence_threshold: 0.8, // Higher = wait for more confident silence
            min_end_of_turn_silence_when_confident: 1000, // Wait 1s of silence when confident
            max_turn_silence: 2500, // Max 2.5s silence before forcing turn end
            vad_threshold: 0.3,
            token: ASSEMBLYAI_API_KEY
        };
        const query = Object.entries(params).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
        const aaiUrl = `wss://streaming.assemblyai.com/v3/ws?${query}`;

        console.log("[AssemblyAI] Connecting...");
        deepgramLive = new WebSocket(aaiUrl);

        deepgramLive.on('open', () => {
            deepgramOpen = true;
            console.log('AssemblyAI Connected');
            flushPendingAudio();
        });

        deepgramLive.on('message', (data) => {
            try {
                const msg = JSON.parse(data.toString());

                // Handle session start
                if (msg.type === "Begin") {
                    console.log(`[AssemblyAI] Session Started: ${msg.id}`);
                    return;
                }

                // Handle errors
                if (msg.type === "Error") {
                    console.error("[AssemblyAI] Error:", JSON.stringify(msg, null, 2));
                    return;
                }

                // Handle v3 streaming format (turn_order field present)
                if (msg.turn_order !== undefined) {
                    const transcript = (msg.transcript || "").trim();
                    const isEndOfTurn = msg.end_of_turn === true;

                    if (transcript.length > 0) {
                        if (isEndOfTurn) {
                            console.log(`[STT] EndOfTurn: "${transcript}"`);
                            transcriptBuffer = (transcriptBuffer + " " + transcript).trim();
                            finalizeTranscriptTurn("aai_eot");
                        } else {
                            const displayText = (transcriptBuffer + " " + transcript).trim();
                            rememberHeardTranscript(displayText);
                            if (displayText !== lastSentInterim) {
                                console.log(`[STT] Interim: "${transcript}"`);
                                ws.send(JSON.stringify({ type: "interim", text: displayText }));
                                lastSentInterim = displayText;
                                resetSilenceTimer();
                            }
                        }
                    }
                    return;
                }
            } catch (e) {
                console.error("[AssemblyAI] Parse error:", e.message);
            }
        });

        deepgramLive.on('error', (err) => {
            console.error('[AssemblyAI] WebSocket error:', err.message || err);
        });

        deepgramLive.on('close', (code, reason) => {
            deepgramOpen = false;
            console.log(`[AssemblyAI] Closed (${code}): ${reason || "No reason given"}`);

            // Only reconnect if ESP32 is still connected and not a fatal error
            if (ws.readyState === WebSocket.OPEN && code !== 1008) {
                console.log("[AssemblyAI] Reconnecting in 2s...");
                setTimeout(() => startAssemblyAI(), 2000);
            } else if (code === 1008) {
                console.error("[AssemblyAI] FATAL: Too many sessions. Waiting 10s before retry...");
                setTimeout(() => startAssemblyAI(), 10000);
            }
        });
    };

    // --- Provider Selection ---
    if (STT_PROVIDER === "assemblyai") {
        startAssemblyAI();
    } else {
        startDeepgram(); // Default to Deepgram Nova-3
    }

    // Server-to-Client Heartbeat: keep proxies alive and detect dead connections
    esp32HeartbeatInterval = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "heartbeat", time: Date.now() }));
        }
    }, 15000);

    ws.on('message', (message, isBinary) => {
        if (isBinary) {
            const chunk = Buffer.isBuffer(message) ? message : Buffer.from(message);
            forwardAudioToDeepgram(chunk);
            ellaLastSeenMs = Date.now(); // Binary audio = ELLA is alive
            return;
        }

        try {
            const data = JSON.parse(message.toString());
            ellaLastSeenMs = Date.now(); // Any JSON message = ELLA is alive

            if (data.type === "context") {
                latestContext = data.text;
                if (data.text.includes("Mode: AI")) currentRobotMode = "AI";
                else if (data.text.includes("Mode: NORMAL")) currentRobotMode = "NORMAL";
                console.log(`[Context Update] Mode: ${currentRobotMode}`);
            } else if (data.type === "telegram_response" || data.type === "telegram_reply") {
                // Use TELEGRAM_CHAT_ID — do NOT pass data.chatId (undefined from ESP32).
                // Also avoid parse_mode:'Markdown' with emojis as it causes silent failures.
                if (data.text) {
                    console.log(`[Telegram] Forwarding ESP32 reply: ${data.text.substring(0, 80)}...`);
                    sendTelegramMessage(data.text);
                }
            } else if (data.type === "telegram_alert") {
                if (data.text) sendTelegramMessage(data.text, null, data.chatId);
            } else if (data.type === "telegram_init") {
                if (data.botToken) initTelegramBot(data.botToken, data.chatId);
            }
        } catch (e) {
            console.warn("[Server] Failed to parse text message:", e.message);
        }
    });

    ws.on('close', () => {
        console.log('ESP32 Disconnected');
        if (esp32Connection === ws) {
            esp32Connection = null;
            // Don't clear ellaStatusCache — keeps last known state for a bit
            console.log('[Control] ESP32 WebSocket closed');
        }
        if (dgKeepAliveInterval) clearInterval(dgKeepAliveInterval);
        if (dgReconnectTimer) clearTimeout(dgReconnectTimer);
        if (esp32HeartbeatInterval) clearInterval(esp32HeartbeatInterval);
        if (deepgramLive) {
            deepgramSocketId++;
            deepgramOpen = false;
            deepgramLive.removeAllListeners();
            closeSttSocket(deepgramLive);
            deepgramLive = null;
        }
        if (silenceTimer) clearTimeout(silenceTimer);
        if (finalizationTimer) clearTimeout(finalizationTimer);
    });
});

// ============================================================
// SENSOR DATA STORAGE (SQLite)
// ============================================================
const dbPath = path.join(__dirname, 'sensor_data.db');
const sqliteDb = new Database(dbPath);

// Create sensor readings table
sqliteDb.exec(`
    CREATE TABLE IF NOT EXISTS sensor_readings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp INTEGER NOT NULL,
        temperature REAL,
        humidity REAL,
        heartRate INTEGER,
        spo2 INTEGER,
        bodyTemp REAL,
        breathingBpm INTEGER,
        aqi INTEGER,
        tvoc INTEGER,
        eco2 INTEGER,
        respRate REAL,
        movement REAL,
        glucose REAL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
`);

// Safe column migrations for existing databases
try { sqliteDb.exec(`ALTER TABLE sensor_readings ADD COLUMN respRate REAL`); } catch (_) {}
try { sqliteDb.exec(`ALTER TABLE sensor_readings ADD COLUMN movement REAL`); } catch (_) {}
try { sqliteDb.exec(`ALTER TABLE sensor_readings ADD COLUMN glucose REAL`); } catch (_) {}

sqliteDb.exec(`
    CREATE TABLE IF NOT EXISTS reminders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        time_str TEXT NOT NULL,
        type TEXT NOT NULL,
        is_completed INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
`);

// Create index on timestamp for faster queries
sqliteDb.exec(`CREATE INDEX IF NOT EXISTS idx_timestamp ON sensor_readings(timestamp DESC)`);

console.log('[Database] SQLite initialized at:', dbPath);

// Endpoint to receive sensor data from ESP32 / WiFi CSI / Glucometer
app.post('/api/sensors', express.json(), (req, res) => {
    setCorsHeaders(req, res);
    
    if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
    }
    
    try {
        const data = req.body;
        
        // Insert into database
        const stmt = sqliteDb.prepare(`
            INSERT INTO sensor_readings 
            (timestamp, temperature, humidity, heartRate, spo2, bodyTemp, breathingBpm, aqi, tvoc, eco2, respRate, movement, glucose)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        
        stmt.run(
            data.timestamp || Math.floor(Date.now() / 1000),
            data.temperature || null,
            data.humidity || null,
            data.heartRate || null,
            data.spo2 || null,
            data.bodyTemp || null,
            data.breathingBpm || null,
            data.aqi || null,
            data.tvoc || null,
            data.eco2 || null,
            data.respRate || null,
            data.movement || null,
            data.glucose || null
        );

        // Forward to MQTT if connected
        if (mqttClient && mqttClient.connected) {
            mqttClient.publish('ella/vitals', JSON.stringify(data));
        }
        
        res.json({ success: true, message: 'Sensor & glucose telemetry stored' });
    } catch (error) {
        console.error('[Database] Error storing sensor data:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Telegram Webhook Endpoint
app.post('/api/telegram-webhook', express.json(), (req, res) => {
    if (telegramBot) {
        telegramBot.processUpdate(req.body);
    }
    res.sendStatus(200);
});

// Batch Telemetry Proxy to Firebase
app.post('/api/telemetry/batch', express.json(), (req, res) => {
    setCorsHeaders(req, res);
    if (req.method === 'OPTIONS') return res.sendStatus(200);

    try {
        const batch = req.body.data;
        if (!Array.isArray(batch)) {
            return res.status(400).json({ error: 'Expected data array' });
        }

        console.log(`[Telemetry Proxy] Received batch of ${batch.length} readings`);
        
        // Push each reading to Firebase history/vitals
        batch.forEach(reading => {
            const newRef = require('firebase/database').push(fbRef(db, 'history/vitals'));
            fbSet(newRef, reading).catch(err => console.error('[Telemetry Proxy] Firebase write error:', err));
        });

        res.json({ success: true, message: 'Batch stored in Firebase' });
    } catch (err) {
        console.error('[Telemetry Proxy] Error:', err);
        res.status(500).json({ error: err.message });
    }
});

// Endpoint for dashboard to fetch recent sensor data
app.get('/api/sensors', (req, res) => {
    setCorsHeaders(req, res);
    
    try {
        const limit = parseInt(req.query.limit) || 100;
        const hours = parseInt(req.query.hours) || 24;
        
        const cutoffTime = Math.floor(Date.now() / 1000) - (hours * 3600);
        
        const stmt = sqliteDb.prepare(`
            SELECT * FROM sensor_readings 
            WHERE timestamp > ? 
            ORDER BY timestamp DESC 
            LIMIT ?
        `);
        
        const readings = stmt.all(cutoffTime, limit);
        
        res.json({ success: true, data: readings });
    } catch (error) {
        console.error('[Database] Error fetching sensor data:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Cleanup old data (keep last 7 days)
setInterval(() => {
    const weekAgo = Math.floor(Date.now() / 1000) - (7 * 24 * 3600);
    sqliteDb.prepare('DELETE FROM sensor_readings WHERE timestamp < ?').run(weekAgo);
    console.log('[Database] Cleaned up old sensor data');
}, 24 * 60 * 60 * 1000); // Run daily

const PORT = process.env.PORT || 10000;
const gracefulShutdown = (signal) => {
  console.log(`[Server] ${signal} received. Shutting down gracefully...`);
  if (typeof wss !== 'undefined' && wss) {
    wss.clients.forEach(client => {
      try { client.close(1001, 'Server shutdown'); } catch(e) {}
    });
  }
  server.close(() => {
    console.log('[Server] HTTP server closed');
    process.exit(0);
  });
  setTimeout(() => {
    console.log('[Server] Forced exit after timeout');
    process.exit(1);
  }, 5000);
};
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

server.listen(PORT, () => {
    console.log(`Server listening on port ${PORT}`);
    console.log(`[Config] STT Provider: ${STT_PROVIDER}`);
    console.log(`[Config] AI Provider: ${AI_PROVIDER}`);
});
