const ASSET_ROOT = "../desktop-pet-assets/exports";
const STORAGE_KEY = "mint-penguin-save-v1";

const DEFAULT_STATE = {
  petName: "小团",
  level: 1,
  exp: 0,
  coins: 30,
  hunger: 78,
  mood: 80,
  energy: 72,
  clean: 86,
  sleeping: false,
  interactions: 0,
  lastUpdated: Date.now(),
  createdAt: Date.now(),
};

const FOODS = {
  fish: {
    label: "小鱼干",
    cost: 3,
    hunger: 24,
    mood: 3,
    exp: 4,
    message: "小鱼干真香！谢谢你。",
  },
  apple: {
    label: "苹果",
    cost: 2,
    hunger: 15,
    mood: 2,
    exp: 3,
    message: "咔嚓咔嚓，苹果脆脆的。",
  },
  milk: {
    label: "牛奶",
    cost: 4,
    hunger: 20,
    mood: 4,
    exp: 5,
    message: "喝饱啦，感觉暖乎乎的。",
  },
  donut: {
    label: "甜甜圈",
    cost: 5,
    hunger: 28,
    mood: 7,
    exp: 6,
    message: "甜甜的！今天也最喜欢你。",
  },
};

const EFFECT_FRAMES = {
  heart: ["heart-00.png", "heart-01.png", "heart-02.png"],
  sparkle: ["sparkle-00.png", "sparkle-01.png", "sparkle-02.png"],
  bubble: ["bubble-00.png", "bubble-01.png", "bubble-02.png"],
  zzz: ["zzz-00.png", "zzz-01.png"],
};

const PET_MESSAGES = [
  "我在这儿，不用一个人扛着。",
  "刚才好像听到你敲键盘啦。",
  "伸个懒腰，肩膀会舒服一点。",
  "你忙你的，我就在旁边待着。",
  "今天也会是顺顺利利的一天。",
  "嘿嘿，被摸到脑袋了。",
];

const REMINDERS = [
  "喝口水吧，我也去润润嗓子。",
  "坐了很久啦，起来走两步？",
  "眨眨眼，看看远处，放松一下。",
  "先把肩膀放下来，深呼吸一次。",
  "忙完这一小段，就休息五分钟吧。",
];

const el = {
  app: document.querySelector("#app"),
  petPanel: document.querySelector("#petPanel"),
  statusView: document.querySelector("#statusView"),
  appearanceView: document.querySelector("#appearanceView"),
  settingsView: document.querySelector("#settingsView"),
  panelPetName: document.querySelector("#panelPetName"),
  levelLabel: document.querySelector("#levelLabel"),
  coinValue: document.querySelector("#coinValue"),
  foodCoinValue: document.querySelector("#foodCoinValue"),
  closePanelButton: document.querySelector("#closePanelButton"),
  speechBubble: document.querySelector("#speechBubble"),
  speechText: document.querySelector("#speechText"),
  closeBubbleButton: document.querySelector("#closeBubbleButton"),
  actionRail: document.querySelector("#actionRail"),
  foodPopover: document.querySelector("#foodPopover"),
  petStage: document.querySelector("#petStage"),
  petImage: document.querySelector("#petImage"),
  effectImage: document.querySelector("#effectImage"),
  nameTagText: document.querySelector("#nameTagText"),
  nameTagLevel: document.querySelector("#nameTagLevel"),
  toast: document.querySelector("#toast"),
  openDataFolderButton: document.querySelector("#openDataFolderButton"),
  hidePetButton: document.querySelector("#hidePetButton"),
  appearancePetPreview: document.querySelector("#appearancePetPreview"),
  petSizeRange: document.querySelector("#petSizeRange"),
  uiScaleRange: document.querySelector("#uiScaleRange"),
  petSizeValue: document.querySelector("#petSizeValue"),
  uiScaleValue: document.querySelector("#uiScaleValue"),
  panelTabs: [...document.querySelectorAll("[data-panel-view]")],
  settingsRows: [...document.querySelectorAll("[data-setting]")],
};

let state = loadState();
let settings = {
  alwaysOnTop: true,
  wanderEnabled: true,
  soundEnabled: true,
  autoLaunch: false,
  remindersEnabled: true,
  petSize: 230,
  uiScale: 0.9,
};
let panelOpen = false;
let foodOpen = false;
let isDragging = false;
let pointerDown = null;
let poseTimer = null;
let walkTimer = null;
let bubbleTimer = null;
let effectTimer = null;
let toastTimer = null;
let actionRailTimer = null;
let foodTimer = null;
let lastPointerPassthrough = null;
let appearanceResizeTimer = null;
let lastInteractionAt = 0;
let lastPetReleaseAt = 0;
let lastReminderAt = Date.now();
let lastLowAlertAt = 0;
let audioContext = null;

function clamp(value, minimum = 0, maximum = 100) {
  return Math.min(maximum, Math.max(minimum, value));
}

function numberOr(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function loadState() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (!stored) return { ...DEFAULT_STATE };
    const merged = {
      ...DEFAULT_STATE,
      ...stored,
      petName:
        typeof stored.petName === "string" && stored.petName.trim()
          ? stored.petName.trim().slice(0, 12)
          : DEFAULT_STATE.petName,
    };
    for (const key of ["level", "exp", "coins", "hunger", "mood", "energy", "clean"]) {
      merged[key] = numberOr(merged[key], DEFAULT_STATE[key]);
    }
    merged.level = Math.max(1, Math.floor(merged.level));
    merged.coins = Math.max(0, Math.floor(merged.coins));
    merged.exp = Math.max(0, merged.exp);
    merged.hunger = clamp(merged.hunger);
    merged.mood = clamp(merged.mood);
    merged.energy = clamp(merged.energy);
    merged.clean = clamp(merged.clean);
    merged.sleeping = Boolean(merged.sleeping);
    merged.lastUpdated = numberOr(merged.lastUpdated, Date.now());
    applyOfflineTime(merged, Date.now());
    return merged;
  } catch {
    return { ...DEFAULT_STATE };
  }
}

function applyOfflineTime(target, now) {
  const elapsedHours = clamp((now - target.lastUpdated) / 3_600_000, 0, 24);
  if (elapsedHours <= 0) return;
  if (target.sleeping) {
    target.energy = clamp(target.energy + elapsedHours * 12);
    target.hunger = clamp(target.hunger - elapsedHours * 1.2);
    target.mood = clamp(target.mood + elapsedHours * 0.4);
    if (target.energy >= 99 || elapsedHours >= 2) target.sleeping = false;
  } else {
    target.hunger = clamp(target.hunger - elapsedHours * 3);
    target.mood = clamp(target.mood - elapsedHours * 1.8);
    target.energy = clamp(target.energy - elapsedHours * 1.3);
    target.clean = clamp(target.clean - elapsedHours * 1.5);
  }
  target.lastUpdated = now;
}

function saveState() {
  state.lastUpdated = Date.now();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  renderStats();
}

function expNeeded(level = state.level) {
  return 45 + (level - 1) * 20;
}

function setPose(pose, duration = 1900) {
  clearTimeout(poseTimer);
  clearInterval(walkTimer);
  document.body.classList.remove("is-walking");
  el.petImage.src = `${ASSET_ROOT}/character/${pose}.png`;
  if (duration > 0) {
    poseTimer = setTimeout(() => {
      el.petImage.src = `${ASSET_ROOT}/character/${restingPose()}.png`;
    }, duration);
  }
}

function restingPose() {
  return state.sleeping ? "sleep" : "idle";
}

function walkAnimation(duration = 1100) {
  clearTimeout(poseTimer);
  clearInterval(walkTimer);
  document.body.classList.add("is-walking");
  let frame = 0;
  const names = ["walk-a", "walk-b"];
  el.petImage.src = `${ASSET_ROOT}/character/${names[0]}.png`;
  walkTimer = setInterval(() => {
    frame = (frame + 1) % names.length;
    el.petImage.src = `${ASSET_ROOT}/character/${names[frame]}.png`;
  }, 260);
  poseTimer = setTimeout(() => {
    clearInterval(walkTimer);
    walkTimer = null;
    document.body.classList.remove("is-walking");
    el.petImage.src = `${ASSET_ROOT}/character/${restingPose()}.png`;
  }, duration);
}

function showBubble(text, tone = "default", duration = 4700) {
  if (panelOpen || !text) return;
  clearTimeout(bubbleTimer);
  el.speechText.textContent = text;
  el.speechBubble.classList.toggle("alert", tone === "alert");
  el.speechBubble.hidden = false;
  if (duration > 0) {
    bubbleTimer = setTimeout(hideBubble, duration);
  }
}

function hideBubble() {
  clearTimeout(bubbleTimer);
  el.speechBubble.hidden = true;
}

function showToast(text, duration = 2300) {
  clearTimeout(toastTimer);
  el.toast.textContent = text;
  el.toast.hidden = false;
  toastTimer = setTimeout(() => {
    el.toast.hidden = true;
  }, duration);
}

function showEffect(type) {
  const frames = EFFECT_FRAMES[type];
  if (!frames) return;
  clearInterval(effectTimer);
  el.effectImage.hidden = false;
  let index = 0;
  el.effectImage.src = `${ASSET_ROOT}/effects/${frames[index]}`;
  if (frames.length === 1) {
    effectTimer = setTimeout(() => {
      el.effectImage.hidden = true;
    }, 700);
    return;
  }
  effectTimer = setInterval(() => {
    index += 1;
    if (index >= frames.length) {
      clearInterval(effectTimer);
      effectTimer = null;
      el.effectImage.hidden = true;
      return;
    }
    el.effectImage.src = `${ASSET_ROOT}/effects/${frames[index]}`;
  }, 145);
}

function playSound(kind = "soft") {
  if (!settings.soundEnabled) return;
  try {
    audioContext ||= new AudioContext();
    void audioContext.resume();
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const frequencies = {
      soft: [520, 690],
      happy: [620, 880],
      eat: [420, 560],
      clean: [760, 920],
      sleep: [300, 250],
    };
    const [first, second] = frequencies[kind] || frequencies.soft;
    const now = audioContext.currentTime;
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(first, now);
    oscillator.frequency.exponentialRampToValueAtTime(second, now + 0.11);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.045, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start(now);
    oscillator.stop(now + 0.17);
  } catch {
    // Audio is optional and may be unavailable before the first user gesture.
  }
}

function renderStats() {
  const values = {
    hunger: state.hunger,
    mood: state.mood,
    energy: state.energy,
    clean: state.clean,
    exp: (state.exp / expNeeded()) * 100,
  };
  document.querySelectorAll(".stat-row").forEach((row) => {
    const key = row.dataset.stat;
    const value = values[key] ?? 0;
    const track = row.querySelector(".stat-track");
    const fill = row.querySelector(".stat-track i");
    const number = row.querySelector(":scope > b");
    fill.style.width = `${clamp(value)}%`;
    track.setAttribute("aria-valuenow", String(Math.round(value)));
    if (key === "exp") {
      track.setAttribute("aria-valuemax", String(expNeeded()));
      track.setAttribute("aria-valuenow", String(Math.round(state.exp)));
      number.textContent = String(Math.round(state.exp));
      row.classList.remove("is-low");
    } else {
      number.textContent = String(Math.round(value));
      row.classList.toggle("is-low", value < 28);
    }
  });
  el.coinValue.textContent = String(state.coins);
  el.foodCoinValue.textContent = String(state.coins);
  el.panelPetName.textContent = state.petName;
  el.nameTagText.textContent = state.petName;
  el.levelLabel.textContent = `Lv.${state.level} · ${
    state.sleeping ? "正在休息" : "桌面陪伴中"
  }`;
  el.nameTagLevel.textContent = `Lv.${state.level}`;
  document
    .querySelector('[data-action="sleep"]')
    ?.classList.toggle("is-sleeping", state.sleeping);
}

function addExp(amount) {
  state.exp += Math.max(0, amount);
  let levelsGained = 0;
  while (state.exp >= expNeeded(state.level)) {
    state.exp -= expNeeded(state.level);
    state.level += 1;
    state.coins += 10;
    levelsGained += 1;
  }
  if (levelsGained > 0) {
    showEffect("sparkle");
    setTimeout(() => {
      showBubble(
        `升级到 Lv.${state.level} 啦！奖励 ${levelsGained * 10} 金币。`,
        "default",
        5200,
      );
    }, 2200);
    playSound("happy");
  }
  return levelsGained;
}

function petInteraction(fromDoubleClick = false) {
  if (fromDoubleClick) {
    openPanel();
    return;
  }
  advanceTime(Date.now());
  state.lastUpdated = Date.now();
  if (state.sleeping) {
    state.sleeping = false;
    setPose("happy", 1400);
    showBubble("醒啦醒啦，我在呢。");
    playSound("happy");
    saveState();
    return;
  }
  state.interactions += 1;
  state.mood = clamp(state.mood + 4);
  const coinReward = state.interactions % 5 === 0 ? 1 : 0;
  state.coins += coinReward;
  addExp(2);
  lastInteractionAt = Date.now();
  setPose("click", 1100);
  showEffect("heart");
  playSound("soft");
  const message =
    PET_MESSAGES[Math.floor(Math.random() * PET_MESSAGES.length)] +
    (coinReward ? " 还捡到 1 枚金币！" : "");
  showBubble(message);
  saveState();
}

function feedPet(foodId) {
  const food = FOODS[foodId];
  if (!food) return;
  advanceTime(Date.now());
  state.lastUpdated = Date.now();
  if (state.sleeping) {
    showBubble("我还在睡觉，醒来再吃吧。", "alert");
    return;
  }
  if (state.hunger >= 98) {
    showBubble("肚肚已经圆圆的了，晚点再吃吧。");
    closeFoodPicker();
    return;
  }
  if (state.coins < food.cost) {
    showBubble("金币不够啦，陪我玩一会儿就能赚金币。", "alert");
    playSound("soft");
    return;
  }
  state.coins -= food.cost;
  state.hunger = clamp(state.hunger + food.hunger);
  state.mood = clamp(state.mood + food.mood);
  state.clean = clamp(state.clean - 1);
  addExp(food.exp);
  closeFoodPicker();
  setPose("eat", 1900);
  showEffect("sparkle");
  playSound("eat");
  showBubble(food.message);
  saveState();
}

function playWithPet() {
  advanceTime(Date.now());
  state.lastUpdated = Date.now();
  if (state.sleeping) {
    showBubble("先让我睡醒嘛……");
    return;
  }
  if (state.energy < 10) {
    showBubble("玩不动啦，让我休息一会儿吧。", "alert");
    return;
  }
  state.mood = clamp(state.mood + 16);
  state.energy = clamp(state.energy - 7);
  state.hunger = clamp(state.hunger - 3);
  state.clean = clamp(state.clean - 2);
  state.coins += 2;
  addExp(6);
  lastInteractionAt = Date.now();
  setPose("happy", 1800);
  showEffect("sparkle");
  playSound("happy");
  showBubble("接住小球！和你玩真开心，还赚到 2 枚金币。");
  saveState();
}

function cleanPet() {
  advanceTime(Date.now());
  state.lastUpdated = Date.now();
  if (state.sleeping) {
    state.sleeping = false;
  }
  if (state.clean >= 98) {
    showBubble("我现在干干净净的，不用再洗啦。");
    return;
  }
  state.clean = clamp(state.clean + 32);
  state.mood = clamp(state.mood + 4);
  addExp(4);
  setPose("clean", 1900);
  showEffect("bubble");
  playSound("clean");
  showBubble("泡泡软乎乎的，现在清爽多啦！");
  saveState();
}

function toggleSleep() {
  advanceTime(Date.now());
  state.lastUpdated = Date.now();
  state.sleeping = !state.sleeping;
  if (state.sleeping) {
    setPose("sleep", 0);
    showEffect("zzz");
    playSound("sleep");
    showBubble("那我眯一会儿，你忙完记得叫我。");
  } else {
    setPose("happy", 1400);
    playSound("happy");
    showBubble("睡醒啦，精神满满！");
  }
  saveState();
}

function openFoodPicker() {
  if (panelOpen) closePanel(false);
  hideBubble();
  clearTimeout(foodTimer);
  foodOpen = true;
  el.foodPopover.hidden = false;
  showActionRail(false);
  foodTimer = setTimeout(closeFoodPicker, 9000);
}

function closeFoodPicker() {
  clearTimeout(foodTimer);
  foodOpen = false;
  el.foodPopover.hidden = true;
}

function openPanel(view = "status") {
  hideBubble();
  closeFoodPicker();
  hideActionRail();
  panelOpen = true;
  document.body.classList.add("panel-open");
  el.petPanel.hidden = false;
  setPanelView(view);
  renderStats();
  renderSettings();
  window.desktopPet.setBusy(true);
}

function closePanel(resumeIdle = true) {
  panelOpen = false;
  document.body.classList.remove("panel-open");
  el.petPanel.hidden = true;
  window.desktopPet.setBusy(false);
  if (resumeIdle) {
    setPose(restingPose(), 0);
    setTimeout(() => showBubble("状态已经收好啦。", "default", 2600), 120);
  }
}

function setPanelView(view) {
  const views = {
    status: el.statusView,
    appearance: el.appearanceView,
    settings: el.settingsView,
  };
  for (const [name, element] of Object.entries(views)) {
    element.hidden = name !== view;
  }
  el.panelTabs.forEach((button) => {
    button.classList.toggle("active", button.dataset.panelView === view);
  });
}

function renderSettings() {
  el.settingsRows.forEach((row) => {
    const key = row.dataset.setting;
    const toggle = row.querySelector(".toggle");
    toggle.setAttribute("aria-checked", String(Boolean(settings[key])));
  });
  renderSizeControls();
}

function renderSizeControls() {
  const petSize = clamp(Number(settings.petSize) || 230, 120, 360);
  const uiScale = clamp(Number(settings.uiScale) || 0.9, 0.7, 1.15);
  el.petSizeRange.value = String(petSize);
  el.uiScaleRange.value = String(uiScale);
  el.petSizeValue.textContent = `${Math.round(petSize)} px`;
  el.uiScaleValue.textContent = `${Math.round(uiScale * 100)}%`;
  const previewSize = 70 + ((petSize - 120) / 240) * 38;
  el.appearancePetPreview.style.width = `${previewSize}px`;
  el.appearancePetPreview.style.height = `${previewSize}px`;
}

function applyAppearance() {
  const petSize = clamp(Number(settings.petSize) || 230, 120, 360);
  const uiScale = clamp(Number(settings.uiScale) || 0.9, 0.7, 1.15);
  const petScale = petSize / 316;
  const actionBottom = Math.max(58, Math.round(petSize * 0.42 + 18));
  const windowWidth = Math.ceil(
    Math.max(300, petSize + 40, 374 * uiScale + 22, 396 * uiScale + 20),
  );
  const windowHeight = Math.ceil(
    Math.max(360, petSize + 187 * uiScale + 34, 386 * uiScale + 20),
  );

  const rootStyle = document.documentElement.style;
  rootStyle.setProperty("--pet-size", `${Math.round(petSize)}px`);
  rootStyle.setProperty("--pet-rendered-height", `${Math.round(petSize)}px`);
  rootStyle.setProperty("--pet-scale", petScale.toFixed(4));
  rootStyle.setProperty("--action-bottom", `${actionBottom}px`);
  rootStyle.setProperty("--ui-scale", uiScale.toFixed(3));

  clearTimeout(appearanceResizeTimer);
  appearanceResizeTimer = setTimeout(() => {
    window.desktopPet.setWindowSize({
      width: windowWidth,
      height: windowHeight,
    });
  }, 80);
  renderSizeControls();
}

async function persistAppearanceSetting(key, value) {
  settings = await window.desktopPet.updateSettings({ [key]: value });
  applyAppearance();
  renderSettings();
}

async function toggleSetting(key) {
  const next = !settings[key];
  settings = await window.desktopPet.updateSettings({ [key]: next });
  renderSettings();
  const labels = {
    alwaysOnTop: "始终置顶",
    wanderEnabled: "自由走动",
    soundEnabled: "互动音效",
    remindersEnabled: "贴心提醒",
    autoLaunch: "开机启动",
  };
  showToast(`${labels[key]}已${next ? "开启" : "关闭"}`);
}

function showActionRail(autoHide = true) {
  clearTimeout(actionRailTimer);
  el.actionRail.hidden = false;
  if (autoHide) {
    actionRailTimer = setTimeout(hideActionRail, 4500);
  }
}

function hideActionRail() {
  clearTimeout(actionRailTimer);
  if (!foodOpen) el.actionRail.hidden = true;
}

function executeAction(action) {
  switch (action) {
    case "feed":
      openFoodPicker();
      break;
    case "play":
      closeFoodPicker();
      playWithPet();
      break;
    case "clean":
      closeFoodPicker();
      cleanPet();
      break;
    case "sleep":
      closeFoodPicker();
      toggleSleep();
      break;
    case "pet":
      petInteraction();
      break;
    case "open-panel":
      openPanel();
      break;
    default:
      break;
  }
}

function advanceTime(now) {
  const elapsedHours = clamp((now - state.lastUpdated) / 3_600_000, 0, 24);
  if (elapsedHours <= 0) {
    state.lastUpdated = now;
    return;
  }

  if (state.sleeping) {
    state.energy = clamp(state.energy + elapsedHours * 12);
    state.hunger = clamp(state.hunger - elapsedHours * 1.2);
    state.mood = clamp(state.mood + elapsedHours * 0.4);
    if (state.energy >= 99.5) {
      state.sleeping = false;
      setPose("happy", 1400);
      showBubble("睡饱啦，现在精神满满。");
    }
  } else {
    state.hunger = clamp(state.hunger - elapsedHours * 3);
    state.mood = clamp(state.mood - elapsedHours * 1.8);
    state.energy = clamp(state.energy - elapsedHours * 1.3);
    state.clean = clamp(state.clean - elapsedHours * 1.5);
  }
  state.lastUpdated = now;
}

function maybeLowNeedMessage() {
  if (panelOpen || state.sleeping) return;
  const now = Date.now();
  if (now - lastLowAlertAt < 5 * 60_000) return;
  const needs = [
    { key: "hunger", value: state.hunger, text: "肚肚有点饿啦，可以给我一点吃的吗？" },
    { key: "mood", value: state.mood, text: "陪我待一会儿吧，我想和你玩。" },
    { key: "energy", value: state.energy, text: "眼皮有点重，想休息一会儿。" },
    { key: "clean", value: state.clean, text: "身上有点灰灰的，想洗个泡泡澡。" },
  ].filter((item) => item.value < 25);
  if (!needs.length) return;
  const lowest = needs.sort((a, b) => a.value - b.value)[0];
  lastLowAlertAt = now;
  showBubble(lowest.text, "alert", 6500);
  setPose(lowest.key === "energy" ? "sleep" : "click", 1500);
}

function maybeReminder() {
  if (!settings.remindersEnabled || panelOpen || state.sleeping) return;
  const now = Date.now();
  if (now - lastReminderAt < 35 * 60_000) return;
  lastReminderAt = now;
  const message = REMINDERS[Math.floor(Math.random() * REMINDERS.length)];
  showBubble(message, "default", 6500);
  showEffect("heart");
}

function greetingForTime() {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 10) return "早上好，小团已经准备好陪你啦。";
  if (hour >= 10 && hour < 18) return "我在这儿，今天也一起加油。";
  if (hour >= 18 && hour < 23) return "忙了一天，记得给自己留点休息时间。";
  return "夜深了，我陪你收个尾，早点休息哦。";
}

function setIgnoreMouse(ignore) {
  if (isDragging) return;
  if (lastPointerPassthrough === ignore) return;
  lastPointerPassthrough = ignore;
  window.desktopPet.setIgnoreMouse(ignore);
}

function updatePointerPassthrough(event) {
  if (isDragging) return;
  const target = document.elementFromPoint(event.clientX, event.clientY);
  setIgnoreMouse(!target?.closest(".interactive"));
}

function endDrag(event) {
  if (!pointerDown) return;
  pointerDown = null;
  isDragging = false;
  document.body.classList.remove("is-dragging");
  window.desktopPet.setBusy(false);
  const pointerId = event.pointerId;
  if (el.petStage.hasPointerCapture(pointerId)) {
    el.petStage.releasePointerCapture(pointerId);
  }
  window.desktopPet.endDrag().then((result) => {
    if (state.sleeping && result?.moved) {
      state.sleeping = false;
      saveState();
    }
    if (result?.moved) {
      setPose(restingPose(), 0);
      showBubble("把我放在这里也可以。");
      playSound("soft");
    } else {
      const now = Date.now();
      const isDoubleClick = now - lastPetReleaseAt <= 360;
      lastPetReleaseAt = now;
      petInteraction(isDoubleClick);
    }
  });
}

el.petStage.addEventListener("pointerdown", async (event) => {
  if (event.button !== 0) return;
  event.preventDefault();
  closeFoodPicker();
  hideBubble();
  pointerDown = {
    pointerId: event.pointerId,
    screenX: event.screenX,
    screenY: event.screenY,
  };
  isDragging = true;
  document.body.classList.add("is-dragging");
  window.desktopPet.setBusy(true);
  setIgnoreMouse(false);
  try {
    el.petStage.setPointerCapture(event.pointerId);
    await window.desktopPet.startDrag();
  } catch {
    isDragging = false;
    document.body.classList.remove("is-dragging");
  }
  if (isDragging) setPose("drag", 0);
});

el.petStage.addEventListener("pointerup", endDrag);
el.petStage.addEventListener("pointercancel", endDrag);

el.petStage.addEventListener("contextmenu", (event) => {
  event.preventDefault();
  window.desktopPet.showContextMenu();
});

el.petStage.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    petInteraction();
  }
});

el.petStage.addEventListener("mouseenter", () => {
  if (!panelOpen && !isDragging) showActionRail();
});

el.petStage.addEventListener("mouseleave", () => {
  clearTimeout(actionRailTimer);
  actionRailTimer = setTimeout(hideActionRail, 650);
});

el.actionRail.addEventListener("mouseenter", () => clearTimeout(actionRailTimer));
el.actionRail.addEventListener("mouseleave", () => {
  actionRailTimer = setTimeout(hideActionRail, 300);
});

document.addEventListener("click", (event) => {
  const actionButton = event.target.closest("[data-action]");
  if (actionButton) {
    event.preventDefault();
    executeAction(actionButton.dataset.action);
    return;
  }
  const foodButton = event.target.closest("[data-food]");
  if (foodButton) {
    feedPet(foodButton.dataset.food);
    return;
  }
  const settingButton = event.target.closest("[data-setting]");
  if (settingButton) {
    toggleSetting(settingButton.dataset.setting);
    return;
  }
  const sizePreset = event.target.closest("[data-size-preset]");
  if (sizePreset) {
    const presets = {
      compact: { petSize: 170, uiScale: 0.8 },
      recommended: { petSize: 230, uiScale: 0.9 },
      large: { petSize: 300, uiScale: 1 },
    };
    const next = presets[sizePreset.dataset.sizePreset];
    if (next) {
      settings = { ...settings, ...next };
      applyAppearance();
      void window.desktopPet.updateSettings(next).then((updated) => {
        settings = { ...settings, ...updated };
        applyAppearance();
        renderSettings();
      });
    }
    return;
  }
  const tabButton = event.target.closest("[data-panel-view]");
  if (tabButton) setPanelView(tabButton.dataset.panelView);
});

document.addEventListener("input", (event) => {
  const range = event.target.closest("[data-setting-range]");
  if (!range) return;
  const key = range.dataset.settingRange;
  settings[key] = Number(range.value);
  applyAppearance();
});

document.addEventListener("change", (event) => {
  const range = event.target.closest("[data-setting-range]");
  if (!range) return;
  const key = range.dataset.settingRange;
  void persistAppearanceSetting(key, Number(range.value));
});

el.closePanelButton.addEventListener("click", () => closePanel());
el.closeBubbleButton.addEventListener("click", hideBubble);
el.openDataFolderButton.addEventListener("click", () =>
  window.desktopPet.openDataFolder(),
);
el.hidePetButton.addEventListener("click", () => window.desktopPet.hideWindow());

document.addEventListener("mousemove", updatePointerPassthrough);
document.addEventListener("mouseleave", () => {
  if (!isDragging) setIgnoreMouse(true);
});

window.addEventListener("beforeunload", () => {
  saveState();
});

window.desktopPet.onSettingsUpdated((nextSettings) => {
  settings = { ...settings, ...nextSettings };
  applyAppearance();
  renderSettings();
});

window.desktopPet.onCommand((command) => {
  switch (command) {
    case "open-panel":
      openPanel();
      break;
    case "pet":
      petInteraction();
      break;
    case "feed":
      feedPet("fish");
      break;
    case "sleep":
      toggleSleep();
      break;
    default:
      break;
  }
});

window.desktopPet.onAmbientWalk(({ duration }) => {
  if (panelOpen || isDragging || state.sleeping) return;
  walkAnimation(Math.max(600, Number(duration) || 1100));
});

setInterval(() => {
  advanceTime(Date.now());
  saveState();
  maybeLowNeedMessage();
  maybeReminder();
}, 10_000);

async function initialize() {
  settings = { ...settings, ...(await window.desktopPet.getSettings()) };
  applyAppearance();
  renderSettings();
  renderStats();
  setPose(restingPose(), 0);
  window.desktopPet.setIgnoreMouse(true);
  lastPointerPassthrough = true;
  setTimeout(() => {
    showBubble(greetingForTime(), "default", 6500);
  }, 700);
}

void initialize();
