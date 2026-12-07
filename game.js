"use strict";

const practiceRounds = 3;
const ui = Object.fromEntries([...document.querySelectorAll("[id]")].map(el => [el.id, el]));
const defaultSettings = { players: 2, durations: [20, 30, 30, 30], keys: ["F", "J", "A", "L"] };
const storageKey = "relay-rush-settings-v1";
const validDuration = value => Number.isInteger(value) && value >= 5 && value <= 300;
function loadSettings() {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey));
    if ([1, 2, 3, 4].includes(value?.players) &&
        Array.isArray(value.durations) && value.durations.length === 4 && value.durations.every(validDuration) &&
        Array.isArray(value.keys) && value.keys.length === 4 && new Set(value.keys).size === 4 &&
        value.keys.every(key => typeof key === "string" && /^[A-Z0-9]$/.test(key))) return value;
  } catch { /* Storage may be unavailable when running offline. */ }
  return structuredClone(defaultSettings);
}
let settings = loadSettings();
let draft;
const seconds = () => settings.durations[settings.players - 1];
const slots = ["one", "two", "three", "four"].map((id, i) => {
  const firstScore = ui["score-one"].closest(".score");
  const firstPad = ui["pad-one"];
  const score = i ? firstScore.cloneNode(true) : firstScore;
  const pad = i ? firstPad.cloneNode(true) : firstPad;
  score.querySelector(".points span").id = "score-" + id;
  score.querySelector(".best").id = "best-" + id;
  score.querySelector(".score-label").lastChild.textContent = "Player " + (i + 1);
  pad.id = "pad-" + id;
  pad.querySelector("strong").id = pad.id + "-label";
  score.dataset.slot = pad.dataset.slot = i;
  if (i) {
    ui.scoreboard.append(score);
    firstPad.parentElement.append(pad);
  }
  const label = document.createElement("label");
  label.textContent = "Player " + (i + 1);
  const select = document.createElement("select");
  for (const key of "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789") select.add(new Option(key, key));
  label.append(select);
  ui.bindings.append(label);
  select.addEventListener("change", () => {
    const other = draft.keys.indexOf(select.value);
    if (other >= 0) draft.keys[other] = draft.keys[i];
    draft.keys[i] = select.value;
    renderBindings();
  });
  return { score, pad, select };
});
const pads = slots.map(slot => slot.pad);
const keys = new Map();
const ineligible = new Set();
const number = value => String(value).padStart(2, "0");

let state = "idle";
let practicing = false;
let scores = [0, 0];
let best = [];
let latest = [];
const responded = new Set();
let collectingTimes = false;
let round = 0;
let deadline = 0;
let signalAt = 0;
let clockFrame = 0;
let roundTimer = 0;
let sound = false;
let audio;
let hiddenAt = null;
let restoreRound = false;

function setStatus(phase, tag, title, detail, player = "") {
  state = phase;
  ui.court.dataset.phase = phase;
  ui.court.dataset.player = player;
  ui.round.textContent = tag;
  ui["status-title"].textContent = title;
  ui["status-detail"].textContent = detail;
}

function updateScores() {
  scores.forEach((score, player) => {
    slots[player].score.querySelector(".last").textContent = latest[player] ?? "—";
    slots[player].score.querySelector(".points span").textContent = number(score);
    slots[player].score.querySelector(".best").textContent = Number.isFinite(best[player]) ? "Best " + best[player] + " ms" : "Best —";
  });
}

function drawClock(left) {
  const shown = Math.ceil(left / 1000);
  ui.time.textContent = number(Math.floor(shown / 60)) + ":" + number(shown % 60);
  ui["time-bar"].style.transform = "scaleX(" + left / (seconds() * 1000) + ")";
}

function setPracticeMode(enabled) {
  practicing = enabled;
  ui.court.dataset.mode = enabled ? "practice" : "match";
  ui.scoreboard.hidden = enabled;
  const count = enabled ? 1 : settings.players;
  ui.court.dataset.count = count;
  ui.court.parentElement.style.setProperty("--players", count);
  keys.clear();
  slots.forEach(({score, pad}, i) => {
    const key = settings.keys[i];
    const name = enabled && i === 0 ? "Your control" : "Player " + (i + 1);
    score.hidden = pad.hidden = i >= count;
    pad.classList.remove("is-pressed", "is-out");
    pad.querySelector("kbd").textContent = key;
    pad.querySelector("strong").textContent = name;
    pad.querySelector("small").textContent = "Press " + key + " or tap here";
    pad.setAttribute("aria-label", name + " reaction, " + key);
    if (i < count) keys.set((/[A-Z]/.test(key) ? "Key" : "Digit") + key, i);
  });
  ui["match-summary"].textContent = enabled ? "Warm-up · 3 untimed rounds" :
    (count === 1 ? "Solo challenge" : count + " players") + " · " + seconds() + " seconds";
  ui["clock-label"].textContent = enabled ? "Round" : "Time left";
  ui.quit.textContent = enabled ? "Exit warm-up" : "End match";
}

function renderBindings() {
  slots.forEach(({select}, i) => {
    select.parentElement.hidden = i >= draft.players;
    select.value = draft.keys[i];
  });
}
function pointRule() {
  if (settings.players === 1) return "Each signal hit scores one point. An early press uses up the round.";
  if (settings.players === 2) return "First to react scores. Press early and your rival gets the point.";
  return "Fastest scores. Early press? Sit out. Last player standing scores.";
}
function resetScores() {
  scores = Array(settings.players).fill(0);
  best = Array(settings.players).fill(Infinity);
  latest = Array(settings.players).fill(null);
  updateScores();
}
function ready() {
  setPracticeMode(false);
  resetScores();
  drawClock(seconds() * 1000);
  setStatus("idle", "Match ready", "Wait for the light.", pointRule());
  ui.start.firstChild.nodeValue = "Start match ";
}
ui.settings.addEventListener("click", () => {
  draft = structuredClone(settings);
  ui.players.value = draft.players;
  ui.seconds.value = seconds();
  renderBindings();
  ui.setup.showModal();
});
ui.players.addEventListener("change", () => {
  if (ui.seconds.validity.valid) draft.durations[draft.players - 1] = ui.seconds.valueAsNumber;
  draft.players = Number(ui.players.value);
  ui.seconds.value = draft.durations[draft.players - 1];
  renderBindings();
});
ui["cancel-setup"].addEventListener("click", () => ui.setup.close());
ui["setup-form"].addEventListener("submit", event => {
  event.preventDefault();
  draft.durations[draft.players - 1] = ui.seconds.valueAsNumber;
  settings = draft;
  try { localStorage.setItem(storageKey, JSON.stringify(settings)); } catch { /* Session settings still apply. */ }
  ui.setup.close();
  ready();
});

function playTone(frequency, duration = 0.1) {
  if (!sound || audio?.state !== "running") return;
  const now = audio.currentTime;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0.12, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start(now);
  oscillator.stop(now + duration);
}

function clock(now) {
  const left = Math.max(0, deadline - now);
  drawClock(left);
  if (left === 0) finish();
  else clockFrame = requestAnimationFrame(clock);
}

function nextRound(restore = false) {
  collectingTimes = false;
  responded.clear();
  if (!restore) {
    ineligible.clear();
    pads.forEach(pad => pad.classList.remove("is-out"));
  }
  if (practicing && round === practiceRounds) {
    finish();
    return;
  }
  if (!practicing && performance.now() >= deadline) {
    drawClock(0);
    finish();
    return;
  }
  round += 1;
  const tag = practicing ? "Warm-up" : "Round " + number(round);
  if (practicing) {
    ui.time.textContent = round + "/" + practiceRounds;
    ui["time-bar"].style.transform = "scaleX(" + (round - 1) / practiceRounds + ")";
  }
  const instruction = practicing ? "Press " + settings.keys[0] + " or tap when you see NOW!" : "React when the center lights up.";
  setStatus("armed", tag, "Hold…", instruction);
  roundTimer = setTimeout(() => {
    if (!practicing && performance.now() >= deadline) return;
    setStatus("live", tag, "Now!", (practicing || settings.players === 1) ? "Press " + settings.keys[0] + " or tap the pad." : "First input wins the point.");
    signalAt = performance.now();
    playTone(880);
    roundTimer = setTimeout(() => {
      setStatus("point", tag, "Missed signal", practicing ? "The signal has passed." : "No point this round.");
      roundTimer = setTimeout(nextRound, 700);
    }, 1600);
  }, 1100 + Math.random() * 1900);
}

function recordTime(player, now) {
  const response = Math.max(1, Math.round(now - signalAt));
  latest[player] = response;
  best[player] = Math.min(best[player], response);
  responded.add(player);
  return response;
}

function react(player) {
  if (pads[player].hidden || ineligible.has(player)) return;
  const now = performance.now();
  if (state === "point" && collectingTimes && !responded.has(player) &&
      now < deadline && now - signalAt < 1600) {
    recordTime(player, now);
    updateScores();
    return;
  }
  if (state !== "live" && state !== "armed") return;
  if (!practicing && now >= deadline) {
    drawClock(0);
    finish();
    return;
  }
  const early = state === "armed";
  let winner = player;
  if (early && !practicing && settings.players > 1) {
    ineligible.add(player);
    pads[player].classList.add("is-out");
    if (ineligible.size < settings.players - 1) {
      ui["status-detail"].textContent = "Player " + (player + 1) + " is out this round. Wait for NOW!";
      return;
    }
    winner = scores.findIndex((_, index) => !ineligible.has(index));
  }
  clearTimeout(roundTimer);
  const response = early ? null : recordTime(player, now);
  collectingTimes = !early && !practicing && settings.players > 1;
  if (practicing) {
    if (!early) scores[0] += 1;
    setStatus("point", "Warm-up", early ? "False start" : response + " ms",
      early ? "Too soon. Wait for NOW!" : "Signal hit.", early ? "" : 0);
  } else {
    const solo = settings.players === 1;
    const soloMiss = solo && early;
    if (!soloMiss) scores[winner] += 1;
    if (solo) {
      setStatus("point", "Round " + number(round), early ? "False start" : response + " ms",
        early ? "Wait for NOW! No point this round." : "Signal hit.", soloMiss ? "" : winner);
    } else {
      setStatus("point", "Round " + number(round), early ? "False start" : "Player " + (winner + 1) + " scores",
        early ? "Point to Player " + (winner + 1) + "." : response + " ms reaction time.", winner);
    }
    updateScores();
  }
  playTone(early ? 195 : 540, 0.16);
  roundTimer = setTimeout(nextRound, 950);
}

function start(practice) {
  setPracticeMode(practice);
  resetScores();
  round = 0;
  ui.settings.disabled = true;
  ui.start.hidden = true;
  ui.quit.hidden = false;
  ui.court.focus({ preventScroll: true });
  if (!practice) {
    const now = performance.now();
    deadline = now + seconds() * 1000;
    clock(now);
  }
  nextRound();
}

function finish() {
  clearTimeout(roundTimer);
  cancelAnimationFrame(clockFrame);
  if (practicing) {
    ui["time-bar"].style.transform = "scaleX(1)";
    const detail = Number.isFinite(best[0]) ? "Best reaction time: " + best[0] + " ms." : "Try again and wait for NOW!";
    setStatus("done", "Warm-up complete", scores[0] + " of " + practiceRounds + " hit",
      detail);
  } else if (settings.players === 1) {
    const hasTime = Number.isFinite(best[0]);
    const hits = scores[0] + (scores[0] === 1 ? " hit" : " hits");
    setStatus("done", hasTime ? "Solo complete · Best time" : "Solo complete",
      hasTime ? best[0] + " ms" : "No time", hits);
  } else {
    const top = Math.max(...scores);
    const leaders = scores.flatMap((score, i) => score === top ? [i + 1] : []);
    const title = leaders.length === 1 ? "Player " + leaders[0] + " wins" : "Draw game";
    const tied = leaders.length > 1 ? "Tied for first: P" + leaders.join(", P") + ". " : "";
    setStatus("done", "Match complete", title, tied + scores.join(" – ") + " final score.");
  }
  showStartButtons();
  playTone(440, 0.25);
}

function showStartButtons() {
  ui.settings.disabled = false;
  pads.forEach(pad => pad.classList.remove("is-out"));
  ui.quit.hidden = true;
  ui.start.firstChild.nodeValue = state === "done" && !practicing ? "Play again " : "Start match ";
  ui.start.hidden = false;
  ui.start.focus({ preventScroll: true });
}

ui.start.addEventListener("click", () => start(false));
ui.practice.addEventListener("click", () => {
  ui.instructions.close();
  start(true);
});
ui.quit.addEventListener("click", () => {
  if (!practicing) {
    finish();
    return;
  }
  clearTimeout(roundTimer);
  ready();
  showStartButtons();
});

document.addEventListener("keydown", event => {
  const player = keys.get(event.code);
  if (player === undefined || pads[player].hidden || ui.instructions.open || ui.setup.open || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.repeat || pads[player].classList.contains("is-pressed")) return;
  event.preventDefault();
  pads[player].classList.add("is-pressed");
  react(player);
});
document.addEventListener("keyup", event => {
  if (keys.has(event.code)) pads[keys.get(event.code)].classList.remove("is-pressed");
});
window.addEventListener("blur", () => pads.forEach(pad => pad.classList.remove("is-pressed")));
pads.forEach((pad, player) => {
  pad.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    pad.setPointerCapture(event.pointerId);
    pad.classList.add("is-pressed");
    react(player);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    pad.addEventListener(type, () => pad.classList.remove("is-pressed"));
  }
  // Enter, Space, and accessibility activation produce an unpointed click.
  pad.addEventListener("click", event => {
    if (event.detail === 0) react(player);
  });
});

function pause() {
  if (!["armed", "live", "point"].includes(state)) return;
  hiddenAt = performance.now();
  clearTimeout(roundTimer);
  cancelAnimationFrame(clockFrame);
  restoreRound = state !== "point";
  if (restoreRound) round -= 1;
  setStatus("paused", practicing ? "Warm-up paused" : "Match paused", "Take a breath", "Play resumes when you return.");
}

function resume() {
  if (state !== "paused" || document.hidden || ui.instructions.open) return;
  if (!practicing) {
    const now = performance.now();
    deadline += now - hiddenAt;
    clock(now);
  }
  if (state !== "done") nextRound(restoreRound);
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) pause();
  else resume();
});
ui.rules.addEventListener("click", () => {
  pause();
  ui["rule-controls"].textContent = (practicing ? settings.keys.slice(0, 1) : settings.keys.slice(0, settings.players))
    .map((key, i) => "Player " + (i + 1) + ": " + key).join(" · ") + ". You can also tap your pad.";
  ui["rule-points"].textContent = practicing ? "An early press or a missed signal uses up the round." : pointRule();
  ui["rule-finish"].textContent = practicing ? "Hit as many of the three signals as you can." :
    (settings.players === 1 ? "Catch as many signals as you can in " + seconds() + " seconds." :
      "Highest score after " + seconds() + " seconds wins. Equal leaders share first place.");
  ui["warmup-entry"].hidden = state === "paused";
  ui.instructions.showModal();
});
ui['close-rules'].addEventListener('click', () => {
  ui.instructions.close();
  resume();
});
ui.instructions.addEventListener("close", resume);

ui.sound.addEventListener("click", async () => {
  if (sound) {
    sound = false;
  } else {
    try {
      audio ||= new AudioContext();
      await audio.resume();
      sound = audio.state === "running";
      playTone(540);
    } catch {
      sound = false;
    }
  }
  ui["sound-label"].textContent = sound ? "Sound on" : "Sound off";
  ui.sound.setAttribute("aria-pressed", String(sound));
});

ready();
