import { DEFAULT_CARDS } from './cards-data.js';
import { downloadCardPng, isLightHex } from './exporter.js';

const STORAGE_KEY = 'ai_style_cards_config_v8';
const DB_NAME = 'ai_style_cards_media_v1';
const STORE_NAME = 'images';

// ==================== IndexedDB Media Store ====================
function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function dbGetAll() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const result = {};
    const cursorReq = store.openCursor();
    cursorReq.onsuccess = (e) => {
      const cursor = e.target.result;
      if (cursor) {
        result[cursor.key] = cursor.value;
        cursor.continue();
      } else {
        resolve(result);
      }
    };
    cursorReq.onerror = () => reject(cursorReq.error);
  });
}

async function dbSet(key, value) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function dbDelete(key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ==================== App State ====================
function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function loadCards() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return deepClone(DEFAULT_CARDS);
    const parsed = JSON.parse(saved);
    if (Array.isArray(parsed) && parsed.length === DEFAULT_CARDS.length && parsed.every((c) => c && typeof c === 'object' && c.id && Array.isArray(c.subSlots))) {
      return parsed;
    }
  } catch (e) {
    console.warn('Config load failed, using defaults', e);
  }
  return deepClone(DEFAULT_CARDS);
}

const state = {
  cards: loadCards(),
  uploadedMedia: {},
  manifestMedia: {},
  view: 'carousel',
  carouselScale: 'fit',
  carouselIndex: 0,
  filter: 'all',
  focusId: '01',
  pureMode: false,
  pendingUploadTarget: null,
};

function saveCards() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.cards));
  } catch (e) {
    console.warn('Could not save config', e);
  }
}

const V6_ID_TO_FILE = {
  '01': 'image4.jpeg',   // 波普涂鸦美漫
  '02': 'image10.jpeg',  // 蜡笔肌理3D
  '03': 'image1.jpeg',   // 皮克斯电影风
  '04': 'image111.jpeg', // 搪胶质感风
  '05': 'image3.jpeg',   // 梦工厂夸张喜剧
  '06': 'image2.jpeg',   // 迪士尼动画3D
  '07': 'image6.jpeg',   // 手捏黏土定格
  '08': 'image7.jpeg',   // 缝线布偶舞台3D
  '09': 'image9.jpeg',   // 水彩晕染3D
  '10': 'image8.jpeg',   // 积木颗粒拼装风
};

function getCardStableKey(card) {
  return card?.fileName || card?.title || card?.id;
}

function getMediaKey(card, type, slotIdx = null) {
  const base = `style:${getCardStableKey(card)}`;
  return type === 'main' ? `${base}:main` : `${base}:sub:${slotIdx}`;
}

function getResolvedImages(card) {
  const mainKey = getMediaKey(card, 'main');
  const legacyMainKey = `${card.id}:main`;
  const main = state.uploadedMedia[mainKey] || state.manifestMedia[mainKey] || state.manifestMedia[legacyMainKey] || card.mainImage;
  const subs = card.subSlots.map((slot, idx) => {
    const k = getMediaKey(card, 'sub', idx);
    const legacyK = `${card.id}:sub:${idx}`;
    return state.uploadedMedia[k] || state.manifestMedia[k] || state.manifestMedia[legacyK] || slot.image || null;
  });
  return { main, subs };
}

function countFilledSubs() {
  let count = 0;
  for (const card of state.cards) {
    const { subs } = getResolvedImages(card);
    for (const s of subs) {
      if (s) count++;
    }
  }
  return count;
}

// ==================== Toast ====================
let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

// ==================== File Upload Helper ====================
function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function applyImageFile(cardId, type, slotIdx, file) {
  if (!file || !file.type.startsWith('image/')) {
    showToast('请上传有效的图片文件 (JPG / PNG / WebP)');
    return;
  }
  const card = state.cards.find((c) => c.id === cardId);
  if (!card) return;
  const dataUrl = await readFileAsDataURL(file);
  const key = getMediaKey(card, type, slotIdx);
  state.uploadedMedia[key] = dataUrl;
  await dbSet(key, dataUrl);
  render();
  showToast(type === 'main' ? `已更新 ${card.id} 号主图` : `已填入 ${card.id} 号卡 · 第 0${slotIdx + 1} 张延伸图`);
}

function triggerFilePicker(cardId, type, slotIdx = null) {
  state.pendingUploadTarget = { cardId, type, slotIdx };
  const input = document.getElementById('hiddenFileInput');
  input.value = '';
  input.click();
}

function bindDropZone(el, cardId, type, slotIdx = null) {
  el.addEventListener('dragover', (e) => {
    e.preventDefault();
    el.classList.add('drag-over');
  });
  el.addEventListener('dragleave', () => {
    el.classList.remove('drag-over');
  });
  el.addEventListener('drop', async (e) => {
    e.preventDefault();
    el.classList.remove('drag-over');
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      await applyImageFile(cardId, type, slotIdx, file);
    }
  });
}

// ==================== Card DOM Builder (Original 450x1125 Specimen) ====================
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function createStyleCardElement(card) {
  const pt = card.paletteTheme;
  const resolved = getResolvedImages(card);
  const accentInk = isLightHex(pt.accent) ? '#14151C' : '#FFFFFF';
  const el = document.createElement('article');
  el.className = 'style-card';
  el.dataset.id = card.id;
  el.dataset.theme = card.theme;

  el.style.setProperty('--bg', pt.bg);
  el.style.setProperty('--surface', pt.surface);
  el.style.setProperty('--surface-deep', pt.surfaceDeep);
  el.style.setProperty('--border', pt.border);
  el.style.setProperty('--text', pt.text);
  el.style.setProperty('--text-sub', pt.textSub);
  el.style.setProperty('--text-muted', pt.textMuted);
  el.style.setProperty('--accent', pt.accent);
  el.style.setProperty('--accent-ink', accentInk);
  el.style.setProperty('--accent-2', pt.accent2);
  el.style.setProperty('--badge-bg', pt.badgeBg);
  el.style.setProperty('--badge-text', pt.badgeText);

  const modelSpec = card.specs[0]?.value || 'Nano Banana';
  const styleSpec = card.specs[1]?.value || card.enTag;
  const lightSpec = card.specs[2]?.value || '';
  const ratioSpec = card.specs[3]?.value || '16:9 / 3:4';

  const tags = (card.subtitle || '')
    .split(/[·•]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 3);

  const tagsHtml = tags
    .map((t) => `<span class="style-tag-chip"># ${escapeHtml(t)}</span>`)
    .join('');

  const totalPct = card.colors.reduce((sum, c) => sum + Number(c.pct || 0), 0) || 100;
  const rW = 414;
  const rH = 28;
  const slant = 12; // forward-leaning diagonal cut offset
  const halfSlant = slant / 2;
  const clipId = `ribbon-clip-${card.id}`;

  let bounds = [0];
  let acc = 0;
  for (let i = 0; i < card.colors.length; i++) {
    acc += (Number(card.colors[i].pct || 0) / totalPct) * rW;
    bounds.push(acc);
  }
  bounds[bounds.length - 1] = rW;

  const polyParts = [];
  const leaderParts = [];
  const labelParts = [];

  for (let i = 0; i < card.colors.length; i++) {
    const c = card.colors[i];
    const x0 = bounds[i];
    const x1 = bounds[i + 1];
    const x0Top = i === 0 ? 0 : x0 + halfSlant;
    const x0Bot = i === 0 ? 0 : x0 - halfSlant;
    const x1Top = i === card.colors.length - 1 ? rW : x1 + halfSlant;
    const x1Bot = i === card.colors.length - 1 ? rW : x1 - halfSlant;
    const cxMid = (x0Top + x1Top + x0Bot + x1Bot) / 4;
    const fg = isLightHex(c.hex) ? '#1a1816' : '#ffffff';

    polyParts.push(
      `<polygon points="${x0Top.toFixed(1)},0 ${x1Top.toFixed(1)},0 ${x1Bot.toFixed(1)},${rH} ${x0Bot.toFixed(1)},${rH}" fill="${escapeHtml(c.hex)}" />`
    );
    if (i > 0) {
      polyParts.push(
        `<line x1="${x0Top.toFixed(1)}" y1="-1" x2="${x0Bot.toFixed(1)}" y2="${rH + 1}" stroke="${escapeHtml(pt.bg)}" stroke-width="2.2" />`
      );
    }
    polyParts.push(
      `<text x="${cxMid.toFixed(1)}" y="${(rH / 2 + 0.5).toFixed(1)}" fill="${fg}" font-family="JetBrains Mono, SF Mono, Menlo, monospace" font-size="9" font-weight="700" text-anchor="middle" dominant-baseline="middle">${escapeHtml(c.pct)}%</text>`
    );

    const colCenter = ((i + 0.5) * rW) / card.colors.length;
    const botMid = Math.max(8, Math.min(rW - 8, (x0Bot + x1Bot) / 2));
    const dotStroke = card.theme === 'light' ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.24)';
    leaderParts.push(
      `<circle cx="${botMid.toFixed(1)}" cy="${rH + 3}" r="2.3" fill="${escapeHtml(c.hex)}" stroke="${dotStroke}" stroke-width="0.7" />` +
      `<path d="M ${botMid.toFixed(1)} ${rH + 5.3} L ${botMid.toFixed(1)} ${rH + 10} L ${colCenter.toFixed(1)} ${rH + 14} L ${colCenter.toFixed(1)} ${rH + 18}" fill="none" stroke="${escapeHtml(pt.textMuted)}" stroke-opacity="0.52" stroke-width="0.9" />`
    );

    labelParts.push(`
      <div class="ribbon-label-item">
        <div class="ribbon-name-row">
          <span class="ribbon-dot" style="background:${escapeHtml(c.hex)}"></span>
          <span class="ribbon-name">${escapeHtml(c.name)}</span>
        </div>
        <div class="ribbon-hex">${escapeHtml(c.hex.toUpperCase())}</div>
      </div>`);
  }

  const swatchesHtml = `
    <div class="ribbon-palette">
      <svg class="ribbon-svg" viewBox="0 0 ${rW} 46" preserveAspectRatio="none">
        <defs>
          <clipPath id="${clipId}">
            <rect x="0" y="0" width="${rW}" height="${rH}" rx="6" ry="6" />
          </clipPath>
        </defs>
        <g clip-path="url(#${clipId})">
          ${polyParts.join('')}
        </g>
        <rect x="0.5" y="0.5" width="${rW - 1}" height="${rH - 1}" rx="5.5" ry="5.5" fill="none" stroke="${card.theme === 'light' ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)'}" />
        ${leaderParts.join('')}
      </svg>
      <div class="ribbon-labels">${labelParts.join('')}</div>
    </div>`;

  const craftHtml = card.features
    .map(
      (f, idx) => `
      <div class="craft-item">
        <span class="craft-idx">0${idx + 1}</span>
        <span class="craft-key">${escapeHtml(f.key)}</span>
        <span class="craft-desc">${escapeHtml(f.desc)}</span>
      </div>`
    )
    .join('');

  const extHtml = card.subSlots
    .map((slot, idx) => {
      const src = resolved.subs[idx];
      return `
      <div class="ext-card ${src ? '' : 'is-empty'}" data-slot="${idx}" title="点击或拖入上传第 ${slot.id} 张延伸图">
        <div class="ext-media">
          ${
            src
              ? `<img src="${src}" alt="${escapeHtml(slot.label)}" style="object-position:${slot.focalX ?? 50}% ${slot.focalY ?? 25}%" />`
              : `<div class="ext-empty">
                  <div class="ext-empty-plus">+</div>
                  <div class="ext-empty-hint">待补跨角色图</div>
                </div>`
          }
        </div>
        <div class="ext-footer">
          <span class="ext-name">${escapeHtml(slot.label)}</span>
          <span class="ext-code">No.${escapeHtml(slot.id)}</span>
        </div>
      </div>`;
    })
    .join('');

  const zoom = card.heroZoom || 1;
  const imgTransform = zoom !== 1 ? `transform:scale(${zoom});` : '';

  el.innerHTML = `
    <div class="card-hero" title="点击或拖入图片替换主图">
      <img class="card-hero-img" src="${resolved.main}" alt="${escapeHtml(card.title)}" style="object-position:${card.heroFocalX}% ${card.heroFocalY}%;${imgTransform}" />
      <div class="card-hero-top-scrim"></div>
      <div class="card-hero-fade"></div>
      <div class="card-top-bar">
        <span class="card-status-dot"></span>
        <div class="card-en-tag">${escapeHtml(card.enTag)}</div>
      </div>
      <div class="hero-title-block">
        <div class="hero-title-left">
          <h2 class="hero-title">${escapeHtml(card.title)}</h2>
          <p class="hero-subtitle">${escapeHtml(card.subtitle)}</p>
        </div>
        <div class="hero-index">${escapeHtml(card.id)}</div>
      </div>
      <div class="hero-replace-hint">点击或拖入替换主图</div>
    </div>

    <div class="card-body">
      <section class="card-swatches">
        <div class="sec-label-row">
          <span class="sec-label-left"><span class="sec-label-bar"></span>色彩配方</span>
          <span class="sec-label-en">COLOR FORMULA</span>
        </div>
        ${swatchesHtml}
      </section>

      <section class="card-craft">
        <div class="sec-label-row">
          <span class="sec-label-left"><span class="sec-label-bar"></span>质感拆解</span>
          <span class="sec-label-en">CRAFT BREAKDOWN</span>
        </div>
        <div class="craft-timeline">${craftHtml}</div>
      </section>

      <section class="card-extensions">
        <div class="sec-label-row">
          <span class="sec-label-left"><span class="sec-label-bar"></span>同风格延伸测试</span>
          <span class="sec-label-en">STYLE EXTENSIONS · 3:4</span>
        </div>
        <div class="ext-grid">${extHtml}</div>
      </section>

      <section class="card-recipe">
        <div class="recipe-top">
          <div class="recipe-head">
            <span class="recipe-title">复现指令配方</span>
            <span class="recipe-meta">${escapeHtml(card.promptHint)}</span>
          </div>
          <div class="recipe-body">${escapeHtml(card.promptBody)}</div>
        </div>
        <div class="ticket-perforation">
          <span class="ticket-notch left"></span>
          <span class="ticket-notch right"></span>
        </div>
        <div class="recipe-bottom">
          <div class="recipe-tags">${escapeHtml(card.promptParams)}</div>
        </div>
      </section>
    </div>

    <footer class="card-footer">
      <span class="footer-left">${escapeHtml(modelSpec)}  ·  ${escapeHtml(styleSpec)}</span>
      <span class="footer-right">STYLE SPECIMEN · ${escapeHtml(card.id)}/10</span>
    </footer>
  `;

  // Bind Hero click & drop
  const heroEl = el.querySelector('.card-hero');
  heroEl.addEventListener('click', () => triggerFilePicker(card.id, 'main'));
  bindDropZone(heroEl, card.id, 'main');

  // Bind Sub-slot click & drop
  el.querySelectorAll('.ext-card').forEach((slotEl) => {
    const idx = Number(slotEl.dataset.slot);
    slotEl.addEventListener('click', () => triggerFilePicker(card.id, 'sub', idx));
    bindDropZone(slotEl, card.id, 'sub', idx);
  });

  return el;
}

// ==================== Single-Row 2px Carousel Renderer ====================
function getEffectiveCarouselScale() {
  if (state.carouselScale !== 'fit') {
    return Number(state.carouselScale) || 0.6;
  }
  const availableH = Math.max(460, window.innerHeight - 230);
  return Math.max(0.42, Math.min(0.85, Number((availableH / 1125).toFixed(3))));
}

let carouselAbort = null;

function renderCarousel() {
  if (carouselAbort) {
    carouselAbort.abort();
  }
  carouselAbort = new AbortController();
  const { signal } = carouselAbort;

  const stage = document.getElementById('carouselStage');
  stage.innerHTML = '';

  const filtered = state.cards.filter((c) => state.filter === 'all' || c.theme === state.filter);
  const scale = getEffectiveCarouselScale();
  stage.style.setProperty('--c-scale', String(scale));

  if (state.carouselIndex >= filtered.length) {
    state.carouselIndex = 0;
  }

  const bar = document.createElement('div');
  bar.className = 'carousel-bar';

  const jumps = document.createElement('div');
  jumps.className = 'carousel-jumps';
  filtered.forEach((card, idx) => {
    const shortTitle = card.title.replace(/(电影风|夸张喜剧|动画3D|肌理3D|舞台3D|晕染3D|质感风|拼装风|涂鸦美漫|黏土定格)$/, '');
    const pill = document.createElement('button');
    pill.className = `carousel-jump-pill ${idx === state.carouselIndex ? 'active' : ''}`;
    pill.dataset.cidx = String(idx);
    pill.innerHTML = `<span class="pill-num">${card.id}</span><span>${escapeHtml(shortTitle || card.title)}</span>`;
    pill.addEventListener('click', () => scrollToCard(idx));
    jumps.appendChild(pill);
  });

  const meta = document.createElement('div');
  meta.className = 'carousel-meta-controls';

  const scaleGroup = document.createElement('div');
  scaleGroup.className = 'seg-group';
  const scales = [
    { val: 'fit', label: '适屏' },
    { val: '0.55', label: '55%' },
    { val: '0.75', label: '75%' },
    { val: '1', label: '100%' },
  ];
  scales.forEach((sc) => {
    const b = document.createElement('button');
    b.className = `seg-btn ${String(state.carouselScale) === sc.val ? 'active' : ''}`;
    b.textContent = sc.label;
    b.addEventListener('click', () => {
      state.carouselScale = sc.val;
      const newScale = getEffectiveCarouselScale();
      stage.style.setProperty('--c-scale', String(newScale));
      scaleGroup.querySelectorAll('.seg-btn').forEach((btn) => btn.classList.remove('active'));
      b.classList.add('active');
      scrollToCard(state.carouselIndex, false);
    });
    scaleGroup.appendChild(b);
  });

  const counter = document.createElement('span');
  counter.className = 'carousel-counter';
  counter.textContent = `${String(state.carouselIndex + 1).padStart(2, '0')} / ${String(filtered.length).padStart(2, '0')}`;

  const prevBarBtn = document.createElement('button');
  prevBarBtn.className = 'mini-btn';
  prevBarBtn.textContent = '‹ 上一张';
  prevBarBtn.addEventListener('click', () => scrollToCard(state.carouselIndex - 1));

  const nextBarBtn = document.createElement('button');
  nextBarBtn.className = 'mini-btn';
  nextBarBtn.textContent = '下一张 ›';
  nextBarBtn.addEventListener('click', () => scrollToCard(state.carouselIndex + 1));

  meta.appendChild(prevBarBtn);
  meta.appendChild(counter);
  meta.appendChild(nextBarBtn);
  meta.appendChild(scaleGroup);

  bar.appendChild(jumps);
  bar.appendChild(meta);

  const wrap = document.createElement('div');
  wrap.className = 'carousel-viewport-wrap';

  const prevFloat = document.createElement('button');
  prevFloat.className = 'carousel-nav-btn prev';
  prevFloat.setAttribute('aria-label', '上一张');
  prevFloat.textContent = '‹';

  const nextFloat = document.createElement('button');
  nextFloat.className = 'carousel-nav-btn next';
  nextFloat.setAttribute('aria-label', '下一张');
  nextFloat.textContent = '›';

  const viewport = document.createElement('div');
  viewport.className = 'carousel-viewport';

  const track = document.createElement('div');
  track.className = 'carousel-track';

  filtered.forEach((card, idx) => {
    const item = document.createElement('div');
    item.className = 'carousel-card-item';
    item.dataset.cidx = String(idx);

    const toolbar = document.createElement('div');
    toolbar.className = 'carousel-card-toolbar';
    toolbar.innerHTML = `
      <div class="carousel-card-toolbar-left">
        <span class="card-idx-badge">${card.id}</span>
        <span class="carousel-card-toolbar-title">${escapeHtml(card.title)}</span>
      </div>
      <div class="carousel-card-toolbar-actions">
        <button class="mini-btn" data-act="focus">编辑</button>
        <button class="mini-btn" data-act="export">PNG</button>
      </div>
    `;

    toolbar.querySelector('[data-act="focus"]').addEventListener('click', () => {
      state.focusId = card.id;
      state.view = 'focus';
      updateViewSwitchUI();
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    toolbar.querySelector('[data-act="export"]').addEventListener('click', async () => {
      showToast(`正在渲染 ${card.id} 号高清图 (1350×3375)...`);
      await downloadCardPng(card, getResolvedImages(card), 3);
      showToast(`已导出 ${card.id} · ${card.title}.png`);
    });

    const frame = document.createElement('div');
    frame.className = 'carousel-card-frame';
    frame.appendChild(createStyleCardElement(card));

    item.appendChild(toolbar);
    item.appendChild(frame);
    track.appendChild(item);
  });

  viewport.appendChild(track);
  wrap.appendChild(prevFloat);
  wrap.appendChild(viewport);
  wrap.appendChild(nextFloat);

  stage.appendChild(bar);
  stage.appendChild(wrap);

  function syncActiveUI(idx) {
    const clamped = Math.max(0, Math.min(filtered.length - 1, idx));
    state.carouselIndex = clamped;
    counter.textContent = `${String(clamped + 1).padStart(2, '0')} / ${String(filtered.length).padStart(2, '0')}`;
    jumps.querySelectorAll('.carousel-jump-pill').forEach((p, i) => {
      p.classList.toggle('active', i === clamped);
    });
    prevFloat.disabled = clamped <= 0 && viewport.scrollLeft <= 2;
    const maxScroll = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
    nextFloat.disabled = clamped >= filtered.length - 1 && viewport.scrollLeft >= maxScroll - 2;
  }

  function getStepWidth() {
    const s = getEffectiveCarouselScale();
    return 450 * s + 2;
  }

  function scrollToCard(idx, smooth = true) {
    if (!filtered.length) return;
    const clamped = Math.max(0, Math.min(filtered.length - 1, idx));
    const item = track.children[clamped];
    if (item) {
      viewport.scrollTo({
        left: Math.max(0, item.offsetLeft - 24),
        behavior: smooth ? 'smooth' : 'auto',
      });
    }
    syncActiveUI(clamped);
  }

  prevFloat.addEventListener('click', () => {
    const step = getStepWidth();
    viewport.scrollBy({ left: -step, behavior: 'smooth' });
  });
  nextFloat.addEventListener('click', () => {
    const step = getStepWidth();
    viewport.scrollBy({ left: step, behavior: 'smooth' });
  });

  let scrollRaf = null;
  viewport.addEventListener('scroll', () => {
    if (scrollRaf) cancelAnimationFrame(scrollRaf);
    scrollRaf = requestAnimationFrame(() => {
      const step = getStepWidth();
      const approx = Math.round(viewport.scrollLeft / step);
      syncActiveUI(approx);
    });
  });

  // Mouse drag-to-scroll (only suppresses click if dragged > 6px)
  let isDown = false;
  let startX = 0;
  let startScrollLeft = 0;
  let didDrag = false;
  viewport.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    isDown = true;
    didDrag = false;
    startX = e.pageX;
    startScrollLeft = viewport.scrollLeft;
    viewport.classList.add('dragging');
  });
  window.addEventListener(
    'mousemove',
    (e) => {
      if (!isDown) return;
      const dx = e.pageX - startX;
      if (Math.abs(dx) > 6) didDrag = true;
      if (didDrag) {
        viewport.scrollLeft = startScrollLeft - dx;
      }
    },
    { signal }
  );
  window.addEventListener(
    'mouseup',
    () => {
      if (!isDown) return;
      isDown = false;
      viewport.classList.remove('dragging');
    },
    { signal }
  );
  viewport.addEventListener(
    'click',
    (e) => {
      if (didDrag) {
        e.preventDefault();
        e.stopPropagation();
        didDrag = false;
      }
    },
    true
  );

  // Restore scroll position & button states
  requestAnimationFrame(() => {
    if (state.carouselIndex > 0) {
      scrollToCard(state.carouselIndex, false);
    } else {
      syncActiveUI(0);
    }
  });
}

// ==================== Grid View Renderer ====================
function renderGrid() {
  const stage = document.getElementById('gridStage');
  stage.innerHTML = '';

  const filtered = state.cards.filter((c) => state.filter === 'all' || c.theme === state.filter);

  for (const card of filtered) {
    const wrap = document.createElement('div');
    wrap.className = 'card-wrapper';

    const resolved = getResolvedImages(card);
    const filledCount = resolved.subs.filter(Boolean).length;

    const toolbar = document.createElement('div');
    toolbar.className = 'card-toolbar';
    toolbar.innerHTML = `
      <div class="card-toolbar-left">
        <span class="card-idx-badge">${card.id}</span>
        <span>${escapeHtml(card.fileName)} · 补图 ${filledCount}/3</span>
      </div>
      <div class="card-toolbar-actions">
        <button class="mini-btn" data-act="copy">复制词</button>
        <button class="mini-btn" data-act="focus">编辑</button>
        <button class="mini-btn" data-act="export">导出PNG</button>
      </div>
    `;

    toolbar.querySelector('[data-act="copy"]').addEventListener('click', async () => {
      const fullPrompt = `${card.promptBody}\n${card.promptParams}`;
      await navigator.clipboard.writeText(fullPrompt);
      showToast(`已复制 ${card.id} 号卡片提示词`);
    });

    toolbar.querySelector('[data-act="focus"]').addEventListener('click', () => {
      state.focusId = card.id;
      state.view = 'focus';
      updateViewSwitchUI();
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    toolbar.querySelector('[data-act="export"]').addEventListener('click', async () => {
      showToast(`正在渲染 ${card.id} 号高清图 (1350×3375)...`);
      await downloadCardPng(card, getResolvedImages(card), 3);
      showToast(`已导出 ${card.id} · ${card.title}.png`);
    });

    wrap.appendChild(toolbar);
    wrap.appendChild(createStyleCardElement(card));
    stage.appendChild(wrap);
  }
}

// ==================== Focus Inspector Renderer ====================
function renderFocus() {
  const stage = document.getElementById('focusStage');
  const card = state.cards.find((c) => c.id === state.focusId) || state.cards[0];
  const resolved = getResolvedImages(card);

  stage.innerHTML = '';

  const leftCol = document.createElement('div');
  leftCol.className = 'focus-card-column';

  const nav = document.createElement('div');
  nav.className = 'focus-nav';
  const pillsHtml = state.cards
    .map(
      (c) =>
        `<button class="focus-pill ${c.id === card.id ? 'active' : ''}" data-pick="${c.id}">${c.id}</button>`
    )
    .join('');
  nav.innerHTML = `<div class="focus-pills">${pillsHtml}</div>`;
  nav.querySelectorAll('[data-pick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.focusId = btn.dataset.pick;
      renderFocus();
    });
  });

  leftCol.appendChild(nav);
  leftCol.appendChild(createStyleCardElement(card));

  const panel = document.createElement('div');
  panel.className = 'inspector-panel';

  panel.innerHTML = `
    <div class="inspector-section">
      <div class="inspector-section-title">
        <span>档案 ${card.id} · 图片与构图控制</span>
        <div style="display:flex;gap:8px;">
          <button class="mini-btn" id="insCopyPrompt">复制提示词</button>
          <button class="mini-btn" id="insExport1x">导出 450×1125</button>
          <button class="btn btn-primary" style="padding:5px 11px;font-size:11.5px;" id="insExport3x">导出高清 1350×3375</button>
        </div>
      </div>

      <div class="field-grid-2">
        <button class="btn btn-accent" id="insUploadMain">替换主图（当前：${escapeHtml(card.fileName)}）</button>
        <div class="field">
          <select id="insThemeMode">
            <option value="dark" ${card.theme === 'dark' ? 'selected' : ''}>暗色主题 (Dark Specimen)</option>
            <option value="light" ${card.theme === 'light' ? 'selected' : ''}>亮色主题 (Light Specimen)</option>
          </select>
        </div>
      </div>

      <div class="range-row">
        <span style="width:74px;">主图水平焦点</span>
        <input type="range" id="insFocalX" min="0" max="100" value="${card.heroFocalX}" />
        <span style="width:36px;text-align:right;font-family:var(--font-mono);" id="valFocalX">${card.heroFocalX}%</span>
      </div>
      <div class="range-row">
        <span style="width:74px;">主图垂直焦点</span>
        <input type="range" id="insFocalY" min="0" max="100" value="${card.heroFocalY}" />
        <span style="width:36px;text-align:right;font-family:var(--font-mono);" id="valFocalY">${card.heroFocalY}%</span>
      </div>
      <div class="range-row">
        <span style="width:74px;">主图微调缩放</span>
        <input type="range" id="insZoom" min="100" max="150" value="${Math.round((card.heroZoom || 1) * 100)}" />
        <span style="width:36px;text-align:right;font-family:var(--font-mono);" id="valZoom">${Math.round((card.heroZoom || 1) * 100)}%</span>
      </div>
    </div>

    <div class="inspector-section">
      <div class="inspector-section-title">
        <span>同风格延伸测试 · 3 个空位补图</span>
        <span style="font-weight:400;color:var(--studio-muted);font-size:11px;">支持直接拖拽图片进方框</span>
      </div>
      <div class="upload-slot-cards">
        ${card.subSlots
          .map((slot, idx) => {
            const src = resolved.subs[idx];
            return `
            <div class="upload-slot-card">
              <div class="upload-slot-preview" data-ins-sub="${idx}">
                ${src ? `<img src="${src}" alt="" />` : `<span style="font-size:20px;color:var(--studio-accent)">+</span><span>点击或拖入图片</span>`}
              </div>
              <div class="field">
                <input type="text" data-sub-label="${idx}" value="${escapeHtml(slot.label)}" placeholder="角色名称" />
              </div>
              ${src ? `<button class="mini-btn" data-clear-sub="${idx}">清空此空位</button>` : ''}
            </div>`;
          })
          .join('')}
      </div>
    </div>

    <div class="inspector-section">
      <div class="inspector-section-title"><span>标题、标签与参数</span></div>
      <div class="field-grid-2">
        <div class="field">
          <label>主标题</label>
          <input type="text" id="insTitle" value="${escapeHtml(card.title)}" />
        </div>
        <div class="field">
          <label>顶部英文分类</label>
          <input type="text" id="insEnTag" value="${escapeHtml(card.enTag)}" />
        </div>
      </div>
      <div class="field">
        <label>3 个风格标签（用 · 分隔）</label>
        <input type="text" id="insSubtitle" value="${escapeHtml(card.subtitle)}" />
      </div>
      <div class="field-grid-2">
        ${card.specs
          .map(
            (sp, i) => `
          <div class="field">
            <label>${escapeHtml(sp.label)}</label>
            <input type="text" data-spec-val="${i}" value="${escapeHtml(sp.value)}" />
          </div>`
          )
          .join('')}
      </div>
    </div>

    <div class="inspector-section">
      <div class="inspector-section-title"><span>质感拆解（3栏便签）与复现指令</span></div>
      ${card.features
        .map(
          (f, i) => `
        <div style="display:grid;grid-template-columns:100px 1fr;gap:8px;">
          <div class="field"><input type="text" data-feat-key="${i}" value="${escapeHtml(f.key)}" /></div>
          <div class="field"><input type="text" data-feat-desc="${i}" value="${escapeHtml(f.desc)}" /></div>
        </div>`
        )
        .join('')}
      <div class="field">
        <label>中文提示词模板</label>
        <textarea id="insPromptBody">${escapeHtml(card.promptBody)}</textarea>
      </div>
      <div class="field">
        <label>英文风格词 / 参数</label>
        <textarea id="insPromptParams" style="font-family:var(--font-mono);font-size:11.5px;">${escapeHtml(card.promptParams)}</textarea>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:8px;">
        <button class="mini-btn" id="insResetCard">恢复此卡默认文案</button>
      </div>
    </div>
  `;

  function refreshLiveCard() {
    saveCards();
    const oldCard = leftCol.querySelector('.style-card');
    const newCard = createStyleCardElement(card);
    oldCard.replaceWith(newCard);
    updateProgressChip();
  }

  panel.querySelector('#insUploadMain').addEventListener('click', () => triggerFilePicker(card.id, 'main'));
  panel.querySelector('#insCopyPrompt').addEventListener('click', async () => {
    await navigator.clipboard.writeText(`${card.promptBody}\n${card.promptParams}`);
    showToast(`已复制 ${card.id} 号提示词`);
  });
  panel.querySelector('#insExport1x').addEventListener('click', async () => {
    await downloadCardPng(card, getResolvedImages(card), 1);
    showToast(`已导出 450×1125 PNG`);
  });
  panel.querySelector('#insExport3x').addEventListener('click', async () => {
    showToast(`正在渲染 1350×3375 高清 PNG...`);
    await downloadCardPng(card, getResolvedImages(card), 3);
    showToast(`已导出高清 PNG`);
  });

  panel.querySelector('#insThemeMode').addEventListener('change', (e) => {
    card.theme = e.target.value;
    if (card.theme === 'light') {
      card.paletteTheme.bg = '#F7F5F0';
      card.paletteTheme.surface = '#EFECE4';
      card.paletteTheme.surfaceDeep = '#E5E1D6';
      card.paletteTheme.border = 'rgba(30, 28, 24, 0.10)';
      card.paletteTheme.text = '#1E1D1A';
      card.paletteTheme.textSub = '#5B574E';
      card.paletteTheme.textMuted = '#8F8A7E';
      card.paletteTheme.badgeBg = 'rgba(255, 255, 255, 0.85)';
      card.paletteTheme.badgeText = '#22201C';
    } else {
      card.paletteTheme.bg = '#161722';
      card.paletteTheme.surface = '#1F2130';
      card.paletteTheme.surfaceDeep = '#12131D';
      card.paletteTheme.border = 'rgba(255, 255, 255, 0.09)';
      card.paletteTheme.text = '#F4F3F7';
      card.paletteTheme.textSub = '#B8B7C7';
      card.paletteTheme.textMuted = '#7E7D94';
      card.paletteTheme.badgeBg = 'rgba(18, 20, 32, 0.68)';
      card.paletteTheme.badgeText = '#F2F4FA';
    }
    refreshLiveCard();
  });

  const bindRange = (id, valId, field, transform = (v) => Number(v), fmt = (v) => `${v}%`) => {
    const inp = panel.querySelector(`#${id}`);
    const out = panel.querySelector(`#${valId}`);
    inp.addEventListener('input', () => {
      card[field] = transform(inp.value);
      out.textContent = fmt(inp.value);
      refreshLiveCard();
    });
  };
  bindRange('insFocalX', 'valFocalX', 'heroFocalX');
  bindRange('insFocalY', 'valFocalY', 'heroFocalY');
  bindRange('insZoom', 'valZoom', 'heroZoom', (v) => Number(v) / 100);

  panel.querySelector('#insTitle').addEventListener('input', (e) => {
    card.title = e.target.value;
    refreshLiveCard();
  });
  panel.querySelector('#insEnTag').addEventListener('input', (e) => {
    card.enTag = e.target.value;
    refreshLiveCard();
  });
  panel.querySelector('#insSubtitle').addEventListener('input', (e) => {
    card.subtitle = e.target.value;
    refreshLiveCard();
  });
  panel.querySelector('#insPromptBody').addEventListener('input', (e) => {
    card.promptBody = e.target.value;
    refreshLiveCard();
  });
  panel.querySelector('#insPromptParams').addEventListener('input', (e) => {
    card.promptParams = e.target.value;
    refreshLiveCard();
  });

  panel.querySelectorAll('[data-spec-val]').forEach((inp) => {
    inp.addEventListener('input', () => {
      card.specs[Number(inp.dataset.specVal)].value = inp.value;
      refreshLiveCard();
    });
  });

  panel.querySelectorAll('[data-feat-key]').forEach((inp) => {
    inp.addEventListener('input', () => {
      card.features[Number(inp.dataset.featKey)].key = inp.value;
      refreshLiveCard();
    });
  });
  panel.querySelectorAll('[data-feat-desc]').forEach((inp) => {
    inp.addEventListener('input', () => {
      card.features[Number(inp.dataset.featDesc)].desc = inp.value;
      refreshLiveCard();
    });
  });

  panel.querySelectorAll('[data-sub-label]').forEach((inp) => {
    inp.addEventListener('input', () => {
      card.subSlots[Number(inp.dataset.subLabel)].label = inp.value;
      refreshLiveCard();
    });
  });

  panel.querySelectorAll('[data-ins-sub]').forEach((box) => {
    const idx = Number(box.dataset.insSub);
    box.addEventListener('click', () => triggerFilePicker(card.id, 'sub', idx));
    bindDropZone(box, card.id, 'sub', idx);
  });

  panel.querySelectorAll('[data-clear-sub]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.dataset.clearSub);
      const key = getMediaKey(card, 'sub', idx);
      delete state.uploadedMedia[key];
      await dbDelete(key);
      renderFocus();
      updateProgressChip();
      showToast(`已清空 ${card.id} 号卡第 0${idx + 1} 空位`);
    });
  });

  panel.querySelector('#insResetCard').addEventListener('click', () => {
    const def = DEFAULT_CARDS.find((c) => c.id === card.id);
    const idx = state.cards.findIndex((c) => c.id === card.id);
    if (def && idx >= 0) {
      state.cards[idx] = deepClone(def);
      saveCards();
      renderFocus();
      showToast(`已恢复 ${card.id} 号卡默认文案与配色`);
    }
  });

  stage.appendChild(leftCol);
  stage.appendChild(panel);
}

function updateProgressChip() {
  const chip = document.getElementById('progressChip');
  if (chip) {
    chip.textContent = `跨角色补图进度 ${countFilledSubs()} / 30`;
  }
}

function updateViewSwitchUI() {
  document.querySelectorAll('#viewSwitch .seg-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === state.view);
  });
}

function render() {
  const carouselStage = document.getElementById('carouselStage');
  const gridStage = document.getElementById('gridStage');
  const focusStage = document.getElementById('focusStage');
  updateProgressChip();

  carouselStage.classList.toggle('hidden', state.view !== 'carousel');
  gridStage.classList.toggle('hidden', state.view !== 'grid');
  focusStage.classList.toggle('hidden', state.view !== 'focus');

  if (state.view === 'carousel') {
    renderCarousel();
  } else if (state.view === 'grid') {
    renderGrid();
  } else {
    renderFocus();
  }
}

async function migrateLegacyMediaAndConfig() {
  const MIGRATION_FLAG = 'ai_style_cards_media_migrated_v2';
  if (localStorage.getItem(MIGRATION_FLAG)) return;

  // Build old id -> fileName mapping from saved v6 config if valid, else fallback to V6_ID_TO_FILE
  const oldIdToFile = { ...V6_ID_TO_FILE };
  let v6Parsed = null;
  try {
    const rawV6 = localStorage.getItem('ai_style_cards_config_v6');
    if (rawV6) {
      const parsed = JSON.parse(rawV6);
      if (Array.isArray(parsed) && parsed.length === DEFAULT_CARDS.length && parsed.every((c) => c && typeof c === 'object' && c.id && c.fileName && Array.isArray(c.subSlots))) {
        v6Parsed = parsed;
        parsed.forEach((c) => {
          oldIdToFile[c.id] = c.fileName;
        });
      }
    }
  } catch (e) {
    console.warn('Could not read v6 config for migration', e);
  }

  // Non-destructively copy legacy position-keyed uploads to permanent style:<fileName> keys
  const legacyEntries = Object.entries(state.uploadedMedia);
  for (const [key, value] of legacyEntries) {
    const m = /^(\d{2}):(main|sub:\d+)$/.exec(key);
    if (!m || !value) continue;
    const oldId = m[1];
    const rest = m[2];
    const fileName = oldIdToFile[oldId];
    if (!fileName) continue;
    const newKey = `style:${fileName}:${rest}`;
    if (!state.uploadedMedia[newKey]) {
      state.uploadedMedia[newKey] = value;
      try {
        await dbSet(newKey, value);
      } catch (e) {
        console.warn('Failed to persist migrated media key', newKey, e);
      }
    }
  }

  // Merge user text/label/focal edits from v6 config into current ordered cards by fileName
  if (v6Parsed && !localStorage.getItem(STORAGE_KEY)) {
    const v6ByFile = new Map(v6Parsed.map((c) => [c.fileName, c]));
    let merged = false;
    state.cards = state.cards.map((card) => {
      const prev = v6ByFile.get(card.fileName);
      if (!prev) return card;
      merged = true;
      return {
        ...prev,
        id: card.id,
        footerRight: `STYLE SPECIMEN · ${card.id}/10`,
      };
    });
    if (merged) saveCards();
  }

  try {
    localStorage.setItem(MIGRATION_FLAG, '1');
  } catch (e) {
    // ignore
  }
}

// ==================== Init & Global Controls ====================
async function init() {
  try {
    state.uploadedMedia = await dbGetAll();
    await migrateLegacyMediaAndConfig();
  } catch (e) {
    console.warn('IndexedDB unavailable', e);
  }

  try {
    const res = await fetch('assets/sub/manifest.json', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      if (data && typeof data === 'object') {
        state.manifestMedia = data;
      }
    }
  } catch (e) {
    // optional manifest
  }

  const hiddenInput = document.getElementById('hiddenFileInput');
  hiddenInput.addEventListener('change', async () => {
    const file = hiddenInput.files?.[0];
    if (file && state.pendingUploadTarget) {
      const { cardId, type, slotIdx } = state.pendingUploadTarget;
      await applyImageFile(cardId, type, slotIdx, file);
    }
    state.pendingUploadTarget = null;
  });

  document.querySelectorAll('#viewSwitch .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.view = btn.dataset.view;
      updateViewSwitchUI();
      render();
    });
  });

  document.querySelectorAll('#themeFilter .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.filter = btn.dataset.filter;
      state.carouselIndex = 0;
      document.querySelectorAll('#themeFilter .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      if (state.view === 'focus') {
        state.view = 'carousel';
        updateViewSwitchUI();
      }
      render();
    });
  });

  window.addEventListener('keydown', (e) => {
    if (state.view !== 'carousel') return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const vp = document.querySelector('.carousel-viewport');
    if (!vp) return;
    const step = 450 * getEffectiveCarouselScale() + 2;
    if (e.key === 'ArrowRight') {
      vp.scrollBy({ left: step, behavior: 'smooth' });
    } else if (e.key === 'ArrowLeft') {
      vp.scrollBy({ left: -step, behavior: 'smooth' });
    }
  });

  let resizeRaf = null;
  window.addEventListener('resize', () => {
    if (state.view !== 'carousel' || state.carouselScale !== 'fit') return;
    if (resizeRaf) cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => {
      const stage = document.getElementById('carouselStage');
      if (stage) stage.style.setProperty('--c-scale', String(getEffectiveCarouselScale()));
    });
  });

  const pureBtn = document.getElementById('pureToggleBtn');
  pureBtn.addEventListener('click', () => {
    state.pureMode = !state.pureMode;
    document.body.classList.toggle('pure-mode', state.pureMode);
    pureBtn.classList.toggle('btn-accent', state.pureMode);
    pureBtn.textContent = state.pureMode ? '退出纯净模式' : '纯净预览';
  });

  document.getElementById('dismissNoticeBtn').addEventListener('click', () => {
    document.getElementById('noticeBar').classList.add('hidden');
  });

  document.getElementById('exportConfigBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state.cards, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ai-style-specimen-config.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast('已导出 10 张卡片配置文件 JSON');
  });

  const exportAllBtn = document.getElementById('exportAllBtn');
  exportAllBtn.addEventListener('click', async () => {
    exportAllBtn.disabled = true;
    exportAllBtn.textContent = '正在批量渲染 (0/10)...';
    for (let i = 0; i < state.cards.length; i++) {
      const card = state.cards[i];
      exportAllBtn.textContent = `正在渲染 (${i + 1}/10)...`;
      await downloadCardPng(card, getResolvedImages(card), 3);
      await new Promise((r) => setTimeout(r, 280));
    }
    exportAllBtn.disabled = false;
    exportAllBtn.textContent = '导出全部 10 张 PNG';
    showToast('全部 10 张高清图 (1350×3375) 导出完成！');
  });

  render();
}

init();
