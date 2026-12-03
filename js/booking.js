
/* =========================================
   BARBERAGENDA
   SISTEMA DE AGENDAMENTO
========================================= */

import {
    auth,
    database,
    ref,
    get,
    set,
    onValue,
    runTransaction
} from "./firebase.js";

import {
    signInAnonymously
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
    SLOT_INTERVAL,
    formatTimeKey,
    normalizeProfessionals,
    normalizeServices
} from "./catalog.js";

/* =========================================
   CONFIGURAÇÕES INICIAIS
========================================= */

let SERVICES = [];
let PROFESSIONALS = [];
const BUSINESS_LOGO_PATH = "./assets/agenda-barber-logo.png";

// Horários de funcionamento.
// 0 = Domingo | 1 = Segunda | 6 = Sábado

const BUSINESS_HOURS = {
    0: null,

    1: {
        open: "09:00",
        close: "18:00"
    },

    2: {
        open: "09:00",
        close: "18:00"
    },

    3: {
        open: "09:00",
        close: "18:00"
    },

    4: {
        open: "09:00",
        close: "18:00"
    },

    5: {
        open: "09:00",
        close: "18:00"
    },

    6: {
        open: "09:00",
        close: "14:00"
    }
};

// Quantidade de meses que o cliente pode avançar.
const MAX_MONTHS_AHEAD = 3;


/* =========================================
   ELEMENTOS HTML
========================================= */

const servicesList = document.getElementById("services-list");
const bookingServices = document.getElementById("booking-services");
const professionalOptions = document.getElementById("professional-options");
const selectedProfessionalName = document.getElementById("selected-professional-name");
const selectedProfessionalAvatar = document.getElementById("selected-professional-avatar");
const mobileBookingTop = document.getElementById("mobile-booking-top");
const mobileBackButton = document.getElementById("mobile-back");
const mobilePageCount = document.getElementById("mobile-page-count");
const mobilePageTitle = document.getElementById("mobile-page-title");
const mobileProgressFill = document.getElementById("mobile-progress-fill");
const mobileProfessionalPanel = document.getElementById("mobile-professional-panel");
const mobileServicePanel = document.getElementById("mobile-service-panel");
const mobileDatePicker = document.getElementById("mobile-date-picker");

const bookingForm = document.getElementById("booking-form");
const bookingSuccess = document.getElementById("booking-success");

const calendarMonth = document.getElementById("calendar-month");
const calendarDays = document.getElementById("calendar-days");

const prevMonthButton = document.getElementById("prev-month");
const nextMonthButton = document.getElementById("next-month");

const timeOptions = document.getElementById("time-options");
const selectedDateLabel = document.getElementById("selected-date-label");

const bookingSummary = document.getElementById("booking-summary");

const customerName = document.getElementById("customer-name");
const customerPhone = document.getElementById("customer-phone");
const customerNotes = document.getElementById("customer-notes");

const confirmButton = document.getElementById("confirm-booking");

const successDetails = document.getElementById("success-details");

const currentYear = document.getElementById("current-year");


/* =========================================
   ESTADO DO AGENDAMENTO
========================================= */

const today = new Date();

let currentMonth = new Date(
    today.getFullYear(),
    today.getMonth(),
    1
);

let selectedService = null;
let selectedProfessional = null;
let selectedDate = null;
let selectedTime = null;

let currentStep = 1;
let isSubmitting = false;
let mobilePage = 0;
let mobileFlowActive = false;
const mobileMediaQuery = window.matchMedia("(max-width: 680px)");
let isMobileViewport = mobileMediaQuery.matches;


/* =========================================
   UTILITÁRIOS
========================================= */

function formatDate(date) {
    const year = date.getFullYear();

    const month = String(
        date.getMonth() + 1
    ).padStart(2, "0");

    const day = String(
        date.getDate()
    ).padStart(2, "0");

    return `${year}-${month}-${day}`;
}


function formatDateBR(dateString) {
    const [year, month, day] = dateString.split("-");

    return `${day}/${month}/${year}`;
}


function formatCurrency(value) {
    return Number(value).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL"
    });
}


function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => {
        const characters = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        };

        return characters[character];
    });
}

function getInitials(name) {
    return String(name)
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map(part => part.charAt(0).toLocaleUpperCase("pt-BR"))
        .join("");
}

function applyBusinessLogo(logoPath) {
    document.querySelectorAll("[data-business-logo]").forEach(element => {
        const fallback = element.dataset.fallback || "B.";
        element.replaceChildren();

        if (!logoPath) {
            element.textContent = fallback;
            element.classList.remove("has-business-logo");
            return;
        }

        const image = document.createElement("img");
        image.src = logoPath;
        image.alt = "";
        image.setAttribute("aria-hidden", "true");
        image.addEventListener("error", () => {
            console.error("Não foi possível carregar a logo da empresa.");
            element.textContent = fallback;
            element.classList.remove("has-business-logo");
        }, { once: true });

        element.appendChild(image);
        element.classList.add("has-business-logo");
    });
}

applyBusinessLogo(BUSINESS_LOGO_PATH);


function showFeedback(message, type = "error") {
    let feedback = document.getElementById("booking-feedback");

    if (!feedback) {
        feedback = document.createElement("div");

        feedback.id = "booking-feedback";
        feedback.className = "booking-feedback";
        feedback.setAttribute("role", "alert");

        bookingForm.prepend(feedback);
    }

    feedback.textContent = message;
    feedback.dataset.type = type;
    feedback.hidden = false;
}


function hideFeedback() {
    const feedback = document.getElementById("booking-feedback");

    if (feedback) {
        feedback.hidden = true;
    }
}


function isSameDay(dateA, dateB) {
    return (
        dateA.getFullYear() === dateB.getFullYear() &&
        dateA.getMonth() === dateB.getMonth() &&
        dateA.getDate() === dateB.getDate()
    );
}


function getTodayWithoutTime() {
    return new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate()
    );
}


/* =========================================
   SERVIÇOS
========================================= */

function renderServices() {
    const activeServices = SERVICES.filter(service => service.active);

    if (servicesList) {
        servicesList.innerHTML = activeServices.length
            ? activeServices.map(service => `
            <article class="service-card">

                <div class="service-card-content">
                    <span class="service-duration">
                        ${service.duration} minutos
                    </span>

                    <h3>${escapeHTML(service.name)}</h3>

                    <p>${escapeHTML(service.description)}</p>
                </div>

                <div class="service-card-footer">
                    <strong>${formatCurrency(service.price)}</strong>
                    <span>Atendimento</span>
                </div>

            </article>
        `).join("")
            : '<p class="empty-message">Nenhum serviço disponível no momento.</p>';
    }

    if (bookingServices) {
        bookingServices.innerHTML = activeServices.length
            ? activeServices.map(service => `
            <button
                type="button"
                class="service-option${selectedService?.id === service.id ? " selected" : ""}"
                data-service="${service.id}"
                aria-pressed="${selectedService?.id === service.id}"
            >

                <span class="service-option-info">
                    <strong>${escapeHTML(service.name)}</strong>
                    <small>${escapeHTML(service.description)}</small>
                    <small>${service.duration} minutos</small>
                </span>

                <span class="service-option-price">
                    ${formatCurrency(service.price)}
                </span>

            </button>

        `).join("")
            : '<p class="empty-message">Nenhum serviço disponível no momento.</p>';

        document.querySelectorAll(".service-option").forEach(button => {
            button.addEventListener("click", () => {
                selectService(button.dataset.service);
            });
        });
    }
}

function renderProfessionals() {
    if (!professionalOptions) return;

    const activeProfessionals = PROFESSIONALS.filter(
        professional => professional.active
    );

    professionalOptions.innerHTML = activeProfessionals.length
        ? activeProfessionals.map(professional => `
        <button
            type="button"
            class="professional-option${selectedProfessional?.id === professional.id ? " selected" : ""}"
            data-professional="${professional.id}"
            aria-pressed="${selectedProfessional?.id === professional.id}"
        >
            <span class="professional-avatar" aria-hidden="true">${escapeHTML(getInitials(professional.name))}</span>
            <span class="professional-option-info">
                <strong>${escapeHTML(professional.name)}</strong>
                <small>Barbeiro</small>
            </span>
            <span class="professional-check" aria-hidden="true">✓</span>
        </button>
    `).join("")
        : '<p class="empty-message">Nenhum profissional disponível no momento.</p>';

    professionalOptions.querySelectorAll(".professional-option").forEach(button => {
        button.addEventListener("click", () => {
            selectProfessional(button.dataset.professional);
        });
    });
}

function loadSiteSettings() {
    onValue(
        ref(database, "siteSettings"),
        snapshot => {
            try {
                const settings = snapshot.val() || {};

                if (
                    typeof settings !== "object" ||
                    Array.isArray(settings)
                ) {
                    throw new TypeError("As configurações da empresa estão inválidas.");
                }

                const catalog = settings.catalog || {};
                const nextProfessionals = normalizeProfessionals(
                    catalog.professionals
                );
                const nextServices = normalizeServices(catalog.services);
                const previousService = selectedService;
                const previousProfessionalId = selectedProfessional?.id;

                PROFESSIONALS = nextProfessionals;
                SERVICES = nextServices;
                selectedProfessional = PROFESSIONALS.find(
                    professional =>
                        professional.id === previousProfessionalId &&
                        professional.active
                ) || null;
                selectedService = SERVICES.find(
                    service =>
                        service.id === previousService?.id &&
                        service.active
                ) || null;

                const selectionChanged =
                    (previousProfessionalId && !selectedProfessional) ||
                    (previousService && (
                        !selectedService ||
                        previousService.duration !== selectedService.duration
                    ));

                if (selectionChanged) {
                    selectedDate = null;
                    selectedTime = null;
                    mobileDatePicker.value = "";
                    selectedDateLabel.textContent = "Selecione uma data";
                    timeOptions.innerHTML = `
                        <p class="empty-message">
                            Primeiro escolha uma data.
                        </p>
                    `;
                    renderCalendar();
                }

                renderServices();
                renderProfessionals();

                if (selectedProfessional) {
                    selectedProfessionalName.textContent =
                        selectedProfessional.name;
                    selectedProfessionalAvatar.textContent =
                        getInitials(selectedProfessional.name);
                } else {
                    selectedProfessionalName.textContent =
                        "Selecione um profissional";
                    selectedProfessionalAvatar.textContent = "B.";
                }

                updateStepButtons();
            } catch (error) {
                console.error("Erro ao aplicar as configurações da empresa:", error);
            }
        },
        error => {
            console.error("Não foi possível carregar as configurações da empresa:", error);
        }
    );
}


function selectProfessional(professionalId) {
    selectedProfessional = PROFESSIONALS.find(
        professional => professional.id === professionalId && professional.active
    );

    if (!selectedProfessional) return;

    professionalOptions.querySelectorAll(".professional-option").forEach(button => {
        const active = button.dataset.professional === professionalId;

        button.classList.toggle("selected", active);
        button.setAttribute("aria-pressed", String(active));
    });

    selectedProfessionalName.textContent = selectedProfessional.name;
    selectedProfessionalAvatar.textContent = getInitials(selectedProfessional.name);
    selectedDate = null;
    selectedTime = null;
    mobileDatePicker.value = "";
    selectedDateLabel.textContent = "Selecione uma data";
    timeOptions.innerHTML = `
        <p class="empty-message">
            Primeiro escolha uma data.
        </p>
    `;

    updateStepButtons();
    hideFeedback();
}


function selectService(serviceId) {
    const selectionChanged = selectedService?.id !== serviceId;
    selectedService = SERVICES.find(
        service => service.id === serviceId && service.active
    );

    if (!selectedService) return;

    if (selectionChanged) {
        selectedDate = null;
        selectedTime = null;
        mobileDatePicker.value = "";
        selectedDateLabel.textContent = "Selecione uma data";
        timeOptions.innerHTML = `
            <p class="empty-message">
                Primeiro escolha uma data.
            </p>
        `;
        renderCalendar();
    }

    document.querySelectorAll(".service-option").forEach(button => {
        const active = button.dataset.service === serviceId;

        button.classList.toggle("selected", active);
        button.setAttribute("aria-pressed", String(active));
    });

    updateStepButtons();

    hideFeedback();
}


/* =========================================
   NAVEGAÇÃO ENTRE ETAPAS
========================================= */

function changeStep(step) {
    if (step < 1 || step > 3) return;

    currentStep = step;

    document.querySelectorAll(".booking-step").forEach(element => {
        const active = Number(element.dataset.content) === step;

        element.classList.toggle("active", active);
    });

    document.querySelectorAll(".progress-step").forEach(element => {
        const number = Number(element.dataset.step);

        element.classList.toggle("active", number === step);
        element.classList.toggle("completed", number < step);
    });

    updateStepButtons();

    hideFeedback();
}

function changeMobilePage(page) {
    if (page < 1 || page > 4) return;

    mobilePage = page;
    mobileFlowActive = true;
    document.body.classList.add("mobile-booking-active");
    mobileBookingTop.hidden = false;

    const pageDetails = {
        1: { title: "Escolha seu profissional", step: 1 },
        2: { title: "Escolha seu serviço", step: 2 },
        3: { title: "Escolha data e horário", step: 3 },
        4: { title: "Seus dados", step: 4 }
    }[page];

    mobilePageCount.textContent = `${page} de 4`;
    mobilePageTitle.textContent = pageDetails.title;
    mobileProgressFill.style.width = `${(page / 4) * 100}%`;
    mobileBookingTop.querySelector('[role="progressbar"]')
        .setAttribute("aria-valuenow", String(page));

    mobileProfessionalPanel.classList.toggle("active", page === 1);
    mobileServicePanel.classList.toggle("active", page === 2);

    const contentStep = page <= 2 ? 1 : page - 1;
    changeStep(contentStep);
    bookingForm.scrollTop = 0;
    document.querySelector(".booking-content").scrollTop = 0;
}


function returnToMobileWelcome() {
    mobilePage = 0;
    mobileFlowActive = false;
    document.body.classList.remove("mobile-booking-active");
    mobileBookingTop.hidden = true;
    changeStep(1);
    window.scrollTo({ top: 0, behavior: "smooth" });
}


function startMobileBooking(event) {
    if (!isMobileViewport) return;

    event.preventDefault();

    if (bookingForm.hidden) {
        resetBooking();
    }

    changeMobilePage(1);
}


function updateMobileViewport() {
    isMobileViewport = mobileMediaQuery.matches;

    if (!isMobileViewport) {
        mobilePage = 0;
        mobileFlowActive = false;
        document.body.classList.remove("mobile-booking-active");
        mobileBookingTop.hidden = true;
    }

    updateStepButtons();
}


function updateStepButtons() {
    const nextButtons = document.querySelectorAll(
        '.booking-step[data-content="1"] .next-step'
    );

    nextButtons.forEach(button => {
        if (isMobileViewport && mobileFlowActive) {
            button.disabled = mobilePage === 1
                ? !selectedProfessional
                : !selectedProfessional || !selectedService;

            button.querySelector(".mobile-next-label").textContent =
                mobilePage === 1 ? "Escolher serviço" : "Escolher data e horário";
            return;
        }

        button.disabled = !selectedService || !selectedProfessional;
    });

    const dateButtons = document.querySelectorAll(
        '.booking-step[data-content="2"] .next-step'
    );

    dateButtons.forEach(button => {
        button.disabled = !selectedDate || !selectedTime;
    });
}


document.querySelectorAll(".next-step").forEach(button => {
    button.addEventListener("click", () => {

        if (currentStep === 1 && !selectedProfessional) {
            showFeedback("Selecione um profissional para continuar.");
            return;
        }

        if (currentStep === 1 && isMobileViewport && mobileFlowActive) {
            if (mobilePage === 1) {
                changeMobilePage(2);
                return;
            }

            if (!selectedService) {
                showFeedback("Selecione um serviço para continuar.");
                return;
            }

            changeMobilePage(3);
            return;
        }

        if (currentStep === 1 && !selectedService) {
            showFeedback("Selecione um serviço para continuar.");
            return;
        }

        if (currentStep === 2) {
            if (!selectedDate || !selectedTime) {
                showFeedback("Selecione uma data e um horário.");
                return;
            }

            renderBookingSummary();
        }

        if (isMobileViewport && mobileFlowActive) {
            changeMobilePage(4);
        } else {
            changeStep(currentStep + 1);
        }
    });
});


document.querySelectorAll(".prev-step").forEach(button => {
    button.addEventListener("click", () => {
        if (isMobileViewport && mobileFlowActive) {
            changeMobilePage(mobilePage - 1);
        } else {
            changeStep(currentStep - 1);
        }
    });
});

mobileBackButton.addEventListener("click", () => {
    if (mobilePage === 1) {
        returnToMobileWelcome();
    } else {
        changeMobilePage(mobilePage - 1);
    }
});

document.querySelector(".header .logo").addEventListener("click", event => {
    if (!isMobileViewport || !mobileFlowActive) return;

    event.preventDefault();
    returnToMobileWelcome();
});

document.querySelector(".header-link").addEventListener("click", startMobileBooking);
document.querySelector(".hero-text .primary-button").addEventListener("click", startMobileBooking);

if (mobileMediaQuery.addEventListener) {
    mobileMediaQuery.addEventListener("change", updateMobileViewport);
} else {
    mobileMediaQuery.addListener(updateMobileViewport);
}


/* =========================================
   CALENDÁRIO
========================================= */

function renderCalendar() {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();

    calendarMonth.textContent = currentMonth.toLocaleDateString(
        "pt-BR",
        {
            month: "long",
            year: "numeric"
        }
    );

    calendarDays.innerHTML = "";

    const firstDay = new Date(year, month, 1).getDay();

    const lastDay = new Date(year, month + 1, 0).getDate();

    const todayDate = getTodayWithoutTime();

    for (let i = 0; i < firstDay; i++) {
        const emptyDay = document.createElement("span");

        emptyDay.className = "calendar-empty";

        calendarDays.appendChild(emptyDay);
    }

    for (let day = 1; day <= lastDay; day++) {
        const date = new Date(year, month, day);

        const dateString = formatDate(date);

        const weekday = date.getDay();

        const isPast = date < todayDate;

        const isClosed = !BUSINESS_HOURS[weekday];

        const isSelected = selectedDate === dateString;

        const button = document.createElement("button");

        button.type = "button";
        button.className = "calendar-day";

        button.textContent = day;

        button.disabled = isPast || isClosed;

        if (isSelected) {
            button.classList.add("selected");
        }

        if (isSameDay(date, todayDate)) {
            button.classList.add("today");
        }

        if (isClosed) {
            button.classList.add("closed");
        }

        button.addEventListener("click", () => {
            selectDate(dateString);
        });

        calendarDays.appendChild(button);
    }

    updateCalendarNavigation();
}


function updateCalendarNavigation() {
    const firstAllowedMonth = new Date(
        today.getFullYear(),
        today.getMonth(),
        1
    );

    const lastAllowedMonth = new Date(
        today.getFullYear(),
        today.getMonth() + MAX_MONTHS_AHEAD,
        1
    );

    prevMonthButton.disabled =
        currentMonth <= firstAllowedMonth;

    nextMonthButton.disabled =
        currentMonth >= lastAllowedMonth;
}


prevMonthButton.addEventListener("click", () => {
    currentMonth = new Date(
        currentMonth.getFullYear(),
        currentMonth.getMonth() - 1,
        1
    );

    renderCalendar();
});


nextMonthButton.addEventListener("click", () => {
    currentMonth = new Date(
        currentMonth.getFullYear(),
        currentMonth.getMonth() + 1,
        1
    );

    renderCalendar();
});

mobileDatePicker.addEventListener("change", async () => {
    const dateString = mobileDatePicker.value;

    if (!dateString) return;

    const selectedCalendarDate = new Date(`${dateString}T12:00:00`);

    if (!BUSINESS_HOURS[selectedCalendarDate.getDay()]) {
        mobileDatePicker.value = "";
        selectedDate = null;
        selectedTime = null;
        selectedDateLabel.textContent = "Selecione uma data";
        timeOptions.innerHTML = `
            <p class="empty-message">
                Não atendemos aos domingos. Escolha outro dia.
            </p>
        `;
        updateStepButtons();
        return;
    }

    await selectDate(dateString);
});


/* =========================================
   SELEÇÃO DE DATA
========================================= */

async function selectDate(dateString) {
    selectedDate = dateString;
    selectedTime = null;
    mobileDatePicker.value = dateString;

    renderCalendar();

    selectedDateLabel.textContent = formatDateBR(dateString);

    timeOptions.innerHTML = `
        <p class="empty-message">
            Carregando horários...
        </p>
    `;

    updateStepButtons();

    hideFeedback();

    await renderAvailableTimes();
}


/* =========================================
   GERAÇÃO DE HORÁRIOS
========================================= */

function generateTimeSlots(dateString) {
    const date = new Date(`${dateString}T12:00:00`);

    const weekday = date.getDay();

    const schedule = BUSINESS_HOURS[weekday];

    if (!schedule) return [];

    const [openHour, openMinute] = schedule.open.split(":").map(Number);

    const [closeHour, closeMinute] = schedule.close.split(":").map(Number);

    const startMinutes = openHour * 60 + openMinute;

    const endMinutes = closeHour * 60 + closeMinute;

    const slots = [];

    for (
        let minutes = startMinutes;
        minutes < endMinutes;
        minutes += SLOT_INTERVAL
    ) {
        const hour = Math.floor(minutes / 60);

        const minute = minutes % 60;

        const time = [
            String(hour).padStart(2, "0"),
            String(minute).padStart(2, "0")
        ].join(":");

        // Não oferece horários anteriores ao momento atual.
        if (isSameDay(date, new Date())) {
            const currentMinutes =
                new Date().getHours() * 60 +
                new Date().getMinutes();

            if (minutes <= currentMinutes) continue;
        }

        slots.push(time);
    }

    return slots;
}

function getServiceSlotKeys(startTime, duration) {
    const durationInMinutes = Number(duration);

    if (
        !Number.isInteger(durationInMinutes) ||
        durationInMinutes < SLOT_INTERVAL ||
        durationInMinutes % SLOT_INTERVAL !== 0
    ) {
        throw new RangeError("A duração do serviço não é válida.");
    }

    const [hour, minute] = startTime.split(":").map(Number);
    const startMinutes = hour * 60 + minute;
    const slotCount = durationInMinutes / SLOT_INTERVAL;

    return Array.from({ length: slotCount }, (_, index) => {
        const totalMinutes = startMinutes + index * SLOT_INTERVAL;
        const slotHour = String(Math.floor(totalMinutes / 60)).padStart(2, "0");
        const slotMinute = String(totalMinutes % 60).padStart(2, "0");

        return formatTimeKey(`${slotHour}:${slotMinute}`);
    });
}

function serviceFitsBusinessHours(dateString, startTime, duration) {
    const date = new Date(`${dateString}T12:00:00`);
    const schedule = BUSINESS_HOURS[date.getDay()];

    if (!schedule) return false;

    const [openHour, openMinute] = schedule.open.split(":").map(Number);
    const [closeHour, closeMinute] = schedule.close.split(":").map(Number);
    const [startHour, startMinute] = startTime.split(":").map(Number);
    const closeMinutes = closeHour * 60 + closeMinute;
    const startMinutes = startHour * 60 + startMinute;

    return (
        startMinutes >= openHour * 60 + openMinute &&
        startMinutes + Number(duration) <= closeMinutes
    );
}


/* =========================================
   HORÁRIOS DISPONÍVEIS NO FIREBASE
========================================= */

async function renderAvailableTimes() {
    const dateString = selectedDate;
    const professionalId = selectedProfessional?.id;

    if (!dateString || !professionalId) return;

    try {
        const slotsReference = ref(
            database,
            `slots/${dateString}/${professionalId}`
        );

        const legacySlotsReference = ref(database, `slots/${dateString}`);
        const availabilityBlockReference = ref(
            database,
            `siteSettings/availabilityBlocks/${dateString}`
        );
        const [snapshot, legacySnapshot, availabilityBlockSnapshot] = await Promise.all([
            get(slotsReference),
            get(legacySlotsReference),
            get(availabilityBlockReference)
        ]);

        const occupiedSlots = snapshot.exists()
            ? snapshot.val()
            : {};
        const legacyOccupiedSlots = legacySnapshot.exists()
            ? legacySnapshot.val()
            : {};
        const availabilityBlock = availabilityBlockSnapshot.val() || {};
        const blockedSlots = availabilityBlock.slots || {};

        if (
            selectedDate !== dateString ||
            selectedProfessional?.id !== professionalId
        ) {
            return;
        }

        if (availabilityBlock.fullDay === true) {
            selectedTime = null;
            timeOptions.innerHTML = `
                <p class="empty-message">
                    A barbearia está fechada nesta data. Escolha outro dia.
                </p>
            `;
            updateStepButtons();
            return;
        }

        const serviceDuration = selectedService?.duration || SLOT_INTERVAL;
        const availableTimes = generateTimeSlots(dateString).filter(time =>
            serviceFitsBusinessHours(dateString, time, serviceDuration) &&
            !getServiceSlotKeys(time, serviceDuration)
                .some(timeKey => blockedSlots[timeKey] === true)
        );

        if (selectedTime && !availableTimes.includes(selectedTime)) {
            selectedTime = null;
        }

        timeOptions.innerHTML = "";

        if (availableTimes.length === 0) {
            timeOptions.innerHTML = `
                <p class="empty-message">
                    Não existem horários disponíveis nesta data.
                </p>
            `;

            updateStepButtons();
            return;
        }

        let availableCount = 0;

        availableTimes.forEach(time => {
            const slotKeys = getServiceSlotKeys(time, serviceDuration);
            const occupied = slotKeys.some(timeKey =>
                Boolean(occupiedSlots?.[timeKey]) ||
                legacyOccupiedSlots?.[timeKey] === true
            );

            const button = document.createElement("button");

            button.type = "button";
            button.className = "time-option";
            button.textContent = time;

            button.disabled = occupied;

            if (occupied) {
                button.classList.add("occupied");
                button.title = "Horário já reservado";
            } else {
                availableCount++;

                button.addEventListener("click", () => {
                    selectTime(time);
                });
            }

            if (selectedTime === time && !occupied) {
                button.classList.add("selected");
            }

            timeOptions.appendChild(button);
        });

        if (availableCount === 0) {
            timeOptions.innerHTML = `
                <p class="empty-message">
                    Todos os horários deste dia já foram reservados.
                    Escolha outra data.
                </p>
            `;
        }

    } catch (error) {
        console.error("Erro ao carregar horários:", error);

        timeOptions.innerHTML = `
            <p class="empty-message">
                Não foi possível carregar os horários.
                Tente novamente.
            </p>
        `;
    }

    updateStepButtons();
}


/* =========================================
   SELEÇÃO DE HORÁRIO
========================================= */

function selectTime(time) {
    selectedTime = time;

    document.querySelectorAll(".time-option").forEach(button => {
        button.classList.toggle(
            "selected",
            button.textContent === time
        );
    });

    updateStepButtons();

    hideFeedback();
}


/* =========================================
   RESUMO DO AGENDAMENTO
========================================= */

function renderBookingSummary() {
    if (!selectedProfessional || !selectedService || !selectedDate || !selectedTime) {
        return;
    }

    bookingSummary.innerHTML = `
        <div class="summary-item">
            <span>Profissional</span>
            <strong>${escapeHTML(selectedProfessional.name)}</strong>
        </div>

        <div class="summary-item">
            <span>Serviço</span>
            <strong>${escapeHTML(selectedService.name)}</strong>
        </div>

        <div class="summary-item">
            <span>Data</span>
            <strong>${formatDateBR(selectedDate)}</strong>
        </div>

        <div class="summary-item">
            <span>Horário</span>
            <strong>${selectedTime}</strong>
        </div>

        <div class="summary-item">
            <span>Duração</span>
            <strong>${selectedService.duration} minutos</strong>
        </div>

        <div class="summary-total">
            <span>Valor do atendimento</span>
            <strong>${formatCurrency(selectedService.price)}</strong>
        </div>
    `;
}


/* =========================================
   MÁSCARA DE TELEFONE
========================================= */

customerPhone.addEventListener("input", event => {
    let value = event.target.value.replace(/\D/g, "");

    value = value.slice(0, 11);

    if (value.length > 10) {
        value = value.replace(
            /^(\d{2})(\d{5})(\d{4})$/,
            "($1) $2-$3"
        );
    } else if (value.length > 6) {
        value = value.replace(
            /^(\d{2})(\d{4})(\d{0,4})$/,
            "($1) $2-$3"
        );
    } else if (value.length > 2) {
        value = value.replace(
            /^(\d{2})(\d{0,5})$/,
            "($1) $2"
        );
    }

    event.target.value = value;
});


/* =========================================
   CONFIRMAÇÃO DO AGENDAMENTO
========================================= */

async function releaseReservedSlots(slotReferences, reservationToken) {
    const transactions = await Promise.all(
        slotReferences.map(slotReference =>
            runTransaction(slotReference, currentValue =>
                currentValue === reservationToken ? null : undefined
            )
        )
    );

    if (transactions.some(transaction => !transaction.committed)) {
        throw new Error("Não foi possível liberar todos os horários reservados.");
    }
}


async function confirmBooking(event) {
    event.preventDefault();

    if (isSubmitting) return;

    hideFeedback();

    if (!selectedProfessional || !selectedService || !selectedDate || !selectedTime) {
        showFeedback("Confira o profissional, o serviço, a data e o horário.");
        return;
    }

    const name = customerName.value.trim().slice(0, 80);

    const phone = customerPhone.value.trim();

    const notes = customerNotes.value.trim().slice(0, 300);

    const phoneNumbers = phone.replace(/\D/g, "");

    if (name.length < 2) {
        showFeedback("Informe seu nome completo.");
        customerName.focus();
        return;
    }

    if (phoneNumbers.length < 10 || phoneNumbers.length > 11) {
        showFeedback("Informe um número de WhatsApp válido.");
        customerPhone.focus();
        return;
    }

    // Confere novamente se a data e horário não ficaram no passado.
    const selectedDateTime = new Date(
        `${selectedDate}T${selectedTime}:00`
    );

    if (selectedDateTime <= new Date()) {
        showFeedback("Esse horário já passou. Escolha outro.");
        changeStep(2);
        return;
    }

    isSubmitting = true;

    confirmButton.disabled = true;

    confirmButton.textContent = "Confirmando...";

    let reservationToken = null;
    const reservedSlotReferences = [];
    let appointmentSaved = false;

    try {
        const timeKey = formatTimeKey(selectedTime);
        const slotKeys = getServiceSlotKeys(
            selectedTime,
            selectedService.duration
        );
        const availabilityBlockSnapshot = await get(
            ref(database, `siteSettings/availabilityBlocks/${selectedDate}`)
        );
        const availabilityBlock = availabilityBlockSnapshot.val() || {};
        const blockedSlots = availabilityBlock.slots || {};

        if (
            availabilityBlock.fullDay === true ||
            slotKeys.some(slotKey => blockedSlots[slotKey] === true)
        ) {
            showFeedback("Esse período foi bloqueado. Escolha outro horário.");
            selectedTime = null;
            changeStep(2);
            await renderAvailableTimes();
            return;
        }

        await auth.authStateReady();

        const bookingUser = auth.currentUser ||
            (await signInAnonymously(auth)).user;
        reservationToken =
            `${bookingUser.uid}_${Date.now()}_${Math.random().toString(36).slice(2)}`;

        const slotReferences = slotKeys.map(slotKey =>
            ref(
                database,
                `slots/${selectedDate}/${selectedProfessional.id}/${slotKey}`
            )
        );

        for (const slotReference of slotReferences) {
            const transaction = await runTransaction(
                slotReference,
                currentValue => currentValue === null
                    ? reservationToken
                    : undefined
            );

            if (!transaction.committed) {
                await releaseReservedSlots(
                    reservedSlotReferences,
                    reservationToken
                );
                reservedSlotReferences.length = 0;

                showFeedback(
                    "Esse horário acabou de ser reservado por outra pessoa. Escolha outro."
                );

                selectedTime = null;
                changeStep(2);
                await renderAvailableTimes();

                return;
            }

            reservedSlotReferences.push(slotReference);
        }

        const storageKey = `${timeKey}_${selectedProfessional.id}`;
        const appointmentReference = ref(
            database,
            `appointments/${selectedDate}/${storageKey}`
        );

        const appointmentData = {
            name: name,
            phone: phone,
            professional: selectedProfessional.name,
            professionalId: selectedProfessional.id,
            service: selectedService.name,
            serviceId: selectedService.id,
            serviceDuration: selectedService.duration,
            date: selectedDate,
            time: selectedTime,
            timeKey: timeKey,
            storageKey: storageKey,
            slotKeys,
            reservationToken,
            notes: notes,
            status: "pendente",
            createdAt: Date.now()
        };

        await set(appointmentReference, appointmentData);
        appointmentSaved = true;

        showBookingSuccess(appointmentData);

    } catch (error) {
        if (!appointmentSaved && reservedSlotReferences.length > 0) {
            try {
                await releaseReservedSlots(
                    reservedSlotReferences,
                    reservationToken
                );
            } catch (releaseError) {
                console.error("Erro ao liberar os horários reservados:", releaseError);
            }
        }

        console.error("Erro ao realizar agendamento:", error);

        if (error?.code === "PERMISSION_DENIED") {
            showFeedback(
                "Esse horário não está mais disponível. Escolha outro horário."
            );
            selectedTime = null;
            changeStep(2);
            await renderAvailableTimes();
        } else {
            showFeedback(
                "Não foi possível concluir o agendamento. Verifique sua conexão e tente novamente."
            );
        }

    } finally {
        isSubmitting = false;

        confirmButton.disabled = false;

        confirmButton.innerHTML = `
            Confirmar agendamento
            <span>→</span>
        `;
    }
}


bookingForm.addEventListener(
    "submit",
    confirmBooking
);


/* =========================================
   TELA DE SUCESSO
========================================= */

function showBookingSuccess(appointment) {
    bookingForm.hidden = true;
    mobileBookingTop.hidden = true;

    bookingSuccess.hidden = false;

    successDetails.innerHTML = `
        <div class="success-detail">
            <span>Cliente</span>
            <strong>${escapeHTML(appointment.name)}</strong>
        </div>

        <div class="success-detail">
            <span>Profissional</span>
            <strong>${escapeHTML(appointment.professional)}</strong>
        </div>

        <div class="success-detail">
            <span>Serviço</span>
            <strong>${escapeHTML(appointment.service)}</strong>
        </div>

        <div class="success-detail">
            <span>Data</span>
            <strong>${formatDateBR(appointment.date)}</strong>
        </div>

        <div class="success-detail">
            <span>Horário</span>
            <strong>${appointment.time}</strong>
        </div>

        <div class="success-detail">
            <span>Status</span>
            <strong>Agendamento pendente</strong>
        </div>
    `;

    bookingSuccess.scrollIntoView({
        behavior: "smooth",
        block: "center"
    });
}


/* =========================================
   NOVO AGENDAMENTO
========================================= */

function resetBooking() {
    selectedService = null;
    selectedProfessional = null;
    selectedDate = null;
    selectedTime = null;

    bookingForm.reset();

    bookingForm.hidden = false;

    bookingSuccess.hidden = true;

    currentMonth = new Date(
        new Date().getFullYear(),
        new Date().getMonth(),
        1
    );

    document.querySelectorAll(".service-option").forEach(button => {
        button.classList.remove("selected");

        button.setAttribute("aria-pressed", "false");
    });

    professionalOptions.querySelectorAll(".professional-option").forEach(button => {
        button.classList.remove("selected");
        button.setAttribute("aria-pressed", "false");
    });

    selectedProfessionalName.textContent = "Selecione um profissional";
    selectedDateLabel.textContent = "Selecione uma data";
    mobileDatePicker.value = "";

    timeOptions.innerHTML = `
        <p class="empty-message">
            Primeiro escolha uma data.
        </p>
    `;

    renderCalendar();

    changeStep(1);
}


document.getElementById("new-booking").addEventListener("click", event => {
    event.preventDefault();

    resetBooking();

    if (isMobileViewport) {
        changeMobilePage(1);
    } else {
        window.scrollTo({
            top: document.getElementById("agendamento").offsetTop,
            behavior: "smooth"
        });
    }
});


/* =========================================
   INICIALIZAÇÃO
========================================= */

function initializeBooking() {
    if (currentYear) {
        currentYear.textContent = new Date().getFullYear();
    }

    renderServices();

    renderProfessionals();

    loadSiteSettings();

    mobileDatePicker.min = formatDate(getTodayWithoutTime());
    mobileDatePicker.max = formatDate(
        new Date(
            today.getFullYear(),
            today.getMonth() + MAX_MONTHS_AHEAD + 1,
            0
        )
    );

    renderCalendar();

    changeStep(1);

    console.log("BarberAgenda iniciado com sucesso.");
}


initializeBooking();
