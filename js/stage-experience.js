
/* =========================================================
   BATVISION — STAGED EXPERIENCE CONTROLLER
   Version 2.0
   Guided stages + visible QR codes + downloads
   ========================================================= */

const BATVISION_STAGES = [
    { title: "Welcome", sections: ["home"], next: "Discover BATVISION" },
    { title: "Discover", sections: ["about", "technology", "workflow"], next: "Register player" },
    { title: "Registration", sections: ["register"], next: "Connect device" },
    { title: "Device connection", sections: ["hardware"], next: "Start batting session" },
    { title: "Batting session", sections: ["shot-recording"], next: "View your results" },
    { title: "Your results", sections: ["player-dashboard"], next: "View competition" },
    { title: "Competition", sections: ["leaderboards", "analytics"], next: "Open admin centre" },
    { title: "Admin centre", sections: ["admin", "roadmap"], next: "Return home" }
];

let activeStage = 0;
let stagePanels = [];
let stageButtons = [];

/* =========================================================
   ELEMENT CREATOR
   ========================================================= */

function createElement(tag, className, text = "") {
    const element = document.createElement(tag);

    if (className) element.className = className;
    if (text) element.textContent = text;

    return element;
}

/* =========================================================
   STAGE NAVIGATION
   ========================================================= */

function buildStageNavigation() {
    if (document.querySelector(".bv-stage-navigation")) return;

    const navigation = createElement("nav", "bv-stage-navigation");
    navigation.setAttribute("aria-label", "BATVISION stages");

    const topLine = createElement("div", "bv-stage-topline");

    const label = createElement(
        "span",
        "bv-stage-label",
        "YOUR BATVISION JOURNEY"
    );

    const counter = createElement("span", "bv-stage-counter");
    counter.id = "bv-stage-counter";

    topLine.append(label, counter);

    const progressTrack = createElement("div", "bv-progress-track");
    const progressFill = createElement("div", "bv-progress-fill");

    progressFill.id = "bv-progress-fill";
    progressTrack.append(progressFill);

    const steps = createElement("div", "bv-stage-steps");

    stageButtons = [];

    BATVISION_STAGES.forEach((stage, index) => {
        const button = createElement("button", "bv-stage-step");

        button.type = "button";
        button.textContent =
            `${String(index + 1).padStart(2, "0")} ${stage.title}`;

        button.dataset.stage = index;

        button.setAttribute(
            "aria-label",
            `Go to stage ${index + 1}: ${stage.title}`
        );

        button.addEventListener("click", () => showStage(index));

        stageButtons.push(button);
        steps.append(button);
    });

    navigation.append(topLine, progressTrack, steps);

    const header = document.getElementById("site-header");

    if (header) {
        header.insertAdjacentElement("afterend", navigation);
    } else {
        document.body.prepend(navigation);
    }
}

/* =========================================================
   BUILD STAGE PANELS
   ========================================================= */

function buildStagePanels() {
    const main = document.getElementById("main-content");

    if (!main) {
        console.error("BATVISION main content not found.");
        return;
    }

    stagePanels = [];

    // Keep all original sections and other main content safe.
    const originalSections = new Map();

    BATVISION_STAGES.forEach(stage => {
        stage.sections.forEach(id => {
            const section = document.getElementById(id);

            if (section) {
                originalSections.set(id, section);
            } else {
                console.warn(`Missing BATVISION section: ${id}`);
            }
        });
    });

    main.querySelectorAll(".bv-stage-panel").forEach(panel => {
        panel.remove();
    });

    BATVISION_STAGES.forEach((stage, index) => {
        const panel = createElement("div", "bv-stage-panel");

        panel.dataset.stage = index;
        panel.setAttribute("aria-label", stage.title);
        panel.setAttribute("role", "region");
        panel.hidden = true;

        stage.sections.forEach(id => {
            const section = originalSections.get(id);

            if (section) panel.append(section);
        });

        const controls = createElement("div", "bv-stage-controls");

        const backButton = createElement(
            "button",
            "bv-back-button",
            "← BACK"
        );

        backButton.type = "button";
        backButton.disabled = index === 0;

        backButton.addEventListener("click", () => {
            showStage(activeStage - 1);
        });

        const continueButton = createElement(
            "button",
            "bv-continue-button",
            `${stage.next} →`
        );

        continueButton.type = "button";

        continueButton.addEventListener("click", () => {
            showStage(
                index === BATVISION_STAGES.length - 1 ? 0 : index + 1
            );
        });

        controls.append(backButton, continueButton);
        panel.append(controls);

        stagePanels.push(panel);
        main.append(panel);
    });
}

/* =========================================================
   SHOW A STAGE
   ========================================================= */

function showStage(index, options = {}) {
    if (
        !Number.isInteger(index) ||
        index < 0 ||
        index >= stagePanels.length
    ) return;

    activeStage = index;

    stagePanels.forEach((panel, panelIndex) => {
        const active = panelIndex === index;

        panel.hidden = !active;
        panel.style.display = active ? "" : "none";
        panel.classList.toggle("is-active", active);
    });

    stageButtons.forEach((button, buttonIndex) => {
        button.classList.toggle("is-active", buttonIndex === index);
        button.classList.toggle("is-complete", buttonIndex < index);

        if (buttonIndex === index) {
            button.setAttribute("aria-current", "step");
        } else {
            button.removeAttribute("aria-current");
        }
    });

    const counter = document.getElementById("bv-stage-counter");

    if (counter) {
        counter.textContent =
            `STAGE ${String(index + 1).padStart(2, "0")} / ` +
            `${String(BATVISION_STAGES.length).padStart(2, "0")}`;
    }

    const progress = document.getElementById("bv-progress-fill");

    if (progress) {
        progress.style.width =
            `${((index + 1) / BATVISION_STAGES.length) * 100}%`;
    }

    if (!options.keepScroll) {
        window.scrollTo({
            top: 0,
            behavior: "smooth"
        });
    }

    document.dispatchEvent(
        new CustomEvent("batvision:stagechange", {
            detail: {
                stage: index,
                title: BATVISION_STAGES[index].title
            }
        })
    );
}

/* =========================================================
   INTERNAL NAVIGATION LINKS
   ========================================================= */

function connectStageLinks() {
    document.addEventListener("click", event => {
        if (!(event.target instanceof Element)) return;

        const link = event.target.closest('a[href^="#"]');

        if (!link) return;

        const href = link.getAttribute("href");

        if (!href || href === "#") return;

        const targetId = href.slice(1);

        const stageIndex = BATVISION_STAGES.findIndex(stage =>
            stage.sections.includes(targetId)
        );

        if (stageIndex === -1) return;

        event.preventDefault();
        event.stopImmediatePropagation();

        showStage(stageIndex);

        history.replaceState(null, "", `#${targetId}`);

        requestAnimationFrame(() => {
            document.getElementById(targetId)?.scrollIntoView({
                behavior: "smooth",
                block: "start"
            });
        });
    }, true);
}

/* =========================================================
   EVENT QR CODE — DISPLAYED DIRECTLY ON WEBSITE
   ========================================================= */

function buildEventQR() {
    if (document.getElementById("bv-event-qr-code")) return;

    const hero = document.querySelector("#home .hero-content");

    if (!hero) {
        console.warn("BATVISION hero section not found.");
        return;
    }

    const card = createElement("div", "bv-event-qr-card");

    const information = createElement("div", "bv-event-qr-info");

    const eyebrow = createElement(
        "span",
        "eyebrow",
        "QUICK ACCESS"
    );

    const heading = createElement(
        "h3",
        "",
        "SCAN. ENTER. PLAY."
    );

    const description = createElement(
        "p",
        "",
        "Scan this QR code using your phone camera to open BATVISION instantly."
    );

    information.append(eyebrow, heading, description);

    const qrArea = createElement("div", "bv-event-qr-area");

    const qrContainer = createElement("div", "bv-event-qr-code");
    qrContainer.id = "bv-event-qr-code";

    // The actual public GitHub Pages website address.
    const websiteURL =
        window.location.origin + window.location.pathname;

    // Display the QR as an image directly.
    const qrImage = document.createElement("img");

    qrImage.alt = "BATVISION website access QR code";
    qrImage.width = 220;
    qrImage.height = 220;
    qrImage.loading = "eager";

    qrImage.style.cssText = `
        display: block;
        width: 220px;
        height: 220px;
        max-width: 100%;
        object-fit: contain;
        background: #ffffff;
        padding: 10px;
        border-radius: 14px;
        margin: 0 auto;
    `;

    qrImage.src =
        "https://api.qrserver.com/v1/create-qr-code/" +
        "?size=220x220&format=png&data=" +
        encodeURIComponent(websiteURL);

    qrImage.onerror = () => {
        qrContainer.innerHTML = "";

        const error = createElement(
            "p",
            "bv-qr-error",
            "QR image could not load. Please check your internet connection."
        );

        qrContainer.append(error);
    };

    qrContainer.append(qrImage);

    const download = createElement(
        "button",
        "bv-qr-download",
        "DOWNLOAD EVENT QR ↓"
    );

    download.type = "button";

    download.addEventListener("click", () => {
        downloadQR(
            qrContainer,
            "BATVISION-event-QR.png"
        );
    });

    qrArea.append(qrContainer, download);
    card.append(information, qrArea);

    const actions = hero.querySelector(".hero-actions");

    if (actions) {
        actions.insertAdjacentElement("afterend", card);
    } else {
        hero.append(card);
    }
}

/* =========================================================
   PLAYER QR DOWNLOAD
   ========================================================= */

function addPlayerQRDownload() {
    const qrContainer = document.getElementById("player-qr-code");

    if (!qrContainer) return;

    const card = qrContainer.closest(".player-qr-card");

    if (!card) return;

    if (card.querySelector("#bv-player-qr-download")) return;

    const button = createElement(
        "button",
        "bv-qr-download",
        "DOWNLOAD MY PLAYER QR ↓"
    );

    button.id = "bv-player-qr-download";
    button.type = "button";

    button.addEventListener("click", () => {
        downloadQR(
            qrContainer,
            "BATVISION-player-QR.png"
        );
    });

    qrContainer.insertAdjacentElement("afterend", button);

    const note = createElement(
        "p",
        "bv-qr-note",
        "Player QR profiles require a shared database to open on other devices. Local demo profiles are stored only in this browser."
    );

    button.insertAdjacentElement("afterend", note);
}

/* =========================================================
   QR DOWNLOAD FUNCTION
   ========================================================= */

function downloadQR(container, filename) {
    if (!container) return;

    const canvas = container.querySelector("canvas");

    if (canvas) {
        try {
            const link = document.createElement("a");

            link.download = filename;
            link.href = canvas.toDataURL("image/png");

            document.body.append(link);
            link.click();
            link.remove();

            return;
        } catch (error) {
            console.error("QR canvas download failed:", error);
        }
    }

    const image = container.querySelector("img");

    if (image && image.complete && image.naturalWidth > 0) {
        const link = document.createElement("a");

        link.download = filename;
        link.href = image.src;
        link.target = "_blank";

        document.body.append(link);
        link.click();
        link.remove();

        return;
    }

    alert("The QR code is not ready yet. Please wait and try again.");
}

/* =========================================================
   WATCH FOR PLAYER QR UPDATES
   ========================================================= */

function watchPlayerQR() {
    const container = document.getElementById("player-qr-code");

    if (!container) {
        console.warn("Player QR container not found.");
        return;
    }

    const observer = new MutationObserver(() => {
        addPlayerQRDownload();
    });

    observer.observe(container, {
        childList: true,
        subtree: true
    });

    addPlayerQRDownload();
}

/* =========================================================
   INITIALISE
   ========================================================= */

function initialiseBATVISIONStages() {
    const main = document.getElementById("main-content");

    if (!main) {
        console.error("Cannot initialise: #main-content is missing.");
        return;
    }

    buildStageNavigation();
    buildStagePanels();
    connectStageLinks();
    buildEventQR();
    watchPlayerQR();

    const playerQRLink = location.hash.startsWith("#player=");

    showStage(playerQRLink ? 5 : 0, {
        keepScroll: true
    });

    console.log("BATVISION staged experience ready.");
}

/* =========================================================
   PAGE READY
   ========================================================= */

if (document.readyState === "loading") {
    document.addEventListener(
        "DOMContentLoaded",
        initialiseBATVISIONStages,
        { once: true }
    );
} else {
    initialiseBATVISIONStages();
}
