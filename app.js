import {Arena} from "./game.js";
import {ANSWER_SALT, ITEMS, LEVELS} from "./content.js";

const app = document.querySelector("#app");
const actions = document.querySelector("#top-actions");
const notice = document.querySelector("#notice");
const STORAGE_KEY = "orb-academy-static-v1";
let arena = null;
let currentLevel = null;
let currentQuestion = null;
let currentPage = "welcome";
let terrain = null;
const isTouch = "ontouchstart" in window || navigator.maxTouchPoints > 0;

const h = (value) => String(value).replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));

function defaultState() {
  return {
    visited: false,
    displayName: "",
    viewMode: "first-person",
    balance: 0,
    score: 0,
    skin: "teal",
    inventory: ["teal"],
    levels: {},
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    return {...defaultState(), ...parsed, levels: parsed.levels || {}};
  } catch {
    return defaultState();
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

let state = loadState();

async function sha256hex(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function levelState(id) {
  if (!state.levels[id]) state.levels[id] = {answers: {}, earned: null};
  return state.levels[id];
}

function levelUnlocked(id) {
  return id === 1 || levelState(id - 1).earned !== null;
}

function levelSummaries() {
  return LEVELS.map((level, index) => {
    const id = index + 1;
    const entry = levelState(id);
    const answered = Object.keys(entry.answers).length;
    return {
      id, title: level.title, unlocked: levelUnlocked(id),
      complete: entry.earned !== null, earned: entry.earned,
      answered, total: level.questions.length,
    };
  });
}

function levelDetails(id) {
  const level = LEVELS[id - 1];
  const entry = levelState(id);
  return {
    id, title: level.title, notes: level.notes, terrain,
    questions: level.questions.map((q, index) => ({
      id: index, prompt: q.prompt, choices: q.choices,
      answered: index in entry.answers, correct: entry.answers[index],
    })),
  };
}

async function answerQuestion(id, questionIndex, choiceIndex) {
  const level = LEVELS[id - 1];
  const entry = levelState(id);
  if (!levelUnlocked(id)) throw new Error("Complete the previous level first.");
  if (questionIndex in entry.answers) throw new Error("This orb has already been answered.");
  const question = level.questions[questionIndex];
  const hash = await sha256hex(`${id}:${questionIndex}:${choiceIndex}:${ANSWER_SALT}`);
  const correct = hash === question.hash;
  entry.answers[questionIndex] = correct;
  let complete = false;
  let earned = null;
  if (Object.keys(entry.answers).length === level.questions.length) {
    complete = true;
    earned = Object.values(entry.answers).filter(Boolean).length;
    entry.earned = earned;
    state.balance += earned;
    state.score += earned;
  }
  saveState();
  return {correct, explanation: question.explanation, complete, earned};
}

function toast(message, error = false) {
  notice.innerHTML = `<div class="toast${error ? " error" : ""}">${h(message)}</div>`;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { notice.textContent = ""; }, 5000);
}

function stopArena() {
  if (arena) arena.destroy();
  arena = null;
  document.querySelector(".overlay")?.remove();
}

function setPage(page) {
  stopArena();
  currentPage = page;
}

function renderTop() {
  actions.innerHTML = state.visited
    ? `<span class="user-label">${h(state.displayName || "Explorer")}</span>`
    : '<span class="user-label">LEARN · PLAY · LEVEL UP</span>';
}

function showWelcome() {
  setPage("welcome");
  renderTop();
  app.innerHTML = `<section class="hero">
    <div><div class="eyebrow">A new way to study · C1 Green Electronics</div>
      <h1>Learn more.<br><em>Collect more.</em></h1>
      <p class="lead">Explore a 3D world, answer questions and earn orbs as you master green electronics. Your next level starts here.</p>
      <div class="features"><span class="feature"><b>01</b> READ THE NOTES</span><span class="feature"><b>02</b> COLLECT ORBS</span><span class="feature"><b>03</b> UNLOCK REWARDS</span></div>
    </div>
    <div class="card auth-card">
      <h2>Ready to start?</h2>
      <p class="muted small">No account needed. Your progress is saved on this device only.</p>
      <form id="welcome-form">
        <label for="display-name">What should we call you? (optional)</label>
        <input id="display-name" name="display_name" maxlength="32" placeholder="Explorer">
        <button class="btn full" type="submit">Start learning →</button>
      </form>
    </div></section>`;
}

async function showHub() {
  setPage("hub");
  renderTop();
  const levels = levelSummaries();
  const completed = levels.filter((level) => level.complete).length;
  app.innerHTML = `<section class="page">
    <div class="page-head"><div><div class="eyebrow">Your learning journey</div><h2>Ready, ${h(state.displayName || "Explorer")}?</h2>
      <p class="muted">Study the notes, explore each arena, and collect what you know.</p></div>
      <div class="stats"><div class="stat"><strong>${state.balance}</strong><span>Orbs available</span></div><div class="stat"><strong>${state.score}</strong><span>Orbs earned</span></div><div class="stat"><strong>${completed}/${levels.length}</strong><span>Levels complete</span></div></div></div>
    <div class="section-header"><h2>Learning levels</h2><div class="row"><button class="btn secondary" data-action="settings">Settings</button><button class="btn secondary" data-action="shop">Visit shop ↗</button></div></div>
    <div class="grid">${levels.map((level) => `<article class="level-card${level.unlocked ? "" : " locked"}">
      <div class="card-top"><span class="level-number">LEVEL ${String(level.id).padStart(2, "0")}</span><span class="tag${level.complete ? " done" : ""}">${level.complete ? "COMPLETE" : level.unlocked ? "UNLOCKED" : "LOCKED"}</span></div>
      <h3>${h(level.title)}</h3><span class="muted small">${level.answered} / ${level.total} orbs answered${level.complete ? ` · ${level.earned} earned` : ""}</span>
      <progress value="${level.answered}" max="${level.total}" aria-label="Level progress"></progress>
      <button class="btn ${level.complete ? "secondary" : ""}" data-action="level" data-id="${level.id}" ${level.unlocked ? "" : "disabled"}>${level.complete ? "Review notes" : level.answered ? "Continue level →" : "Read notes →"}</button>
    </article>`).join("")}</div>
  </section>`;
}

function showNotes(id) {
  setPage("notes");
  currentLevel = levelDetails(id);
  const answered = currentLevel.questions.filter((q) => q.answered).length;
  const completed = answered === currentLevel.questions.length;
  app.innerHTML = `<section class="page notes">
    <button class="btn ghost" data-action="hub">← All levels</button>
    <div class="section-header"><span class="eyebrow">Level ${currentLevel.id} · Read before playing</span><span class="tag">${answered} / ${currentLevel.questions.length} ANSWERED</span></div>
    <h2>${h(currentLevel.title)}</h2><p class="muted">Learn these ideas before stepping into the arena.</p>
    <div class="card"><h3>Your field notes</h3><div class="notes-list">${currentLevel.notes.map((note) => `<div class="note"><p>${h(note)}</p></div>`).join("")}</div>
      <p class="controls"><strong>How to play:</strong> ${isTouch
        ? "Use the on-screen joystick to move, drag anywhere to look around, and use the Jump, Crouch and E buttons. Jump between the colorful platforms to reach higher orbs."
        : "Move with WASD or arrow keys and move your mouse to look around. If your browser blocks mouse capture, hold the left mouse button and drag inside the arena to look. Press Space to jump between the colorful platforms to reach higher orbs. Hold Ctrl to crouch and move more slowly. Press Esc to pause."} Get close at the orb's ground height, then ${isTouch ? "tap E" : "press E"} to answer. Correct orbs are awarded only when you finish the whole level.</p>
      <div class="row"><button class="btn" data-action="study" ${completed ? "disabled" : ""}>${completed ? "Level completed" : answered ? "Resume arena →" : "Enter arena →"}</button><span class="muted small">${completed ? "Your results have already been saved." : "Your progress is saved as you go."}</span></div>
    </div></section>`;
}

function gameShell(title, subtitle) {
  app.innerHTML = `<section class="game-shell"><div class="hud"><div class="hud-top"><div class="hud-box"><strong>${h(title)}</strong><br><span id="game-status">${h(subtitle)}</span></div>
    <div class="game-buttons"><button class="btn secondary" data-action="pause">Pause / leave</button></div></div>
    <div class="crosshair">+</div><div class="hud-bottom"><div class="hud-box">${isTouch ? "Joystick to move · drag to look" : "WASD / arrows to move · mouse to look (drag if needed)"}<br><span id="game-extra"></span></div><div id="nearby" class="prompt" hidden>Press E to collect</div></div></div></section>`;
}

function overlay(title, text, buttons) {
  document.querySelector(".overlay")?.remove();
  const el = document.createElement("section");
  el.className = "overlay";
  el.innerHTML = `<div class="dialog" role="dialog" aria-modal="true"><div class="eyebrow">Orb Academy</div><h2>${h(title)}</h2><p class="muted">${h(text)}</p>${buttons}</div>`;
  document.body.append(el);
  el.querySelector("button")?.focus();
}

function showPause() {
  if (!arena) return;
  arena.pause();
  overlay("Paused", "Your answered orbs are saved. They will be awarded only when this level is complete.",
  '<div class="row"><button class="btn" data-action="resume">Resume game</button><button class="btn secondary" data-action="settings">Settings</button><button class="btn secondary" data-action="hub">Leave to hub</button></div>');
}

function closeSettings() {
  if (arena) showPause(); else document.querySelector(".overlay")?.remove();
}

function showSettings() {
  if (arena) arena.pause();
  overlay("Settings", "Choose your camera view. Saved on this device only.",
    `<form id="settings-form"><fieldset><legend>Camera view</legend>
      <label class="view-choice"><input type="radio" name="view_mode" value="first-person" ${state.viewMode === "first-person" ? "checked" : ""} required> First-person (through your eyes)</label>
      <label class="view-choice"><input type="radio" name="view_mode" value="third-person" ${state.viewMode === "third-person" ? "checked" : ""}> Third-person (behind your avatar)</label>
      </fieldset><div class="row"><button class="btn" type="submit">Save settings</button><button class="btn secondary" type="button" data-action="settings-back">Cancel</button></div>
      <p class="tiny muted" style="margin-top:18px">Studying on a shared or school computer? <button class="btn ghost" type="button" data-action="reset-progress">Reset my progress</button></p></form>`);
}

function showResetConfirm() {
  overlay("Reset progress?", "This clears every level's answers, orbs and shop items saved on this device. This cannot be undone.",
    '<div class="row"><button class="btn secondary" data-action="reset-confirm">Yes, reset everything</button><button class="btn" data-action="settings">Cancel</button></div>');
}

function startArena() {
  setPage("study");
  gameShell(`LEVEL ${currentLevel.id} · ${currentLevel.title}`, "Find the glowing orbs.");
  document.querySelector("#game-extra").textContent = isTouch
    ? "Jump / Crouch / E buttons · drag to look"
    : "Space: jump · Hold Ctrl: crouch · E: collect";
  try {
    arena = new Arena(document.querySelector(".game-shell"), {
      level: currentLevel.id,
      viewMode: state.viewMode,
      skinColor: ITEMS[state.skin].color,
      questions: currentLevel.questions,
      terrain: currentLevel.terrain,
      onOrb: showQuestion,
      onNearby: (near) => { const el = document.querySelector("#nearby"); if (el) el.hidden = !near; },
      onPause: showPause,
      onPointerUnavailable: () => toast("Mouse capture is blocked. Hold the left mouse button and drag inside the arena to look around.", true),
    });
  } catch (error) {
    toast(`Could not start the 3D arena: ${error.message}`, true);
    showHub();
    return;
  }
  overlay("Ready to collect?",
    "Your orbs are yours alone. Move your mouse to look around, and jump between the colorful platforms to higher orbs. Get close at the same height, then press E. Your progress is saved after every answer.",
    '<div class="row"><button class="btn" data-action="resume">Start playing</button><button class="btn secondary" data-action="hub">Back to hub</button></div>');
}

function showQuestion(question) {
  currentQuestion = question;
  overlay("Orb question", question.prompt,
    `<div class="answers">${question.choices.map((choice, index) => `<button class="answer" data-action="answer" data-id="${index}">${h(choice)}</button>`).join("")}</div>
     <p class="tiny muted">One answer per orb. Correct orbs are awarded when this level is complete.</p>`);
}

async function submitAnswer(choice) {
  const buttons = document.querySelectorAll(".overlay button");
  buttons.forEach((button) => { button.disabled = true; });
  try {
    const result = await answerQuestion(currentLevel.id, currentQuestion.id, choice);
    arena.removeOrb(currentQuestion.id);
    const status = document.querySelector("#game-status");
    if (status) status.textContent = `${arena.orbs.length} orb${arena.orbs.length === 1 ? "" : "s"} remaining`;
    overlay(result.correct ? "Correct!" : "Not quite", result.explanation + (result.complete
      ? ` Level complete! You earned ${result.earned} orb${result.earned === 1 ? "" : "s"}.`
      : result.correct ? " This orb is pending until the level is complete." : " This orb was not earned."),
      result.complete ? '<button class="btn" data-action="hub">Continue to levels →</button>'
        : '<button class="btn" data-action="resume">Continue exploring →</button>');
  } catch (error) {
    buttons.forEach((button) => { button.disabled = false; });
    toast(error.message, true);
  }
}

function showShop() {
  setPage("shop");
  const items = Object.entries(ITEMS).map(([id, item]) => ({id, ...item, owned: state.inventory.includes(id)}));
  app.innerHTML = `<section class="page"><div class="page-head"><div><button class="btn ghost" data-action="hub">← Back to levels</button>
    <div class="eyebrow section-header">Skins</div><h2>Orb shop</h2><p class="muted">Your equipped suit color shows the next time you enter an arena.</p></div>
    <div class="stat"><strong>${state.balance}</strong><span>Orbs available</span></div></div>
    <div class="grid">${items.map((item) => {
      const equipped = item.id === state.skin;
      return `<article class="item-card"><div class="card-top"><span class="level-number">SKIN</span><span class="tag">${item.price} ORBS</span></div>
        <h3>${h(item.name)}</h3><p class="muted small">A suit color for your collection.</p>
        <button class="btn ${state.balance < item.price && !item.owned ? "secondary" : ""}" data-action="${item.owned ? "equip" : "buy"}" data-id="${h(item.id)}" ${equipped || (!item.owned && state.balance < item.price) ? "disabled" : ""}>${equipped ? "Equipped" : item.owned ? "Equip" : `Buy for ${item.price} orbs`}</button></article>`;
    }).join("")}</div></section>`;
}

function buyItem(id) {
  const item = ITEMS[id];
  if (!item) throw new Error("Item not found.");
  if (state.inventory.includes(id)) throw new Error("You already own this item.");
  if (state.balance < item.price) throw new Error("Not enough orbs.");
  state.balance -= item.price;
  state.inventory.push(id);
  saveState();
}

function equipItem(id) {
  if (!state.inventory.includes(id)) throw new Error("You do not own this item.");
  state.skin = id;
  saveState();
}

function showError(error) {
  toast(error.message || "Something went wrong.", true);
}

document.addEventListener("submit", async (event) => {
  if (event.target.id === "welcome-form") {
    event.preventDefault();
    state.displayName = new FormData(event.target).get("display_name").trim();
    state.visited = true;
    saveState();
    await showHub();
    return;
  }
  if (event.target.id === "settings-form") {
    event.preventDefault();
    const form = event.target;
    state.viewMode = new FormData(form).get("view_mode");
    saveState();
    arena?.setViewMode(state.viewMode);
    closeSettings();
    toast("Settings saved.");
    return;
  }
});

document.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button || button.disabled) return;
  try {
    switch (button.dataset.action) {
      case "hub": await showHub(); break;
      case "level": showNotes(Number(button.dataset.id)); break;
      case "study": startArena(); break;
      case "pause": showPause(); break;
      case "settings": showSettings(); break;
      case "settings-back": closeSettings(); break;
      case "reset-progress": showResetConfirm(); break;
      case "reset-confirm":
        state = defaultState();
        state.visited = true;
        saveState();
        document.querySelector(".overlay")?.remove();
        toast("Progress reset.");
        await showHub();
        break;
      case "resume": document.querySelector(".overlay")?.remove(); arena?.resume(); break;
      case "answer": await submitAnswer(Number(button.dataset.id)); break;
      case "shop": showShop(); break;
      case "buy": buyItem(button.dataset.id); toast("Purchase complete."); showShop(); break;
      case "equip": equipItem(button.dataset.id); toast("Equipped."); showShop(); break;
    }
  } catch (error) { showError(error); }
});

async function start() {
  const terrainResponse = await fetch("./terrain.json");
  terrain = await terrainResponse.json();
  if (state.visited) await showHub(); else showWelcome();
}

start().catch(showError);
