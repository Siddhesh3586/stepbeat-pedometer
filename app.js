"use strict";
/* StepBeat — motion pedometer.
   Detector: magnitude peak over threshold + refractory window. */
const $ = (id) => document.getElementById(id);
const LS_KEY = "stepbeat-v1";
const CIRC = 603.2;

function todayKey(d = new Date()) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function fmt(n) { return Math.round(n).toLocaleString("en-IN"); }
function fmtTime(sec) {
  sec = Math.floor(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h > 0 ? h + ":" + String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0")
               : m + ":" + String(s).padStart(2, "0");
}

/* ---------- pure step detector (unit-tested) ---------- */
function createDetector(threshold, refractoryMs) {
  let above = false, lastStepAt = -Infinity, peak = 0;
  return {
    setThreshold(t) { threshold = t; },
    feed(magnitude, nowMs) {
      if (magnitude > peak) peak = magnitude;
      if (!above && magnitude >= threshold) { above = true; }
      else if (above && magnitude < threshold - 1.2) {
        above = false;
        if (nowMs - lastStepAt >= refractoryMs) {
          lastStepAt = nowMs;
          const p = peak; peak = 0;
          return { step: true, peak: p };
        }
        peak = 0;
      }
      return { step: false, peak: magnitude };
    }
  };
}

/* ---------- state ---------- */
let state = { date: todayKey(), steps: 0, activeSec: 0, splits: [], history: {}, height: 170, weight: 68, goal: 10000, sens: 13 };
try {
  const raw = localStorage.getItem(LS_KEY);
  if (raw) {
    const saved = JSON.parse(raw);
    state = Object.assign(state, saved);
    if (state.date !== todayKey()) { state.date = todayKey(); state.steps = 0; state.activeSec = 0; state.splits = []; }
  }
} catch (e) { /* fresh start */ }

let running = false;        // sensor or simulation counting
let paused = false;
let mode = "idle";          // idle | sensor | sim
let simTimer = null, simPhase = 0, simCadence = 0;
let stepTimes = [];
let leftFoot = true;
let lastSplitAtSec = 0, lastSplitSteps = 0;
const detector = createDetector(state.sens, 280);
const signal = [];          // recent magnitudes for graph
let lastPeak = 0;

function save() {
  state.history[state.date] = state.steps;
  try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) {}
}
function strideM() { return (state.height / 100) * 0.414; }
function distanceKm() { return state.steps * strideM() / 1000; }
function calories() { return state.weight * distanceKm() * 0.75; }
function cadence() {
  const now = Date.now();
  stepTimes = stepTimes.filter(t => now - t < 30000);
  if (stepTimes.length < 3 || now - stepTimes[stepTimes.length - 1] > 6000) return null;
  const span = (stepTimes[stepTimes.length - 1] - stepTimes[0]) / 1000;
  if (span <= 0) return null;
  return Math.round((stepTimes.length - 1) / span * 60);
}

const MILESTONES = [
  [0, "Pehla kadam hi race shuru karta hai 🏁"],
  [100, "100 kadam — warm-up ho gaya 🔥"],
  [500, "500! Pehla split stamp ho gaya 🏁"],
  [1000, "1,000 kadam — engine garam hai 🚶"],
  [2500, "2,500 — quarter race complete 💪"],
  [5000, "5,000! Aadha goal, full josh 🎉"],
  [7500, "7,500 — finish line dikh rahi hai 👀"],
  [10000, "10,000! Goal complete, champion 🏆"],
  [15000, "15,000 — ye toh marathon mood hai 🦁"],
  [20000, "20,000 kadam. Legend status unlocked 👑"]
];
function milestoneText() {
  const pct = state.goal > 0 ? state.steps / state.goal : 0;
  if (pct >= 1 && state.steps >= 10000) return MILESTONES.filter(m => state.steps >= m[0]).pop()[1];
  if (pct >= 1) return "Goal complete! 🏆 " + fmt(state.steps) + " / " + fmt(state.goal);
  return MILESTONES.filter(m => state.steps >= m[0]).pop()[1];
}

function render() {
  $("stepCount").textContent = fmt(state.steps);
  const pct = state.goal > 0 ? Math.min(1, state.steps / state.goal) : 0;
  $("ringFg").style.strokeDashoffset = String(CIRC * (1 - pct));
  $("goalPct").textContent = Math.round(pct * 100) + "% of " + fmt(state.goal);
  $("statKm").textContent = distanceKm().toFixed(2);
  $("statKcal").textContent = fmt(calories());
  const cad = cadence();
  $("statCadence").textContent = cad === null ? "—" : String(cad);
  $("statTime").textContent = fmtTime(state.activeSec);
  $("milestone").textContent = milestoneText();
  $("formulaBox").innerHTML =
    "stride = " + state.height + " cm × 0.414 = <b>" + strideM().toFixed(2) + " m</b><br>" +
    "distance = " + fmt(state.steps) + " × " + strideM().toFixed(2) + " m = <b>" + distanceKm().toFixed(2) + " km</b><br>" +
    "calories ≈ " + state.weight + " kg × " + distanceKm().toFixed(2) + " km × 0.75 = <b>" + fmt(calories()) + " kcal</b>";
  renderSplits(); renderWeek();
}
function renderSplits() {
  const list = $("splitList");
  list.innerHTML = "";
  state.splits.forEach((sp, i) => {
    const li = document.createElement("li");
    li.innerHTML = "<span>Split " + (i + 1) + " · " + fmt(sp.steps) + " kadam</span><b>" + fmtTime(sp.durSec) + "</b><span>" + sp.cadence + "/min</span>";
    list.appendChild(li);
  });
  $("splitEmpty").hidden = state.splits.length > 0;
  $("splitTag").textContent = state.splits.length + (state.splits.length === 1 ? " split" : " splits");
}
function renderWeek() {
  const chart = $("weekChart"), labels = $("weekLabels");
  chart.innerHTML = ""; labels.innerHTML = "";
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const key = todayKey(d);
    days.push({ key, label: ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][d.getDay()], steps: key === state.date ? state.steps : (state.history[key] || 0), today: i === 0 });
  }
  const max = Math.max(state.goal, ...days.map(d => d.steps), 1);
  days.forEach(d => {
    const wrap = document.createElement("div"); wrap.className = "bar-wrap";
    const val = document.createElement("span"); val.className = "bar-val"; val.textContent = d.steps ? fmt(d.steps) : "0";
    const bar = document.createElement("div"); bar.className = "bar" + (d.today ? " today" : "");
    bar.style.height = Math.max(3, d.steps / max * 118) + "px";
    bar.title = d.label + ": " + fmt(d.steps) + " steps";
    wrap.appendChild(val); wrap.appendChild(bar); chart.appendChild(wrap);
    const lab = document.createElement("span"); lab.textContent = d.today ? "Aaj" : d.label; labels.appendChild(lab);
  });
  let streak = 0;
  for (let i = 0; ; i++) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const key = todayKey(d);
    const s = key === state.date ? state.steps : (state.history[key] || 0);
    if (s >= state.goal) streak++; else if (i === 0) continue; else break;
    if (i > 365) break;
  }
  $("streakTag").textContent = "goal streak " + streak + " din";
}

/* ---------- stepping ---------- */
let toastTimer = null;
function toast(msg) {
  const t = $("toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
}
function addStep(source) {
  state.steps += 1;
  stepTimes.push(Date.now());
  if (stepTimes.length > 40) stepTimes.shift();
  leftFoot = !leftFoot;
  const foot = leftFoot ? $("footL") : $("footR");
  foot.classList.add(leftFoot ? "step-l" : "step-r");
  setTimeout(() => foot.classList.remove("step-l", "step-r"), 200);
  if (state.steps % 500 === 0) {
    const dur = Math.max(1, state.activeSec - lastSplitAtSec);
    state.splits.push({ steps: state.steps, durSec: dur, cadence: Math.round(500 / dur * 60) });
    lastSplitAtSec = state.activeSec; lastSplitSteps = state.steps;
    toast("🏁 Split! " + fmt(state.steps) + " kadam · " + fmtTime(dur));
    if (navigator.vibrate) navigator.vibrate(60);
  }
  if (state.steps === state.goal) { toast("🏆 Goal complete! " + fmt(state.goal) + " kadam!"); if (navigator.vibrate) navigator.vibrate([80, 60, 80]); }
  save(); render();
}
function feedMagnitude(mag) {
  signal.push(mag); if (signal.length > 160) signal.shift();
  drawSignal();
  if (!running || paused) return;
  const res = detector.feed(mag, Date.now());
  if (res.step) { lastPeak = res.peak; $("peakReadout").textContent = "peak " + lastPeak.toFixed(1) + " m/s²"; addStep(mode); }
}

/* ---------- signal graph ---------- */
function drawSignal() {
  const cv = $("signalCanvas"), ctx = cv.getContext("2d");
  const W = cv.width, H = cv.height, maxV = 24;
  ctx.clearRect(0, 0, W, H);
  ctx.strokeStyle = "rgba(255,247,234,.14)"; ctx.lineWidth = 1;
  for (let v = 0; v <= maxV; v += 6) {
    const y = H - v / maxV * H;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }
  const thrY = H - state.sens / maxV * H;
  ctx.strokeStyle = "#ff6b5e"; ctx.setLineDash([7, 6]); ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, thrY); ctx.lineTo(W, thrY); ctx.stroke(); ctx.setLineDash([]);
  if (signal.length < 2) {
    ctx.fillStyle = "rgba(255,247,234,.65)"; ctx.font = "600 17px system-ui";
    ctx.fillText("Signal yahan dikhega — sensor ya simulation chalao", 22, H / 2);
    return;
  }
  ctx.strokeStyle = "#ffd166"; ctx.lineWidth = 3; ctx.lineJoin = "round"; ctx.beginPath();
  signal.forEach((v, i) => {
    const x = i / 159 * W, y = H - Math.min(v, maxV) / maxV * H;
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  });
  ctx.stroke();
}

/* ---------- sensor ---------- */
function setSensorUI(live, text) {
  $("sensorPill").classList.toggle("live", live);
  $("sensorText").textContent = text;
}
function onMotion(e) {
  const a = e.accelerationIncludingGravity || e.acceleration;
  if (!a || a.x === null) return;
  const mag = Math.sqrt((a.x || 0) ** 2 + (a.y || 0) ** 2 + (a.z || 0) ** 2);
  feedMagnitude(e.accelerationIncludingGravity ? mag : mag + 9.8);
}
async function startSensor() {
  stopSim();
  if (typeof DeviceMotionEvent === "undefined") {
    toast("Is device pe motion sensor nahi mila — simulation chalao 👇");
    $("sensorHint").textContent = "Motion sensor is browser/device pe available nahi hai. Neeche simulation se poora experience try karo, ya phone pe kholo.";
    return;
  }
  try {
    if (typeof DeviceMotionEvent.requestPermission === "function") {
      const res = await DeviceMotionEvent.requestPermission();
      if (res !== "granted") { toast("Permission nahi mili — simulation ready hai 👇"); return; }
    }
  } catch (err) { toast("Sensor permission fail — simulation chalao 👇"); return; }
  window.removeEventListener("devicemotion", onMotion);
  window.addEventListener("devicemotion", onMotion);
  mode = "sensor"; running = true; paused = false;
  $("sensorBtn").textContent = "● Counting chal rahi hai — phone jeb mein, chalte raho";
  $("sensorBtn").classList.add("running");
  $("pauseBtn").disabled = false; $("pauseBtn").textContent = "⏸ Pause";
  $("signalTag").textContent = "live sensor";
  setSensorUI(true, "Sensor live");
  $("sensorHint").textContent = "Counting live hai. Phone haath ya jeb mein rakho aur normal chalao — har kadam ka peak graph pe dikhega.";
  toast("▶ Sensor live! Chalna shuru karo 🚶");
}

/* ---------- simulation ---------- */
function startSim(cadencePerMin) {
  window.removeEventListener("devicemotion", onMotion);
  stopSimTimerOnly();
  mode = "sim"; running = true; paused = false; simCadence = cadencePerMin; simPhase = 0;
  document.querySelectorAll("[data-sim]").forEach(b => b.classList.toggle("active", Number(b.dataset.sim) === cadencePerMin));
  $("simStop").disabled = false;
  $("pauseBtn").disabled = false; $("pauseBtn").textContent = "⏸ Pause";
  $("sensorBtn").textContent = "▶ Sensor se counting shuru karo";
  $("sensorBtn").classList.remove("running");
  $("signalTag").textContent = "simulation · " + cadencePerMin + "/min";
  setSensorUI(true, "Simulation");
  const amp = cadencePerMin >= 150 ? 8.5 : cadencePerMin >= 110 ? 6.5 : 5.2;
  simTimer = setInterval(() => {
    if (paused) return;
    simPhase += (simCadence / 60) * 0.05 * Math.PI * 2;
    const wave = Math.max(0, Math.sin(simPhase));
    const mag = 9.8 + amp * Math.pow(wave, 1.6) + (Math.random() - 0.5) * 0.5;
    feedMagnitude(mag);
  }, 50);
  toast("Simulation: " + cadencePerMin + " kadam/min — detector asli signal pe kaam kar raha hai");
}
function stopSimTimerOnly() { if (simTimer) { clearInterval(simTimer); simTimer = null; } }
function stopSim() {
  stopSimTimerOnly();
  document.querySelectorAll("[data-sim]").forEach(b => b.classList.remove("active"));
  $("simStop").disabled = true;
  if (mode === "sim") { mode = "idle"; running = false; setSensorUI(false, "Sensor ready"); $("signalTag").textContent = "simulation ready"; }
}

/* ---------- active timer ---------- */
setInterval(() => {
  if (running && !paused) { state.activeSec += 1; if (state.activeSec % 5 === 0) save(); $("statTime").textContent = fmtTime(state.activeSec); }
  const cad = cadence();
  $("statCadence").textContent = cad === null ? "—" : String(cad);
}, 1000);

/* ---------- metronome ---------- */
let metroBpm = 115, metroTimer = null, metroBeat = 0, audioCtx = null;
function beep(accent) {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.frequency.value = accent ? 1180 : 840; o.type = "sine";
    g.gain.setValueAtTime(0.22, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.11);
    o.connect(g).connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime + 0.12);
  } catch (e) {}
}
function metroTick() {
  const dots = $("metroDots").children;
  [...dots].forEach((d, i) => d.classList.toggle("on", i === metroBeat % 4));
  beep(metroBeat % 4 === 0);
  metroBeat++;
}
function setMetro(on) {
  if (metroTimer) { clearInterval(metroTimer); metroTimer = null; }
  [...$("metroDots").children].forEach(d => d.classList.remove("on"));
  if (on) { metroBeat = 0; metroTick(); metroTimer = setInterval(metroTick, 60000 / metroBpm); }
  $("metroBtn").textContent = on ? "■ Beat band karo" : "▶ Beat chalao";
  $("metroBtn").classList.toggle("playing", on);
}
function setBpm(v) {
  metroBpm = Math.max(60, Math.min(200, v));
  $("metroBpm").textContent = metroBpm;
  if (metroTimer) setMetro(true);
}

/* ---------- wiring ---------- */
function init() {
  $("todayLabel").textContent = new Date().toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
  $("heightIn").value = state.height; $("weightIn").value = state.weight; $("goalIn").value = state.goal;
  $("sensRange").value = state.sens; updateSensLabel();
  lastSplitAtSec = state.activeSec; lastSplitSteps = state.steps;

  $("sensorBtn").addEventListener("click", startSensor);
  $("pauseBtn").addEventListener("click", () => {
    paused = !paused;
    $("pauseBtn").textContent = paused ? "▶ Resume" : "⏸ Pause";
    setSensorUI(!paused, paused ? "Paused" : (mode === "sim" ? "Simulation" : "Sensor live"));
    toast(paused ? "⏸ Pause — kadam ruk gaye, saans lo" : "▶ Resume — chalte raho!");
  });
  $("tapBtn").addEventListener("click", () => { feedMagnitude(9.8); addStep("tap"); });
  let resetArmed = false, resetTimer = null;
  $("resetBtn").addEventListener("click", () => {
    if (!resetArmed) {
      resetArmed = true; $("resetBtn").textContent = "Pakka? Phir dabao";
      resetTimer = setTimeout(() => { resetArmed = false; $("resetBtn").textContent = "↺ Reset"; }, 3500);
      return;
    }
    clearTimeout(resetTimer); resetArmed = false; $("resetBtn").textContent = "↺ Reset";
    state.steps = 0; state.activeSec = 0; state.splits = []; stepTimes = [];
    lastSplitAtSec = 0; lastSplitSteps = 0; save(); render(); toast("Reset ho gaya — nayi race, naye kadam 🏁");
  });
  document.querySelectorAll("[data-sim]").forEach(b => b.addEventListener("click", () => startSim(Number(b.dataset.sim))));
  $("simStop").addEventListener("click", () => { stopSim(); toast("Simulation band. Kadam save ho gaye ✅"); });
  $("sensRange").addEventListener("input", (e) => {
    state.sens = Number(e.target.value); detector.setThreshold(state.sens);
    updateSensLabel(); drawSignal(); save();
  });
  [["heightIn", "height"], ["weightIn", "weight"], ["goalIn", "goal"]].forEach(([id, key]) => {
    $(id).addEventListener("input", (e) => {
      const v = Number(e.target.value);
      if (v > 0) { state[key] = v; save(); render(); }
    });
  });
  $("metroBtn").addEventListener("click", () => setMetro(!metroTimer));
  $("metroMinus").addEventListener("click", () => setBpm(metroBpm - 5));
  $("metroPlus").addEventListener("click", () => setBpm(metroBpm + 5));
  document.querySelectorAll("[data-bpm]").forEach(b => b.addEventListener("click", () => setBpm(Number(b.dataset.bpm))));
  $("copyBtn").addEventListener("click", async () => {
    const text = "👣 StepBeat — Aaj ka hisaab\nKadam: " + fmt(state.steps) + " / " + fmt(state.goal) +
      "\nDistance: " + distanceKm().toFixed(2) + " km · Calories: ~" + fmt(calories()) + " kcal" +
      "\nActive time: " + fmtTime(state.activeSec) + " · Splits: " + state.splits.length +
      "\nhttps://siddhesh3586.github.io/stepbeat-pedometer/";
    try { await navigator.clipboard.writeText(text); toast("📋 Summary copy ho gaya!"); }
    catch (e) { toast("Copy fail — summary: " + fmt(state.steps) + " kadam, " + distanceKm().toFixed(2) + " km"); }
  });
  $("demoBtn").addEventListener("click", () => {
    const sample = [6420, 8110, 5230, 10240, 7860, 9310];
    sample.forEach((s, i) => {
      const d = new Date(); d.setDate(d.getDate() - (6 - i));
      state.history[todayKey(d)] = s;
    });
    save(); render();
    $("historyNote").textContent = "Sample week bhara hai (demo data, pichhle 6 din) — aaj ke kadam asli hain. Apna real data aate hi ye din replace ho jayenge.";
    toast("Sample week ready — chart dekho 📅");
  });
  render(); drawSignal();
}
function updateSensLabel() {
  $("sensLabel").textContent = state.sens <= 11 ? "High (" + state.sens + ")" : state.sens <= 15 ? "Medium (" + state.sens + ")" : "Low (" + state.sens + ")";
}
document.addEventListener("DOMContentLoaded", init);
