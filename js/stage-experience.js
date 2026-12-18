
/* =========================================================
   BATVISION — STAGED EXPERIENCE CONTROLLER
   Adds guided screens without replacing the existing app.js
   ========================================================= */

const BATVISION_STAGES = [
    {
        title: "Welcome",
        sections: ["home"],
        next: "Discover BATVISION"
    },
    {
        title: "Discover",
        sections: ["about", "technology", "workflow"],
        next: "Register player"
    },
    {
        title: "Registration",
        sections: ["register"],
        next: "Connect device"
    },
    {
        title: "Device connection",
        sections: ["hardware"],
        next: "Start batting session"
    },
    {
        title: "Batting session",
        sections: ["shot-recording"],
        next: "View your results"
    },
    {
        title: "Your results",
        sections: ["player-dashboard"],
        next: "View competition"
    },
    {
        title: "Competition",
        sections: ["leaderboards", "analytics"],
        next: "Open admin centre"
    },
    {
        title: "Admin centre",
        sections: ["admin", "roadmap"],
        next: "Return home"
    }
];

let activeStage = 0;
let stagePanels = [];
let stageButtons = [];

/* ---------------------------------------------------------
   ELEMENT HELPERS
--------------------------------------------------------- */

function createElement(tag, className, text = "") {
    const element = document.createElement(tag);

    if (className) {
        element.className = className;
    }

    if (text) {
        element.textContent = text;
    }

    return element;
}

/* ---------------------------------------------------------
   BUILD THE PROGRESS NAVIGATION
--------------------------------------------------------- */

function buildStageNavigation() {
    const navigation = createElement("nav", "bv-stage-navigation");
    navigation.setAttribute("aria-label", "BATVISION stages");

    const topLine = createElement("div", "bv-stage-topline");

    const label = createElement(
        "span",
        "bv-stage-label",
        "YOUR BATVISION JOURNEY"
    );

    const counter = createElement(
        "span",
        "bv-stage-counter"
    );

    counter.id = "bv-stage-counter";

    topLine.append(label, counter);

    const progressTrack = createElement(
        "div",
        "bv-progress-track"
    );

    const progressFill = createElement(
        "div",
        "bv-progress-fill"
    );

    progressFill.id = "bv-progress-fill";

    progressTrack.append(progressFill);

    const steps = createElement("div", "bv-stage-steps");

    BATVISION_STAGES.forEach((stage, index) => {
        const button = createElement(
            "button",
            "bv-stage-step"
        );

        button.type = "button";
        button.textContent = `${String(index + 1).padStart(2, "0")} ${stage.title}`;
        button.dataset.stage = index;
        button.setAttribute(
            "aria-label",
            `Go to stage ${index + 1}: ${stage.title}`
        );

        button.addEventListener("click", () => {
            showStage(index);
        });

        stageButtons.push(button);
        steps.append(button);
    });

    navigation.append(topLine, progressTrack, steps);

    const header = document.getElementById("site-header");

    if (header) {
        header.insertAdjacentElement("afterend", navigation);
    }

    return navigation;
}

/* ---------------------------------------------------------
   CREATE THE STAGE PANELS
--------------------------------------------------------- */

function buildStagePanels() {
    const main = document.getElementById("main-content");

    if (!main) {
        console.error("BATVISION main content not found.");
        return;
    }

    const originalSections = new Map();

    BATVISION_STAGES.forEach(stage => {
        stage.sections.forEach(id => {
            const section = document.getElementById(id);

            if (section) {
                originalSections.set(id, section);
            } else {
                console.warn(`BATVISION section missing: ${id}`);
            }
        });
    });

    main.replaceChildren();

    BATVISION_STAGES.forEach((stage, index) => {
        const panel = createElement("div", "bv-stage-panel");

        panel.dataset.stage = index;
        panel.setAttribute("aria-label", stage.title);

        stage.sections.forEach(id => {
            const section = originalSections.get(id);

            if (section) {
                panel.append(section);
            }
        });

        const controls = createElement(
            "div",
            "bv-stage-controls"
        );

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
            stage.next + " →"
        );

        continueButton.type = "button";

        continueButton.addEventListener("click", () => {
            if (index === BATVISION_STAGES.length - 1) {
                showStage(0);
            } else {
                showStage(index + 1);
            }
        });

        controls.append(backButton, continueButton);
        panel.append(controls);

        stagePanels.push(panel);
        main.append(panel);
    });
}

/* ---------------------------------------------------------
   SWITCH BETWEEN STAGES
--------------------------------------------------------- */

function showStage(index, options = {}) {
    if (
        !Number.isInteger(index) ||
        index < 0 ||
        index >= stagePanels.length
    ) {
        return;
    }

    activeStage = index;

    stagePanels.forEach((panel, panelIndex) => {
        const isActive = panelIndex === index;

        panel.hidden = !isActive;
        panel.classList.toggle("is-active", isActive);
    });

    stageButtons.forEach((button, buttonIndex) => {
        button.classList.toggle(
            "is-active",
            buttonIndex === index
        );

        button.classList.toggle(
            "is-complete",
            buttonIndex < index
        );

        if (buttonIndex === index) {
            button.setAttribute("aria-current", "step");
        } else {
            button.removeAttribute("aria-current");
        }
    });

    const counter = document.getElementById(
        "bv-stage-counter"
    );

    if (counter) {
        counter.textContent =
            `STAGE ${String(index + 1).padStart(2, "0")} / ` +
            `${String(BATVISION_STAGES.length).padStart(2, "0")}`;
    }

    const progress = document.getElementById(
        "bv-progress-fill"
    );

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

/* ---------------------------------------------------------
   KEEP EXISTING INTERNAL LINKS WORKING
--------------------------------------------------------- */

function connectStageLinks() {
    document.addEventListener("click", event => {
        const link = event.target.closest('a[href^="#"]');

        if (!link) return;

        const targetId = link.getAttribute("href").slice(1);

        if (!targetId) return;

        const stageIndex = BATVISION_STAGES.findIndex(
            stage => stage.sections.includes(targetId)
        );

        if (stageIndex === -1) return;

        event.preventDefault();

        showStage(stageIndex);

        history.replaceState(
            null,
            "",
            `#${targetId}`
        );
    });
}

/* ---------------------------------------------------------
   EVENT QR CODE
--------------------------------------------------------- */

function buildEventQR() {
    const hero = document.querySelector(
        "#home .hero-content"
    );

    if (!hero) return;

    const card = createElement("div", "bv-event-qr-card");

    const information = createElement(
        "div",
        "bv-event-qr-info"
    );

    const eyebrow = createElement(
        "span",
        "eyebrow",
        "QUICK ACCESS"
    );

    const heading = createElement(
        "h3",
        "",
        "Enter BATVISION instantly."
    );

    const description = createElement(
        "p",
        "",
        "Scan this event QR code with your phone to open the BATVISION website."
    );

    information.append(eyebrow, heading, description);

    const qrArea = createElement("div", "bv-event-qr-area");

    const qrContainer = createElement(
        "div",
        "bv-event-qr-code"
    );

    qrContainer.id = "bv-event-qr-code";

    const download = createElement(
        "button",
        "bv-qr-download",
        "DOWNLOAD EVENT QR ↓"
    );

    download.type = "button";

    download.addEventListener("click", () => {
        downloadQR(qrContainer, "BATVISION-event-QR.png");
    });

    qrArea.append(qrContainer, download);
    card.append(information, qrArea);

    const actions = hero.querySelector(".hero-actions");

    if (actions) {
        actions.insertAdjacentElement("afterend", card);
    } else {
        hero.append(card);
    }

    if (typeof QRCode !== "undefined") {
        new QRCode(qrContainer, {
            text: window.location.origin + window.location.pathname,
            width: 180,
            height: 180,
            colorDark: "#07111f",
            colorLight: "#ffffff",
            correctLevel: QRCode.CorrectLevel.H
        });
    } else {
        qrContainer.textContent =
            "QR library unavailable. Reload the page.";
    }
}

/* ---------------------------------------------------------
   PLAYER QR DOWNLOAD
--------------------------------------------------------- */

function addPlayerQRDownload() {
    const qrContainer = document.getElementById(
        "player-qr-code"
    );

    if (!qrContainer) return;

    const card = qrContainer.closest(".player-qr-card");

    if (!card || card.querySelector("#bv-player-qr-download")) {
        return;
    }

    const button = createElement(
        "button",
        "bv-qr-download",
        "DOWNLOAD MY PLAYER QR ↓"
    );

    button.id = "bv-player-qr-download";
    button.type = "button";

    button.addEventListener("click", () => {
        downloadQR(qrContainer, "BATVISION-player-QR.png");
    });

    qrContainer.insertAdjacentElement("afterend", button);

    const note = createElement(
        "p",
        "bv-qr-note",
        "Player QR profiles require the shared database for access from other devices. Local demo profiles are stored only in this browser."
    );

    button.insertAdjacentElement("afterend", note);
}

/* ---------------------------------------------------------
   DOWNLOAD A QR CODE IMAGE
--------------------------------------------------------- */

function downloadQR(container, filename) {
    const canvas = container.querySelector("canvas");

    if (canvas) {
        const link = document.createElement("a");

        link.download = filename;
        link.href = canvas.toDataURL("image/png");
        link.click();

        return;
    }

    const image = container.querySelector("img");

    if (image && image.src) {
        const link = document.createElement("a");

        link.download = filename;
        link.href = image.src;
        link.click();

        return;
    }

    alert(
        "The QR code is not ready yet. Please wait a moment and try again."
    );
}

/* ---------------------------------------------------------
   WATCH FOR PLAYER PROFILE UPDATES
--------------------------------------------------------- */

function watchPlayerQR() {
    const container = document.getElementById(
        "player-qr-code"
    );

    if (!container) return;

    const observer = new MutationObserver(() => {
        addPlayerQRDownload();
    });

    observer.observe(container, {
        childList: true,
        subtree: true
    });

    addPlayerQRDownload();
}

/* ---------------------------------------------------------
   INITIALISE
--------------------------------------------------------- */

function initialiseBATVISIONStages() {
    buildStageNavigation();
    buildStagePanels();
    connectStageLinks();
    buildEventQR();
    watchPlayerQR();

    const playerQRLink = location.hash.startsWith("#player=");

    showStage(
        playerQRLink ? 5 : 0,
        { keepScroll: true }
    );

    console.log("BATVISION staged experience ready.");
}

if (document.readyState === "loading") {
    document.addEventListener(
        "DOMContentLoaded",
        initialiseBATVISIONStages,
        { once: true }
    );
} else {
    initialiseBATVISIONStages();
}

