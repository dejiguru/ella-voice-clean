#!/usr/bin/env python3
"""Injects new feature blocks into the EllaBox dashboard HTML file."""

import re, sys

SRC = '/home/dejiguru/Arduino/ellabox/dashboard/index.html'

with open(SRC, 'r', encoding='utf-8') as f:
    html = f.read()

# ─────────────────────────────────────────────────────────────────────
# INJECTION 1 — Replace the static Daily Insight paragraph with a
#               richer AI Insight card that auto-updates with real data
#               and adds a Trend Strip + Export CSV button below the
#               overview section.
# ─────────────────────────────────────────────────────────────────────
OLD1 = '''                        <p class="body-md text-on-surface-variant max-w-3xl leading-relaxed text-sm" id="healthInsights">
                            Waiting for sensor readings to generate physiological AI insights...
                        </p>'''

NEW1 = '''                        <div id="healthInsights" class="body-md text-on-surface-variant max-w-3xl leading-relaxed text-sm">
                            <span id="insightText" style="opacity:0.7;">Waiting for sensor readings to generate insights…</span>
                        </div>
                        <!-- Trend strip & actions -->
                        <div class="flex flex-wrap items-center gap-3 mt-5 pt-4" style="border-top:1px solid rgba(255,255,255,0.06)">
                            <div id="trendHRBadge"  class="trend-badge" style="display:none"></div>
                            <div id="trendSpo2Badge" class="trend-badge" style="display:none"></div>
                            <div id="trendTempBadge" class="trend-badge" style="display:none"></div>
                            <div id="trendAQIBadge"  class="trend-badge" style="display:none"></div>
                            <button onclick="exportCSVReport()" style="margin-left:auto;padding:8px 18px;border-radius:30px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.1);color:var(--text-muted);font-size:0.78em;font-weight:700;cursor:pointer;display:flex;align-items:center;gap:6px;transition:all 0.2s;" onmouseover="this.style.background='rgba(var(--primary-rgb),0.15)'" onmouseout="this.style.background='rgba(255,255,255,0.06)'">
                                <svg viewBox="0 0 24 24" style="width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                                Export CSV
                            </button>
                            <button onclick="requestBrowserNotifPermission()" id="notifPermBtn" style="padding:8px 18px;border-radius:30px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.1);color:var(--text-muted);font-size:0.78em;font-weight:700;cursor:pointer;display:flex;align-items:center;gap:6px;transition:all 0.2s;" onmouseover="this.style.background='rgba(var(--primary-rgb),0.15)'" onmouseout="this.style.background='rgba(255,255,255,0.06)'">
                                <svg viewBox="0 0 24 24" style="width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
                                Enable Alerts
                            </button>
                        </div>'''

# ─────────────────────────────────────────────────────────────────────
# INJECTION 2 — Add a 7-Day Analytics summary bar just below the
#               overview performance grid (before </section>)
# ─────────────────────────────────────────────────────────────────────
OLD2 = '''                <div class="flex flex-wrap gap-2 mt-6 pt-5 border-t border-white/[0.06]">
                    <button class="trend-pill active" data-range="today" onclick="setTrendRange('today', this)">Today</button>
                    <button class="trend-pill" data-range="week" onclick="setTrendRange('week', this)">7 Days</button>
                    <button class="trend-pill" data-range="month" onclick="setTrendRange('month', this)">30 Days</button>
                    <button class="trend-pill" data-range="six" onclick="setTrendRange('six', this)">6 Months</button>
                </div>
            </section>'''

NEW2 = '''                <div class="flex flex-wrap gap-2 mt-6 pt-5 border-t border-white/[0.06]">
                    <button class="trend-pill active" data-range="today" onclick="setTrendRange('today', this)">Today</button>
                    <button class="trend-pill" data-range="week" onclick="setTrendRange('week', this)">7 Days</button>
                    <button class="trend-pill" data-range="month" onclick="setTrendRange('month', this)">30 Days</button>
                    <button class="trend-pill" data-range="six" onclick="setTrendRange('six', this)">6 Months</button>
                </div>

                <!-- 7-Day Analytics Bar -->
                <div id="sevenDayBar" class="grid grid-cols-2 md:grid-cols-4 gap-3 mt-5 pt-4" style="border-top:1px solid rgba(255,255,255,0.06)">
                    <div class="neumorphic-inset rounded-2xl p-4 flex flex-col gap-1">
                        <div style="font-size:0.7em;font-weight:700;letter-spacing:0.08em;color:var(--text-muted);text-transform:uppercase">7d Avg HR</div>
                        <div id="avg7HR" style="font-size:1.5em;font-weight:800;font-family:var(--font-data);color:var(--text-main)">--</div>
                        <div id="avg7HRTrend" style="font-size:0.72em;color:var(--text-muted)">No data yet</div>
                    </div>
                    <div class="neumorphic-inset rounded-2xl p-4 flex flex-col gap-1">
                        <div style="font-size:0.7em;font-weight:700;letter-spacing:0.08em;color:var(--text-muted);text-transform:uppercase">7d Avg SpO2</div>
                        <div id="avg7Spo2" style="font-size:1.5em;font-weight:800;font-family:var(--font-data);color:var(--text-main)">--</div>
                        <div id="avg7Spo2Trend" style="font-size:0.72em;color:var(--text-muted)">No data yet</div>
                    </div>
                    <div class="neumorphic-inset rounded-2xl p-4 flex flex-col gap-1">
                        <div style="font-size:0.7em;font-weight:700;letter-spacing:0.08em;color:var(--text-muted);text-transform:uppercase">7d Avg Temp</div>
                        <div id="avg7Temp" style="font-size:1.5em;font-weight:800;font-family:var(--font-data);color:var(--text-main)">--</div>
                        <div id="avg7TempTrend" style="font-size:0.72em;color:var(--text-muted)">No data yet</div>
                    </div>
                    <div class="neumorphic-inset rounded-2xl p-4 flex flex-col gap-1">
                        <div style="font-size:0.7em;font-weight:700;letter-spacing:0.08em;color:var(--text-muted);text-transform:uppercase">7d Avg AQI</div>
                        <div id="avg7AQI" style="font-size:1.5em;font-weight:800;font-family:var(--font-data);color:var(--text-main)">--</div>
                        <div id="avg7AQITrend" style="font-size:0.72em;color:var(--text-muted)">No data yet</div>
                    </div>
                </div>
            </section>'''

# ─────────────────────────────────────────────────────────────────────
# INJECTION 3 — Add Alert History panel to the reminders tab, right
#               after the existing <h1>Smart Reminders</h1> section.
# ─────────────────────────────────────────────────────────────────────
OLD3 = '''        <div class="tab-content" id="tab-reminders">
            <div class="text-left mb-6">
                <h1 class="text-3xl font-extrabold text-on-surface tracking-tight">Smart Reminders</h1>
                <p class="text-sm text-outline mt-1 font-medium">Schedule alerts and coordinate medication intake.</p>
            </div>'''

NEW3 = '''        <div class="tab-content" id="tab-reminders">
            <div class="text-left mb-6">
                <h1 class="text-3xl font-extrabold text-on-surface tracking-tight">Smart Reminders</h1>
                <p class="text-sm text-outline mt-1 font-medium">Schedule alerts and coordinate medication intake.</p>
            </div>

            <!-- Alert History Panel -->
            <div class="rounded-3xl p-6 neumorphic-outset mb-6">
                <div class="flex justify-between items-center pb-3 mb-3" style="border-bottom:1px solid rgba(255,255,255,0.06)">
                    <div>
                        <h3 style="font-size:1.05em;font-weight:800;color:var(--primary-color);text-transform:uppercase;letter-spacing:0.07em;">Alert History</h3>
                        <p style="font-size:0.78em;color:var(--text-muted);margin-top:2px;">Health alerts triggered today</p>
                    </div>
                    <button onclick="clearAlertHistory()" style="font-size:0.75em;color:var(--text-muted);background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);padding:6px 14px;border-radius:20px;cursor:pointer;font-weight:700;">Clear</button>
                </div>
                <div id="alertHistoryList" style="max-height:220px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;">
                    <div style="text-align:center;padding:24px 10px;color:var(--text-muted);font-size:0.85em;opacity:0.7">No alerts triggered yet. All clear! ✓</div>
                </div>
            </div>'''

# ─────────────────────────────────────────────────────────────────────
# INJECTION 4 — Add the new JS feature block just before the closing
#               </script> of the main script block
# ─────────────────────────────────────────────────────────────────────
NEW_JS = '''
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

        function recordAlert(msg, severity) {
            const entry = { msg, severity: severity || 'warn', ts: Date.now() };
            alertHistory.unshift(entry);
            if (alertHistory.length > MAX_ALERT_HISTORY) alertHistory.pop();
            localStorage.setItem('ellaAlertHistory', JSON.stringify(alertHistory));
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
            else if (data.heartRate > hrH)                    { msg = `High heart rate: ${data.heartRate} BPM`; sev='critical'; }
            else if (data.heartRate > 0 && data.heartRate < hrL) { msg = `Low heart rate: ${data.heartRate} BPM`; sev='warn'; }
            else if (data.spo2 > 70 && data.spo2 < s2L)      { msg = `Low SpO₂: ${data.spo2}% — breathe deep`; sev='warn'; }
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
            const csv = [header, ...rows].join('\\n');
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
'''

OLD4 = '''        window.exportHealthReport = function () {'''
NEW4 = NEW_JS + '\n        window.exportHealthReport = function () {'

# ─────────────────────────────────────────────────────────────────────
# Apply substitutions (only if target string found)
# ─────────────────────────────────────────────────────────────────────
changes = [
    ('Insight paragraph', OLD1, NEW1),
    ('7-Day bar section', OLD2, NEW2),
    ('Alert History panel', OLD3, NEW3),
    ('JS feature block', OLD4, NEW4),
]

for name, old, new in changes:
    if old in html:
        html = html.replace(old, new, 1)
        print(f'  ✓  Applied: {name}')
    else:
        print(f'  ✗  NOT FOUND (check anchor): {name}', file=sys.stderr)

with open(SRC, 'w', encoding='utf-8') as f:
    f.write(html)

print(f'Done. File size: {len(html):,} bytes')
