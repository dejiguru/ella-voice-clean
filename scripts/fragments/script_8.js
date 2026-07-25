
        // Initialize Firebase Realtime Database Client
        try {
            const firebaseConfig = {
                databaseURL: "https://ellacloudai-default-rtdb.firebaseio.com/"
            };
            firebase.initializeApp(firebaseConfig);
            window.fbDB = firebase.database();
            window.fbRef = (db, path) => db.ref(path);
            window.fbSet = (ref, val) => ref.set(val);
            window.fbPush = (ref, val) => ref.push(val);
            window.fbOnValue = (ref, cb) => ref.on('value', cb);
            console.log('[Firebase] SDK loaded and initialized successfully.');
        } catch (e) {
            console.warn('[Firebase] SDK initialization failed, using local fallback:', e);
        }

        // XSS Protection: HTML Escaper to prevent malicious payload execution
        function escapeHTML(str) {
            if (!str) return '';
            return String(str).replace(/[&<>'"]/g, 
                tag => ({
                    '&': '&amp;',
                    '<': '&lt;',
                    '>': '&gt;',
                    "'": '&#39;',
                    '"': '&quot;'
                }[tag] || tag)
            );
        }

        // Missing Global Toast implementation to support BLE and DB workflows
        function showToast(msg, type = 'info') {
            let container = document.getElementById('toast-container');
            if (!container) {
                container = document.createElement('div');
                container.id = 'toast-container';
                document.body.appendChild(container);
            }
            const toast = document.createElement('div');
            toast.className = 'toast';
            if (type === 'success') toast.classList.add('toast-success');
            if (type === 'error') toast.classList.add('toast-error');
            toast.textContent = msg;
            container.appendChild(toast);
            
            // Trigger animation
            setTimeout(() => {
                toast.classList.add('show');
            }, 10);
            
            // Auto-remove toast
            setTimeout(() => {
                toast.classList.remove('show');
                setTimeout(() => {
                    toast.remove();
                    if (container.children.length === 0) {
                        container.remove();
                    }
                }, 300);
            }, 4000);
        }
        window.showToast = showToast;

        // Native synthesized warning chime sequence using browser Web Audio API
        let alarmAudioCtx = null;
        function playAlarmChime() {
            try {
                if (!alarmAudioCtx) {
                    alarmAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
                }
                if (alarmAudioCtx.state === 'suspended') {
                    alarmAudioCtx.resume();
                }
                
                const now = alarmAudioCtx.currentTime;
                
                // Beep 1: Pulse B5 to E6 exponential sweeps (alert)
                const osc1 = alarmAudioCtx.createOscillator();
                const gain1 = alarmAudioCtx.createGain();
                osc1.type = 'sine';
                osc1.frequency.setValueAtTime(987.77, now);
                osc1.frequency.exponentialRampToValueAtTime(1318.51, now + 0.15);
                
                gain1.gain.setValueAtTime(0, now);
                gain1.gain.linearRampToValueAtTime(0.3, now + 0.02);
                gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
                
                osc1.connect(gain1);
                gain1.connect(alarmAudioCtx.destination);
                osc1.start(now);
                osc1.stop(now + 0.2);
                
                // Beep 2: Offset D6 to G6 exponential sweeps
                const osc2 = alarmAudioCtx.createOscillator();
                const gain2 = alarmAudioCtx.createGain();
                osc2.type = 'sine';
                osc2.frequency.setValueAtTime(1174.66, now + 0.15);
                osc2.frequency.exponentialRampToValueAtTime(1567.98, now + 0.3);
                
                gain2.gain.setValueAtTime(0, now + 0.15);
                gain2.gain.linearRampToValueAtTime(0.3, now + 0.17);
                gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
                
                osc2.connect(gain2);
                gain2.connect(alarmAudioCtx.destination);
                osc2.start(now + 0.15);
                osc2.stop(now + 0.35);
            } catch (e) {
                console.error('[Web Audio] Warning chime failed:', e);
            }
        }
        window.playAlarmChime = playAlarmChime;

        // Native Browser & App Delegated Push Notifications
        function triggerWebNotification(msg) {
            if (!("Notification" in window)) return;
            
            const showPopup = () => {
                const title = "E.L.L.A. Emergency Alert";
                const options = {
                    body: msg,
                    icon: "/icon-512.png",
                    vibrate: [200, 100, 200],
                    badge: "/icon.svg",
                    tag: "ella-emergency-alert",
                    renotify: true
                };

                // TWA Native Notification Delegation requirement:
                // Must prefer ServiceWorkerRegistration showNotification to trigger a true native Android OS head-up popup!
                if (navigator.serviceWorker && navigator.serviceWorker.ready) {
                    navigator.serviceWorker.ready.then(registration => {
                        registration.showNotification(title, options);
                    }).catch(() => {
                        new Notification(title, options);
                    });
                } else {
                    new Notification(title, options);
                }
            };

            if (Notification.permission === "granted") {
                showPopup();
            } else if (Notification.permission !== "denied") {
                Notification.requestPermission().then(permission => {
                    if (permission === "granted") {
                        showPopup();
                    }
                });
            }
        }
        window.triggerWebNotification = triggerWebNotification;

        // Interactive Glassmorphic Emergency Alert Modal Dialog
        function showEmergencyAlertModal(msg) {
            // 1. Play synthesized warn chime
            playAlarmChime();
            
            // 2. Trigger native OS push alert
            triggerWebNotification(msg);
            
            // 3. Mount overlay dynamically if missing
            let overlay = document.getElementById('emergency-alert-overlay');
            if (!overlay) {
                overlay = document.createElement('div');
                overlay.id = 'emergency-alert-overlay';
                overlay.className = 'emergency-modal-overlay';
                overlay.innerHTML = `
                    <div class="emergency-modal-card">
                        <div class="emergency-icon-container">
                            <svg viewBox="0 0 24 24">
                                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/>
                            </svg>
                        </div>
                        <div class="emergency-title">Emergency Alert</div>
                        <div class="emergency-message" id="emergency-alert-text"></div>
                        <button class="emergency-btn-dismiss" id="emergency-alert-dismiss">Dismiss Alert</button>
                    </div>
                `;
                document.body.appendChild(overlay);
                
                document.getElementById('emergency-alert-dismiss').addEventListener('click', () => {
                    overlay.classList.remove('active');
                    // Stop ESP audio relay command (dual-path routing)
                    if (typeof sendCommand === 'function') {
                        sendCommand('stopAudio', true).catch(err => console.warn('Could not send stopAudio', err));
                    }
                });
            }
            
            // Populate exact alert message text safely
            document.getElementById('emergency-alert-text').textContent = msg;
            
            // Toggle active animation
            setTimeout(() => {
                overlay.classList.add('active');
            }, 50);
        }
        window.showEmergencyAlertModal = showEmergencyAlertModal;

        // Secure gesture-gated push notification permission prompt
        if ("Notification" in window && Notification.permission !== "granted" && Notification.permission !== "denied") {
            const requestPermissionGesture = () => {
                Notification.requestPermission();
                document.removeEventListener('click', requestPermissionGesture);
                document.removeEventListener('touchstart', requestPermissionGesture);
            };
            document.addEventListener('click', requestPermissionGesture, { once: true });
            document.addEventListener('touchstart', requestPermissionGesture, { once: true });
        }

        // Global haptic feedback for a premium native app feel
        window.addEventListener('click', (e) => {
            if (window.AndroidBridge) {
                const target = e.target.closest('button, .dock-btn, .mode-seg, .control-card, input[type="range"]');
                if (target) {
                    window.AndroidBridge.triggerHaptic(18); // 18ms ultra-subtle haptic tap
                }
            }
        });

        // ═══════════════════════════════════════════
        // WEB BLUETOOTH DEVICE BACKEND
        // ═══════════════════════════════════════════
        let connectedBLEDevices = {}; // { id: { device, server, name, characteristic } }

        // Show Add Device Modal
        window.addDeviceFlow = function () {
            document.getElementById('addDeviceModal').style.display = 'flex';
        };

        // Pair BLE Heart Rate Device via Web Bluetooth API
        window.pairBLEHeartRate = async function () {
            document.getElementById('addDeviceModal').style.display = 'none';
            const overlay = document.getElementById('connectionOverlay');
            const statusText = document.getElementById('connectStatusText');
            const subText = document.getElementById('connectSubText');

            // Check Web Bluetooth support
            if (!navigator.bluetooth) {
                showToast('Web Bluetooth not supported in this browser. Use Chrome or Edge.', 'error');
                return;
            }

            try {
                statusText.textContent = 'Scanning...';
                subText.textContent = 'Select your heart rate device from the picker';
                overlay.style.display = 'flex';

                // Request BLE device with Heart Rate service
                const device = await navigator.bluetooth.requestDevice({
                    filters: [{ services: ['heart_rate'] }],
                    optionalServices: ['battery_service', 'device_information']
                });

                statusText.textContent = 'Connecting...';
                subText.textContent = `Pairing with ${device.name || 'Unknown Device'}`;

                // Connect to GATT Server
                const server = await device.gatt.connect();
                const hrService = await server.getPrimaryService('heart_rate');
                const hrChar = await hrService.getCharacteristic('heart_rate_measurement');

                // Save device reference
                const devId = device.id || device.name || Date.now().toString();
                connectedBLEDevices[devId] = { device, server, name: device.name || 'BLE HR Device', characteristic: hrChar };

                // Save device via Firebase
                setFirebasePath('devices/' + devId, {
                    name: device.name || 'BLE HR Device',
                    type: 'heart_rate',
                    paired: Date.now(),
                    status: 'connected'
                });

                // Listen for disconnection
                device.addEventListener('gattserverdisconnected', () => {
                    console.log(`[BLE] ${device.name} disconnected`);
                    delete connectedBLEDevices[devId];
                    setFirebasePath('devices/' + devId, { status: 'disconnected' });
                    renderDevices();
                    logBLE(`${device.name} disconnected`, 'warn');
                });

                // Start HR notifications
                await hrChar.startNotifications();
                hrChar.addEventListener('characteristicvaluechanged', (event) => {
                    const value = event.target.value;
                    const flags = value.getUint8(0);
                    const is16Bit = flags & 0x01;
                    const hr = is16Bit ? value.getUint16(1, true) : value.getUint8(1);

                    // Push via Firebase
                    setFirebasePath('status/vitals', {
                        heartRate: hr,
                        source: device.name || 'BLE HR',
                        timestamp: Date.now()
                    });

                    // Log it
                    logBLE(`HR: <strong style="color:var(--heart-color)">${hr} BPM</strong> from ${device.name}`);

                    // Update device card live HR
                    const hrEl = document.getElementById('dev-hr-' + devId);
                    if (hrEl) hrEl.textContent = hr;
                });

                overlay.style.display = 'none';
                showToast(`Connected to ${device.name}!`, 'success');
                renderDevices();

                // Show BLE Logs
                document.getElementById('bleDataLogs').style.display = 'block';

            } catch (err) {
                overlay.style.display = 'none';
                if (err.name === 'NotFoundError') {
                    showToast('No device selected. Scan cancelled.', 'info');
                } else {
                    showToast('Connection failed: ' + err.message, 'error');
                    console.error('[BLE] Error:', err);
                }
            }
        };

        // Log to BLE Data Console
        function logBLE(msg, type) {
            const logsPane = document.getElementById('bleDataLogs');
            if (!logsPane) return;
            logsPane.style.display = 'block';
            const logMsg = document.createElement('div');
            logMsg.style.marginBottom = '4px';
            const color = type === 'warn' ? 'var(--heart-color)' : 'var(--env-color)';
            logMsg.innerHTML = `<span style="color:#FFF;">[${new Date().toLocaleTimeString()}]</span> <span style="color:${color}">${escapeHTML(msg)}</span>`;
            logsPane.appendChild(logMsg);
            logsPane.scrollTop = logsPane.scrollHeight;
            // Keep max 50 log entries
            while (logsPane.children.length > 51) logsPane.removeChild(logsPane.children[1]);
        }

        // Render device list from local store
        function renderDevices() {
            const list = document.getElementById('deviceList');
            const data = localDevices;
            if (!data || Object.keys(data).length === 0) {
                list.innerHTML = `<div style="text-align:center; padding:30px 10px; color:var(--text-muted); font-size:0.9em;"><svg viewBox="0 0 24 24" style="width:48px; height:48px; fill:none; stroke:var(--text-muted); stroke-width:1; margin-bottom:10px; opacity:0.4;"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect><circle cx="12" cy="18" r="1"></circle></svg><div>No devices paired yet.</div><div style="font-size:0.85em; margin-top:4px;">Tap <strong>Add Device</strong> to pair a Bluetooth heart rate monitor.</div></div>`;
                return;
            }
            list.innerHTML = '';
            Object.entries(data).forEach(([id, dev]) => {
                const isConnected = connectedBLEDevices[id] && connectedBLEDevices[id].server && connectedBLEDevices[id].server.connected;
                const statusColor = isConnected ? 'var(--env-color)' : 'var(--text-muted)';
                const statusText = isConnected ? 'Connected' : 'Disconnected';
                const card = document.createElement('div');
                card.style.cssText = 'background:rgba(255,255,255,0.05); border:1px solid var(--card-border); border-radius:var(--radius-sm); padding:16px; margin-bottom:12px; display:flex; align-items:center; gap:16px; transition:transform 0.2s;';
                card.onmouseover = () => card.style.transform = 'translateY(-2px)';
                card.onmouseout = () => card.style.transform = 'translateY(0)';
                card.innerHTML = `
                    <div style="width:50px; height:50px; background:rgba(255,45,85,0.1); border-radius:50%; display:flex; justify-content:center; align-items:center; border:2px solid rgba(255,45,85,0.3); box-shadow:0 4px 10px rgba(0,0,0,0.2);">
                        <svg viewBox="0 0 24 24" style="width:24px; height:24px; fill:none; stroke:var(--heart-color); stroke-width:2;"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
                    </div>
                    <div style="flex:1;">
                        <div style="font-weight:700; color:var(--text-main); font-size:1.05em;">${dev.name}</div>
                        <div style="color:var(--text-muted); font-size:0.8em; margin-top:2px; display:flex; align-items:center; gap:4px;">
                            <span style="display:inline-block; width:8px; height:8px; background:${statusColor}; border-radius:50%; box-shadow:0 0 5px ${statusColor};"></span>
                            ${statusText}
                        </div>
                    </div>
                    <div style="text-align:right;">
                        <div style="font-family:var(--font-data); font-weight:800; font-size:1.2em; color:var(--text-main);">
                            <span id="dev-hr-${id}">--</span> <span style="font-size:0.6em; color:var(--text-muted); font-weight:500;">BPM</span>
                        </div>
                        <button onclick="removeDevice('${id}')" style="background:rgba(255,45,85,0.1); color:var(--heart-color); border:1px solid rgba(255,45,85,0.2); padding:4px 10px; border-radius:8px; cursor:pointer; font-size:0.7em; font-weight:700; margin-top:4px;">Remove</button>
                    </div>
                `;
                list.appendChild(card);
            });
        }

        // Remove device from Firebase and disconnect
        window.removeDevice = function (devId) {
            if (connectedBLEDevices[devId]) {
                try { connectedBLEDevices[devId].device.gatt.disconnect(); } catch (e) { }
                delete connectedBLEDevices[devId];
            }
            removeFirebasePath('devices/' + devId);
            renderDevices();
            showToast('Device removed.', 'info');
        };

        // Load devices on startup
        function initDevices() {
            renderDevices();
            // Listen for device changes via MQTT
            mqttHandlers['ella/devices'] = mqttHandlers['ella/devices'] || [];
            mqttHandlers['ella/devices'].push((data) => {
                if (data && data.name) {
                    Object.assign(localDevices, data);
                }
                renderDevices();
            });
        }

        // MQTT CONFIG & CONNECTION (SECURED VIA RENDER)
        let mqttClient = null;
        let mqttConnected = false;

        let lastVitalsMessageAt = 0;
        let pendingVisibilityReload = false;

        // Local data stores (replaces Firebase persistence for history)
        const localReadings = JSON.parse(localStorage.getItem('ellaReadings') || '[]');
        const MAX_LOCAL_READINGS = 500;
        const localMoodHistory = JSON.parse(localStorage.getItem('ellaMoodHistory') || '[]');
        const MAX_LOCAL_MOOD = 20;
        const localConversations = [];
        const MAX_LOCAL_CONVS = 20;
        const localSleepLog = JSON.parse(localStorage.getItem('ellaSleepLog') || '{}');
        const localVitalsLog = {};
        const localAlertThresholds = JSON.parse(localStorage.getItem('ellaAlertThresholds') || '{}');
        const localReminders = JSON.parse(localStorage.getItem('ellaReminders') || '[]');
        const localProfile = JSON.parse(localStorage.getItem('ellaUserProfile') || '{}');
        const localMedicalId = JSON.parse(localStorage.getItem('ellaMedicalProfile') || '{}');
        const localDevices = {};

        // Seed sleep logs removed to ensure 100% real wearable/manual telemetry

        // MQTT message handlers by topic
        const mqttHandlers = {};

        function getEllaApiToken() {
            let token = localStorage.getItem('ellaApiToken') || '';
            if (!token) {
                token = 'ella_super_secure_token_2026';
                localStorage.setItem('ellaApiToken', token);
            }
            return token;
        }

        async function initSecureMQTT() {
            try {
                const configUrl = 'https://ella-voice-server.onrender.com/api/mqtt-config';
                const token = getEllaApiToken();
                if (!token) throw new Error('Missing API access token');
                const response = await fetch(configUrl, {
                    headers: { 'X-Ella-Token': token }
                });
                if (!response.ok) throw new Error('Failed to retrieve MQTT credentials');
                const config = await response.json();

                mqttClient = mqtt.connect(config.url, config.options);
                setupMqttClientListeners();
            } catch (err) {
                console.error('[MQTT Init] Secure config retrieval failed:', err);
                showToast('Failed to connect to secure telemetry broker', 'error');
            }
        }

        let espHeartbeatTimeout = null;
        function setRobotConnected(isConnected) {
            const statusEl = document.getElementById('status');
            const statusLabel = document.getElementById('statusLabel');
            if (!statusEl) return;

            if (isConnected) {
                statusEl.classList.add('status-connected');
                if (statusLabel) { statusLabel.textContent = 'Online'; statusLabel.style.color = '#34C759'; }

                // Reset the 15-second watchdog timer
                if (espHeartbeatTimeout) clearTimeout(espHeartbeatTimeout);
                espHeartbeatTimeout = setTimeout(() => {
                    setRobotConnected(false);
                }, 15000); // 15 seconds of silence = offline
            } else {
                statusEl.classList.remove('status-connected');
                if (statusLabel) { statusLabel.textContent = 'Offline'; statusLabel.style.color = '#FF3B30'; }
                if (espHeartbeatTimeout) {
                    clearTimeout(espHeartbeatTimeout);
                    espHeartbeatTimeout = null;
                }
            }
        }

        function setupMqttClientListeners() {
            if (!mqttClient) return;

            mqttClient.on('connect', () => {
                mqttConnected = true;
                console.log('[MQTT] Connected to HiveMQ Cloud (waiting for ELLA status)');
                // Do NOT set status-connected here. Keep it red until we hear from ELLA.

                // Subscribe to all Ella topics
                const topics = [
                    'ella/vitals',
                    'ella/status',
                    'ella/mood',
                    'ella/conversations',
                    'ella/sleep',
                    'ella/reminders',
                    'ella/profile',
                    'ella/medicalId',
                    'ella/devices',
                    'ella/settings/alertThresholds',
                    'ella/healthLog/vitals',
                    'ella/alerts',
                ];
                topics.forEach(t => {
                    mqttClient.subscribe(t, { qos: 1 }, (err) => {
                        if (err) console.error('[MQTT] Subscribe error:', t, err);
                    });
                });
            });

            mqttClient.on('message', (topic, payload) => {
                let data;
                try { data = JSON.parse(payload.toString()); } catch { data = payload.toString(); }
                console.log('[MQTT]', topic, data);

                // If we receive a message on any ella topic, ELLA is actively connected!
                if (topic.startsWith('ella/')) {
                    if (topic === 'ella/status' && data && data.online === false) {
                        setRobotConnected(false);
                    } else {
                        setRobotConnected(true);
                    }
                }

                if (mqttHandlers[topic]) { mqttHandlers[topic].forEach(fn => fn(data)); }
                Object.keys(mqttHandlers).forEach(handlerTopic => {
                    if (handlerTopic.endsWith('#') && topic.startsWith(handlerTopic.slice(0, -1))) {
                        mqttHandlers[handlerTopic].forEach(fn => fn(data, topic));
                    }
                });
            });

            mqttClient.on('error', (err) => { console.error('[MQTT] Error:', err.message); });
            mqttClient.on('close', () => {
                mqttConnected = false;
                setRobotConnected(false);
                console.log('[MQTT] Disconnected');
            });
            mqttClient.on('reconnect', () => { console.log('[MQTT] Reconnecting...'); });
        }

        // Initialize MQTT connection securely on load
        initSecureMQTT();

        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState !== 'visible') return;
            const staleForMs = Date.now() - lastVitalsMessageAt;
            if (pendingVisibilityReload || (lastVitalsMessageAt > 0 && staleForMs > 15000)) {
                console.log('[Dashboard] Reloading after background/stale state');
                pendingVisibilityReload = false;
                window.location.reload();
            }
        });

        setInterval(() => {
            if (document.visibilityState !== 'visible') return;
            if (!lastVitalsMessageAt) return;
            if (Date.now() - lastVitalsMessageAt > 45000) {
                console.log('[Dashboard] Vitals stream stale; reloading page');
                window.location.reload();
            }
        }, 10000);

        function mqttPublish(topic, value, qos = 1) {
            if (!mqttConnected) {
                console.warn('[MQTT] Not connected, trying HTTP fallback for:', topic);
                // Try HTTP fallback for critical commands
                const key = topic.replace('ella/commands/', '');
                const token = getEllaApiToken();
                if (token && (key === 'motor' || key === 'checkup' || key === 'meditate' || key === 'breathe' || key === 'imuReset' || key === 'systemMode')) {
                    const url = 'https://ella-voice-server.onrender.com/api/command';
                    return fetch(url, {
                        method: 'POST',
                        headers: { 
                            'Content-Type': 'application/json',
                            'X-Ella-Token': token
                        },
                        body: JSON.stringify({ key, value: String(value) })
                    }).then(() => {
                        console.log('[HTTP Fallback] Command sent:', key);
                    }).catch(err => {
                        console.error('[HTTP Fallback] Failed:', err);
                        throw err;
                    });
                }
                return Promise.reject(new Error('MQTT not connected and no HTTP fallback available'));
            }
            const payload = typeof value === 'string' ? value : JSON.stringify(value);
            mqttClient.publish(topic, payload, { qos });
            return Promise.resolve();
        }



        function setFirebasePath(path, value, opts = {}) {
            console.log('[Firebase/Local] set:', path, value);
            if (window.fbDB) {
                return fbSet(fbRef(fbDB, path), value);
            }
            try {
                localStorage.setItem('fb_' + path, JSON.stringify(value));
                return Promise.resolve();
            } catch (e) {
                console.error('[LocalStorage] Save failed for path', path, e);
                return Promise.reject(e);
            }
        }

        function pushFirebasePath(path, value) {
            console.log('[Firebase/Local] push:', path, value);
            if (window.fbDB) {
                return fbPush(fbRef(fbDB, path), value);
            }
            try {
                let existing = localStorage.getItem('fb_list_' + path);
                let list = existing ? JSON.parse(existing) : [];
                list.push({ ...value, _id: Date.now() + Math.random().toString(36).substr(2, 5) });
                if (list.length > 500) list.shift();
                localStorage.setItem('fb_list_' + path, JSON.stringify(list));
                return Promise.resolve();
            } catch (e) {
                console.error('[LocalStorage] Push failed for path', path, e);
                return Promise.reject(e);
            }
        }

        function removeFirebasePath(path, opts = {}) {
            console.log('[Firebase/Local] remove:', path);
            if (window.fbDB) {
                return fbSet(fbRef(fbDB, path), null);
            }
            try {
                localStorage.removeItem('fb_' + path);
                return Promise.resolve();
            } catch (e) {
                return Promise.reject(e);
            }
        }

        function sendCommand(key, value, opts = {}) {
            // Dual-path routing for critical control commands (motor, emergency, stopAudio)
            // Since MQTT is paused on ESP32 in AI mode to save RAM, we send these via both MQTT and HTTP proxy.
            if (key === 'motor' || key === 'emergency' || key === 'stopAudio') {
                if (mqttConnected) {
                    mqttPublish('ella/commands/' + key, value).catch(() => {});
                }
                const token = getEllaApiToken();
                if (!token) return Promise.reject(new Error('Missing API access token'));
                const url = 'https://ella-voice-server.onrender.com/api/command';
                fetch(url, {
                    method: 'POST',
                    headers: { 
                        'Content-Type': 'application/json',
                        'X-Ella-Token': token
                    },
                    body: JSON.stringify({ key, value: String(value) })
                }).catch(err => console.warn(`[Proxy API] Error sending command: ${key}`, err));
                
                return Promise.resolve();
            }

            return mqttPublish('ella/commands/' + key, value).catch(err => {
                console.warn('[MQTT] Command failed:', key, err.message);
                throw err;
            });
        }

        function removeCommand(key, opts = {}) {
            return mqttPublish('ella/commands/' + key, false);
        }


        window.addEventListener('load', () => {
            console.log('[System] Initializing MQTT-only mode...');
            renderReminders();
            
            // Set today's date in sleep picker
            const dateInput = document.getElementById('manualSleepDate');
            if (dateInput) {
                dateInput.value = new Date().toISOString().split('T')[0];
            }
        });


        // Init devices on load
        initDevices();

        // STATE
        const state = { connected: false, darkMode: true, readings: [], reminders: [], currentTab: 'dashboard' };
        
        // THEME
        function toggleTheme() {
            state.darkMode = !state.darkMode;
            document.body.classList.toggle('dark-mode', state.darkMode);
            localStorage.setItem('darkMode', state.darkMode);
        }
        // Update status label when connection state changes
        const _origSetStatus = window.setConnectionStatus;
        function updateStatusLabel(connected) {
            const lbl = document.getElementById('statusLabel');
            const dot = document.getElementById('status');
            if (lbl) { lbl.textContent = connected ? 'Online' : 'Offline'; lbl.style.color = connected ? '#34C759' : '#FF3B30'; }
            if (dot) { dot.classList.toggle('status-connected', connected); }
        }
        if (localStorage.getItem('darkMode') === 'false') {
            state.darkMode = false;
            document.body.classList.remove('dark-mode');
        }

        const elements = {
            status: document.getElementById('status'),
            hrVal: document.getElementById('hrVal'),
            spo2Val: document.getElementById('spo2Val'),
            bodyTempVal: document.getElementById('bodyTempVal'),
            envTempVal: document.getElementById('envTempVal'),
            humidityVal: document.getElementById('humidityVal'),
            aqiVal: document.getElementById('aqiVal'),
            eco2Val: document.getElementById('eco2Val'),
            tvocVal: document.getElementById('tvocVal'),
            lastUpdate: document.getElementById('lastUpdate'),
            logList: document.getElementById('logList'),
            themeToggle: document.getElementById('themeToggle')
        };

        // THEME
        elements.themeToggle.addEventListener('click', () => {
            state.darkMode = !state.darkMode;
            document.body.classList.toggle('dark-mode', state.darkMode);
            localStorage.setItem('darkMode', state.darkMode);
        });
        if (localStorage.getItem('darkMode') === 'false') {
            state.darkMode = false;
            document.body.classList.remove('dark-mode');
        }

        // MODE TOGGLE (3-way: OFF / NORMAL / AI)
        let isSyncingMode = false;
        let currentMode = 'OFF'; // default to OFF on startup

        window.setSystemMode = function (mode) {
            if (isSyncingMode) return;
            currentMode = mode;
            console.log('Switching System Mode to:', mode);
            sendCommand('systemMode', mode);
            updateModeUI(mode);
        };

        function updateModeUI(mode) {
            const btns = document.querySelectorAll('#modeToggle .mode-seg');
            btns.forEach(btn => {
                const m = btn.getAttribute('data-mode');
                if (m === mode) {
                    btn.style.color = 'white';
                    if (m === 'OFF') btn.style.background = 'var(--heart-color)';
                    else if (m === 'NORMAL') btn.style.background = 'var(--env-color)';
                    else btn.style.background = 'var(--primary-color)';
                } else {
                    btn.style.background = 'transparent';
                    btn.style.color = 'var(--text-muted)';
                }
            });
        }

        // Default UI to OFF — actual mode will sync from ESP32's ella/status MQTT message
        updateModeUI('OFF');

        // Listen for Mode Status from ESP32 via MQTT
        mqttHandlers['ella/status'] = mqttHandlers['ella/status'] || [];
        mqttHandlers['ella/status'].push(handleStatusUpdate);

        // Listen for Real-Time Emergency Alerts from Firebase relay via MQTT
        mqttHandlers['ella/alerts'] = mqttHandlers['ella/alerts'] || [];
        mqttHandlers['ella/alerts'].push((data) => {
            if (!data) return;
            const message = data.text || data;
            showEmergencyAlertModal(message);
        });

        let lastSeenResponse = null;

        function handleStatusUpdate(data) {
            if (!data) return;
            setRobotConnected(data.online !== false);
            if (data.localIp) {
                localStorage.setItem('ellaLocalIp', data.localIp);
            }
            if (data.mode) {
                isSyncingMode = true;
                currentMode = data.mode.toUpperCase();
                updateModeUI(currentMode);
                setTimeout(() => isSyncingMode = false, 50);
            }
            if (data.isSpeaking !== undefined) {
                const isSpeaking = data.isSpeaking;
                if (isSpeaking === true) {
                    console.log("[MQTT] Ella is speaking.");
                } else {
                    console.log("[MQTT] Ella finished speaking.");
                }
            }
            if (data.lastResponse && data.lastResponse !== lastSeenResponse && data.lastResponse.length > 1) {
                lastSeenResponse = data.lastResponse;
                const cleanReply = data.lastResponse.replace(/^\[\w+\]\s*/, '');
                addChatBubble('assistant', cleanReply);
            }
        }

        function unlockAppOrientation() {
            if (screen.orientation && screen.orientation.unlock) {
                try { screen.orientation.unlock(); } catch (err) { }
            }
        }

        async function lockControlOrientation() {
            const root = document.documentElement;
            try {
                if (!document.fullscreenElement) {
                    if (root.requestFullscreen) await root.requestFullscreen();
                    else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen();
                }
            } catch (err) { }

            if (screen.orientation && screen.orientation.lock) {
                try { await screen.orientation.lock('landscape'); } catch (err) { }
            }
        }

        function applyTabOrientationMode(tabName) {
            const isControlTab = tabName === 'control';
            document.body.classList.toggle('control-mode', isControlTab);

            // No automatic orientation lock — user controls it via the toggle button
            if (!isControlTab) {
                // Leave landscape mode and unlock when leaving control tab
                exitControlLandscape();
            }
        }

        // ── Manual orientation toggle ────────────────────────────────────
        let _isCtrlLandscape = false;

        window.toggleControlOrientation = async function () {
            _isCtrlLandscape = !_isCtrlLandscape;
            const btn = document.getElementById('orientationToggleBtn');
            const lbl = document.getElementById('orientBtnLabel');

            if (_isCtrlLandscape) {
                // Enter landscape
                document.body.classList.add('ctrl-landscape');
                if (btn) btn.classList.add('is-landscape');
                if (lbl) lbl.textContent = 'Portrait';
                vibrate(20);
                // Try system fullscreen + orientation lock
                try {
                    if (!document.fullscreenElement && document.documentElement.requestFullscreen)
                        await document.documentElement.requestFullscreen();
                } catch (_) {}
                try {
                    if (screen.orientation && screen.orientation.lock)
                        await screen.orientation.lock('landscape');
                } catch (_) {}
            } else {
                exitControlLandscape();
            }
        };

        function exitControlLandscape() {
            _isCtrlLandscape = false;
            document.body.classList.remove('ctrl-landscape');
            const btn = document.getElementById('orientationToggleBtn');
            const lbl = document.getElementById('orientBtnLabel');
            if (btn) btn.classList.remove('is-landscape');
            if (lbl) lbl.textContent = 'Landscape';
            unlockAppOrientation();
            if (document.fullscreenElement) {
                try {
                    if (document.exitFullscreen) document.exitFullscreen();
                    else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
                } catch (_) {}
            }
        }

        
        // TABS
        window.openSettingsModal = function() {
            const modal = document.getElementById('settingsModal');
            if (modal) {
                modal.classList.remove('hidden');
                modal.style.display = 'flex';
            }
            vibrate(15);
        };
        window.closeSettingsModal = function() {
            const modal = document.getElementById('settingsModal');
            if (modal) {
                modal.classList.add('hidden');
                modal.style.display = 'none';
            }
            vibrate(10);
        };
        window.clearChatHistory = function() {
            const container = document.getElementById('ai-messages');
            if (container) {
                container.innerHTML = `
                    <div class="flex items-start gap-3 max-w-[85%]">
                        <div class="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center text-xs font-bold text-primary">E</div>
                        <div class="bg-slate-900/60 border border-white/[0.02] rounded-2xl rounded-tl-none p-4 text-sm text-on-surface-variant leading-relaxed neumorphic-inset">
                            Hello! I am E.L.L.A, your AI health coach. How can I help you today? You can ask me about your vitals, recommend relaxation routines, or check your wellness targets!
                        </div>
                    </div>
                `;
            }
            aiHistory.length = 0;
            vibrate(15);
        };

        // Dynamic Recovery Color Wash Theme Transition based on Telemetry Health Score
        window.updateRecoveryColorWash = function (score) {
            const root = document.documentElement;
            let meshColor, primary, dim, glow;
            if (score >= 80) {
                meshColor = '#061C10';
                primary = '#10B981';
                dim = 'rgba(16, 185, 129, 0.15)';
                glow = 'rgba(16, 185, 129, 0.4)';
            } else if (score >= 60) {
                meshColor = '#1F1A05';
                primary = '#F59E0B';
                dim = 'rgba(245, 158, 11, 0.15)';
                glow = 'rgba(245, 158, 11, 0.4)';
            } else {
                meshColor = '#25070A';
                primary = '#EF4444';
                dim = 'rgba(239, 68, 68, 0.15)';
                glow = 'rgba(239, 68, 68, 0.4)';
            }
            root.style.setProperty('--bg-gradient-3', meshColor);
            root.style.setProperty('--primary-color', primary);
            root.style.setProperty('--primary-dim', dim);
            root.style.setProperty('--primary-glow', glow);
        };

        window.setTrendRange = function(range, btn) {
            document.querySelectorAll('.trend-pill').forEach(el => el.classList.remove('active'));
            if (btn) btn.classList.add('active');
            localStorage.setItem('ellaTrendRange', range);
            if (window.rebuildCharts) window.rebuildCharts();
            if (window.rebuildAcuityChart) {
                const cachedAcuity = localStorage.getItem('ellaAcuityLogs');
                if (cachedAcuity) window.rebuildAcuityChart(JSON.parse(cachedAcuity));
            }
            if (latestReadings) updatePerformanceOverview(latestReadings, Number(document.getElementById('readinessScore')?.textContent) || 0);
        };

        function setText(id, value) {
            const el = document.getElementById(id);
            if (el) el.textContent = value;
        }

        function setRingScore(id, score) {
            const ring = document.getElementById(id);
            if (!ring) return;
            const circumference = 302;
            const clamped = Math.max(0, Math.min(100, score || 0));
            ring.style.strokeDashoffset = String(circumference - (circumference * clamped / 100));
        }

        function latestSleepHours() {
            const sleepDays = Object.values(localSleepLog || {});
            if (!sleepDays.length) return null;
            const sorted = sleepDays.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
            return Number(sorted[0].hours || 0) || null;
        }

        function updatePerformanceOverview(data, healthScore) {
            const score = Math.max(0, Math.min(100, Math.round(healthScore || 0)));
            const sleepHours = latestSleepHours();
            const hr = Number(data.heartRate || 0);
            const spo2 = Number(data.spo2 || 0);
            const temp = Number(data.bodyTemp || 0);

            let sleepScore = sleepHours ? Math.round(Math.max(35, Math.min(100, 100 - Math.abs(8 - sleepHours) * 13))) : 0;
            let strain = 0;
            if (hr > 0) strain = Math.round(Math.max(5, Math.min(99, ((hr - 55) / 75) * 100)));
            let recovery = score;
            if (spo2 > 0 && spo2 < 95) recovery -= (95 - spo2) * 5;
            if (temp > 37.2) recovery -= Math.min(20, (temp - 37.2) * 12);
            recovery = Math.max(0, Math.min(100, Math.round(recovery)));
            const battery = Math.round(Math.max(0, Math.min(100, (recovery * 0.55) + (sleepScore * 0.3) + ((100 - strain) * 0.15))));

            setText('readinessScore', score || '--');
            setText('recoveryScore', recovery ? recovery + '%' : '--');
            setText('strainScore', strain ? strain + '%' : '--');
            setText('sleepScoreMini', sleepScore ? sleepScore + '%' : '--');
            setText('bodyBatteryScore', battery ? battery + '%' : '--');

            setText('recoveryNote', recovery >= 80 ? 'Ready for more' : recovery >= 60 ? 'Moderate reserve' : 'Prioritize rest');
            setText('strainNote', strain >= 75 ? 'High load' : strain >= 40 ? 'Moderate load' : 'Low load');
            setText('sleepNote', sleepHours ? sleepHours.toFixed(1) + 'h last sleep' : 'Log sleep to score');
            setText('bodyBatteryNote', battery >= 75 ? 'Strong energy' : battery >= 50 ? 'Manage pace' : 'Recharge needed');
            setText('readinessSummary', score >= 80 ? 'Vitals look stable. This is a good window for activity or focused work.' : score >= 60 ? 'Mixed signals. Keep an eye on sleep, air quality and heart rate trends.' : 'Recovery looks low. Consider rest, hydration and a lighter day.');
            setRingScore('readinessRing', score);
        }

        window.switchTab = function (tabName) {
            if (tabName === 'profile') {
                window.openSettingsModal();
                return;
            }
            state.currentTab = tabName;
            
            document.querySelectorAll('.dock-btn').forEach(b => {
                b.classList.remove('active', 'neumorphic-inset', 'text-primary');
                b.classList.add('text-outline');
            });
            const dockBtn = document.getElementById(`dock-${tabName}`);
            if (dockBtn) {
                dockBtn.classList.add('active', 'neumorphic-inset', 'text-primary');
                dockBtn.classList.remove('text-outline');
            }
            
            document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
            const tabEl = document.getElementById(`tab-${tabName}`);
            if (tabEl) tabEl.classList.add('active');
            applyTabOrientationMode(tabName);
        };

        // REMINDERS
        window.selectReminderType = function (type, element) {
            document.getElementById('remType').value = type;
            if (element && element.parentNode) {
                element.parentNode.querySelectorAll('button').forEach(btn => {
                    btn.className = "flex-1 py-1 rounded bg-white/5 border border-white/10 text-xs font-semibold text-outline transition-all";
                });
            }
            if (element) {
                element.className = "flex-1 py-1 rounded bg-primary/25 border border-primary text-xs font-bold text-primary transition-all";
            }
            
            const presets = document.getElementById('vitalsPresets');
            const detailInput = document.getElementById('remDetail');
            if (presets) {
                if (type === 'vitals') {
                    presets.classList.remove('hidden');
                    detailInput.placeholder = "Select vital check preset below or enter custom details...";
                } else {
                    presets.classList.add('hidden');
                    detailInput.placeholder = "Take blood pressure pill, stretch...";
                }
            }
        }
        window.setRemDetail = function (text) {
            document.getElementById('remDetail').value = text;
        }
        window.addReminder = function () {
            const time = document.getElementById('remTime').value;
            const type = document.getElementById('remType').value;
            const detail = document.getElementById('remDetail').value;
            const recurring = document.getElementById('remRecurring') ? document.getElementById('remRecurring').checked : false;
            if (!time || !detail) return alert('Enter time and details');
            state.reminders.push({ time, type, detail, recurring, status: 'pending' });
            renderReminders();
            saveReminders();
        }
        function renderReminders() {
            const list = document.getElementById('reminderList');
            list.innerHTML = '';

            if (state.reminders.length === 0) {
                list.innerHTML = '<div style="text-align: center; padding: 40px; color: var(--text-muted); font-size: 0.9em; opacity: 0.7;">No reminders set.<br>Add one above!</div>';
                return;
            }

            state.reminders.forEach((r, idx) => {
                const li = document.createElement('li');
                li.style.padding = '16px';
                li.style.marginBottom = '10px';
                li.style.borderRadius = 'var(--radius-md)';
                li.style.background = 'rgba(255, 255, 255, 0.03)';
                li.style.border = '1px solid var(--card-border)';
                li.style.display = 'flex';
                li.style.alignItems = 'center';
                li.style.gap = '15px';
                li.style.backdropFilter = 'blur(5px)';
                li.style.transition = 'transform 0.2s';

                // Premium SVG Icons
                const iconSvgs = {
                    medication: '<svg viewBox="0 0 24 24" style="width:28px;height:28px;fill:none;stroke:var(--primary-color);stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round"><path d="M10.5 20.5l10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z"/><path d="m8.5 8.5 7 7"/></svg>',
                    exercise: '<svg viewBox="0 0 24 24" style="width:28px;height:28px;fill:none;stroke:var(--env-color);stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline></svg>',
                    general: '<svg viewBox="0 0 24 24" style="width:28px;height:28px;fill:none;stroke:var(--text-muted);stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round"><path d="M8 2v4"/><path d="M16 2v4"/><path d="M3 10h18"/><path d="M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/><path d="M10 16h4"/><path d="M12 14v4"/></svg>'
                };

                li.innerHTML = `
                    <div style="background:rgba(255,255,255,0.05); padding:8px; border-radius:12px; display:flex; align-items:center; justify-content:center;">
                        ${iconSvgs[r.type] || iconSvgs.general}
                    </div>
                    <div style="flex: 1;">
                        <div style="font-weight: 700; font-size: 1.15em; color: var(--text-main); margin-bottom: 2px;">${escapeHTML(r.time)}</div>
                        <div style="color: var(--text-muted); font-size: 0.9em; font-weight: 500;">${escapeHTML(r.detail)}</div>
                    </div>
                    <button aria-label="Delete reminder" onclick="deleteReminder(${idx})" style="background: rgba(255, 45, 85, 0.1); color: var(--heart-color); border: 1px solid rgba(255, 45, 85, 0.2); padding: 8px 12px; border-radius: var(--radius-sm); cursor: pointer; font-size: 0.85em; font-weight: 700; display:flex; align-items:center;">
                        <svg viewBox="0 0 24 24" style="width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round"><path d="M18 6 6 18"></path><path d="m6 6 12 12"></path></svg>
                    </button>
                `;
                list.appendChild(li);
            });
        }

        window.deleteReminder = function (index) {
            state.reminders.splice(index, 1);
            renderReminders();
            saveReminders();
        }
        function saveReminders() {
            if (window.fbDB) {
                fbSet(fbRef(fbDB, 'reminders'), state.reminders)
                    .catch(err => console.error('[Firebase] Reminder save error:', err));
            }
            localStorage.setItem('ellaReminders', JSON.stringify(state.reminders));
        }
        // Load Reminders from localStorage (MQTT doesn't persist history)
        const cachedReminders = localStorage.getItem('ellaReminders');
        if (cachedReminders) { state.reminders = JSON.parse(cachedReminders); renderReminders(); }
        // Listen for reminders from ESP32 via MQTT
        mqttHandlers['ella/reminders'] = mqttHandlers['ella/reminders'] || [];
        mqttHandlers['ella/reminders'].push((data) => {
            if (Array.isArray(data)) {
                state.reminders = data;
                renderReminders();
                localStorage.setItem('ellaReminders', JSON.stringify(data));
            }
        });

        // PREMIUM CHARTS
        let hrChart, spo2Chart, btChart, etChart, humChart, aqiChart, acuityChart;

        // Common Gradient Helper
        function getGradient(ctx, colorStart, colorEnd) {
            const gradient = ctx.createLinearGradient(0, 0, 0, 300);
            gradient.addColorStop(0, colorStart);
            gradient.addColorStop(1, colorEnd);
            return gradient;
        }

        // Custom chart plugin: glow shadow on the line
        const glowPlugin = {
            id: 'glowLine',
            beforeDatasetsDraw(chart, args, opts) {
                const ctx = chart.ctx;
                ctx.save();
                ctx.shadowColor = opts.color || 'rgba(26,140,255,0.6)';
                ctx.shadowBlur = opts.blur || 14;
            },
            afterDatasetsDraw(chart) {
                chart.ctx.restore();
            }
        };

        // Custom plugin: draw a horizontal reference band
        const refBandPlugin = {
            id: 'refBand',
            beforeDatasetsDraw(chart, args, opts) {
                if (!opts || !opts.min) return;
                const { ctx, chartArea: { left, right }, scales: { y } } = chart;
                if (!y) return;
                const yMin = y.getPixelForValue(opts.min);
                const yMax = y.getPixelForValue(opts.max);
                ctx.save();
                ctx.fillStyle = opts.color || 'rgba(52,199,89,0.06)';
                ctx.fillRect(left, yMax, right - left, yMin - yMax);
                ctx.restore();
            }
        };

        Chart.register(glowPlugin, refBandPlugin);

        const commonOptions = {
            responsive: true,
            maintainAspectRatio: false,
            animation: {
                duration: 900,
                easing: 'easeInOutQuart'
            },
            plugins: {
                legend: { display: false },
                tooltip: {
                    enabled: true,
                    backgroundColor: 'rgba(10, 15, 30, 0.92)',
                    titleColor: 'rgba(255,255,255,0.6)',
                    bodyColor: '#ffffff',
                    titleFont: { family: 'Inter, Rajdhani, sans-serif', size: 11, weight: '600' },
                    bodyFont: { family: 'Inter, Rajdhani, sans-serif', size: 15, weight: '800' },
                    padding: { top: 10, right: 14, bottom: 10, left: 14 },
                    cornerRadius: 12,
                    displayColors: false,
                    borderColor: 'rgba(255,255,255,0.08)',
                    borderWidth: 1,
                    callbacks: {
                        title: (items) => {
                            const d = new Date(items[0].parsed.x);
                            return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                        }
                    }
                },
                glowLine: { color: 'rgba(26,140,255,0.5)', blur: 12 }
            },
            scales: {
                x: {
                    type: 'time',
                    time: { unit: 'minute', displayFormats: { minute: 'HH:mm' } },
                    grid: { display: false },
                    border: { display: false },
                    ticks: {
                        color: 'rgba(148,163,184,0.65)',
                        font: { family: 'Inter, sans-serif', size: 10, weight: '500' },
                        maxTicksLimit: 5,
                        maxRotation: 0
                    }
                },
                y: {
                    grid: {
                        color: 'rgba(148,163,184,0.07)',
                        borderDash: [4, 4]
                    },
                    ticks: {
                        color: 'rgba(148,163,184,0.65)',
                        font: { family: 'Inter, sans-serif', size: 10, weight: '500' },
                        maxTicksLimit: 5,
                        padding: 6
                    },
                    border: { display: false }
                }
            },
            elements: {
                point: {
                    radius: 0,
                    hoverRadius: 7,
                    hoverBackgroundColor: '#fff',
                    hoverBorderWidth: 3,
                    hoverBorderColor: 'inherit'
                },
                line: { tension: 0.45, borderWidth: 2.5, capBezierPoints: true }
            },
            interaction: {
                mode: 'nearest',
                intersect: false,
                axis: 'x'
            }
        };

        function makeChartOpts(overrides, glowColor, refBand) {
            return {
                ...commonOptions,
                plugins: {
                    ...commonOptions.plugins,
                    glowLine: { color: glowColor, blur: 18 },
                    refBand: refBand || false
                },
                scales: {
                    ...commonOptions.scales,
                    y: { ...commonOptions.scales.y, ...overrides }
                }
            };
        }

        function initCharts() {
            // ── 1. Heart Rate (Crimson red) — normal 60-100 BPM band ──
            const hrCtx = document.getElementById('hrChartCanvas').getContext('2d');
            const hrGrad = getGradient(hrCtx, 'rgba(255,45,85,0.35)', 'rgba(255,45,85,0.0)');
            hrChart = new Chart(hrCtx, {
                type: 'line',
                data: { datasets: [{ label: 'BPM', data: [], borderColor: '#FF2D55', backgroundColor: hrGrad, fill: true }] },
                options: makeChartOpts(
                    { min: 40, max: 160,
                      ticks: { ...commonOptions.scales.y.ticks, callback: v => v + ' bpm' } },
                    'rgba(255,45,85,0.55)',
                    { min: 60, max: 100, color: 'rgba(255,45,85,0.07)' }
                )
            });

            // ── 2. SpO2 (Electric blue) — normal 95-100% band ──
            const spo2Ctx = document.getElementById('spo2ChartCanvas').getContext('2d');
            const spo2Grad = getGradient(spo2Ctx, 'rgba(26,140,255,0.35)', 'rgba(26,140,255,0.0)');
            spo2Chart = new Chart(spo2Ctx, {
                type: 'line',
                data: { datasets: [{ label: '%', data: [], borderColor: '#1A8CFF', backgroundColor: spo2Grad, fill: true }] },
                options: makeChartOpts(
                    { min: 80, max: 100,
                      ticks: { ...commonOptions.scales.y.ticks, callback: v => v + '%' } },
                    'rgba(26,140,255,0.55)',
                    { min: 95, max: 100, color: 'rgba(52,199,89,0.07)' }
                )
            });

            // ── 3. Body Temp (Violet) — normal 36.1–37.2°C band ──
            const btCtx = document.getElementById('btChartCanvas').getContext('2d');
            const btGrad = getGradient(btCtx, 'rgba(175,82,222,0.35)', 'rgba(175,82,222,0.0)');
            btChart = new Chart(btCtx, {
                type: 'line',
                data: { datasets: [{ label: '°C', data: [], borderColor: '#AF52DE', backgroundColor: btGrad, fill: true }] },
                options: makeChartOpts(
                    { min: 34, max: 41,
                      ticks: { ...commonOptions.scales.y.ticks, callback: v => v + '°' } },
                    'rgba(175,82,222,0.55)',
                    { min: 36.1, max: 37.2, color: 'rgba(52,199,89,0.07)' }
                )
            });

            // ── 4. Room Temp (Cyan) ──
            const etCtx = document.getElementById('etChartCanvas').getContext('2d');
            const etGrad = getGradient(etCtx, 'rgba(90,200,250,0.35)', 'rgba(90,200,250,0.0)');
            etChart = new Chart(etCtx, {
                type: 'line',
                data: { datasets: [{ label: '°C', data: [], borderColor: '#5AC8FA', backgroundColor: etGrad, fill: true }] },
                options: makeChartOpts(
                    { min: 10, max: 40,
                      ticks: { ...commonOptions.scales.y.ticks, callback: v => v + '°C' } },
                    'rgba(90,200,250,0.55)',
                    { min: 18, max: 26, color: 'rgba(90,200,250,0.06)' }
                )
            });

            // ── 5. Humidity (Teal-green) — comfort 40-60% band ──
            const humCtx = document.getElementById('humChartCanvas').getContext('2d');
            const humGrad = getGradient(humCtx, 'rgba(52,199,89,0.35)', 'rgba(52,199,89,0.0)');
            humChart = new Chart(humCtx, {
                type: 'line',
                data: { datasets: [{ label: '%', data: [], borderColor: '#34C759', backgroundColor: humGrad, fill: true }] },
                options: makeChartOpts(
                    { min: 0, max: 100,
                      ticks: { ...commonOptions.scales.y.ticks, callback: v => v + '%' } },
                    'rgba(52,199,89,0.55)',
                    { min: 40, max: 60, color: 'rgba(52,199,89,0.07)' }
                )
            });

            // ── 6. Air Quality Index (Amber-purple) — good ≤ 1 band ──
            const aqiCtx = document.getElementById('aqiChartCanvas').getContext('2d');
            const aqiGrad = getGradient(aqiCtx, 'rgba(255,159,10,0.35)', 'rgba(255,159,10,0.0)');
            aqiChart = new Chart(aqiCtx, {
                type: 'line',
                data: { datasets: [{ label: 'AQI', data: [], borderColor: '#FF9F0A', backgroundColor: aqiGrad, fill: true }] },
                options: makeChartOpts(
                    { min: 0, max: 5,
                      ticks: { ...commonOptions.scales.y.ticks, stepSize: 1, callback: v => ['Good','Mod','USG','Unhl','Very','Haz'][v] || v } },
                    'rgba(255,159,10,0.55)',
                    { min: 0, max: 1, color: 'rgba(52,199,89,0.07)' }
                )
            });

            // ── 7. Cognitive Acuity Index (Emerald green) — normal 80-100 band ──
            const acuityCtx = document.getElementById('acuityChartCanvas').getContext('2d');
            const acuityGrad = getGradient(acuityCtx, 'rgba(46,204,113,0.35)', 'rgba(46,204,113,0.0)');
            acuityChart = new Chart(acuityCtx, {
                type: 'line',
                data: { datasets: [{ label: 'Acuity Index', data: [], borderColor: '#2ECC71', backgroundColor: acuityGrad, fill: true }] },
                options: makeChartOpts(
                    { min: 40, max: 100,
                      ticks: { ...commonOptions.scales.y.ticks, callback: v => v + ' pts' } },
                    'rgba(46,204,113,0.55)',
                    { min: 80, max: 100, color: 'rgba(46,204,113,0.07)' }
                )
            });
        }
        initCharts();

        // ALERT MONITORING
        const alertCooldowns = { temp: 0, hr: 0, spo2: 0, aqi: 0 };
        const COOLDOWN_TIME = 5 * 60 * 1000; // 5 minutes

        function checkAlerts(data) {
            if (!data) return;
            const now = Date.now();
            let alertMsg = "";

            const tempHighThresh = parseFloat(localAlertThresholds.tempHigh) || 38.0;
            const hrHighThresh   = parseFloat(localAlertThresholds.hrHigh) || 105;
            const hrLowThresh    = parseFloat(localAlertThresholds.hrLow) || 50;
            const spo2LowThresh  = parseFloat(localAlertThresholds.spo2Low) || 94;
            const aqiPoorThresh  = parseInt(localAlertThresholds.aqiPoor) || 4;

            // Fever Alert
            if (data.bodyTemp > tempHighThresh && (now - alertCooldowns.temp > COOLDOWN_TIME)) {
                alertMsg = "Warning: E.L.L.A detected a fever. Your body temperature is " + Number(data.bodyTemp).toFixed(1) + " degrees. Please rest.";
                alertCooldowns.temp = now;
            }
            // High HR
            else if (data.heartRate > hrHighThresh && (now - alertCooldowns.hr > COOLDOWN_TIME)) {
                alertMsg = "Alert: Your heart rate is high at " + data.heartRate + " beats per minute. Please try to relax.";
                alertCooldowns.hr = now;
            }
            // Low HR
            else if (data.heartRate > 0 && data.heartRate < hrLowThresh && (now - alertCooldowns.hr > COOLDOWN_TIME)) {
                alertMsg = "Alert: Your heart rate is low at " + data.heartRate + " beats per minute. Please seek rest or medical attention if needed.";
                alertCooldowns.hr = now;
            }
            // Low SpO2 - ignore 0/errors
            else if (data.spo2 > 70 && data.spo2 < spo2LowThresh && (now - alertCooldowns.spo2 > COOLDOWN_TIME)) {
                alertMsg = "Attention: Your oxygen saturation is slightly low at " + data.spo2 + " percent. Take a few deep breaths.";
                alertCooldowns.spo2 = now;
            }
            // Bad AQI
            else if (data.aqi >= aqiPoorThresh && (now - alertCooldowns.aqi > COOLDOWN_TIME)) {
                alertMsg = "Notice: The air quality index is " + data.aqi + " (poor). Please ensure the room is well ventilated.";
                alertCooldowns.aqi = now;
            }

            if (alertMsg) {
                const lastMsg = localStorage.getItem('lastAlertMsg');
                const lastTime = parseInt(localStorage.getItem('lastAlertTime') || '0');
                if (lastMsg !== alertMsg || (Date.now() - lastTime > 10000)) {
                    localStorage.setItem('lastAlertMsg', alertMsg);
                    localStorage.setItem('lastAlertTime', Date.now());
                    sendCommand('speak', alertMsg);
                    if (typeof addChatBubble === 'function') addChatBubble('assistant', "[SYSTEM ALERT] " + alertMsg);
                }
            }
        }

        // HELPER: Update Dashboard (Text & Charts)
        function updateDashboard(data) {
            if (!data) return;

            // Remove skeleton loaders once live data is received!
            document.querySelectorAll('.skeleton').forEach(el => el.classList.remove('skeleton'));

            // 1. Text Values (Existing)
            if (elements.hrVal) elements.hrVal.textContent = data.heartRate != null ? Math.round(data.heartRate) : '--';
            if (elements.spo2Val) elements.spo2Val.textContent = data.spo2 != null ? Math.round(data.spo2) : '--';
            if (elements.bodyTempVal) {
                elements.bodyTempVal.textContent = data.bodyTemp != null ? Number(data.bodyTemp).toFixed(1) : '--';
                // Dynamically update body temperature circular ring progress
                const tempRing = document.getElementById('bodyTempRing');
                if (tempRing && data.bodyTemp != null) {
                    const circ = 163;
                    const val = Number(data.bodyTemp);
                    const percent = Math.max(10, Math.min(100, ((val - 35) / 7) * 90 + 10)); // Map 35-42°C to 10%-100%
                    tempRing.style.strokeDashoffset = String(circ - (circ * percent / 100));
                }
            }
            if (elements.envTempVal) elements.envTempVal.textContent = data.temperature != null ? Number(data.temperature).toFixed(1) : '--';
            if (elements.humidityVal) elements.humidityVal.textContent = data.humidity != null ? Math.round(data.humidity) : '--';
            if (elements.aqiVal) elements.aqiVal.textContent = data.aqi ?? '--';
            if (elements.eco2Val) elements.eco2Val.textContent = data.eco2 ?? '--';
            if (elements.tvocVal) elements.tvocVal.textContent = data.tvoc ?? '--';

            if (elements.lastUpdate && data.timestamp) {
                elements.lastUpdate.textContent = new Date(data.timestamp).toLocaleTimeString();
            }

            // 2. Chart Header Values (New)
            if (document.getElementById('hrCurrent')) document.getElementById('hrCurrent').textContent = (data.heartRate != null ? Math.round(data.heartRate) : '--') + ' BPM';
            if (document.getElementById('spo2Current')) document.getElementById('spo2Current').textContent = (data.spo2 != null ? Math.round(data.spo2) : '--') + '%';
            if (document.getElementById('btCurrent')) document.getElementById('btCurrent').textContent = (data.bodyTemp != null ? Number(data.bodyTemp).toFixed(1) : '--') + '°C';
            if (document.getElementById('etCurrent')) document.getElementById('etCurrent').textContent = (data.temperature != null ? Number(data.temperature).toFixed(1) : '--') + '°C';
            if (document.getElementById('humCurrent')) document.getElementById('humCurrent').textContent = (data.humidity != null ? Math.round(data.humidity) : '--') + '%';
            if (document.getElementById('aqiCurrent')) document.getElementById('aqiCurrent').textContent = (data.aqi ?? '--');

            // 3. Update Charts
            const time = data.timestamp || Date.now();
            const MAX_POINTS = 1000; // Increased from 50 to allow historical context

            function pushData(chart, val) {
                if (!chart || val === undefined) return;
                chart.data.datasets[0].data.push({ x: time, y: val });
                if (chart.data.datasets[0].data.length > MAX_POINTS) {
                    chart.data.datasets[0].data.shift();
                }
                chart.update('none');
            }

            pushData(hrChart, data.heartRate);
            pushData(spo2Chart, data.spo2);
            pushData(btChart, data.bodyTemp);
            pushData(etChart, data.temperature);
            pushData(humChart, data.humidity);
            pushData(aqiChart, data.aqi);

            // Trigger alerts if outside healthy range
            checkAlerts(data);
        }

        let readingsFilterText = '';
        window.filterHistoryLog = function (text) {
            readingsFilterText = (text || '').trim().toLowerCase();
            window.renderReadingsLog();
        };

        window.renderReadingsLog = function () {
            const list = document.getElementById('logList');
            if (!list) return;
            if (!localReadings || localReadings.length === 0) {
                list.innerHTML = '<div style="text-align: center; padding: 30px; color: var(--text-muted);">No readings yet.</div>';
                return;
            }
            
            // Filter readings based on search text if any
            let filtered = [...localReadings];
            if (readingsFilterText) {
                filtered = filtered.filter(r => {
                    const timeStr = r.timestamp ? new Date(r.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }).toLowerCase() : '';
                    const hrStr = String(r.heartRate || '');
                    const spo2Str = String(r.spo2 || '');
                    const btStr = String(r.bodyTemp || '');
                    const aqiStr = String(r.aqi || '');
                    return timeStr.includes(readingsFilterText) ||
                           hrStr.includes(readingsFilterText) ||
                           spo2Str.includes(readingsFilterText) ||
                           btStr.includes(readingsFilterText) ||
                           aqiStr.includes(readingsFilterText);
                });
            }
            
            if (filtered.length === 0) {
                list.innerHTML = '<div style="text-align: center; padding: 30px; color: var(--text-muted);">No matching readings found.</div>';
                return;
            }

            // Reverse list to show newest first, slice to last 50 entries
            const sorted = [...filtered].reverse().slice(0, 50);
            
            let html = `
                <table style="width: 100%; border-collapse: collapse; text-align: left; font-size: 0.85em; color: var(--text-main);">
                    <thead>
                        <tr style="border-bottom: 2px solid var(--card-border); color: var(--text-muted); font-weight: 600;">
                            <th style="padding: 10px 8px;">Time</th>
                            <th style="padding: 10px 8px;">HR (BPM)</th>
                            <th style="padding: 10px 8px;">SpO2 (%)</th>
                            <th style="padding: 10px 8px;">Temp (°C)</th>
                            <th style="padding: 10px 8px;">AQI</th>
                        </tr>
                    </thead>
                    <tbody>
            `;

            sorted.forEach(r => {
                const timeStr = r.timestamp ? new Date(r.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '--';
                
                // HR color coding
                let hrColor = 'var(--text-main)';
                if (r.heartRate) {
                    if (r.heartRate < 60 || r.heartRate > 100) hrColor = '#FF3B30';
                    else hrColor = '#34C759';
                }
                
                // SpO2 color coding
                let spo2Color = 'var(--text-main)';
                if (r.spo2) {
                    if (r.spo2 < 95) spo2Color = '#FFCC00';
                    if (r.spo2 < 90) spo2Color = '#FF3B30';
                    else spo2Color = '#34C759';
                }

                // Temp color coding
                let tempColor = 'var(--text-main)';
                if (r.bodyTemp) {
                    if (r.bodyTemp > 37.5) tempColor = '#FF3B30';
                    else if (r.bodyTemp < 36.0) tempColor = '#5AC8FA';
                    else tempColor = '#34C759';
                }

                const hrVal = r.heartRate != null ? r.heartRate : '--';
                const spo2Val = r.spo2 != null ? r.spo2 + '%' : '--';
                const tempVal = r.bodyTemp != null ? Number(r.bodyTemp).toFixed(1) : '--';
                const aqiVal = r.aqi != null ? r.aqi : '--';

                html += `
                    <tr style="border-bottom: 1px solid rgba(255,255,255,0.03); transition: background 0.2s;">
                        <td style="padding: 10px 8px; color: var(--text-muted); font-family: monospace;">${timeStr}</td>
                        <td style="padding: 10px 8px; font-weight: bold; color: ${hrColor}; font-family: monospace;">${hrVal}</td>
                        <td style="padding: 10px 8px; font-weight: bold; color: ${spo2Color}; font-family: monospace;">${spo2Val}</td>
                        <td style="padding: 10px 8px; font-weight: bold; color: ${tempColor}; font-family: monospace;">${tempVal}</td>
                        <td style="padding: 10px 8px; color: var(--text-muted); font-family: monospace;">${aqiVal}</td>
                    </tr>
                `;
            });

            html += `
                    </tbody>
                </table>
            `;
            
            list.innerHTML = html;
        };

        function handleVitalsUpdate(data) {
            if (!data) return;
            if (!data.timestamp) data.timestamp = Date.now();
            if (data.timestamp < 1000000000000) data.timestamp *= 1000;
            lastVitalsMessageAt = Date.now();
            if (document.visibilityState !== 'visible') {
                pendingVisibilityReload = true;
            }
            latestReadings = { ...latestReadings, ...data };
            const mergedData = latestReadings;
            localReadings.push({ ...mergedData });
            if (localReadings.length > MAX_LOCAL_READINGS) localReadings.shift();
            localStorage.setItem('ellaReadings', JSON.stringify(localReadings));
            localStorage.setItem('ellaLatestReading', JSON.stringify(mergedData));
            
            // Simultaneously store vitals history to Firebase RTDB for cloud telemetry
            if (window.fbDB) {
                pushFirebasePath('healthLog/vitals', mergedData).catch(() => {});
            }
            
            requestAnimationFrame(() => updateDashboard(mergedData));
            updateHealthScore(mergedData);
            if (window.renderReadingsLog) window.renderReadingsLog();
        }

        // DATA LISTENER — live updates via Firebase, MQTT fallback
        mqttHandlers['ella/vitals'] = mqttHandlers['ella/vitals'] || [];
        mqttHandlers['ella/vitals'].push(handleVitalsUpdate);

        // HISTORICAL DATA — replay from local buffer on page init
        (function loadHistoricalData() {
            const cachedLatest = localStorage.getItem('ellaLatestReading');
            if (cachedLatest) {
                try {
                    latestReadings = JSON.parse(cachedLatest) || {};
                    updateDashboard(latestReadings);
                    updateHealthScore(latestReadings);
                } catch (e) {
                    console.warn('[Dashboard] Latest reading cache failed:', e);
                }
            }
            const cachedReadings = localStorage.getItem('ellaReadings');
            if (cachedReadings) {
                try {
                    const readings = JSON.parse(cachedReadings);
                    localReadings = readings;
                } catch (e) {
                    console.warn('[Charts] Cache load failed:', e);
                }
            }

            // Render readings log from cached readings
            if (window.renderReadingsLog) window.renderReadingsLog();

            // Render sleep chart from cached sleep logs
            if (window.updateSleepChart) window.updateSleepChart();

            // Render mood timeline from cached mood records
            if (window.updateMoodTimeline) window.updateMoodTimeline();

            // Cognitive Acuity Chart Rebuilder
            window.rebuildAcuityChart = function(logs) {
                if (!acuityChart) return;
                acuityChart.data.datasets[0].data = [];
                
                const trendRange = localStorage.getItem('ellaTrendRange') || 'today';
                let cutoff = 0;
                const now = Date.now();
                if (trendRange === 'today') {
                    cutoff = now - 24 * 60 * 60 * 1000;
                } else if (trendRange === 'week') {
                    cutoff = now - 7 * 24 * 60 * 60 * 1000;
                } else if (trendRange === 'month') {
                    cutoff = now - 30 * 24 * 60 * 60 * 1000;
                } else if (trendRange === 'six') {
                    cutoff = now - 180 * 24 * 60 * 60 * 1000;
                }
                
                const filteredLogs = (logs || []).filter(d => (d.timestamp || 0) >= cutoff);
                
                filteredLogs.forEach((d) => {
                    const t = d.timestamp || Date.now();
                    acuityChart.data.datasets[0].data.push({ x: t, y: d.score });
                });
                
                acuityChart.update('none');
                
                // Update Current Acuity display
                if (filteredLogs.length > 0) {
                    const latest = filteredLogs[filteredLogs.length - 1];
                    document.getElementById('acuityCurrent').innerText = latest.score;
                    const badge = document.getElementById('acuityTrendBadge');
                    if (badge) {
                        badge.innerText = latest.score >= 80 ? 'Optimal' : latest.score >= 60 ? 'Moderate' : 'Low Recovery';
                        badge.style.background = latest.score >= 80 ? 'rgba(46,204,113,0.2)' : latest.score >= 60 ? 'rgba(255,159,10,0.2)' : 'rgba(255,45,85,0.2)';
                        badge.style.color = latest.score >= 80 ? '#2ECC71' : latest.score >= 60 ? '#FF9F0A' : '#FF2D55';
                    }
                } else {
                    document.getElementById('acuityCurrent').innerText = '--';
                    const badge = document.getElementById('acuityTrendBadge');
                    if (badge) {
                        badge.innerText = 'No Data';
                        badge.style.background = 'rgba(255,255,255,0.05)';
                        badge.style.color = 'var(--text-muted)';
                    }
                }
            };

            // Dynamic Chart Rebuilder with Trend Range Filter
            window.rebuildCharts = function() {
                // Clear and rebuild line charts
                [hrChart, spo2Chart, btChart, etChart, humChart, aqiChart].forEach(c => {
                    if (c) c.data.datasets[0].data = [];
                });

                const trendRange = localStorage.getItem('ellaTrendRange') || 'today';
                let cutoff = 0;
                const now = Date.now();
                if (trendRange === 'today') {
                    cutoff = now - 24 * 60 * 60 * 1000;
                } else if (trendRange === 'week') {
                    cutoff = now - 7 * 24 * 60 * 60 * 1000;
                } else if (trendRange === 'month') {
                    cutoff = now - 30 * 24 * 60 * 60 * 1000;
                } else if (trendRange === 'six') {
                    cutoff = now - 180 * 24 * 60 * 60 * 1000;
                }

                const filteredLogs = localReadings.filter(d => (d.timestamp || 0) >= cutoff);
                
                filteredLogs.forEach((d) => {
                    const t = d.timestamp || Date.now();
                    function pushHist(chart, val) {
                        if (!chart || val === undefined || val === null) return;
                        chart.data.datasets[0].data.push({ x: t, y: val });
                    }
                    pushHist(hrChart, d.heartRate);
                    pushHist(spo2Chart, d.spo2);
                    pushHist(btChart, d.bodyTemp);
                    pushHist(etChart, d.temperature);
                    pushHist(humChart, d.humidity);
                    pushHist(aqiChart, d.aqi);
                });
                
                [hrChart, spo2Chart, btChart, etChart, humChart, aqiChart]
                    .forEach(c => c && c.update('none'));
            };

            // Rebuild charts from cache on startup
            window.rebuildCharts();
            const cachedAcuity = localStorage.getItem('ellaAcuityLogs');
            if (cachedAcuity && window.rebuildAcuityChart) {
                window.rebuildAcuityChart(JSON.parse(cachedAcuity));
            }

            // Sync all logs and profiles from Firebase RTDB in real-time
            if (window.fbDB && window.fbRef && window.fbOnValue) {
                // 1. Sync Sleep logs
                fbOnValue(fbRef(fbDB, 'sleepLog'), (snap) => {
                    if (snap.exists()) {
                        const sleepLogs = snap.val() || {};
                        Object.keys(localSleepLog).forEach(key => delete localSleepLog[key]);
                        Object.assign(localSleepLog, sleepLogs);
                        localStorage.setItem('ellaSleepLog', JSON.stringify(localSleepLog));
                        if (window.updateSleepChart) window.updateSleepChart();
                    }
                });

                // 2. Sync Mood History
                fbOnValue(fbRef(fbDB, 'moodHistory'), (snap) => {
                    if (snap.exists()) {
                        const historyObj = snap.val() || {};
                        const history = Object.values(historyObj).sort((a, b) => b.timestamp - a.timestamp);
                        localMoodHistory.length = 0;
                        localMoodHistory.push(...history);
                        localStorage.setItem('ellaMoodHistory', JSON.stringify(localMoodHistory));
                        if (window.updateMoodTimeline) window.updateMoodTimeline();
                    }
                });

                // 3. Sync Vitals History
                fbOnValue(fbRef(fbDB, 'healthLog/vitals'), (snap) => {
                    if (snap.exists()) {
                        const logsObj = snap.val() || {};
                        const logs = Object.values(logsObj);
                        localReadings.length = 0;
                        localReadings.push(...logs);
                        localStorage.setItem('ellaReadings', JSON.stringify(localReadings));
                        
                        if (window.rebuildCharts) window.rebuildCharts();
                        if (window.renderReadingsLog) window.renderReadingsLog();
                    }
                });

                // 3c. Sync Cognitive Acuity History
                fbOnValue(fbRef(fbDB, 'stats/acuity'), (snap) => {
                    if (snap.exists()) {
                        const acuityObj = snap.val() || {};
                        const acuityLogs = Object.values(acuityObj).sort((a, b) => a.timestamp - b.timestamp);
                        localStorage.setItem('ellaAcuityLogs', JSON.stringify(acuityLogs));
                        if (window.rebuildAcuityChart) window.rebuildAcuityChart(acuityLogs);
                    }
                });

                // 3b. Sync Latest Sensor Vitals (Prevent startup null states)
                fbOnValue(fbRef(fbDB, 'status/vitals'), (snap) => {
                    if (snap.exists()) {
                        const vitalsData = snap.val() || {};
                        // Only load from Firebase if we haven't received a more recent live MQTT update in the last 10 seconds
                        if (Date.now() - lastVitalsMessageAt > 10000) {
                            latestReadings = { ...latestReadings, ...vitalsData };
                            localStorage.setItem('ellaLatestReading', JSON.stringify(latestReadings));
                            updateDashboard(latestReadings);
                            updateHealthScore(latestReadings);
                        }
                    }
                });

                // 4. Sync Smart Reminders
                fbOnValue(fbRef(fbDB, 'reminders'), (snap) => {
                    if (snap.exists()) {
                        state.reminders = snap.val() || [];
                        renderReminders();
                        localStorage.setItem('ellaReminders', JSON.stringify(state.reminders));
                    }
                });

                // 5. Sync User Profile
                fbOnValue(fbRef(fbDB, 'profile'), (snap) => {
                    if (snap.exists()) {
                        const p = snap.val() || {};
                        localStorage.setItem('ellaUserProfile', JSON.stringify(p));
                        loadProfile();
                    }
                });

                // 6. Sync Alert Thresholds
                fbOnValue(fbRef(fbDB, 'settings/alertThresholds'), (snap) => {
                    if (snap.exists()) {
                        const t = snap.val() || {};
                        handleThresholdUpdate(t);
                    }
                });
            }
        })();

        // STOP AUDIO BUTTON LOGIC
        window.stopAudio = function () {
            sendCommand('stopAudio', true);
            alert('⏹ Stop command sent!');
        };

        // EMERGENCY BUTTON LOGIC & MEDICAL ID
        // Emergency rate-limit: max 1 alert per 30 seconds
        let lastEmergencyTime = 0;
        window.triggerEmergency = function () {
            const now = Date.now();
            if (now - lastEmergencyTime < 30000) {
                const remaining = Math.ceil((30000 - (now - lastEmergencyTime)) / 1000);
                alert('Please wait ' + remaining + 's before sending another alert.');
                return;
            }
            let msg = "ACTIVATE EMERGENCY ALERT?\n\nThis will send a distress message to the configured Telegram contact.";
            const cached = localStorage.getItem('ellaMedicalProfile');
            if (cached) {
                const p = JSON.parse(cached);
                if (p.name) msg += `\n\nAlerting: ${p.name} (${p.phone})`;
                if (p.allergies || p.bloodType) msg += `\nIncluding Medical ID: Blood ${p.bloodType}, Allergies: ${p.allergies}`;
            }
            if (confirm(msg)) {
                lastEmergencyTime = now;
                if (cached) {
                    setFirebasePath('profile/medicalId', JSON.parse(cached));
                }
                sendCommand('emergency', true).then(() => {
                    alert("Emergency Alert Sent!");
                    setTimeout(() => {
                        sendCommand('emergency', false);
                    }, 5000);
                }).catch(e => {
                    alert('Error: ' + e.message);
                });
            }
        };

        window.saveMedicalProfile = function () {
            const profile = {
                bloodType: document.getElementById('medBloodType').value,
                allergies: document.getElementById('medAllergies').value,
                name: document.getElementById('emContactName').value,
                phone: document.getElementById('emContactPhone').value
            };
            localStorage.setItem('ellaMedicalProfile', JSON.stringify(profile));
            setFirebasePath('profile/medicalId', profile).then(() => {
                if (typeof showToast === 'function') showToast('Medical Profile Saved', 'success');
                else alert('Medical Profile Saved');
            }).catch(e => {
                if (typeof showToast === 'function') showToast('Error: ' + e.message, 'error');
                else alert('Error: ' + e.message);
            });
        };

        function loadMedicalProfile() {
            const cached = localStorage.getItem('ellaMedicalProfile');
            if (cached) {
                const p = JSON.parse(cached);
                if (p.bloodType && document.getElementById('medBloodType')) document.getElementById('medBloodType').value = p.bloodType;
                if (p.allergies && document.getElementById('medAllergies')) document.getElementById('medAllergies').value = p.allergies;
                if (p.name && document.getElementById('emContactName')) document.getElementById('emContactName').value = p.name;
                if (p.phone && document.getElementById('emContactPhone')) document.getElementById('emContactPhone').value = p.phone;
            }
            // Sync from Firebase on load (v10 modular SDK — database.ref() is v8 and undefined)
            if (window.fbDB && window.fbRef && window.fbOnValue) {
                fbOnValue(fbRef(fbDB, 'profile/medicalId'), (snap) => {
                    if (snap.exists()) {
                        const p = snap.val();
                        localStorage.setItem('ellaMedicalProfile', JSON.stringify(p));
                        if (p.bloodType && document.getElementById('medBloodType')) document.getElementById('medBloodType').value = p.bloodType;
                        if (p.allergies && document.getElementById('medAllergies')) document.getElementById('medAllergies').value = p.allergies;
                        if (p.name && document.getElementById('emContactName')) document.getElementById('emContactName').value = p.name;
                        if (p.phone && document.getElementById('emContactPhone')) document.getElementById('emContactPhone').value = p.phone;
                    }
                });
            }
        }

        // PROFILE & WIFI
        const saveProfileBtn = document.getElementById('saveProfileBtn');
        const deleteProfileBtn = document.getElementById('deleteProfileBtn');

        window.saveCustomApiToken = function() {
            const el = document.getElementById('apiTokenInput');
            if (el) {
                const token = el.value.trim();
                if (token) {
                    localStorage.setItem('ellaApiToken', token);
                    alert("API Access Token Saved! Reloading app to connect...");
                    window.location.reload(true);
                } else {
                    alert("Please enter a valid token.");
                }
            }
        };

        window.forceResetApp = function() {
            if (confirm("This will clear all saved profiles, PWA cache files, and reset the API access token. Continue?")) {
                localStorage.clear();
                caches.keys().then(names => {
                    for (let name of names) caches.delete(name);
                });
                navigator.serviceWorker.getRegistrations().then(registrations => {
                    for (let registration of registrations) {
                        registration.unregister();
                    }
                });
                alert("App reset completely! App will reload from server.");
                setTimeout(() => {
                    window.location.reload(true);
                }, 500);
            }
        };

        function loadProfile() {
            if (document.getElementById('apiTokenInput')) {
                document.getElementById('apiTokenInput').value = getEllaApiToken();
            }
            const cached = localStorage.getItem('ellaUserProfile');
            if (cached) {
                const p = JSON.parse(cached);

                // Populate Inputs
                if (document.getElementById('userName')) document.getElementById('userName').value = p.name || '';
                if (document.getElementById('userAge')) document.getElementById('userAge').value = p.age || '';
                if (document.getElementById('userCondition')) document.getElementById('userCondition').value = p.condition || '';
                if (document.getElementById('userEmergencyContact')) document.getElementById('userEmergencyContact').value = p.emergencyContact || '';
                if (document.getElementById('telegramBotToken')) document.getElementById('telegramBotToken').value = p.telegramBotToken || '';
                if (document.getElementById('telegramChatId')) document.getElementById('telegramChatId').value = p.telegramChatId || '';

                // Update Welcoming Bento Header
                const welcomeHeading = document.getElementById('userNameHeading');
                if (welcomeHeading && p.name) {
                    const firstName = p.name.trim().split(' ')[0];
                    welcomeHeading.textContent = 'Hello, ' + firstName + '!';
                }

                // Update Display Card
                const card = document.getElementById('profileCard');
                const details = document.getElementById('profileDetails');

                if (p.name) {
                    card.style.display = 'block';
                    details.innerHTML = `
                        <div style="margin-bottom:5px;"><strong style="color:var(--text-main);">${p.name}</strong> <span style="opacity:0.6;">(${p.age || 'N/A'} yrs)</span></div>
                        <div style="margin-bottom:5px;">Condition: <strong style="color:var(--text-main);">${p.condition || 'General'}</strong></div>
                        <div style="margin-bottom:5px;">Emergency contact: ${p.emergencyContact || 'No Contact'}</div>
                        <div style="opacity:0.6; font-size:0.9em;">Telegram: ${p.telegramChatId ? 'Configured' : 'Not Set'}</div>
                    `;
                } else {
                    card.style.display = 'none';
                }
            }
        }

        // Initial Load
        loadProfile();
        loadMedicalProfile();
        
        // Dynamically update welcoming date to current date
        const dateEl = document.getElementById('current-date');
        if (dateEl) {
            const options = { month: 'long', day: 'numeric', year: 'numeric' };
            dateEl.textContent = new Date().toLocaleDateString('en-US', options);
        }
        // ALWAYS clear WiFi fields on page load to prevent accidental re-sends
        if (document.getElementById('wifiSSID')) document.getElementById('wifiSSID').value = '';
        if (document.getElementById('wifiPass')) document.getElementById('wifiPass').value = '';

        if (saveProfileBtn) {
            saveProfileBtn.addEventListener('click', () => {
                const profile = {
                    name: document.getElementById('userName') ? document.getElementById('userName').value : '',
                    age: document.getElementById('userAge') ? document.getElementById('userAge').value : '',
                    condition: document.getElementById('userCondition') ? document.getElementById('userCondition').value : '',
                    emergencyContact: document.getElementById('userEmergencyContact') ? document.getElementById('userEmergencyContact').value : '',
                    telegramBotToken: document.getElementById('telegramBotToken') ? document.getElementById('telegramBotToken').value : '',
                    telegramChatId: document.getElementById('telegramChatId') ? document.getElementById('telegramChatId').value : ''
                };
 
                // Save WiFi Config if entered (with confirmation to prevent accidental restarts)
                const ssidEl = document.getElementById('wifiSSID');
                const passEl = document.getElementById('wifiPass');
                if (ssidEl && passEl) {
                    const ssid = ssidEl.value;
                    const pass = passEl.value;
                    if (ssid && pass) {
                        if (confirm("Send new WiFi credentials to ELLA? This will reboot the device!")) {
                            sendCommand('wifiConfig', {
                                ssid: ssid,
                                password: pass
                            });
                            alert("WiFi Config Sent to ELLA! Device will reboot.");
                        }
                        // Clear the fields after sending to prevent re-sending on next save
                        ssidEl.value = '';
                        passEl.value = '';
                    }
                }
 
                localStorage.setItem('ellaUserProfile', JSON.stringify(profile));
                if (window.fbDB) {
                    setFirebasePath('profile', profile).catch(() => {});
                }
                sendCommand('userProfile', profile);
                loadProfile(); // Refresh UI
                alert('Profile Saved & Synced');
            });
        }
 
        const forgetWiFiBtn = document.getElementById('forgetWiFiBtn');
        if (forgetWiFiBtn) {
            forgetWiFiBtn.addEventListener('click', () => {
                if (confirm("Forget the saved Wi-Fi on ELLA? She will drop the stored network and reconnect using fallback Wi-Fi.")) {
                    removeCommand('wifiConfig');
                    sendCommand('wifiReset', true);
                    alert("Wi-Fi reset sent to ELLA. She will reconnect using fallback Wi-Fi.");
                    if (document.getElementById('wifiSSID')) document.getElementById('wifiSSID').value = '';
                    if (document.getElementById('wifiPass')) document.getElementById('wifiPass').value = '';
                }
            });
        }
 
        if (deleteProfileBtn) {
            deleteProfileBtn.addEventListener('click', () => {
                if (confirm("Delete this profile?")) {
                    localStorage.removeItem('ellaUserProfile');
                    removeCommand('userProfile');
                    if (document.getElementById('profileCard')) document.getElementById('profileCard').style.display = 'none';
                    // Clear inputs
                    if (document.getElementById('userName')) document.getElementById('userName').value = '';
                    if (document.getElementById('userAge')) document.getElementById('userAge').value = '';
                    if (document.getElementById('userCondition')) document.getElementById('userCondition').value = '';
                    if (document.getElementById('userEmergencyContact')) document.getElementById('userEmergencyContact').value = '';
                    if (document.getElementById('telegramBotToken')) document.getElementById('telegramBotToken').value = '';
                    if (document.getElementById('telegramChatId')) document.getElementById('telegramChatId').value = '';
                }
            });
        }

        // ============================================================
        // AI CHAT — Firebase relay only (GROQ key removed for security)
        // ESP32 handles all AI calls on-device with its own key
        // ============================================================

        const aiHistory = [];

        // Remote Speak — writes to Firebase /commands/speak
        window.sendRemoteSpeak = function () {
            const input = document.getElementById('remoteMsg');
            const msg = (input.value || '').trim();
            if (!msg) return;
            const statusEl = document.getElementById('remote-status');
            sendCommand('speak', msg).then(() => {
                statusEl.textContent = 'Sent. ELLA will speak shortly.';
                input.value = '';
                setTimeout(() => { statusEl.textContent = ''; }, 4000);
            }).catch(e => {
                statusEl.textContent = 'Error: ' + e.message;
            });
        };

        function addChatBubble(role, text) {
            aiHistory.push({ role, text });
            const container = document.getElementById('ai-messages');
            const bubble = document.createElement('div');
            const isUser = role === 'user';
            bubble.style.cssText = `
                align-self:${isUser ? 'flex-end' : 'flex-start'};
                max-width:80%; padding:12px 16px;
                border-radius:${isUser ? '20px 20px 4px 20px' : '20px 20px 20px 4px'};
                background:${isUser ? 'var(--primary-color)' : '#000000'};
                color:${isUser ? 'white' : '#ffffff'};
                font-size:0.95em; line-height:1.4; word-break:break-word;
                box-shadow:var(--shadow-soft);
            `;
            bubble.className = isUser ? '' : 'markdown-body';
            
            if (isUser) {
                bubble.textContent = text;
            } else {
                bubble.innerHTML = typeof marked !== 'undefined' ? marked.parse(text) : text;
            }
            container.appendChild(bubble);
            container.scrollTop = container.scrollHeight;
        }

        function setAiStatus(msg) {
            const el = document.getElementById('ai-status');
            if (el) el.textContent = msg;
        }

        window.speakText = function (text) {
            if (!window.speechSynthesis) return;
            window.speechSynthesis.cancel();
            
            const speakableText = text.replace(/\[[^\]]*\]/g, "").trim();
            if (!speakableText) return;

            const utterance = new SpeechSynthesisUtterance(speakableText);
            const voices = window.speechSynthesis.getVoices();
            const targetVoice = voices.find(v => v.name.includes('Google US English') || v.name.includes('Google UK English Female') || v.name.includes('Female') || v.lang.startsWith('en'));
            if (targetVoice) {
                utterance.voice = targetVoice;
            }
            
            utterance.rate = 1.05;
            utterance.pitch = 1.1; // warm and sassy tone
            window.speechSynthesis.speak(utterance);
        };

        let recognition = null;
        let isListening = false;

        window.toggleSpeechRecognition = function () {
            const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
            if (!SpeechRecognition) {
                alert("Speech recognition is not supported in this browser. Please try Chrome or Safari.");
                return;
            }

            const micBtn = document.getElementById('micBtn');
            const micIcon = document.getElementById('micIcon');
            const aiInput = document.getElementById('aiInput');

            if (isListening) {
                if (recognition) recognition.stop();
                return;
            }

            if (!recognition) {
                recognition = new SpeechRecognition();
                recognition.continuous = false;
                recognition.interimResults = false;
                recognition.lang = 'en-US';

                recognition.onstart = function () {
                    isListening = true;
                    micBtn.classList.remove('bg-slate-800', 'text-amber-500');
                    micBtn.classList.add('bg-red-500', 'text-white', 'animate-pulse');
                    micIcon.textContent = 'mic_off';
                    aiInput.placeholder = "Listening...";
                };

                recognition.onresult = function (event) {
                    const transcript = event.results[0][0].transcript;
                    if (aiInput) {
                        aiInput.value = transcript;
                    }
                };

                recognition.onerror = function (event) {
                    console.error("Speech recognition error:", event.error);
                    resetMicUI();
                };

                recognition.onend = function () {
                    resetMicUI();
                };
            }

            function resetMicUI() {
                isListening = false;
                micBtn.classList.remove('bg-red-500', 'text-white', 'animate-pulse');
                micBtn.classList.add('bg-slate-800', 'text-amber-500');
                micIcon.textContent = 'mic';
                aiInput.placeholder = "Message E.L.L.A Wellness Coach...";
            }

            recognition.start();
        };

        let sendInProgress = false;
        window.sendAIMessage = async function (skipLocalReply = false) {
            if (sendInProgress) return; // debounce
            const input = document.getElementById('aiInput');
            const text = (input.value || '').trim();
            if (!text) return;
            
            sendInProgress = true;
            setTimeout(() => { sendInProgress = false; }, 2000);
            input.value = '';
            
            // Add user bubble
            addChatBubble('user', text);
            
            // Relay to device via Firebase (existing command)
            try {
                await sendCommand('aiInputMode', 'WEB');
                await sendCommand('aiChat', text);
                console.log("Relayed to device via Firebase:", text);
            } catch (err) {
                console.error("Firebase relay failed:", err);
            }

            if (skipLocalReply) return;
            
            setAiStatus('E.L.L.A is thinking...');
            
            const token = getEllaApiToken();
            const memory = [];
            
            // Build chat history for the LLM context
            const turns = aiHistory.filter(m => m.role === 'user' || m.role === 'assistant');
            for (let i = 0; i < turns.length; i += 2) {
                if (turns[i] && turns[i].role === 'user') {
                    memory.push({
                        user: turns[i].text,
                        assistant: (turns[i+1] && turns[i+1].role === 'assistant') ? turns[i+1].text : ""
                    });
                }
            }

            try {
                const response = await fetch('https://ella-voice-server.onrender.com/api/chat', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-Ella-Token': token
                    },
                    body: JSON.stringify({ message: text, memory: memory.slice(-4), telemetry: latestReadings || {} })
                });
                
                const data = await response.json();
                if (data.error) {
                    throw new Error(data.error);
                }
                
                const reply = data.response;
                setAiStatus('ELLA is online & ready');
                
                // Add assistant bubble
                addChatBubble('assistant', reply);
                
                // TTS Speak
                speakText(reply);
                
            } catch (err) {
                console.error("API Chat failed:", err);
                setAiStatus('ELLA had trouble thinking');
                addChatBubble('assistant', "⚠️ Sorry, I had a connection hiccup. Let me retry in a bit! [FRUSTRATED]");
            }
        };


        // ============================================================
        // NEW FEATURES: Mood Timeline, Sleep Chart, Conversations,
        // Alert Thresholds, Toggle CSS
        // ============================================================

        // --- MOOD TIMELINE ---
        const moodLabels = {
            'HAPPY': 'Good', 'SAD': 'Low', 'LOVE': 'Connected', 'WINK': 'Playful',
            'EXCITED': 'High', 'THINKING': 'Focused', 'NORMAL': 'Steady',
            'NEUTRAL': 'Steady', 'ANXIOUS': 'Tense', 'DEAD': 'Drained',
            'SUSPICIOUS': 'Alert', 'ANGRY': 'Irritated', 'CONFUSED': 'Foggy',
            'SURPRISED': 'Alert', 'BORED': 'Flat', 'SLEEPY': 'Sleepy'
        };
        const moodColors = {
            'HAPPY': '#34C759', 'SAD': '#007AFF', 'LOVE': '#FF2D55',
            'EXCITED': '#FFCC00', 'THINKING': '#AF52DE', 'NORMAL': '#8E8E93',
            'ANGRY': '#FF3B30', 'WINK': '#5AC8FA'
        };

        window.updateMoodTimeline = function (data) {
            const timeline = document.getElementById('moodTimeline');
            if (!timeline) return;
            if (data && data.mood) {
                // Check if this record already exists in memory by checking timestamp and mood
                const exists = localMoodHistory.some(h => h.timestamp === data.timestamp && h.mood === data.mood);
                if (!exists) {
                    localMoodHistory.unshift(data);
                    if (localMoodHistory.length > MAX_LOCAL_MOOD) localMoodHistory.pop();
                    localStorage.setItem('ellaMoodHistory', JSON.stringify(localMoodHistory));
                }
            }
            if (localMoodHistory.length === 0) {
                timeline.innerHTML = '<div style="text-align:center; padding:20px; color:var(--text-muted); font-size:0.85em;">No mood data yet.</div>';
                return;
            }
            
            // Highlight the latest mood in the selector buttons
            const latest = localMoodHistory[0];
            if (latest && latest.mood && typeof window.highlightActiveMoodBtn === 'function') {
                window.highlightActiveMoodBtn(latest.mood);
            }
            
            timeline.innerHTML = localMoodHistory.map(e => {
                const m = e.mood || 'NORMAL';
                const color = moodColors[m] || '#8E8E93';
                const dateStr = e.timestamp ? new Date(e.timestamp).toLocaleString() : '--';
                return `<div style="display:flex; align-items:center; gap:12px; padding:8px 12px; background:rgba(255,255,255,0.03); border-radius:10px; border-left:3px solid ${color};">
                    <span style="width:10px;height:10px;border-radius:999px;background:${color};box-shadow:0 0 10px ${color};"></span>
                    <div style="flex:1;">
                        <div style="font-weight:700; color:var(--text-main); font-size:0.9em;">${moodLabels[m] || m}</div>
                        <div style="font-size:0.75em; color:var(--text-muted);">${dateStr}</div>
                    </div>
                </div>`;
            }).join('');
        };
        mqttHandlers['ella/mood'] = mqttHandlers['ella/mood'] || [];
        mqttHandlers['ella/mood'].push((data) => window.updateMoodTimeline(data));

        mqttHandlers['ella/sleep'] = mqttHandlers['ella/sleep'] || [];
        mqttHandlers['ella/sleep'].push((data) => window.updateSleepChart(data));

        // --- SLEEP CHART ---
        let sleepChart;
        function initSleepChart() {
            const ctx = document.getElementById('sleepChartCanvas');
            if (!ctx) return;
            const c2d = ctx.getContext('2d');

            // Multi-stop gradient — purple top → indigo mid → transparent base
            const grad = c2d.createLinearGradient(0, 0, 0, 200);
            grad.addColorStop(0,   'rgba(139, 92, 246, 0.92)');
            grad.addColorStop(0.5, 'rgba(88,  86, 214, 0.65)');
            grad.addColorStop(1,   'rgba(59,  130, 246, 0.15)');

            // Goal-line annotation plugin (inline)
            const goalLinePlugin = {
                id: 'goalLine',
                afterDatasetsDraw(chart) {
                    const { ctx: c, chartArea: { left, right }, scales: { y } } = chart;
                    const goalY = y.getPixelForValue(8);
                    c.save();
                    c.setLineDash([6, 4]);
                    c.lineWidth = 1.5;
                    c.strokeStyle = 'rgba(52,199,89,0.5)';
                    c.beginPath(); c.moveTo(left, goalY); c.lineTo(right, goalY); c.stroke();
                    c.fillStyle = 'rgba(52,199,89,0.75)';
                    c.font = '600 9px Inter, sans-serif';
                    c.textAlign = 'right';
                    c.fillText('GOAL 8h', right, goalY - 5);
                    c.restore();
                }
            };

            sleepChart = new Chart(ctx, {
                type: 'bar',
                plugins: [goalLinePlugin],
                data: {
                    labels: [],
                    datasets: [{
                        label: 'Sleep (hrs)',
                        data: [],
                        backgroundColor: (ctx) => {
                            const v = ctx.parsed?.y ?? 0;
                            if (v >= 8)  return 'rgba(52,199,89,0.8)';
                            if (v >= 6)  return 'rgba(139,92,246,0.82)';
                            return 'rgba(255,69,58,0.75)';
                        },
                        borderRadius: { topLeft: 8, topRight: 8, bottomLeft: 0, bottomRight: 0 },
                        borderSkipped: 'bottom',
                        borderWidth: 0,
                        hoverBackgroundColor: 'rgba(255,255,255,0.2)'
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    animation: { duration: 800, easing: 'easeOutBack' },
                    plugins: {
                        legend: { display: false },
                        tooltip: {
                            backgroundColor: 'rgba(10,15,30,0.92)',
                            titleColor: 'rgba(255,255,255,0.5)',
                            bodyColor: '#fff',
                            titleFont: { family: 'Inter, sans-serif', size: 11, weight: '600' },
                            bodyFont: { family: 'Inter, sans-serif', size: 15, weight: '800' },
                            cornerRadius: 12,
                            displayColors: false,
                            padding: { top: 9, right: 13, bottom: 9, left: 13 },
                            callbacks: {
                                title: items => items[0].label,
                                label: item => item.parsed.y.toFixed(1) + ' hours'
                            }
                        }
                    },
                    scales: {
                        x: {
                            grid: { display: false },
                            border: { display: false },
                            ticks: { color: 'rgba(148,163,184,0.65)', font: { family: 'Inter, sans-serif', size: 10, weight: '500' } }
                        },
                        y: {
                            min: 0, max: 12,
                            grid: { color: 'rgba(148,163,184,0.07)', borderDash: [4,4] },
                            border: { display: false },
                            ticks: {
                                color: 'rgba(148,163,184,0.65)',
                                font: { family: 'Inter, sans-serif', size: 10, weight: '500' },
                                maxTicksLimit: 5,
                                callback: v => v + 'h'
                            }
                        }
                    }
                }
            });
        }
        initSleepChart();

        // --- SLAM MAP HANDLER ---
        mqttHandlers['ella/map'] = mqttHandlers['ella/map'] || [];
        mqttHandlers['ella/map'].push((data) => {
            if (data.type !== 'slam_map' || !data.map) return;
            const canvas = document.getElementById('slamCanvas');
            if (!canvas) return;

            const rect = canvas.getBoundingClientRect();
            const dpr = window.devicePixelRatio || 1;
            canvas.width = rect.width * dpr;
            canvas.height = rect.height * dpr;

            const ctx = canvas.getContext('2d');
            ctx.scale(dpr, dpr);
            const w = rect.width;
            const h = rect.height;

            ctx.clearRect(0, 0, w, h);

            const packed = atob(data.map);
            const mapSize = 50;
            const cellSize = w / mapSize;

            let byteIdx = 0;
            let bitOffset = 0;

            for (let y = 0; y < mapSize; y++) {
                for (let x = 0; x < mapSize; x++) {
                    const charCode = packed.charCodeAt(byteIdx);
                    const val = (charCode >> bitOffset) & 0x03;

                    if (val === 1) {
                        ctx.fillStyle = '#FF3B30'; // Wall
                        ctx.fillRect(x * cellSize, y * cellSize, cellSize, cellSize);
                    } else if (val === 2) {
                        ctx.fillStyle = 'rgba(52, 199, 89, 0.3)'; // Clear
                        ctx.fillRect(x * cellSize, y * cellSize, cellSize, cellSize);
                    }

                    bitOffset += 2;
                    if (bitOffset >= 8) {
                        bitOffset = 0;
                        byteIdx++;
                    }
                }
            }

            if (data.robotX !== undefined && data.robotY !== undefined) {
                const rx = (data.robotX / 100.0) * cellSize;
                const ry = (data.robotY / 100.0) * cellSize;

                ctx.fillStyle = '#007AFF';
                ctx.beginPath();
                ctx.arc(rx, ry, cellSize * 1.5, 0, Math.PI * 2);
                ctx.fill();

                if (data.robotHeading !== undefined) {
                    const rad = data.robotHeading * Math.PI / 180.0;
                    ctx.strokeStyle = '#FFFFFF';
                    ctx.lineWidth = 2;
                    ctx.beginPath();
                    ctx.moveTo(rx, ry);
                    ctx.lineTo(rx + Math.cos(rad) * cellSize * 4, ry + Math.sin(rad) * cellSize * 4);
                    ctx.stroke();
                }
            }
        });

        window.updateSleepChart = function (data) {
            if (!sleepChart) return;
            if (data && data.date && data.hours !== undefined) {
                localSleepLog[data.date] = data;
                localStorage.setItem('ellaSleepLog', JSON.stringify(localSleepLog));
            } else if (data && data.timestamp && data.hours !== undefined) {
                // If it's a raw timestamp from ESP32
                const date = new Date(data.timestamp).toISOString().split('T')[0];
                localSleepLog[date] = data;
                localStorage.setItem('ellaSleepLog', JSON.stringify(localSleepLog));
            }
            const keys = Object.keys(localSleepLog).sort().slice(-7);
            const labels = [], chartData = [];
            keys.forEach(k => {
                labels.push(k.slice(5)); // MM-DD
                chartData.push(localSleepLog[k].hours || 0);
            });
            sleepChart.data.labels = labels;
            sleepChart.data.datasets[0].data = chartData;
            sleepChart.update();

            const avg = chartData.length > 0 ? (chartData.reduce((a, b) => a + b, 0) / chartData.length).toFixed(1) : '--';
            const avgEl = document.getElementById('sleepAvg');
            if (avgEl) avgEl.textContent = 'Average: ' + avg + ' hours/night';
        };

        // --- AI SLEEP ANALYSIS ---
        window.analyzeSleep = function () {
            const btn = document.querySelector('button[onclick="analyzeSleep()"]');
            const container = document.getElementById('sleepAnalysisContainer');
            if (btn) btn.innerHTML = `<span style="animation: pulse-red 1.5s infinite;">Analyzing...</span>`;

            // Fetch last 7 days of sleep from local store
            (function () {
                let data = [];
                const keys = Object.keys(localSleepLog).sort().slice(-7);
                keys.forEach(k => data.push(localSleepLog[k].hours || 0));
                setTimeout(() => {
                    let avg = data.length ? (data.reduce((a, b) => a + b, 0) / data.length).toFixed(1) : 0;
                    let variance = data.length > 1 ? Math.max(...data) - Math.min(...data) : 0;

                    let insight = "";
                    if (data.length < 3) insight = "I need a few more days of data to give you a highly accurate sleep profile. Right now, your baseline is forming.";
                    else if (avg < 6) insight = `Your average sleep of ${avg} hours is below the recommended 7-9 hours. Chronic short sleep can affect cognitive performance and immune health. Let's try adjusting your evening routine to wind down earlier.`;
                    else if (avg > 9) insight = `You're averaging ${avg} hours of sleep, which is on the higher end. If you still feel tired during the day, it might be worth looking at your sleep quality or SpO2 levels.`;
                    else if (variance > 3) insight = `Your sleep duration is quite inconsistent, fluctuating by up to ${variance.toFixed(1)} hours this week. A stable circadian rhythm is key for deep, restorative rest. Try going to bed at the same time every day.`;
                    else insight = `Great job! You're averaging ${avg} hours of sleep with a very consistent schedule. Your circadian rhythm looks perfectly aligned. Keeping this up will optimize your daily energy and focus.`;

                    // Simulated typing effect
                    container.style.display = 'block';
                    container.innerHTML = '<strong style="color:var(--primary-color);">E.L.L.A Insight:</strong><br>';
                    if (btn) btn.innerHTML = `<svg viewBox="0 0 24 24" style="width:18px; height:18px; fill:none; stroke:currentColor; stroke-width:2;"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 18a8 8 0 1 1 8-8 8 8 0 0 1-8 8z"/><path d="M12 6v6l4 2"/></svg> Analyze My Sleep`;

                    let i = 0;
                    const textNode = document.createTextNode('');
                    container.appendChild(textNode);
                    const typer = setInterval(() => {
                        if (i < insight.length) {
                            textNode.nodeValue += insight.charAt(i);
                            i++;
                        } else clearInterval(typer);
                    }, 25);
                }, 1500); // 1.5s artificial thinking delay
            })();
        };

        // --- MANUAL WELLNESS LOGGING & DEMO DATA SIMULATION ---
        window.logMoodManual = function (mood, element) {
            if (!mood) return;
            const data = {
                mood: mood,
                timestamp: Date.now()
            };
            if (window.fbDB) {
                pushFirebasePath('moodHistory', data).catch(() => {});
            } else {
                window.updateMoodTimeline(data);
            }
            
            const badge = document.getElementById('currentMoodBadge');
            if (badge) {
                badge.textContent = moodLabels[mood] || mood;
                badge.style.background = (moodColors[mood] || '#8E8E93') + '26';
                badge.style.color = moodColors[mood] || '#8E8E93';
            }

            // Visually highlight active mood button in dashboard
            if (element) {
                const container = element.parentNode;
                if (container) {
                    container.querySelectorAll('.mood-button').forEach(btn => btn.classList.remove('active'));
                }
                element.classList.add('active');
            } else {
                window.highlightActiveMoodBtn(mood);
            }
        };

        window.highlightActiveMoodBtn = function (mood) {
            if (!mood) return;
            document.querySelectorAll('.mood-button').forEach(btn => {
                if (btn.getAttribute('data-mood') === mood) {
                    btn.classList.add('active');
                } else {
                    btn.classList.remove('active');
                }
            });
        };

        window.logSleepManual = function () {
            const dateInput = document.getElementById('manualSleepDate');
            const hoursInput = document.getElementById('manualSleepHours');
            if (!dateInput || !hoursInput) return;

            const dateVal = dateInput.value;
            const hoursVal = parseFloat(hoursInput.value);

            if (!dateVal) {
                alert('Please select a valid date.');
                return;
            }
            if (isNaN(hoursVal) || hoursVal < 0 || hoursVal > 24) {
                alert('Please enter a valid sleep duration (0 to 24 hours).');
                return;
            }

            const sleepData = {
                date: dateVal,
                hours: hoursVal,
                timestamp: new Date(dateVal + 'T12:00:00').getTime()
            };

            if (window.fbDB) {
                setFirebasePath('sleepLog/' + dateVal, sleepData).catch(() => {});
            } else {
                window.updateSleepChart(sleepData);
            }
            
            if (latestReadings) {
                updateHealthScore(latestReadings);
            }

            alert(`Logged ${hoursVal} hours of sleep for ${dateVal}!`);
            hoursInput.value = '';
        };

        window.loadDemoData = function () {
            const dataList = [];
            const now = Date.now();
            
            // Generate 50 high-fidelity historical readings spaced 30 mins apart
            for (let i = 49; i >= 0; i--) {
                const timestamp = now - i * 30 * 60 * 1000;
                
                // Controlled random walk for realistic physiology and env metrics
                const heartRate = Math.round(72 + Math.sin(i / 5) * 8 + Math.random() * 5);
                const spo2 = Math.round(97 + Math.sin(i / 10) * 1 + Math.random() * 1.5);
                const bodyTemp = parseFloat((36.5 + Math.sin(i / 8) * 0.3 + Math.random() * 0.2).toFixed(1));
                const temperature = parseFloat((23.0 + Math.sin(i / 6) * 1.2 + Math.random() * 0.4).toFixed(1));
                const humidity = Math.round(50 + Math.sin(i / 4) * 5 + Math.random() * 3);
                const aqi = Math.random() > 0.85 ? 2 : 1;
                const eco2 = Math.round(420 + Math.sin(i / 5) * 30 + Math.random() * 20);
                const tvoc = Math.round(80 + Math.sin(i / 5) * 15 + Math.random() * 10);

                dataList.push({
                    timestamp,
                    heartRate,
                    spo2,
                    bodyTemp,
                    temperature,
                    humidity,
                    aqi,
                    eco2,
                    tvoc
                });
            }

            // Clear and overwrite localReadings array in-place to preserve const reference
            localReadings.length = 0;
            localReadings.push(...dataList);
            localStorage.setItem('ellaReadings', JSON.stringify(localReadings));
            
            const latest = dataList[dataList.length - 1];
            localStorage.setItem('ellaLatestReading', JSON.stringify(latest));
            
            // Overwrite latestReadings reference
            Object.assign(latestReadings, latest);

            // Re-populate all 6 line charts
            [hrChart, spo2Chart, btChart, etChart, humChart, aqiChart].forEach(chart => {
                if (chart) {
                    chart.data.datasets[0].data = [];
                }
            });

            dataList.forEach(data => {
                const t = data.timestamp;
                function pushHist(chart, val) {
                    if (!chart || val === undefined || val === null) return;
                    chart.data.datasets[0].data.push({ x: t, y: val });
                }
                pushHist(hrChart, data.heartRate);
                pushHist(spo2Chart, data.spo2);
                pushHist(btChart, data.bodyTemp);
                pushHist(etChart, data.temperature);
                pushHist(humChart, data.humidity);
                pushHist(aqiChart, data.aqi);
            });

            [hrChart, spo2Chart, btChart, etChart, humChart, aqiChart].forEach(chart => {
                if (chart) chart.update('none');
            });

            // Update UI dashboard view and recalculate wellness score
            updateDashboard(latest);
            updateHealthScore(latest);

            // Re-render vitals history list
            if (window.renderReadingsLog) window.renderReadingsLog();

            alert('50 high-fidelity historical vitals simulated and saved to storage!');
        };

        // --- POMODORO & AMBIENT ---
        let pomoInterval = null;
        let pomoTimeLeft = 25 * 60;
        let pomoActive = false;

        const ambSounds = {
            'rain': new Audio('https://www.soundjay.com/nature/sounds/rain-07.mp3'),
            'ocean': new Audio('https://www.soundjay.com/nature/sounds/ocean-wave-1.mp3'),
            'fire': new Audio('https://www.soundjay.com/nature/sounds/fire-1.mp3')
        };
        Object.values(ambSounds).forEach(a => a.loop = true);

        window.togglePomodoro = function () {
            if (pomoActive) {
                clearInterval(pomoInterval);
                document.getElementById('pomoStartBtn').textContent = 'Resume Focus';
                document.getElementById('pomoStartBtn').style.background = 'var(--bg-color)';
                document.getElementById('pomoStartBtn').style.border = '1px solid var(--primary-color)';
                document.getElementById('pomoStartBtn').style.color = 'var(--primary-color)';
                sendCommand('focusMode', false);
            } else {
                pomoInterval = setInterval(() => {
                    pomoTimeLeft--;
                    updatePomoVisual();
                    if (pomoTimeLeft <= 0) {
                        clearInterval(pomoInterval);
                        pomoActive = false;
                        playAmbient('stop');
                        alert("Pomodoro Complete! Time for a 5-minute break.");
                        resetPomodoro();
                    }
                }, 1000);
                document.getElementById('pomoStartBtn').textContent = 'Pause Focus';
                document.getElementById('pomoStartBtn').style.background = 'var(--primary-color)';
                document.getElementById('pomoStartBtn').style.color = 'white';
                document.getElementById('pomoStartBtn').style.border = 'none';
                sendCommand('focusMode', true);
            }
            pomoActive = !pomoActive;
        };

        window.resetPomodoro = function () {
            clearInterval(pomoInterval);
            pomoActive = false;
            pomoTimeLeft = 25 * 60;
            updatePomoVisual();
            document.getElementById('pomoStartBtn').textContent = 'Start Focus';
            document.getElementById('pomoStartBtn').style.background = 'var(--primary-color)';
            document.getElementById('pomoStartBtn').style.color = 'white';
            document.getElementById('pomoStartBtn').style.border = 'none';
            // Sync to device
            sendCommand('focusMode', false);
        };

        function updatePomoVisual() {
            const m = Math.floor(pomoTimeLeft / 60).toString().padStart(2, '0');
            const s = (pomoTimeLeft % 60).toString().padStart(2, '0');
            const el = document.getElementById('pomodoroDisplay');
            if (el) el.textContent = `${m}:${s}`;
        }

        window.playAmbient = function (type) {
            Object.values(ambSounds).forEach(a => { a.pause(); a.currentTime = 0; });
            document.querySelectorAll('.ambient-btn').forEach(b => {
                b.style.background = 'var(--bg-color)';
                b.style.color = 'var(--text-main)';
                b.style.border = '1px solid var(--card-border)';
            });
            const stopBtn = document.querySelector('.ambient-btn[onclick="playAmbient(\'stop\')"]');
            if (stopBtn) {
                stopBtn.style.background = 'rgba(255,59,48,0.1)';
                stopBtn.style.color = '#FF3B30';
                stopBtn.style.border = '1px dashed #FF3B30';
            }

            if (type !== 'stop' && ambSounds[type]) {
                ambSounds[type].volume = 0.5;
                ambSounds[type].play().catch(e => console.warn("Audio autoplay blocked", e));
                const btn = document.getElementById('amb-' + type);
                if (btn) {
                    btn.style.background = 'rgba(88,86,214,0.2)';
                    btn.style.color = 'var(--primary-color)';
                    btn.style.border = '1px solid var(--primary-color)';
                }
            }
        };

        // --- CONVERSATION HISTORY ---
        mqttHandlers['ella/conversations'] = mqttHandlers['ella/conversations'] || [];
        mqttHandlers['ella/conversations'].push((data) => {
            const list = document.getElementById('convHistoryList');
            if (!list) return;
            if (data && data.user) {
                localConversations.unshift(data);
                if (localConversations.length > MAX_LOCAL_CONVS) localConversations.pop();
            }
            const convs = localConversations.slice(0, 20);
            if (convs.length === 0) {
                list.innerHTML = '<div style="text-align:center; padding:20px; color:var(--text-muted); font-size:0.85em;">No conversations yet.</div>';
                return;
            }
            list.innerHTML = convs.map(c => {
                return `<div style="background:rgba(255,255,255,0.03); border-radius:10px; padding:10px 14px; border:1px solid var(--card-border);">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                        <span style="font-size:0.75em; color:var(--text-muted);">${escapeHTML(c.timestamp || '--')}</span>
                        <span style="font-size:0.75em; color:var(--text-muted);">${escapeHTML(moodLabels[c.mood] || c.mood || 'Steady')}</span>
                    </div>
                    <div style="font-size:0.85em; color:var(--primary-color); margin-bottom:2px;"><strong>You:</strong> ${escapeHTML(c.user || '--')}</div>
                    <div style="font-size:0.85em; color:var(--text-main);"><strong>ELLA:</strong> ${escapeHTML((c.ai || '--').replace(/^\[.*?\]\s*/, ''))}</div>
                </div>`;
            }).join('');
        });

        // --- ALERT THRESHOLDS ---
        window.saveAlertThresholds = function () {
            const thresholds = {
                hrHigh: parseFloat(document.getElementById('threshHRHigh').value) || 120,
                hrLow: parseFloat(document.getElementById('threshHRLow').value) || 50,
                spo2Low: parseFloat(document.getElementById('threshSpO2Low').value) || 90,
                tempHigh: parseFloat(document.getElementById('threshTempHigh').value) || 40,
                aqiPoor: parseInt(document.getElementById('threshAQIPoor').value) || 4
            };
            setFirebasePath('settings/alertThresholds', thresholds).then(() => {
                alert('Alert thresholds saved and synced to ELLA.');
            }).catch(e => alert('Error: ' + e.message));
        };

        window.testBackgroundAlertWithDelay = function () {
            // First check and request permission
            if (!("Notification" in window)) {
                alert("This browser does not support notifications.");
                return;
            }

            const scheduleAlert = () => {
                alert("Test alert scheduled. Press Home/Minimize the app NOW to test background notification!");
                setTimeout(() => {
                    triggerWebNotification("🚨 ELLA Vitals Alert: Heart Rate exceeds limit (130 BPM)");
                }, 5000);
            };

            if (Notification.permission === "granted") {
                scheduleAlert();
            } else if (Notification.permission !== "denied") {
                Notification.requestPermission().then(permission => {
                    if (permission === "granted") {
                        scheduleAlert();
                    } else {
                        alert("Please grant notification permission in your browser/app settings to test.");
                    }
                });
            } else {
                alert("Notification permission is denied. Please enable it in browser/app settings.");
            }
        };

        function handleThresholdUpdate(t) {
            if (!t) return;
            Object.assign(localAlertThresholds, t);
            localStorage.setItem('ellaAlertThresholds', JSON.stringify(localAlertThresholds));
            if (t.hrHigh && document.getElementById('threshHRHigh')) document.getElementById('threshHRHigh').value = t.hrHigh;
            if (t.hrLow && document.getElementById('threshHRLow')) document.getElementById('threshHRLow').value = t.hrLow;
            if (t.spo2Low && document.getElementById('threshSpO2Low')) document.getElementById('threshSpO2Low').value = t.spo2Low;
            if (t.tempHigh && document.getElementById('threshTempHigh')) document.getElementById('threshTempHigh').value = t.tempHigh;
            if (t.aqiPoor && document.getElementById('threshAQIPoor')) document.getElementById('threshAQIPoor').value = t.aqiPoor;
        }
        mqttHandlers['ella/settings/alertThresholds'] = mqttHandlers['ella/settings/alertThresholds'] || [];
        mqttHandlers['ella/settings/alertThresholds'].push(handleThresholdUpdate);

        // --- VITALS LOG (BP & WEIGHT) ---
        window.saveVitalsLog = function () {
            const sys = parseInt(document.getElementById('bpSys').value);
            const dia = parseInt(document.getElementById('bpDia').value);
            const wgt = parseFloat(document.getElementById('weightKg').value);

            if (!sys && !dia && !wgt) {
                alert('Please enter at least one vital sign to log.');
                return;
            }

            const timestamp = Date.now();
            const data = { timestamp };
            if (sys && dia) { data.bpSys = sys; data.bpDia = dia; }
            if (wgt) data.weight = wgt;

            pushFirebasePath('healthLog/vitals', data).then(() => {
                // Clear inputs
                document.getElementById('bpSys').value = '';
                document.getElementById('bpDia').value = '';
                document.getElementById('weightKg').value = '';

                if (typeof showToast === 'function') showToast('Vitals logged successfully!', 'success');
                else alert('Vitals logged!');
            }).catch(e => {
                console.error('[Vitals] Log failed:', e);
            });
        };

        // Load Vitals History via Firebase
        window.renderVitalsHistory = function (data) {
            const list = document.getElementById('vitalsHistoryList');
            if (!list) return;
            if (data && data.timestamp) {
                localVitalsLog[data.timestamp] = data;
            }
            const entries = Object.values(localVitalsLog).sort((a, b) => b.timestamp - a.timestamp).slice(0, 10);
            if (entries.length === 0) {
                list.innerHTML = '<div style="text-align:center; padding:10px; color:var(--text-muted); font-size:0.85em;">No manual vitals logged yet.</div>';
                return;
            }
            list.innerHTML = entries.map(v => {
                const dateStr = new Date(v.timestamp).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
                let bpStr = (v.bpSys && v.bpDia) ? `<span style="color:var(--heart-color); font-weight:700;">${v.bpSys}/${v.bpDia}</span> <span style="font-size:0.8em; color:var(--text-muted);">mmHg</span>` : '';
                let wgtStr = v.weight ? `<span style="color:var(--env-color); font-weight:700;">${v.weight}</span> <span style="font-size:0.8em; color:var(--text-muted);">kg</span>` : '';
                let divider = (bpStr && wgtStr) ? `<span style="color:var(--card-border); margin:0 8px;">|</span>` : '';
                return `
                <div style="background:rgba(255,255,255,0.03); padding:10px 15px; border-radius:var(--radius-sm); border:1px solid var(--card-border); display:flex; justify-content:space-between; align-items:center;">
                    <div style="font-size:0.85em; color:var(--text-muted);">${dateStr}</div>
                    <div style="display:flex; align-items:center;">
                        ${bpStr}${divider}${wgtStr}
                    </div>
                </div>`;
            }).join('');
        };
        mqttHandlers['ella/healthLog/vitals'] = mqttHandlers['ella/healthLog/vitals'] || [];
        mqttHandlers['ella/healthLog/vitals'].push((data) => window.renderVitalsHistory(data));

        // ============================================================
        // SpO2 / PULSE OX BLE PAIRING
        // ============================================================
        window.pairBLEPulseOx = async function () {
            if (!navigator.bluetooth) {
                alert('Web Bluetooth is not supported on this browser. Use Chrome or Edge.');
                return;
            }
            try {
                const device = await navigator.bluetooth.requestDevice({
                    filters: [
                        { services: ['pulse_oximeter'] },
                        { services: [0x1822] }, // PLX Service
                        { namePrefix: 'SpO2' },
                        { namePrefix: 'Pulse' },
                        { namePrefix: 'Nonin' },
                        { namePrefix: 'Masimo' }
                    ],
                    optionalServices: ['pulse_oximeter', 0x1822, 'heart_rate', 'battery_service']
                });

                console.log('[BLE] SpO2 device found:', device.name);
                const server = await device.gatt.connect();
                let spo2Service, spo2Char;

                // Try PLX Service (0x1822) first
                try {
                    spo2Service = await server.getPrimaryService(0x1822);
                    // PLX Spot-check Measurement (0x2A5E) or Continuous Measurement (0x2A5F)
                    try { spo2Char = await spo2Service.getCharacteristic(0x2A5F); } catch (e) {
                        spo2Char = await spo2Service.getCharacteristic(0x2A5E);
                    }
                } catch (e) {
                    console.log('[BLE] PLX not found, trying pulse_oximeter...');
                    spo2Service = await server.getPrimaryService('pulse_oximeter');
                    spo2Char = await spo2Service.getCharacteristic('plx_spot_check_measurement');
                }

                await spo2Char.startNotifications();
                spo2Char.addEventListener('characteristicvaluechanged', (event) => {
                    const value = event.target.value;
                    const spo2 = value.getUint8(1);
                    const pr = value.getUint8(3); // Pulse Rate
                    console.log(`[BLE SpO2] SpO2: ${spo2}%, PR: ${pr} BPM`);

                    // Push via Firebase
                    setFirebasePath('status/vitals', {
                        spo2: spo2,
                        heartRate: pr,
                        source: 'BLE_PulseOx',
                        deviceName: device.name,
                        timestamp: Date.now()
                    });

                    // Update dashboard
                    if (document.getElementById('spo2Val')) document.getElementById('spo2Val').textContent = spo2;
                    if (document.getElementById('hrVal')) document.getElementById('hrVal').textContent = pr;
                });

                // Save device via Firebase
                setFirebasePath('devices/' + device.id, {
                    name: device.name || 'SpO2 Sensor',
                    type: 'pulse_oximeter',
                    paired: Date.now()
                });

                alert('SpO2 Sensor "' + (device.name || 'Pulse Ox') + '" connected. Live data streaming.');
            } catch (e) {
                if (e.name !== 'NotFoundError') { // User cancelled
                    console.error('[BLE SpO2] Error:', e);
                    alert('Could not connect to SpO2 device. Make sure it\'s in pairing mode.\n\n' + e.message);
                }
            }
        };

        // ============================================================
        // CLOUD SYNC (IMPORT DATA)
        // ============================================================
        window.openCloudSyncModal = function () {
            document.getElementById('cloudSyncModal').style.display = 'flex';
        };

        window.importCloudData = function () {
            const statusEl = document.getElementById('cloudSyncStatus');
            const raw = document.getElementById('cloudSyncData').value.trim();
            if (!raw) { statusEl.textContent = 'Please paste JSON data first.'; return; }

            let data;
            try { data = JSON.parse(raw); } catch (e) {
                statusEl.textContent = 'Invalid JSON. Check format and try again.';
                return;
            }

            if (!Array.isArray(data)) data = [data]; // Accept single object too

            statusEl.textContent = 'Importing ' + data.length + ' records...';
            let imported = 0;

            data.forEach((entry, i) => {
                const reading = {
                    timestamp: entry.timestamp ? new Date(entry.timestamp).getTime() : Date.now() - (data.length - i) * 60000,
                    source: 'cloud_import'
                };
                if (entry.heartRate || entry.heart_rate || entry.hr) reading.heartRate = entry.heartRate || entry.heart_rate || entry.hr;
                if (entry.spo2 || entry.oxygen) reading.spo2 = entry.spo2 || entry.oxygen;
                if (entry.bodyTemp || entry.body_temp || entry.temperature) reading.bodyTemp = entry.bodyTemp || entry.body_temp || entry.temperature;
                if (entry.steps) reading.steps = entry.steps;
                if (entry.calories) reading.calories = entry.calories;

                setFirebasePath('status/vitals', reading);
                pushFirebasePath('healthLog/vitals', reading);
                imported++;

                // Import sleep data if present
                if (entry.sleep || entry.sleepHours || entry.sleep_hours) {
                    const date = entry.timestamp ? new Date(entry.timestamp).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
                    setFirebasePath('sleepLog/' + date, {
                        date: date,
                        hours: entry.sleep || entry.sleepHours || entry.sleep_hours,
                        source: 'cloud_import'
                    });
                }
            });

            statusEl.textContent = 'Successfully imported ' + imported + ' records.';
            statusEl.style.color = '#34C759';
            setTimeout(() => {
                document.getElementById('cloudSyncModal').style.display = 'none';
                statusEl.textContent = '';
                statusEl.style.color = '';
                document.getElementById('cloudSyncData').value = '';
            }, 2000);
        };

        // ============================================================
        // HEALTH SCORE CALCULATOR
        // ============================================================
        let latestReadings = {};

        // Health score updates are driven by handleVitalsUpdate().

        function updateHealthScore(data) {
            let score = 100;
            const insights = [];

            // Heart Rate scoring
            if (data.heartRate) {
                const hr = data.heartRate;
                if (hr >= 60 && hr <= 100) {
                    insights.push('Heart rate is normal (' + hr + ' BPM)');
                } else if (hr > 100 && hr < 120) {
                    score -= 10;
                    insights.push('Heart rate is slightly elevated (' + hr + ' BPM)');
                } else if (hr >= 120) {
                    score -= 25;
                    insights.push('Heart rate is high (' + hr + ' BPM) - try to relax');
                } else if (hr < 60 && hr > 40) {
                    score -= 5;
                    insights.push('Heart rate is low (' + hr + ' BPM) - athletic resting rate');
                } else if (hr <= 40) {
                    score -= 20;
                    insights.push('Heart rate is very low (' + hr + ' BPM)');
                }
            }

            // SpO2 scoring
            if (data.spo2 && data.spo2 > 50) {
                const spo2 = data.spo2;
                if (spo2 >= 95) {
                    insights.push('Oxygen saturation is excellent (' + spo2 + '%)');
                } else if (spo2 >= 90) {
                    score -= 15;
                    insights.push('Oxygen is slightly low (' + spo2 + '%) - take deep breaths');
                } else {
                    score -= 30;
                    insights.push('Low oxygen (' + spo2 + '%) - seek medical attention');
                }
            }

            // Temperature scoring
            if (data.bodyTemp && data.bodyTemp > 30) {
                const temp = data.bodyTemp;
                if (temp >= 36.1 && temp <= 37.2) {
                    insights.push('Body temperature is normal (' + temp.toFixed(1) + '°C)');
                } else if (temp > 37.2 && temp <= 38.0) {
                    score -= 10;
                    insights.push('Slight fever detected (' + temp.toFixed(1) + '°C)');
                } else if (temp > 38.0) {
                    score -= 20;
                    insights.push('Fever detected (' + temp.toFixed(1) + '°C) - rest and hydrate');
                }
            }

            // Blood Pressure scoring (from last logged vitals)
            const vitalsArray = Object.values(localVitalsLog);
            if (vitalsArray.length > 0) {
                const lastVitals = vitalsArray.sort((a, b) => b.timestamp - a.timestamp)[0];
                if (lastVitals.bpSys && lastVitals.bpDia) {
                    const sys = lastVitals.bpSys;
                    const dia = lastVitals.bpDia;
                    if (sys < 120 && dia < 80) {
                        insights.push('Blood pressure is optimal (' + sys + '/' + dia + ')');
                    } else if (sys < 130 && dia < 85) {
                        score -= 5;
                        insights.push('Elevated blood pressure (' + sys + '/' + dia + ')');
                    } else {
                        score -= 15;
                        insights.push('High blood pressure (' + sys + '/' + dia + ')');
                    }
                }
            }

            const sleepDays = Object.values(localSleepLog);
            if (sleepDays.length > 0) {
                const lastSleep = sleepDays.sort((a, b) => b.date.localeCompare(a.date))[0];
                if (lastSleep.hours) {
                    const hours = lastSleep.hours;
                    if (hours >= 7 && hours <= 9) {
                        insights.push('Good sleep duration (' + hours.toFixed(1) + 'h)');
                    } else {
                        score -= 10;
                        insights.push('Irregular sleep (' + hours.toFixed(1) + 'h)');
                    }
                }
            }

            // AQI scoring
            if (data.aqi) {
                if (data.aqi <= 2) {
                    insights.push('Air quality is good (AQI ' + data.aqi + ')');
                } else if (data.aqi === 3) {
                    score -= 5;
                    insights.push('Air quality is moderate');
                } else {
                    score -= 15;
                    insights.push('Poor air quality - ventilate the room');
                }
            }

            if (insights.length === 0) {
                insights.push('Waiting for sensor data...');
            }

            score = Math.max(0, Math.min(100, score));

            // Update UI
            const scoreEl = document.getElementById('healthScore');
            const scoreMiniEl = document.getElementById('healthScoreMini');
            const badgeEl = document.getElementById('healthBadge');
            const insightEl = document.getElementById('healthInsights');

            if (scoreEl) scoreEl.textContent = score + '/100';
            if (scoreMiniEl) scoreMiniEl.textContent = score + '%';
            if (badgeEl) {
                if (score >= 85) { badgeEl.textContent = 'Excellent'; badgeEl.style.background = 'rgba(52,199,89,0.15)'; badgeEl.style.color = '#34C759'; }
                else if (score >= 70) { badgeEl.textContent = 'Good'; badgeEl.style.background = 'rgba(26,115,232,0.15)'; badgeEl.style.color = '#1A73E8'; }
                else if (score >= 50) { badgeEl.textContent = 'Fair'; badgeEl.style.background = 'rgba(255,204,0,0.15)'; badgeEl.style.color = '#FFCC00'; }
                else { badgeEl.textContent = 'Needs Attention'; badgeEl.style.background = 'rgba(255,59,48,0.15)'; badgeEl.style.color = '#FF3B30'; }
            }
            if (insightEl) {
                insightEl.innerHTML = insights.map(i => '<div>' + i + '</div>').join('');
            }
            if (window.updateRecoveryColorWash) {
                window.updateRecoveryColorWash(score);
            }

            // Dynamically update the concentric target rings in the History tab!
            const sleepHours = latestSleepHours();
            const sleepProg = sleepHours ? Math.max(10, Math.min(100, (sleepHours / 8) * 100)) : 0;
            const spo2Prog = data.spo2 ? Math.max(10, Math.min(100, data.spo2)) : 0;
            
            const hrVal = Number(data.heartRate || 0);
            const hrProg = hrVal ? Math.max(10, Math.min(100, 100 - Math.abs(70 - hrVal))) : 0;

            const ringSleep = document.getElementById('ringSleepCircle');
            const ringO2 = document.getElementById('ringO2Circle');
            const ringHR = document.getElementById('ringHRCircle');

            if (ringSleep) {
                const circ = 251.3;
                ringSleep.style.strokeDashoffset = String(circ - (circ * sleepProg / 100));
            }
            if (ringO2) {
                const circ = 188.5;
                ringO2.style.strokeDashoffset = String(circ - (circ * spo2Prog / 100));
            }
            if (ringHR) {
                const circ = 125.6;
                ringHR.style.strokeDashoffset = String(circ - (circ * hrProg / 100));
            }

            // Update analytics averages dynamically from historical logs
            if (localReadings && localReadings.length > 0) {
                let hrSum = 0, hrCount = 0;
                let spo2Sum = 0, spo2Count = 0;
                localReadings.forEach(r => {
                    if (r.heartRate && r.heartRate > 30 && r.heartRate < 220) {
                        hrSum += r.heartRate;
                        hrCount++;
                    }
                    if (r.spo2 && r.spo2 > 70 && r.spo2 <= 100) {
                        spo2Sum += r.spo2;
                        spo2Count++;
                    }
                });
                const hrAvg = hrCount > 0 ? Math.round(hrSum / hrCount) : '--';
                const spo2Avg = spo2Count > 0 ? Math.round(spo2Sum / spo2Count) : '--';

                const hrAvgEl = document.getElementById('analyticsHRAvg');
                const spo2AvgEl = document.getElementById('analyticsO2Avg');
                if (hrAvgEl) hrAvgEl.textContent = hrAvg !== '--' ? hrAvg + ' BPM' : '--';
                if (spo2AvgEl) spo2AvgEl.textContent = spo2Avg !== '--' ? spo2Avg + '%' : '--';
            }

            updatePerformanceOverview(data, score);
        }

        // ============================================================
        // HEALTH REPORT EXPORT
        // ============================================================

        // ═══════════════════════════════════════════════════════════════
        // FEATURE EXPANSION BLOCK v2 — Trend Analysis, Notifications,
        // Alert History, CSV Export, 7-Day Analytics, AI Insights Engine
        // ═══════════════════════════════════════════════════════════════

        // ── CSS for trend badges (injected via JS to avoid editing <head>) ──
        (function injectStyles() {
            const s = document.createElement('style');
            s.textContent = `
                .trend-badge {
                    display:inline-flex;align-items:center;gap:5px;
                    padding:5px 12px;border-radius:20px;font-size:0.75em;font-weight:700;
                    background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.08);
                    color:var(--text-muted);
                }
                .trend-badge.up   { background:rgba(255,59,48,0.12); color:#FF3B30; border-color:rgba(255,59,48,0.2); }
                .trend-badge.down { background:rgba(52,199,89,0.12); color:#34C759; border-color:rgba(52,199,89,0.2); }
                .trend-badge.flat { background:rgba(255,204,0,0.10); color:#FFCC00; border-color:rgba(255,204,0,0.15); }
                #alertHistoryList::-webkit-scrollbar { width:4px; }
                #alertHistoryList::-webkit-scrollbar-thumb { background:rgba(255,255,255,0.08);border-radius:4px; }
            `;
            document.head.appendChild(s);
        })();

        // ── Alert History Store ──
        const alertHistory = JSON.parse(localStorage.getItem('ellaAlertHistory') || '[]');
        const MAX_ALERT_HISTORY = 50;

        // Sync alert history FROM Firebase on load
        (function syncAlertHistoryFromFirebase() {
            if (!window.fbDB) { setTimeout(syncAlertHistoryFromFirebase, 1200); return; }
            try {
                fbOnValue(fbRef(fbDB, 'alertHistory'), snap => {
                    if (!snap.exists()) return;
                    const obj = snap.val() || {};
                    const arr = Object.entries(obj)
                        .map(([k,v]) => ({ ts: parseInt(k), ...v }))
                        .sort((a,b) => b.ts - a.ts)
                        .slice(0, MAX_ALERT_HISTORY);
                    alertHistory.length = 0;
                    alertHistory.push(...arr);
                    localStorage.setItem('ellaAlertHistory', JSON.stringify(alertHistory));
                    renderAlertHistory();
                });
            } catch(e) { console.warn('[AlertHistory] Firebase sync failed:', e); }
        })();

        function recordAlert(msg, severity) {
            const ts = Date.now();
            const entry = { msg, severity: severity || 'warn', ts };
            alertHistory.unshift(entry);
            if (alertHistory.length > MAX_ALERT_HISTORY) alertHistory.pop();
            localStorage.setItem('ellaAlertHistory', JSON.stringify(alertHistory));
            // Write to Firebase
            if (window.fbDB) {
                setFirebasePath('alertHistory/' + ts, entry).catch(() => {});
            }
            renderAlertHistory();
            // Browser notification
            if (Notification.permission === 'granted') {
                try {
                    new Notification('E.L.L.A Alert', {
                        body: msg,
                        icon: '/icons/icon-192x192.png',
                        badge: '/icons/icon-192x192.png',
                        tag: 'ella-alert'
                    });
                } catch(e) {}
            }
        }

        function renderAlertHistory() {
            const el = document.getElementById('alertHistoryList');
            if (!el) return;
            if (!alertHistory.length) {
                el.innerHTML = '<div style="text-align:center;padding:24px 10px;color:var(--text-muted);font-size:0.85em;opacity:0.7">No alerts triggered yet. All clear! ✓</div>';
                return;
            }
            el.innerHTML = alertHistory.slice(0, 20).map(a => {
                const col = a.severity === 'critical' ? '#FF3B30' : a.severity === 'warn' ? '#FFCC00' : '#34C759';
                const icon = a.severity === 'critical' ? '🔴' : a.severity === 'warn' ? '⚠️' : 'ℹ️';
                const time = new Date(a.ts).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
                return `<div style="display:flex;align-items:flex-start;gap:10px;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.05);">
                    <span style="font-size:1.1em;line-height:1.4">${icon}</span>
                    <div style="flex:1;min-width:0;">
                        <div style="font-size:0.82em;color:${col};font-weight:600;line-height:1.4">${a.msg}</div>
                        <div style="font-size:0.7em;color:var(--text-muted);margin-top:2px">${time}</div>
                    </div>
                </div>`;
            }).join('');
        }

        window.clearAlertHistory = function() {
            alertHistory.length = 0;
            localStorage.removeItem('ellaAlertHistory');
            // Also wipe from Firebase
            if (window.fbDB) setFirebasePath('alertHistory', null).catch(() => {});
            renderAlertHistory();
        };

        // Init alert history on load
        renderAlertHistory();

        // Patch checkAlerts to ALSO record into history & fire notifications
        const _origCheckAlerts = checkAlerts;
        window.checkAlerts = function(data) {
            if (!data) return;
            const now = Date.now();
            const tH  = parseFloat(localAlertThresholds.tempHigh) || 38.0;
            const hrH  = parseFloat(localAlertThresholds.hrHigh) || 105;
            const hrL  = parseFloat(localAlertThresholds.hrLow) || 50;
            const s2L  = parseFloat(localAlertThresholds.spo2Low) || 94;
            const aqiT = parseInt(localAlertThresholds.aqiPoor) || 4;

            let msg = '', sev = 'warn';
            if (data.bodyTemp > tH)                           { msg = `Fever detected: ${Number(data.bodyTemp).toFixed(1)}°C`; sev='critical'; }
            else if (data.heartRate > hrH)                    { msg = `High heart rate: ${Math.round(data.heartRate)} BPM`; sev='critical'; }
            else if (data.heartRate > 0 && data.heartRate < hrL) { msg = `Low heart rate: ${Math.round(data.heartRate)} BPM`; sev='warn'; }
            else if (data.spo2 > 70 && data.spo2 < s2L)      { msg = `Low SpO₂: ${Math.round(data.spo2)}% — breathe deep`; sev='warn'; }
            else if (data.aqi >= aqiT)                        { msg = `Poor air quality (AQI ${data.aqi}) — ventilate`; sev='info'; }

            if (msg) recordAlert(msg, sev);
            _origCheckAlerts(data);
        };

        // ── Browser Notification Permission ──
        window.requestBrowserNotifPermission = async function() {
            if (!('Notification' in window)) {
                showToast('Browser notifications not supported', 'error');
                return;
            }
            const perm = await Notification.requestPermission();
            const btn = document.getElementById('notifPermBtn');
            if (perm === 'granted') {
                showToast('✓ Browser alerts enabled!', 'success');
                if (btn) { btn.textContent = '✓ Alerts On'; btn.style.color = '#34C759'; }
            } else {
                showToast('Notification permission denied', 'error');
            }
        };

        // Auto-check permission state on load
        (function checkNotifState() {
            const btn = document.getElementById('notifPermBtn');
            if (!btn) return;
            if (!('Notification' in window)) { btn.style.display='none'; return; }
            if (Notification.permission === 'granted') {
                btn.textContent = '✓ Alerts On';
                btn.style.color = '#34C759';
            }
        })();

        // ── CSV Export ──
        window.exportCSVReport = function() {
            if (!localReadings || localReadings.length === 0) {
                showToast('No readings to export yet', 'info');
                return;
            }
            const header = 'Timestamp,DateTime,HeartRate_BPM,SpO2_pct,BodyTemp_C,EnvTemp_C,Humidity_pct,AQI,eCO2_ppm,TVOC_ppb,Source';
            const rows = localReadings.map(r => {
                const dt = r.timestamp ? new Date(r.timestamp).toISOString() : '';
                return [
                    r.timestamp || '',
                    dt,
                    r.heartRate || '',
                    r.spo2 || '',
                    r.bodyTemp != null ? Number(r.bodyTemp).toFixed(2) : '',
                    r.temperature != null ? Number(r.temperature).toFixed(2) : '',
                    r.humidity != null ? Math.round(r.humidity) : '',
                    r.aqi || '',
                    r.eco2 || '',
                    r.tvoc || '',
                    r.source || 'ESP32'
                ].join(',');
            });
            const csv = [header, ...rows].join('\n');
            const blob = new Blob([csv], {type:'text/csv'});
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'ELLA_Vitals_' + new Date().toISOString().slice(0,10) + '.csv';
            a.click();
            URL.revokeObjectURL(url);
            showToast('CSV exported — ' + localReadings.length + ' readings', 'success');
        };

        // ── 7-Day Analytics & Trend Computation ──
        function compute7DayStats() {
            const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
            const prev   = Date.now() - 14 * 24 * 60 * 60 * 1000;
            const week   = localReadings.filter(r => (r.timestamp||0) >= cutoff);
            const prevWk = localReadings.filter(r => (r.timestamp||0) >= prev && (r.timestamp||0) < cutoff);

            function avg(arr, key, min, max) {
                const vals = arr.map(r => r[key]).filter(v => v != null && v > min && v < max);
                return vals.length ? vals.reduce((s,v)=>s+v,0)/vals.length : null;
            }
            function delta(cur, pre) {
                if (cur == null || pre == null) return null;
                return ((cur - pre) / pre) * 100;
            }

            const hrNow  = avg(week, 'heartRate', 30, 220);
            const hrPrev = avg(prevWk, 'heartRate', 30, 220);
            const s2Now  = avg(week, 'spo2', 70, 100);
            const s2Prev = avg(prevWk, 'spo2', 70, 100);
            const tNow   = avg(week, 'bodyTemp', 30, 45);
            const tPrev  = avg(prevWk, 'bodyTemp', 30, 45);
            const aqNow  = avg(week, 'aqi', 0, 6);
            const aqPrev = avg(prevWk, 'aqi', 0, 6);

            function setAnalytic(valId, trendId, val, pct, unit, higherIsBad) {
                const el = document.getElementById(valId);
                const tr = document.getElementById(trendId);
                if (!el) return;
                if (val == null) { el.textContent = '--'; if(tr) tr.textContent = 'Insufficient data'; return; }
                el.textContent = (typeof val === 'number' && !Number.isInteger(val)) ? val.toFixed(1) + unit : Math.round(val) + unit;
                if (!tr) return;
                if (pct == null) { tr.textContent = 'vs. prev. week n/a'; return; }
                const arrow = pct > 0 ? '↑' : '↓';
                const goodUp = !higherIsBad;
                const isGood = (pct > 0 && goodUp) || (pct < 0 && !goodUp);
                tr.textContent = arrow + ' ' + Math.abs(pct).toFixed(1) + '% vs last week';
                tr.style.color = isGood ? '#34C759' : '#FF3B30';
            }

            setAnalytic('avg7HR',   'avg7HRTrend',   hrNow, delta(hrNow,hrPrev), ' BPM', false);
            setAnalytic('avg7Spo2', 'avg7Spo2Trend', s2Now, delta(s2Now,s2Prev), '%',    false);
            setAnalytic('avg7Temp', 'avg7TempTrend', tNow,  delta(tNow,tPrev),   '°C',   true);
            setAnalytic('avg7AQI',  'avg7AQITrend',  aqNow, delta(aqNow,aqPrev), '',     true);

            // Trend badges (dashboard header area)
            function setBadge(id, label, val, pct, unit, higherIsBad) {
                const el = document.getElementById(id);
                if (!el || val == null) { if(el) el.style.display='none'; return; }
                el.style.display = 'inline-flex';
                const arrow = pct == null ? '→' : pct > 1 ? '↑' : pct < -1 ? '↓' : '→';
                const cls   = pct == null ? 'flat' : pct > 1 ? (higherIsBad ? 'up' : 'down') : pct < -1 ? (higherIsBad ? 'down' : 'up') : 'flat';
                el.className = 'trend-badge ' + cls;
                const disp = (typeof val === 'number' && !Number.isInteger(val)) ? val.toFixed(1) : Math.round(val);
                el.innerHTML = `${label} ${arrow} ${disp}${unit}`;
            }
            setBadge('trendHRBadge',   'HR',   hrNow,  delta(hrNow,hrPrev),  ' BPM', false);
            setBadge('trendSpo2Badge', 'SpO₂', s2Now,  delta(s2Now,s2Prev),  '%',    false);
            setBadge('trendTempBadge', 'Temp', tNow,   delta(tNow,tPrev),    '°C',   true);
            setBadge('trendAQIBadge',  'AQI',  aqNow,  delta(aqNow,aqPrev),  '',     true);
        }

        // Run on load and after each vitals update
        compute7DayStats();
        const _origHandleVitals = handleVitalsUpdate;
        window.handleVitalsUpdate = function(data) {
            _origHandleVitals(data);
            compute7DayStats();
            generateInsights(data);
        };

        // ── AI Insight Generator (client-side, data-driven) ──
        function generateInsights(data) {
            const el = document.getElementById('insightText');
            if (!el) return;
            const hints = [];
            const hr = Number(data.heartRate||0);
            const s2 = Number(data.spo2||0);
            const bt = Number(data.bodyTemp||0);
            const aq = Number(data.aqi||0);
            const t  = Number(data.temperature||0);
            const hu = Number(data.humidity||0);
            const ec = Number(data.eco2||0);

            // HR insights
            if (hr > 0 && hr < 60)   hints.push(`💓 Resting HR of <strong>${hr} BPM</strong> is below normal range — ensure adequate hydration and rest.`);
            if (hr >= 60 && hr <= 80) hints.push(`💓 Resting HR of <strong>${hr} BPM</strong> is excellent — ideal for focused work.`);
            if (hr > 80 && hr <= 100) hints.push(`💓 HR at <strong>${hr} BPM</strong> — moderate resting rate. Consider a brief relaxation exercise.`);
            if (hr > 100)             hints.push(`⚠️ Heart rate elevated at <strong>${hr} BPM</strong> — try box breathing: 4s in, 4s hold, 4s out.`);

            // SpO2 insights
            if (s2 >= 97)             hints.push(`🫁 Oxygen saturation at <strong>${s2}%</strong> — exceptional lung perfusion.`);
            if (s2 >= 95 && s2 < 97)  hints.push(`🫁 SpO₂ at <strong>${s2}%</strong> — normal range.`);
            if (s2 >= 90 && s2 < 95)  hints.push(`⚠️ SpO₂ slightly low at <strong>${s2}%</strong> — take 5 deep diaphragmatic breaths now.`);
            if (s2 > 70 && s2 < 90)   hints.push(`🚨 Low oxygen at <strong>${s2}%</strong> — sit upright, breathe slowly, and contact a caregiver if persistent.`);

            // Body temp
            if (bt > 30 && bt < 36.0) hints.push(`🌡️ Body temperature <strong>${bt.toFixed(1)}°C</strong> — slightly cool. A warm drink may help.`);
            if (bt >= 36.0 && bt <= 37.2) hints.push(`🌡️ Temperature normal at <strong>${bt.toFixed(1)}°C</strong>.`);
            if (bt > 37.2 && bt <= 38.0)  hints.push(`🌡️ Mild fever: <strong>${bt.toFixed(1)}°C</strong> — rest, fluids, and monitor every hour.`);
            if (bt > 38.0)                 hints.push(`🚨 Fever detected: <strong>${bt.toFixed(1)}°C</strong> — cool compress, hydrate, contact physician if over 3h.`);

            // AQI / environment
            if (aq >= 1 && aq <= 2) hints.push(`🌿 Air quality excellent (AQI ${aq}) — ideal breathing conditions.`);
            if (aq === 3)           hints.push(`🌤️ Moderate air quality (AQI ${aq}) — open a window if possible.`);
            if (aq >= 4)            hints.push(`⚠️ Poor air quality (AQI ${aq}) — ventilate room immediately and limit physical exertion.`);

            // CO2 / TVOC
            if (ec > 1000 && ec <= 2000) hints.push(`🏠 eCO₂ at <strong>${ec} ppm</strong> — consider fresh-air ventilation.`);
            if (ec > 2000)               hints.push(`⚠️ High eCO₂ at <strong>${ec} ppm</strong> — poor ventilation. Open windows now.`);

            // Humidity
            if (hu > 0 && hu < 30)   hints.push(`💧 Low humidity (<strong>${Math.round(hu)}%</strong>) — keep hydrated; risk of dry airways.`);
            if (hu > 60)             hints.push(`💧 High humidity (<strong>${Math.round(hu)}%</strong>) — can worsen allergy symptoms.`);

            // Sleep correlation
            const sl = latestSleepHours ? latestSleepHours() : 0;
            if (sl > 0 && sl < 6)  hints.push(`😴 Only <strong>${sl.toFixed(1)}h</strong> of sleep logged — this may explain elevated HR or cognitive fog.`);
            if (sl >= 7 && sl <= 9) hints.push(`😴 Good sleep of <strong>${sl.toFixed(1)}h</strong> supports recovery and cognitive performance.`);

            if (!hints.length) hints.push('All vitals within acceptable range. Keep monitoring!');

            el.innerHTML = hints.join('<br><br>');
        }

        // ── Reminder Notification Scheduler (browser-side) ──
        // Checks every minute if a reminder time matches now
        (function startReminderClock() {
            function checkReminderTick() {
                if (!state || !state.reminders) return;
                const now = new Date();
                const hhmm = now.getHours().toString().padStart(2,'0') + ':' + now.getMinutes().toString().padStart(2,'0');
                state.reminders.forEach(r => {
                    if (r.time === hhmm && r.status !== 'fired_' + hhmm) {
                        r.status = 'fired_' + hhmm;
                        // Browser notification
                        if (Notification.permission === 'granted') {
                            try {
                                new Notification('E.L.L.A Reminder ⏰', {
                                    body: r.detail,
                                    icon: '/icons/icon-192x192.png',
                                    tag: 'ella-reminder-' + r.time
                                });
                            } catch(e) {}
                        }
                        showToast('⏰ ' + r.detail, 'info');
                        recordAlert('Reminder: ' + r.detail, 'info');
                        // Also send to robot if online
                        if (mqttConnected) sendCommand('speak', 'Reminder: ' + r.detail);
                    }
                });
            }
            setInterval(checkReminderTick, 30000); // check every 30s
            checkReminderTick();
        })();


        // ── HR vs SpO2 Correlation Chart ──
        let corrChart = null;
        (function initCorrChart() {
            const ctx = document.getElementById('corrChartCanvas');
            if (!ctx || typeof Chart === 'undefined') { setTimeout(initCorrChart, 800); return; }
            corrChart = new Chart(ctx, {
                type: 'scatter',
                data: {
                    datasets: [{
                        label: 'HR vs SpO₂',
                        data: [],
                        backgroundColor: 'rgba(26,140,255,0.55)',
                        borderColor: 'rgba(26,140,255,0.9)',
                        pointRadius: 4,
                        pointHoverRadius: 6
                    }]
                },
                options: {
                    responsive: true, maintainAspectRatio: false,
                    plugins: { legend: { display: false }, tooltip: {
                        callbacks: { label: ctx => `HR ${ctx.parsed.x} BPM, SpO₂ ${ctx.parsed.y}%` }
                    }},
                    scales: {
                        x: { title: { display: false }, ticks: { color: 'rgba(255,255,255,0.4)', font: {size:10} }, grid: { color: 'rgba(255,255,255,0.05)' } },
                        y: { min: 80, max: 100, title: { display: false }, ticks: { color: 'rgba(255,255,255,0.4)', font: {size:10} }, grid: { color: 'rgba(255,255,255,0.05)' } }
                    }
                }
            });
            rebuildCorrChart();
        })();

        function rebuildCorrChart() {
            if (!corrChart) return;
            const pairs = localReadings
                .filter(r => r.heartRate > 30 && r.heartRate < 220 && r.spo2 > 70 && r.spo2 <= 100)
                .slice(-200)
                .map(r => ({ x: r.heartRate, y: r.spo2 }));
            corrChart.data.datasets[0].data = pairs;
            corrChart.update('none');

            // Pearson correlation coefficient
            if (pairs.length >= 5) {
                const n = pairs.length;
                const xArr = pairs.map(p => p.x), yArr = pairs.map(p => p.y);
                const xMean = xArr.reduce((a,b)=>a+b,0)/n, yMean = yArr.reduce((a,b)=>a+b,0)/n;
                const num = xArr.reduce((s,x,i)=>s+(x-xMean)*(yArr[i]-yMean),0);
                const den = Math.sqrt(xArr.reduce((s,x)=>s+(x-xMean)**2,0) * yArr.reduce((s,y)=>s+(y-yMean)**2,0));
                const r = den ? (num/den).toFixed(3) : null;
                const badge = document.getElementById('corrCoeffBadge');
                if (badge && r) {
                    const rNum = parseFloat(r);
                    const col = Math.abs(rNum) > 0.7 ? '#FF3B30' : Math.abs(rNum) > 0.4 ? '#FFCC00' : '#34C759';
                    badge.textContent = 'r = ' + r;
                    badge.style.color = col;
                }
            }
        }
        // Rebuild correlation chart after each vitals batch
        const _origComputeStats = compute7DayStats;
        window.compute7DayStats = function() {
            _origComputeStats();
            rebuildCorrChart();
            renderAcuityHistoryTable();
        };

        // ── Acuity History Table ──
        window.renderAcuityHistoryTable = function() {
            const el = document.getElementById('acuityHistoryTable');
            if (!el) return;
            const stored = JSON.parse(localStorage.getItem('ellaAcuityHistory') || '[]');
            if (!stored.length) return;
            const rows = [...stored].reverse().slice(0, 15).map(s => {
                const dt = new Date(parseInt(s.ts || s.timestamp || 0)).toLocaleString([], {month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
                const col = s.score >= 80 ? '#2ECC71' : s.score >= 60 ? '#FFCC00' : '#FF3B30';
                const corr = s.correctCount != null ? s.correctCount + '/3' : '--';
                const lat  = s.avgLatencyMs ? Math.round(s.avgLatencyMs / 1000) + 's' : '--';
                return `<tr style="border-bottom:1px solid rgba(255,255,255,0.04)">
                    <td style="padding:8px 10px;color:var(--text-muted);font-size:0.8em;white-space:nowrap">${dt}</td>
                    <td style="padding:8px 10px;font-weight:800;font-family:var(--font-data);color:${col};font-size:1.05em">${s.score}</td>
                    <td style="padding:8px 10px;color:var(--text-muted);font-size:0.8em">${corr}</td>
                    <td style="padding:8px 10px;color:var(--text-muted);font-size:0.8em">${lat}</td>
                </tr>`;
            }).join('');
            el.innerHTML = `<table style="width:100%;border-collapse:collapse">
                <thead><tr style="color:var(--text-muted);font-size:0.72em;font-weight:700;text-transform:uppercase;letter-spacing:0.06em">
                    <th style="padding:6px 10px;text-align:left">Session</th>
                    <th style="padding:6px 10px;text-align:left">Score</th>
                    <th style="padding:6px 10px;text-align:left">Correct</th>
                    <th style="padding:6px 10px;text-align:left">Avg Latency</th>
                </tr></thead>
                <tbody>${rows}</tbody>
            </table>`;
        };

        // Patch acuity MQTT handler to also persist to localStorage
        const _origAcuityHandler = window.rebuildAcuityChart;
        window.rebuildAcuityChart = function(logs) {
            if (_origAcuityHandler) _origAcuityChart(logs);
            // Persist acuity sessions for history table
            if (logs && logs.length) {
                localStorage.setItem('ellaAcuityHistory', JSON.stringify(logs));
                renderAcuityHistoryTable();
            }
        };
        // Also hook into Firebase acuity listener
        if (window.fbDB) {
            try {
                const acuityRef = fbRef(fbDB, 'stats/acuity');
                fbOnValue(acuityRef, snap => {
                    const raw = snap.val();
                    if (!raw) return;
                    const arr = Object.entries(raw).map(([ts, v]) => ({ ts, ...v }))
                                      .sort((a,b) => a.ts - b.ts);
                    localStorage.setItem('ellaAcuityHistory', JSON.stringify(arr));
                    renderAcuityHistoryTable();
                    if (window.rebuildAcuityChart) {
                        const logs = arr.map(e => ({ timestamp: parseInt(e.ts), score: e.score, ...e }));
                        window.rebuildAcuityChart(logs);
                    }
                });
            } catch(e) { console.warn('[Acuity] Firebase listener failed', e); }
        }
        renderAcuityHistoryTable();

        // ── sendAIMessage patch removed (vitals now passed cleanly in POST body telemetry) ──

        window.exportHealthReport = function () {
            const now = new Date();
            let report = '═══════════════════════════════════════\n';
            report += '   E.L.L.A HEALTH REPORT\n';
            report += '   Generated: ' + now.toLocaleDateString() + ' ' + now.toLocaleTimeString() + '\n';
            report += '═══════════════════════════════════════\n\n';

            const d = latestReadings;
            report += '── VITAL SIGNS ──\n';
            report += '  Heart Rate:    ' + (d.heartRate || '--') + ' BPM\n';
            report += '  SpO2:          ' + (d.spo2 || '--') + '%\n';
            report += '  Body Temp:     ' + (d.bodyTemp ? Number(d.bodyTemp).toFixed(1) + '°C' : '--') + '\n\n';

            report += '── ENVIRONMENT ──\n';
            report += '  Room Temp:     ' + (d.temperature ? Number(d.temperature).toFixed(1) + '°C' : '--') + '\n';
            report += '  Humidity:      ' + (d.humidity ? Math.round(d.humidity) + '%' : '--') + '\n';
            report += '  AQI:           ' + (d.aqi || '--') + '\n';
            report += '  eCO2:          ' + (d.eco2 || '--') + ' ppm\n';
            report += '  TVOC:          ' + (d.tvoc || '--') + ' ppb\n\n';

            // Health score
            const scoreEl = document.getElementById('healthScore');
            const badgeEl = document.getElementById('healthBadge');
            report += '── HEALTH SCORE ──\n';
            report += '  Score: ' + (scoreEl ? scoreEl.textContent : '--') + '\n';
            report += '  Status: ' + (badgeEl ? badgeEl.textContent : '--') + '\n\n';

            report += '═══════════════════════════════════════\n';
            report += '  Powered by E.L.L.A Cloud AI\n';
            report += '  Dynamic Technologies\n';
            report += '═══════════════════════════════════════\n';

            // Download as text file
            const blob = new Blob([report], { type: 'text/plain' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'ELLA_Health_Report_' + now.toISOString().slice(0, 10) + '.txt';
            a.click();
            URL.revokeObjectURL(url);
        };
    