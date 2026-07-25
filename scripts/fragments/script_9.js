
        if ('serviceWorker' in navigator) {
            window.addEventListener('load', () => {
                navigator.serviceWorker.register('/sw.js')
                    .then(registration => {
                        console.log('ServiceWorker registration successful with scope: ', registration.scope);
                    })
                    .catch(err => {
                        console.log('ServiceWorker registration failed: ', err);
                    });
            });
        }

        // PWA Install Logic
        let deferredPrompt;
        const installBtn = document.getElementById('installBtn');

        window.addEventListener('beforeinstallprompt', (e) => {
            // Prevent Chrome 67 and earlier from automatically showing the prompt
            e.preventDefault();
            // Stash the event so it can be triggered later.
            deferredPrompt = e;
            // Update UI notify the user they can add to home screen
            installBtn.style.display = 'flex';

            installBtn.addEventListener('click', (e) => {
                // hide our install button
                installBtn.style.display = 'none';
                // Show the prompt
                deferredPrompt.prompt();
                // Wait for the user to respond to the prompt
                deferredPrompt.userChoice.then((choiceResult) => {
                    if (choiceResult.outcome === 'accepted') {
                        console.log('User accepted the A2HS prompt');
                    } else {
                        console.log('User dismissed the A2HS prompt');
                    }
                    deferredPrompt = null;
                });
            });
        });

        window.addEventListener('appinstalled', (event) => {
            console.log('ELLA Cloud was installed.');
            installBtn.style.display = 'none';
        });

        // Hide if already in standalone mode
        if (window.matchMedia('(display-mode: standalone)').matches) {
            installBtn.style.display = 'none';
        }

        // PIN LOCK SYSTEM (REMOVED)

        // ═══════════════════════════════════════════
        // ROBOT CONTROL SYSTEM (Joysticks & Commands)
        // ═══════════════════════════════════════════
        function vibrate(ms) {
            if (navigator.vibrate) navigator.vibrate(ms);
        }

        function setupJoystick(joystickId, handleId, axis) {
            const joystick = document.getElementById(joystickId);
            const handle = document.getElementById(handleId);
            const statusEl = document.getElementById('motorCommandStatus');
            let isDragging = false;
            let currentCommand = 'STOP';
            let lastCommandSentAt = 0;

            function sendMotorCommand(cmd) {
                const now = Date.now();
                if (cmd !== currentCommand || now - lastCommandSentAt > 80) {
                    currentCommand = cmd;
                    lastCommandSentAt = now;
                    statusEl.textContent = cmd;
                    const localIp = localStorage.getItem('ellaLocalIp');
                    if (window.AndroidBridge && window.AndroidBridge.sendUDP && localIp) {
                        window.AndroidBridge.sendUDP(localIp, 8888, cmd);
                        if (window.AndroidBridge.triggerHaptic) {
                            window.AndroidBridge.triggerHaptic(10);
                        }
                    } else {
                        sendCommand('motor', cmd);
                    }
                    vibrate(10);
                }
            }

            const onPointerDown = (e) => {
                isDragging = true;
                joystick.setPointerCapture(e.pointerId);
                handle.style.transition = 'none';
                onPointerMove(e);
            };

            const onPointerMove = (e) => {
                if (!isDragging) return;
                const rect = joystick.getBoundingClientRect();
                let x = e.clientX - rect.left - rect.width / 2;
                let y = e.clientY - rect.top - rect.height / 2;
                const maxMove = (rect.width / 2) - (handle.offsetWidth / 2) - 5;
                const distance = Math.sqrt(x * x + y * y);

                if (distance > maxMove) {
                    const angle = Math.atan2(y, x);
                    x = Math.cos(angle) * maxMove;
                    y = Math.sin(angle) * maxMove;
                }

                handle.style.transform = `translate(calc(-50% + ${x}px), calc(-50% + ${y}px))`;

                const threshold = maxMove * 0.3;
                let command = 'STOP';
                if (axis === 'vertical') {
                    if (y < -threshold) command = 'FORWARD';
                    else if (y > threshold) command = 'BACKWARD';
                } else {
                    if (x < -threshold) command = 'LEFT';
                    else if (x > threshold) command = 'RIGHT';
                }
                sendMotorCommand(command);
            };

            const onPointerUp = (e) => {
                isDragging = false;
                joystick.releasePointerCapture(e.pointerId);
                handle.style.transition = 'transform 0.2s ease-out';
                handle.style.transform = 'translate(-50%, -50%)';
                sendMotorCommand('STOP');
            };

            joystick.addEventListener('pointerdown', onPointerDown);
            joystick.addEventListener('pointermove', onPointerMove);
            joystick.addEventListener('pointerup', onPointerUp);
            joystick.addEventListener('pointercancel', onPointerUp);
        }

        window.sendDirectMotor = function (cmd) {
            const localIp = localStorage.getItem('ellaLocalIp');
            if (window.AndroidBridge && window.AndroidBridge.sendUDP && localIp) {
                window.AndroidBridge.sendUDP(localIp, 8888, cmd);
                if (window.AndroidBridge.triggerHaptic) {
                    window.AndroidBridge.triggerHaptic(15);
                }
            } else {
                sendCommand('motor', cmd);
            }
            vibrate(15);
            document.getElementById('motorCommandStatus').textContent = cmd;
        };

        window.toggleRobotMode = function (mode, active) {
            if (mode === 'ai') {
                sendCommand('systemMode', active ? "AI" : "NORMAL");
            } else if (mode === 'guard') {
                sendCommand('guard', active);
            }
            vibrate(20);
        };

        let speedWriteTimer = null;
        let pendingSpeedValue = null;

        function queueSpeedUpdate(scaled) {
            pendingSpeedValue = scaled;
            if (speedWriteTimer) return;
            speedWriteTimer = setTimeout(() => {
                const localIp = localStorage.getItem('ellaLocalIp');
                if (window.AndroidBridge && window.AndroidBridge.sendUDP && localIp) {
                    window.AndroidBridge.sendUDP(localIp, 8888, "SPEED:" + pendingSpeedValue);
                } else {
                    sendCommand('speed', pendingSpeedValue);
                }
                speedWriteTimer = null;
            }, 90);
        }

        window.updateSpeedValue = function (val) {
            document.getElementById('speedValueDisplay').textContent = val + '%';
            const scaled = Math.round(parseInt(val) / 100 * 255);
            queueSpeedUpdate(scaled);
        };

        window.setSpeed = function (val) {
            document.getElementById('motorSpeedSlider').value = val;
            window.updateSpeedValue(val);
            document.querySelectorAll('.speed-presets button').forEach(btn => {
                const isActive = parseInt(btn.dataset.speed) === parseInt(val);
                btn.style.background = isActive ? 'var(--primary-color)' : 'var(--bg-color)';
                btn.style.color = isActive ? 'white' : 'var(--text-muted)';
            });
        };

        window.sendTTS = function () {
            const input = document.getElementById('ttsInput');
            if (!input || !input.value.trim()) return;
            sendCommand('speak', input.value.trim());
            input.value = '';
            vibrate(15);
        };

        window.toggleAutoAvoid = function (btn) {
            const isActive = btn.classList.toggle('active');
            sendCommand('autoAvoid', isActive);
            btn.style.background = isActive ? 'var(--primary-color)' : 'var(--card-bg)';
            btn.style.borderColor = isActive ? 'var(--primary-color)' : 'var(--card-border)';
            btn.style.color = isActive ? 'white' : 'var(--text-main)';
            vibrate(20);
        };

        // Init Joysticks — using leftJoystick/leftHandle (vertical) and rightJoystick/rightHandle (horizontal)
        if (document.getElementById('leftJoystick')) {
            setupJoystick('leftJoystick', 'leftHandle', 'vertical');
            setupJoystick('rightJoystick', 'rightHandle', 'horizontal');
        }

        // Reminder Alarm Engine (checks every 15s to announce matching time slot)
        let lastFiredTimeStr = '';
        setInterval(() => {
            const now = new Date();
            const hrs = String(now.getHours()).padStart(2, '0');
            const mins = String(now.getMinutes()).padStart(2, '0');
            const currentTimeStr = `${hrs}:${mins}`;

            if (currentTimeStr === lastFiredTimeStr) return; // Already fired this minute

            if (state.reminders && state.reminders.length > 0) {
                state.reminders.forEach(r => {
                    if (r.time === currentTimeStr) {
                        lastFiredTimeStr = currentTimeStr;
                        const alertMsg = `Reminder: ${r.detail}`;
                        sendCommand('speak', alertMsg);
                        if (typeof addChatBubble === 'function') addChatBubble('assistant', "[REMINDER] " + alertMsg);
                    }
                });
            }
        }, 15000);

        // Native context menu preventer to eliminate browser popups
        window.addEventListener('contextmenu', e => {
            const tag = e.target.tagName;
            if (tag !== 'INPUT' && tag !== 'TEXTAREA' && !e.target.isContentEditable) {
                e.preventDefault();
            }
        });
    