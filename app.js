const STORAGE_KEY = 'chik_calories_state_v1';
const API_KEY_STORAGE = 'chik_gemini_api_key';

const PRESET_FOODS = [
  { name: '🥣 Борщ український зі сметаною', kcal: 260, weight: 350, p: 11, f: 12, c: 26, fiber: 5.2, sugar: 7.5, salt: 2.1 },
  { name: '🍗 Куряче філе запечене', kcal: 248, weight: 150, p: 46, f: 5, c: 0, fiber: 0, sugar: 0, salt: 0.9 },
  { name: '🍲 Гречка варена', kcal: 220, weight: 200, p: 8, f: 3, c: 42, fiber: 5.4, sugar: 0.4, salt: 0.6 },
  { name: '🍳 Яєчня з 2 яєць', kcal: 196, weight: 120, p: 14, f: 15, c: 1, fiber: 0, sugar: 0.8, salt: 0.7 },
  { name: '🥣 Вівсянка на молоці', kcal: 275, weight: 250, p: 10, f: 7, c: 43, fiber: 4.5, sugar: 8.5, salt: 0.5 },
  { name: '🥗 Салат овочевий з олією', kcal: 135, weight: 200, p: 2, f: 10, c: 9, fiber: 3.8, sugar: 4.5, salt: 0.8 },
  { name: '🥞 Сирники (3 шт)', kcal: 330, weight: 160, p: 21, f: 14, c: 29, fiber: 1.0, sugar: 12.0, salt: 0.5 },
  { name: '☕ Капучино / Лате без цукру', kcal: 110, weight: 250, p: 6, f: 6, c: 9, fiber: 0, sugar: 9.0, salt: 0.2 },
  { name: '🍌 Банан середній', kcal: 105, weight: 120, p: 1, f: 0, c: 27, fiber: 3.1, sugar: 14.4, salt: 0 },
  { name: '🍎 Яблуко', kcal: 85, weight: 170, p: 0, f: 0, c: 22, fiber: 4.1, sugar: 17.0, salt: 0 },
  { name: '🥪 Бутерброд з сиром і шинкою', kcal: 245, weight: 90, p: 12, f: 11, c: 24, fiber: 1.8, sugar: 1.5, salt: 1.4 },
  { name: '🍚 Рис відварний', kcal: 230, weight: 180, p: 5, f: 1, c: 50, fiber: 0.9, sugar: 0.2, salt: 0.5 },
  { name: '🧀 Сир кисломолочний 5%', kcal: 180, weight: 150, p: 25, f: 7, c: 3, fiber: 0, sugar: 3.0, salt: 0.2 },
  { name: '🥟 Вареники з картоплею', kcal: 390, weight: 220, p: 10, f: 11, c: 63, fiber: 3.5, sugar: 2.2, salt: 1.6 }
];

function todayStr(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function defaultProfile() {
  return {
    sex: 'male',
    age: 30,
    height: 178,
    weight: 88,
    targetWeight: 78,
    activity: 1.375,
    deficit: 500,
    goalKcal: 1850,
    goalProtein: 135,
    goalFat: 60,
    goalCarbs: 190,
    goalFiber: 28,
    goalSugar: 30,
    goalSalt: 5.0,
    goalWaterMl: 2500
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      parsed.profile = { ...defaultProfile(), ...(parsed.profile || {}) };
      parsed.days = parsed.days || {};
      parsed.weights = parsed.weights || [];
      parsed.fasting = {
        active: false,
        startTs: null,
        targetHours: 16,
        history: [],
        ...(parsed.fasting || {})
      };
      return parsed;
    }
  } catch (_) {}
  return {
    profile: defaultProfile(),
    days: {},
    weights: [],
    fasting: {
      active: false,
      startTs: null,
      targetHours: 16,
      history: []
    }
  };
}

let state = loadState();
let selectedDate = todayStr(0);
let currentPhotoThumb = null;
let baseEstimate = null;

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function getDayData(dateStr) {
  if (!state.days[dateStr]) {
    state.days[dateStr] = { meals: [], waterMl: 0 };
  }
  return state.days[dateStr];
}

function formatDateLabel(dateStr) {
  if (dateStr === todayStr(0)) return 'Сьогодні';
  if (dateStr === todayStr(-1)) return 'Вчора';
  if (dateStr === todayStr(1)) return 'Завтра';
  const [, m, d] = dateStr.split('-');
  return `${d}.${m}`;
}

function round1(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

// Fasting helper & live ticker
function getFastingStage(hours) {
  if (hours < 4) return '🍽️ Засвоєння їжі';
  if (hours < 8) return '📉 Зниження інсуліну';
  if (hours < 12) return '🔥 Витрата глікогену';
  if (hours < 16) return '⚡ Активне жироспалювання';
  return '🧬 Глибокий кетоз та автофагія';
}

function pad2(n) {
  return String(Math.floor(Math.max(0, n))).padStart(2, '0');
}

function formatDuration(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
}

function formatClockTime(ts) {
  const d = new Date(ts);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function renderFasting() {
  const f = state.fasting;
  const targetH = Number(f.targetHours) || 16;
  const eatWindow = 24 - targetH;
  document.getElementById('fastProtocolSelect').value = String(targetH);
  document.getElementById('fastTargetLabel').textContent = `Ціль: ${targetH} год (вікно їжі ${eatWindow} год)`;

  const clockEl = document.getElementById('fastClock');
  const stageEl = document.getElementById('fastStageBadge');
  const subEl = document.getElementById('fastSubText');
  const barEl = document.getElementById('fastBar');
  const btnEl = document.getElementById('fastToggleBtn');

  if (!f.active || !f.startTs) {
    clockEl.textContent = '00:00:00';
    stageEl.textContent = 'Вікно харчування / Пауза';
    stageEl.style.color = 'var(--muted)';
    subEl.textContent = `Режим ${targetH}:${eatWindow} — натисни «Почати голод» після останнього прийому їжі.`;
    barEl.style.width = '0%';
    btnEl.textContent = '▶ Почати голод';
    btnEl.classList.remove('active');
    return;
  }

  const now = Date.now();
  const elapsedMs = Math.max(0, now - f.startTs);
  const targetMs = targetH * 3600 * 1000;
  const elapsedHours = elapsedMs / 3600000;
  const pct = Math.min(100, (elapsedMs / targetMs) * 100);
  const endTs = f.startTs + targetMs;

  clockEl.textContent = formatDuration(elapsedMs);
  stageEl.textContent = getFastingStage(elapsedHours);
  stageEl.style.color = elapsedHours >= 12 ? 'var(--accent)' : '#fcd34d';
  barEl.style.width = `${pct.toFixed(1)}%`;

  if (elapsedMs < targetMs) {
    const leftMs = targetMs - elapsedMs;
    subEl.innerHTML = `Старт о <b>${formatClockTime(f.startTs)}</b> • До вікна їжі: <b>${formatDuration(leftMs)}</b> (о ${formatClockTime(endTs)})`;
  } else {
    subEl.innerHTML = `🎉 <b>Ціль ${targetH} год виконано!</b> Ти в зоні максимального жироспалювання.`;
  }

  btnEl.textContent = '⏹ Завершити голод';
  btnEl.classList.add('active');
}

// Render Main Diary View
function render() {
  document.getElementById('currentDateLabel').textContent = formatDateLabel(selectedDate);
  const apiKey = localStorage.getItem(API_KEY_STORAGE) || '';
  document.getElementById('apiNotice').style.display = apiKey ? 'none' : 'block';

  const day = getDayData(selectedDate);
  const totals = day.meals.reduce(
    (acc, m) => {
      acc.kcal += Number(m.kcal) || 0;
      acc.p += Number(m.p) || 0;
      acc.f += Number(m.f) || 0;
      acc.c += Number(m.c) || 0;
      acc.fiber += Number(m.fiber) || 0;
      acc.sugar += Number(m.sugar) || 0;
      acc.salt += Number(m.salt) || 0;
      return acc;
    },
    { kcal: 0, p: 0, f: 0, c: 0, fiber: 0, sugar: 0, salt: 0 }
  );

  const goal = state.profile.goalKcal || 1850;
  const diff = goal - totals.kcal;
  const remEl = document.getElementById('remainingKcal');
  const remLabel = document.getElementById('remainingLabel');
  if (diff >= 0) {
    remEl.textContent = Math.round(diff);
    remEl.style.color = 'var(--text)';
    remLabel.textContent = 'залишилось ккал';
  } else {
    remEl.textContent = `+${Math.round(Math.abs(diff))}`;
    remEl.style.color = 'var(--danger)';
    remLabel.textContent = 'перебір ккал';
  }

  document.getElementById('eatenKcal').textContent = Math.round(totals.kcal);
  document.getElementById('goalKcal').textContent = Math.round(goal);

  const circumference = 339.29;
  const ratio = Math.min(totals.kcal / goal, 1);
  const ring = document.getElementById('calorieRing');
  ring.style.strokeDashoffset = (circumference * (1 - ratio)).toFixed(2);
  ring.style.stroke = diff >= 0 ? 'var(--accent)' : 'var(--danger)';

  // Macros
  const gp = state.profile.goalProtein || 130;
  const gf = state.profile.goalFat || 60;
  const gc = state.profile.goalCarbs || 190;
  const gFiber = state.profile.goalFiber || 28;
  const gSugar = state.profile.goalSugar || 30;
  const gSalt = state.profile.goalSalt || 5;

  document.getElementById('proteinText').textContent = `${Math.round(totals.p)} / ${gp} г`;
  document.getElementById('fatText').textContent = `${Math.round(totals.f)} / ${gf} г`;
  document.getElementById('carbsText').textContent = `${Math.round(totals.c)} / ${gc} г`;

  document.getElementById('proteinBar').style.width = `${Math.min(100, (totals.p / gp) * 100)}%`;
  document.getElementById('fatBar').style.width = `${Math.min(100, (totals.f / gf) * 100)}%`;
  document.getElementById('carbsBar').style.width = `${Math.min(100, (totals.c / gc) * 100)}%`;

  // Fiber, Sugar, Salt
  document.getElementById('fiberText').textContent = `${round1(totals.fiber)} / ${gFiber}г`;
  document.getElementById('sugarText').textContent = `${round1(totals.sugar)} / ${gSugar}г`;
  document.getElementById('saltText').textContent = `${round1(totals.salt)} / ${gSalt}г`;

  document.getElementById('fiberBar').style.width = `${Math.min(100, (totals.fiber / gFiber) * 100)}%`;

  const sugarBar = document.getElementById('sugarBar');
  sugarBar.style.width = `${Math.min(100, (totals.sugar / gSugar) * 100)}%`;
  sugarBar.classList.toggle('bar-over', totals.sugar > gSugar);

  const saltBar = document.getElementById('saltBar');
  saltBar.style.width = `${Math.min(100, (totals.salt / gSalt) * 100)}%`;
  saltBar.classList.toggle('bar-over', totals.salt > gSalt);

  // Water Tracker
  const waterMl = day.waterMl || 0;
  const waterGoal = state.profile.goalWaterMl || 2500;
  document.getElementById('waterValue').textContent = `${(waterMl / 1000).toFixed(2)} / ${(waterGoal / 1000).toFixed(2)} л`;
  document.getElementById('waterBar').style.width = `${Math.min(100, (waterMl / waterGoal) * 100)}%`;

  // Weight
  const latestWeight = state.weights.length
    ? state.weights[state.weights.length - 1].weight
    : state.profile.weight;
  document.getElementById('currentWeightDisplay').textContent = latestWeight ? `${latestWeight} кг` : '-- кг';

  // Intermittent Fasting
  renderFasting();

  // Meals list
  const listEl = document.getElementById('mealsList');
  if (!day.meals.length) {
    listEl.innerHTML = `
      <div class="empty-state">
        Поки що порожньо.<br/>Натисни <b>«📸 Чік! Фото»</b> внизу, щоб сфоткати їжу та порахувати калорії, БЖВ, волокна, цукор і сіль!
      </div>
    `;
  } else {
    listEl.innerHTML = day.meals
      .map(
        (m) => `
        <div class="meal-item">
          ${
            isSafeDataImage(m.thumb)
              ? `<img src="${escapeHtml(m.thumb)}" class="meal-thumb" alt="" />`
              : `<div class="meal-thumb">🍽️</div>`
          }
          <div class="meal-info">
            <div class="meal-title">${escapeHtml(m.name)}</div>
            <div class="meal-macros">${Number(m.weight) ? `${Math.round(Number(m.weight))}г • ` : ''}Б:${round1(m.p)}г • Ж:${round1(m.f)}г • В:${round1(m.c)}г</div>
            <div class="meal-macros">🌿 Волокна: ${round1(m.fiber)}г • 🍬 Цукор: ${round1(m.sugar)}г • 🧂 Сіль: ${round1(m.salt)}г</div>
          </div>
          <div class="meal-right">
            <span class="meal-kcal">${Math.round(Number(m.kcal) || 0)} ккал</span>
            <button class="delete-btn" data-del="${escapeHtml(m.id)}">Видалити</button>
          </div>
        </div>
      `
      )
      .join('');

    listEl.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-del');
        day.meals = day.meals.filter((x) => x.id !== id);
        saveState();
        render();
      });
    });
  }

  renderStats();
}

function renderStats() {
  const chartEl = document.getElementById('weeklyChart');
  const goal = state.profile.goalKcal || 1850;
  const days = [];
  let sum = 0;
  let activeDays = 0;

  for (let i = -6; i <= 0; i++) {
    const dStr = todayStr(i);
    const dData = state.days[dStr];
    const kcal = dData ? dData.meals.reduce((s, m) => s + (Number(m.kcal) || 0), 0) : 0;
    if (kcal > 0) {
      sum += kcal;
      activeDays++;
    }
    days.push({ dStr, kcal });
  }

  const maxKcal = Math.max(goal * 1.15, ...days.map((d) => d.kcal), 1);
  chartEl.innerHTML = days
    .map((d) => {
      const h = Math.max(4, Math.round((d.kcal / maxKcal) * 102));
      const label = d.dStr.slice(8, 10) + '.' + d.dStr.slice(5, 7);
      const over = d.kcal > goal ? 'over' : '';
      return `
        <div class="chart-col">
          <small style="font-size:0.65rem;color:var(--muted);">${d.kcal ? Math.round(d.kcal) : ''}</small>
          <div class="chart-bar ${over}" style="height:${h}px"></div>
          <span class="chart-label">${label}</span>
        </div>
      `;
    })
    .join('');

  const avg = activeDays ? Math.round(sum / activeDays) : 0;
  document.getElementById('weeklyAvgText').textContent = `Середнє за активні дні: ${avg} ккал / ліміт ${goal} ккал`;

  // Weight dynamics
  const wSummary = document.getElementById('weightSummary');
  const currentW = state.weights.length
    ? state.weights[state.weights.length - 1].weight
    : state.profile.weight;
  const targetW = state.profile.targetWeight;
  if (currentW && targetW) {
    const toLose = (currentW - targetW).toFixed(1);
    wSummary.innerHTML =
      toLose > 0
        ? `Зараз: <b>${currentW} кг</b> → Ціль: <b>${targetW} кг</b> (залишилось скинути <b>${toLose} кг</b>)`
        : `🎉 Ціль досягнуто! Поточна вага: <b>${currentW} кг</b> (ціль ${targetW} кг)`;
  }

  const wList = document.getElementById('weightHistoryList');
  if (!state.weights.length) {
    wList.innerHTML = `<div class="empty-state" style="padding:18px;">Ще немає записів зважування.</div>`;
  } else {
    wList.innerHTML = [...state.weights]
      .reverse()
      .slice(0, 14)
      .map(
        (w) => `
        <div class="meal-item" style="padding:10px 14px;">
          <div class="meal-info">
            <div class="meal-title">${round1(w.weight)} кг</div>
            <div class="meal-macros">${escapeHtml(w.date)}</div>
          </div>
        </div>
      `
      )
      .join('');
  }

  // Fasting history
  const fList = document.getElementById('fastHistoryList');
  const fHist = state.fasting?.history || [];
  if (!fHist.length) {
    fList.innerHTML = `<div class="empty-state" style="padding:18px;">Завершених сесій інтервального голодування ще немає.</div>`;
  } else {
    fList.innerHTML = [...fHist]
      .reverse()
      .slice(0, 12)
      .map(
        (item) => `
        <div class="meal-item" style="padding:10px 14px;">
          <div class="meal-info">
            <div class="meal-title">${round1(item.hours)} год голодування ${item.completed ? '✅' : ''}</div>
            <div class="meal-macros">${escapeHtml(item.date)} • Ціль: ${round1(item.target)} год</div>
          </div>
        </div>
      `
      )
      .join('');
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeDataImage(str) {
  return typeof str === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(str);
}

// Image resize & compress for fast mobile upload + small localStorage thumbnail
function compressImage(file, maxDim = 960, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const fullDataUrl = canvas.toDataURL('image/jpeg', quality);

        const thumbCanvas = document.createElement('canvas');
        const tSize = 110;
        thumbCanvas.width = tSize;
        thumbCanvas.height = tSize;
        const tCtx = thumbCanvas.getContext('2d');
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        tCtx.drawImage(img, sx, sy, minSide, minSide, 0, 0, tSize, tSize);
        const thumbDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.65);

        resolve({
          base64: fullDataUrl.split(',')[1],
          mimeType: 'image/jpeg',
          previewUrl: fullDataUrl,
          thumbUrl: thumbDataUrl
        });
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function analyzeWithGemini({ imageBase64, mimeType, textPrompt }) {
  const apiKey = (localStorage.getItem(API_KEY_STORAGE) || '').trim();
  if (!apiKey) {
    throw new Error('NO_API_KEY');
  }

  const parts = [];
  if (imageBase64) {
    parts.push({
      inline_data: {
        mime_type: mimeType || 'image/jpeg',
        data: imageBase64
      }
    });
  }

  const systemInstruction = `Ти експерт-дієтолог. Оціни страву на фото або за описом українською мовою.
Поверни СУВОРО JSON об'єкт без markdown з полями:
{
  "name": "Коротка назва страви українською з емодзі",
  "weight": число_грамів_порції,
  "kcal": число_калорій_усієї_порції,
  "p": число_грамів_білків,
  "f": число_грамів_жирів,
  "c": число_грамів_вуглеводів,
  "fiber": число_грамів_харчових_волокон_клітковини,
  "sugar": число_грамів_цукру,
  "salt": число_грамів_солі
}
Будь реалістичним щодо розміру порції на тарілці, прихованих жирів (олія, соус), цукру та солі.`;

  parts.push({
    text: textPrompt
      ? `${systemInstruction}\nДодатковий опис від користувача: ${textPrompt}`
      : systemInstruction
  });

  const resp = await fetch(
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.2
        }
      })
    }
  );

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Помилка Gemini API (${resp.status}): перевір ключ у налаштуваннях. ${errText.slice(0, 120)}`);
  }

  const data = await resp.json();
  const rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawJson) throw new Error('Не вдалося розпізнати відповідь AI.');
  return JSON.parse(rawJson);
}

function applyEstimateToForm(est) {
  baseEstimate = {
    weight: Math.round(Number(est.weight) || 250),
    kcal: Math.round(Number(est.kcal) || 0),
    p: round1(est.p),
    f: round1(est.f),
    c: round1(est.c),
    fiber: round1(est.fiber),
    sugar: round1(est.sugar),
    salt: round1(est.salt)
  };
  document.getElementById('mealNameInput').value = est.name || '';
  document.getElementById('mealWeightInput').value = baseEstimate.weight;
  document.getElementById('mealKcalInput').value = baseEstimate.kcal;
  document.getElementById('mealProteinInput').value = baseEstimate.p;
  document.getElementById('mealFatInput').value = baseEstimate.f;
  document.getElementById('mealCarbsInput').value = baseEstimate.c;
  document.getElementById('mealFiberInput').value = baseEstimate.fiber;
  document.getElementById('mealSugarInput').value = baseEstimate.sugar;
  document.getElementById('mealSaltInput').value = baseEstimate.salt;

  const slider = document.getElementById('portionSlider');
  slider.value = '1';
  document.getElementById('portionScaleLabel').textContent = '1.0x';
  document.getElementById('mealGramsLabel').textContent = baseEstimate.weight;
  document.getElementById('portionMultiplierWrap').style.display = 'block';
}

function openMealModal(reset = true) {
  if (reset) {
    currentPhotoThumb = null;
    baseEstimate = null;
    document.getElementById('photoPreview').style.display = 'none';
    document.getElementById('aiLoadingBanner').style.display = 'none';
    document.getElementById('aiErrorBanner').style.display = 'none';
    document.getElementById('portionMultiplierWrap').style.display = 'none';
    document.getElementById('mealNameInput').value = '';
    document.getElementById('mealWeightInput').value = '';
    document.getElementById('mealKcalInput').value = '';
    document.getElementById('mealProteinInput').value = '';
    document.getElementById('mealFatInput').value = '';
    document.getElementById('mealCarbsInput').value = '';
    document.getElementById('mealFiberInput').value = '';
    document.getElementById('mealSugarInput').value = '';
    document.getElementById('mealSaltInput').value = '';
  }
  document.getElementById('mealModal').classList.add('open');
}

function closeMealModal() {
  document.getElementById('mealModal').classList.remove('open');
}

async function handleImageSelected(file) {
  if (!file) return;
  openMealModal(true);
  const errBanner = document.getElementById('aiErrorBanner');
  const loadingBanner = document.getElementById('aiLoadingBanner');

  try {
    const imgData = await compressImage(file);
    currentPhotoThumb = imgData.thumbUrl;
    const preview = document.getElementById('photoPreview');
    preview.src = imgData.previewUrl;
    preview.style.display = 'block';

    loadingBanner.style.display = 'block';
    const est = await analyzeWithGemini({
      imageBase64: imgData.base64,
      mimeType: imgData.mimeType
    });
    loadingBanner.style.display = 'none';
    applyEstimateToForm(est);
  } catch (err) {
    loadingBanner.style.display = 'none';
    errBanner.style.display = 'block';
    if (err.message === 'NO_API_KEY') {
      errBanner.innerHTML =
        'Фото збережено! Щоб AI сам рахував калорії, волокна, цукор і сіль по фото, встав безкоштовний ключ Gemini у вкладці <b>⚙️ Ціль</b> — або обери страву зі списку нижче.';
    } else {
      errBanner.textContent = err.message;
    }
  }
}

// Init UI Events
function init() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  // Live 1s timer for Intermittent Fasting
  setInterval(() => {
    if (state.fasting && state.fasting.active) {
      renderFasting();
    }
  }, 1000);

  // Populate presets
  const chipsEl = document.getElementById('presetChips');
  chipsEl.innerHTML = PRESET_FOODS.map(
    (item, idx) => `<button type="button" class="chip" data-preset="${idx}">${item.name}</button>`
  ).join('');
  chipsEl.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = PRESET_FOODS[Number(btn.getAttribute('data-preset'))];
      applyEstimateToForm(item);
    });
  });

  // Portion slider scaling
  document.getElementById('portionSlider').addEventListener('input', (e) => {
    if (!baseEstimate) return;
    const scale = parseFloat(e.target.value);
    document.getElementById('portionScaleLabel').textContent = `${scale.toFixed(2)}x`;
    const w = Math.round(baseEstimate.weight * scale);
    document.getElementById('mealGramsLabel').textContent = w;
    document.getElementById('mealWeightInput').value = w;
    document.getElementById('mealKcalInput').value = Math.round(baseEstimate.kcal * scale);
    document.getElementById('mealProteinInput').value = round1(baseEstimate.p * scale);
    document.getElementById('mealFatInput').value = round1(baseEstimate.f * scale);
    document.getElementById('mealCarbsInput').value = round1(baseEstimate.c * scale);
    document.getElementById('mealFiberInput').value = round1(baseEstimate.fiber * scale);
    document.getElementById('mealSugarInput').value = round1(baseEstimate.sugar * scale);
    document.getElementById('mealSaltInput').value = round1(baseEstimate.salt * scale);
  });

  // Date navigation
  document.getElementById('prevDayBtn').addEventListener('click', () => {
    const d = new Date(selectedDate + 'T12:00:00');
    d.setDate(d.getDate() - 1);
    selectedDate = d.toISOString().slice(0, 10);
    render();
  });
  document.getElementById('nextDayBtn').addEventListener('click', () => {
    const d = new Date(selectedDate + 'T12:00:00');
    d.setDate(d.getDate() + 1);
    selectedDate = d.toISOString().slice(0, 10);
    render();
  });

  // Tabs
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(btn.dataset.target).classList.add('active');
      render();
    });
  });

  // Camera Snap FAB
  const cameraInput = document.getElementById('cameraInput');
  const galleryInput = document.getElementById('galleryInput');

  document.getElementById('snapFabBtn').addEventListener('click', () => {
    cameraInput.value = '';
    cameraInput.click();
  });
  document.getElementById('retakeCameraBtn').addEventListener('click', () => {
    cameraInput.value = '';
    cameraInput.click();
  });
  document.getElementById('pickGalleryBtn').addEventListener('click', () => {
    galleryInput.value = '';
    galleryInput.click();
  });

  cameraInput.addEventListener('change', (e) => handleImageSelected(e.target.files[0]));
  galleryInput.addEventListener('change', (e) => handleImageSelected(e.target.files[0]));

  // AI Analyze by text description
  document.getElementById('aiTextAnalyzeBtn').addEventListener('click', async () => {
    const desc = document.getElementById('mealNameInput').value.trim();
    const errBanner = document.getElementById('aiErrorBanner');
    const loadingBanner = document.getElementById('aiLoadingBanner');
    errBanner.style.display = 'none';
    if (!desc) {
      errBanner.style.display = 'block';
      errBanner.textContent = 'Напиши в полі назви що ти з’їв (напр. "2 сирники зі сметаною і лате") та натисни ✨ AI за описом.';
      return;
    }
    try {
      loadingBanner.style.display = 'block';
      const est = await analyzeWithGemini({ textPrompt: desc });
      loadingBanner.style.display = 'none';
      applyEstimateToForm(est);
    } catch (err) {
      loadingBanner.style.display = 'none';
      errBanner.style.display = 'block';
      errBanner.innerHTML =
        err.message === 'NO_API_KEY'
          ? 'Додай безкоштовний Gemini API ключ у вкладці <b>⚙️ Ціль</b> для AI-підрахунку.'
          : err.message;
    }
  });

  // Manual open & save meal
  document.getElementById('manualAddBtn').addEventListener('click', () => openMealModal(true));
  document.getElementById('closeModalBtn').addEventListener('click', closeMealModal);

  document.getElementById('saveMealBtn').addEventListener('click', () => {
    const name = document.getElementById('mealNameInput').value.trim() || 'Прийом їжі';
    const kcal = Number(document.getElementById('mealKcalInput').value) || 0;
    const weight = Number(document.getElementById('mealWeightInput').value) || 0;
    const p = round1(document.getElementById('mealProteinInput').value);
    const f = round1(document.getElementById('mealFatInput').value);
    const c = round1(document.getElementById('mealCarbsInput').value);
    const fiber = round1(document.getElementById('mealFiberInput').value);
    const sugar = round1(document.getElementById('mealSugarInput').value);
    const salt = round1(document.getElementById('mealSaltInput').value);

    const day = getDayData(selectedDate);
    day.meals.unshift({
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name,
      kcal,
      weight,
      p,
      f,
      c,
      fiber,
      sugar,
      salt,
      thumb: currentPhotoThumb,
      ts: Date.now()
    });
    saveState();
    closeMealModal();
    render();
  });

  // Water tracker buttons
  document.getElementById('waterBtn').addEventListener('click', () => {
    const day = getDayData(selectedDate);
    day.waterMl = (day.waterMl || 0) + 250;
    saveState();
    render();
  });
  document.getElementById('water500Btn').addEventListener('click', () => {
    const day = getDayData(selectedDate);
    day.waterMl = (day.waterMl || 0) + 500;
    saveState();
    render();
  });
  document.getElementById('waterMinusBtn').addEventListener('click', () => {
    const day = getDayData(selectedDate);
    day.waterMl = Math.max(0, (day.waterMl || 0) - 250);
    saveState();
    render();
  });

  // Intermittent Fasting events
  document.getElementById('fastProtocolSelect').addEventListener('change', (e) => {
    state.fasting.targetHours = Number(e.target.value) || 16;
    saveState();
    renderFasting();
  });

  document.getElementById('fastToggleBtn').addEventListener('click', () => {
    if (!state.fasting.active) {
      state.fasting.active = true;
      state.fasting.startTs = Date.now();
    } else {
      const elapsedH = round1((Date.now() - (state.fasting.startTs || Date.now())) / 3600000);
      if (elapsedH >= 0.1) {
        state.fasting.history = state.fasting.history || [];
        state.fasting.history.push({
          date: todayStr(0),
          hours: elapsedH,
          target: state.fasting.targetHours || 16,
          completed: elapsedH >= (state.fasting.targetHours || 16)
        });
      }
      state.fasting.active = false;
      state.fasting.startTs = null;
    }
    saveState();
    render();
  });

  // Weight modal
  const weightModal = document.getElementById('weightModal');
  const openW = () => {
    const cur = state.weights.length
      ? state.weights[state.weights.length - 1].weight
      : state.profile.weight;
    document.getElementById('newWeightInput').value = cur || '';
    weightModal.classList.add('open');
  };
  document.getElementById('quickWeightBtn').addEventListener('click', openW);
  document.getElementById('logWeightBtn').addEventListener('click', openW);
  document.getElementById('closeWeightModalBtn').addEventListener('click', () => weightModal.classList.remove('open'));

  document.getElementById('saveWeightEntryBtn').addEventListener('click', () => {
    const val = parseFloat(document.getElementById('newWeightInput').value);
    if (!val || val < 25 || val > 350) return;
    state.weights.push({ date: selectedDate, weight: Number(val.toFixed(1)) });
    state.profile.weight = Number(val.toFixed(1));
    document.getElementById('calcWeight').value = state.profile.weight;
    saveState();
    weightModal.classList.remove('open');
    render();
  });

  // Settings & Deficit Calculator populate
  document.getElementById('geminiKeyInput').value = localStorage.getItem(API_KEY_STORAGE) || '';
  document.getElementById('saveKeyBtn').addEventListener('click', () => {
    const val = document.getElementById('geminiKeyInput').value.trim();
    if (val) {
      localStorage.setItem(API_KEY_STORAGE, val);
      alert('✅ Ключ збережено! Тепер кнопка «📸 Чік! Фото» автоматично рахуватиме калорії, БЖВ, волокна, цукор і сіль.');
    } else {
      localStorage.removeItem(API_KEY_STORAGE);
    }
    render();
  });

  const p = state.profile;
  document.getElementById('calcSex').value = p.sex || 'male';
  document.getElementById('calcAge').value = p.age || 30;
  document.getElementById('calcHeight').value = p.height || 178;
  document.getElementById('calcWeight').value = p.weight || 88;
  document.getElementById('calcTargetWeight').value = p.targetWeight || 78;
  document.getElementById('calcActivity').value = String(p.activity || 1.375);
  document.getElementById('calcDeficit').value = String(p.deficit || 500);

  document.getElementById('calcApplyBtn').addEventListener('click', () => {
    const sex = document.getElementById('calcSex').value;
    const age = Number(document.getElementById('calcAge').value) || 30;
    const height = Number(document.getElementById('calcHeight').value) || 175;
    const weight = Number(document.getElementById('calcWeight').value) || 80;
    const targetWeight = Number(document.getElementById('calcTargetWeight').value) || 75;
    const activity = parseFloat(document.getElementById('calcActivity').value) || 1.375;
    const deficit = Number(document.getElementById('calcDeficit').value) || 500;

    const bmr =
      sex === 'male'
        ? 10 * weight + 6.25 * height - 5 * age + 5
        : 10 * weight + 6.25 * height - 5 * age - 161;
    const tdee = bmr * activity;
    const minSafe = sex === 'male' ? 1400 : 1200;
    const goalKcal = Math.max(minSafe, Math.round(tdee - deficit));

    const goalProtein = Math.round(Math.min(weight, targetWeight > 0 ? targetWeight * 1.8 : weight * 1.6));
    const goalFat = Math.round((goalKcal * 0.27) / 9);
    const goalCarbs = Math.max(50, Math.round((goalKcal - goalProtein * 4 - goalFat * 9) / 4));
    const goalFiber = Math.max(25, Math.round((goalKcal / 1000) * 14));
    const goalSugar = 30;
    const goalSalt = 5.0;
    const goalWaterMl = Math.max(2000, Math.round((weight * 32) / 100) * 100);

    state.profile = {
      sex,
      age,
      height,
      weight,
      targetWeight,
      activity,
      deficit,
      goalKcal,
      goalProtein,
      goalFat,
      goalCarbs,
      goalFiber,
      goalSugar,
      goalSalt,
      goalWaterMl
    };
    saveState();
    render();
    alert(
      `🎯 Оновлено норму для схуднення:\n• ${goalKcal} ккал (Б: ${goalProtein}г, Ж: ${goalFat}г, В: ${goalCarbs}г)\n• Волокна: ${goalFiber}г | Ліміт цукру: ${goalSugar}г | Ліміт солі: ${goalSalt}г\n• Вода: ${(goalWaterMl / 1000).toFixed(1)} л/день`
    );
  });

  // Backup Export / Import
  document.getElementById('exportDataBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chik-calories-backup-${todayStr(0)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  const importInput = document.getElementById('importFileInput');
  document.getElementById('importDataBtn').addEventListener('click', () => importInput.click());
  importInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (parsed && parsed.profile && parsed.days) {
          state = {
            ...parsed,
            profile: { ...defaultProfile(), ...parsed.profile },
            fasting: { active: false, startTs: null, targetHours: 16, history: [], ...(parsed.fasting || {}) }
          };
          saveState();
          render();
          alert('✅ Дані успішно відновлено!');
        }
      } catch (_) {
        alert('Помилка читання файлу бекапу.');
      }
    };
    reader.readAsText(file);
  });

  render();
}

init();
