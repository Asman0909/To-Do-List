const API_URL = "https://jsonplaceholder.typicode.com/todos";
const STORAGE_KEY = "todos";
const CATEGORIES_KEY = "categories";
const POMODORO_SECONDS = 25 * 60;

// Элементы
const form = document.getElementById("todo-form");
const input = document.getElementById("todo-input");
const priorityInput = document.getElementById("priority-input");
const deadlineInput = document.getElementById("deadline-input");
const categoryInput = document.getElementById("category-input");
const recurringInput = document.getElementById("recurring-input");
const addCategoryBtn = document.getElementById("add-category-btn");
const categoryFilter = document.getElementById("category-filter");
const list = document.getElementById("todo-list");
const statusText = document.getElementById("status");
const filterButtons = document.querySelectorAll(".filter");

const statTotal = document.getElementById("stat-total");
const statDone = document.getElementById("stat-done");
const statActive = document.getElementById("stat-active");
const statOverdue = document.getElementById("stat-overdue");
const progressBar = document.getElementById("progress-bar");
const progressText = document.getElementById("progress-text");

const timerDisplay = document.getElementById("timer-display");
const focusTitle = document.getElementById("focus-title");
const timerStart = document.getElementById("timer-start");
const timerPause = document.getElementById("timer-pause");
const timerReset = document.getElementById("timer-reset");

// Справочники
const PRIORITY_ORDER = { high: 0, medium: 1, low: 2 };
const PRIORITY_NEXT = { low: "medium", medium: "high", high: "low" };
const PRIORITY_LABEL = { low: "Низкий", medium: "Средний", high: "Высокий" };
const RECURRING_LABEL = { daily: "Каждый день", weekly: "Каждую неделю" };
const DEFAULT_CATEGORIES = ["Учёба", "Работа", "Личное", "Другое"];

// Состояние
let todos = [];
let categories = [];
let currentFilter = "all";
let currentCategory = "all";

let timeLeft = POMODORO_SECONDS;
let timerId = null;
let focusTaskId = null;

/* =========================================================
   Хранилище (localStorage)
   ========================================================= */
function saveTodos() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(todos));
}

function getSavedTodos() {
  const data = localStorage.getItem(STORAGE_KEY);
  return data ? JSON.parse(data) : null;
}

function saveCategories() {
  localStorage.setItem(CATEGORIES_KEY, JSON.stringify(categories));
}

function loadCategories() {
  const data = localStorage.getItem(CATEGORIES_KEY);
  categories = data ? JSON.parse(data) : [...DEFAULT_CATEGORIES];
}

// Добавляем недостающие поля к задачам
function normalize(items) {
  return items.map((t) => ({
    ...t,
    priority: t.priority || "medium",
    deadline: t.deadline || "",
    category: t.category || "Другое",
    recurring: t.recurring || "none",
    spawned: t.spawned || false
  }));
}

/* =========================================================
   Работа с датами
   ========================================================= */
function toISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function todayStr() {
  return toISO(new Date());
}

function addDays(dateStr, days) {
  const d = new Date(dateStr + "T00:00:00");
  d.setDate(d.getDate() + days);
  return toISO(d);
}

function isOverdue(todo) {
  return !todo.completed && todo.deadline && todo.deadline < todayStr();
}

function formatDate(dateStr) {
  const [y, m, d] = dateStr.split("-");
  return `${d}.${m}.${y}`;
}

/* =========================================================
   API + логика задач
   ========================================================= */

// Загрузка: сначала localStorage, если пусто, то API (GET)
async function loadTodos() {
  const saved = getSavedTodos();
  if (saved) {
    todos = normalize(saved);
    render();
    return;
  }

  try {
    statusText.textContent = "Загрузка...";
    const response = await fetch(API_URL + "?_limit=10");
    if (!response.ok) throw new Error("Ошибка загрузки");
    todos = normalize(await response.json());
    saveTodos();
    statusText.textContent = "";
    render();
  } catch (error) {
    statusText.textContent = "Не удалось загрузить задачи";
    console.error(error);
  }
}

// Добавление (POST)
async function addTodo(data) {
  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...data, completed: false, userId: 1 })
    });
    if (!response.ok) throw new Error("Ошибка добавления");
    const newTodo = await response.json();

    // JSONPlaceholder всегда возвращает id = 201, делаем свой id
    newTodo.id = Date.now();
    Object.assign(newTodo, data, { completed: false, spawned: false });
    todos.unshift(newTodo);
    saveTodos();
    render();
  } catch (error) {
    statusText.textContent = "Не удалось добавить задачу";
    console.error(error);
  }
}

// Recurring Tasks: при выполнении создаём следующую задачу
function spawnNextRecurring(todo) {
  if (todo.recurring === "none" || todo.spawned) return;

  const step = todo.recurring === "daily" ? 1 : 7;
  const base = todo.deadline || todayStr();

  todos.unshift({
    ...todo,
    id: Date.now() + Math.floor(Math.random() * 1000),
    completed: false,
    spawned: false,
    deadline: addDays(base, step)
  });
  todo.spawned = true;
}

// Смена статуса (PATCH)
async function toggleTodo(id) {
  const todo = todos.find((t) => t.id === id);
  if (!todo) return;

  try {
    if (id < 1000) {
      const response = await fetch(`${API_URL}/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ completed: !todo.completed })
      });
      if (!response.ok) throw new Error("Ошибка обновления");
    }
    todo.completed = !todo.completed;
    if (todo.completed) spawnNextRecurring(todo);
    saveTodos();
    render();
  } catch (error) {
    statusText.textContent = "Не удалось обновить задачу";
    console.error(error);
  }
}

// Priority System: смена приоритета по клику
function changePriority(id) {
  const todo = todos.find((t) => t.id === id);
  if (!todo) return;
  todo.priority = PRIORITY_NEXT[todo.priority];
  saveTodos();
  render();
}

// Удаление (DELETE)
async function deleteTodo(id) {
  try {
    if (id < 1000) {
      const response = await fetch(`${API_URL}/${id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Ошибка удаления");
    }
    todos = todos.filter((t) => t.id !== id);
    if (id === focusTaskId) {
      focusTaskId = null;
      resetTimer();
    }
    saveTodos();
    render();
  } catch (error) {
    statusText.textContent = "Не удалось удалить задачу";
    console.error(error);
  }
}

/* =========================================================
   Task Categories
   ========================================================= */
function renderCategories() {
  const selected = categoryInput.value;

  categoryInput.innerHTML = "";
  categories.forEach((c) => {
    const option = document.createElement("option");
    option.value = c;
    option.textContent = c;
    categoryInput.appendChild(option);
  });
  if (categories.includes(selected)) categoryInput.value = selected;

  categoryFilter.innerHTML = "";
  const all = document.createElement("option");
  all.value = "all";
  all.textContent = "Все категории";
  categoryFilter.appendChild(all);
  categories.forEach((c) => {
    const option = document.createElement("option");
    option.value = c;
    option.textContent = c;
    categoryFilter.appendChild(option);
  });
  categoryFilter.value = currentCategory;
}

function addCategory() {
  const name = prompt("Название новой категории:");
  if (!name) return;

  const clean = name.trim();
  if (!clean) return;

  if (!categories.includes(clean)) {
    categories.push(clean);
    saveCategories();
  }
  renderCategories();
  categoryInput.value = clean;
}

/* =========================================================
   Progress Dashboard
   ========================================================= */
function renderDashboard() {
  const total = todos.length;
  const done = todos.filter((t) => t.completed).length;
  const overdue = todos.filter(isOverdue).length;
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);

  statTotal.textContent = total;
  statDone.textContent = done;
  statActive.textContent = total - done;
  statOverdue.textContent = overdue;
  progressBar.style.width = percent + "%";
  progressText.textContent = percent + "% выполнено";
}

/* =========================================================
   Pomodoro Timer
   ========================================================= */
function updateTimerView() {
  const m = String(Math.floor(timeLeft / 60)).padStart(2, "0");
  const s = String(timeLeft % 60).padStart(2, "0");
  timerDisplay.textContent = `${m}:${s}`;
  document.title = timerId ? `${m}:${s} — To-Do List` : "To-Do List";

  const task = todos.find((t) => t.id === focusTaskId);
  focusTitle.textContent = task ? "Фокус: " + task.title : "Задача не выбрана";
}

function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    osc.frequency.value = 880;
    osc.connect(ctx.destination);
    osc.start();
    setTimeout(() => osc.stop(), 600);
  } catch (e) {
    console.error(e);
  }
}

function startTimer() {
  if (timerId) return;
  if (!focusTaskId) {
    alert("Сначала выбери задачу кнопкой ⏱");
    return;
  }

  timerId = setInterval(() => {
    timeLeft--;
    if (timeLeft <= 0) {
      clearInterval(timerId);
      timerId = null;
      timeLeft = POMODORO_SECONDS;
      beep();
      updateTimerView();
      setTimeout(() => alert("Время вышло! Сделай перерыв ⏱"), 100);
      return;
    }
    updateTimerView();
  }, 1000);
  updateTimerView();
}

function pauseTimer() {
  clearInterval(timerId);
  timerId = null;
  updateTimerView();
}

function resetTimer() {
  clearInterval(timerId);
  timerId = null;
  timeLeft = POMODORO_SECONDS;
  updateTimerView();
}

function focusOnTask(id) {
  focusTaskId = id;
  resetTimer();
  render();
}

/* =========================================================
   Отрисовка
   ========================================================= */
function render() {
  list.innerHTML = "";

  const filtered = todos
    .filter((todo) => {
      if (currentFilter === "active" && todo.completed) return false;
      if (currentFilter === "done" && !todo.completed) return false;
      if (currentCategory !== "all" && todo.category !== currentCategory) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      // выполненные вниз, потом по приоритету, потом по дедлайну
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      if (PRIORITY_ORDER[a.priority] !== PRIORITY_ORDER[b.priority]) {
        return PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
      }
      if (a.deadline && b.deadline) return a.deadline.localeCompare(b.deadline);
      if (a.deadline) return -1;
      if (b.deadline) return 1;
      return 0;
    });

  statusText.textContent = filtered.length === 0 ? "Задач нет" : "";

  filtered.forEach((todo) => {
    const li = document.createElement("li");
    li.className =
      "todo-item p-" + todo.priority +
      (todo.completed ? " done" : "") +
      (isOverdue(todo) ? " overdue" : "") +
      (todo.id === focusTaskId ? " focused" : "");

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = todo.completed;
    checkbox.addEventListener("change", () => toggleTodo(todo.id));

    const main = document.createElement("div");
    main.className = "todo-main";

    const title = document.createElement("span");
    title.className = "todo-title";
    title.textContent = todo.title;

    const meta = document.createElement("div");
    meta.className = "todo-meta";

    const priority = document.createElement("span");
    priority.className = "priority priority-" + todo.priority;
    priority.textContent = PRIORITY_LABEL[todo.priority];
    priority.title = "Нажми, чтобы сменить приоритет";
    priority.addEventListener("click", () => changePriority(todo.id));
    meta.appendChild(priority);

    const cat = document.createElement("span");
    cat.className = "tag";
    cat.textContent = "📁 " + todo.category;
    meta.appendChild(cat);

    if (todo.deadline) {
      const dl = document.createElement("span");
      dl.className = "tag deadline" + (isOverdue(todo) ? " overdue-tag" : "");
      dl.textContent =
        (isOverdue(todo) ? "⚠ Просрочено: " : "📅 ") + formatDate(todo.deadline);
      meta.appendChild(dl);
    }

    if (todo.recurring !== "none") {
      const rec = document.createElement("span");
      rec.className = "tag recurring";
      rec.textContent = "🔁 " + RECURRING_LABEL[todo.recurring];
      meta.appendChild(rec);
    }

    main.append(title, meta);

    const focusBtn = document.createElement("button");
    focusBtn.textContent = "⏱";
    focusBtn.className = "icon-btn focus-btn";
    focusBtn.title = "Фокус на этой задаче";
    focusBtn.addEventListener("click", () => focusOnTask(todo.id));

    const deleteBtn = document.createElement("button");
    deleteBtn.textContent = "✕";
    deleteBtn.className = "icon-btn delete-btn";
    deleteBtn.addEventListener("click", () => deleteTodo(todo.id));

    li.append(checkbox, main, focusBtn, deleteBtn);
    list.appendChild(li);
  });

  renderDashboard();
  updateTimerView();
}

/* =========================================================
   События
   ========================================================= */
form.addEventListener("submit", (e) => {
  e.preventDefault();
  const title = input.value.trim();
  if (!title) return;

  addTodo({
    title: title,
    priority: priorityInput.value,
    deadline: deadlineInput.value,
    category: categoryInput.value,
    recurring: recurringInput.value
  });

  input.value = "";
  priorityInput.value = "medium";
  deadlineInput.value = "";
  recurringInput.value = "none";
});

filterButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    filterButtons.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    currentFilter = btn.dataset.filter;
    render();
  });
});

categoryFilter.addEventListener("change", () => {
  currentCategory = categoryFilter.value;
  render();
});

addCategoryBtn.addEventListener("click", addCategory);
timerStart.addEventListener("click", startTimer);
timerPause.addEventListener("click", pauseTimer);
timerReset.addEventListener("click", resetTimer);

/* =========================================================
   Старт приложения
   ========================================================= */
loadCategories();
renderCategories();
loadTodos();