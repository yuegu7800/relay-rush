"use strict";

const localFallback = new Map();
function readLocal(key) {
  if (localFallback.has(key)) return localFallback.get(key);
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function writeLocal(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    localFallback.delete(key);
  } catch {
    localFallback.set(key, value);
  }
}

function compareRows(a, b) {
  if (mode() === "survival" && a.lives !== b.lives) return b.lives - a.lives;
  return b.points - a.points;
}

function summarize() {
  const rows = players.map((p, i) => {
    const hits = p.log.filter(Number.isFinite);
    return {
      i, points: p.points, lives: p.lives, best: p.best,
      early: p.log.filter(v => v === "early").length,
      misses: p.log.filter(v => v === "miss").length,
      average: hits.length ? Math.round(hits.reduce((a, b) => a + b, 0) / hits.length) : null,
      accuracy: p.log.length ? Math.round(100 * hits.length / p.log.length) + "%" : "—"
    };
  });
  if (mode() !== "relay") rows.sort(compareRows);
  rows.forEach((row, i) => {
    row.rank = i && compareRows(row, rows[i - 1]) === 0 ? rows[i - 1].rank : i + 1;
  });
  const summary = { rows, entered: new Set(), day: today() };
  if (players.length === 1) {
    const key = "relay-solo-" + mode();
    const old = readLocal(key);
    const best = rows[0].best;
    summary.previous = old?.previous;
    summary.personalRecord = Number.isFinite(old?.best) && best < old.best;
    summary.record = Math.min(old?.best ?? Infinity, best);
    if (players[0].log.length) writeLocal(key, { best: summary.record, previous: best });
  }
  return summary;
}

function table(target, headers, rows) {
  const grid = document.createElement("table");
  const heading = grid.createTHead().insertRow();
  for (const title of headers) {
    const th = document.createElement("th");
    th.textContent = title;
    heading.append(th);
  }
  const body = grid.createTBody();
  for (const cells of rows) {
    const row = body.insertRow();
    for (const value of cells) row.insertCell().textContent = value;
  }
  target.replaceChildren(grid);
}

function plotReactions(log) {
  const canvas = ui.plot;
  const ctx = canvas.getContext("2d");
  const values = log.filter(Number.isFinite);
  canvas.hidden = !values.length;
  if (!values.length) return;
  const low = Math.max(0, Math.min(...values) - 30);
  const high = Math.max(...values) + 30;
  const y = v => 25 + 163 * (v - low) / (high - low);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = "22px monospace";
  for (const ms of [low, Math.round((low + high) / 2), high]) {
    ctx.fillStyle = "#374339";
    ctx.fillRect(84, y(ms), 996, 2);
    ctx.fillStyle = "#b6bcb2";
    ctx.fillText(ms, 5, y(ms) + 7);
  }
  ctx.strokeStyle = "#d5fb90";
  ctx.lineWidth = 4;
  ctx.beginPath();
  const points = log.map((ms, i) => {
    const x = log.length > 1 ? 96 + i * 968 / (log.length - 1) : 580;
    if (Number.isFinite(ms)) ctx.lineTo(x, y(ms));
    return { x, ms };
  });
  ctx.stroke();
  for (const {x, ms} of points) {
    ctx.fillStyle = Number.isFinite(ms) ? "#d5fb90" : "#ff9f8b";
    ctx.beginPath();
    ctx.arc(x, Number.isFinite(ms) ? y(ms) : 212, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  canvas.setAttribute("aria-label", log.map(v => Number.isFinite(v) ? timeText(v) : v).join(", "));
}

function candidates() {
  if (mode() === "relay") return laps.length ? [{ i: 0, name: t("Team", "全队"), ms: Math.min(...laps) }] : [];
  return results.rows.filter(row => Number.isFinite(row.best))
    .map(row => ({ i: row.i, name: "P" + (row.i + 1), ms: row.best }));
}

function showEntry() {
  const options = candidates().filter(item => !results.entered.has(item.i));
  ui.candidate.replaceChildren();
  for (const item of options) ui.candidate.add(new Option(item.name + " · " + timeText(item.ms), item.i));
  ui.entry.hidden = !options.length || results.day !== today();
  ui["entry-label"].textContent = t("Best time", "最快用时");
  ui.nickname.value = "";
  ui.nickname.setCustomValidity("");
}

function showRecap() {
  const team = mode() === "relay";
  ui["recap-summary"].textContent = modeName() + " · " + ui["status-title"].textContent +
    (team ? " · " + ui["status-detail"].textContent : "");
  const survival = mode() === "survival";
  const headers = [t("Player", "玩家"), t("Score", "得分"), t("Best", "最快"),
    t("Avg", "平均"), t("Hit %", "命中率"), t("Early", "抢跑"), t("Miss", "漏按")];
  if (survival) headers.splice(1, 0, t("Lives", "生命"));
  const lines = results.rows.map(row => {
    const cells = [(team ? "" : "#" + row.rank + " ") + "P" + (row.i + 1), row.points,
      Number.isFinite(row.best) ? row.best : "—", row.average ?? "—", row.accuracy, row.early, row.misses];
    if (survival) cells.splice(1, 0, row.lives);
    return cells;
  });
  table(ui.ranking, headers, lines);
  ui.trend.hidden = players.length !== 1;
  if (players.length === 1) {
    const change = players[0].best - results.previous;
    const diff = Number.isFinite(results.previous) && Number.isFinite(change) ?
      " (" + (change > 0 ? "+" : "") + change + " ms)" : "";
    ui.history.textContent = t("Personal best ", "历史最快 ") + timeText(results.record) +
      t(" · Previous ", " · 上局最快 ") + timeText(results.previous) + diff;
    plotReactions(players[0].log);
  }
  showEntry();
  ui["entry-status"].textContent = "";
  ui.recap.showModal();
}

function today() {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].join("-");
}

function boardKey() {
  const group = settings.mode === "relay" ? "-" + settings.players : "";
  return "relay-board-" + settings.mode + group;
}

function boardEntries() {
  const data = readLocal(boardKey());
  return data?.day === today() && Array.isArray(data.entries) ? data.entries : [];
}

function showBoard() {
  const entries = boardEntries();
  ui["board-scope"].textContent = modeName() + (settings.mode === "relay" ?
    " · " + settings.players + t(" players · Fastest lap", " 人 · 最快一圈") : t(" · Fastest reactions", " · 最快反应"));
  if (entries.length) {
    table(ui.entries, ["#", t("Name", "昵称"), t("Time", "用时")], entries.map((e, i) =>
      [entries.findIndex(item => item.ms === e.ms) + 1, e.name, timeText(e.ms)]));
  } else {
    ui.entries.textContent = t("Finish a match and add your time from Results.", "完成比赛后，在战绩详情里添加成绩。");
  }
  ui["storage-note"].textContent = localFallback.has(boardKey()) ?
    t("Saved for this session only.", "当前仅本次打开有效。") :
    t("Top 10 on this browser. Resets at local midnight.", "仅本浏览器前十名，每天本地时间零点重置。");
  ui.clear.hidden = !entries.length;
  ui.keep.hidden = true;
  ui.clear.textContent = t("Clear board", "清空本榜");
  if (!ui.leaders.open) ui.leaders.showModal();
}

function initResults() {
  ui.stats.onclick = showRecap;
  ui.board.onclick = ui["show-board"].onclick = showBoard;
  for (const close of document.querySelectorAll("[data-close]")) close.onclick = () => close.closest("dialog").close();
  ui.keep.onclick = showBoard;
  ui.clear.onclick = () => {
    if (ui.keep.hidden) {
      ui.clear.textContent = t("Confirm clear", "确认清空");
      ui.keep.hidden = false;
      return;
    }
    writeLocal(boardKey(), { day: today(), entries: [] });
    showBoard();
  };
  ui.nickname.oninput = () => ui.nickname.setCustomValidity("");
  ui.entry.onsubmit = event => {
    event.preventDefault();
    const name = ui.nickname.value.trim();
    if (!name) {
      ui.nickname.setCustomValidity(t("Enter a nickname.", "请输入昵称。"));
      ui.nickname.reportValidity();
      return;
    }
    const item = candidates().find(c => c.i === Number(ui.candidate.value));
    if (!item || results.entered.has(item.i) || results.day !== today()) return showEntry();
    const entry = { name, ms: item.ms };
    const entries = [...boardEntries(), entry].sort((a, b) => a.ms - b.ms).slice(0, 10);
    writeLocal(boardKey(), { day: today(), entries });
    results.entered.add(item.i);
    ui["entry-status"].textContent = entries.includes(entry) ?
      name + " · " + timeText(item.ms) + t(" added", " 已上榜") : t("Outside today’s top 10.", "本次未进入前十名。");
    showEntry();
    showBoard();
  };
}
