/* ============================================================
   CareFlow – Hospital Management System
   Frontend demonstration logic (university DSA project).

   NOTE: This file only demonstrates the UI with localStorage.
   The real patient queue will be implemented in C++ (DSA phase)
   with a Flask/SQLite backend — this prototype does NOT claim
   to implement those data structures.
   ============================================================ */

/* ------------------------- Constants ------------------------- */

const STORAGE_KEY = "careflow-patients";
const DEPARTMENTS = {
  "General Medicine": ["Dr. Sarah Ahmed", "Dr. Bilal Hussain"],
  Cardiology: ["Dr. Farah Malik", "Dr. Usman Raza"],
  Pediatrics: ["Dr. Hina Joshi"],
  Orthopedics: ["Dr. Ahmed Khan"],
  Dermatology: ["Dr. Zara Sheikh"],
  "ENT": ["Dr. Salman Ali"],
};

/* ------------------------- State ------------------------- */

let patients = [];
let notifications = [];
let notificationsOpen = false;
let currentSearch = "";
let tokenSort = { key: "time", dir: "asc" };
const recordsFilters = { search: "", status: "all", date: "" };

/* ------------------------- Storage helpers ------------------------- */

async function loadPatients() {
  try {
    const response = await fetch("http://127.0.0.1:5000/api/patients");

    if (!response.ok) {
      throw new Error("Failed to load patients");
    }

    const data = await response.json();

    patients = data.map((p) => ({
      ...p,
      queueOrder: p.queue_order
    }));

  } catch (error) {
    console.error("Error loading patients:", error);
    showToast("error", "Database Error", "Could not load patients from server.");
    patients = [];
  }
}

function savePatients() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(patients));
}

function loadNotifications() {
  try {
    notifications = JSON.parse(localStorage.getItem("careflow-notifications")) || [];
  } catch {
    notifications = [];
  }
}

function saveNotifications() {
  localStorage.setItem("careflow-notifications", JSON.stringify(notifications));
}

/* ------------------------- Small helpers ------------------------- */

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function todayISO() {
    const today = new Date();

    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, "0");
    const day = String(today.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

function pad(num, size) {
  return String(num).padStart(size, "0");
}

function timeAgo(iso) {
  const secs = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (secs < 60) return "Just now";
  if (secs < 3600) return Math.floor(secs / 60) + " min ago";
  if (secs < 86400) return Math.floor(secs / 3600) + " hr ago";
  return Math.floor(secs / 86400) + " d ago";
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch]));
}

/* Next token number per department per day: dept abbreviation + counter */
function nextTokenFor(department, patientType) {
  const day = todayISO();
  const deptTokenCount = patients.filter(
    (p) => p.department === department && p.date === day
  ).length;
  const prefix = department
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
  const seq = pad(deptTokenCount + 1, 3);
  return patientType === "emergency" ? "E-" + prefix + "-" + seq : prefix + "-" + seq;
}

/* ------------------------- Queue logic ------------------------- */

function isToday(patient) {
  return patient.date === todayISO();
}

function waitingToday() {
  return patients.filter((p) => isToday(p) && p.status === "waiting");
}

/* Emergency patients get priority: they are always listed first. */
function sortedWaiting() {
  return waitingToday().sort((a, b) => {
    if (a.type !== b.type) return a.type === "emergency" ? -1 : 1;
    return a.queueOrder - b.queueOrder;
  });
}

async function loadCppPriorityQueue() {
    try {
        const response = await fetch(
            "http://127.0.0.1:5000/api/priority-queue"
        );

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.error || "Priority Queue Error");
        }

        console.log("C++ Priority Queue Result:");
        console.log(result.output);

    } catch (error) {
        console.error("C++ Queue Error:", error);
    }
}

function servingToday() {
  return patients.find((p) => isToday(p) && p.status === "serving") || null;
}

/* ------------------------- Actions ------------------------- */



/* ------------------------- Actions ------------------------- */

async function addPatient(data) {
  try {
    const response = await fetch("http://127.0.0.1:5000/api/patients", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        name: data.name,
        age: data.age,
        gender: data.gender,
        phone: data.phone,
        department: data.department,
        doctor: data.doctor,
        type: data.type
      })
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || "Registration failed");
    }

    const patient = {
      ...result.patient,
      queueOrder: result.patient.queue_order
    };

    patients.push(patient);
    return patient;

  } catch (error) {
    console.error("Registration error:", error);
    showToast("error", "Registration Failed", error.message);
    return null;
  }
}


async function updatePatientStatus(patient, newStatus) {
  try {
    const response = await fetch(
      `http://127.0.0.1:5000/api/patients/${patient.id}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          status: newStatus
        })
      }
    );

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || "Status update failed");
    }

    const updatedPatient = {
      ...result.patient,
      queueOrder: result.patient.queue_order
    };

    const index = patients.findIndex(
      (p) => String(p.id) === String(patient.id)
    );

    if (index !== -1) {
      patients[index] = updatedPatient;
    }

    return updatedPatient;

  } catch (error) {
    console.error("Status update error:", error);
    showToast("error", "Update Failed", error.message);
    return null;
  }
}


/* Move the highest-priority waiting patient into the consulting room. */

async function callNextPatient() {
  const serving = servingToday();

  if (serving) {
    showToast(
      "error",
      "Room busy",
      `${serving.name} (${serving.token}) is still in the consulting room. Complete the checkup first.`
    );
    return;
  }

  const queue = sortedWaiting();

  if (queue.length === 0) {
    showToast("error", "Queue empty", "There is no waiting patient to call.");
    return;
  }

  const updated = await updatePatientStatus(queue[0], "serving");

  if (!updated) return;

  addNotification(
    updated.type === "emergency" ? "emergency" : "primary",
    `Token ${updated.token} — ${escapeHTML(updated.name)} is now being served.`
  );

  renderAll();
}


/* Mark the currently served patient as completed. */

async function completeCheckup() {
  const serving = servingToday();

  if (!serving) {
    showToast("error", "No patient", "There is no patient in the consulting room.");
    return;
  }

  const updated = await updatePatientStatus(serving, "completed");

  if (!updated) return;

  addNotification(
    "success",
    `Token ${updated.token} — checkup for ${escapeHTML(updated.name)} completed.`
  );

  showToast(
    "success",
    "Checkup completed",
    `Token ${updated.token} (${updated.name}) is done. Call the next patient.`
  );

  renderAll();
}


/* ------------------------- Notifications ------------------------- */

function addNotification(kind, html) {
  notifications.unshift({ id: uid(), kind, html, time: new Date().toISOString() });
  if (notifications.length > 20) notifications.length = 20;
  saveNotifications();
  renderNotifications();
}

function renderNotifications() {
  const list = document.getElementById("notification-list");
  const badge = document.getElementById("notification-count");
  if (!list || !badge) return;

  if (notifications.length === 0) {
    list.innerHTML = '<div class="empty-state">No notifications yet.</div>';
  } else {
    list.innerHTML = notifications
      .map(
        (n) => `
        <div class="notif-item">
          <span class="notif-dot ${n.kind}"></span>
          <div><strong>${n.html}</strong><time>${timeAgo(n.time)}</time></div>
        </div>`
      )
      .join("");
  }
  badge.hidden = notifications.length === 0;
  badge.textContent = notifications.length;
}

/* ------------------------- Toasts ------------------------- */

function showToast(kind, title, message) {
  const container = document.getElementById("toast-container");
  const toast = document.createElement("div");
  toast.className = "toast " + kind;
  toast.innerHTML = `
    <div>
      <div class="toast-title">${escapeHTML(title)}</div>
      <div class="toast-message">${message}</div>
    </div>
    <button class="toast-close" aria-label="Dismiss">&times;</button>`;
  container.appendChild(toast);

  const remove = () => {
    toast.classList.add("leaving");
    setTimeout(() => toast.remove(), 300);
  };
  toast.querySelector(".toast-close").addEventListener("click", remove);
  setTimeout(remove, 4500);
}

/* ------------------------- Navigation ------------------------- */

function showPage(pageName) {
  document.querySelectorAll(".page").forEach((p) => p.classList.remove("active"));
  const target = document.getElementById("page-" + pageName);
  if (target) target.classList.add("active");

  document.querySelectorAll(".nav-item").forEach((item) => {
    item.classList.toggle("active", item.dataset.page === pageName);
  });

  closeSidebar();
  window.scrollTo({ top: 0 });
}

function closeSidebar() {
  document.getElementById("sidebar").classList.remove("open");
  document.getElementById("sidebar-overlay").classList.remove("visible");
}

/* ------------------------- Rendering: dashboard ------------------------- */

function renderStats() {
  const todays = patients.filter(isToday);
  document.getElementById("stat-total").textContent = todays.length;
  document.getElementById("stat-waiting").textContent =
    todays.filter((p) => p.status === "waiting").length;
  document.getElementById("stat-emergency").textContent =
    todays.filter((p) => p.type === "emergency" && p.status !== "completed").length;
  document.getElementById("stat-completed").textContent =
    todays.filter((p) => p.status === "completed").length;
}

function renderServing(prefix) {
  const serving = servingToday();
  const tokenEl = document.getElementById(prefix + "-token");
  const nameEl = document.getElementById(prefix + "-name");
  const metaEl = document.getElementById(prefix + "-meta");
  if (!tokenEl) return;

  if (serving) {
    tokenEl.textContent = serving.token;
    nameEl.textContent = serving.name;
    metaEl.textContent = `${serving.type === "emergency" ? "Emergency" : "Normal"} • ${serving.department} • ${serving.doctor}`;
  } else {
    tokenEl.textContent = "--";
    nameEl.textContent = prefix === "doctor" ? "No patient in room" : "No patient being served";
    metaEl.textContent = prefix === "doctor" ? 'Press "Next Patient" to start' : "Queue is idle";
  }
}

function renderServingDashboard() { renderServing("serving"); }
function renderServingDoctor() {
  renderServing("doctor");
  const serving = servingToday();
  const details = document.getElementById("doctor-details");
  const grid = document.getElementById("doctor-detail-grid");
  if (!details || !grid) return;
  if (serving) {
    details.hidden = false;
    grid.innerHTML = detailGridHTML(serving);
  } else {
    details.hidden = true;
  }
}

function detailGridHTML(p) {
  return `
    <div class="detail-item"><span>Token</span><strong>${escapeHTML(p.token)}</strong></div>
    <div class="detail-item"><span>Age</span><strong>${escapeHTML(p.age)} years</strong></div>
    <div class="detail-item"><span>Gender</span><strong>${escapeHTML(p.gender)}</strong></div>
    <div class="detail-item"><span>Phone</span><strong>${escapeHTML(p.phone)}</strong></div>
    <div class="detail-item"><span>Department</span><strong>${escapeHTML(p.department)}</strong></div>
    <div class="detail-item"><span>Doctor</span><strong>${escapeHTML(p.doctor)}</strong></div>
    <div class="detail-item"><span>Type</span><strong>${p.type === "emergency" ? "Emergency" : "Normal"}</strong></div>
    <div class="detail-item"><span>Registered</span><strong>${formatTime(p.time)}</strong></div>`;
}

function formatTime(iso) {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function queueItemHTML(p) {
  return `
    <div class="queue-item">
      <span class="queue-token">${escapeHTML(p.token)}</span>
      <div class="queue-info">
        <strong>${escapeHTML(p.name)}</strong>
        <small>${p.type === "emergency" ? "Emergency • " : ""}${escapeHTML(p.department)} • ${escapeHTML(p.doctor)}</small>
      </div>
      <span class="status-chip ${p.status}">${p.status}</span>
    </div>`;
}

function renderQueues() {
  const waiting = sortedWaiting();
  const emergency = waiting.filter((p) => p.type === "emergency");
  const normal = waiting.filter((p) => p.type === "normal");

  document.getElementById("emergency-count").textContent = emergency.length + " waiting";
  document.getElementById("normal-count").textContent = normal.length + " waiting";

  document.getElementById("emergency-queue").innerHTML = emergency.length
    ? emergency.map(queueItemHTML).join("")
    : '<div class="empty-state">No emergency patients waiting.</div>';

  document.getElementById("normal-queue").innerHTML = normal.length
    ? normal.map(queueItemHTML).join("")
    : '<div class="empty-state">No normal patients waiting.</div>';

  const doctorList = document.getElementById("doctor-waiting-list");
  document.getElementById("doctor-waiting-count").textContent = waiting.length + " waiting";
  doctorList.innerHTML = waiting.length
    ? waiting.map(queueItemHTML).join("")
    : '<div class="empty-state">No patients waiting.</div>';
}

function renderRecent() {
  const recent = patients
    .filter(isToday)
    .sort((a, b) => new Date(b.time) - new Date(a.time))
    .slice(0, 5);
  document.getElementById("recent-list").innerHTML = recent.length
    ? recent.map(queueItemHTML).join("")
    : '<div class="empty-state">No registrations yet today.</div>';
}

/* Simple bar chart: patients per day over the last 7 days (pure CSS bars). */
function renderChart() {
  const chart = document.getElementById("bar-chart");
  const labels = document.getElementById("chart-labels");
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    days.push(d);
  }
  const counts = days.map((d) => {
    const iso = d.toISOString().slice(0, 10);
    return patients.filter((p) => p.date === iso).length;
  });
  const max = Math.max(...counts, 1);

  chart.innerHTML = days
    .map((d, i) => {
      const h = Math.round((counts[i] / max) * 100);
      return `
        <div class="bar-column">
          <span class="bar-value">${counts[i]}</span>
          <div class="bar-track"><div class="bar-fill" style="height:${Math.max(h, 4)}%"></div></div>
        </div>`;
    })
    .join("");

  labels.innerHTML = days
    .map((d) => `<span>${d.toLocaleDateString([], { weekday: "short" })}</span>`)
    .join("");
}

/* ------------------------- Rendering: token table ------------------------- */

function renderTokenTable() {
  const search = currentSearch.toLowerCase();
  const typeFilter = document.getElementById("token-filter-type").value;
  const statusFilter = document.getElementById("token-filter-status").value;

  let rows = patients.filter((p) => {
    if (search && !(p.name.toLowerCase().includes(search) || p.token.toLowerCase().includes(search) || p.department.toLowerCase().includes(search))) return false;
    if (typeFilter !== "all" && p.type !== typeFilter) return false;
    if (statusFilter !== "all" && p.status !== statusFilter) return false;
    return true;
  });

  const { key, dir } = tokenSort;
  const mul = dir === "asc" ? 1 : -1;
  rows = rows.slice().sort((a, b) => {
    let va = a[key];
    let vb = b[key];
    if (key === "type") { va = a.type === "emergency" ? 0 : 1; vb = b.type === "emergency" ? 0 : 1; }
    if (key === "status") { va = a.status; vb = b.status; }
    if (key === "time") { va = new Date(a.time); vb = new Date(b.time); }
    if (typeof va === "number" && typeof vb === "number") return (va - vb) * mul;
    return String(va).localeCompare(String(vb)) * mul;
  });

  const tbody = document.getElementById("token-table-body");
  if (rows.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8"><div class="empty-state">No tokens match your search or filters.</div></td></tr>';
    return;
  }

  tbody.innerHTML = rows
    .map(
      (p) => `
      <tr>
        <td><span class="token-chip">${escapeHTML(p.token)}</span></td>
        <td>${escapeHTML(p.name)}</td>
        <td>${escapeHTML(p.age)}</td>
        <td>${escapeHTML(p.department)}</td>
        <td><span class="type-chip ${p.type === "emergency" ? "emergency" : ""}">${p.type === "emergency" ? "Emergency" : "Normal"}</span></td>
        <td>${formatTime(p.time)}</td>
        <td><span class="status-chip ${p.status}">${p.status}</span></td>
        <td><div class="row-actions">
          <button class="btn btn-ghost small" data-view="${p.id}">View</button>
          ${p.status === "waiting" ? `<button class="btn btn-ghost small" data-serve="${p.id}">Serve</button>` : ""}
          ${p.status !== "completed" ? `<button class="btn btn-ghost small danger-text" data-complete="${p.id}">Complete</button>` : ""}
        </div></td>
      </tr>`
    )
    .join("");
}

/* ------------------------- Rendering: records ------------------------- */

function renderRecords() {
  const search = recordsFilters.search.toLowerCase();
  const tbody = document.getElementById("records-table-body");

  const rows = patients.filter((p) => {
    if (search && !(p.name.toLowerCase().includes(search) || p.token.toLowerCase().includes(search))) return false;
    if (recordsFilters.status !== "all" && p.status !== recordsFilters.status) return false;
    if (recordsFilters.date && p.date !== recordsFilters.date) return false;
    return true;
  });

  if (rows.length === 0) {
    tbody.innerHTML = '<tr><td colspan="9"><div class="empty-state">No patient records found.</div></td></tr>';
    return;
  }

  tbody.innerHTML = rows
    .map(
      (p) => `
      <tr>
        <td><span class="token-chip">${escapeHTML(p.token)}</span></td>
        <td>${escapeHTML(p.name)}</td>
        <td>${escapeHTML(p.age)}</td>
        <td>${escapeHTML(p.gender)}</td>
        <td>${escapeHTML(p.department)}</td>
        <td><span class="type-chip ${p.type === "emergency" ? "emergency" : ""}">${p.type === "emergency" ? "Emergency" : "Normal"}</span></td>
        <td>${p.date}</td>
        <td><span class="status-chip ${p.status}">${p.status}</span></td>
        <td><button class="btn btn-ghost small" data-view="${p.id}">View</button></td>
      </tr>`
    )
    .join("");
}

/* ------------------------- Modal ------------------------- */


function openPatientModal(id) {
  const patient = patients.find(
    (x) => String(x.id) === String(id)
  );

  if (!patient) return;

  document.getElementById("modal-title").textContent =
    "Patient Details — " + patient.token;

  document.getElementById("modal-body").innerHTML = `
    <div class="detail-grid">
      ${detailGridHTML(patient)}
    </div>

    <div style="margin-top:18px">
      <span class="status-chip ${patient.status}">
        ${patient.status}
      </span>
    </div>
  `;

  document.getElementById("modal-overlay").hidden = false;
}

function closeModal() {
  document.getElementById("modal-overlay").hidden = true;
}

/* ------------------------- Registration form ------------------------- */

function populateFormSelectors() {
  const deptSelect = document.getElementById("pat-department");
  deptSelect.innerHTML =
    '<option value="" selected disabled>Select department</option>' +
    Object.keys(DEPARTMENTS)
      .map((d) => `<option>${escapeHTML(d)}</option>`)
      .join("");

  const docSelect = document.getElementById("pat-doctor");
  docSelect.innerHTML = '<option value="" selected disabled>Select doctor</option>';
}

function updateDoctorOptions() {
  const dept = document.getElementById("pat-department").value;
  const docSelect = document.getElementById("pat-doctor");
  const doctors = DEPARTMENTS[dept] || [];
  docSelect.innerHTML =
    '<option value="" selected disabled>Select doctor</option>' +
    doctors.map((d) => `<option>${escapeHTML(d)}</option>`).join("");
}

async function handleRegistration(event){
  event.preventDefault();

  const get = (id) => document.getElementById(id);
  const fields = [
    { el: get("pat-name"), value: get("pat-name").value.trim() },
    { el: get("pat-age"), value: get("pat-age").value },
    { el: get("pat-gender"), value: get("pat-gender").value },
    { el: get("pat-phone"), value: get("pat-phone").value.trim() },
    { el: get("pat-department"), value: get("pat-department").value },
    { el: get("pat-doctor"), value: get("pat-doctor").value },
  ];

  let valid = true;
  fields.forEach((f) => {
    f.el.classList.remove("invalid");
    if (!f.value) {
      f.el.classList.add("invalid");
      valid = false;
    }
  });
  if (!valid) {
    showToast("error", "Missing information", "Please fill in every field before generating a token.");
    return;
  }

  const typeInput = document.querySelector('input[name="pat-type"]:checked');
  const patient = await addPatient({
    name: fields[0].value,
    age: fields[1].value,
    gender: fields[2].value,
    phone: fields[3].value,
    department: fields[4].value,
    doctor: fields[5].value,
    type: typeInput ? typeInput.value : "normal",
  });
  if (!patient) return;

  document.getElementById("preview-token").textContent = patient.token;
  document.getElementById("preview-name").textContent = patient.name;
  const typeEl = document.getElementById("preview-type");
  typeEl.textContent = patient.type === "emergency" ? "EMERGENCY" : "NORMAL";
  typeEl.classList.toggle("emergency-type", patient.type === "emergency");

  addNotification(
    patient.type === "emergency" ? "emergency" : "primary",
    `New registration: ${escapeHTML(patient.name)} received token <strong>${patient.token}</strong>.`
  );
  showToast(
    "success",
    "Token generated: " + patient.token,
    `${escapeHTML(patient.name)} has been added to the ${patient.type === "emergency" ? "<strong>emergency</strong>" : "normal"} queue (${escapeHTML(patient.department)}).`
  );

  event.target.reset();
  document.getElementById("preview-token").textContent = patient.token;
  updateDoctorOptions();
  renderAll();
}

/* ------------------------- Sample data ------------------------- */

function seedSamplePatients() {
  const names = [
    ["Ayesha Khan", 29, "Female", "General Medicine", "Dr. Sarah Ahmed", "normal"],
    ["Hamza Iqbal", 45, "Male", "Cardiology", "Dr. Farah Malik", "normal"],
    ["Zainab Ali", 8, "Female", "Pediatrics", "Dr. Hina Joshi", "normal"],
    ["Omar Farooq", 62, "Male", "Cardiology", "Dr. Usman Raza", "emergency"],
    ["Maryam Noor", 33, "Female", "Dermatology", "Dr. Zara Sheikh", "normal"],
    ["Ali Raza", 51, "Male", "Orthopedics", "Dr. Ahmed Khan", "normal"],
    ["Fatima Sheikh", 4, "Female", "Pediatrics", "Dr. Hina Joshi", "emergency"],
    ["Bilal Ahmed", 27, "Male", "ENT", "Dr. Salman Ali", "normal"],
  ];

  names.forEach(([name, age, gender, department, doctor, type], i) => {
    const p = {
      id: uid(),
      token: nextTokenFor(department, type),
      name, age, gender, department, doctor, type,
      status: i < 5 ? "waiting" : "completed",
      date: todayISO(),
      time: new Date(Date.now() - (names.length - i) * 25 * 60 * 1000).toISOString(),
      queueOrder: i,
    };
    p.phone = "0300-" + pad(1000000 + Math.floor(Math.random() * 8999999), 7).slice(0, 7);
    patients.push(p);
  });

  // Keep one historical day so the weekly chart is not empty.
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  let historicalCount = 1;
  [["Sana Tariq", "General Medicine"], ["Kamran Akmal", "ENT"]].forEach(([name, department]) => {
    patients.push({
      id: uid(),
      token: department.slice(0, 2).toUpperCase() + "-" + pad(historicalCount++, 3),
      name,
      age: 40,
      gender: "Male",
      phone: "0321-1234567",
      department,
      doctor: DEPARTMENTS[department][0],
      type: "normal",
      status: "completed",
      date: yesterday.toISOString().slice(0, 10),
      time: yesterday.toISOString(),
      queueOrder: 0,
    });
  });

  savePatients();
  renderAll();
  showToast("success", "Sample data loaded", "8 patients for today and 2 historical records were added.");
}

function clearAllData() {
  patients = [];
  notifications = [];
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem("careflow-notifications");
  renderAll();
  showToast("success", "Data cleared", "All demonstration data has been removed.");
}

/* ------------------------- Render everything ------------------------- */

function renderAll() {
  renderStats();
  renderServingDashboard();
  renderServingDoctor();
  renderQueues();
  renderRecent();
  renderChart();
  renderTokenTable();
  renderRecords();
  renderNotifications();
}

/* ------------------------- Event wiring ------------------------- */

function wireEvents() {
  // Sidebar navigation
  document.querySelectorAll(".nav-item").forEach((item) => {
    item.addEventListener("click", () => showPage(item.dataset.page));
  });

  // Quick actions that switch pages (data-page attribute)
  document.querySelectorAll("[data-page]").forEach((el) => {
    if (el.classList.contains("nav-item")) return; // already wired
    el.addEventListener("click", () => showPage(el.dataset.page));
  });

  // Mobile sidebar
  const sidebar = document.getElementById("sidebar");
  const overlay = document.getElementById("sidebar-overlay");

  document.getElementById("menu-toggle").addEventListener("click", (e) => {
    e.stopPropagation();
    // Desktop: collapse/expand in place. Mobile: slide in/out with overlay.
    if (window.innerWidth <= 900) {
      sidebar.classList.toggle("open");
      overlay.classList.toggle("visible");
    } else {
      document.body.classList.toggle("sidebar-hidden");
    }
  });
  overlay.addEventListener("click", closeSidebar);

  // Dashboard / doctor action buttons
  document.getElementById("dash-call-next").addEventListener("click", callNextPatient);
  document.getElementById("dash-complete").addEventListener("click", completeCheckup);
  document.getElementById("qa-call-next").addEventListener("click", callNextPatient);
  document.getElementById("doctor-call-next").addEventListener("click", callNextPatient);
  document.getElementById("doctor-complete").addEventListener("click", completeCheckup);

  // Registration form
  document.getElementById("registration-form").addEventListener("submit", handleRegistration);
  document.getElementById("pat-department").addEventListener("change", updateDoctorOptions);

  // Token table toolbar
  document.getElementById("token-filter-type").addEventListener("change", renderTokenTable);
  document.getElementById("token-filter-status").addEventListener("change", renderTokenTable);
  document.getElementById("token-reset").addEventListener("click", () => {
    document.getElementById("token-filter-type").value = "all";
    document.getElementById("token-filter-status").value = "all";
    document.getElementById("token-search").value = "";
    document.getElementById("global-search").value = "";
    currentSearch = "";
    tokenSort = { key: "time", dir: "asc" };
    renderTokenTable();
  });

  // Table sorting
  document.querySelectorAll("#page-tokens th.sortable").forEach((th) => {
    th.addEventListener("click", () => {
      const key = th.dataset.sort;
      if (tokenSort.key === key) {
        tokenSort.dir = tokenSort.dir === "asc" ? "desc" : "asc";
      } else {
        tokenSort = { key, dir: "asc" };
      }
      renderTokenTable();
    });
  });

  // Records toolbar
  document.getElementById("records-search").addEventListener("input", (e) => {
    recordsFilters.search = e.target.value;
    renderRecords();
  });
  document.getElementById("records-filter-status").addEventListener("change", (e) => {
    recordsFilters.status = e.target.value;
    renderRecords();
  });
  document.getElementById("records-date").addEventListener("change", (e) => {
    recordsFilters.date = e.target.value;
    renderRecords();
  });
  document.getElementById("records-reset").addEventListener("click", () => {
    recordsFilters.search = "";
    recordsFilters.status = "all";
    recordsFilters.date = "";
    document.getElementById("records-search").value = "";
    document.getElementById("records-filter-status").value = "all";
    document.getElementById("records-date").value = "";
    renderRecords();
  });

  // Global search (top bar) filters the token table
  document.getElementById("global-search").addEventListener("input", (e) => {
    currentSearch = e.target.value;
    document.getElementById("token-search").value = e.target.value;
    renderTokenTable();
  });
  document.getElementById("token-search").addEventListener("input", (e) => {
    currentSearch = e.target.value;
    document.getElementById("global-search").value = e.target.value;
    renderTokenTable();
  });

  // Notifications dropdown
  const dropdown = document.getElementById("notification-dropdown");
  document.getElementById("notifications-btn").addEventListener("click", (e) => {
    e.stopPropagation();
    notificationsOpen = !notificationsOpen;
    dropdown.hidden = !notificationsOpen;
  });
  document.addEventListener("click", (e) => {
    if (notificationsOpen && !dropdown.contains(e.target)) {
      notificationsOpen = false;
      dropdown.hidden = true;
    }
  });
  document.getElementById("clear-notifications").addEventListener("click", () => {
    notifications = [];
    saveNotifications();
    renderNotifications();
  });

  // Settings + sidebar clear buttons
  document.getElementById("settings-seed").addEventListener("click", seedSamplePatients);
  document.getElementById("settings-clear").addEventListener("click", clearAllData);
  document.getElementById("clear-data-btn").addEventListener("click", clearAllData);

  // Modal close
  document.getElementById("modal-close").addEventListener("click", closeModal);
  document.getElementById("modal-overlay").addEventListener("click", (e) => {
    if (e.target === e.currentTarget) closeModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeModal();
  });

  // Table action buttons (event delegation)
  document.getElementById("token-table-body").addEventListener("click", handleTableAction);
  document.getElementById("records-table-body").addEventListener("click", handleTableAction);
}


async function handleTableAction(e) {
  const btn = e.target.closest("button");
  if (!btn) return;

  if (btn.dataset.view) {
    openPatientModal(btn.dataset.view);

  } else if (btn.dataset.serve) {
    const patient = patients.find(
      (p) => String(p.id) === btn.dataset.serve
    );

    const serving = servingToday();

    if (patient && !serving && patient.status === "waiting") {
      const updated = await updatePatientStatus(patient, "serving");

      if (!updated) return;

      addNotification(
        "primary",
        `Token ${updated.token} — ${escapeHTML(updated.name)} is now being served.`
      );

      renderAll();

    } else if (serving) {
      showToast("error", "Room busy", `Complete the checkup for ${serving.token} first.`);
    }

  } else if (btn.dataset.complete) {
    const patient = patients.find(
      (p) => String(p.id) === btn.dataset.complete
    );

    if (patient && patient.status !== "completed") {
      const updated = await updatePatientStatus(patient, "completed");

      if (!updated) return;

      addNotification(
        "success",
        `Token ${updated.token} — checkup for ${escapeHTML(updated.name)} completed.`
      );

      renderAll();
    }
  }
}

/* ------------------------- Init ------------------------- */

function initTopbar() {
  document.getElementById("current-date").textContent = new Date().toLocaleDateString([], {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

async function init() {
  await loadPatients();
  await loadCppPriorityQueue();
  loadNotifications();
  populateFormSelectors();
  initTopbar();
  wireEvents();
  renderAll();

  
}

document.addEventListener("DOMContentLoaded", init);
