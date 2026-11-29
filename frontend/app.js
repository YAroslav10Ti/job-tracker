// Константы

const API_URL = "/api/jobs/";
const TOKEN_KEY = "access_token";
const STATUSES = ["Заинтересован", "Подана заявка", "Собеседование", "Отклонена"];
const statusClass = {
  "Заинтересован": "interested",
  "Подана заявка": "applied",
  "Собеседование": "interview",
  "Отклонена": "rejected"
};

// Состояние приложения

let jobs = [], editingId = null, messageTimer = null, statsTimer = null;

// Короткий доступ к элементам страницы

const $ = (id) => document.getElementById(id);

const authSection = $("auth-section"),
  appSection = $("app-section"),
  loginTab = $("login-tab"),
  registerTab = $("register-tab"),
  loginForm = $("login-form"),
  registerForm = $("register-form"),
  loginButton = $("login-button"),
  registerButton = $("register-button"),
  authMessage = $("auth-message"),
  logoutButton = $("logout-button"),
  jobList = $("job-list"),
  form = $("job-form"),
  formSection = $("form-section"),
  searchInput = $("search"),
  statusFilter = $("status-filter"),
  message = $("message"),
  addButton = $("add-button"),
  cancelButton = $("cancel-button"),
  closeFormButton = $("close-form-button"),
  formTitle = $("form-title"),
  saveButton = $("save-button");

// Утилиты

// Экранирует спецсимволы HTML, чтобы текст из базы не выполнялся как код
function escapeHtml(v) {
  return String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));
}

function normalizeStatus(s) {
  return STATUSES.includes(s) ? s : STATUSES[0];
}

// Токен

function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

function saveToken(t) {
  localStorage.setItem(TOKEN_KEY, t);
}

function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

// Уведомления

function notice(el, text, type = "") {
  el.textContent = text;
  el.className = `notice ${type}`;
  el.hidden = false;
}

function showMessage(text, type = "success") {
  clearTimeout(messageTimer);
  notice(message, text, type);
  messageTimer = setTimeout(() => message.hidden = true, 5000);
}

function clearAuthMessage() {
  authMessage.hidden = true;
  authMessage.textContent = "";
}

// Вкладки входа и регистрации

function showLoginForm() {
  loginForm.hidden = false;
  registerForm.hidden = true;
  loginTab.classList.add("active");
  registerTab.classList.remove("active");
  clearAuthMessage();
}

function showRegisterForm() {
  loginForm.hidden = true;
  registerForm.hidden = false;
  loginTab.classList.remove("active");
  registerTab.classList.add("active");
  clearAuthMessage();
}

loginTab.addEventListener("click", showLoginForm);
registerTab.addEventListener("click", showRegisterForm);

// Переключение экранов

function showAuthScreen() {
  authSection.hidden = false;
  appSection.hidden = true;
  jobs = [];
  editingId = null;
  form.reset();
  formSection.hidden = true;
  showLoginForm();
}

function showAppScreen() {
  authSection.hidden = true;
  appSection.hidden = false;
}

function handleUnauthorized() {
  clearToken();
  showAuthScreen();
  notice(authMessage, "Сессия завершена. Войди снова.", "error");
}

// Запросы к API

async function apiRequest(url, options = {}) {
  const { auth = true, ...opts } = options;
  const headers = {
    ...(opts.body ? { "Content-Type": "application/json" } : {}),
    ...(opts.headers || {})
  };

  if (auth) {
    const token = getToken();
    if (!token) {
      handleUnauthorized();
      throw new Error("Необходимо войти в аккаунт.");
    }
    headers.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(url, { ...opts, headers });
  } catch {
    throw new Error("Не удалось подключиться к FastAPI.");
  }

  if (response.status === 401 && auth) {
    handleUnauthorized();
    const e = new Error("Сессия завершена.");
    e.status = 401;
    throw e;
  }

  if (!response.ok) {
    let detail = `Ошибка HTTP ${response.status}`;
    try {
      const data = await response.json();
      if (typeof data.detail === "string") detail = data.detail;
      else if (Array.isArray(data.detail)) detail = data.detail.map(x => x.msg || "Некорректные данные").join("; ");
    } catch {}
    const e = new Error(detail);
    e.status = response.status;
    throw e;
  }

  if (response.status === 204) return null;
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

// Вход и регистрация

async function login(e) {
  e.preventDefault();
  loginButton.disabled = true;
  loginButton.textContent = "Входим…";

  try {
    const data = await apiRequest(`${API_URL}login`, {
      method: "POST",
      auth: false,
      body: JSON.stringify({
        email: loginForm.elements.email.value.trim(),
        password: loginForm.elements.password.value
      })
    });
    if (!data?.access_token) throw new Error("API не вернул access_token.");
    saveToken(data.access_token);
    loginForm.reset();
    showAppScreen();
    await loadJobs();
    await loadStatistics();
  } catch (err) {
    notice(authMessage, err.message, "error");
  } finally {
    loginButton.disabled = false;
    loginButton.textContent = "Войти";
  }
}

async function register(e) {
  e.preventDefault();
  registerButton.disabled = true;
  registerButton.textContent = "Создаём…";

  try {
    await apiRequest(`${API_URL}register`, {
      method: "POST",
      auth: false,
      body: JSON.stringify({
        email: registerForm.elements.email.value.trim(),
        password: registerForm.elements.password.value
      })
    });
    registerForm.reset();
    showLoginForm();
    notice(authMessage, "Аккаунт создан. Теперь войди.", "success");
  } catch (err) {
    notice(authMessage, err.message, "error");
  } finally {
    registerButton.disabled = false;
    registerButton.textContent = "Создать аккаунт";
  }
}

loginForm.addEventListener("submit", login);
registerForm.addEventListener("submit", register);

// Выход

function logout() {
  clearToken();
  jobs = [];
  form.reset();
  formSection.hidden = true;
  searchInput.value = "";
  statusFilter.value = "";
  showAuthScreen();
  notice(authMessage, "Ты вышел из аккаунта.", "success");
}

logoutButton.addEventListener("click", logout);

// Ссылки и фильтрация

// В ссылку пропускаем только адреса с http и https
function safeUrl(value) {
  try {
    const u = new URL(value);
    return ["http:", "https:"].includes(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
}

function filteredJobs() {
  const q = searchInput.value.trim().toLocaleLowerCase("ru"), s = statusFilter.value;
  return jobs.filter(j =>
    [j.company, j.position, j.notes, j.last_date].join(" ").toLocaleLowerCase("ru").includes(q) &&
    (!s || normalizeStatus(j.status) === s)
  );
}

// Счётчики на главной

function updateStats() {
  $("stat-total").textContent = jobs.length;
  $("stat-applied").textContent = jobs.filter(j => normalizeStatus(j.status) === "Подана заявка").length;
  $("stat-interview").textContent = jobs.filter(j => normalizeStatus(j.status) === "Собеседование").length;
  $("stat-interested").textContent = jobs.filter(j => normalizeStatus(j.status) === "Заинтересован").length;
}

// Карточка вакансии

function jobCard(j) {
  const s = normalizeStatus(j.status),
    url = safeUrl(j.url),
    notes = j.notes ? escapeHtml(j.notes) : '<p class="job-notes empty">Заметок пока нет</p>';

  return `<article class="job-card">\
<div class="job-card-head">\
<div><h3>${escapeHtml(j.position)}</h3><p class="company">${escapeHtml(j.company)}</p></div>\
<span class="status status-${statusClass[s]}">${escapeHtml(s)}</span>\
</div>\
<div class="job-meta"><span>◷ Дата: <strong>${escapeHtml(j.last_date || "Неизвестно")}</strong></span>\
${url ? `<a class="job-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">Открыть ↗</a>` : ""}\
</div>\
${j.notes ? `<p class="job-notes">${notes}</p>` : notes}\
<div class="job-footer"><span class="job-id">Вакансия #${escapeHtml(j.id)}</span>\
<div class="job-actions">\
<button class="small-btn" data-action="edit" data-id="${Number(j.id)}">Изменить</button>\
<button class="small-btn delete" data-action="delete" data-id="${Number(j.id)}">Удалить</button>\
</div>\
</div>\
</article>`;
}

// Списки вакансий

function renderJobs() {
  updateStats();
  const filtered = filteredJobs();
  $("visible-count").textContent = `${filtered.length} из ${jobs.length}`;

  jobList.innerHTML = jobs.length
    ? filtered.length
      ? filtered.map(jobCard).join("")
      : `<div class="empty">Ничего не найдено. Измени фильтры.</div>`
    : `<div class="empty">Пока нет вакансий. Добавь первую.</div>`;

  $("recent-list").innerHTML = jobs.length
    ? jobs.slice().sort((a, b) => Number(b.id) - Number(a.id)).slice(0, 4).map(jobCard).join("")
    : `<div class="empty">Добавь первую вакансию, чтобы увидеть обзор.</div>`;
}

async function loadJobs() {
  jobList.innerHTML = '<div class="loading">Загрузка вакансий…</div>';

  try {
    const data = await apiRequest(API_URL);
    if (!Array.isArray(data)) throw new Error("Ожидался список вакансий.");
    jobs = data;
    renderJobs();
  } catch (err) {
    if (err.status === 401 || !getToken()) return;
    jobList.innerHTML = `<div class="empty">${escapeHtml(err.message)}<br><button class="btn ghost" data-action="reload">Повторить</button></div>`;
    showMessage(err.message, "error");
  }
}

// Форма вакансии

function openForm(job = null) {
  form.reset();
  editingId = job ? job.id : null;
  formTitle.textContent = job ? "Редактировать вакансию" : "Добавить вакансию";
  saveButton.textContent = job ? "Сохранить изменения" : "Сохранить";

  if (job) {
    form.elements.company.value = job.company ?? "";
    form.elements.position.value = job.position ?? "";
    form.elements.url.value = job.url ?? "";
    form.elements.status.value = normalizeStatus(job.status);
    form.elements.last_date.value = job.last_date ?? "Неизвестно";
    form.elements.notes.value = job.notes ?? "";
  } else {
    form.elements.status.value = STATUSES[0];
    form.elements.last_date.value = "Неизвестно";
  }

  formSection.hidden = false;
  form.elements.company.focus();
  formSection.scrollIntoView({ behavior: "smooth", block: "start" });
}

function closeForm() {
  form.reset();
  editingId = null;
  formSection.hidden = true;
}

addButton.addEventListener("click", () => openForm());
cancelButton.addEventListener("click", closeForm);
closeFormButton.addEventListener("click", closeForm);

async function saveJob(e) {
  e.preventDefault();
  if (!form.reportValidity()) return;

  const data = {
    company: form.elements.company.value.trim(),
    position: form.elements.position.value.trim(),
    url: form.elements.url.value.trim() || null,
    status: normalizeStatus(form.elements.status.value),
    last_date: form.elements.last_date.value.trim() || "Неизвестно",
    notes: form.elements.notes.value.trim()
  };

  const isEdit = editingId !== null, id = editingId;
  saveButton.disabled = true;

  try {
    await apiRequest(isEdit ? `${API_URL}${id}` : API_URL, {
      method: isEdit ? "PATCH" : "POST",
      body: JSON.stringify(data)
    });
    closeForm();
    await loadJobs();
    showMessage(isEdit ? "Вакансия обновлена." : "Вакансия добавлена.", "success");
  } catch (err) {
    showMessage(err.message, "error");
  } finally {
    saveButton.disabled = false;
    saveButton.textContent = "Сохранить";
  }
}

form.addEventListener("submit", saveJob);

// Удаление и клики по карточкам

async function deleteJob(id) {
  const j = jobs.find(x => Number(x.id) === Number(id));
  if (!j) return;
  if (!confirm(`Удалить «${j.position}» в ${j.company}?`)) return;

  try {
    await apiRequest(`${API_URL}${id}`, { method: "DELETE" });
    if (Number(editingId) === Number(id)) closeForm();
    await loadJobs();
    showMessage("Вакансия удалена.");
  } catch (e) {
    showMessage(e.message, "error");
  }
}

function handleJobClick(e) {
  const b = e.target.closest("button[data-action]");
  if (!b) return;

  const a = b.dataset.action, id = b.dataset.id;
  if (a === "add") openForm();
  if (a === "edit") openForm(jobs.find(j => Number(j.id) === Number(id)));
  if (a === "delete") deleteJob(id);
  if (a === "reset") {
    searchInput.value = "";
    statusFilter.value = "";
    renderJobs();
  }
  if (a === "reload") loadJobs();
}

jobList.addEventListener("click", handleJobClick);
$("recent-list").addEventListener("click", handleJobClick);
searchInput.addEventListener("input", renderJobs);
statusFilter.addEventListener("change", renderJobs);

// Разделы

const views = ["dashboard", "jobs", "statistics", "history", "insights"];

function switchView(name) {
  views.forEach(v => $(`${v}-view`).hidden = v !== name);
  document.querySelectorAll(".nav-item[data-view]").forEach(b => b.classList.toggle("active", b.dataset.view === name));

  const titles = { dashboard: "Обзор", jobs: "Вакансии", statistics: "Статистика", history: "История", insights: "Insights" };
  $("view-title").textContent = titles[name] || "Обзор";

  if (name === "history") loadHistory();
  if (name === "insights") loadInsights();
  if (name === "statistics") loadStatistics();
}

document.querySelectorAll(".nav-item[data-view]").forEach(b => b.addEventListener("click", () => switchView(b.dataset.view)));
document.querySelectorAll("[data-go]").forEach(b => b.addEventListener("click", () => switchView(b.dataset.go)));

// Вывод произвольных данных из API

function renderObject(value) {
  if (value === null || value === undefined) return "—";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return escapeHtml(value);
  if (Array.isArray(value)) return value.map(renderObject).join("<br>");
  return Object.entries(value).map(([k, v]) => `<div class="data-item"><strong>${escapeHtml(k.replaceAll("_", " "))}</strong><p>${renderObject(v)}</p></div>`).join("");
}

// Статистика, история и insights

async function loadStatistics() {
  const panel = $("statistics-panel");
  panel.innerHTML = '<div class="loading">Проверяем статистику…</div>';

  try {
    const data = await apiRequest(`${API_URL}statistics`);
    if (data.status === "processing" || data.statistics === null) {
      panel.innerHTML = '<div class="empty">Статистика рассчитывается или ещё не готова. Открой список вакансий без поискового параметра, чтобы backend мог запланировать расчёт, затем обнови эту секцию.</div>';
      return;
    }

    const stats = data.statistics || {};
    panel.innerHTML = `<div class="stat-breakdown">${Object.entries(stats)
      .map(([k, v]) => `<div class="breakdown-item"><span>${escapeHtml(k)}</span><strong>${escapeHtml(v)}</strong></div>`)
      .join("") || '<div class="empty">Нет данных статистики.</div>'}</div>`;
  } catch (e) {
    panel.innerHTML = `<div class="empty">${escapeHtml(e.message)}</div>`;
  }
}

async function loadHistory() {
  const panel = $("history-panel");
  panel.innerHTML = '<div class="loading">Загрузка истории…</div>';

  try {
    const data = await apiRequest(`${API_URL}history`);
    if (!Array.isArray(data)) {
      panel.innerHTML = `<div class="data-item"><p>${renderObject(data)}</p></div>`;
      return;
    }

    panel.innerHTML = data.length
      ? `<div class="data-list">${data.map(item => `<div class="data-item">${renderObject(item)}</div>`).join("")}</div>`
      : '<div class="empty">История пока пуста.</div>';
  } catch (e) {
    panel.innerHTML = `<div class="empty">${escapeHtml(e.message)}</div>`;
  }
}

async function loadInsights() {
  const panel = $("insights-panel");
  panel.innerHTML = '<div class="loading">Загрузка аналитики…</div>';

  try {
    const data = await apiRequest("/insights/");
    panel.innerHTML = data && Object.keys(data).length
      ? `<div class="data-list">${renderObject(data)}</div>`
      : '<div class="empty">Insights пока нет.</div>';
  } catch (e) {
    panel.innerHTML = `<div class="empty">${escapeHtml(e.message)}</div>`;
  }
}

$("stats-refresh").addEventListener("click", loadStatistics);
$("insights-refresh").addEventListener("click", loadInsights);
$("refresh-button").addEventListener("click", async () => {
  await loadJobs();
  loadStatistics();
});

// Запуск

function boot() {
  if (getToken()) {
    showAppScreen();
    loadJobs();
    loadStatistics();
  } else {
    showAuthScreen();
  }
}

boot();
