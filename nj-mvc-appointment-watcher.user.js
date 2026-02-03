// ==UserScript==
// @name         NJ MVC Appointment Watcher
// @namespace    http://tampermonkey.net/
// @version      2.0
// @description  Monitors NJ MVC appointments, highlights preferred locations, and alerts when earlier time slots become available.
// @author       hp
// @match        https://telegov.njportal.com/njmvc/AppointmentWizard/*
// @updateURL    https://raw.githubusercontent.com/heminp16/nj-mvc-appointment-watcher/main/nj-mvc-appointment-watcher.user.js
// @downloadURL  https://raw.githubusercontent.com/heminp16/nj-mvc-appointment-watcher/main/nj-mvc-appointment-watcher.user.js
// @grant        none
// ==/UserScript==


(function () {
    'use strict';

    const STORAGE_KEYS = {
        AUTOFILL: 'dmvAutofillData',
        NEARBY: 'dmvNearbyLocations',
        APPOINTMENTS: 'dmvLocationAppointments',
        AUTORELOAD: 'autoReloadEnabled',
        PROFILE_OPEN: 'dmvProfileOpen'
    };

    let reloadTimer = null;
    let isEditingProfile = false;

    // ---------- CONFIG: DEFAULTS ----------
    let autofillData = {
        firstName: 'first_name',
        lastName: 'last_name',
        email: 'email@gmail.com',
        phone: '555-555-5555',
        driverLicense: 'A00000000000000'
    };

    let nearbyLocations = [
        'Wayne',
        'Randolph'
    ];

    // locationName -> { hasAppointments: boolean, nextAvailable: string | null }
    let appointmentState = {};


    // CSS
    const style = document.createElement('style');
    style.textContent = `
        #dmvProfile {
            font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif;
        }

        #dmvProfile label {
            font-size: 13px;
            font-weight: 600;
            color: #333;
            margin-bottom: 3px;
            display: block;
        }

        #dmvProfile input,
        #dmvProfile textarea {
            font-size: 14px;
            line-height: 1.4;
            padding: 6px 8px;
            border-radius: 6px;
            border: 1px solid #bbb;
            box-sizing: border-box;
        }

        #dmvProfile input:focus,
        #dmvProfile textarea:focus {
            outline: none;
            border-color: #007bff;
            box-shadow: 0 0 0 1px rgba(0, 123, 255, 0.3);
        }

        #dmvProfileHeader {
            font-size: 14px;
        }

        #dmvProfileSaveBtn {
            font-size: 14px;
            padding: 8px;
        }

        #dmvNearbyDropdown label:hover {
            background: #eef4ff;
            border-radius: 4px;
        }

        #dmvNearbyDropdown input[type="checkbox"] {
            transform: scale(1.1);
        }
    `;
    document.head.appendChild(style);





    // ---------- LOAD / SAVE HELPERS ----------
    function getAllMvcLocations() {
        const cards = document.querySelectorAll('.locationCard');
        const names = new Set();

        cards.forEach(card => {
            const header = card.querySelector('.AppointcardHeader');
            const name = header?.innerText?.split('\n')[0]?.trim();
            if (name) {
                names.add(name);
            }
        });

        return Array.from(names).sort();
    }

    function loadConfigFromStorage() {
        try {
            const storedAutofill = localStorage.getItem(STORAGE_KEYS.AUTOFILL);
            if (storedAutofill) {
                const parsed = JSON.parse(storedAutofill);
                if (parsed && typeof parsed === 'object') {
                    autofillData = { ...autofillData, ...parsed };
                }
            }
        } catch (e) {
            console.warn('Failed to load autofillData from storage', e);
        }

        try {
            const storedNearby = localStorage.getItem(STORAGE_KEYS.NEARBY);
            if (storedNearby) {
                const parsed = JSON.parse(storedNearby);
                if (Array.isArray(parsed)) {
                    nearbyLocations = parsed;
                }
            }
        } catch (e) {
            console.warn('Failed to load nearbyLocations from storage', e);
        }

        try {
            const storedAppts = localStorage.getItem(STORAGE_KEYS.APPOINTMENTS);
            if (storedAppts) {
                const parsed = JSON.parse(storedAppts);
                if (parsed && typeof parsed === 'object') {
                    appointmentState = parsed;
                }
            }
        } catch (e) {
            console.warn('Failed to load appointment state', e);
        }
    }

    function saveAutofillToStorage() {
        try {
            localStorage.setItem(STORAGE_KEYS.AUTOFILL, JSON.stringify(autofillData));
        } catch (e) {
            console.warn('Failed to save autofillData', e);
        }
    }

    function saveNearbyToStorage() {
        try {
            localStorage.setItem(STORAGE_KEYS.NEARBY, JSON.stringify(nearbyLocations));
        } catch (e) {
            console.warn('Failed to save nearbyLocations', e);
        }
    }

    function saveAppointmentStateToStorage() {
        try {
            localStorage.setItem(STORAGE_KEYS.APPOINTMENTS, JSON.stringify(appointmentState));
        } catch (e) {
            console.warn('Failed to save appointment state', e);
        }
    }

    // Initial load
    loadConfigFromStorage();

    let lastSeenLocations = new Set(); // kept if you ever want to reuse; not used for ding logic now

    let autoReloadEnabled = localStorage.getItem(STORAGE_KEYS.AUTORELOAD);
    if (autoReloadEnabled === null) {
        autoReloadEnabled = true;
        localStorage.setItem(STORAGE_KEYS.AUTORELOAD, 'true');
    } else {
        autoReloadEnabled = autoReloadEnabled !== 'false';
    }

    const waitForElement = (selector, callback, interval = 500, timeout = 10000) => {
        const start = Date.now();
        const timer = setInterval(() => {
            const el = document.querySelector(selector);
            if (el) {
                clearInterval(timer);
                callback(el);
            } else if (Date.now() - start > timeout) {
                clearInterval(timer);
                console.warn('Timed out:', selector);
            }
        }, interval);
    };

    function playBeep() {
        const audio = new Audio('https://actions.google.com/sounds/v1/alarms/beep_short.ogg');
        audio.volume = 1;
        audio.play();
    }

    // Parse date like "01/29/2026 09:15 AM"
    function parseAppointmentDate(dateStr) {
        if (!dateStr) return null;
        const d = new Date(dateStr);
        if (isNaN(d.getTime())) {
            return null;
        }
        return d;
    }

    // ---------- PROFILE UI ----------
    function buildProfileHtml() {
        const isOpen = localStorage.getItem(STORAGE_KEYS.PROFILE_OPEN) !== 'false';
        const allLocations = getAllMvcLocations();

        return `
            <div id="dmvProfile" style="
                border: 1px solid #bbb;
                border-radius: 8px;
                background: #ffffff;
                margin-bottom: 12px;
                overflow: hidden;
            ">
                <div id="dmvProfileHeader" style="
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    padding: 10px 12px;
                    background: #f1f1f1;
                    cursor: pointer;
                    font-weight: bold;
                ">
                    <span>👤 Profile</span>
                    <span id="dmvProfileToggle">${isOpen ? '▾' : '▸'}</span>
                </div>

                <div id="dmvProfileBody" style="
                    padding: 12px;
                    display: ${isOpen ? 'block' : 'none'};
                ">
                    <div style="
                        display: grid;
                        grid-template-columns: 1fr 1fr;
                        gap: 8px;
                        margin-bottom: 10px;
                    ">
                        <div>
                            <label>First Name</label>
                            <input id="dmvFirstName" value="${autofillData.firstName || ''}">
                        </div>
                        <div>
                            <label>Last Name</label>
                            <input id="dmvLastName" value="${autofillData.lastName || ''}">
                        </div>
                        <div>
                            <label>Email</label>
                            <input id="dmvEmail" type="email" value="${autofillData.email || ''}">
                        </div>
                        <div>
                            <label>Phone</label>
                            <input id="dmvPhone" value="${autofillData.phone || ''}">
                        </div>
                        <div style="grid-column: span 2;">
                            <label>License #</label>
                            <input id="dmvDL" value="${autofillData.driverLicense || ''}">
                        </div>
                    </div>

                    <label>Nearby Locations</label>
                    <div id="dmvNearbyDropdown" style="
                        border: 1px solid #bbb;
                        border-radius: 6px;
                        padding: 6px;
                        max-height: 160px;
                        overflow-y: auto;
                        margin-bottom: 10px;
                        background: #fafafa;
                    ">
                        ${allLocations.map(loc => `
                            <label style="
                                display: flex;
                                align-items: center;
                                gap: 8px;
                                margin-bottom: 4px;
                                cursor: pointer;
                            ">
                                <input type="checkbox" value="${loc}"
                                    ${nearbyLocations.includes(loc) ? 'checked' : ''}>
                                <span>${loc}</span>
                            </label>
                        `).join('')}
                    </div>


                    <button id="dmvProfileSaveBtn" style="
                        width: 100%;
                        font-weight: bold;
                        border-radius: 4px;
                        background: #007bff;
                        color: white;
                        border: none;
                        cursor: pointer;
                    ">
                        Save Profile
                    </button>
                </div>
            </div>
        `;
    }


    function wireProfileEvents(summaryDiv) {
        const header = summaryDiv.querySelector('#dmvProfileHeader');
        const body = summaryDiv.querySelector('#dmvProfileBody');
        const toggle = summaryDiv.querySelector('#dmvProfileToggle');

        if (header && body && toggle) {
            header.addEventListener('click', () => {
                const isOpen = body.style.display !== 'none';
                body.style.display = isOpen ? 'none' : 'block';
                toggle.textContent = isOpen ? '▸' : '▾';
                localStorage.setItem(STORAGE_KEYS.PROFILE_OPEN, isOpen ? 'false' : 'true');
            });
        }

        const profile = summaryDiv.querySelector('#dmvProfile');
        if (!profile) return;

        const pauseReload = () => {
            isEditingProfile = true;
            if (reloadTimer) {
                clearTimeout(reloadTimer);
                reloadTimer = null;
            }
            console.log('[DMV] Editing profile – auto-reload paused');
        };

        const resumeReload = () => {
            isEditingProfile = false;
            console.log('[DMV] Profile editing finished – auto-reload resumed');
            pollAppointmentsWithReload();
        };

        // Pause on ANY interaction
        profile.addEventListener('focusin', pauseReload);
        profile.addEventListener('mousedown', pauseReload);
        profile.addEventListener('keydown', pauseReload);

        // Resume only when leaving profile
        profile.addEventListener('focusout', () => {
            // Small delay to allow focus to move between fields
            setTimeout(() => {
                if (!profile.contains(document.activeElement)) {
                    resumeReload();
                }
            }, 300);
        });

        // Existing save logic (unchanged)
        const saveBtn = summaryDiv.querySelector('#dmvProfileSaveBtn');
        if (!saveBtn) return;

        saveBtn.addEventListener('click', () => {
            pauseReload();

            const firstNameInput = summaryDiv.querySelector('#dmvFirstName');
            const lastNameInput = summaryDiv.querySelector('#dmvLastName');
            const emailInput = summaryDiv.querySelector('#dmvEmail');
            const phoneInput = summaryDiv.querySelector('#dmvPhone');
            const dlInput = summaryDiv.querySelector('#dmvDL');
            const checked = summaryDiv.querySelectorAll('#dmvNearbyDropdown input[type="checkbox"]:checked');

            autofillData = {
                firstName: firstNameInput.value.trim(),
                lastName: lastNameInput.value.trim(),
                email: emailInput.value.trim(),
                phone: phoneInput.value.trim(),
                driverLicense: dlInput.value.trim()
            };
            saveAutofillToStorage();

            nearbyLocations = Array.from(checked).map(cb => cb.value);
            saveNearbyToStorage();

            saveBtn.textContent = 'Saved!';
            setTimeout(() => {
                // Clear any pending timers just in case
                if (reloadTimer) {
                    clearTimeout(reloadTimer);
                    reloadTimer = null;
                }

                // Allow reload and force one
                isEditingProfile = false;
                location.reload();
            }, 800);

        });
    }


    // ---------- MAIN SUMMARY + HIGHLIGHT ----------
    function highlightAndSummarizeNearby() {
        console.log('Checked at:', new Date().toLocaleTimeString());
        const cards = document.querySelectorAll('.locationCard');
        const summaryDiv = document.getElementById('nearbySummary') || document.createElement('div');

        summaryDiv.id = 'nearbySummary';
        summaryDiv.style.border = '2px solid black';
        summaryDiv.style.padding = '15px';
        summaryDiv.style.backgroundColor = '#fff8dc';
        summaryDiv.style.width = '450px';
        summaryDiv.style.maxHeight = '90vh';
        summaryDiv.style.overflowY = 'auto';
        summaryDiv.style.position = 'fixed';
        summaryDiv.style.top = '60px';
        summaryDiv.style.left = '15px';
        summaryDiv.style.zIndex = '9999';
        summaryDiv.style.boxShadow = '2px 2px 5px rgba(0,0,0,0.2)';
        summaryDiv.style.fontSize = '14px';

        summaryDiv.innerHTML = `
            <h4 style="margin-bottom: 10px;">🟨 Nearby Locations with Appointments</h4>
            ${buildProfileHtml()}
            <div id="appointmentSummary"></div>
        `;

        if (!document.body.contains(summaryDiv)) {
            document.body.appendChild(summaryDiv);
        }
        wireProfileEvents(summaryDiv);

        const summaryList = summaryDiv.querySelector('#appointmentSummary');

        let alertTriggered = false;

        cards.forEach((card, index) => {
            const header = card.querySelector('.AppointcardHeader');
            const cardFooter = card.querySelector('[id="cardFooter"], .card-footer, footer') || card;
            const locationName = header?.innerText?.split('\n')[0]?.trim();
            if (!locationName) return;

            const locationId = `locationCard-${index}`;
            card.setAttribute('id', locationId);

            const isNearby = nearbyLocations.some(loc =>
                locationName.toLowerCase().includes(loc.toLowerCase())
            );

            if (isNearby) {
                card.style.backgroundColor = 'yellow';
                card.style.border = '3px solid orange';
            }

            const availabilityText = cardFooter.innerText || '';
            if (isNearby) {
                console.log(`[DMV DEBUG] ${locationName}:`, availabilityText);
            }
            const makeBtn = cardFooter?.querySelector('a.btn');

            // Look for pattern: "931 Appointments Available  Next Available: 01/29/2026 09:15 AM"
            if (availabilityText.includes('Appointments Available')) {
                const match = availabilityText.match(/(\d+ Appointments Available)\s+Next Available:\s+(.+)/);
                if (match) {
                    const appointmentInfo = match[1]; // e.g. "931 Appointments Available"
                    const nextAvailable = match[2].trim(); // e.g. "01/29/2026 09:15 AM"

                    const countMatch = appointmentInfo.match(/(\d+)\s+Appointments Available/);
                    const numAvailable = countMatch ? parseInt(countMatch[1], 10) : 0;
                    const hasAppointments = numAvailable > 0;

                    const prev = appointmentState[locationName];
                    const prevHas = prev ? !!prev.hasAppointments : false;
                    const prevDate = prev ? parseAppointmentDate(prev.nextAvailable) : null;
                    const newDate = parseAppointmentDate(nextAvailable);

                    let shouldAlertForThis = false;

                    if (hasAppointments) {
                        if (!prev) {
                            // First time seeing this location with appointments
                            shouldAlertForThis = true;
                        } else if (!prevHas && hasAppointments) {
                            // Previously 0 / none -> now has >0
                            shouldAlertForThis = true;
                        } else if (prevHas && prevDate && newDate && newDate.getTime() < prevDate.getTime()) {
                            // Date moved earlier (better)
                            shouldAlertForThis = true;
                        }
                    }

                    // Update state
                    appointmentState[locationName] = {
                        hasAppointments,
                        nextAvailable: hasAppointments ? nextAvailable : null
                    };

                    if (hasAppointments && isNearby) {
                        // Only show >0 appointments for nearby locations
                        const wrapper = document.createElement('div');
                        wrapper.style.marginBottom = '15px';
                        wrapper.style.paddingBottom = '10px';
                        wrapper.style.borderBottom = '1px solid #ccc';

                        wrapper.innerHTML = `
                            <div style="font-size: 1.5rem; font-weight: bold;">${locationName}</div>
                            <div style="font-size: 1.2rem;">🟨 ${appointmentInfo}</div>
                            <div><strong style="color: #b00000; font-size: 1.2rem;">Next Available: ${nextAvailable}</strong></div>
                            <div style="display: flex; gap: 6px; margin-top: 6px;">
                                <a href="#${locationId}" class="btn btn-light btn-xs" style="background: #ccc; flex:1; text-align: center; font-size: 0.8rem;">Jump</a>
                                ${makeBtn ? `<a class="btn btn-primary btn-xs" style="flex:1; text-align: center; font-size: 0.8rem;" href="${makeBtn.href}">Make</a>` : ''}
                            </div>
                        `;
                        summaryList.appendChild(wrapper);
                    }

                    if (shouldAlertForThis && isNearby) {
                        alertTriggered = true;
                    }
                }
            } else {
                // No "Appointments Available" text; treat as no appointments for state tracking
                if (isNearby) {
                    const prev = appointmentState[locationName];
                    appointmentState[locationName] = {
                        hasAppointments: false,
                        nextAvailable: null
                    };
                    // No alert here; alert will happen when it changes to hasAppointments=true
                }
            }
        });

        if (alertTriggered) {
            playBeep();
        }

        saveAppointmentStateToStorage();
    }

    function pollAppointmentsWithReload() {
        if (!autoReloadEnabled) {
            console.log('Auto-reload is OFF.');
            return;
        }

        if (isEditingProfile) {
            console.log('[DMV] Auto-reload paused (editing profile)');
            return;
        }

        const randomDelay = Math.floor(Math.random() * (45 - 20 + 1) + 20) * 1000;
        console.log('Next reload in', randomDelay / 1000, 'seconds');

        reloadTimer = setTimeout(() => {
            if (!isEditingProfile) {
                location.reload();
            }
        }, randomDelay);
    }


    function createToggleButton() {
        const toggleBtn = document.createElement('button');
        toggleBtn.innerText = autoReloadEnabled ? '⏸️ Auto-Reload: ON' : '▶️ Auto-Reload: OFF';

        toggleBtn.style.position = 'fixed';
        toggleBtn.style.top = '10px';
        toggleBtn.style.left = '15px';
        toggleBtn.style.zIndex = '9999';
        toggleBtn.style.width = '450px';
        toggleBtn.style.padding = '15px';
        toggleBtn.style.fontSize = '18px';
        toggleBtn.style.fontWeight = '600';
        toggleBtn.style.fontFamily = 'Arial, sans-serif';
        toggleBtn.style.backgroundColor = autoReloadEnabled ? '#007bff' : '#6c757d';
        toggleBtn.style.color = 'white';
        toggleBtn.style.border = '2px solid black';
        toggleBtn.style.borderRadius = '5px';
        toggleBtn.style.cursor = 'pointer';
        toggleBtn.style.boxShadow = '2px 2px 6px rgba(0,0,0,0.3)';
        toggleBtn.style.textAlign = 'center';

        toggleBtn.addEventListener('click', () => {
            autoReloadEnabled = !autoReloadEnabled;
            localStorage.setItem(STORAGE_KEYS.AUTORELOAD, autoReloadEnabled ? 'true' : 'false');
            toggleBtn.innerText = autoReloadEnabled ? '⏸️ Auto-Reload: ON' : '▶️ Auto-Reload: OFF';
            toggleBtn.style.backgroundColor = autoReloadEnabled ? '#007bff' : '#6c757d';
        });

        document.body.appendChild(toggleBtn);
    }

    // ---------- AUTOFILL FORM ----------
    waitForElement('.form-horizontal', () => {
        try {
            document.getElementById('firstName').value = autofillData.firstName;
            document.getElementById('lastName').value = autofillData.lastName;
            document.getElementById('email').value = autofillData.email;
            document.getElementById('phone').value = autofillData.phone;
            document.getElementById('driverLicense').value = autofillData.driverLicense;

            document.querySelectorAll('input[type="checkbox"]').forEach(cb => {
                if (cb && typeof cb.checked !== 'undefined') {
                    cb.checked = true;
                }
            });
        } catch (e) {
            console.warn('Autofill skipped (some fields missing)', e);
        }
    });

    // ---------- LOCATIONS + RELOAD ----------
    waitForElement('#locationsDiv', () => {
        createToggleButton();
        highlightAndSummarizeNearby();
        pollAppointmentsWithReload();
    });
})();