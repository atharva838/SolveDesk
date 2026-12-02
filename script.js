(function () {
  "use strict";

  /* ===================== Shared helpers ===================== */

  const store = {
    get(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
      } catch (e) {
        return fallback;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch (e) {
        /* storage full or unavailable: fail silently, app still works this session */
      }
    },
  };

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  let toastTimer = null;
  function showToast(message) {
    const toast = document.getElementById("toast");
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 2600);
  }

  /* ===================== Journal ===================== */

  const JOURNAL_KEY = "solvedesk_journal";

  function getJournal() {
    return store.get(JOURNAL_KEY, []);
  }

  function addJournalEntry(tool, text) {
    const entries = getJournal();
    entries.unshift({ id: uid(), tool, text, date: new Date().toISOString() });
    store.set(JOURNAL_KEY, entries);
    renderJournal();
    showToast("Saved to journal");
  }

  function formatDate(iso) {
    const d = new Date(iso);
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) +
      " · " + d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  }

  function renderJournal() {
    const list = document.getElementById("journal-list");
    const empty = document.getElementById("journal-empty");
    const entries = getJournal();
    list.innerHTML = "";
    empty.hidden = entries.length > 0;
    entries.forEach((entry) => {
      const li = document.createElement("li");
      li.className = "journal-entry";
      li.innerHTML =
        '<div><span class="journal-meta">' + escapeHtml(entry.tool) + " · " + formatDate(entry.date) +
        '</span><p class="journal-text">' + escapeHtml(entry.text) + "</p></div>" +
        '<button type="button" aria-label="Delete entry" data-id="' + entry.id + '">✕</button>';
      list.appendChild(li);
    });
  }

  function initJournal() {
    renderJournal();
    document.getElementById("journal-list").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-id]");
      if (!btn) return;
      const entries = getJournal().filter((en) => en.id !== btn.dataset.id);
      store.set(JOURNAL_KEY, entries);
      renderJournal();
    });
    document.getElementById("journal-clear").addEventListener("click", () => {
      if (!confirm("Clear every saved journal entry? This cannot be undone.")) return;
      store.set(JOURNAL_KEY, []);
      renderJournal();
    });
    document.getElementById("journal-export").addEventListener("click", () => {
      const data = JSON.stringify(getJournal(), null, 2);
      const blob = new Blob([data], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "solvedesk-journal.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    });
    document.getElementById("journal-import").addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const imported = JSON.parse(reader.result);
          if (!Array.isArray(imported)) throw new Error("not an array");
          const existing = getJournal();
          const merged = imported.concat(existing).filter(
            (entry, idx, arr) => arr.findIndex((e2) => e2.id === entry.id) === idx
          );
          store.set(JOURNAL_KEY, merged);
          renderJournal();
          showToast("Journal imported");
        } catch (err) {
          showToast("That file didn't look like a SolveDesk journal export");
        }
        e.target.value = "";
      };
      reader.readAsText(file);
    });
  }

  /* ===================== 1. Decision Matrix ===================== */

  const DM_KEY = "solvedesk_decision_matrix";

  function initDecisionMatrix() {
    let state = store.get(DM_KEY, { options: [], criteria: [] });
    // shape: options: [{id,name}], criteria: [{id,name,weight}], scores: {optionId_criterionId: 1-5}
    state.scores = state.scores || {};

    const table = document.getElementById("dm-table");
    const emptyNote = document.getElementById("dm-empty-note");
    const resultBox = document.getElementById("dm-result");
    const resultValue = document.getElementById("dm-result-value");

    function save() {
      store.set(DM_KEY, state);
      render();
    }

    function render() {
      const thead = table.querySelector("thead tr");
      const tbody = table.querySelector("tbody");
      thead.innerHTML = '<th class="dm-corner">Score 1–5</th>';
      state.criteria.forEach((c) => {
        thead.innerHTML +=
          '<th>' + escapeHtml(c.name) + '<br><span style="font-weight:400">w' + c.weight + '</span> ' +
          '<button type="button" class="dm-remove" data-remove-criterion="' + c.id + '" aria-label="Remove criterion">✕</button></th>';
      });
      if (state.criteria.length) thead.innerHTML += "<th>Weighted total</th>";

      tbody.innerHTML = "";
      let best = null;

      state.options.forEach((opt) => {
        let total = 0;
        let totalWeight = 0;
        const tr = document.createElement("tr");
        let rowHtml =
          '<td class="dm-option-cell">' + escapeHtml(opt.name) +
          ' <button type="button" class="dm-remove" data-remove-option="' + opt.id + '" aria-label="Remove option">✕</button></td>';

        state.criteria.forEach((c) => {
          const key = opt.id + "_" + c.id;
          const score = state.scores[key] || "";
          rowHtml +=
            '<td><input type="number" min="1" max="5" data-score-key="' + key +
            '" value="' + score + '" aria-label="Score for ' + escapeHtml(opt.name) + " on " + escapeHtml(c.name) + '"></td>';
          if (score) {
            total += Number(score) * c.weight;
            totalWeight += c.weight;
          }
        });

        if (state.criteria.length) {
          const weighted = totalWeight ? (total / totalWeight).toFixed(2) : "—";
          rowHtml += "<td><strong>" + weighted + "</strong></td>";
          if (totalWeight && (best === null || Number(weighted) > best.value)) {
            best = { id: opt.id, name: opt.name, value: Number(weighted) };
          }
        }
        tr.innerHTML = rowHtml;
        tr.dataset.optionId = opt.id;
        tbody.appendChild(tr);
      });

      Array.from(tbody.children).forEach((tr) => {
        tr.classList.toggle("dm-row-best", !!best && tr.dataset.optionId === best.id);
      });

      emptyNote.hidden = !(state.options.length === 0 || state.criteria.length === 0);
      emptyNote.textContent =
        state.options.length === 0 && state.criteria.length === 0
          ? "Add at least one option and one criterion to start scoring."
          : state.options.length === 0
          ? "Now add the options you're choosing between."
          : "Now add what matters, with a weight from 1 (barely) to 10 (critical).";

      if (best) {
        resultBox.hidden = false;
        resultValue.textContent = best.name + " (" + best.value.toFixed(2) + ")";
      } else {
        resultBox.hidden = true;
      }
    }

    document.getElementById("dm-add-option").addEventListener("click", () => {
      const input = document.getElementById("dm-option-input");
      const name = input.value.trim();
      if (!name) return;
      state.options.push({ id: uid(), name });
      input.value = "";
      save();
    });
    document.getElementById("dm-option-input").addEventListener("keydown", (e) => {
      if (e.key === "Enter") document.getElementById("dm-add-option").click();
    });

    document.getElementById("dm-add-criterion").addEventListener("click", () => {
      const nameInput = document.getElementById("dm-criterion-input");
      const weightInput = document.getElementById("dm-weight-input");
      const name = nameInput.value.trim();
      const weight = Math.min(10, Math.max(1, Number(weightInput.value) || 5));
      if (!name) return;
      state.criteria.push({ id: uid(), name, weight });
      nameInput.value = "";
      save();
    });
    document.getElementById("dm-criterion-input").addEventListener("keydown", (e) => {
      if (e.key === "Enter") document.getElementById("dm-add-criterion").click();
    });

    table.addEventListener("input", (e) => {
      const key = e.target.dataset.scoreKey;
      if (!key) return;
      const raw = e.target.value;
      if (raw === "") {
        state.scores[key] = "";
      } else {
        let val = Number(raw);
        if (isNaN(val)) { return; } // mid-typing a non-numeric char; let the input element's own validation handle it
        if (val < 1) val = 1;
        if (val > 5) val = 5;
        state.scores[key] = val;
      }
      store.set(DM_KEY, state);
      render(); // rebuilds totals; refocus below keeps typing uninterrupted
      const el = table.querySelector('[data-score-key="' + CSS.escape(key) + '"]');
      if (el) { el.focus(); const len = el.value.length; el.setSelectionRange && el.setSelectionRange(len, len); }
    });

    table.addEventListener("click", (e) => {
      const removeOpt = e.target.closest("[data-remove-option]");
      const removeCrit = e.target.closest("[data-remove-criterion]");
      if (removeOpt) {
        state.options = state.options.filter((o) => o.id !== removeOpt.dataset.removeOption);
        save();
      } else if (removeCrit) {
        state.criteria = state.criteria.filter((c) => c.id !== removeCrit.dataset.removeCriterion);
        save();
      }
    });

    document.getElementById("dm-reset").addEventListener("click", () => {
      if (!confirm("Clear the whole decision matrix?")) return;
      state = { options: [], criteria: [], scores: {} };
      save();
    });

    document.getElementById("dm-save").addEventListener("click", () => {
      if (!state.options.length) { showToast("Add at least one option first"); return; }
      const lines = state.options
        .map((opt) => {
          let total = 0, totalWeight = 0;
          state.criteria.forEach((c) => {
            const s = state.scores[opt.id + "_" + c.id];
            if (s) { total += Number(s) * c.weight; totalWeight += c.weight; }
          });
          const weighted = totalWeight ? (total / totalWeight).toFixed(2) : "unscored";
          return opt.name + ": " + weighted;
        })
        .join("; ");
      addJournalEntry("Decision Matrix", lines);
    });

    render();
  }

  /* ===================== 2. Priority Grid ===================== */

  const PG_KEY = "solvedesk_priority_grid";

  function initPriorityGrid() {
    let state = store.get(PG_KEY, { inbox: [], do: [], schedule: [], delegate: [], drop: [] });
    let selectedId = null;

    function save() {
      store.set(PG_KEY, state);
      render();
    }

    function allTasks() {
      return [].concat(state.inbox, state.do, state.schedule, state.delegate, state.drop);
    }

    function render() {
      const inbox = document.getElementById("pg-inbox");
      inbox.innerHTML = "";
      state.inbox.forEach((t) => {
        const span = document.createElement("span");
        span.className = "pg-task" + (t.id === selectedId ? " is-selected" : "");
        span.textContent = t.text;
        span.dataset.id = t.id;
        span.setAttribute("role", "button");
        span.tabIndex = 0;
        inbox.appendChild(span);
      });
      document.getElementById("pg-hint").textContent = state.inbox.length
        ? (selectedId ? "Now tap the quadrant this task belongs in." : "Tap a task above, then tap the quadrant it belongs in.")
        : "Add a task above to start sorting.";

      ["do", "schedule", "delegate", "drop"].forEach((q) => {
        const ul = document.querySelector('.pg-list[data-list="' + q + '"]');
        ul.innerHTML = "";
        state[q].forEach((t) => {
          const li = document.createElement("li");
          li.innerHTML = '<span>' + escapeHtml(t.text) + '</span><button type="button" data-remove="' + t.id + '" data-from="' + q + '" aria-label="Remove task">✕</button>';
          ul.appendChild(li);
        });
      });
    }

    document.getElementById("pg-add-task").addEventListener("click", () => {
      const input = document.getElementById("pg-task-input");
      const text = input.value.trim();
      if (!text) return;
      state.inbox.push({ id: uid(), text });
      input.value = "";
      save();
    });
    document.getElementById("pg-task-input").addEventListener("keydown", (e) => {
      if (e.key === "Enter") document.getElementById("pg-add-task").click();
    });

    document.getElementById("pg-inbox").addEventListener("click", (e) => {
      const task = e.target.closest(".pg-task");
      if (!task) return;
      selectedId = selectedId === task.dataset.id ? null : task.dataset.id;
      render();
    });

    document.querySelectorAll(".pg-quadrant").forEach((q) => {
      function assign() {
        if (!selectedId) return;
        const idx = state.inbox.findIndex((t) => t.id === selectedId);
        if (idx === -1) return;
        const [task] = state.inbox.splice(idx, 1);
        state[q.dataset.quadrant].push(task);
        selectedId = null;
        save();
      }
      q.addEventListener("click", assign);
      q.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); assign(); } });
    });

    document.querySelectorAll(".pg-list").forEach((list) => {
      list.addEventListener("click", (e) => {
        const btn = e.target.closest("button[data-remove]");
        if (!btn) return;
        const from = btn.dataset.from;
        state[from] = state[from].filter((t) => t.id !== btn.dataset.remove);
        save();
      });
    });

    document.getElementById("pg-reset").addEventListener("click", () => {
      if (!confirm("Clear the whole priority grid?")) return;
      state = { inbox: [], do: [], schedule: [], delegate: [], drop: [] };
      selectedId = null;
      save();
    });

    document.getElementById("pg-save").addEventListener("click", () => {
      const total = allTasks().length;
      if (!total) { showToast("Add and sort at least one task first"); return; }
      const summary =
        "Do first: " + state.do.length + ", Schedule: " + state.schedule.length +
        ", Delegate: " + state.delegate.length + ", Drop: " + state.drop.length +
        (state.inbox.length ? ", unsorted: " + state.inbox.length : "");
      addJournalEntry("Priority Grid", summary);
    });

    render();
  }

  /* ===================== 3. Five Whys ===================== */

  const FW_KEY = "solvedesk_five_whys";

  function initFiveWhys() {
    let state = store.get(FW_KEY, { problem: "", answers: ["", "", "", "", ""] });

    const problemInput = document.getElementById("fw-problem");
    const stepsEl = document.getElementById("fw-steps");
    const summaryBox = document.getElementById("fw-summary");
    const summaryText = document.getElementById("fw-summary-text");
    const saveBtn = document.getElementById("fw-save");

    problemInput.value = state.problem;

    function save() {
      store.set(FW_KEY, state);
      render();
    }

    function render(focusIndex) {
      stepsEl.innerHTML = "";
      if (!state.problem.trim()) {
        summaryBox.hidden = true;
        saveBtn.disabled = true;
        return;
      }
      const firstEmpty = state.answers.findIndex((a) => !a.trim());
      const visibleCount = firstEmpty === -1 ? 5 : firstEmpty + 1;

      for (let i = 0; i < visibleCount; i++) {
        const li = document.createElement("li");
        li.className = "fw-step";
        const prior = i === 0 ? state.problem : state.answers[i - 1];
        li.innerHTML =
          '<p style="margin:0 0 8px;color:var(--ink-dim);font-size:0.88rem;">Why does "' + escapeHtml(prior.slice(0, 80)) + '" happen?</p>' +
          '<textarea data-why-index="' + i + '" placeholder="Your answer, then move to the next field or tab away">' + escapeHtml(state.answers[i] || "") + "</textarea>";
        stepsEl.appendChild(li);
      }

      if (typeof focusIndex === "number") {
        const el = stepsEl.querySelector('[data-why-index="' + focusIndex + '"]');
        if (el) { el.focus(); const len = el.value.length; el.setSelectionRange && el.setSelectionRange(len, len); }
      }

      const lastAnswered = state.answers.filter((a) => a.trim()).length;
      if (lastAnswered === 5) {
        summaryBox.hidden = false;
        summaryText.textContent = state.answers[4];
        saveBtn.disabled = false;
      } else {
        summaryBox.hidden = true;
        saveBtn.disabled = true;
      }
    }

    problemInput.addEventListener("input", () => {
      const hadProblem = !!state.problem.trim();
      state.problem = problemInput.value;
      store.set(FW_KEY, state);
      // only rebuild the step list the moment a problem first appears or disappears, not on every keystroke
      if (hadProblem !== !!state.problem.trim()) render();
    });

    // Persist every keystroke without rebuilding the DOM (that would steal focus mid-type).
    stepsEl.addEventListener("input", (e) => {
      const idx = e.target.dataset.whyIndex;
      if (idx === undefined) return;
      state.answers[Number(idx)] = e.target.value;
      store.set(FW_KEY, state);
    });

    // Reveal the next "why" once this one is left with an answer in it.
    stepsEl.addEventListener("blur", (e) => {
      const idx = e.target.dataset.whyIndex;
      if (idx === undefined) return;
      const i = Number(idx);
      const isLastVisible = i === stepsEl.querySelectorAll("textarea").length - 1;
      if (isLastVisible && state.answers[i] && state.answers[i].trim() && i < 4) {
        render(i + 1);
      } else {
        render();
      }
    }, true);

    document.getElementById("fw-reset").addEventListener("click", () => {
      if (!confirm("Clear this diagnosis and start over?")) return;
      state = { problem: "", answers: ["", "", "", "", ""] };
      problemInput.value = "";
      save();
    });

    saveBtn.addEventListener("click", () => {
      addJournalEntry("Root-Cause Diagnosis", state.problem + " → root cause: " + state.answers[4]);
    });

    render();
  }

  /* ===================== 4. Goal Breaker ===================== */

  const GOAL_KEY = "solvedesk_goals";

  function initGoalBreaker() {
    let goals = store.get(GOAL_KEY, []);
    let activeId = goals[0] ? goals[0].id : null;

    const listEl = document.getElementById("goal-list");
    const editor = document.getElementById("goal-editor");
    const titleInput = document.getElementById("goal-title");
    const sInput = document.getElementById("smart-s");
    const mInput = document.getElementById("smart-m");
    const aInput = document.getElementById("smart-a");
    const rInput = document.getElementById("smart-r");
    const tInput = document.getElementById("smart-t");
    const stepsEl = document.getElementById("goal-steps");
    const progressBar = document.getElementById("goal-progress-bar");

    function save() {
      store.set(GOAL_KEY, goals);
      render();
    }

    function activeGoal() {
      return goals.find((g) => g.id === activeId);
    }

    function render() {
      listEl.innerHTML = "";
      goals.forEach((g) => {
        const pct = g.steps.length ? Math.round((g.steps.filter((s) => s.done).length / g.steps.length) * 100) : 0;
        const li = document.createElement("li");
        li.className = g.id === activeId ? "is-active" : "";
        li.dataset.id = g.id;
        li.innerHTML = '<span>' + escapeHtml(g.title || "Untitled goal") + '</span><span class="goal-pct">' + pct + "%</span>";
        listEl.appendChild(li);
      });

      const g = activeGoal();
      editor.hidden = !g;
      if (!g) return;

      titleInput.value = g.title;
      sInput.value = g.smart.s; mInput.value = g.smart.m; aInput.value = g.smart.a; rInput.value = g.smart.r; tInput.value = g.smart.t;

      stepsEl.innerHTML = "";
      g.steps.forEach((step) => {
        const row = document.createElement("div");
        row.className = "goal-step" + (step.done ? " is-done" : "");
        row.innerHTML =
          '<input type="checkbox" data-toggle-step="' + step.id + '" ' + (step.done ? "checked" : "") + ' aria-label="Mark step done">' +
          '<span>' + escapeHtml(step.text) + "</span>" +
          (step.date ? "<time>" + step.date + "</time>" : "") +
          '<button type="button" data-remove-step="' + step.id + '" aria-label="Remove step">✕</button>';
        stepsEl.appendChild(row);
      });
      const pct = g.steps.length ? Math.round((g.steps.filter((s) => s.done).length / g.steps.length) * 100) : 0;
      progressBar.style.width = pct + "%";
    }

    document.getElementById("goal-new").addEventListener("click", () => {
      const g = { id: uid(), title: "New goal", smart: { s: "", m: "", a: "", r: "", t: "" }, steps: [] };
      goals.unshift(g);
      activeId = g.id;
      save();
      titleInput.focus();
      titleInput.select();
    });

    listEl.addEventListener("click", (e) => {
      const li = e.target.closest("li[data-id]");
      if (!li) return;
      activeId = li.dataset.id;
      render();
    });

    titleInput.addEventListener("input", () => { const g = activeGoal(); if (g) { g.title = titleInput.value; store.set(GOAL_KEY, goals); render(); } });
    sInput.addEventListener("input", () => { const g = activeGoal(); if (g) { g.smart.s = sInput.value; store.set(GOAL_KEY, goals); } });
    mInput.addEventListener("input", () => { const g = activeGoal(); if (g) { g.smart.m = mInput.value; store.set(GOAL_KEY, goals); } });
    aInput.addEventListener("input", () => { const g = activeGoal(); if (g) { g.smart.a = aInput.value; store.set(GOAL_KEY, goals); } });
    rInput.addEventListener("input", () => { const g = activeGoal(); if (g) { g.smart.r = rInput.value; store.set(GOAL_KEY, goals); } });
    tInput.addEventListener("input", () => { const g = activeGoal(); if (g) { g.smart.t = tInput.value; store.set(GOAL_KEY, goals); } });

    document.getElementById("goal-add-step-btn").addEventListener("click", () => {
      const g = activeGoal();
      if (!g) return;
      const textInput = document.getElementById("goal-step-input");
      const dateInput = document.getElementById("goal-step-date");
      const text = textInput.value.trim();
      if (!text) return;
      g.steps.push({ id: uid(), text, date: dateInput.value, done: false });
      textInput.value = "";
      dateInput.value = "";
      save();
    });
    document.getElementById("goal-step-input").addEventListener("keydown", (e) => {
      if (e.key === "Enter") document.getElementById("goal-add-step-btn").click();
    });

    stepsEl.addEventListener("click", (e) => {
      const g = activeGoal();
      if (!g) return;
      const toggle = e.target.closest("[data-toggle-step]");
      const remove = e.target.closest("[data-remove-step]");
      if (toggle) {
        const step = g.steps.find((s) => s.id === toggle.dataset.toggleStep);
        if (step) step.done = toggle.checked;
        save();
      } else if (remove) {
        g.steps = g.steps.filter((s) => s.id !== remove.dataset.removeStep);
        save();
      }
    });

    document.getElementById("goal-delete").addEventListener("click", () => {
      const g = activeGoal();
      if (!g) return;
      if (!confirm('Delete the goal "' + g.title + '"?')) return;
      goals = goals.filter((x) => x.id !== g.id);
      activeId = goals[0] ? goals[0].id : null;
      save();
    });

    document.getElementById("goal-save").addEventListener("click", () => {
      const g = activeGoal();
      if (!g) return;
      const pct = g.steps.length ? Math.round((g.steps.filter((s) => s.done).length / g.steps.length) * 100) : 0;
      addJournalEntry("Goal Breaker", g.title + " — " + pct + "% complete, due " + (g.smart.t || "no date set"));
    });

    render();
  }

  /* ===================== 5. Money Solver ===================== */

  const BUDGET_KEY = "solvedesk_budget";

  function initMoneySolver() {
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".tab-btn").forEach((b) => { b.classList.remove("active"); b.setAttribute("aria-selected", "false"); });
        document.querySelectorAll(".tab-pane").forEach((p) => p.classList.remove("active"));
        btn.classList.add("active");
        btn.setAttribute("aria-selected", "true");
        document.getElementById("tab-" + btn.dataset.tab).classList.add("active");
      });
    });

    // --- Split a bill ---
    const totalInput = document.getElementById("split-total");
    const peopleInput = document.getElementById("split-people");
    const tipInput = document.getElementById("split-tip");
    const eachOut = document.getElementById("split-each");

    function computeSplit() {
      const total = Number(totalInput.value) || 0;
      const people = Math.max(1, Number(peopleInput.value) || 1);
      const tip = Number(tipInput.value) || 0;
      const withTip = total * (1 + tip / 100);
      eachOut.textContent = total ? "₹" + (withTip / people).toFixed(2) : "—";
    }
    [totalInput, peopleInput, tipInput].forEach((el) => el.addEventListener("input", computeSplit));
    computeSplit();

    // --- Budget check ---
    let budget = store.get(BUDGET_KEY, { income: "", expenses: [] });
    const incomeInput = document.getElementById("budget-income");
    const expensesEl = document.getElementById("budget-expenses");
    const leftOut = document.getElementById("budget-left");
    const rateOut = document.getElementById("budget-rate");

    incomeInput.value = budget.income;

    function saveBudget() {
      store.set(BUDGET_KEY, budget);
      renderBudget();
    }

    function renderBudget() {
      expensesEl.innerHTML = "";
      budget.expenses.forEach((exp) => {
        const row = document.createElement("div");
        row.className = "budget-row";
        row.innerHTML =
          "<span>" + escapeHtml(exp.name) + ": ₹" + Number(exp.amount).toFixed(2) + "</span>" +
          '<button type="button" data-remove-expense="' + exp.id + '" aria-label="Remove expense">✕</button>';
        expensesEl.appendChild(row);
      });
      const income = Number(budget.income) || 0;
      const spent = budget.expenses.reduce((sum, e) => sum + Number(e.amount), 0);
      const left = income - spent;
      leftOut.textContent = income ? "₹" + left.toFixed(2) : "—";
      rateOut.textContent = income ? "That's " + Math.max(0, Math.round((left / income) * 100)) + "% of income left over" : "";
    }

    incomeInput.addEventListener("input", () => { budget.income = incomeInput.value; saveBudget(); });
    document.getElementById("budget-add-expense").addEventListener("click", () => {
      const nameInput = document.getElementById("budget-expense-name");
      const amountInput = document.getElementById("budget-expense-amount");
      const name = nameInput.value.trim();
      const amount = Number(amountInput.value);
      if (!name || !amount) return;
      budget.expenses.push({ id: uid(), name, amount });
      nameInput.value = ""; amountInput.value = "";
      saveBudget();
    });
    expensesEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-remove-expense]");
      if (!btn) return;
      budget.expenses = budget.expenses.filter((x) => x.id !== btn.dataset.removeExpense);
      saveBudget();
    });

    document.getElementById("money-reset").addEventListener("click", () => {
      if (!confirm("Clear both money tools?")) return;
      totalInput.value = ""; peopleInput.value = 2; tipInput.value = 0; computeSplit();
      budget = { income: "", expenses: [] };
      incomeInput.value = "";
      saveBudget();
    });

    document.getElementById("money-save").addEventListener("click", () => {
      const activeTab = document.querySelector(".tab-btn.active").dataset.tab;
      if (activeTab === "split") {
        if (!totalInput.value) { showToast("Enter a bill total first"); return; }
        addJournalEntry("Money Solver — Split", "₹" + totalInput.value + " split " + peopleInput.value + " ways (+" + (tipInput.value || 0) + "% tip) = " + eachOut.textContent + " each");
      } else {
        if (!incomeInput.value) { showToast("Enter your income first"); return; }
        addJournalEntry("Money Solver — Budget", "Income ₹" + incomeInput.value + ", left over " + leftOut.textContent);
      }
    });

    renderBudget();
  }

  /* ===================== 6. Focus Timer ===================== */

  function initFocusTimer() {
    const workInput = document.getElementById("focus-work-min");
    const breakInput = document.getElementById("focus-break-min");
    const modeEl = document.getElementById("focus-mode");
    const timeEl = document.getElementById("focus-time");
    const cyclesEl = document.getElementById("focus-cycles");
    const startBtn = document.getElementById("focus-start");
    const pauseBtn = document.getElementById("focus-pause");
    const resetBtn = document.getElementById("focus-reset-btn");

    let mode = "Work";
    let secondsLeft = Number(workInput.value) * 60;
    let cycles = 0;
    let timerId = null;

    function render() {
      modeEl.textContent = mode;
      const m = Math.floor(secondsLeft / 60).toString().padStart(2, "0");
      const s = (secondsLeft % 60).toString().padStart(2, "0");
      timeEl.textContent = m + ":" + s;
      cyclesEl.textContent = cycles + (cycles === 1 ? " cycle" : " cycles") + " completed";
      document.title = (timerId ? m + ":" + s + " · " : "") + "SolveDesk";
    }

    function beep() {
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = 660;
        osc.connect(gain);
        gain.connect(ctx.destination);
        gain.gain.setValueAtTime(0.2, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
        osc.start();
        osc.stop(ctx.currentTime + 0.6);
      } catch (e) { /* audio unavailable; silent is fine */ }
    }

    function tick() {
      secondsLeft--;
      if (secondsLeft < 0) {
        beep();
        if (mode === "Work") { cycles++; mode = "Break"; secondsLeft = Number(breakInput.value) * 60; }
        else { mode = "Work"; secondsLeft = Number(workInput.value) * 60; }
      }
      render();
    }

    startBtn.addEventListener("click", () => {
      if (timerId) return;
      timerId = setInterval(tick, 1000);
      startBtn.disabled = true;
      pauseBtn.disabled = false;
      workInput.disabled = true;
      breakInput.disabled = true;
      render();
    });
    pauseBtn.addEventListener("click", () => {
      clearInterval(timerId);
      timerId = null;
      startBtn.disabled = false;
      pauseBtn.disabled = true;
      render();
    });
    resetBtn.addEventListener("click", () => {
      clearInterval(timerId);
      timerId = null;
      mode = "Work";
      cycles = 0;
      secondsLeft = Number(workInput.value) * 60;
      startBtn.disabled = false;
      pauseBtn.disabled = true;
      workInput.disabled = false;
      breakInput.disabled = false;
      render();
    });
    workInput.addEventListener("change", () => { if (!timerId && mode === "Work") secondsLeft = Number(workInput.value) * 60; render(); });
    breakInput.addEventListener("change", () => { if (!timerId && mode === "Break") secondsLeft = Number(breakInput.value) * 60; render(); });

    render();
  }

  /* ===================== Nav + chrome ===================== */

  function initNav() {
    const toggle = document.getElementById("navToggle");
    const toolbelt = document.getElementById("toolbelt");
    toggle.addEventListener("click", () => {
      const open = toolbelt.classList.toggle("is-open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });

    const items = document.querySelectorAll(".tb-item");
    const sections = Array.from(items).map((a) => document.querySelector(a.getAttribute("href")));

    function setActive() {
      const scrollPos = window.scrollY + 120;
      let activeIdx = 0;
      sections.forEach((sec, i) => { if (sec && sec.offsetTop <= scrollPos) activeIdx = i; });
      items.forEach((it, i) => it.classList.toggle("is-active", i === activeIdx));
    }
    window.addEventListener("scroll", setActive, { passive: true });
    setActive();
  }

  /* ===================== Boot ===================== */

  document.addEventListener("DOMContentLoaded", () => {
    initNav();
    initDecisionMatrix();
    initPriorityGrid();
    initFiveWhys();
    initGoalBreaker();
    initMoneySolver();
    initFocusTimer();
    initJournal();
  });
})();
