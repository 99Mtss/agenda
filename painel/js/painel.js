
import {
  auth,
  database,
  ref,
  onValue,
  update,
  push
} from "../../js/firebase.js";

import {
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

// UID autorizado
const OWNER_UID = "JyjJrQs0MXh8CPWhG7JGl5SZK8O2";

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

      appointments.push({
        ...appointment,
        date: appointment.date || date,
        timeKey: appointment.timeKey || timeKey,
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

        history.push({
          ...appointment,
          date: appointment.date || date,
          timeKey: appointment.timeKey || timeKey,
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
        item.timeKey === timeKey
      );
    } else {
      appointment = currentActiveAppointments.find(item =>
        item.date === date &&
        item.timeKey === timeKey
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
    const date = formatDate(appointment.date);
    const time = escapeHTML(appointment.time);

    const status = appointment.status || "pendente";

    // Botão de detalhes aparece para todos os registros.
    const detailsButton = `
      <button
        type="button"
        class="table-action"
        data-action="detalhes"
        data-date="${escapeHTML(appointment.date)}"
        data-time="${escapeHTML(appointment.timeKey)}"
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
          data-time="${escapeHTML(appointment.timeKey)}"
          title="Confirmar agendamento"
        >
          <i class="fa-solid fa-check"></i>
        </button>

        <button
          type="button"
          class="table-action cancel-action"
          data-action="cancelar"
          data-date="${escapeHTML(appointment.date)}"
          data-time="${escapeHTML(appointment.timeKey)}"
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
          data-time="${escapeHTML(appointment.timeKey)}"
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
        <td>
          <div class="client-cell">
            <strong>${name}</strong>
            <small>${escapeHTML(appointment.phone)}</small>
          </div>
        </td>

        <td>${service}</td>
        <td>${date}</td>
        <td>${time}</td>

        <td>
          <span class="status-badge ${escapeHTML(status)}">
            ${getStatusLabel(status)}
          </span>
        </td>

        <td>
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
          <small>${escapeHTML(appointment.service)}</small>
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
    const timeKey = appointment.timeKey;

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
      updates[`slots/${date}/${timeKey}`] = null;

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

async function changeAppointmentStatus(date, timeKey, newStatus) {
  if (!date || !timeKey) return;

  const appointment = currentActiveAppointments.find(item =>
    item.date === date &&
    item.timeKey === timeKey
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
        `appointments/${date}/${timeKey}`
      );

      await update(appointmentRef, {
        status: "confirmado"
      });

      alert("Agendamento confirmado com sucesso!");
      return;
    }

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
      cancelledAt: Date.now()
    };

    updates[`appointments/${date}/${timeKey}`] = null;
    updates[`slots/${date}/${timeKey}`] = null;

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

document.querySelectorAll(".sidebar .nav-link").forEach(link => {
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

  if (user.uid !== OWNER_UID) {
    await signOut(auth);
    window.location.href = "login.html";
    return;
  }

  loadAppointments();
});
