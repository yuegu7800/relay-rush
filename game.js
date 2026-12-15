"use strict";

const practiceRounds = 3;
const ui = Object.fromEntries([...document.querySelectorAll("[id]")].map(el => [el.id, el]));
const modes = [...ui.modes.children];
const defaultSettings = { mode: "classic", players: 2, durations: [20, 30, 30, 30], keys: ["F", "J", "A", "L"] };
const storageKey = "relay-rush-settings-v1";
const validDuration = value => Number.isInteger(value) && value >= 5 && value <= 300;
function loadSettings() {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey));
    if ([1, 2, 3, 4].includes(value?.players) &&
        Array.isArray(value.durations) && value.durations.length === 4 && value.durations.every(validDuration) &&
        Array.isArray(value.keys) && value.keys.length === 4 && new Set(value.keys).size === 4 &&
        value.keys.every(key => typeof key === "string" && /^[A-Z0-9]$/.test(key))) {
      if (!modes.some(button => button.dataset.mode === value.mode)) value.mode = "classic";
      if (value.mode === "relay" && value.players === 1) value.players = 2;
      return value;
    }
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
  return { score, pad, select, label };
});
const pads = slots.map(slot => slot.pad);
const keys = new Map();
const number = value => String(value).padStart(2, "0");
const preferredLanguage = readLocal("relay-language");
let zh = (typeof preferredLanguage === "string" ? preferredLanguage : navigator.language).startsWith("zh");
const t = (en, cn) => zh ? cn : en;
const nameOf = i => t("Player ", "玩家 ") + (i + 1);
const modeName = () => modes.find(button => button.dataset.mode === settings.mode).textContent;
let state = "idle";
let practicing = false;
let players = [];
let round = 0;
let deadline = 0;
let signalAt = 0;
let windowMs = 1600;
let clockFrame = 0;
let roundTimer = 0;
let sound = false;
let audio;
let hiddenAt = 0;
let restoreRound = false;
let lap = [];
let laps = [];
let active = [];
let results;
const mode = () => practicing ? "classic" : settings.mode;
const tag = () => practicing ? t("Warm-up", "热身") : t("Round ", "第 ") + number(round) + t("", " 轮");
const timeText = ms => Number.isFinite(ms) ? ms + " ms" : "—";

function translate() {
  document.documentElement.lang = zh ? "zh-CN" : "en";
  for (const el of document.querySelectorAll("[data-zh]")) {
    el.dataset.en ??= el.textContent;
    el.textContent = t(el.dataset.en, el.dataset.zh);
  }
  ui.language.textContent = t("中文", "EN");
  ui.settings.title = t("Match settings", "比赛设置");
  ui.settings.setAttribute("aria-label", ui.settings.title);
  ui.rules.setAttribute("aria-label", t("How to play", "玩法说明"));
  ui.modes.setAttribute("aria-label", t("Game mode", "游戏模式"));
  ui.court.setAttribute("aria-label", t("Match arena", "比赛区"));
  ui.scoreboard.setAttribute("aria-label", t("Reactions and scores", "反应与得分"));
  ui["sound-label"].textContent = sound ? t("Sound on", "声音开") : t("Sound off", "声音关");
  ui.sound.setAttribute("aria-label", ui["sound-label"].textContent);
  slots.forEach(({ score, label }, i) => {
    label.firstChild.textContent = nameOf(i);
    score.querySelector(".score-label").lastChild.textContent = nameOf(i);
    score.querySelector(".points").firstChild.textContent = t("Score ", "得分 ");
  });
}

function setStatus(phase, tag, title, detail, player = "") {
  state = phase;
  ui.court.dataset.phase = phase;
  ui.court.dataset.player = player;
  ui.round.textContent = tag;
  ui["status-title"].textContent = title;
  ui["status-detail"].textContent = detail;
}

function updateScores() {
  players.forEach((p, i) => {
    const { score, pad } = slots[i];
    const waiting = state === "live" && active.includes(i);
    const show = p.current ?? (waiting ? null : p.previous);
    const flags = {
      early: t("Early", "抢跑"), miss: t("Miss", "漏按"), pass: t("Free", "获赠"),
      out: t("Out", "出局")
    };
    score.querySelector(".last").textContent = flags[show] ?? show ?? "—";
    score.querySelector(".reaction small").hidden = typeof show === "string";
    score.classList.toggle("scored", typeof p.current === "number");
    score.classList.toggle("flag", typeof show === "string");
    score.querySelector(".points span").textContent = number(p.points);
    score.querySelector(".best").textContent = mode() === "survival"
      ? t("Lives ", "生命 ") + p.lives + "/3" : t("Best ", "最快 ") + timeText(p.best);
    pad.classList.toggle("is-out", !p.lives || p.current === "early");
    pad.classList.toggle("turn", mode() === "relay" && active.includes(i) && ["armed", "live"].includes(state));
  });
}

function drawClock(left) {
  const shown = Math.ceil(left / 1000);
  ui.time.textContent = number(Math.floor(shown / 60)) + ":" + number(shown % 60);
  ui["time-bar"].style.transform = "scaleX(" + left / (seconds() * 1000) + ")";
}

function setPracticeMode(enabled) {
  practicing = enabled;
  ui.court.dataset.mode = enabled ? "practice" : settings.mode;
  ui.scoreboard.hidden = enabled;
  const count = enabled ? 1 : settings.players;
  ui.court.dataset.count = count;
  ui.court.parentElement.style.setProperty("--players", count);
  keys.clear();
  slots.forEach(({score, pad}, i) => {
    const key = settings.keys[i];
    const name = enabled && i === 0 ? t("Your control", "热身") : nameOf(i);
    score.hidden = pad.hidden = i >= count;
    pad.classList.remove("is-pressed", "is-out");
    pad.querySelector("kbd").textContent = key;
    pad.querySelector("strong").textContent = name;
    pad.querySelector("small").textContent = t("Press " + key + " or tap here", "按 " + key + " 或点这里");
    pad.setAttribute("aria-label", name + " · " + key);
    if (i < count) keys.set((/[A-Z]/.test(key) ? "Key" : "Digit") + key, i);
  });
  ui["match-summary"].textContent = enabled ? t("Warm-up · 3 rounds", "三轮热身") :
    (count === 1 ? t("Solo challenge", "单人挑战") : count + t(" players", " 人")) + " · " + seconds() + t(" seconds", " 秒");
  ui["clock-label"].textContent = enabled ? t("Round", "轮次") : t("Time left", "剩余时间");
  ui.quit.textContent = enabled ? t("Exit warm-up", "退出热身") : t("End match", "结束比赛");
  for (const button of modes) button.setAttribute("aria-pressed", String(!enabled && button.dataset.mode === settings.mode));
}

function renderBindings() {
  slots.forEach(({select}, i) => {
    select.parentElement.hidden = i >= draft.players;
    select.value = draft.keys[i];
  });
}
function pointRule() {
  if (practicing) return t("Early presses and misses use a round.", "抢跑或漏按都会消耗一轮。");
  if (mode() === "feint") return t("Ignore red STOP. Only green NOW! counts.", "红灯别按，只在绿灯亮起时按。");
  if (mode() === "survival") return t("3 lives. Hit every signal as the window shrinks.", "每人 3 条命，反应时间逐轮缩短。");
  if (mode() === "relay") return t("Take turns from P1. One green light per runner.", "从玩家 1 开始依次接棒，每次绿灯只按一次。");
  if (settings.players === 1) return t("Hit green. An early press costs the round.", "绿灯按键，抢跑会失去本轮机会。");
  return t("Fastest scores. Press early and sit out this round.", "最快者得分，抢跑者本轮出局。");
}

function finishRule() {
  if (practicing) return t("Catch as many of the three signals as you can.", "试试三次信号能命中几次。");
  if (mode() === "relay") return t("Only the highlighted player can pass. A miss or early press restarts the lap. Lowest combined reaction time wins.",
    "只有高亮玩家能接棒。漏按或抢跑从第一棒重来，整圈反应总用时越短越好。");
  if (mode() === "survival") return t("Every valid hit scores. Early or missed signals cost one life. Most lives wins, then most hits.",
    "每次命中得一分，抢跑或漏按扣一条命。先比剩余生命，再比命中次数。");
  if (settings.players === 1) return t("Try to beat your fastest reaction.", "挑战你的最快反应纪录。");
  return t("Last eligible player gets the point. The highest score wins. Ties share first place.",
    "仅剩一人时该玩家直接得分。总分最高者获胜，同分并列。");
}

function resetScores() {
  players = Array.from({ length: practicing ? 1 : settings.players }, () => ({
    points: 0, lives: 3, best: Infinity, log: [], current: null, previous: null
  }));
  laps = [];
  lap = [];
  active = [];
  results = null;
  ui.court.classList.remove("record");
  updateScores();
}

function ready() {
  setPracticeMode(false);
  resetScores();
  drawClock(seconds() * 1000);
  setStatus("idle", modeName(), t("Wait for the light.", "等待绿灯"), pointRule());
  showStartButtons();
}

function saveSettings() {
  writeLocal(storageKey, settings);
  ready();
}
for (const button of modes) {
  button.addEventListener("click", () => {
    settings.mode = button.dataset.mode;
    if (settings.mode === "relay" && settings.players === 1) settings.players = 2;
    saveSettings();
  });
}
ui.language.addEventListener("click", () => {
  zh = !zh;
  writeLocal("relay-language", zh ? "zh" : "en");
  translate();
  if (state === "done") {
    setPracticeMode(practicing);
    updateScores();
    showOutcome();
  } else ready();
});

ui.settings.addEventListener("click", () => {
  draft = structuredClone(settings);
  ui.players.options[0].disabled = draft.mode === "relay";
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
  ui.setup.close();
  saveSettings();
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

function remaining() {
  return active.filter(i => players[i].current === null);
}

function nextRound(restore = false) {
  if ((practicing && round === practiceRounds) || (!practicing && performance.now() >= deadline) ||
      players.every(p => p.lives === 0)) {
    finish();
    return;
  }
  if (!restore) {
    round += 1;
    for (const p of players) {
      p.previous = p.lives ? p.current ?? p.previous : "out";
      p.current = null;
    }
    active = mode() === "relay" ? [lap.length] : players.flatMap((p, i) => p.lives ? [i] : []);
  }
  if (practicing) {
    ui.time.textContent = round + "/" + practiceRounds;
    ui["time-bar"].style.transform = "scaleX(" + (round - 1) / practiceRounds + ")";
  }
  windowMs = mode() === "survival" ? Math.max(350, 1300 - 90 * (round - 1)) : 1600;
  let detail = t("React when the center lights up.", "绿灯亮起时按下按键。");
  if (mode() === "feint") detail = pointRule();
  if (mode() === "survival") detail = t("React within ", "反应时限 ") + timeText(windowMs);
  if (mode() === "relay") detail = nameOf(lap.length) + " · " + settings.keys[lap.length];
  const title = mode() === "relay" ? t("Leg ", "第 ") + (lap.length + 1) + t("", " 棒") : t("Hold…", "准备…");
  setStatus("armed", tag(), title, detail);
  updateScores();
  const delay = 1100 + Math.random() * 1900;
  if (mode() === "feint" && Math.random() < 0.55) {
    roundTimer = setTimeout(() => {
      setStatus("decoy", tag(), t("Stop!", "别按！"), t("Wait for green.", "等绿灯。"));
      playTone(170);
      roundTimer = setTimeout(lightUp, 550 + Math.random() * 1050);
    }, delay);
  } else {
    roundTimer = setTimeout(lightUp, delay);
  }
}

function lightUp() {
  if (!practicing && performance.now() >= deadline) return finish();
  let detail = t("First input wins the point.", "最快者得分。");
  if (mode() === "survival") detail = timeText(windowMs);
  else if (players.length === 1 || mode() === "relay") {
    const key = settings.keys[active[0]];
    detail = nameOf(active[0]) + " · " + t("Press ", "按 ") + key;
  }
  setStatus("live", tag(), t("Now!", "按！"), detail);
  updateScores();
  signalAt = performance.now();
  playTone(880);
  roundTimer = setTimeout(expireSignal, windowMs);
}

function record(i, outcome) {
  const p = players[i];
  p.current = outcome;
  p.log.push(outcome);
  if (typeof outcome === "number") {
    p.best = Math.min(p.best, outcome);
  } else if (mode() === "survival") {
    p.lives -= 1;
  }
}

function markMisses() {
  for (const i of remaining()) record(i, "miss");
  updateScores();
}

function intermission(title, detail, winner = "", delay = 950) {
  clearTimeout(roundTimer);
  setStatus("point", tag(), title, detail, winner);
  updateScores();
  roundTimer = setTimeout(() => {
    if (mode() !== "relay") markMisses();
    nextRound();
  }, delay);
}

function expireSignal() {
  markMisses();
  if (mode() === "relay") lap = [];
  const hit = players.some(p => typeof p.current === "number");
  intermission(hit ? t("Time up", "本轮结束") : t("Missed signal", "错过信号"),
    mode() === "survival" ? t("Misses cost one life.", "漏按扣一条命。") : t("No point this round.", "本轮未得分。"), "", 700);
}

function falseStart(i) {
  record(i, "early");
  updateScores();
  playTone(195, 0.16);
  const left = remaining();
  let detail = t("Wait for NOW!", "等绿灯再按。");
  let winner = "";
  if (mode() === "relay") {
    lap = [];
    detail = t("Restart from P1.", "从第一棒重来。");
  } else if (left.length === 1 && mode() !== "survival") {
    winner = left[0];
    players[winner].points += 1;
    players[winner].current = "pass";
    detail = t("Point to ", "得分者为 ") + nameOf(winner) + ".";
  } else if (left.length) {
    ui["status-detail"].textContent = nameOf(i) + t(" pressed early. Wait for green.", " 抢跑，其他人等绿灯。");
    return;
  }
  intermission(t("False start", "抢跑"), detail, winner);
}

function react(i) {
  if (!active.includes(i) || players[i].current !== null) return;
  const now = performance.now();
  if (!practicing && now >= deadline) return;
  if (state === "armed" || state === "decoy") {
    falseStart(i);
    return;
  }
  if (state !== "live" && state !== "point") return;
  if (now - signalAt >= windowMs) return;
  const ms = Math.max(1, Math.round(now - signalAt));
  record(i, ms);
  if (state === "point") {
    updateScores();
    return;
  }
  players[i].points += 1;
  updateScores();
  playTone(540 + 70 * i, 0.15);
  if (mode() === "relay") {
    lap.push(ms);
    if (lap.length === players.length) {
      const total = lap.reduce((sum, time) => sum + time, 0);
      laps.push(total);
      lap = [];
      intermission(timeText(total), t("Lap complete", "完成一圈"), i);
    } else intermission(timeText(ms), t("Next up · ", "下一棒 · ") + nameOf(lap.length), i);
  } else if (mode() === "survival" && remaining().length) {
    ui["status-detail"].textContent = t("Still waiting · ", "等待按键 · ") + remaining().map(j => "P" + (j + 1)).join(" ");
  } else if (players.length === 1 || mode() === "survival") {
    intermission(timeText(ms), t("Signal hit.", "命中！"), i);
  } else {
    intermission(nameOf(i) + t(" scores", " 得分"), timeText(ms), i);
  }
}

function lockControls(locked) {
  for (const button of [ui.settings, ui.board, ui.language, ...modes]) button.disabled = locked;
  ui.start.hidden = locked;
  ui.quit.hidden = !locked;
  ui.stats.hidden = locked || !results;
}

function start(practice) {
  setPracticeMode(practice);
  resetScores();
  round = 0;
  lockControls(true);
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
  if (state === "point" && mode() !== "relay") markMisses();
  active = [];
  updateScores();
  if (practicing) ui["time-bar"].style.transform = "scaleX(1)";
  else {
    if (performance.now() >= deadline) drawClock(0);
    results = summarize();
  }
  showOutcome();
  playTone(440, 0.25);
  if (results?.personalRecord) {
    ui.court.classList.add("record");
    setTimeout(() => playTone(660, 0.25), 110);
    setTimeout(() => playTone(880, 0.32), 230);
  }
}

function showOutcome() {
  const first = players[0];
  if (practicing) {
    const detail = Number.isFinite(first.best) ? t("Best reaction time: ", "最快反应 ") + timeText(first.best) + "." : t("Wait for NOW!", "等绿灯再按。");
    setStatus("done", t("Warm-up complete", "热身完成"), first.points + t(" of 3 hit", " / 3 命中"), detail);
  } else if (mode() === "relay") {
    setStatus("done", t("Team relay · Best lap", "团队接力 · 最快一圈"),
      laps.length ? timeText(Math.min(...laps)) : t("No lap", "未完成"),
      laps.length + t(laps.length === 1 ? " lap" : " laps", " 圈"));
  } else if (players.length === 1) {
    const label = results.personalRecord ? t("New personal best", "刷新个人纪录") : t("Solo complete · Best time", "单人挑战 · 最快反应");
    setStatus("done", label, Number.isFinite(first.best) ? timeText(first.best) : t("No time", "暂无成绩"),
      first.points + t(first.points === 1 ? " hit" : " hits", " 次命中"));
  } else {
    const top = results.rows.filter(row => row.rank === 1);
    const title = top.length === 1 ? nameOf(top[0].i) + t(" wins", " 获胜") : t("Draw game", "并列第一");
    const tied = top.length > 1 ? top.map(row => "P" + (row.i + 1)).join(", ") + " · " : "";
    const detail = mode() === "survival" ? t("Lives ", "剩余生命 ") + players.map(p => p.lives).join(" / ") : players.map(p => p.points).join(" – ");
    setStatus("done", t("Match complete", "比赛结束"), title, tied + detail);
  }
  showStartButtons();
}

function showStartButtons() {
  lockControls(false);
  pads.forEach(pad => pad.classList.remove("is-out", "turn"));
  ui.start.firstChild.nodeValue = results ? t("Play again ", "再来一局 ") : t("Start match ", "开始比赛 ");
  if (state === "done") ui.start.focus({preventScroll: true});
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
});

document.addEventListener("keydown", event => {
  const player = keys.get(event.code);
  if (player === undefined || pads[player].hidden || document.querySelector("dialog[open]") || event.altKey || event.ctrlKey || event.metaKey) return;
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
  if (!["armed", "decoy", "live", "point"].includes(state)) return;
  hiddenAt = performance.now();
  clearTimeout(roundTimer);
  cancelAnimationFrame(clockFrame);
  restoreRound = state !== "point";
  if (!restoreRound && mode() !== "relay") markMisses();
  setStatus("paused", practicing ? t("Warm-up paused", "热身暂停") : t("Match paused", "比赛暂停"),
    t("Take a breath", "稍事休息"), t("Play resumes when you return.", "返回后继续。"));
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
  ui["rule-controls"].textContent = players.map((_, i) => nameOf(i) + " · " + settings.keys[i]).join("    ");
  ui["rule-points"].textContent = pointRule();
  ui["rule-finish"].textContent = finishRule();
  ui["warmup-entry"].hidden = state === "paused";
  ui.instructions.showModal();
});
ui["close-rules"].addEventListener("click", () => {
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
  ui["sound-label"].textContent = sound ? t("Sound on", "声音开") : t("Sound off", "声音关");
  ui.sound.setAttribute("aria-label", ui["sound-label"].textContent);
  ui.sound.setAttribute("aria-pressed", String(sound));
});

translate();
initResults();
ready();
