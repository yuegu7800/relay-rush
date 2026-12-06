"use strict";

const matchDuration = 60_000;
const practiceRounds = 3;
const ui = Object.fromEntries(
  ["court", "round", "status-title", "status-detail", "score-one", "score-two", "best-one", "best-two",
    "pad-one", "pad-one-label", "pad-two", "scoreboard", "time", "time-bar", "clock-label", "start",
    "practice", "quit", "rules", "close-rules", "instructions", "sound", "sound-label"]
    .map(id => [id, document.getElementById(id)])
);
const pads = [ui["pad-one"], ui["pad-two"]];
const scoreLabels = [ui["score-one"], ui["score-two"]];
const bestLabels = [ui["best-one"], ui["best-two"]];
const keys = new Map([["KeyF", 0], ["KeyJ", 1]]);
const number = value => String(value).padStart(2, "0");

let state = "idle";
let practicing = false;
let scores = [0, 0];
let best = [Infinity, Infinity];
let round = 0;
let deadline = 0;
let signalAt = 0;
let clockFrame = 0;
let roundTimer = 0;
let sound = false;
let audio;
let hiddenAt = null;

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
    scoreLabels[player].textContent = number(score);
    bestLabels[player].textContent = Number.isFinite(best[player]) ? "Best " + best[player] + " ms" : "Best —";
  });
}

function drawClock(left) {
  const seconds = Math.ceil(left / 1000);
  ui.time.textContent = number(Math.floor(seconds / 60)) + ":" + number(seconds % 60);
  ui["time-bar"].style.transform = "scaleX(" + left / matchDuration + ")";
}

function setPracticeMode(enabled) {
  practicing = enabled;
  ui.court.dataset.mode = enabled ? "practice" : "match";
  ui.scoreboard.hidden = enabled;
  ui["pad-two"].hidden = enabled;
  ui["pad-one-label"].textContent = enabled ? "Your control" : "Player 1";
  ui["pad-one"].setAttribute("aria-label", enabled ? "Practice reaction, F" : "Player 1 reaction, F");
  ui["clock-label"].textContent = enabled ? "Round" : "Time left";
  ui.quit.textContent = enabled ? "Exit practice" : "End match";
}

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

function nextRound() {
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
  const tag = practicing ? "Solo practice" : "Round " + number(round);
  if (practicing) {
    ui.time.textContent = round + "/" + practiceRounds;
    ui["time-bar"].style.transform = "scaleX(" + (round - 1) / practiceRounds + ")";
  }
  const instruction = practicing ? "Press F or tap the pad when you see NOW!" : "React when the center lights up.";
  setStatus("armed", tag, "Hold…", instruction);
  roundTimer = setTimeout(() => {
    if (!practicing && performance.now() >= deadline) return;
    setStatus("live", tag, "Now!", practicing ? "Press F or tap the pad." : "First input wins the point.");
    signalAt = performance.now();
    playTone(880);
    roundTimer = setTimeout(() => {
      setStatus("point", tag, "Missed signal", practicing ? "The signal has passed." : "Neither player scored.");
      roundTimer = setTimeout(nextRound, 700);
    }, 1600);
  }, 1100 + Math.random() * 1900);
}

function react(player) {
  if (state !== "live" && state !== "armed") return;
  if (practicing && player !== 0) return;
  const now = performance.now();
  if (!practicing && now >= deadline) {
    drawClock(0);
    finish();
    return;
  }
  clearTimeout(roundTimer);
  const early = state === "armed";
  const response = early ? null : Math.max(1, Math.round(now - signalAt));
  if (!early) best[player] = Math.min(best[player], response);
  if (practicing) {
    if (!early) scores[0] += 1;
    setStatus("point", "Solo practice", early ? "False start" : response + " ms",
      early ? "Too soon. Wait for NOW!" : "Signal hit.", early ? "" : 0);
  } else {
    const winner = early ? 1 - player : player;
    scores[winner] += 1;
    setStatus("point", "Round " + number(round), early ? "False start" : "Player " + (winner + 1) + " scores",
      early ? "Player " + (player + 1) + " pressed early. Point to Player " + (winner + 1) + "."
        : response + " ms reaction time.", winner);
    updateScores();
  }
  playTone(early ? 195 : 540, 0.16);
  roundTimer = setTimeout(nextRound, 950);
}

function start(practice) {
  setPracticeMode(practice);
  scores = [0, 0];
  best = [Infinity, Infinity];
  round = 0;
  updateScores();
  ui.start.hidden = true;
  ui.practice.hidden = true;
  ui.quit.hidden = false;
  ui.court.focus({ preventScroll: true });
  if (!practice) {
    const now = performance.now();
    deadline = now + matchDuration;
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
    setStatus("done", "Practice complete", scores[0] + " of " + practiceRounds + " hit",
      detail);
  } else {
    const winner = scores[0] === scores[1] ? null : Number(scores[1] > scores[0]);
    setStatus("done", "Match complete", winner === null ? "Draw game" : "Player " + (winner + 1) + " wins",
      scores[0] + " – " + scores[1] + " final score.");
  }
  showStartButtons();
  playTone(440, 0.25);
}

function showStartButtons() {
  ui.quit.hidden = true;
  ui.start.firstChild.nodeValue = state === "done" && !practicing ? "Play again " : "Start match ";
  ui.practice.textContent = state === "done" && practicing ? "Practice again" : "Solo practice";
  ui.start.hidden = false;
  ui.practice.hidden = false;
  const focus = practicing || state === "idle" ? ui.practice : ui.start;
  focus.focus({ preventScroll: true });
}

ui.start.addEventListener("click", () => start(false));
ui.practice.addEventListener("click", () => start(true));
ui.quit.addEventListener("click", () => {
  if (!practicing) {
    finish();
    return;
  }
  clearTimeout(roundTimer);
  setPracticeMode(false);
  drawClock(matchDuration);
  setStatus("idle", "Match ready", "Wait for the light.", "First to react scores. Press early and your rival gets the point.");
  showStartButtons();
});

document.addEventListener("keydown", event => {
  const player = keys.get(event.code);
  if (player === undefined || pads[player].hidden || ui.instructions.open || event.altKey || event.ctrlKey || event.metaKey) return;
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
  if (state !== "point") round -= 1;
  setStatus("paused", practicing ? "Practice paused" : "Match paused", "Take a breath", "Play resumes when you return.");
}

function resume() {
  if (state !== "paused" || document.hidden || ui.instructions.open) return;
  if (!practicing) {
    const now = performance.now();
    deadline += now - hiddenAt;
    clock(now);
  }
  nextRound();
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) pause();
  else resume();
});
ui.rules.addEventListener("click", () => {
  pause();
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


