
import {
  auth,
  database,
  ref,
  onValue,
  update,
  push,
  set,
  get,
  remove
} from "../../js/firebase.js";
import {
  SLOT_INTERVAL,
  formatTimeKey,
  normalizeProfessionals,
  normalizeServices
} from "../../js/catalog.js";

import {
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

// Usuários autorizados a acessar o painel
const AUTHORIZED_UIDS = [
  "JyjJrQs0MXh8CPWhG7JGl5SZK8O2", // Proprietário
  "hhDhhMSxcvcVRtovVWAgF1XdEcx1"  // Segundo administrador
];

// Elementos principais
const appointmentsList = document.getElementById("appointments-list");
const appointmentsCount = document.getElementById("appointments-count");
const dateFilter = document.getElementById("appointment-date-filter");
const filterButtons = document.querySelectorAll(".filter-button");

const refreshButton = document.getElementById("refresh-appointments");
const logoutButton = document.getElementById("logout-button");

const menuToggle = document.getElementById("menu-toggle");
const sidebarClose = document.getElementById("sidebar-close");
const sidebar = document.getElementById("sidebar");
const sidebarOverlay = document.getElementById("sidebar-overlay");
const pageTitle = document.getElementById("page-title");
const panelViewLinks = document.querySelectorAll("[data-panel-view]");
const panelViews = document.querySelectorAll(".panel-view");
const settingsFeedback = document.getElementById("settings-feedback");
const professionalForm = document.getElementById("professional-form");
const professionalNameInput = document.getElementById("professional-name");
const professionalSubmit = document.getElementById("professional-submit");
const professionalCancel = document.getElementById("professional-cancel");
const professionalsList = document.getElementById("professionals-list");
const serviceForm = document.getElementById("service-form");
const serviceNameInput = document.getElementById("service-name");
const serviceDescriptionInput = document.getElementById("service-description");
const servicePriceInput = document.getElementById("service-price");
const serviceDurationInput = document.getElementById("service-duration");
const serviceSubmit = document.getElementById("service-submit");
const serviceCancel = document.getElementById("service-cancel");
const servicesList = document.getElementById("services-list");
const availabilityBlockForm = document.getElementById("availability-block-form");
const availabilityBlockDate = document.getElementById("availability-block-date");
const availabilityBlockMode = document.getElementById("availability-block-mode");
const availabilityTimeRange = document.getElementById("availability-time-range");
const availabilityBlockStart = document.getElementById("availability-block-start");
const availabilityBlockEnd = document.getElementById("availability-block-end");
const availabilityBlockSubmit = document.getElementById("availability-block-submit");
const availabilityBlocksList = document.getElementById("availability-blocks-list");
// Elementos do modal
const appointmentModal = document.getElementById("appointment-modal");
const closeAppointmentModal = document.getElementById("close-appointment-modal");

// Estado
let allAppointments = [];
let currentActiveAppointments = [];
let currentHistory = [];

let currentFilter = "todos";

let unsubscribeAppointments = null;
let unsubscribeHistory = null;
let unsubscribeCatalog = null;
let unsubscribeAvailabilityBlocks = null;

let professionals = [];
let services = [];
let availabilityBlocks = {};
let editingProfessionalId = null;
let editingServiceId = null;

const migrationInProgress = new Set();
const migrationAttempted = new Set();

// Data local no formato YYYY-MM-DD
function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

// Formatar data para exibição
function formatDate(dateString) {
  if (!dateString) return "--";

  const [year, month, day] = dateString.split("-");

  return `${day}/${month}/${year}`;
}

// Data atual no cabeçalho
function updateCurrentDate() {
  const element = document.getElementById("current-date");

  if (!element) return;

  element.textContent = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric"
  }).format(new Date());
}

// Ano do rodapé
const yearElement = document.getElementById("dashboard-year");

if (yearElement) {
  yearElement.textContent = new Date().getFullYear();
}

updateCurrentDate();

// Escapar conteúdo recebido do Firebase
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    };

    return entities[character];
  });
}

// Atualizar texto de elemento
function setText(id, value) {
  const element = document.getElementById(id);

  if (element) {
    element.textContent = value;
  }
}

function showSettingsFeedback(message, type = "success") {
  if (!settingsFeedback) return;

  settingsFeedback.textContent = message;
  settingsFeedback.className = `settings-feedback ${type}`;
  settingsFeedback.hidden = false;
}

function showSettingsError(action, error) {
  console.error(`Erro ao ${action}:`, error);
  showSettingsFeedback(
    `Não foi possível ${action}. Verifique sua conexão e as permissões do Firebase.`,
    "error"
  );
}

function renderProfessionalsSettings() {
  if (!professionalsList) return;

  if (professionals.length === 0) {
    professionalsList.innerHTML =
      '<li class="settings-list-empty">Nenhum funcionário cadastrado.</li>';
    return;
  }

  professionalsList.innerHTML = professionals.map(professional => `
    <li class="settings-list-item ${professional.active ? "" : "inactive"}">
      <div>
        <strong>${escapeHTML(professional.name)}</strong>
        <small>${professional.active ? "Ativo na agenda" : "Inativo"}</small>
      </div>
      <div class="settings-list-actions">
        <button
          type="button"
          class="settings-item-action"
          data-settings-action="edit-professional"
          data-id="${escapeHTML(professional.id)}"
        >Editar</button>
        <button
          type="button"
          class="settings-item-action"
          data-settings-action="toggle-professional"
          data-id="${escapeHTML(professional.id)}"
        >${professional.active ? "Desativar" : "Ativar"}</button>
      </div>
    </li>
  `).join("");
}

function renderServicesSettings() {
  if (!servicesList) return;

  if (services.length === 0) {
    servicesList.innerHTML =
      '<li class="settings-list-empty">Nenhum serviço cadastrado.</li>';
    return;
  }

  servicesList.innerHTML = services.map(service => `
    <li class="settings-list-item ${service.active ? "" : "inactive"}">
      <div>
        <strong>${escapeHTML(service.name)}</strong>
        <small>
          ${service.active ? "Ativo" : "Inativo"} ·
          ${service.duration} min ·
          ${Number(service.price).toLocaleString("pt-BR", {
            style: "currency",
            currency: "BRL"
          })}
        </small>
      </div>
      <div class="settings-list-actions">
        <button
          type="button"
          class="settings-item-action"
          data-settings-action="edit-service"
          data-id="${escapeHTML(service.id)}"
        >Editar</button>
        <button
          type="button"
          class="settings-item-action"
          data-settings-action="toggle-service"
          data-id="${escapeHTML(service.id)}"
        >${service.active ? "Desativar" : "Ativar"}</button>
      </div>
    </li>
  `).join("");
}

function getTimeMinutes(time) {
  const match = /^([01]\d|2[0-3])[:-]([0-5]\d)$/.exec(String(time));

  if (!match || Number(match[2]) % SLOT_INTERVAL !== 0) return null;

  return Number(match[1]) * 60 + Number(match[2]);
}

function formatTimeFromMinutes(minutes) {
  const hour = String(Math.floor(minutes / 60)).padStart(2, "0");
  const minute = String(minutes % 60).padStart(2, "0");
  return `${hour}:${minute}`;
}

function getBlockedIntervals(slots) {
  const blockedTimes = Object.keys(slots || {})
    .filter(time => slots[time] === true && getTimeMinutes(time) !== null)
    .sort((first, second) => getTimeMinutes(first) - getTimeMinutes(second));

  if (blockedTimes.length === 0) return [];

  const intervals = [];
  let intervalStart = getTimeMinutes(blockedTimes[0]);
  let intervalEnd = intervalStart + SLOT_INTERVAL;

  blockedTimes.slice(1).forEach(time => {
    const minutes = getTimeMinutes(time);

    if (minutes === intervalEnd) {
      intervalEnd += SLOT_INTERVAL;
      return;
    }

    intervals.push(
      `${formatTimeFromMinutes(intervalStart)}–${formatTimeFromMinutes(intervalEnd)}`
    );
    intervalStart = minutes;
    intervalEnd = minutes + SLOT_INTERVAL;
  });

  intervals.push(
    `${formatTimeFromMinutes(intervalStart)}–${formatTimeFromMinutes(intervalEnd)}`
  );

  return intervals;
}

function renderAvailabilityBlocks() {
  if (!availabilityBlocksList) return;

  const entries = Object.entries(availabilityBlocks)
    .filter(([, block]) => block && typeof block === "object" && !Array.isArray(block))
    .filter(([, block]) => block.fullDay === true || getBlockedIntervals(block.slots).length > 0)
    .sort(([firstDate], [secondDate]) => firstDate.localeCompare(secondDate));

  if (entries.length === 0) {
    availabilityBlocksList.innerHTML =
      '<li class="settings-list-empty">Nenhum bloqueio cadastrado.</li>';
    return;
  }

  availabilityBlocksList.innerHTML = entries.map(([date, block]) => {
    const intervals = getBlockedIntervals(block.slots);
    const description = block.fullDay === true
      ? "Dia inteiro fechado"
      : intervals.join(", ");

    return `
      <li class="settings-list-item">
        <div>
          <strong>${escapeHTML(formatDate(date))}</strong>
          <small>${escapeHTML(description)}</small>
        </div>
        <div class="settings-list-actions">
          <button
            type="button"
            class="settings-item-action danger"
            data-remove-availability-block="${escapeHTML(date)}"
          >Remover</button>
        </div>
      </li>
    `;
  }).join("");
}

function getSlotsInRange(startTime, endTime) {
  const startMinutes = getTimeMinutes(startTime);
  const endMinutes = getTimeMinutes(endTime);

  if (
    startMinutes === null ||
    endMinutes === null ||
    startMinutes >= endMinutes
  ) {
    return null;
  }

  const slots = [];

  for (
    let minutes = startMinutes;
    minutes < endMinutes;
    minutes += SLOT_INTERVAL
  ) {
    slots.push(formatTimeFromMinutes(minutes));
  }

  return slots;
}

function getAppointmentSlotKeys(appointment) {
  if (Array.isArray(appointment.slotKeys)) {
    return appointment.slotKeys
      .map(time => getTimeMinutes(time))
      .filter(minutes => minutes !== null)
      .map(formatTimeFromMinutes);
  }

  const startTime = appointment.time || appointment.timeKey;
  const startMinutes = getTimeMinutes(startTime);
  const duration = Number(appointment.serviceDuration) || SLOT_INTERVAL;

  if (
    startMinutes === null ||
    !Number.isInteger(duration) ||
    duration < SLOT_INTERVAL ||
    duration % SLOT_INTERVAL !== 0
  ) {
    return [];
  }

  return Array.from(
    { length: duration / SLOT_INTERVAL },
    (_, index) => formatTimeFromMinutes(startMinutes + index * SLOT_INTERVAL)
  );
}

function countOverlappingAppointments(appointments, blockedSlots, fullDay) {
  if (!appointments || typeof appointments !== "object") return 0;

  return Object.values(appointments).filter(appointment => {
    if (!appointment || typeof appointment !== "object") return false;
    if (fullDay) return true;

    return getAppointmentSlotKeys(appointment)
      .some(time => blockedSlots.includes(time));
  }).length;
}

function updateAvailabilityBlockFields() {
  const blockHours = availabilityBlockMode.value === "hours";
  availabilityTimeRange.hidden = !blockHours;
  availabilityBlockStart.required = blockHours;
  availabilityBlockEnd.required = blockHours;
}

availabilityBlockDate.min = getLocalDateString();
updateAvailabilityBlockFields();
availabilityBlockMode.addEventListener("change", updateAvailabilityBlockFields);

availabilityBlockForm.addEventListener("submit", async event => {
  event.preventDefault();

  if (!availabilityBlockForm.reportValidity()) return;

  const date = availabilityBlockDate.value;
  const blockFullDay = availabilityBlockMode.value === "day";
  const slotsToBlock = blockFullDay
    ? []
    : getSlotsInRange(
      availabilityBlockStart.value,
      availabilityBlockEnd.value
    );

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    getLocalDateString(new Date(`${date}T12:00:00`)) !== date
  ) {
    showSettingsFeedback("Selecione uma data válida.", "error");
    return;
  }

  if (!blockFullDay && !slotsToBlock) {
    showSettingsFeedback(
      "Informe uma faixa válida, em intervalos de 30 minutos, com o horário final após o inicial.",
      "error"
    );
    return;
  }

  const datePath = `siteSettings/availabilityBlocks/${date}`;
  const dateReference = ref(database, datePath);

  availabilityBlockSubmit.disabled = true;

  try {
    const currentBlockSnapshot = await get(dateReference);
    const currentBlock = currentBlockSnapshot.val() || {};

    if (!blockFullDay && currentBlock.fullDay === true) {
      showSettingsFeedback("Essa data já está bloqueada o dia inteiro.", "warning");
      return;
    }

    const appointmentsSnapshot = await get(ref(database, `appointments/${date}`));
    const overlappingAppointments = countOverlappingAppointments(
      appointmentsSnapshot.val(),
      blockFullDay ? [] : slotsToBlock,
      blockFullDay
    );

    if (blockFullDay) {
      await set(dateReference, { fullDay: true });
    } else {
      const currentSlots = currentBlock.slots &&
        typeof currentBlock.slots === "object" &&
        !Array.isArray(currentBlock.slots)
        ? currentBlock.slots
        : {};
      const newSlots = slotsToBlock.filter(
        time => currentSlots[formatTimeKey(time)] !== true
      );

      if (newSlots.length === 0) {
        showSettingsFeedback("Essa faixa já estava bloqueada.", "warning");
        return;
      }

      await update(
        ref(database, `${datePath}/slots`),
        Object.fromEntries(
          newSlots.map(time => [formatTimeKey(time), true])
        )
      );
    }

    availabilityBlockForm.reset();
    availabilityBlockDate.min = getLocalDateString();
    updateAvailabilityBlockFields();

    const savedMessage = blockFullDay
      ? "O dia inteiro foi bloqueado."
      : `Horários bloqueados: ${slotsToBlock[0]} até ${formatTimeFromMinutes(
        getTimeMinutes(slotsToBlock[slotsToBlock.length - 1]) + SLOT_INTERVAL
      )}.`;
    const appointmentMessage = overlappingAppointments > 0
      ? ` ${overlappingAppointments} agendamento(s) existente(s) foram mantidos; revise-os na lista.`
      : "";

    showSettingsFeedback(
      savedMessage + appointmentMessage,
      overlappingAppointments > 0 ? "warning" : "success"
    );
  } catch (error) {
    showSettingsError("salvar o bloqueio da agenda", error);
  } finally {
    availabilityBlockSubmit.disabled = false;
  }
});

availabilityBlocksList.addEventListener("click", async event => {
  const button = event.target.closest("[data-remove-availability-block]");

  if (!button) return;

  const date = button.dataset.removeAvailabilityBlock;

  if (!window.confirm(`Remover todos os bloqueios de ${formatDate(date)}?`)) {
    return;
  }

  button.disabled = true;

  try {
    await remove(ref(database, `siteSettings/availabilityBlocks/${date}`));
    showSettingsFeedback(`Bloqueios de ${formatDate(date)} removidos.`);
  } catch (error) {
    showSettingsError("remover o bloqueio da agenda", error);
  } finally {
    button.disabled = false;
  }
});

function getCatalogPath(kind) {
  return `siteSettings/catalog/${kind}`;
}

function loadSettings() {
  unsubscribeCatalog = onValue(
    ref(database, "siteSettings/catalog"),
    snapshot => {
      try {
        const catalog = snapshot.val() || {};

        if (typeof catalog !== "object" || Array.isArray(catalog)) {
          throw new TypeError("O catálogo está em um formato inválido.");
        }

        professionals = normalizeProfessionals(catalog.professionals);
        services = normalizeServices(catalog.services);
        renderProfessionalsSettings();
        renderServicesSettings();
      } catch (error) {
        showSettingsError("carregar funcionários e serviços", error);
      }
    },
    error => showSettingsError("carregar funcionários e serviços", error)
  );

  unsubscribeAvailabilityBlocks = onValue(
    ref(database, "siteSettings/availabilityBlocks"),
    snapshot => {
      const value = snapshot.val() || {};

      if (typeof value !== "object" || Array.isArray(value)) {
        showSettingsError(
          "carregar os bloqueios da agenda",
          new TypeError("A lista de bloqueios está em um formato inválido.")
        );
        return;
      }

      availabilityBlocks = value;
      renderAvailabilityBlocks();
    },
    error => showSettingsError("carregar os bloqueios da agenda", error)
  );
}

// Mensagem na tabela
function showTableMessage(message) {
  if (!appointmentsList) return;

  appointmentsList.innerHTML = `
    <tr>
      <td colspan="6" class="table-loading">
        ${escapeHTML(message)}
      </td>
    </tr>
  `;
}

function getAppointmentTime(appointment, timeKey) {
  const match = /^(\d{2})[-:](\d{2})$/.exec(String(timeKey || ""));

  return match
    ? `${match[1]}:${match[2]}`
    : typeof appointment.time === "string"
      ? appointment.time
      : "";
}

// Transformar agendamentos ativos em lista
function normalizeAppointments(data) {
  const appointments = [];

  if (!data || typeof data !== "object") {
    return appointments;
  }

  Object.entries(data).forEach(([date, dailyAppointments]) => {
    if (!dailyAppointments || typeof dailyAppointments !== "object") {
      return;
    }

    Object.entries(dailyAppointments).forEach(([timeKey, appointment]) => {
      if (!appointment || typeof appointment !== "object") {
        return;
      }

      const normalizedTimeKey = appointment.timeKey || timeKey;

      appointments.push({
        ...appointment,
        date: appointment.date || date,
        time: getAppointmentTime(appointment, normalizedTimeKey),
        timeKey: normalizedTimeKey,
        storageKey: appointment.storageKey || timeKey,
        isHistory: false
      });
    });
  });

  return appointments;
}

// Transformar histórico em lista
function normalizeHistory(data) {
  const history = [];

  if (!data || typeof data !== "object") {
    return history;
  }

  Object.entries(data).forEach(([date, dailyHistory]) => {
    if (!dailyHistory || typeof dailyHistory !== "object") {
      return;
    }

    Object.entries(dailyHistory).forEach(([timeKey, records]) => {
      if (!records || typeof records !== "object") {
        return;
      }

      Object.entries(records).forEach(([historyId, appointment]) => {
        if (!appointment || typeof appointment !== "object") {
          return;
        }

        const normalizedTimeKey = appointment.timeKey || timeKey;

        history.push({
          ...appointment,
          date: appointment.date || date,
          time: getAppointmentTime(appointment, normalizedTimeKey),
          timeKey: normalizedTimeKey,
          storageKey: appointment.storageKey || timeKey,
          historyId,
          isHistory: true
        });
      });
    });
  });

  return history;
}

// Ordenar agendamentos
function sortAppointments(appointments) {
  return appointments.sort((a, b) => {
    const first = `${a.date} ${a.time || ""}`;
    const second = `${b.date} ${b.time || ""}`;

    return first.localeCompare(second);
  });
}

// Etiqueta de status
function getStatusLabel(status) {
  const labels = {
    pendente: "Pendente",
    confirmado: "Confirmado",
    cancelado: "Cancelado"
  };

  return labels[status] || "Desconhecido";
}

// =========================================
// MODAL DE DETALHES
// =========================================

function openAppointmentDetails(appointment) {
  if (!appointment || !appointmentModal) return;

  setText("detail-name", appointment.name || "--");
  setText("detail-phone", appointment.phone || "--");
  setText("detail-service", appointment.service || "--");
  setText("detail-professional", appointment.professional || "--");
  setText("detail-date", formatDate(appointment.date));
  setText("detail-time", appointment.time || "--");

  setText(
    "detail-notes",
    appointment.notes?.trim()
      ? appointment.notes
      : "Nenhuma observação informada."
  );

  const statusElement = document.getElementById("detail-status");

  if (statusElement) {
    const status = appointment.status || "pendente";

    statusElement.textContent = getStatusLabel(status);
    statusElement.className = `status-badge ${status}`;
  }

  appointmentModal.classList.add("active");
  appointmentModal.setAttribute("aria-hidden", "false");

  closeAppointmentModal?.focus();
}

function closeDetailsModal() {
  if (!appointmentModal) return;

  appointmentModal.classList.remove("active");
  appointmentModal.setAttribute("aria-hidden", "true");
}

// Abrir e fechar modal
if (appointmentsList) {
  appointmentsList.addEventListener("click", event => {
    const button = event.target.closest('[data-action="detalhes"]');

    if (!button) return;

    const date = button.dataset.date;
    const timeKey = button.dataset.time;
    const historyId = button.dataset.historyId;

    let appointment;

    if (historyId) {
      appointment = currentHistory.find(item =>
        item.historyId === historyId &&
        item.date === date &&
        item.storageKey === timeKey
      );
    } else {
      appointment = currentActiveAppointments.find(item =>
        item.date === date &&
        item.storageKey === timeKey
      );
    }

    if (appointment) {
      openAppointmentDetails(appointment);
    } else {
      alert("Não foi possível localizar os detalhes deste agendamento.");
    }
  });
}

appointmentModal?.querySelectorAll("[data-close-modal]").forEach(button => {
  button.addEventListener("click", closeDetailsModal);
});

closeAppointmentModal?.addEventListener("click", closeDetailsModal);

document.addEventListener("keydown", event => {
  if (event.key === "Escape" && appointmentModal?.classList.contains("active")) {
    closeDetailsModal();
  }
});

// =========================================
// INDICADORES
// =========================================

function updateStatistics() {
  const today = getLocalDateString();

  const todayAppointments = allAppointments.filter(
    appointment => appointment.date === today
  );

  const pending = allAppointments.filter(
    appointment => appointment.status === "pendente"
  );

  const confirmed = allAppointments.filter(
    appointment => appointment.status === "confirmado"
  );

  const clients = new Set(
    allAppointments
      .map(appointment => appointment.phone)
      .filter(Boolean)
  );

  setText("stat-today", todayAppointments.length);
  setText("stat-pending", pending.length);
  setText("stat-confirmed", confirmed.length);
  setText("stat-clients", clients.size);

  setText("daily-total", todayAppointments.length);

  setText(
    "daily-pending",
    todayAppointments.filter(a => a.status === "pendente").length
  );

  setText(
    "daily-confirmed",
    todayAppointments.filter(a => a.status === "confirmado").length
  );

  setText(
    "daily-cancelled",
    todayAppointments.filter(a => a.status === "cancelado").length
  );
}

// =========================================
// TABELA DE AGENDAMENTOS
// =========================================

function renderAppointments() {
  if (!appointmentsList) return;

  let filtered = [...allAppointments];

  if (currentFilter !== "todos") {
    filtered = filtered.filter(
      appointment => appointment.status === currentFilter
    );
  }

  if (dateFilter?.value) {
    filtered = filtered.filter(
      appointment => appointment.date === dateFilter.value
    );
  }

  if (filtered.length === 0) {
    showTableMessage("Nenhum agendamento encontrado.");

    if (appointmentsCount) {
      appointmentsCount.textContent = "0 agendamentos encontrados";
    }

    return;
  }

  appointmentsList.innerHTML = filtered.map(appointment => {
    const name = escapeHTML(appointment.name);
    const service = escapeHTML(appointment.service);
    const professional = escapeHTML(appointment.professional || "Não informado");
    const date = formatDate(appointment.date);
    const time = escapeHTML(appointment.time);
    const storageKey = escapeHTML(appointment.storageKey);

    const status = appointment.status || "pendente";

    // Botão de detalhes aparece para todos os registros.
    const detailsButton = `
      <button
        type="button"
        class="table-action"
        data-action="detalhes"
        data-date="${escapeHTML(appointment.date)}"
        data-time="${storageKey}"
        ${appointment.isHistory
          ? `data-history-id="${escapeHTML(appointment.historyId)}"`
          : ""}
        title="Ver detalhes"
        aria-label="Ver detalhes de ${name}"
      >
        <i class="fa-solid fa-eye"></i>
      </button>
    `;

    let actions = detailsButton;

    // Registros do histórico nunca recebem ações de confirmação/cancelamento.
    if (appointment.isHistory) {
      actions += `<span class="no-actions">Histórico</span>`;
    } else if (status === "pendente") {
      actions += `
        <button
          type="button"
          class="table-action confirm-action"
          data-action="confirmar"
          data-date="${escapeHTML(appointment.date)}"
          data-time="${storageKey}"
          title="Confirmar agendamento"
        >
          <i class="fa-solid fa-check"></i>
        </button>

        <button
          type="button"
          class="table-action cancel-action"
          data-action="cancelar"
          data-date="${escapeHTML(appointment.date)}"
          data-time="${storageKey}"
          title="Cancelar agendamento"
        >
          <i class="fa-solid fa-xmark"></i>
        </button>
      `;
    } else if (status === "confirmado") {
      actions += `
        <button
          type="button"
          class="table-action cancel-action"
          data-action="cancelar"
          data-date="${escapeHTML(appointment.date)}"
          data-time="${storageKey}"
          title="Cancelar agendamento"
        >
          <i class="fa-solid fa-xmark"></i>
        </button>
      `;
    } else {
      actions += `<span class="no-actions">Sem ações</span>`;
    }

    return `
      <tr>
        <td data-label="Cliente">
          <div class="client-cell">
            <strong>${name}</strong>
            <small>${escapeHTML(appointment.phone)}</small>
          </div>
        </td>

        <td data-label="Serviço / profissional">
          <div class="client-cell">
            <strong>${service}</strong>
            <small>${professional}</small>
          </div>
        </td>
        <td data-label="Data">${date}</td>
        <td data-label="Horário">${time}</td>

        <td data-label="Status">
          <span class="status-badge ${escapeHTML(status)}">
            ${getStatusLabel(status)}
          </span>
        </td>

        <td data-label="Ações">
          <div class="table-actions">
            ${actions}
          </div>
        </td>
      </tr>
    `;
  }).join("");

  if (appointmentsCount) {
    appointmentsCount.textContent =
      `${filtered.length} agendamento(s) encontrado(s)`;
  }
}

// =========================================
// PRÓXIMOS HORÁRIOS
// =========================================

function renderUpcomingAppointments() {
  const container = document.getElementById("upcoming-list");

  if (!container) return;

  const now = new Date();
  const today = getLocalDateString();

  const upcoming = allAppointments
    .filter(appointment => {
      if (
        appointment.status !== "pendente" &&
        appointment.status !== "confirmado"
      ) {
        return false;
      }

      if (!appointment.date || !appointment.time) {
        return false;
      }

      const appointmentDate = new Date(
        `${appointment.date}T${appointment.time}:00`
      );

      return appointmentDate >= now;
    })
    .sort((a, b) => {
      return `${a.date} ${a.time}`.localeCompare(
        `${b.date} ${b.time}`
      );
    })
    .slice(0, 5);

  if (upcoming.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <i class="fa-regular fa-calendar"></i>
        <p>Nenhum próximo atendimento.</p>
      </div>
    `;

    return;
  }

  container.innerHTML = upcoming.map(appointment => {
    const isToday = appointment.date === today;

    return `
      <div class="upcoming-item">
        <div class="upcoming-time">
          <strong>${escapeHTML(appointment.time)}</strong>
          <small>
            ${isToday ? "Hoje" : formatDate(appointment.date)}
          </small>
        </div>

        <div class="upcoming-info">
          <strong>${escapeHTML(appointment.name)}</strong>
          <small>${escapeHTML(appointment.service)} · ${escapeHTML(appointment.professional || "Profissional não informado")}</small>
        </div>

        <span class="status-badge ${escapeHTML(appointment.status)}">
          ${getStatusLabel(appointment.status)}
        </span>
      </div>
    `;
  }).join("");
}

// Atualizar interface
function refreshDashboard() {
  updateStatistics();
  renderAppointments();
  renderUpcomingAppointments();
}

// =========================================
// MIGRAR CANCELAMENTOS ANTIGOS
// =========================================

async function migrateOldCancelledAppointments(appointments) {
  for (const appointment of appointments) {
    if (appointment.status !== "cancelado") continue;

    const date = appointment.date;
    const timeKey = appointment.storageKey;

    if (!date || !timeKey) continue;

    const migrationKey = `${date}/${timeKey}`;

    if (
      migrationInProgress.has(migrationKey) ||
      migrationAttempted.has(migrationKey)
    ) {
      continue;
    }

    migrationInProgress.add(migrationKey);
    migrationAttempted.add(migrationKey);

    try {
      const historyRef = ref(
        database,
        `appointmentHistory/${date}/${timeKey}`
      );

      const historyId = push(historyRef).key;

      const updates = {};

      updates[
        `appointmentHistory/${date}/${timeKey}/${historyId}`
      ] = {
        ...appointment,
        status: "cancelado",
        cancelledAt: appointment.cancelledAt || Date.now()
      };

      updates[`appointments/${date}/${timeKey}`] = null;
      const slotKeys = Array.isArray(appointment.slotKeys) &&
        appointment.slotKeys.length > 0
        ? appointment.slotKeys
        : [appointment.timeKey];

      slotKeys.forEach(slotKey => {
        if (!slotKey) return;

        if (appointment.professionalId) {
          updates[`slots/${date}/${appointment.professionalId}/${slotKey}`] = null;
        } else {
          updates[`slots/${date}/${slotKey}`] = null;
        }
      });

      await update(ref(database), updates);

      console.log(
        `Cancelamento antigo arquivado: ${date} ${timeKey}`
      );

    } catch (error) {
      console.error(
        `Erro ao migrar cancelamento ${migrationKey}:`,
        error
      );
    } finally {
      migrationInProgress.delete(migrationKey);
    }
  }
}

// =========================================
// CARREGAR AGENDAMENTOS E HISTÓRICO
// =========================================

function loadAppointments() {
  showTableMessage("Carregando agendamentos...");

  const appointmentsRef = ref(database, "appointments");
  const historyRef = ref(database, "appointmentHistory");

  unsubscribeAppointments = onValue(
    appointmentsRef,
    snapshot => {
      const activeData = snapshot.val();

      currentActiveAppointments = normalizeAppointments(activeData);

      migrateOldCancelledAppointments(currentActiveAppointments);

      allAppointments = sortAppointments([
        ...currentActiveAppointments,
        ...currentHistory
      ]);

      refreshDashboard();
    },
    error => {
      console.error("Erro ao carregar agendamentos:", error);

      showTableMessage(
        "Não foi possível carregar os agendamentos. Verifique sua conexão e as regras do Firebase."
      );
    }
  );

  unsubscribeHistory = onValue(
    historyRef,
    snapshot => {
      currentHistory = normalizeHistory(snapshot.val());

      allAppointments = sortAppointments([
        ...currentActiveAppointments,
        ...currentHistory
      ]);

      refreshDashboard();
    },
    error => {
      console.error("Erro ao carregar histórico:", error);
    }
  );
}

// =========================================
// CONFIRMAR OU CANCELAR AGENDAMENTO
// =========================================

async function changeAppointmentStatus(date, storageKey, newStatus) {
  if (!date || !storageKey) return;

  const appointment = currentActiveAppointments.find(item =>
    item.date === date &&
    item.storageKey === storageKey
  );

  if (!appointment) {
    alert("Agendamento não encontrado.");
    return;
  }

  const actionText = newStatus === "confirmado"
    ? "confirmar"
    : "cancelar";

  const confirmed = window.confirm(
    `Deseja realmente ${actionText} o agendamento de ${appointment.name}?`
  );

  if (!confirmed) return;

  try {
    if (newStatus === "confirmado") {
      const appointmentRef = ref(
        database,
        `appointments/${date}/${storageKey}`
      );

      await update(appointmentRef, {
        status: "confirmado"
      });

      alert("Agendamento confirmado com sucesso!");
      return;
    }

    const historyRef = ref(
      database,
      `appointmentHistory/${date}/${storageKey}`
    );

    const historyId = push(historyRef).key;

    const updates = {};

    updates[
      `appointmentHistory/${date}/${storageKey}/${historyId}`
    ] = {
      ...appointment,
      status: "cancelado",
      cancelledAt: Date.now()
    };

    updates[`appointments/${date}/${storageKey}`] = null;
    const slotKeys = Array.isArray(appointment.slotKeys) &&
      appointment.slotKeys.length > 0
      ? appointment.slotKeys
      : [appointment.timeKey];

    slotKeys.forEach(slotKey => {
      if (!slotKey) return;

      if (appointment.professionalId) {
        updates[`slots/${date}/${appointment.professionalId}/${slotKey}`] = null;
      } else {
        updates[`slots/${date}/${slotKey}`] = null;
      }
    });

    await update(ref(database), updates);

    alert(
      "Agendamento cancelado! O horário foi liberado para outro cliente."
    );

  } catch (error) {
    console.error("Erro ao atualizar agendamento:", error);

    alert(
      "Não foi possível atualizar o agendamento. Verifique as regras do Firebase e tente novamente."
    );
  }
}

// Eventos das ações da tabela
if (appointmentsList) {
  appointmentsList.addEventListener("click", event => {
    const button = event.target.closest("[data-action]");

    if (!button) return;

    const action = button.dataset.action;
    const date = button.dataset.date;
    const timeKey = button.dataset.time;

    if (action === "confirmar") {
      changeAppointmentStatus(date, timeKey, "confirmado");
    }

    if (action === "cancelar") {
      changeAppointmentStatus(date, timeKey, "cancelado");
    }
  });
}

// =========================================
// FILTROS
// =========================================

filterButtons.forEach(button => {
  button.addEventListener("click", () => {
    filterButtons.forEach(item => {
      item.classList.remove("active");
    });

    button.classList.add("active");

    currentFilter = button.dataset.filter;

    renderAppointments();
  });
});

// Filtro de data
if (dateFilter) {
  dateFilter.addEventListener("change", renderAppointments);
}

// Botão atualizar
if (refreshButton) {
  refreshButton.addEventListener("click", () => {
    refreshButton.disabled = true;

    refreshButton.innerHTML = `
      <i class="fa-solid fa-rotate fa-spin"></i>
      Atualizando...
    `;

    refreshDashboard();

    setTimeout(() => {
      refreshButton.disabled = false;

      refreshButton.innerHTML = `
        <i class="fa-solid fa-rotate"></i>
        Atualizar
      `;
    }, 500);
  });
}

function resetProfessionalForm() {
  professionalForm?.reset();
  editingProfessionalId = null;
  professionalSubmit.textContent = "Adicionar funcionário";
  professionalCancel.hidden = true;
}

function resetServiceForm() {
  serviceForm?.reset();
  editingServiceId = null;
  serviceDurationInput.value = "";
  serviceSubmit.textContent = "Adicionar serviço";
  serviceCancel.hidden = true;
}

function editProfessional(professional) {
  editingProfessionalId = professional.id;
  professionalNameInput.value = professional.name;
  professionalSubmit.textContent = "Salvar alterações";
  professionalCancel.hidden = false;
  professionalNameInput.focus();
}

function editService(service) {
  editingServiceId = service.id;
  serviceNameInput.value = service.name;
  serviceDescriptionInput.value = service.description;
  servicePriceInput.value = String(service.price);
  serviceDurationInput.value = String(service.duration);
  serviceSubmit.textContent = "Salvar alterações";
  serviceCancel.hidden = false;
  serviceNameInput.focus();
}

if (professionalForm) {
  professionalForm.addEventListener("submit", async event => {
    event.preventDefault();

    const name = professionalNameInput.value.trim();

    if (name.length < 2) {
      showSettingsFeedback("Informe um nome com pelo menos duas letras.", "error");
      professionalNameInput.focus();
      return;
    }

    professionalSubmit.disabled = true;

    try {
      const currentItem = editingProfessionalId
        ? professionals.find(item => item.id === editingProfessionalId)
        : null;
      const id = editingProfessionalId ||
        push(ref(database, getCatalogPath("professionals"))).key;

      if (!id) {
        throw new Error("Não foi possível gerar um identificador para o funcionário.");
      }

      await set(
        ref(database, `${getCatalogPath("professionals")}/${id}`),
        {
          name,
          active: currentItem?.active !== false
        }
      );

      resetProfessionalForm();
      showSettingsFeedback(
        currentItem ? "Funcionário atualizado." : "Funcionário adicionado."
      );
    } catch (error) {
      showSettingsError("salvar o funcionário", error);
    } finally {
      professionalSubmit.disabled = false;
    }
  });
}

if (serviceForm) {
  serviceForm.addEventListener("submit", async event => {
    event.preventDefault();

    const name = serviceNameInput.value.trim();
    const description = serviceDescriptionInput.value.trim();
    const price = servicePriceInput.valueAsNumber;
    const duration = serviceDurationInput.valueAsNumber;

    if (!serviceForm.reportValidity()) return;

    if (
      !name ||
      !Number.isFinite(price) ||
      price < 0 ||
      !Number.isInteger(duration) ||
      duration < SLOT_INTERVAL ||
      duration % SLOT_INTERVAL !== 0
    ) {
      showSettingsFeedback(
        `Confira os dados. A duração deve ser múltipla de ${SLOT_INTERVAL} minutos.`,
        "error"
      );
      return;
    }

    serviceSubmit.disabled = true;

    try {
      const currentItem = editingServiceId
        ? services.find(item => item.id === editingServiceId)
        : null;
      const id = editingServiceId ||
        push(ref(database, getCatalogPath("services"))).key;

      if (!id) {
        throw new Error("Não foi possível gerar um identificador para o serviço.");
      }

      await set(
        ref(database, `${getCatalogPath("services")}/${id}`),
        {
          name,
          description,
          price,
          duration,
          active: currentItem?.active !== false
        }
      );

      resetServiceForm();
      showSettingsFeedback(
        currentItem ? "Serviço atualizado." : "Serviço adicionado."
      );
    } catch (error) {
      showSettingsError("salvar o serviço", error);
    } finally {
      serviceSubmit.disabled = false;
    }
  });
}

async function handleCatalogAction(event, singularKind, catalogKind, items) {
  const button = event.target.closest("[data-settings-action]");

  if (!button) return;

  const item = items.find(candidate => candidate.id === button.dataset.id);

  if (!item) {
    showSettingsFeedback("O item selecionado não foi encontrado.", "error");
    return;
  }

  const action = button.dataset.settingsAction;

  if (action === `edit-${singularKind}`) {
    if (singularKind === "professional") {
      editProfessional(item);
    } else {
      editService(item);
    }

    return;
  }

  if (action !== `toggle-${singularKind}`) return;

  button.disabled = true;

  try {
    await update(
      ref(database, `${getCatalogPath(catalogKind)}/${item.id}`),
      { active: !item.active }
    );

    showSettingsFeedback(
      `${singularKind === "professional" ? "Funcionário" : "Serviço"} ${
        item.active ? "desativado" : "ativado"
      }.`
    );
  } catch (error) {
    showSettingsError("atualizar o status", error);
  } finally {
    button.disabled = false;
  }
}

professionalsList?.addEventListener("click", event => {
  handleCatalogAction(event, "professional", "professionals", professionals);
});

servicesList?.addEventListener("click", event => {
  handleCatalogAction(event, "service", "services", services);
});

professionalCancel?.addEventListener("click", resetProfessionalForm);
serviceCancel?.addEventListener("click", resetServiceForm);

// =========================================
// MENU MOBILE
// =========================================

function openSidebar() {
  sidebar?.classList.add("active");
  sidebarOverlay?.classList.add("active");
}

function closeSidebar() {
  sidebar?.classList.remove("active");
  sidebarOverlay?.classList.remove("active");
}

menuToggle?.addEventListener("click", openSidebar);
sidebarClose?.addEventListener("click", closeSidebar);
sidebarOverlay?.addEventListener("click", closeSidebar);

panelViewLinks.forEach(link => {
  link.addEventListener("click", event => {
    event.preventDefault();

    const selectedView = link.dataset.panelView;
    panelViews.forEach(view => {
      view.classList.toggle("active", view.id === `${selectedView}-section`);
    });

    panelViewLinks.forEach(viewLink => {
      const isActive = viewLink === link;
      viewLink.classList.toggle("active", isActive);

      if (isActive) {
        viewLink.setAttribute("aria-current", "page");
      } else {
        viewLink.removeAttribute("aria-current");
      }
    });

    if (pageTitle) {
      pageTitle.textContent = link.dataset.title;
    }

    closeSidebar();
  });
});

document.querySelectorAll(".sidebar .nav-link:not([data-panel-view])").forEach(link => {
  link.addEventListener("click", closeSidebar);
});

// =========================================
// SAIR DA CONTA
// =========================================

if (logoutButton) {
  logoutButton.addEventListener("click", async () => {
    const confirmed = window.confirm(
      "Deseja realmente sair do painel?"
    );

    if (!confirmed) return;

    try {
      if (unsubscribeAppointments) {
        unsubscribeAppointments();
      }

      if (unsubscribeHistory) {
        unsubscribeHistory();
      }

      if (unsubscribeCatalog) {
        unsubscribeCatalog();
      }

      if (unsubscribeAvailabilityBlocks) {
        unsubscribeAvailabilityBlocks();
      }

      await signOut(auth);

      window.location.href = "login.html";

    } catch (error) {
      console.error("Erro ao sair:", error);
      alert("Não foi possível sair da conta.");
    }
  });
}

// =========================================
// AUTENTICAÇÃO E AUTORIZAÇÃO
// =========================================

onAuthStateChanged(auth, async user => {

  if (!user) {
    window.location.href = "login.html";
    return;
  }

  // Verificar se o usuário está autorizado
  if (!AUTHORIZED_UIDS.includes(user.uid)) {
    await signOut(auth);
    window.location.href = "login.html";
    return;
  }

  console.log("Administrador autorizado:", user.uid);

  // Carregar painel
  loadAppointments();
  loadSettings();

});