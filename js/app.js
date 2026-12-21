
/* =========================================================
   BATVISION — APPLICATION ENGINE
   Version 1.0
   Local demonstration edition

   Features:
   - Player registration
   - Student: exactly 1 ball
   - Parent: exactly 3 balls
   - Player dashboard
   - Manual demo shot recording
   - Separate category leaderboards
   - Top-three podium
   - Big-screen competition mode
   - QR player passes
   - Analytics and charts
   - Admin player management
   - CSV exports
   - Local browser storage

   IMPORTANT:
   This is a local demo. It does not yet connect to
   Supabase or receive real ESP32 sensor measurements.
========================================================= */

"use strict";

/* =========================================================
   1. CONFIGURATION
========================================================= */

const BATVISION = {
    version: "1.0",
    storage: {
        players: "batvision_players_v1",
        shots: "batvision_shots_v1"
    },
    ballLimits: {
        student: 1,
        parent: 3
    },
    categories: {
        student: "STUDENT",
        parent: "PARENT"
    }
};

const BATVISION_API_BASE = "https://vlkuobjqnjipojvudcyj.supabase.co/functions/v1/batvision-api";
const BATVISION_PUBLISHABLE_KEY = "sb_publishable_Z2elsD7f7JmgQU5_FLu1LA_RI5dmPP0";

async function batvisionAPI(path, options = {}) {
    const headers = {
        "Content-Type": "application/json",
        "apikey": BATVISION_PUBLISHABLE_KEY,
        "Authorization": `Bearer ${BATVISION_PUBLISHABLE_KEY}`,
        ...(options.adminPin ? { "x-admin-pin": options.adminPin } : {})
    };

    const response = await fetch(`${BATVISION_API_BASE}${path}`, {
        method: options.method || "GET",
        headers,
        body: options.body ? JSON.stringify(options.body) : undefined,
        cache: "no-store"
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(payload.error || `BATVISION server error (${response.status})`);
    }
    return payload;
}

function setCloudStatus(online, label) {
    const labelElement = getElement("cloud-status-label");
    const dot = document.querySelector(".connection-dot");
    if (labelElement) labelElement.textContent = label;
    if (dot) {
        dot.classList.toggle("online", online);
        dot.classList.toggle("offline", !online);
    }
}

let cloudConnected = false;
let activeSessions = {};
let cloudRefreshBusy = false;

async function refreshHardwarePanel() {
    try {
        const data = await batvisionAPI("/hardware");
        const deviceBadge = getElement("esp32-status-badge");
        const sensorBadge = getElement("mpu-status-badge");
        const wirelessBadge = getElement("wireless-status-badge");
        const readingBadge = document.querySelector(".sensor-demo-badge");

        const setBadge = (element, online, yes, no) => {
            if (!element) return;
            element.textContent = online ? yes : no;
            element.classList.toggle("online", online);
            element.classList.toggle("offline", !online);
        };

        setBadge(deviceBadge, data.device_online, "ONLINE", "OFFLINE");
        setBadge(sensorBadge, data.sensor_online, "READING", "WAITING");
        setBadge(wirelessBadge, data.device_online, "WI-FI LINK", "OFFLINE");
        setBadge(readingBadge, data.sensor_online, "LIVE DATA", "WAITING FOR DEVICE");

        const reading = data.reading;
        const axes = [
            ["accel-x", "accel_x_g", "g"],
            ["accel-y", "accel_y_g", "g"],
            ["accel-z", "accel_z_g", "g"],
            ["gyro-x", "gyro_x_dps", "°/s"],
            ["gyro-y", "gyro_y_dps", "°/s"],
            ["gyro-z", "gyro_z_dps", "°/s"]
        ];

        axes.forEach(([elementId, field]) => {
            const value = reading?.[field];
            setText(elementId, Number.isFinite(Number(value)) ? Number(value).toFixed(3) : "--");
        });

        const movement = reading?.movement_detected;
        setText("hardware-status", data.sensor_online
            ? `Live MPU6050 readings received at ${formatDate(reading.recorded_at)}.`
            : data.device_online
                ? "ESP32 is online. Waiting for the next sensor reading."
                : "No recent ESP32 heartbeat. The device may be disconnected or not yet running the cloud firmware.");

        const movementText = getElement("movement-status");
        if (movementText) movementText.textContent =
            reading ? (movement ? "MOVEMENT DETECTED" : "NO MOVEMENT DETECTED") : "WAITING FOR SENSOR DATA";
    } catch (error) {
        console.warn("BATVISION hardware refresh:", error.message);
        setText("hardware-status", "Could not reach the BATVISION hardware service.");
    }
}

async function loadCloudData(options = {}) {
    if (cloudRefreshBusy) return false;
    cloudRefreshBusy = true;

    try {
        const data = await batvisionAPI("/players");
        players = (data.players || []).map(row => ({
            id: row.id,
            name: row.name,
            category: row.category,
            createdAt: row.created_at
        }));

        shots = (data.shots || []).map(row => ({
            id: row.id,
            playerID: row.player_id,
            playerName: row.player_name || "",
            category: row.category || "",
            ballNumber: Number(row.ball_number),
            score: Number(row.score),
            notes: row.notes || "",
            source: row.source || "operator-entry",
            createdAt: row.created_at,
            sessionID: row.session_id
        }));

        activeSessions = {};
        (data.sessions || []).forEach(session => {
            if (session.status === "in_progress" &&
                !activeSessions[session.player_id]) {
                activeSessions[session.player_id] = session;
            }
        });

        cloudConnected = true;
        setCloudStatus(true, "CLOUD CONNECTED");
        renderAll();
        checkPlayerURL();
        await refreshHardwarePanel();
        return true;
    } catch (error) {
        cloudConnected = false;
        setCloudStatus(false, "CLOUD OFFLINE");
        console.error("BATVISION cloud sync failed:", error);
        if (!options.silent) {
            showNotification("Cloud connection failed: " + error.message, "error");
        }
        return false;
    } finally {
        cloudRefreshBusy = false;
    }
}

/* =========================================================
   2. DOM HELPERS
========================================================= */

const $ = (selector) => document.querySelector(selector);

const $$ = (selector) => [...document.querySelectorAll(selector)];

function getElement(id) {
    return document.getElementById(id);
}

function setText(id, value) {
    const element = getElement(id);
    if (element) element.textContent = value;
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

function formatDate(value) {
    if (!value) return "Unknown";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "Unknown";
    }

    return date.toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short"
    });
}

function createID(prefix = "BV") {
    const randomPart = Math.random()
        .toString(36)
        .substring(2, 8)
        .toUpperCase();

    return `${prefix}-${Date.now().toString(36).toUpperCase()}-${randomPart}`;
}

/* =========================================================
   3. LOCAL STORAGE
========================================================= */

function readStorage(key) {
    try {
        const stored = localStorage.getItem(key);
        return stored ? JSON.parse(stored) : [];
    } catch (error) {
        console.error("BATVISION storage read error:", error);
        return [];
    }
}

function writeStorage(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
        return true;
    } catch (error) {
        console.error("BATVISION storage write error:", error);
        showNotification(
            "Could not save data. Check your browser storage.",
            "error"
        );
        return false;
    }
}

let players = [];
let shots = [];

function savePlayers() { return false; }
function saveShots() { return false; }

/* =========================================================
   4. NOTIFICATION SYSTEM
========================================================= */

function showNotification(message, type = "success") {
    const container = getElement("notification-container");

    if (!container) {
        console.log(message);
        return;
    }

    const notification = document.createElement("div");
    notification.className = `notification notification-${type}`;

    const icon = type === "error"
        ? "⚠"
        : type === "warning"
            ? "ⓘ"
            : "✓";

    notification.innerHTML = `
        <span class="notification-icon">${icon}</span>
        <span class="notification-message">${escapeHTML(message)}</span>
    `;

    container.appendChild(notification);

    requestAnimationFrame(() => {
        notification.classList.add("show");
    });

    window.setTimeout(() => {
        notification.classList.remove("show");

        window.setTimeout(() => {
            notification.remove();
        }, 350);
    }, 3500);
}

/* =========================================================
   5. CONFIRMATION DIALOG
========================================================= */

function confirmAction(title, message) {
    return new Promise(resolve => {
        const dialog = getElement("confirmation-dialog");

        if (!dialog || typeof dialog.showModal !== "function") {
            resolve(window.confirm(message));
            return;
        }

        setText("dialog-title", title);
        setText("dialog-message", message);

        const confirmButton = getElement("dialog-confirm");
        const cancelButton = getElement("dialog-cancel");

        if (!confirmButton || !cancelButton) {
            resolve(window.confirm(message));
            return;
        }

        const finish = result => {
            confirmButton.removeEventListener("click", onConfirm);
            cancelButton.removeEventListener("click", onCancel);

            if (dialog.open) dialog.close();

            resolve(result);
        };

        const onConfirm = () => finish(true);
        const onCancel = () => finish(false);

        confirmButton.addEventListener("click", onConfirm);
        cancelButton.addEventListener("click", onCancel);

        dialog.showModal();
    });
}

/* =========================================================
   6. PLAYER DATA HELPERS
========================================================= */

function getPlayer(playerID) {
    return players.find(player => player.id === playerID);
}

function getPlayerShots(playerID) {
    return shots
        .filter(shot => shot.playerID === playerID)
        .sort((a, b) => a.ballNumber - b.ballNumber);
}

function getPlayerBallLimit(player) {
    return BATVISION.ballLimits[player.category] || 0;
}

function getPlayerTotal(playerID) {
    return getPlayerShots(playerID)
        .reduce((total, shot) => total + Number(shot.score), 0);
}

function getPlayerAverage(playerID) {
    const playerShots = getPlayerShots(playerID);

    if (!playerShots.length) return 0;

    return getPlayerTotal(playerID) / playerShots.length;
}

function hasCompletedBalls(player) {
    return getPlayerShots(player.id).length === getPlayerBallLimit(player);
}

function getCompletedPlayers(category) {
    return players.filter(player =>
        player.category === category &&
        hasCompletedBalls(player)
    );
}

/* =========================================================
   7. LEADERBOARD CALCULATIONS
========================================================= */

function getRankedPlayers(category) {
    return getCompletedPlayers(category).sort((a, b) => {
        const averageDifference =
            getPlayerAverage(b.id) - getPlayerAverage(a.id);

        if (averageDifference !== 0) {
            return averageDifference;
        }

        const totalDifference =
            getPlayerTotal(b.id) - getPlayerTotal(a.id);

        if (totalDifference !== 0) {
            return totalDifference;
        }

        return new Date(a.createdAt) - new Date(b.createdAt);
    });
}

function getPlayerRank(playerID) {
    const player = getPlayer(playerID);

    if (!player || !hasCompletedBalls(player)) {
        return "—";
    }

    const rankings = getRankedPlayers(player.category);
    const index = rankings.findIndex(item => item.id === playerID);

    return index === -1 ? "—" : index + 1;
}

/* =========================================================
   8. CATEGORY RULES
========================================================= */

function updateCategoryRules() {
    const category = getElement("player-category")?.value;
    const rules = getElement("category-rules");

    if (!rules) return;

    if (!category) {
        rules.innerHTML = `
            <div class="rules-icon">ⓘ</div>
            <p>Select a category to view your competition rules.</p>
        `;
        return;
    }

    if (category === "student") {
        rules.innerHTML = `
            <div class="rules-icon">🎓</div>
            <p><strong>STUDENT CATEGORY</strong><br>
            You will receive exactly 1 ball. Your score will
            determine your position on the student leaderboard.</p>
        `;
    } else if (category === "parent") {
        rules.innerHTML = `
            <div class="rules-icon">👨‍👩‍👧</div>
            <p><strong>PARENT CATEGORY</strong><br>
            You will receive exactly 3 balls. Your average
            score will determine your position on the parent leaderboard.</p>
        `;
    }
}

/* =========================================================
   9. PLAYER REGISTRATION
========================================================= */


async function registerPlayer(event) {
    event.preventDefault();

    const form = getElement("registration-form");
    const nameInput = getElement("player-name");
    const categoryInput = getElement("player-category");
    const message = getElement("registration-message");
    const submitButton = form?.querySelector('button[type="submit"]');

    if (!nameInput || !categoryInput) return;

    const name = nameInput.value.trim();
    const category = categoryInput.value;

    if (name.length < 2 || name.length > 40) {
        showNotification("Enter a name between 2 and 40 characters.", "error");
        return;
    }
    if (!["student", "parent"].includes(category)) {
        showNotification("Please choose a valid category.", "error");
        return;
    }

    if (players.some(player =>
        player.name.toLowerCase() === name.toLowerCase() &&
        player.category === category
    )) {
        showNotification("This name is already registered in this category.", "error");
        return;
    }

    if (submitButton) {
        submitButton.disabled = true;
        submitButton.dataset.originalText = submitButton.textContent;
        submitButton.textContent = "REGISTERING...";
    }

    try {
        const result = await batvisionAPI("/register", {
            method: "POST",
            body: { name, category }
        });

        await loadCloudData({ silent: true });
        activePlayerID = result.player.id;
        showPlayerProfile(activePlayerID);

        if (message) {
            message.textContent =
                `Welcome ${result.player.name}! Your cloud player profile is ready. You have ${result.balls_allowed} ${result.balls_allowed === 1 ? "ball" : "balls"}.`;
        }

        form.reset();
        updateCategoryRules();
        populatePlayerSelects();
        renderAll();
        showPlayerProfile(activePlayerID);
        showNotification(`${result.player.name} registered successfully in BATVISION Cloud!`);

        getElement("player-dashboard")?.scrollIntoView({
            behavior: "smooth",
            block: "start"
        });
    } catch (error) {
        showNotification(error.message, "error");
        if (message) message.textContent = error.message;
    } finally {
        if (submitButton) {
            submitButton.disabled = false;
            submitButton.textContent = submitButton.dataset.originalText || "REGISTER PLAYER";
        }
    }
}

/* =========================================================
   10. PLAYER SELECT MENUS
========================================================= */

function populatePlayerSelects() {
    const select = getElement("shot-player");

    if (!select) return;

    const previousValue = select.value;

    select.innerHTML = `
        <option value="">Choose player</option>
    `;

    players
        .filter(player => activeSessions[player.id]?.status === "in_progress")
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name))
        .forEach(player => {
            const option = document.createElement("option");

            option.value = player.id;
            option.textContent =
                `${player.name} — ${BATVISION.categories[player.category]}`;

            select.appendChild(option);
        });

    if (getPlayer(previousValue)) {
        select.value = previousValue;
    }

    updateBallSelect();
}

function updateBallSelect() {
    const playerSelect = getElement("shot-player");
    const ballSelect = getElement("shot-number");

    if (!playerSelect || !ballSelect) return;

    const player = getPlayer(playerSelect.value);

    ballSelect.innerHTML = `
        <option value="">Select ball</option>
    `;

    if (!player) return;

    const playerShots = getPlayerShots(player.id);
    const limit = getPlayerBallLimit(player);

    for (let ball = 1; ball <= limit; ball++) {
        const alreadyRecorded = playerShots.some(
            shot => shot.ballNumber === ball
        );

        if (alreadyRecorded) continue;

        const option = document.createElement("option");
        option.value = String(ball);
        option.textContent = `Ball ${ball}`;

        ballSelect.appendChild(option);
    }

    if (ballSelect.options.length === 1) {
        const option = document.createElement("option");
        option.value = "";
        option.textContent = "All balls completed";
        option.disabled = true;
        ballSelect.appendChild(option);
    }
}

/* =========================================================
   11. DEMO SHOT RECORDING
========================================================= */


async function recordShot(event) {
    event.preventDefault();

    const playerID = getElement("shot-player")?.value;
    const ballNumber = Number(getElement("shot-number")?.value);
    const score = Number(getElement("shot-score")?.value);
    const notes = getElement("shot-notes")?.value.trim() || "";
    const adminPin = getElement("operator-pin")?.value || "";
    const player = getPlayer(playerID);
    const session = activeSessions[playerID];

    if (!player || !session) {
        showNotification("Choose a player with an active batting session.", "error");
        return;
    }
    if (!Number.isInteger(ballNumber) ||
        ballNumber < 1 ||
        ballNumber > getPlayerBallLimit(player)) {
        showNotification("Invalid ball number for this category.", "error");
        return;
    }
    if (!Number.isFinite(score) || score < 0 || score > 100) {
        showNotification("Score must be between 0 and 100.", "error");
        return;
    }
    if (adminPin.length < 6) {
        showNotification("Enter the operator PIN to save an official score.", "error");
        return;
    }

    const submit = getElement("shot-form")?.querySelector('button[type="submit"]');
    if (submit) {
        submit.disabled = true;
        submit.textContent = "SAVING SCORE...";
    }

    try {
        const result = await batvisionAPI("/record-shot", {
            method: "POST",
            adminPin,
            body: {
                session_id: session.id,
                ball_number: ballNumber,
                score,
                notes
            }
        });

        getElement("shot-form")?.reset();
        await loadCloudData({ silent: true });
        showNotification(
            result.session_completed
                ? `Competition complete! Verified average score: ${Number(result.performance_score).toFixed(2)}.`
                : `Ball ${ballNumber} saved. ${result.balls_recorded}/${result.balls_allowed} balls recorded.`
        );
        showPlayerProfile(playerID);
    } catch (error) {
        showNotification(error.message, "error");
    } finally {
        if (submit) {
            submit.disabled = false;
            submit.textContent = "SAVE OFFICIAL SCORE →";
        }
    }
}

/* =========================================================
   12. PLAYER PROFILE
========================================================= */

let activePlayerID = null;

function showPlayerProfile(playerID) {
    const player = getPlayer(playerID);

    if (!player) return;

    activePlayerID = playerID;

    const profile = getElement("player-profile-content");
    const playerShots = getPlayerShots(playerID);
    const limit = getPlayerBallLimit(player);
    const completed = playerShots.length;
    const average = getPlayerAverage(playerID);
    const rank = getPlayerRank(playerID);

    if (profile) {
        profile.innerHTML = `
            <div class="player-profile-card">
                <div class="profile-avatar">🏏</div>

                <div class="profile-details">
                    <span class="eyebrow">PLAYER PROFILE</span>
                    <h3>${escapeHTML(player.name)}</h3>
                    <p>${escapeHTML(BATVISION.categories[player.category])}
                    COMPETITION</p>
                    <small>PLAYER ID: ${escapeHTML(player.id)}</small>
                    <small>REGISTERED: ${escapeHTML(formatDate(player.createdAt))}</small>
                </div>

                <div class="profile-progress">
                    <strong>${completed}/${limit}</strong>
                    <span>BALLS COMPLETED</span>
                </div>
            </div>
        `;
    }

    setText("player-balls-completed", `${completed}/${limit}`);
    setText("player-total-score", getPlayerTotal(playerID));
    setText("player-average-score", average.toFixed(1));
    setText("player-rank", rank === "—" ? "—" : `#${rank}`);

    setText("history-count", `${completed} SHOTS`);

    renderPlayerShotHistory(playerID);
    generatePlayerQR(player);
}

function renderPlayerShotHistory(playerID) {
    const container = getElement("player-shot-history");

    if (!container) return;

    const playerShots = getPlayerShots(playerID);

    if (!playerShots.length) {
        container.innerHTML = `
            <p class="empty-message">No shot records available yet.</p>
        `;
        return;
    }

    container.innerHTML = `
        <div class="shot-history-list">
            ${playerShots.map(shot => `
                <article class="shot-history-item">
                    <div class="shot-history-number">
                        ${shot.ballNumber}
                    </div>

                    <div class="shot-history-details">
                        <strong>Ball ${shot.ballNumber}</strong>
                        <small>${escapeHTML(formatDate(shot.createdAt))}</small>
                        <small>MANUAL DEMO ENTRY</small>
                        ${shot.notes ? `<p>${escapeHTML(shot.notes)}</p>` : ""}
                    </div>

                    <div class="shot-history-score">
                        <strong>${shot.score}</strong>
                        <small>/ 100</small>
                    </div>
                </article>
            `).join("")}
        </div>
    `;
}

/* =========================================================
   13. PLAYER QR CODE
========================================================= */

function generatePlayerQR(player) {
    const container = getElement("player-qr-code");

    if (!container) return;

    container.innerHTML = "";

    if (typeof QRCode === "undefined") {
        container.innerHTML = `
            <p>QR library unavailable. Reload the page with internet access.</p>
        `;
        return;
    }

    /*
       This QR encodes a link to this player's ID.
       Local browser data is NOT shared between devices.
       Cross-device profiles will work after database integration.
    */

    const playerURL = new URL(window.location.href);
    playerURL.hash = `player=${encodeURIComponent(player.id)}`;

    new QRCode(container, {
        text: playerURL.toString(),
        width: 160,
        height: 160,
        colorDark: "#07111f",
        colorLight: "#ffffff",
        correctLevel: QRCode.CorrectLevel.H
    });
}

function checkPlayerURL() {
    const match = window.location.hash.match(/player=([^&]+)/);

    if (!match) return;

    const playerID = decodeURIComponent(match[1]);
    const player = getPlayer(playerID);

    if (player) {
        showPlayerProfile(playerID);
    }
}

/* =========================================================
   14. LEADERBOARD
========================================================= */

let currentLeaderboardCategory = "student";

function setLeaderboardCategory(category) {
    if (!["student", "parent"].includes(category)) return;

    currentLeaderboardCategory = category;

    $$(".leaderboard-tabs .tab-btn").forEach(button => {
        const active = button.dataset.category === category;

        button.classList.toggle("active", active);
        button.setAttribute("aria-selected", String(active));
    });

    $$(".big-screen-tab").forEach(button => {
        button.classList.toggle(
            "active",
            button.dataset.category === category
        );
    });

    renderLeaderboard(category);
}

function renderLeaderboard(category = currentLeaderboardCategory) {
    const rankings = getRankedPlayers(category);

    const label = getElement("leaderboard-category-label");
    const description = getElement("leaderboard-category-description");
    const count = getElement("leaderboard-player-count");
    const body = getElement("leaderboard-body");

    if (label) {
        label.textContent =
            `${BATVISION.categories[category]} COMPETITION`;
    }

    if (description) {
        description.textContent = category === "student"
            ? "Each student gets exactly one ball. Completed players are ranked by score."
            : "Each parent gets exactly three balls. Completed players are ranked by average score.";
    }

    if (count) {
        count.textContent = `${rankings.length} PLAYERS`;
    }

    if (body) {
        if (!rankings.length) {
            body.innerHTML = `
                <tr>
                    <td colspan="5">No completed competition records yet.</td>
                </tr>
            `;
        } else {
            body.innerHTML = rankings.map((player, index) => {
                const total = getPlayerTotal(player.id);
                const average = getPlayerAverage(player.id);
                const ballCount = getPlayerShots(player.id).length;

                return `
                    <tr>
                        <td><strong>${index + 1}</strong></td>
                        <td>${escapeHTML(player.name)}</td>
                        <td>${BATVISION.categories[player.category]}</td>
                        <td><strong>${average.toFixed(1)}</strong></td>
                        <td>${ballCount}</td>
                    </tr>
                `;
            }).join("");
        }
    }

    renderPodium(category);
    renderBigScreen(category);
}

/* =========================================================
   15. TOP THREE PODIUM
========================================================= */

function renderPodium(category) {
    const container = getElement("podium-container");

    if (!container) return;

    const rankings = getRankedPlayers(category).slice(0, 3);

    if (!rankings.length) {
        container.innerHTML = `
            <div class="podium-empty">
                The podium is waiting for its champions.
            </div>
        `;
        return;
    }

    const medals = ["🥇", "🥈", "🥉"];

    container.innerHTML = `
        <div class="podium-grid">
            ${rankings.map((player, index) => `
                <article class="podium-player podium-position-${index + 1}">
                    <span class="podium-medal">${medals[index]}</span>
                    <span class="podium-rank">#${index + 1}</span>
                    <h3>${escapeHTML(player.name)}</h3>
                    <strong>${getPlayerAverage(player.id).toFixed(1)}</strong>
                    <small>AVERAGE SCORE</small>
                </article>
            `).join("")}
        </div>
    `;
}

/* =========================================================
   16. BIG SCREEN MODE
========================================================= */

function renderBigScreen(category = currentLeaderboardCategory) {
    const container = getElement("big-screen-leaderboard");

    if (!container) return;

    const rankings = getRankedPlayers(category);

    if (!rankings.length) {
        container.innerHTML = `
            <div class="big-screen-empty">
                <h2>THE ARENA IS WAITING</h2>
                <p>Complete player records will appear here.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = `
        <div class="big-screen-results">
            ${rankings.map((player, index) => `
                <div class="big-screen-player">
                    <span class="big-screen-rank">${index + 1}</span>
                    <strong>${escapeHTML(player.name)}</strong>
                    <span>${getPlayerAverage(player.id).toFixed(1)}</span>
                </div>
            `).join("")}
        </div>
    `;
}

function openBigScreen() {
    const overlay = getElement("big-screen-overlay");

    if (!overlay) return;

    overlay.classList.add("active");
    overlay.setAttribute("aria-hidden", "false");

    renderBigScreen(currentLeaderboardCategory);
}

function closeBigScreen() {
    const overlay = getElement("big-screen-overlay");

    if (!overlay) return;

    overlay.classList.remove("active");
    overlay.setAttribute("aria-hidden", "true");
}

/* =========================================================
   17. SHOT HISTORY OVERVIEW
========================================================= */

function renderShotOverview() {
    const container = getElement("shot-history");

    if (!container) return;

    if (!shots.length) {
        container.innerHTML = `
            <p class="empty-message">No demo shots recorded yet.</p>
        `;
        return;
    }

    const recentShots = [...shots]
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .slice(0, 20);

    container.innerHTML = `
        <div class="shot-overview-list">
            ${recentShots.map(shot => `
                <article class="shot-overview-item">
                    <div>
                        <strong>${escapeHTML(shot.playerName)}</strong>
                        <small>${BATVISION.categories[shot.category]}</small>
                    </div>

                    <div>
                        <strong>Ball ${shot.ballNumber}</strong>
                        <small>${escapeHTML(formatDate(shot.createdAt))}</small>
                    </div>

                    <strong>${shot.score}/100</strong>
                </article>
            `).join("")}
        </div>
    `;
}

/* =========================================================
   18. ANALYTICS
========================================================= */

let performanceChart = null;
let categoryChart = null;

function renderAnalytics() {
    const totalPlayers = players.length;
    const totalShots = shots.length;

    const average = totalShots
        ? shots.reduce((sum, shot) => sum + Number(shot.score), 0) / totalShots
        : 0;

    const completedPlayers = players.filter(hasCompletedBalls).length;

    setText("total-players", totalPlayers);
    setText("total-shots", totalShots);
    setText("average-score", average.toFixed(1));
    setText("completed-players", completedPlayers);

    renderCharts();
}

function renderCharts() {
    if (typeof Chart === "undefined") return;

    const performanceCanvas = getElement("performance-chart");
    const categoryCanvas = getElement("category-chart");

    if (!performanceCanvas || !categoryCanvas) return;

    if (performanceChart) performanceChart.destroy();
    if (categoryChart) categoryChart.destroy();

    const scoreGroups = [
        { label: "0–20", min: 0, max: 20 },
        { label: "21–40", min: 21, max: 40 },
        { label: "41–60", min: 41, max: 60 },
        { label: "61–80", min: 61, max: 80 },
        { label: "81–100", min: 81, max: 100 }
    ];

    const distribution = scoreGroups.map(group =>
        shots.filter(shot =>
            shot.score >= group.min && shot.score <= group.max
        ).length
    );

    performanceChart = new Chart(performanceCanvas, {
        type: "bar",
        data: {
            labels: scoreGroups.map(group => group.label),
            datasets: [{
                label: "Recorded shots",
                data: distribution,
                backgroundColor: [
                    "#2563eb",
                    "#0ea5e9",
                    "#06b6d4",
                    "#14b8a6",
                    "#22c55e"
                ],
                borderRadius: 8
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: false
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: {
                        precision: 0
                    }
                }
            }
        }
    });

    const studentCount = players.filter(
        player => player.category === "student"
    ).length;

    const parentCount = players.filter(
        player => player.category === "parent"
    ).length;

    categoryChart = new Chart(categoryCanvas, {
        type: "doughnut",
        data: {
            labels: ["Students", "Parents"],
            datasets: [{
                data: [studentCount, parentCount],
                backgroundColor: ["#06b6d4", "#8b5cf6"],
                borderWidth: 0
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: "bottom"
                }
            }
        }
    });
}

/* =========================================================
   19. ADMIN PLAYER MANAGEMENT
========================================================= */

function renderAdmin() {
    setText("admin-total-players", players.length);
    setText("admin-total-shots", shots.length);

    const container = getElement("admin-player-list");

    if (!container) return;

    if (!players.length) {
        container.innerHTML = `
            <p class="empty-message">No player records available.</p>
        `;
        return;
    }

    container.innerHTML = `
        <div class="admin-player-list">
            ${players.map(player => {
                const count = getPlayerShots(player.id).length;
                const limit = getPlayerBallLimit(player);

                return `
                    <article class="admin-player-item">
                        <div class="admin-player-info">
                            <strong>${escapeHTML(player.name)}</strong>
                            <small>${BATVISION.categories[player.category]}</small>
                            <small>ID: ${escapeHTML(player.id)}</small>
                            <small>Balls: ${count}/${limit}</small>
                        </div>

                        <div class="admin-player-actions">
                            <button
                                type="button"
                                class="secondary-btn"
                                data-view-player="${escapeHTML(player.id)}">
                                VIEW
                            </button>

                        </div>
                    </article>
                `;
            }).join("")}
        </div>
    `;
}

async function deletePlayer(playerID) {
    const player = getPlayer(playerID);

    if (!player) return;

    const confirmed = await confirmAction(
        "Delete player?",
        `Delete ${player.name} and all their shot records from this browser? This cannot be undone.`
    );

    if (!confirmed) return;

    const oldPlayers = players;
    const oldShots = shots;

    players = players.filter(item => item.id !== playerID);
    shots = shots.filter(item => item.playerID !== playerID);

    if (!savePlayers() || !saveShots()) {
        players = oldPlayers;
        shots = oldShots;
        savePlayers();
        saveShots();

        showNotification("Could not complete deletion.", "error");
        return;
    }

    if (activePlayerID === playerID) {
        activePlayerID = null;
        resetPlayerDashboard();
    }

    populatePlayerSelects();
    renderAll();

    showNotification("Player and their demo records deleted.");
}

function resetPlayerDashboard() {
    const profile = getElement("player-profile-content");

    if (profile) {
        profile.innerHTML = `
            <div class="empty-state">
                <div class="empty-icon">🏏</div>
                <h3>Your profile awaits.</h3>
                <p>Register a player to access their individual dashboard.</p>
                <a href="#register" class="text-link">REGISTER NOW →</a>
            </div>
        `;
    }

    setText("player-balls-completed", "0");
    setText("player-total-score", "0");
    setText("player-average-score", "0");
    setText("player-rank", "—");
    setText("history-count", "0 SHOTS");

    const history = getElement("player-shot-history");
    if (history) {
        history.innerHTML = `
            <p class="empty-message">No shot records available yet.</p>
        `;
    }

    const qr = getElement("player-qr-code");
    if (qr) qr.innerHTML = "";
}

/* =========================================================
   20. CSV EXPORT
========================================================= */

function downloadCSV(filename, rows) {
    if (!rows.length) {
        showNotification("There are no records to export.", "warning");
        return;
    }

    const escapeCSV = value =>
        `"${String(value ?? "").replace(/"/g, '""')}"`;

    const csv = rows.map(row =>
        row.map(escapeCSV).join(",")
    ).join("\r\n");

    const blob = new Blob(["\uFEFF" + csv], {
        type: "text/csv;charset=utf-8;"
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = filename;

    document.body.appendChild(link);
    link.click();
    link.remove();

    URL.revokeObjectURL(url);

    showNotification(`${filename} exported successfully.`);
}

function exportPlayersCSV() {
    const rows = [
        ["Player ID", "Name", "Category", "Balls Completed", "Ball Limit",
            "Total Score", "Average Score", "Rank", "Registration Date"]
    ];

    players.forEach(player => {
        rows.push([
            player.id,
            player.name,
            player.category,
            getPlayerShots(player.id).length,
            getPlayerBallLimit(player),
            getPlayerTotal(player.id),
            getPlayerAverage(player.id).toFixed(2),
            getPlayerRank(player.id),
            player.createdAt
        ]);
    });

    downloadCSV("BATVISION-Players.csv", rows);
}

function exportShotsCSV() {
    const rows = [
        ["Shot ID", "Player ID", "Player Name", "Category",
            "Ball Number", "Score", "Notes", "Source", "Date"]
    ];

    shots.forEach(shot => {
        rows.push([
            shot.id,
            shot.playerID,
            shot.playerName,
            shot.category,
            shot.ballNumber,
            shot.score,
            shot.notes,
            shot.source,
            shot.createdAt
        ]);
    });

    downloadCSV("BATVISION-Shots.csv", rows);
}

/* =========================================================
   21. CLEAR DEMO DATA
========================================================= */

async function clearDemoData() {
    const confirmed = await confirmAction(
        "Clear all demo data?",
        "This permanently clears all locally stored players and shot records from this browser. Export anything you need first."
    );

    if (!confirmed) return;

    const oldPlayers = players;
    const oldShots = shots;

    players = [];
    shots = [];

    const playersSaved = savePlayers();
    const shotsSaved = saveShots();

    if (!playersSaved || !shotsSaved) {
        players = oldPlayers;
        shots = oldShots;
        savePlayers();
        saveShots();

        showNotification("Could not clear all data.", "error");
        return;
    }

    activePlayerID = null;

    resetPlayerDashboard();
    populatePlayerSelects();
    renderAll();

    showNotification("All local demo data has been cleared.");
}

/* =========================================================
   22. HARDWARE STATUS
========================================================= */


async function connectHardware() {
    setText("hardware-status", "Checking the ESP32 and MPU6050...");
    await refreshHardwarePanel();
}


/* =========================================================
   23. NAVIGATION AND PAGE EFFECTS
========================================================= */

function initialiseNavigation() {
    const menuButton = getElement("mobile-menu-btn");
    const navLinks = getElement("nav-links");

    if (menuButton && navLinks) {
        menuButton.addEventListener("click", () => {
            const isOpen = navLinks.classList.toggle("open");

            menuButton.setAttribute(
                "aria-expanded",
                String(isOpen)
            );
        });

        $$("#nav-links a").forEach(link => {
            link.addEventListener("click", () => {
                navLinks.classList.remove("open");
                menuButton.setAttribute("aria-expanded", "false");
            });
        });
    }

    const progress = getElement("scroll-progress");

    window.addEventListener("scroll", () => {
        const scrollable =
            document.documentElement.scrollHeight - window.innerHeight;

        const percentage = scrollable > 0
            ? (window.scrollY / scrollable) * 100
            : 0;

        if (progress) {
            progress.style.width = `${percentage}%`;
        }

        const header = getElement("site-header");

        if (header) {
            header.classList.toggle("scrolled", window.scrollY > 30);
        }
    }, { passive: true });

    const sections = $$("main section[id]");
    const navItems = $$(".nav-link");

    if ("IntersectionObserver" in window) {
        const observer = new IntersectionObserver(entries => {
            entries.forEach(entry => {
                if (!entry.isIntersecting) return;

                navItems.forEach(link => {
                    link.classList.toggle(
                        "active",
                        link.getAttribute("href") === `#${entry.target.id}`
                    );
                });
            });
        }, {
            rootMargin: "-35% 0px -55% 0px"
        });

        sections.forEach(section => observer.observe(section));
    }
}

function initialiseLoadingScreen() {
    const loading = getElement("loading-screen");

    if (!loading) return;

    window.addEventListener("load", () => {
        window.setTimeout(() => {
            loading.classList.add("loaded");

            window.setTimeout(() => {
                loading.style.display = "none";
            }, 700);
        }, 350);
    });

    // Safety fallback in case a resource delays the load event.
    window.setTimeout(() => {
        loading.classList.add("loaded");
    }, 4000);
}

/* =========================================================
   24. EVENT LISTENERS
========================================================= */

function initialiseEvents() {
    getElement("registration-form")
        ?.addEventListener("submit", registerPlayer);

    getElement("player-category")
        ?.addEventListener("change", updateCategoryRules);

    getElement("shot-form")
        ?.addEventListener("submit", recordShot);

    getElement("shot-player")
        ?.addEventListener("change", updateBallSelect);

    $$(".leaderboard-tabs [data-category]").forEach(button => {
        button.addEventListener("click", () => {
            setLeaderboardCategory(button.dataset.category);
        });
    });

    $$(".big-screen-category-tabs [data-category]").forEach(button => {
        button.addEventListener("click", () => {
            setLeaderboardCategory(button.dataset.category);
        });
    });

    getElement("big-screen-btn")
        ?.addEventListener("click", openBigScreen);

    getElement("close-big-screen")
        ?.addEventListener("click", closeBigScreen);

    getElement("refresh-leaderboard")
        ?.addEventListener("click", () => {
            renderLeaderboard();
            showNotification("Leaderboards refreshed.");
        });

    getElement("refresh-admin-btn")
        ?.addEventListener("click", () => {
            renderAll();
            showNotification("Admin dashboard refreshed.");
        });

    getElement("export-csv-btn")
        ?.addEventListener("click", exportPlayersCSV);

    getElement("export-shots-btn")
        ?.addEventListener("click", exportShotsCSV);

    getElement("clear-demo-btn")
        ?.addEventListener("click", () => {
            showNotification("Cloud records are protected. Use an authorised operator workflow for any record correction.", "warning");
        });

    getElement("connect-hardware-btn")
        ?.addEventListener("click", connectHardware);

    getElement("admin-player-list")
        ?.addEventListener("click", event => {
            const viewButton = event.target.closest("[data-view-player]");
            const deleteButton = event.target.closest("[data-delete-player]");

            if (viewButton) {
                const playerID = viewButton.dataset.viewPlayer;
                showPlayerProfile(playerID);

                getElement("player-dashboard")?.scrollIntoView({
                    behavior: "smooth"
                });
            }

            if (deleteButton) {
                deletePlayer(deleteButton.dataset.deletePlayer);
            }
        });

    getElement("big-screen-overlay")
        ?.addEventListener("click", event => {
            if (event.target.id === "big-screen-overlay") {
                closeBigScreen();
            }
        });

    document.addEventListener("keydown", event => {
        if (event.key === "Escape") {
            closeBigScreen();
        }
    });
}

/* =========================================================
   25. REFRESH ALL WEBSITE DATA
========================================================= */

function renderAll() {
    populatePlayerSelects();
    renderShotOverview();
    renderLeaderboard(currentLeaderboardCategory);
    renderAnalytics();
    renderAdmin();

    if (activePlayerID && getPlayer(activePlayerID)) {
        showPlayerProfile(activePlayerID);
    }
}

/* =========================================================
   26. APPLICATION STARTUP
========================================================= */

function initialiseBATVISION() {
    console.log(
        `%c BATVISION ${BATVISION.version} `,
        "background:#07111f;color:#22d3ee;font-weight:bold;padding:8px;"
    );

    console.log("BATVISION application engine initialising...");

    initialiseNavigation();
    initialiseLoadingScreen();
    initialiseEvents();

    updateCategoryRules();
    renderAll();
    setCloudStatus(false, "CONNECTING...");
    loadCloudData();
    window.setInterval(() => loadCloudData({ silent: true }), 12000);

    console.log("BATVISION is ready.");
}

initialiseBATVISION();

/* =========================================================
   END OF BATVISION APPLICATION ENGINE
========================================================= */

