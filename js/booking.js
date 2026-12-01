
/* =========================================
   BARBERAGENDA
   SISTEMA DE AGENDAMENTO
========================================= */

import {
    database,
    ref,
    get,
    set,
    runTransaction
} from "./firebase.js";


/* =========================================
   CONFIGURAÇÕES INICIAIS

   ATENÇÃO:
   Serviços, preços e horários abaixo são
   exemplos. Altere conforme sua barbearia.
========================================= */

const SERVICES = [
    {
        id: "corte",
        name: "Corte masculino",
        description: "Corte tradicional ou moderno",
        price: 35,
        duration: 30
    },
    {
        id: "barba",
        name: "Barba",
        description: "Modelagem e acabamento",
        price: 25,
        duration: 30
    },
    {
        id: "corte-barba",
        name: "Corte + Barba",
        description: "Experiência completa",
        price: 55,
        duration: 30
    }
];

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

// Intervalo entre horários disponíveis.
const SLOT_INTERVAL = 30;

// Quantidade de meses que o cliente pode avançar.
const MAX_MONTHS_AHEAD = 3;


/* =========================================
   ELEMENTOS HTML
========================================= */

const servicesList = document.getElementById("services-list");
const bookingServices = document.getElementById("booking-services");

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
let selectedDate = null;
let selectedTime = null;

let currentStep = 1;
let isSubmitting = false;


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


function formatTimeKey(time) {
    return time.replace(":", "-");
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


function showFeedback(message, type = "error") {
    let feedback = document.getElementById("booking-feedback");

    if (!feedback) {
        feedback = document.createElement("div");

        feedback.id = "booking-feedback";
        feedback.className = "booking-feedback";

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
    if (servicesList) {
        servicesList.innerHTML = SERVICES.map(service => `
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
        `).join("");
    }

    if (bookingServices) {
        bookingServices.innerHTML = SERVICES.map(service => `
            <button
                type="button"
                class="service-option"
                data-service="${service.id}"
                aria-pressed="false"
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
        `).join("");

        document.querySelectorAll(".service-option").forEach(button => {
            button.addEventListener("click", () => {
                selectService(button.dataset.service);
            });
        });
    }
}


function selectService(serviceId) {
    selectedService = SERVICES.find(
        service => service.id === serviceId
    );

    if (!selectedService) return;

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


function updateStepButtons() {
    const nextButtons = document.querySelectorAll(
        '.booking-step[data-content="1"] .next-step'
    );

    nextButtons.forEach(button => {
        button.disabled = !selectedService;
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

        changeStep(currentStep + 1);
    });
});


document.querySelectorAll(".prev-step").forEach(button => {
    button.addEventListener("click", () => {
        changeStep(currentStep - 1);
    });
});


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


/* =========================================
   SELEÇÃO DE DATA
========================================= */

async function selectDate(dateString) {
    selectedDate = dateString;
    selectedTime = null;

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


/* =========================================
   HORÁRIOS DISPONÍVEIS NO FIREBASE
========================================= */

async function renderAvailableTimes() {
    const dateString = selectedDate;

    if (!dateString) return;

    try {
        const slotsReference = ref(
            database,
            `slots/${dateString}`
        );

        const snapshot = await get(slotsReference);

        const occupiedSlots = snapshot.exists()
            ? snapshot.val()
            : {};

        const availableTimes = generateTimeSlots(dateString);

        timeOptions.innerHTML = "";

        if (availableTimes.length === 0) {
            timeOptions.innerHTML = `
                <p class="empty-message">
                    Não existem horários disponíveis nesta data.
                </p>
            `;

            return;
        }

        let availableCount = 0;

        availableTimes.forEach(time => {
            const timeKey = formatTimeKey(time);

            const occupied = occupiedSlots?.[timeKey] === true;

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
    if (!selectedService || !selectedDate || !selectedTime) {
        return;
    }

    bookingSummary.innerHTML = `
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

async function confirmBooking(event) {
    event.preventDefault();

    if (isSubmitting) return;

    hideFeedback();

    if (!selectedService || !selectedDate || !selectedTime) {
        showFeedback("Confira o serviço, a data e o horário.");
        return;
    }

    const name = customerName.value.trim().slice(0, 80);

    const phone = customerPhone.value.trim();

    const notes = customerNotes.value.trim().slice(0, 500);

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

    try {
        const timeKey = formatTimeKey(selectedTime);

        const slotReference = ref(
            database,
            `slots/${selectedDate}/${timeKey}`
        );

        /*
         * TRANSAÇÃO:
         * Só permite que o primeiro cliente
         * reserve aquele horário.
         */

        const transaction = await runTransaction(
            slotReference,
            currentValue => {
                if (currentValue === null) {
                    return true;
                }

                return;
            }
        );

        if (!transaction.committed) {
            showFeedback(
                "Esse horário acabou de ser reservado por outra pessoa. Escolha outro."
            );

            selectedTime = null;

            changeStep(2);

            await renderAvailableTimes();

            return;
        }

        /*
         * O horário foi bloqueado.
         * Agora registramos os dados do cliente.
         */

        const appointmentReference = ref(
            database,
            `appointments/${selectedDate}/${timeKey}`
        );

        const appointmentData = {
            name: name,
            phone: phone,
            service: selectedService.name,
            date: selectedDate,
            time: selectedTime,
            timeKey: timeKey,
            notes: notes,
            status: "pendente",
            createdAt: Date.now()
        };

        await set(
            appointmentReference,
            appointmentData
        );

        showBookingSuccess(appointmentData);

    } catch (error) {
        console.error("Erro ao realizar agendamento:", error);

        showFeedback(
            "Não foi possível concluir o agendamento. Verifique sua conexão e tente novamente."
        );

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

    bookingSuccess.hidden = false;

    successDetails.innerHTML = `
        <div class="success-detail">
            <span>Cliente</span>
            <strong>${escapeHTML(appointment.name)}</strong>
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

document.getElementById("new-booking").addEventListener("click", () => {
    selectedService = null;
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

    selectedDateLabel.textContent = "Selecione uma data";

    timeOptions.innerHTML = `
        <p class="empty-message">
            Primeiro escolha uma data.
        </p>
    `;

    renderCalendar();

    changeStep(1);

    window.scrollTo({
        top: document.getElementById("agendamento").offsetTop,
        behavior: "smooth"
    });
});


/* =========================================
   INICIALIZAÇÃO
========================================= */

function initializeBooking() {
    if (currentYear) {
        currentYear.textContent = new Date().getFullYear();
    }

    renderServices();

    renderCalendar();

    changeStep(1);

    console.log("BarberAgenda iniciado com sucesso.");
}


initializeBooking();
