const { createClient } = window.supabase;

const authInitialParams = new URLSearchParams(location.hash.slice(1));
const initialAuthType = authInitialParams.get('type');
const initialAuthError = authInitialParams.get('error_code') || authInitialParams.get('error');
const authMemory = new Map();
let rememberMode = false;
try {
  rememberMode =
    localStorage.getItem('fulfillment.remember') === 'true' ||
    (localStorage.getItem('fulfillment.remember') === null &&
      !!localStorage.getItem('sb-gbkvcpeejqsoyjrtfywq-auth-token'));
} catch {}
const authStorage = {
  getItem(key) {
    try {
      return (
        sessionStorage.getItem(key) ||
        (rememberMode ? localStorage.getItem(key) : null) ||
        authMemory.get(key) ||
        null
      );
    } catch {
      return authMemory.get(key) || null;
    }
  },
  setItem(key, value) {
    authMemory.set(key, value);
    try {
      (rememberMode ? localStorage : sessionStorage).setItem(key, value);
      (rememberMode ? sessionStorage : localStorage).removeItem(key);
    } catch {}
  },
  removeItem(key) {
    authMemory.delete(key);
    try {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    } catch {}
  },
};
function setRememberMode(remember) {
  rememberMode = remember;
  try {
    localStorage.setItem('fulfillment.remember', String(remember));
  } catch {}
}

const db = createClient(
  'https://gbkvcpeejqsoyjrtfywq.supabase.co',
  'sb_publishable_oIV7zi2HlK14b0TmaAXH6Q_EctTdSjL',
  { auth: { storage: authStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } },
);
const app = document.getElementById('app');
let session = null,
  role = null,
  poll = null,
  routeVersion = 0,
  shipDraft = null,
  quotes = [],
  selected = 'standard',
  requestId = null,
  rows = [],
  currentTracking = '',
  trackingChannel = null,
  trackingChannels = [];
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const status = (v) =>
  String(v || '')
    .split('_')
    .map((x) => x[0]?.toUpperCase() + x.slice(1))
    .join(' ');
const date = (v) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(new Date(v));
const money = (a, c) => new Intl.NumberFormat(undefined, { style: 'currency', currency: c || 'USD' }).format(a);
const $ = (s) => app.querySelector(s);
const all = (s) => [...app.querySelectorAll(s)];
async function rpc(name, args = {}) {
  const { data, error } = await db.rpc('fulfillment_' + name, args);
  if (error)
    throw Error(
      error.message.includes('permission denied')
        ? 'Service setup is in progress. Please try again after the carrier activates access.'
        : error.message,
    );
  return data;
}
function shell(title, body) {
  app.innerHTML =
    '<section class="page"><div class="wrap"><p class="eyebrow">Fulfillment</p><h1>' +
    title +
    '</h1><div id="message" role="status" aria-live="polite"></div>' +
    body +
    '</div></section>';
}
function message(text, kind = 'error') {
  let target = $('#message');
  if (target) {
    target.className = 'notice ' + kind;
    target.textContent = text;
  }
}
function busy(form, on) {
  form.querySelectorAll('button').forEach((x) => (x.disabled = on));
}

// Shared presentation, account isolation and interruptible motion.
let trialMode = false;
async function syncAccountType() {
  const who = session?.user?.id;
  role = null;
  trialMode = false;
  if (!who) return;
  const [admin, trial] = await Promise.allSettled([rpc('operator_role'), rpc('is_trial')]);
  if (who !== session?.user?.id) return;
  role = admin.status === 'fulfilled' ? admin.value : null;
  trialMode = trial.status === 'fulfilled' && trial.value === true;
  if (shipDraft) shipDraft.is_test = trialMode;
}
const isAdmin = () => session && role === 'admin';
const demoRibbon = () =>
  trialMode
    ? '<div class="trial-ribbon">Trial account · Your test shipments are private and have no charge.</div>'
    : '';
// A Supabase sign-in is broadcast to other tabs. An unchecked Remember me
// belongs to this tab only. Never carry a role, shipment or draft across identities.
function applyAccountSignal(event, next) {
  const prior = session?.user?.id;
  let stored;
  try {
    stored = JSON.parse(authStorage.getItem('sb-gbkvcpeejqsoyjrtfywq-auth-token') || 'null')?.user?.id;
  } catch {}
  if (event !== 'INITIAL_SESSION' && event !== 'PASSWORD_RECOVERY' && stored !== next?.user?.id) return false;
  const switched = prior && prior !== next?.user?.id;
  if (switched || event === 'SIGNED_OUT') {
    role = null;
    trialMode = false;
    resetCustomerDraft();
    if (switched) {
      // Avoid exposing prior account data while a different identity is loading.
      closeSitePanel(false, true);
      closeModal();
      app.replaceChildren();
      setTimeout(async () => {
        await syncAccountType();
        if (location.hash !== '#home') location.hash = 'home';
        else route();
      }, 0);
    }
  }
  session = next;
  return true;
}
function resetCustomerDraft() {
  shipDraft = null;
  selected = 'standard';
  rows = [];
  quotes = [];
  requestId = null;
  adminDemo = null;
  workflowNotice = '';
  packagingMode = 'standard';
  packageType = 'letter';
  shippingUnit = 'imperial';
  standardMeasures = {};
  packingWeight = '';
  unpackaged = false;
}
const symbolPaths = {
  bookmark: '<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4.25L5 21V4a1 1 0 0 1 1-1Z"/>',
  bookmarkOn: '<path fill="currentColor" d="M6 3h12a1 1 0 0 1 1 1v17l-7-4.25L5 21V4a1 1 0 0 1 1-1Z"/>',
  stop: '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/>',
  photo:
    '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m3 16 6-6 5 5 3-3 4 4"/><circle cx="16.5" cy="8.5" r="1.3"/>',
  box: '<path d="M3 7 12 2l9 5v10l-9 5-9-5Zm0 0 9 5 9-5M12 12v10M7.5 4.5l9 5V13"/>',
  search: '<circle cx="10.6" cy="10.6" r="7.1"/><path d="m16 16 5 5"/>',
  arrow: '<path d="M3 12h17m-7-7 7 7-7 7"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  send: '<path d="M2 11 22 3l-8 19-3-8-9-3Zm9 3L22 3"/>',
  pin: '<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.7"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M7 3v4m10-4v4M8 15l3 3 5-5"/>',
  camera:
    '<rect x="2" y="6" width="20" height="15" rx="2"/><path d="m7 6 2-3h6l2 3"/><circle cx="12" cy="13" r="4"/>',
  van: '<path d="M2 5h12v12H8m-4 0H2V5m12 4h4l4 5v3h-2m-4 0h-2m4-8v5h4"/><circle cx="6" cy="17.5" r="2.2"/><circle cx="18" cy="17.5" r="2.2"/>',
  calculator:
    '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8M8 10h1m3 0h.1M16 10h.1M8 14h1m3 0h.1M16 14v4m-8 0h1m3 0h.1"/>',
  help: '<path d="M3 12a9 9 0 0 1 18 0M3 12v5h4v-7H3m18 2v5h-4v-7h4m0 6c0 4-2 5-6 5h-3"/>',
  undo: '<path d="m8 4-6 6 6 6M3 10h11a7 7 0 0 1 7 7v3"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 5V3H3v12h2"/>',
  label: '<path d="M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v8H6ZM17 11h.5"/>',
  edit: '<path d="m4 16-1 5 5-1L21 7l-4-4Zm10-10 4 4"/>',
  file: '<path d="M5 2h10l4 4v16H5zM14 2v5h5M8 12h8m-8 4h6"/>',
  add: '<path d="M12 4v16M4 12h16"/>',
  history: '<path d="M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v6l3 2"/>',
  user: '<circle cx="12" cy="7" r="4"/><path d="M4 21c0-5 3-7 8-7s8 2 8 7"/>',
};
function glyph(id, size = 22) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" class="f-icon" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${symbolPaths[id] || symbolPaths.box}</svg>`;
}
function actionLink(id, label, style = 'text-action') {
  return `<a href="#${esc(id)}" class="${style}">${esc(label)}${glyph('arrow', 18)}</a>`;
}
function trackingID(s) {
  return /^F[A-F0-9]{20}$/.test(s || '');
}
function normalizeTracking(s) {
  const t = String(s || '')
      .trim()
      .toUpperCase(),
    clean = t.replace(/[\s-]+/g, '');
  return trackingID(clean) ? clean : t;
}
const motionEngine = window.gsap;
let releaseMotion = false,
  screenMotion;
if (motionEngine) {
  const media = motionEngine.matchMedia();
  media.add('(prefers-reduced-motion: no-preference)', () => {
    releaseMotion = true;
    return () => {
      releaseMotion = false;
      screenMotion?.progress(1).kill();
    };
  });
}
function revealPanel(node) {
  if (!releaseMotion || !node) return;
  motionEngine.fromTo(
    node,
    { opacity: 0.65, y: 5 },
    { opacity: 1, y: 0, duration: 0.24, overwrite: 'auto', ease: 'power2.out', clearProps: 'transform,opacity' },
  );
}
function presentScreen() {
  screenMotion?.progress(1).kill();
  const main = app.firstElementChild;
  if (!main || !releaseMotion) return;
  const sections = [...main.querySelectorAll('[data-enter]')];
  const lead = main.querySelector('h1');
  const targets = sections.length ? sections : lead ? [lead] : [];
  if (!targets.length) return;
  screenMotion = motionEngine
    .timeline({ defaults: { ease: 'power3.out' } })
    .fromTo(
      targets,
      { opacity: 0.55, y: 7 },
      { opacity: 1, y: 0, duration: 0.34, stagger: 0.045, clearProps: 'transform,opacity' },
    );
}
const routePaint = new MutationObserver(() => presentScreen());
routePaint.observe(app, { childList: true });
function animateDrawer(node) {
  if (!releaseMotion || !node) return;
  motionEngine.fromTo(
    node,
    { opacity: 0.5, y: -6 },
    { opacity: 1, y: 0, duration: 0.22, ease: 'power2.out', clearProps: 'opacity,transform' },
  );
}
function copyButton(code) {
  return `<button type="button" class="copy-number" data-copy="${esc(code)}" aria-label="Copy tracking number" title="Copy tracking number">${glyph('copy', 17)}<span>Copy</span></button>`;
}
app.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-copy]');
  if (!b || !trackingID(b.dataset.copy)) return;
  try {
    await navigator.clipboard.writeText(b.dataset.copy);
    b.innerHTML = glyph('check', 17) + '<span>Copied</span>';
    b.setAttribute('aria-label', 'Copied');
    setTimeout(() => {
      if (b.isConnected) {
        b.innerHTML = glyph('copy', 17) + '<span>Copy</span>';
        b.setAttribute('aria-label', 'Copy tracking number');
      }
    }, 1700);
  } catch {
    const d = modal(
      'Copy tracking number',
      '<label>Select the number and copy it<input readonly value="' + esc(b.dataset.copy) + '"></label>',
    );
    d.querySelector('input').select();
  }
});
function updateSiteLinks() {
  let mobile = document.getElementById('mobile-operations');
  if (!mobile) {
    mobile = document.createElement('a');
    mobile.id = 'mobile-operations';
    mobile.href = '#operations';
    mobile.setAttribute('aria-label', 'Manage tracking');
    mobile.title = 'Manage tracking';
    mobile.innerHTML = glyph('van', 22) + '<span>Manage tracking</span>';
    document.getElementById('search-open')?.before(mobile);
  }
  mobile.hidden = !isAdmin();
  document.querySelectorAll('[data-admin-only]').forEach((a) => (a.hidden = !isAdmin()));
  document.body.classList.toggle('admin-session', !!isAdmin());
  const nav = document.querySelector('.utility');
  nav?.classList.toggle('signed-in', !!session);
}
function startTrackingStream(s, refresh, version, period = 20000) {
  if (version !== routeVersion || !trackingID(s.tracking_number)) return;
  trackingChannel = db
    .channel('tracking:' + s.tracking_number)
    .on('broadcast', { event: 'shipment_updated' }, () => refresh())
    .subscribe();
  poll = setInterval(() => {
    if (!document.hidden) refresh();
  }, period);
}
let onResume = null,
  routeCleanup = () => {};
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) onResume?.();
});
window.addEventListener('online', () => onResume?.());
function afterLeave() {
  onResume = null;
  routeCleanup();
  routeCleanup = () => {};
  closeModal();
  document.onclick = null;
}

let nextAfterLogin = '';
function showSignInResult(form) {
  const area = form.closest('.auth-main');
  form.elements.password.value = '';
  if (!area) return;
  const resuming = shipDraft?.sender && quotes.length;
  const target = resuming
    ? 'resume'
    : /^#(?:operations|shipment|proof|label|scan|settings|shipments|watchlist|track)(?:\/[A-Za-z0-9-]+)?$/.test(
          nextAfterLogin,
        )
      ? nextAfterLogin.slice(1)
      : isAdmin()
        ? 'operations'
        : 'shipments';
  nextAfterLogin = '';
  const label = resuming
    ? 'Resume shipment'
    : target === 'operations' || target === 'operations/trial'
      ? 'Manage tracking'
      : target === 'shipments'
        ? 'My shipments'
        : 'Continue';
  area.querySelector('.auth-intro')?.remove();
  area.querySelector('h1').textContent = 'Welcome back';
  const result = document.createElement('div');
  result.className = 'login-success';
  result.innerHTML =
    '<p class="workflow-success" tabindex="-1" role="status">' +
    glyph('check', 20) +
    ' You are signed in. Your account is ready.</p><div class="button-row">' +
    actionLink(target, label, 'btn') +
    actionLink('account', 'Your account') +
    '</div>';
  form.replaceWith(result);
  result.querySelector('[role=status]').focus({ preventScroll: true });
}

function detachDialog(layer) {
  const box = layer.querySelector('.modal');
  layer.inert = true;
  if (!releaseMotion || !motionEngine || !box) {
    layer.remove();
    return;
  }
  // Detach from form and dialog queries during the short exit animation.
  layer.classList.add('is-closing');
  layer.setAttribute('aria-hidden', 'true');
  layer.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
  box.removeAttribute('role');
  motionEngine.killTweensOf(box);
  motionEngine.to(box, { y: 5, duration: 0.13, ease: 'power1.in' });
  motionEngine.to(layer, {
    opacity: 0,
    duration: 0.145,
    ease: 'power1.in',
    onComplete: () => layer.remove(),
    onInterrupt: () => layer.remove(),
  });
}

function scanCode(text) {
  const value = String(text || '').trim(),
    prefix = 'https://fulfilment.site/#track/';
  return normalizeTracking(value.startsWith(prefix) ? value.slice(prefix.length) : value);
}
function sampleScanRow(image, width, height, center) {
  const line = new Float32Array(width),
    lo = Math.max(0, center - 4),
    hi = Math.min(height, center + 5);
  for (let y = lo; y < hi; y++) {
    let offset = 4 * y * width;
    for (let i = 0; i < width; i++, offset += 4) {
      line[i] += (image[offset] + 2 * image[offset + 1] + image[offset + 2]) / (4 * (hi - lo));
    }
  }
  return line;
}
// Downscaled screenshots sometimes render one bar module per pixel. Find the
// clear margins, align the sample grid to Code 128's 11-module symbol width, and
// return only a complete, checksum-validated ZXing result. No OCR or corrections
// to decoded characters. This fallback never submits a number.
function readNarrowCode(line, read) {
  const threshold = 128;
  let first = -1,
    last = -1,
    bestStart = 0,
    bestEnd = 0;
  function keep() {
    if (last - first > bestEnd - bestStart) {
      bestStart = first;
      bestEnd = last + 1;
    }
  }
  for (let i = 0; i < line.length; i++)
    if (line[i] < threshold) {
      if (first < 0 || i - last > 10) {
        keep();
        first = i;
      }
      last = i;
    }
  keep();
  const span = bestEnd - bestStart;
  if (span < 160 || span > 434 || bestStart < 3 || line.length - bestEnd < 3) return '';
  const lum = new Float32Array(line.length);
  for (let i = 1; i + 1 < line.length; i++) lum[i] = line[i] + (2 * (2 * line[i] - line[i - 1] - line[i + 1])) / 3;
  // 21 alphanumeric characters with optional digit pairs, plus start, check and stop.
  const widths = Array.from({ length: 10 }, (_, i) => 11 * (i + 15) + 2).sort(
    (a, b) => Math.abs(span - a) - Math.abs(span - b),
  );
  for (const width of widths) {
    if (span / width < 0.93 || span / width > 1.66) continue;
    for (const [dx, dy] of [
      [0, 0],
      [-0.25, 0],
      [0, 0.25],
      [-0.5, 0],
      [0, 0.5],
      [-0.25, 0.25],
      [0.25, 0],
      [0, -0.25],
    ]) {
      const pitch = (span + dy - dx) / width,
        values = new Uint8ClampedArray(width);
      let changes = 0,
        lastBlack = false;
      for (let i = 0; i < width; i++) {
        const x = bestStart + dx + pitch * (i + 0.5) - 0.5,
          left = Math.floor(x),
          f = x - left;
        values[i] = lum[left] * (1 - f) + lum[left + 1] * f;
        const black = values[i] < threshold;
        if (black !== lastBlack) changes++;
        lastBlack = black;
      }
      // A valid Code 128 contains six transitions per symbol plus the last stop bar.
      if (changes !== 6 * ((width - 2) / 11) + 1) continue;
      const result = read(values, threshold);
      if (trackingID(result)) return result;
    }
  }
  return '';
}
function readScanBand(reader, line) {
  const target = document.createElement('canvas');
  target.height = 40;
  const ctx = target.getContext('2d', { willReadFrequently: true });
  function decode(row, threshold) {
    target.width = row.length + 48;
    const frame = ctx.createImageData(target.width, target.height);
    const first = new Uint8ClampedArray(4 * target.width).fill(255);
    for (let i = 0; i < row.length; i++) if (row[i] < threshold) first.fill(0, (i + 24) * 4, (i + 24) * 4 + 3);
    for (let y = 0; y < target.height; y++) frame.data.set(first, first.length * y);
    ctx.putImageData(frame, 0, 0);
    return tryBarcode(reader, target);
  }
  const direct = decode(line, 128);
  return trackingID(direct) ? direct : readNarrowCode(line, decode);
}

const ocrFiles = {
  core: { tag: '4928396767d3bfa615b342187f837580b9e2d32934a229c483635c552cadedff', parts: 4 },
  eng: { tag: '45b4cb346724ac1774f1c36f42f182b887bcdb28ebe63e6fff90ac41f3fcff91', parts: 7 },
};

// A straight line of dark printed characters on a light background can be
// read without downloading a language model. Anything ambiguous goes to OCR.
function inkRuns(projection, gap = 0) {
  const runs = [];
  let left = -1,
    right = -1;
  for (let i = 0; i <= projection.length; i++) {
    if (projection[i]) {
      if (left < 0) left = i;
      right = i;
    }
    if (left >= 0 && (i - right > gap || i === projection.length)) {
      runs.push([left, right + 1]);
      left = -1;
    }
  }
  return runs;
}
function printRows(px, w, h) {
  const boxes = [],
    seen = new Set();
  for (const step of [10, 16, 24, 36, 54, 81]) {
    if (step * 10 > w) break;
    const minWidth = step * 9,
      maxWidth = step * 28;
    for (let sy = 0; sy < h - 4; sy += Math.max(4, Math.round(step * 0.45))) {
      const endY = Math.min(h, sy + step),
        cols = new Uint16Array(w);
      for (let y = sy; y < endY; y++) for (let i = y * w, x = 0; x < w; x++) if (px[i + x] < 127) cols[x]++;
      for (const [a, b] of inkRuns(cols, Math.round(step * 0.5))) {
        if (b - a < minWidth || b - a > maxWidth) continue;
        const dy = Math.ceil((b - a) / 10),
          top = Math.max(0, sy - dy),
          bottom = Math.min(h, endY + dy);
        const bands = new Uint16Array(bottom - top);
        for (let y = top; y < bottom; y++) {
          let count = 0;
          for (let i = y * w + a; i < y * w + b; i++) if (px[i] < 135) count++;
          if (count > (b - a) * 0.105) bands[y - top] = count;
        }
        for (let [y1, y2] of inkRuns(bands)) {
          y1 += top;
          y2 += top;
          const height = y2 - y1,
            ratio = (b - a) / height;
          if (height < 7 || ratio < 11 || ratio > 27 || y1 >= endY || y2 < sy) continue;
          const left = Math.max(0, a - 2),
            right = Math.min(w, b + 2),
            key = y1 + '/' + Math.round(a / 6);
          if (seen.has(key)) continue;
          const levels = new Uint8Array(right - left);
          levels.fill(255);
          for (let y = y1; y < y2; y++)
            for (let x = left; x < right; x++) levels[x - left] = Math.min(levels[x - left], px[y * w + x]);
          for (const cut of [130, 90, 165, 69]) {
            const segments = inkRuns(levels.map((k) => Number(k < cut))).map(([l, r]) => [l + left, r + left]);
            if (segments.length !== 21 || segments.some(([l, r]) => r - l < height * 0.14 || r - l > height * 1.36))
              continue;
            const span = (segments.at(-1)[1] - segments[0][0]) / 21;
            if (segments.some(([l, r], k) => Math.abs((l + r) * 0.5 - (a + (k + 0.5) * span)) > span * 1.1))
              continue;
            seen.add(key);
            boxes.push({ y1, y2, segments });
            break;
          }
          if (boxes.length >= 30) return boxes;
        }
      }
    }
  }
  return boxes.sort((a, b) => a.y1 - b.y1);
}
function grayInk(rgba) {
  const gray = new Uint8Array(rgba.length / 4);
  for (let i = 0; i < gray.length; i++) gray[i] = (rgba[i * 4] + 2 * rgba[i * 4 + 1] + rgba[i * 4 + 2]) >> 2;
  return gray;
}
function tokenShape(gray, w, x0, x1, y0, y1) {
  const vector = new Float32Array(12 * 16);
  for (let i = 0; i < vector.length; i++) {
    const x = x0 + Math.floor((((i % 12) + 0.5) * (x1 - x0)) / 12),
      y = y0 + Math.floor(((Math.floor(i / 12) + 0.5) * (y1 - y0)) / 16);
    vector[i] = Math.min(1, Math.max(0, (225 - gray[y * w + x]) / 172));
  }
  // Low resolution glyphs can move by half a pixel. Compare coarse stroke
  // density across the glyph as well as the normalized individual pixels.
  const zones = new Float32Array(12);
  for (let i = 0; i < vector.length; i++)
    zones[Math.floor(i / 48) * 3 + Math.floor((i % 12) / 4)] += vector[i] / 16;
  return { vector, zones, aspect: (x1 - x0) / (y1 - y0), height: y1 - y0 };
}
let printModels;
function typeModels() {
  if (printModels) return printModels;
  const tile = document.createElement('canvas');
  tile.width = 44;
  tile.height = 50;
  const ctx = tile.getContext('2d', { willReadFrequently: true });
  const bank = [];
  for (const family of [
    '740 SIZEpx "Public Sans",Arial',
    'bold SIZEpx Consolas,monospace',
    'bold SIZEpx Arial',
    '500 SIZEpx Arial',
    'bold SIZEpx monospace',
  ]) {
    const model = {};
    for (const code of 'F0123456789ABCDE') {
      const records = [];
      for (const size of [13, 14, 15, 16, 17, 18, 20, 25, 32])
        for (const shift of [0, 0.25, 0.5, 0.75]) {
          ctx.font = family.replace('SIZE', size);
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, 44, 50);
          ctx.fillStyle = '#071f43';
          ctx.fillText(code, 5 + shift, 37);
          const p = grayInk(ctx.getImageData(0, 0, 44, 50).data);
          let u = 44,
            v = 50,
            r = 0,
            b = 0;
          for (let i = 0; i < p.length; i++)
            if (p[i] < 127) {
              const x = i % 44,
                y = Math.floor(i / 44);
              u = Math.min(x, u);
              v = Math.min(y, v);
              r = Math.max(x + 1, r);
              b = Math.max(y + 1, b);
            }
          if (r > u && b > v) records.push(tokenShape(p, 44, u, r, v, b));
        }
      model[code] = records;
    }
    bank.push(model);
  }
  printModels = bank;
  return bank;
}
function matchPrintedRow(shapes, bank) {
  let best,
    lowest = Infinity;
  for (const model of bank) {
    let value = '',
      cost = 0;
    for (const { vector, zones, aspect, height } of shapes) {
      let min = 1,
        letter = '';
      for (const [code, variants] of Object.entries(model)) {
        for (const example of variants) {
          let sum =
            (0.078 * Math.abs(aspect - example.aspect) +
              Math.min(0.018, 0.003 * Math.abs(height - example.height))) *
            vector.length;
          for (let i = 0; i < 12; i++) sum += 10 * (example.zones[i] - zones[i]) ** 2;
          for (let i = 0; i < vector.length && sum < min * vector.length; i++) {
            const d = example.vector[i] - vector[i];
            sum += d * d;
          }
          if (sum < min * vector.length) {
            letter = code;
            min = sum / vector.length;
          }
        }
      }
      if (min > 0.19 || (!value && letter !== 'F')) break;
      // Closed curves retain a left stem through the middle. An 8 has
      // two closed counters, while a 3 has an open center-left edge.
      if (letter === '8' && zones[3] < 0.18 && zones[6] < 0.19) letter = '3';
      if (
        letter === 'D' &&
        vector[0] < 0.15 &&
        zones[0] < 0.7 &&
        zones[9] < 0.8 &&
        Math.max(zones[3], zones[6]) > 0.47
      )
        letter = '0';
      value += letter;
      cost += min;
    }
    if (trackingID(value) && cost / 21 < 0.084 && cost < lowest) {
      best = value;
      lowest = cost;
    }
  }
  return best || '';
}
async function straightNumbers(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas'),
      scale = Math.min(1, 2000 / Math.max(image.naturalWidth, image.naturalHeight));
    const w = (canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))),
      h = (canvas.height = Math.max(1, Math.round(image.naturalHeight * scale)));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(image, 0, 0, w, h);
    const px = grayInk(ctx.getImageData(0, 0, w, h).data),
      rows = printRows(px, w, h);
    if (!rows.length) return [];
    const models = typeModels(),
      values = [];
    for (const row of rows) {
      const shapes = row.segments.map(([left, right]) => tokenShape(px, w, left, right, row.y1, row.y2));
      const n = matchPrintedRow(shapes, models);
      if (n && !values.includes(n)) values.push(n);
    }
    return values;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Image-to-text fallback. Static assets are checked against the build manifest. No user image leaves this browser.
function printedNumbers(text) {
  const found = new Set(),
    matches = String(text || '')
      .slice(0, 30000)
      .toUpperCase()
      .split(/\r?\n/);
  for (const line of matches) {
    const normalized = line.replace(/[‐‑–—]/g, '-');
    for (const m of normalized.matchAll(/(?:^|[^A-Z0-9])([F](?:[\t \-]*[0-9A-FOIL|]){20})(?![A-Z0-9])/g)) {
      const n = m[1]
        .replace(/[ \t-]/g, '')
        .replace(/O/g, '0')
        .replace(/[IL|]/g, '1');
      if (trackingID(n)) found.add(n);
      if (found.size === 25) return Array.from(found);
    }
  }
  return Array.from(found);
}
async function ocrBundle(id, signal) {
  const { tag, parts } = ocrFiles[id],
    portions = [];
  async function read(i) {
    const path = 'assets/ocr-' + id + '-' + tag.slice(0, 8) + '-' + i + '.txt';
    const r = await fetch(path, { signal, credentials: 'omit', cache: 'force-cache' });
    if (!r.ok) throw Error('Scanner asset unavailable.');
    const raw = atob((await r.text()).trim()),
      arr = new Uint8Array(raw.length);
    for (let j = 0; j < raw.length; j++) arr[j] = raw.charCodeAt(j);
    portions[i] = arr;
  }
  for (let i = 0; i < parts; i += 3)
    await Promise.all(Array.from({ length: Math.min(3, parts - i) }, (_, j) => read(i + j)));
  const blob = new Blob(portions);
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
  if (digest !== tag) throw Error('Scanner asset incomplete.');
  return blob;
}
let ocrReady;
async function getTextAssets() {
  if (!ocrReady) {
    const controller = new AbortController(),
      cancel = setTimeout(() => controller.abort(), 30000);
    ocrReady = Promise.all([
      ocrBundle('core', controller.signal),
      ocrBundle('eng', controller.signal),
      loadVendor('ocr-6.min.js', 'Tesseract'),
    ])
      .then(async ([core, model]) => {
        const code = new Response(core.stream().pipeThrough(new DecompressionStream('gzip')));
        return {
          code: new Blob([await code.arrayBuffer()], { type: 'application/javascript' }),
          data: new Uint8Array(await model.arrayBuffer()),
        };
      })
      .catch((error) => {
        ocrReady = null;
        throw error;
      })
      .finally(() => clearTimeout(cancel));
  }
  return ocrReady;
}
async function workingPicture(file) {
  const image = new Image(),
    url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    const w = image.naturalWidth,
      h = image.naturalHeight;
    if (!w || !h) throw Error('Photo unavailable.');
    const scale = Math.min(4, Math.max(1, 1750 / w), 2800 / Math.max(w, h), Math.sqrt(4500000 / (w * h)));
    const cw = Math.round(w * scale),
      ch = Math.round(h * scale);
    const canvas = document.createElement('canvas');
    canvas.width = cw + 44;
    canvas.height = ch + 44;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 22, 22, cw, ch);
    return { canvas, ratio: w / h };
  } finally {
    URL.revokeObjectURL(url);
  }
}
function checkOcrView(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const bitmap = ctx.getImageData(0, 0, canvas.width, canvas.height),
    p = bitmap.data;
  for (let i = 0; i < p.length; i += 4) {
    const light = (p[i] + 2 * p[i + 1] + p[i + 2]) * 0.25;
    p[i] = p[i + 1] = p[i + 2] = Math.max(0, Math.min(255, (light - 158) * 2.1 + 128));
  }
  ctx.putImageData(bitmap, 0, 0);
  return canvas;
}
async function scanPrinted(file, dialog, report) {
  report('Checking for printed tracking numbers…');
  const straight = await straightNumbers(file).catch(() => []);
  if (straight.length || !dialog.isConnected) return straight;
  if (typeof WebAssembly === 'undefined' || !window.DecompressionStream || !crypto.subtle) return [];
  report('Preparing text reader on this device…');
  const [{ canvas, ratio }, assets] = await Promise.all([workingPicture(file), getTextAssets()]);
  if (!dialog.isConnected) return [];
  const url = URL.createObjectURL(assets.code);
  let stop = false,
    worker,
    timer,
    abort;
  const cancel = () => {
    stop = true;
    worker?.terminate();
    abort?.(Error('Reader stopped.'));
  };
  dialog.addEventListener('modalclose', cancel, { once: true });
  const cutoff = new Promise((_, reject) => {
    abort = reject;
    timer = setTimeout(cancel, 35000);
  });
  try {
    return await Promise.race([
      cutoff,
      (async () => {
        worker = await window.Tesseract.createWorker([{ code: 'eng', data: assets.data }], 1, {
          corePath: url + '#core.js',
          workerPath: 'assets/ocr-worker-6.min.js',
          workerBlobURL: false,
          cacheMethod: 'none',
          errorHandler: () => abort?.(Error('Reading failed.')),
        });
        if (stop) {
          worker.terminate();
          return [];
        }
        const line = ratio >= 4;
        report('Reading the printed number…');
        await worker.setParameters({
          tessedit_pageseg_mode: line ? '7' : '11',
          user_defined_dpi: '300',
          preserve_interword_spaces: '1',
        });
        const read = async () => printedNumbers((await worker.recognize(canvas)).data.text);
        let ids = await read();
        if (ids.length || stop) return ids;
        report('Checking the letters and digits…');
        checkOcrView(canvas);
        await worker.setParameters({
          tessedit_pageseg_mode: line ? '13' : '6',
          tessedit_char_whitelist: 'ABCDEFabcdef0123456789OiIl- ',
        });
        ids = await read();
        return ids;
      })(),
    ]);
  } finally {
    stop = true;
    clearTimeout(timer);
    dialog.removeEventListener('modalclose', cancel);
    await worker?.terminate();
    URL.revokeObjectURL(url);
  }
}
function offerNumbers(dialog, values, info, accept) {
  const panel = dialog.querySelector('[data-read-text]');
  const list = Array.from(new Set(values)).filter(trackingID).slice(0, 25);
  if (!list.length || !dialog.isConnected) return false;
  info.textContent =
    list.length > 1
      ? 'Found ' + list.length + ' numbers. Check each selected number against your image.'
      : 'Check the number against your original image before using it.';
  const many = list.length > 1;
  panel.innerHTML =
    '<div class="read-heading"><strong>' +
    (many ? 'Select tracking numbers' : 'Printed tracking number') +
    '</strong>' +
    (many ? '<button type="button" class="plain" data-all>Select all</button>' : '') +
    '</div>' +
    '<div class="print-matches">' +
    list
      .map(
        (n, i) => `<div class="print-match">
 ${many ? '<input type="checkbox" title="Include this number" aria-label="Select number ' + (i + 1) + '" ' + (i === 0 ? 'checked' : '') + '>' : ''}
 <input type="text" value="${esc(n)}" id="${i ? 'scan-read-' + i : 'scan-read'}" aria-label="${many ? 'Tracking number ' + (i + 1) : 'Printed tracking number'}" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="45">
 </div>`,
      )
      .join('') +
    '</div><div class="read-error" role="alert"></div><button class="btn" data-use type="button"></button>';
  panel.hidden = false;
  const rows = Array.from(panel.querySelectorAll('.print-match')),
    apply = panel.querySelector('[data-use]'),
    allBtn = panel.querySelector('[data-all]'),
    err = panel.querySelector('.read-error');
  const selected = () => rows.filter((row) => !many || row.querySelector('[type=checkbox]').checked);
  const render = () => {
    const chosen = selected().length;
    apply.disabled = !chosen;
    apply.innerHTML = (chosen > 1 ? 'Use ' + chosen + ' numbers' : 'Use this number') + glyph('arrow', 16);
    if (allBtn) allBtn.textContent = chosen === rows.length ? 'Deselect all' : 'Select all';
    err.textContent = '';
  };
  if (allBtn)
    allBtn.onclick = () => {
      const checked = selected().length !== rows.length;
      rows.forEach((r) => (r.querySelector('[type=checkbox]').checked = checked));
      render();
    };
  panel.onchange = render;
  panel.oninput = (e) => {
    if (many && e.target.type === 'text')
      e.target.closest('.print-match').querySelector('[type=checkbox]').checked = true;
    render();
  };
  apply.onclick = () => {
    const numbers = [];
    for (const row of selected()) {
      const field = row.querySelector('[type=text]'),
        n = normalizeTracking(field.value);
      if (!trackingID(n)) {
        err.textContent = 'Use F followed by 20 digits or letters A to F.';
        field.focus();
        return;
      }
      numbers.push(n);
    }
    if (numbers.length) accept(numbers);
  };
  panel.onkeydown = (e) => {
    if (e.key === 'Enter' && e.target.type === 'text') {
      e.preventDefault();
      apply.click();
    }
  };
  render();
  panel.scrollIntoView({ block: 'nearest' });
  return true;
}

// A full label often places its Code 128 well below the center of the picture.
// Locate continuous bands of dark/light transitions, then try the middle of each
// band in both orientations. Decoding and image processing stay on this device.
function labelScanBands(data, width, height) {
  const groups = [];
  let start = -1,
    total = 0;
  for (let y = 0; y <= height; y++) {
    let transitions = 0;
    if (y < height) {
      let dark = false;
      for (let i = y * width * 4, end = i + 4 * width; i < end; i += 4) {
        const light = (data[i] + data[i + 1] * 2 + data[i + 2]) / 4;
        if (!dark && light < 100) {
          transitions++;
          dark = true;
        }
        if (dark && light > 160) {
          transitions++;
          dark = false;
        }
      }
    }
    if (transitions >= 66) {
      if (start < 0) {
        start = y;
        total = 0;
      }
      total += transitions;
    } else if (start >= 0) {
      const length = y - start;
      if (length >= 2)
        groups.push({ row: Math.floor((y + start) / 2), score: Math.sqrt(length) * Math.min(total / length, 170) });
      start = -1;
    }
  }
  return groups
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((e) => e.row);
}
function tryBarcode(reader, canvas) {
  try {
    return scanCode(reader.decodeFromCanvas(canvas).getText());
  } catch {
    return '';
  }
}
async function scanLabelFile(reader, file, cancelled) {
  const src = URL.createObjectURL(file);
  const picture = new Image();
  try {
    picture.src = src;
    await picture.decode();
    if (cancelled()) return '';
    const longer = Math.max(picture.naturalWidth, picture.naturalHeight);
    if (!longer) return '';
    const scale = Math.min(1, 2600 / longer);
    const w = Math.max(1, Math.round(picture.naturalWidth * scale)),
      h = Math.max(1, Math.round(picture.naturalHeight * scale));
    const frame = document.createElement('canvas'),
      band = document.createElement('canvas');
    let different = false;
    for (const vertical of [false, true]) {
      if (cancelled()) return '';
      const cw = (frame.width = vertical ? h : w),
        ch = (frame.height = vertical ? w : h);
      const ctx = frame.getContext('2d', { willReadFrequently: true });
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, cw, ch);
      ctx.save();
      if (vertical) {
        ctx.translate(h, 0);
        ctx.rotate(Math.PI / 2);
      }
      ctx.drawImage(picture, 0, 0, w, h);
      ctx.restore();
      const pixels = ctx.getImageData(0, 0, cw, ch).data,
        rows = labelScanBands(pixels, cw, ch);
      band.width = cw + 64;
      band.height = 48;
      const bc = band.getContext('2d', { willReadFrequently: true });
      bc.imageSmoothingEnabled = false;
      bc.fillStyle = 'white';
      bc.fillRect(0, 0, band.width, band.height);
      for (const row of rows) {
        if (cancelled()) return '';
        bc.drawImage(frame, 0, row, cw, 1, 32, 0, cw, band.height);
        const found = tryBarcode(reader, band);
        if (trackingID(found)) return found;
        if (found) different = true;
        if (row === rows[0] || row === rows[1]) {
          const narrow = readScanBand(reader, sampleScanRow(pixels, cw, ch, row));
          if (trackingID(narrow)) return narrow;
        }
      }
      const found = tryBarcode(reader, frame);
      if (trackingID(found)) return found;
      if (found) different = true;
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    if (different) return 'other';
    return '';
  } finally {
    URL.revokeObjectURL(src);
  }
}
function addScan(existing, incoming) {
  const codes = [...new Set([...parseTracking(existing), scanCode(incoming)])];
  if (!trackingID(scanCode(incoming))) return { error: 'This barcode is not a Fulfillment tracking number.' };
  if (codes.length > 25)
    return { error: 'Use up to 25 tracking numbers. Choose fewer numbers or track your list first.' };
  return { value: codes.join('\n') };
}
function appendScans(existing, input) {
  let result = { value: existing };
  const values = Array.isArray(input) ? input : [input];
  for (const code of values) {
    result = addScan(result.value, code);
    if (result.error) return result;
  }
  return result;
}
function scanCamera() {
  const m = modal(
    'Scan a package',
    `<p>Scan a barcode or QR code, or choose an image with a printed tracking number.</p>
  <video id="scan-video" playsinline muted hidden></video>
  <div id="scan-status" role="status">Loading scanner…</div><div data-read-text hidden></div><div class="scan-actions">
  <button class="btn" id="scan-start">${glyph('camera', 19)} Start camera</button>
  <label class="choose-label">${glyph('photo', 19)} Choose a photo<input id="scan-image" type="file" accept="image/*"></label></div>
  <p class="field-hint">Photos stay on this device. Use a clear image with the whole code visible. For printed text, crop closely around the number.</p>`,
  );
  const video = m.querySelector('video'),
    start = m.querySelector('#scan-start'),
    pick = m.querySelector('#scan-image'),
    info = m.querySelector('#scan-status');
  let controls = null,
    closed = false,
    reading = false,
    started = false;
  function stop() {
    controls?.stop();
    controls = null;
    video.srcObject?.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
    video.hidden = true;
    started = false;
    start.disabled = false;
    start.innerHTML = glyph('camera', 19) + ' Start camera';
  }
  m.addEventListener('modalclose', () => {
    closed = true;
    stop();
  });
  function accept(text) {
    if (closed) return;
    const area = $('#tracking-form')?.elements.tracking;
    if (!area) return;
    const result = appendScans(area.value, text);
    if (result.error) {
      info.textContent = result.error;
      return;
    }
    area.value = result.value;
    area.dispatchEvent(new Event('input'));
    closeModal();
    area.focus({ preventScroll: true });
    area.scrollIntoView({ block: 'nearest' });
  }
  async function reader() {
    await loadVendor('reader.min.js', 'ZXingBrowser');
    return new window.ZXingBrowser.BrowserMultiFormatReader();
  }
  reader()
    .then(() => {
      if (!closed && !started && !reading) info.textContent = 'Ready to scan.';
    })
    .catch(() => {
      if (!closed) info.textContent = 'The scanner could not load. Check your connection and try again.';
    });
  start.onclick = async () => {
    if (started) {
      stop();
      info.textContent = 'Camera stopped.';
      return;
    }
    if (reading) return;
    m.querySelector('[data-read-text]').hidden = true;
    started = true;
    start.disabled = true;
    pick.disabled = true;
    info.textContent = 'Opening camera…';
    try {
      const r = await reader();
      if (closed) return;
      video.hidden = false;
      controls = await r.decodeFromVideoDevice(undefined, video, (result, error, c) => {
        if (result && !reading && started && !closed) {
          controls = c;
          accept(result.getText());
        }
      });
      if (closed) {
        stop();
        return;
      }
      start.textContent = 'Stop camera';
      start.disabled = false;
      info.textContent = 'Center the barcode in the camera view.';
    } catch {
      stop();
      info.textContent = 'Check camera permission or choose a label photo.';
    } finally {
      pick.disabled = false;
    }
  };
  pick.onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file || closed || reading) return;
    stop();
    m.querySelector('[data-read-text]').hidden = true;
    if (
      !file.size ||
      file.size > 16 * 1024 * 1024 ||
      !/^image\/(jpeg|jpg|png|webp|avif|gif|bmp|heic|heif)$/i.test(file.type)
    ) {
      info.textContent = 'Choose a photo of up to 16 MB. JPEG and PNG work best.';
      return;
    }
    reading = true;
    start.disabled = true;
    pick.disabled = true;
    info.textContent = 'Reading label…';
    try {
      let code = '';
      try {
        const r = await reader();
        if (!closed) code = await scanLabelFile(r, file, () => closed);
      } catch {}
      if (closed) return;
      if (trackingID(code)) {
        accept(code);
        return;
      }
      const values = await scanPrinted(file, m, (s) => {
        if (!closed) info.textContent = s;
      });
      if (closed || offerNumbers(m, values, info, accept)) return;
      info.textContent =
        code === 'other'
          ? 'This code is not a Fulfillment tracking number. Try the printed number instead.'
          : 'No clear number found. Crop around the tracking number, try a sharper photo or type it in.';
    } catch {
      if (!closed)
        info.textContent = 'Could not read this image. Try a clear JPEG or PNG, or enter the tracking number.';
    } finally {
      reading = false;
      start.disabled = false;
      pick.disabled = false;
    }
  };
}
function validateImport(text) {
  const numbers = parseTracking(
    String(text || '')
      .replace(/^\uFEFF/, '')
      .replace(/"/g, ''),
  );
  if (!numbers.length || numbers.length > 25) return { error: 'Enter between 1 and 25 tracking numbers.' };
  const bad = numbers.findIndex((c) => !trackingID(c));
  if (bad !== -1)
    return {
      error:
        'Check entry ' +
        (bad + 1) +
        '. Use a Fulfillment number starting with F followed by 20 letters (A–F) or digits.',
    };
  return { value: Array.from(new Set(numbers)).join('\n') };
}
function importNumbers() {
  const m = modal(
    'Import tracking numbers',
    `<p>Select a TXT or CSV file, or paste up to 25 tracking numbers below. Use one number per line.</p><label>Choose file<input id="tracking-file" type="file" accept=".txt,.csv,text/plain,text/csv"></label>
 <label for="import-text">Tracking numbers</label><textarea id="import-text" rows="5" maxlength="2000" placeholder="One tracking number per line"></textarea>
 <div id="import-error" role="alert"></div><button class="btn" id="import-apply">Import numbers ${glyph('arrow', 18)}</button>`,
  );
  const area = m.querySelector('#import-text'),
    error = m.querySelector('#import-error'),
    apply = m.querySelector('#import-apply');
  area.oninput = () => (error.textContent = '');
  m.querySelector('#tracking-file').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    area.value = '';
    error.textContent = '';
    if (!/\.(txt|csv)$/i.test(file.name) || file.size > 100000) {
      error.textContent = 'Choose a TXT or CSV file smaller than 100 KB.';
      return;
    }
    apply.disabled = true;
    try {
      area.value = (await file.text()).replace(/"/g, '').trim();
      const checked = validateImport(area.value);
      error.textContent = checked.error || '';
    } catch {
      error.textContent = 'Unable to read this file. Paste your list below.';
    } finally {
      apply.disabled = false;
    }
  };
  apply.onclick = () => {
    const list = validateImport(area.value);
    if (list.error) {
      error.textContent = list.error;
      area.focus();
      return;
    }
    const target = $('#tracking-form').elements.tracking;
    target.value = list.value;
    target.dispatchEvent(new Event('input'));
    closeModal();
    target.focus({ preventScroll: true });
  };
}

function drawTrackingQR(el, number) {
  if (!el || !trackingID(number) || !window.qrcode) return;
  const qr = window.qrcode(0, 'M');
  qr.addData('https://fulfilment.site/#track/' + number, 'Byte');
  qr.make();
  const count = qr.getModuleCount(),
    margin = 4,
    side = count + 2 * margin;
  const path = [];
  for (let y = 0; y < count; y++)
    for (let x = 0; x < count; x++) {
      if (qr.isDark(y, x)) path.push('M' + (margin + x) + ' ' + (margin + y) + 'h1v1h-1z');
    }
  el.innerHTML =
    '<svg viewBox="0 0 ' +
    side +
    ' ' +
    side +
    '" xmlns="http://www.w3.org/2000/svg" aria-label="QR code for package tracking" role="img" shape-rendering="crispEdges"><rect width="' +
    side +
    '" height="' +
    side +
    '" fill="white"/><path d="' +
    path.join('') +
    '" fill="black"/></svg>';
}
// Render only a server-authorized shipment. Check the current revision immediately
// before printing so an old, corrected or cancelled label is not printed by mistake.
function labelMarkup(s) {
  const training = s.is_test,
    active = s.status === 'label_created';
  const note = !active
    ? s.status === 'cancelled'
      ? 'Cancelled. This label cannot be used.'
      : 'This parcel is no longer awaiting pickup. A copy of its original label is shown for your records.'
    : training
      ? 'Private trial. Do not use this label for a physical shipment.'
      : 'Confirm the addresses before printing. Arrange pickup and payment with Fulfillment.';
  const banner = !active
    ? (training ? 'Private trial · ' : 'Record only · ') + status(s.status)
    : training
      ? 'Private trial · Do not ship'
      : '';
  const person = (o) => `<strong>${esc(o.name)}</strong>
   ${o.contact_name && o.contact_name !== o.name ? '<div>' + esc(o.contact_name) + '</div>' : ''}
   <div>${esc(o.address)}</div>
   ${o.address2 ? '<div>' + esc(o.address2) + '</div>' : ''}
   <div>${esc(o.city)}${o.region ? ', ' + esc(o.region) : ''} ${esc(o.postal_code)}</div>
   <div>United States${o.phone ? ' · ' + esc(o.phone) : ''}</div>`;
  return `<section class="page printarea">
   <div class="label-toolbar no-print">
     <a href="#shipment/${esc(s.id)}">← Shipment details</a>
     <div class="resource-head"><h1>Shipping label</h1>${active ? '<button id="print" type="button" class="btn" disabled>' + glyph('label', 19) + ' Print label</button>' : actionLink('track/' + s.tracking_number, 'Track package', 'btn')}</div>
     <p>${esc(note)}</p>
     <div id="label-state" role="status" aria-live="polite"></div>
   </div>
   <article class="labelsheet" aria-label="Fulfillment shipping label">
    <div class="label-banner"><img class="fulfillment-logo" src="assets/fulfillment.svg" alt="Fulfillment" width="1220" height="162"><strong>${esc(status(s.service_code))}</strong></div>
    ${banner ? '<div class="stamp">' + esc(banner) + '</div>' : ''}
    <div class="paper-origin"><small>From</small>${person(s.sender)}</div>
    <div class="paper-dest"><div><small>Ship to</small>${person(s.recipient)}</div>${active ? '<div class="label-qr"></div>' : ''}</div>
    <div class="paper-package"><span>${esc(shipmentMeasurements(s))}</span><span>US Domestic</span></div>
    <div class="paper-code">${active ? '<svg id="barcode" role="img" aria-label="Tracking barcode"></svg>' : ''}
     <strong class="mono">${esc(s.tracking_number)}</strong>
     <div>Created ${esc(date(s.created_at))}</div>
    </div>
   </article>
  </section>`;
}
async function label(id, version) {
  if (!requireUser()) return;
  shell('Shipping label', '<p>Loading your label…</p>');
  let lastSeen = '',
    linked = false,
    ready = false,
    request = null,
    rerun = false;
  async function draw(s) {
    app.innerHTML = labelMarkup(s);
    ready = false;
    if (s.status !== 'label_created') return;
    const button = $('#print'),
      note = $('#label-state');
    try {
      await Promise.all([
        loadVendor('label-code128.min.js', 'JsBarcode'),
        loadVendor('label-qr.js', 'qrcode').catch(() => {}),
      ]);
      if (version !== routeVersion || !button.isConnected) return;
      window.JsBarcode('#barcode', s.tracking_number, {
        format: 'CODE128',
        displayValue: false,
        height: 60,
        margin: 12,
        marginLeft: 24,
        marginRight: 24,
        width: 2,
      });
      try {
        drawTrackingQR(app.querySelector('.label-qr'), s.tracking_number);
      } catch {
        /* Code 128 is independently usable. */
      }
      button.disabled = false;
      ready = true;
      button.onclick = async () => {
        if (!button.isConnected || version !== routeVersion || !ready) return;
        button.disabled = true;
        try {
          await refresh();
          if (ready && button.isConnected && version === routeVersion) window.print();
        } finally {
          if (button.isConnected) button.disabled = false;
        }
      };
    } catch {
      if (!button.isConnected) return;
      note.textContent = 'The label barcode could not load. Check your connection and reload this page.';
    }
  }
  async function refresh() {
    if (version !== routeVersion) return;
    if (request) {
      rerun = true;
      return request;
    }
    request = (async () => {
      do {
        rerun = false;
        try {
          const s = await rpc('shipment', { p_id: id });
          if (version !== routeVersion) return;
          if (!s || s.id !== id || !trackingID(s.tracking_number)) throw Error('This label is unavailable.');
          if (!linked) {
            startTrackingStream(s, refresh, version);
            onResume = refresh;
            linked = true;
          }
          if (lastSeen !== s.updated_at || (!ready && s.status === 'label_created')) {
            const changed = lastSeen && lastSeen !== s.updated_at;
            await draw(s);
            if (version !== routeVersion) return;
            const message = $('#label-state');
            if (changed && ready && message)
              message.textContent = 'This label was updated. Review the changes before printing again.';
            lastSeen = s.updated_at;
          }
        } catch (error) {
          if (version !== routeVersion) return;
          ready = false;
          lastSeen = '';
          shell(
            'Shipping label',
            '<p role="alert">Unable to confirm the current label. Check your connection and access to this shipment.</p><div class="button-row"><button type="button" class="btn" id="retry-label">Try again</button>' +
              actionLink('shipments', 'My shipments') +
              '</div>',
          );
          $('#retry-label').onclick = refresh;
          if (!linked) onResume = refresh;
        }
      } while (rerun && version === routeVersion);
    })();
    try {
      await request;
    } finally {
      request = null;
    }
  }
  await refresh();
}

// The first screen remains usable without motion or an image request.
function home() {
  const tools = [
    ['box', 'Create a shipment', 'ship'],
    ['calculator', 'Calculate a rate', 'quote'],
    ['calendar', 'Arrange a pickup', 'pickup'],
    ['label', 'Print a label', 'shipments'],
  ];
  const resources = [
    [
      ['box', 'Choose your packaging', 'Check box sizes and pick the packaging that fits.', 'packaging'],
      ['van', 'Schedule a pickup', 'Confirm your service area and arrange a handoff.', 'pickup'],
      ['undo', 'Manage returns', 'Prepare a return and follow the shipment back.', 'returns'],
      ['help', 'Business support', 'Get help with regular shipments and account questions.', 'business'],
    ],
    [
      ['box', 'Pack your parcel', 'Protect the contents and measure the outside of the box.', 'packing'],
      ['pin', 'Find a package', 'Read the last update and see where to get help.', 'where-package'],
      ['camera', 'View delivery photos', 'Find proof shared with your tracking number.', 'proof-help'],
      ['label', 'Print your label', 'Prepare a readable label and attach it to the parcel.', 'labels'],
    ],
  ];
  app.innerHTML = `<section class="dispatch-hero">
   <div class="dispatch-photo"><img src="assets/neighborhood-delivery.jpg" width="1536" height="1024" alt="Courier carrying a parcel along a neighborhood street" fetchpriority="high"></div>
   <div class="wide-frame"><div class="dispatch-copy">
    <p class="hero-kicker" data-enter><i></i> United States delivery</p>
    <h1 data-enter>Every package.<br>Every connection.</h1>
    <div class="dispatch-tools" data-enter>
     <div class="dispatch-tabs" aria-label="Shipping tools" role="tablist">${[
       ['pin', 'Track'],
       ['box', 'Ship'],
       ['help', 'Help'],
     ]
       .map(
         ([icon, name], i) =>
           `<button role="tab" type="button" id="dispatch-${i}" aria-controls="dispatch-panel-${i}" aria-selected="${!i}" tabindex="${i ? -1 : 0}">${glyph(icon, 20)}${name}</button>`,
       )
       .join('')}</div>
     <div id="dispatch-panel-0" role="tabpanel" aria-labelledby="dispatch-0">
      <form id="front-track" class="front-track">
       <div class="front-input"><label for="front-code" class="sr-only">Tracking number</label><input id="front-code" name="tracking" placeholder="Tracking number" spellcheck="false" autocomplete="off" autocapitalize="characters" required maxlength="650">
        <button type="button" id="front-camera" title="Scan a barcode" aria-label="Scan a barcode">${glyph('camera', 23)}</button></div>
       <button class="btn" type="submit">Track ${glyph('arrow', 19)}</button>
      </form>
      <div class="front-more"><a href="#track">Track multiple packages</a><span></span><button id="front-reference" type="button">Track by reference</button></div>
     </div>
     <div id="dispatch-panel-1" role="tabpanel" aria-labelledby="dispatch-1" hidden>
       <div class="front-more">${actionLink('ship', 'Create a shipment', 'btn')}${actionLink('quote', 'Get a quote')}</div>
       <div class="front-more">${linkTo('packaging', 'Choose packaging')}${linkTo('pickup', 'Schedule a pickup')}</div>
     </div>
     <div id="dispatch-panel-2" role="tabpanel" aria-labelledby="dispatch-2" hidden>
       <form id="front-help" class="front-track"><div class="front-input"><input name="help" aria-label="Search for help" placeholder="Search help topics" maxlength="120" required></div><button class="btn">Search ${glyph('search', 19)}</button></form>
       <div class="front-more">${linkTo('where-package', 'Find a package')}${linkTo('support', 'Help center')}${linkTo('contact', 'Contact us')}</div>
     </div>
    </div>
   </div></div>
  </section>
  <nav class="quick-bar wide-frame" aria-label="Popular shipping tools">${tools.map(([icon, label, id]) => `<a href="#${id}"><span class="quick-symbol">${glyph(icon, 31)}</span><span>${label}</span>${glyph('right', 17)}</a>`).join('')}</nav>
  <section class="wide-frame home-resources">
    <div class="resource-head"><h2>Shipping resources</h2><div role="group" class="resource-switch" aria-label="Shipping resources"><button aria-pressed="true">Business</button><button aria-pressed="false">Personal</button></div></div>
    <div id="resource-body" class="resource-links"></div>
  </section>
  <section class="home-packing"><div class="wide-frame packing-layout"><div class="custom-box">${packageArt('large')}</div>
   <div><p class="scene-label">Preparing a shipment</p><h2>Pack it right the first time.</h2><p>Choose a sturdy box, protect the corners and check the size before you print a label.</p>${actionLink('guide', 'Read the shipping guide', 'btn outline')}</div>
  </div></section>
  <section class="wide-frame home-lower"><div><h2>${session ? 'Your shipments' : 'One place for every shipment'}</h2><p>Find a label, check the latest scan and save packages to your watchlist.</p>
    ${actionLink(session ? 'shipments' : 'register', session ? 'View my shipments' : 'Create an account', 'btn')}</div>
    <div class="home-topic-links">${[
      ['status', 'Understand tracking updates'],
      ['coverage', 'Check US service coverage'],
      ['about', 'About Fulfillment'],
      ['contact', 'Contact support'],
    ]
      .map(([p, l]) => actionLink(p, l))
      .join('')}</div>
  </section>`;
  const tabs = all('.dispatch-tabs button');
  function choose(i) {
    tabs.forEach((b, j) => {
      b.setAttribute('aria-selected', String(i === j));
      b.tabIndex = i === j ? 0 : -1;
      $('#dispatch-panel-' + j).hidden = i !== j;
    });
    revealPanel($('#dispatch-panel-' + i));
  }
  tabs.forEach((b, i) => {
    b.onclick = () => choose(i);
    b.onkeydown = (e) => {
      const dest = { ArrowRight: (i + 1) % 3, ArrowLeft: (i + 2) % 3, Home: 0, End: 2 }[e.key];
      if (dest != null) {
        e.preventDefault();
        choose(dest);
        tabs[dest].focus();
      }
    };
  });
  $('#front-track').onsubmit = (e) => {
    e.preventDefault();
    const v = normalizeTracking(e.target.elements.tracking.value);
    if (!v) return;
    location.hash = 'track/' + encodeURIComponent(v);
  };
  $('#front-help').onsubmit = (e) => {
    e.preventDefault();
    goSearch(e.target.elements.help.value);
  };
  $('#front-reference').onclick = referenceModal;
  $('#front-camera').onclick = () => {
    location.hash = 'track';
    openCameraOnTrack = true;
  };
  const controls = all('.resource-switch button');
  const showGroup = (index, animate = true) => {
    controls.forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
    $('#resource-body').innerHTML = resources[index]
      .map(
        ([icon, title, copy, key]) =>
          `<a href="#${key}">${glyph(icon, 27)}<h3>${title} ${glyph('arrow', 17)}</h3><p>${copy}</p></a>`,
      )
      .join('');
    if (animate) revealPanel($('#resource-body'));
  };
  controls.forEach((b, i) => (b.onclick = () => showGroup(i)));
  showGroup(0, false);
}
let openCameraOnTrack = false;
function renderFooter() {
  const groups = [
    ['Support', ['support', 'tracking-support', 'where-package', 'guide', 'international', 'preferences']],
    ['Fulfillment', ['about', 'services', 'business', 'coverage', 'packaging', 'sitemap']],
    ['Shipping tools', ['ship', 'quote', 'pickup', 'shipments', 'returns', 'cancel-shipment']],
    ['Connect with us', ['contact', 'email', 'account-help', 'account', 'operations', 'settings']],
  ];
  const footer = document.querySelector('.foot');
  footer.innerHTML = `<div class="wide-frame">
  <div class="foot-start"><a href="#home" aria-label="Fulfillment home"><img alt="Fulfillment" width="210" height="28" src="assets/fulfillment.svg"></a><a href="#support">${glyph('help', 19)} Help and support</a></div>
  <div class="site-groups">${groups.map(([name, pages]) => `<section><h2>${name}</h2>${pages.map((k) => `<a href="#${k}" ${['settings', 'operations'].includes(k) ? 'data-admin-only hidden' : ''}>${esc(pageNames[k])}</a>`).join('')}</section>`).join('')}</div>
  <div class="legal-row"><span>© ${new Date().getFullYear()} Fulfillment. All rights reserved.</span><nav aria-label="Legal and safety"><a href="#safety">Protect against fraud</a><a href="#privacy">Privacy notice</a><a href="#guide">Shipping information</a></nav></div>
  <p class="independent">Fulfillment is an independent US carrier. Tracking reflects events recorded by Fulfillment.</p>
 </div>`;
  updateSiteLinks();
}

function referenceModal() {
  if (!session) {
    modal(
      'Track by reference',
      '<p>Sign in to search your own shipments by reference or order number.</p>' +
        actionLink('sign-in', 'Sign in', 'btn'),
    );
    return;
  }
  const today = easternInput().slice(0, 10),
    start = easternInput(new Date(Date.now() - 90 * 86400000)).slice(0, 10);
  const box = modal(
    'Track by reference',
    `<p>Search shipments you created. Dates use US Eastern Time.</p>
 <form class="clean-form"><label>Shipment reference or order number<input name="reference" required maxlength="300"></label>
 <div class="pair-fields"><label>From<input type="date" name="start" value="${start}" required></label><label>Through<input type="date" name="end" value="${today}" required></label></div>
 <label>Destination ZIP code (optional)<input name="postal" inputmode="numeric" maxlength="10" placeholder="5-digit ZIP or ZIP+4" pattern="[0-9]{5}(-[0-9]{4})?"></label>
 <button class="btn">Find shipments</button><div class="ref-result" role="status"></div></form>`,
  );
  const form = box.querySelector('form'),
    out = form.querySelector('.ref-result');
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const v = Object.fromEntries(new FormData(form));
    if (!v.reference.trim() || v.start > v.end) {
      out.textContent = 'Enter a reference and check the date range.';
      return;
    }
    busy(form, true);
    out.textContent = 'Searching your shipments…';
    try {
      const found = await rpc('reference_search', {
        p_reference: v.reference.trim(),
        p_start: v.start,
        p_end: v.end,
        p_postal: v.postal,
      });
      out.innerHTML = found.length
        ? found
            .slice(0, 50)
            .map(
              (x) =>
                `<a href="#track/${esc(x.tracking_number)}"><strong>${esc(x.tracking_number)}</strong><small>${esc(status(x.status))} · ${esc(date(x.created_at))}</small></a>`,
            )
            .join('') + (found.length > 50 ? '<p>Showing 50 matches. Narrow the dates or add a ZIP code.</p>' : '')
        : '<p>No match in your shipments. Check the reference or widen the date range.</p>';
      out.querySelectorAll('a').forEach((a) => (a.onclick = closeModal));
    } catch (e) {
      out.textContent = e.message;
    } finally {
      busy(form, false);
    }
  };
  form.elements.reference.focus();
}
const extraWords = {
  watchlist: 'watch list saved tracking bookmark packages shared devices',
  track: 'tracking number search parcel status locate watchlist barcode scan where is my order track by reference',
  ship: 'ship create new tracking generation generate book send from address origin recipient print label buy postage',
  shipments: 'orders package history manage shipment tracking number print labels my parcels cancel new booking',
  'proof-help':
    'proof of delivery photo photos picture image pictures confirmation receipt handoff delivery proof pod see delivered',
  'where-package': 'where is my order delayed late missing package hasn’t arrived delivery date',
  'delivery-change': 'address error reschedule update change where redirect',
  status: 'shipped accepted scan out for delivery delivered label created movement transit',
  pickup: 'pick up schedule collection courier handover',
  packaging: 'box pak tube letter supplies sizes envelope small large express',
  quote:
    'how much does it cost charge rates price calculator package dimensions weight lbs pounds kg measurement estimate time',
  claims: 'report damage find stolen item file missing issue complaint',
  'sign-in': 'login log in sign in',
  register: 'register join create new account sign up signup',
  'forgot-password': 'forgotten password reset recover account login',
  contact: 'customer service phone email chat contact us questions help reach support',
  support: 'help center questions FAQ help support',
  operations: 'manage tracking admin update status change photo correct delivery',
  settings: 'administrator pricing USD confirm rates',
};
function canSeePage(id) {
  return !!isAdmin() || !['operations', 'settings', 'ebay'].includes(id);
}
function rankedPages(query, limit = 12) {
  const q = query.trim().toLowerCase().slice(0, 150);
  if (!q) return ['track', 'ship', 'pickup', 'shipments', 'proof-help', 'contact'].map((k) => [k, pageNames[k]]);
  const words = q
    .split(/[^a-z0-9]+/)
    .filter(
      (w) =>
        w &&
        ![
          'a',
          'an',
          'is',
          'the',
          'for',
          'in',
          'to',
          'how',
          'my',
          'i',
          'can',
          'do',
          'of',
          'and',
          'on',
          'where',
          'does',
          'it',
        ].includes(w),
    );
  const terms = words.length ? words : [q];
  return Object.entries(pageNames)
    .filter(([k]) => canSeePage(k) && !['proof', 'shipment', 'scan', 'label'].includes(k))
    .map(([k, v]) => {
      const page = contentPages[k],
        title = v.toLowerCase(),
        keys = extraWords[k] || '';
      const hay = [title, k, keys, page?.intro, ...(page?.sections || []).flat()].join(' ').toLowerCase();
      const score =
        terms.reduce((n, w) => n + (title.includes(w) ? 12 : keys.includes(w) ? 8 : hay.includes(w) ? 3 : -7), 0) +
        (title === q ? 90 : title.startsWith(q) ? 35 : title.includes(q) ? 17 : keys.includes(q) ? 13 : 0);
      return [k, v, score];
    })
    .filter((a) => a[2] > 0)
    .sort((a, b) => b[2] - a[2])
    .slice(0, limit);
}
function goSearch(raw) {
  const q = raw.trim();
  if (!q) return;
  const code = normalizeTracking(q);
  const next = trackingID(code) ? 'track/' + code : 'search/' + encodeURIComponent(q.slice(0, 150));
  closeSitePanel();
  if (location.hash === '#' + next) route();
  else location.hash = next;
}
function liveSearch(overlay) {
  const input = overlay.querySelector('input'),
    list = overlay.querySelector('.search-suggestions');
  input.maxLength = 150;
  input.type = 'search';
  input.setAttribute('enterkeyhint', 'search');
  input.setAttribute('aria-controls', 'search-matches');
  list.id = 'search-matches';
  list.setAttribute('aria-live', 'polite');
  function draw() {
    const q = input.value.trim(),
      code = normalizeTracking(q),
      hits = rankedPages(q, 6);
    list.dataset.caption = trackingID(code) ? 'Tracking number' : q ? 'Suggested results' : 'Popular topics';
    list.innerHTML = trackingID(code)
      ? `<a href="#track/${code}">${glyph('pin', 18)} Track ${esc(code)}</a>`
      : hits.length
        ? hits.map(([k, v]) => linkTo(k, v)).join('')
        : '<p>No matching topics. Try a tracking number or <a href="#support">visit help and support</a>.</p>';
    if (q && session && !trackingID(code))
      list.innerHTML += actionLink(
        (isAdmin() ? 'operations' : 'shipments') + '/' + encodeURIComponent(q.slice(0, 100)),
        isAdmin() ? 'Search carrier shipments' : 'Search my shipments',
      );
  }
  input.oninput = draw;
  draw();
  overlay.addEventListener('keydown', (event) => {
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    const links = [...list.querySelectorAll('a')],
      index = links.indexOf(event.target);
    if (!links.length || (event.target !== input && index < 0)) return;
    event.preventDefault();
    if (event.key === 'ArrowDown') (links[index + 1] || input).focus();
    else (index < 0 ? links.at(-1) : links[index - 1] || input).focus();
  });
  overlay.querySelector('form').onsubmit = (e) => {
    e.preventDefault();
    goSearch(input.value);
  };
}
function searchPage(query) {
  const q = decodeURIComponent(query || '')
    .trim()
    .slice(0, 150);
  if (trackingID(normalizeTracking(q))) {
    location.hash = 'track/' + normalizeTracking(q);
    return;
  }
  const matches = rankedPages(q, 30);
  app.innerHTML =
    editorialHero('Search Fulfillment', q ? 'Results for “' + esc(q) + '”' : 'Find shipping tools and answers.') +
    `<section class="editorial-section content-width"><form id="results-search" class="search-line"><input aria-label="Search website" name="q" required maxlength="150" value="${esc(q)}"><button class="btn">Search ${glyph('search', 18)}</button></form>
    ${session && q ? actionLink((isAdmin() ? 'operations' : 'shipments') + '/' + encodeURIComponent(q.slice(0, 100)), isAdmin() ? 'Search carrier shipments' : 'Search my shipments') : ''}
    <div class="search-results">${matches.length ? matches.map(([k, v]) => `<a href="#${k}"><h2>${esc(v)} ${glyph('right', 16)}</h2>${contentPages[k]?.intro ? '<span>' + esc(contentPages[k].intro) + '</span>' : ''}</a>`).join('') : '<p>No matching topics. Try tracking, shipping, labels or <a href="#support">visit the Help Center</a>.</p>'}</div></section>`;
  $('#results-search').onsubmit = (e) => {
    e.preventDefault();
    goSearch(e.target.elements.q.value);
  };
}

function badgeFor(state) {
  return `<span class="state-pill state-${esc(state)}"><i></i>${esc(status(state))}</span>`;
}
function shipmentRow(s, ops) {
  const { tracking_number: code, id } = s;
  return `<article class="parcel-row">
  <div class="row-ident"><div class="number-line"><a class="number" href="#shipment/${id}">${esc(code)}</a>${copyButton(code)}</div>
   <span class="date-label">${esc(date(s.created_at))}</span>
   ${s.sender.reference ? `<span class="reference-label">Ref. ${esc(s.sender.reference)}</span>` : ''}</div>
  <div class="row-route"><strong>${esc(s.recipient.name)}</strong><span>${esc(cityLabel(s.sender))} → ${esc(cityLabel(s.recipient))}</span></div>
  <div class="row-state">${badgeFor(s.status)}<span>${esc(s.status === 'cancelled' ? 'Label voided' : s.last_location || 'Awaiting pickup')}${s.photos ? ` · ${s.photos} photo${s.photos === 1 ? '' : 's'}` : ''}</span></div>
  <div class="row-direct">${actionLink(ops ? 'scan/' + id : 'track/' + code, ops ? (s.status === 'cancelled' ? 'View history' : 'Update status') : 'Track package', 'btn outline small-btn')}</div>
  <nav class="row-links" aria-label="Shipment actions">
   <a href="#shipment/${id}">View details</a>
   ${ops ? `<a href="#track/${code}">Customer tracking</a>` : ''}
   <a href="#label/${id}">${s.status === 'label_created' ? 'Print label' : 'View label'}</a>
   ${s.status === 'delivered' ? `<a href="#proof/${code}">Delivery proof</a>` : ''}
   ${ops && !s.is_test && /^\d{2}-\d{5}-\d{5}$/.test(s.sender.reference || '') ? `<a href="#ebay/${code}">eBay tracking</a>` : ''}
   ${!ops && s.status === 'label_created' ? `<button type="button" class="plain" data-cancel="${id}">Cancel shipment</button>` : ''}
  </nav></article>`;
}
function cancelParcel(id, success) {
  const layer = modal(
    'Cancel shipment?',
    `<p>Cancellation is available before pickup. The tracking history will remain on your account.</p><div class="actions"><button type="button" class="btn outline" data-back>Keep shipment</button><button type="button" class="btn danger" data-go>Cancel shipment</button></div><div role="status"></div>`,
  );
  layer.querySelector('[data-back]').onclick = closeModal;
  layer.querySelector('[data-go]').onclick = async (e) => {
    e.currentTarget.disabled = true;
    try {
      await rpc('cancel', { p_shipment: id });
      closeModal();
      await success();
    } catch (err) {
      layer.querySelector('[role=status]').textContent = err.message;
      layer.querySelector('[data-go]').disabled = false;
    }
  };
}
async function shipments(version, ops = false, rawQuery = '') {
  if (!requireUser()) return;
  if (ops && !isAdmin()) {
    shell(
      'Carrier operations',
      '<p>Use the administrator account to manage tracking.</p><a class="btn outline" href="#shipments">View my shipments</a>',
    );
    return;
  }
  let trial = ops ? rawQuery === 'trial' : trialMode;
  const first = rawQuery === 'trial' && ops ? '' : decodeURIComponent(rawQuery || '').slice(0, 100);
  const stats = [
    ['', 'All shipments'],
    ['label_created', 'Awaiting pickup'],
    ['moving', 'On the way'],
    ['delivered', 'Delivered'],
    ['exception', 'Exceptions'],
  ];
  const options = [
    'label_created',
    'moving',
    'picked_up',
    'in_transit',
    'out_for_delivery',
    'delivered',
    'exception',
    'returned',
    'cancelled',
  ];
  app.innerHTML = `<section class="workspace wide-frame">
  <div class="workspace-title"><div><p class="scene-label">${ops ? 'Carrier operations' : 'Your account'}</p><h1>${ops ? 'Manage tracking' : 'My shipments'}</h1></div>
   <div class="button-row">${ops ? '<a href="#ebay" class="quiet-link">eBay connection</a>' : ''}<a href="#ship" class="btn">${glyph('add', 18)} Create shipment</a></div></div>
  ${ops ? `<nav class="workspace-modes" aria-label="Shipment lists"><a href="#operations" ${!trial ? 'aria-current="page"' : ''}>Live shipments</a><a href="#operations/trial" ${trial ? 'aria-current="page"' : ''}>Trial shipments</a></nav>` : ''}
  ${trial ? '<div class="trial-ribbon">Private trial · Test shipments have no charge, public tracking or marketplace updates.</div>' : ''}
  <div class="status-strip" role="group" aria-label="Filter by status">${stats.map(([k, v]) => `<button type="button" data-state="${k}" aria-pressed="${k === ''}"><span>${v}</span><strong>–</strong></button>`).join('')}</div>
  <form id="shipment-search" class="workspace-search">
   <label>Search shipments<span class="input-icon">${glyph('search', 19)}<input type="search" name="query" maxlength="100" value="${esc(first)}" autocomplete="off" placeholder="Tracking number, name, reference, city or ZIP"></span></label>
   <label>Status<select name="state"><option value="">All statuses</option>${options.map((k) => `<option value="${k}">${k === 'moving' ? 'On the way' : esc(status(k))}</option>`).join('')}</select></label>
   <button type="submit" class="btn outline">Search</button>
  </form>
  <div class="list-controls"><div id="list-summary" role="status">Loading shipments…</div><button class="plain" id="refresh-list">Refresh</button></div>
  <div id="shipment-list" aria-busy="true"></div>
  <div id="list-pagination" class="button-row" hidden><button class="btn outline" id="list-prev" disabled>Previous</button><button class="btn outline" id="list-next" disabled>Next</button></div>
 </section>`;
  const f = $('#shipment-search'),
    list = $('#shipment-list'),
    summary = $('#list-summary'),
    filters = all('[data-state]'),
    pager = $('#list-pagination');
  let offset = 0,
    seq = 0,
    last = '',
    timer,
    signalTimer,
    loading = false,
    waiting = false;
  async function refresh(force = false) {
    if (version !== routeVersion) return;
    if (loading && !force) {
      waiting = true;
      return;
    }
    const n = ++seq;
    loading = true;
    list.setAttribute('aria-busy', 'true');
    const state = f.elements.state.value,
      query = f.elements.query.value.trim(),
      code = normalizeTracking(query);
    try {
      const data = await rpc('workspace', {
        p_ops: ops,
        p_search: trackingID(code) ? code : query,
        p_status: state,
        p_offset: offset,
        p_trial: trial,
      });
      if (n !== seq || version !== routeVersion) return;
      if (data.total && offset >= data.total) {
        offset = 25 * Math.floor((data.total - 1) / 25);
        return refresh(true);
      }
      rows = data.items;
      for (const b of filters) {
        b.setAttribute('aria-pressed', String(b.dataset.state === state));
        b.querySelector('strong').textContent = data.counts[b.dataset.state || 'all'];
      }
      const stamp = new Intl.DateTimeFormat('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        second: '2-digit',
        timeZone: 'America/New_York',
        timeZoneName: 'short',
      }).format(new Date());
      summary.textContent =
        (data.total ? `${offset + 1}–${Math.min(data.total, offset + 25)} of ${data.total}` : '0 shipments') +
        ' · Checked ' +
        stamp;
      const key = JSON.stringify([rows, !!query || !!state]);
      if (last !== key) {
        last = key;
        list.innerHTML = rows.length
          ? rows.map((s) => shipmentRow(s, ops)).join('')
          : `<div class="empty-pool">${glyph('box', 38)}<h2>${query || state ? 'No matching shipments' : 'No shipments yet'}</h2>${query || state ? '<button type="button" class="text-action" id="clear-results">Clear search and filters</button>' : trial && ops ? '<p>A booking from the trial account will appear here.</p>' : actionLink('ship', 'Create a shipment')}</div>`;
        list
          .querySelectorAll('[data-cancel]')
          .forEach((b) => (b.onclick = () => cancelParcel(b.dataset.cancel, () => refresh(true))));
        const clear = $('#clear-results');
        if (clear)
          clear.onclick = () => {
            f.elements.query.value = '';
            f.elements.state.value = '';
            apply();
          };
        revealPanel(list);
      }
      pager.hidden = data.total <= 25;
      $('#list-prev').disabled = offset === 0;
      $('#list-next').disabled = offset + 25 >= data.total;
    } catch (err) {
      if (n === seq && version === routeVersion) summary.textContent = 'Could not refresh. ' + err.message;
    } finally {
      if (n === seq) {
        loading = false;
        list.setAttribute('aria-busy', 'false');
        if (waiting) {
          waiting = false;
          refresh();
        }
      }
    }
  }
  function apply() {
    clearTimeout(timer);
    offset = 0;
    refresh(true);
  }
  f.onsubmit = (e) => {
    e.preventDefault();
    apply();
  };
  f.elements.state.onchange = apply;
  f.elements.query.oninput = () => {
    clearTimeout(timer);
    timer = setTimeout(apply, 240);
  };
  filters.forEach(
    (b) =>
      (b.onclick = () => {
        f.elements.state.value = b.dataset.state;
        apply();
      }),
  );
  $('#list-prev').onclick = () => {
    offset = Math.max(0, offset - 25);
    refresh(true);
  };
  $('#list-next').onclick = () => {
    offset += 25;
    refresh(true);
  };
  $('#refresh-list').onclick = () => refresh(true);
  routeCleanup = () => {
    clearTimeout(timer);
    clearTimeout(signalTimer);
  };
  onResume = () => refresh();
  const topic = ops ? 'fulfillment-ops' : 'fulfillment-owner:' + session.user.id;
  const signal = () => {
    clearTimeout(signalTimer);
    signalTimer = setTimeout(() => refresh(), 100);
  };
  trackingChannel = db
    .channel(topic, { config: { private: true } })
    .on('broadcast', { event: 'workspace_changed' }, signal)
    .subscribe((state) => {
      if (state === 'SUBSCRIBED') signal();
    });
  poll = setInterval(() => {
    if (!document.hidden) refresh();
  }, 15000);
  await refresh();
}

// Amend the original label only. Never redirect a parcel that has been picked up.
function labelEditor(s, afterSave) {
  if (!isAdmin() || s.status !== 'label_created') return;
  const locked = !!(s.price != null);
  function addressBlock(who, title) {
    const source = s[who];
    const field = (k, text, type = 'text', required = false, attrs = '') => `<label>${text}${required ? ' *' : ''}
   <input type="${type}" name="${who}.${k}" value="${esc(source[k])}" maxlength="${k === 'city' ? 100 : 300}" ${required ? 'required' : ''} ${attrs}></label>`;
    return `<fieldset><legend>${title}</legend>
   <div class="pair-fields">${field('name', 'Name or company', 'text', true)}${field('contact_name', 'Contact name')}
    ${field('phone', 'Phone', 'tel', true)}${field('email', 'Email', 'email', who === 'sender' && !!source.email)}</div>
   ${
     locked
       ? `<p>${esc([source.address, source.address2, source.city, source.region, source.postal_code].filter(Boolean).join(', '))}</p>`
       : `${field('address', 'Street address', 'text', true)}${field('address2', 'Apt, suite, unit')}
    <div class="address-trio">${field('city', 'City', 'text', true)}
    <label>State *<select name="${who}.region" required>${usStates.map(([id, name]) => `<option value="${id}" ${source.region === id ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select></label>
    ${field('postal_code', 'ZIP code', 'text', true, 'inputmode="numeric" pattern="[0-9]{5}(-[0-9]{4})?"')}</div>`
   }
  </fieldset>`;
  }
  const order = s.sender.reference || '',
    linked = /^\d{2}-\d{5}-\d{5}$/.test(order);
  const layer = modal(
    'Correct label details',
    `<p class="number">${esc(s.tracking_number)}</p>
 <p>Update an uncollected package and reprint its label. The tracking number and creation time stay the same.</p>
 ${locked ? '<p class="notice">A shipping charge was quoted. Address changes require a new label.</p>' : ''}
 <form class="clean-form label-editor">
  ${addressBlock('sender', 'Ship from')}${addressBlock('recipient', 'Ship to')}
  <fieldset><legend>Shipment information</legend>
    <label>Reference<input name="sender.reference" value="${esc(order)}" maxlength="300" ${linked ? 'readonly' : ''}></label>
    ${linked ? '<small>Marketplace order numbers are fixed.</small>' : ''}
    <label>Delivery instructions<textarea name="sender.delivery_instructions" rows="2" maxlength="500">${esc(s.sender.delivery_instructions)}</textarea></label>
  </fieldset>
  <label>Reason for correction (admin only)<textarea name="reason" minlength="3" maxlength="300" rows="2" required></textarea></label>
  <label class="check-line"><input type="checkbox" required>${s.is_test ? 'Apply to this trial label only.' : 'The sender confirmed these details and the package has not been collected.'}</label>
  <div class="button-row"><button type="button" class="btn outline" data-back>Cancel</button><button class="btn" type="submit">Save label changes</button></div>
  <div class="inline-alert" role="alert"></div>
 </form>`,
  );
  layer.querySelector('.modal').classList.add('wide-label');
  const form = layer.querySelector('form'),
    err = form.querySelector('[role="alert"]'),
    key = crypto.randomUUID();
  form.querySelector('[data-back]').onclick = closeModal;
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    if (form.getAttribute('aria-busy') === 'true') return;
    err.textContent = '';
    const fields = new FormData(form);
    const patch = { sender: {}, recipient: {} };
    for (const [n, v] of fields) {
      const [who, k] = n.split('.');
      if (k && Object.hasOwn(patch, who) && v.trim() !== String(s[who][k] || '')) patch[who][k] = v.trim();
    }
    if (!Object.keys(patch.sender).length && !Object.keys(patch.recipient).length) {
      err.textContent = 'Change at least one label detail.';
      return;
    }
    form.setAttribute('aria-busy', 'true');
    busy(form, true);
    try {
      await rpc('amend_label', {
        p_shipment: s.id,
        p_last: s.history.at(-1).id,
        p_updated_at: s.updated_at,
        p_sender: patch.sender,
        p_recipient: patch.recipient,
        p_reason: fields.get('reason').trim(),
        p_request_id: key,
      });
      if (!form.isConnected) return;
      closeModal();
      await afterSave();
      if (!app.querySelector('.tracking-header') || !app.innerText.includes(s.tracking_number)) return;
      const message = $('#copy-result');
      if (message) {
        message.className = 'workflow-success';
        message.textContent = 'Label corrected. Print the updated label before pickup.';
        message.scrollIntoView({ block: 'nearest' });
      }
    } catch (e) {
      err.textContent = e.message;
      busy(form, false);
    } finally {
      form.removeAttribute('aria-busy');
    }
  };
}

function confirmQuote(s, refresh) {
  const m = modal(
    'Confirm shipping charge',
    `<form class="clean-form"><label>Shipping charge (USD)<input type="number" name="amount" min="0" max="100000" step="0.01" required value="${esc(s.price ?? '')}"></label><p>This records a quote. No payment will be collected.</p><button class="btn">Confirm charge</button><div class="inline-alert" role="alert"></div></form>`,
  );
  const f = m.querySelector('form');
  f.onsubmit = async (e) => {
    e.preventDefault();
    busy(f, true);
    try {
      await rpc('confirm_charge', { p_id: s.id, p_amount: Number(f.elements.amount.value) });
      closeModal();
      await refresh();
    } catch (err) {
      f.querySelector('[role=alert]').textContent = err.message;
      busy(f, false);
    }
  };
}
function shipmentMeasurements(s) {
  const metric = s.sender?.measurement_unit === 'metric';
  const w = metric ? s.weight_kg : s.weight_kg / 0.45359237,
    dims = [s.length_cm, s.width_cm, s.height_cm]
      .map((n) => Number((n / (metric ? 1 : 2.54)).toFixed(3)))
      .join(' × ');
  return Number(w.toFixed(4)) + (metric ? ' kg' : ' lb') + ' · ' + dims + (metric ? ' cm' : ' in');
}
async function shipmentDetail(id, version) {
  if (!requireUser()) return;
  shell('Shipment details', '<p>Loading shipment…</p>');
  let previous = null,
    busyNow = false,
    again = false;
  async function refresh() {
    if (version !== routeVersion) return;
    if (busyNow) {
      again = true;
      return;
    }
    busyNow = true;
    try {
      const s = await rpc('shipment', { p_id: id });
      if (version !== routeVersion) return;
      if (previous === s.updated_at) return;
      const first = !previous;
      previous = s.updated_at;
      const owner = s.owner_id === session?.user?.id;
      const back = isAdmin() && !owner ? 'operations' + (s.is_test ? '/trial' : '') : 'shipments';
      app.innerHTML = `<div class="wide-frame workspace details-main">
     <nav class="section-back"><a href="#${back}">← ${back === 'shipments' ? 'My shipments' : 'Manage tracking'}</a><a href="#ship">Create another shipment</a></nav>
     <div class="workspace-title"><div><p class="scene-label">Fulfillment ${esc(status(s.service_code))}</p><h1>Shipment details</h1></div>${badgeFor(s.status)}</div>
     <section class="tracking-header">
      ${testBadge(s)}<p>Tracking number</p>
      <div class="number-line"><strong class="number">${esc(s.tracking_number)}</strong>${copyButton(s.tracking_number)}</div>
      <p>Created ${esc(date(s.created_at))}</p>
      <div class="button-row">${actionLink('track/' + s.tracking_number, 'Track package', 'btn')}
       <a class="btn outline" href="#label/${id}">${glyph('label', 18)} ${s.status === 'label_created' ? 'Print label' : 'View label'}</a>
       ${!s.is_test ? '<button class="plain" id="copy-tracking">Copy tracking link</button>' : ''}
       ${isAdmin() && s.status === 'label_created' ? '<button type="button" class="plain" id="edit-label">' + glyph('edit', 16) + ' Correct label details</button>' : ''}
       ${isAdmin() ? actionLink('scan/' + s.id, 'Update status') : ''}</div><span role="status" id="copy-result"></span>
      ${s.status === 'label_created' && !s.is_test ? '<p class="field-hint">Your label is ready. <a href="#pickup">Arrange pickup with Fulfillment</a> to hand over the parcel.</p>' : ''}
     </section>
     <div class="detail-lanes"><section><h2>Ship from</h2>${addressText(s.sender)}</section><section><h2>Ship to</h2>${addressText(s.recipient)}</section>
       <section><h2>Package</h2><p>${esc(shipmentMeasurements(s))}</p><p>${esc(shipmentCharge(s))}</p>
       ${s.sender.reference ? `<p>Reference · ${esc(s.sender.reference)}</p>` : ''}${s.sender.delivery_instructions ? `<p>Instructions · ${esc(s.sender.delivery_instructions)}</p>` : ''}
       ${isAdmin() && !s.is_test && !['returned', 'cancelled'].includes(s.status) ? '<button type="button" class="plain" id="pricing">Confirm shipping charge</button>' : ''}
       ${owner && s.status === 'label_created' ? '<button type="button" class="plain" id="cancel-package">Cancel shipment</button>' : ''}</section>
     </div>
     ${s.status === 'delivered' ? `<section class="proof-block"><div class="resource-head"><h2>Delivery photos</h2>${actionLink('proof/' + s.tracking_number, 'View delivery proof')}</div><div class="proof-gallery" id="detail-photos"></div></section>` : ''}
     <section class="record-detail"><h2>Shipment history</h2>${eventHistory(s)}</section>
     <p id="detail-status" role="status"></p>
   </div>`;
      if ($('#copy-tracking'))
        $('#copy-tracking').onclick = async () => {
          const link = location.origin + location.pathname + '#track/' + s.tracking_number,
            feedback = $('#copy-result');
          try {
            await navigator.clipboard.writeText(link);
            feedback.textContent = 'Tracking link copied.';
          } catch {
            feedback.textContent = link;
          }
        };
      if ($('#edit-label')) $('#edit-label').onclick = () => labelEditor(s, refresh);
      if ($('#pricing')) $('#pricing').onclick = () => confirmQuote(s, refresh);
      if ($('#cancel-package')) $('#cancel-package').onclick = () => cancelParcel(s.id, refresh);
      if ($('#detail-photos')) proofGallery(id, $('#detail-photos'));
      if (first) {
        onResume = refresh;
        startTrackingStream(s, refresh, version, 15000);
      }
    } catch (err) {
      if (version !== routeVersion) return;
      if ($('#detail-status')) $('#detail-status').textContent = 'Could not refresh. Checking again shortly.';
      else {
        shell('Shipment details', actionLink('shipments', 'My shipments'));
        message(err.message);
      }
    } finally {
      busyNow = false;
      if (again) {
        again = false;
        refresh();
      }
    }
  }
  await refresh();
}

const photoTypes = ['image/jpeg', 'image/png', 'image/webp'];
const photoMime = 'image/jpeg,image/png,image/webp';
function validateProof(file) {
  if (!file || !photoTypes.includes(file.type) || !file.size || file.size > 5242880)
    throw Error('Choose a JPG, PNG or WebP file up to 5 MB.');
}
async function uploadProof(id, file) {
  validateProof(file);
  const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type];
  const image = new Image(),
    url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw Error();
  } catch {
    throw Error('We could not open this image. Choose a readable JPG, PNG or WebP.');
  } finally {
    URL.revokeObjectURL(url);
  }
  const path = id + '/' + crypto.randomUUID() + '.' + ext;
  const { error } = await db.storage
    .from('delivery-proof')
    .upload(path, file, { contentType: file.type, cacheControl: '0', upsert: false });
  if (error) throw Error('Photo upload failed. ' + error.message);
  return path;
}
function proofPicker(test, required = false) {
  return `<div class="image-picker"><label>${required ? 'Choose new photo' : 'Delivery photo (optional)'}<input type="file" name="photo" accept="${photoMime}" ${required ? 'required' : ''}></label>
 <p class="field-hint">JPG, PNG or WebP, up to 5 MB. Choose a clear photo without names, faces, labels or private information.</p>
 <div class="photo-preview" hidden><img alt="Selected photo preview"><button type="button" class="plain">Remove selected photo</button></div>
 ${test ? '<p class="field-hint">Only the trial customer and administrator can see this photo.</p>' : '<label class="check-line"><input type="checkbox" name="publish" disabled>Show this photo to anyone with the tracking number</label>'}
 <span class="inline-alert" role="alert"></span></div>`;
}
function bindProofPicker(form) {
  let localURL = null,
    cachedPath = null;
  const field = form.elements.photo;
  const preview = form.querySelector('.photo-preview'),
    share = form.elements.publish,
    err = form.querySelector('.image-picker .inline-alert');
  const clear = () => {
    if (localURL) URL.revokeObjectURL(localURL);
    localURL = null;
    cachedPath = null;
    preview.hidden = true;
    preview.querySelector('img').removeAttribute('src');
    if (share) {
      share.checked = false;
      share.disabled = true;
    }
    err.textContent = '';
  };
  field.onchange = () => {
    clear();
    const file = field.files[0];
    if (!file) return;
    try {
      validateProof(file);
      localURL = URL.createObjectURL(file);
      preview.querySelector('img').src = localURL;
      preview.hidden = false;
      if (share) share.disabled = false;
    } catch (e) {
      err.textContent = e.message;
      field.value = '';
    }
  };
  preview.querySelector('button').onclick = () => {
    field.value = '';
    clear();
  };
  return {
    clear,
    path: async (id) => {
      if (!field.files[0]) return null;
      return cachedPath || (cachedPath = await uploadProof(id, field.files[0]));
    },
  };
}
let openProof = null;
async function openProofViewer(img, caption, path) {
  const layer = modal(
    'Delivery photo',
    '<div class="proof-viewer"><img alt="Delivery photo in full" hidden><p role="status">Opening photo…</p></div>',
  );
  layer.querySelector('.modal').classList.add('large-photo');
  const gallery = img.closest('.proof-gallery');
  const full = layer.querySelector('img'),
    line = layer.querySelector('p');
  openProof = { gallery, path };
  // Close a stale full-size image on correction, removal, sign-out or withdrawal.
  const observe = new MutationObserver(() => {
    if (!gallery?.isConnected && layer.isConnected) closeModal();
  });
  observe.observe(app, { childList: true, subtree: true });
  layer.addEventListener(
    'modalclose',
    () => {
      observe.disconnect();
      openProof = null;
      full.removeAttribute('src');
    },
    { once: true },
  );
  try {
    const { data, error } = await db.storage.from('delivery-proof').createSignedUrl(path, 60);
    if (error) throw error;
    if (!layer.isConnected || !gallery?.isConnected) return;
    full.src = data.signedUrl;
    await full.decode();
    if (layer.isConnected) {
      full.hidden = false;
      line.textContent = caption;
    }
  } catch {
    line.textContent = 'This photo is unavailable. Close this view and refresh the shipment.';
  }
}
async function drawProofGallery(target, photos, s = null, afterSave = null) {
  if (!target?.isConnected) return;
  const ticket = crypto.randomUUID();
  target.dataset.read = ticket;
  if (openProof?.gallery === target && !photos.some((p) => p.path === openProof.path)) closeModal();
  const signature = JSON.stringify(photos);
  if (target.dataset.signature === signature && Date.now() - Number(target.dataset.loadedAt) < 44000) return;
  if (target.dataset.signature !== signature) {
    target.replaceChildren();
    target.removeAttribute('data-signature');
  }
  const fragment = document.createDocumentFragment();
  const controls = !!(isAdmin() && s && afterSave);
  for (const p of photos) {
    const { data, error } = await db.storage.from('delivery-proof').createSignedUrl(p.path, 60);
    if (error) throw error;
    const card = document.createElement('figure');
    card.className = 'proof-tile';
    const shared = p.published !== false;
    const label = shared ? 'Shared on tracking' : 'Private · owner and admin';
    const dated = 'Added ' + date(p.created_at);
    card.innerHTML = `<button class="photo-open" type="button" aria-label="Enlarge delivery photo"><img alt="Delivery photo"><span>Enlarge</span></button><figcaption>${esc(dated)}<br>${esc(label)}</figcaption>`;
    const img = card.querySelector('img');
    img.decoding = 'async';
    img.onerror = () => {
      if (!img.isConnected) return;
      target.removeAttribute('data-signature');
      card.querySelector('.photo-open span').textContent = 'Retry photo';
      img.alt = 'Photo unavailable';
    };
    img.src = data.signedUrl;
    card.querySelector('button').onclick = () => openProofViewer(img, dated + ' · ' + label, p.path);
    if (controls) {
      const nav = document.createElement('div');
      nav.className = 'row-links';
      for (const [act, name] of [
        ['replace', 'Replace photo'],
        ...(s.is_test ? [] : [[shared ? 'hide' : 'share', shared ? 'Hide from tracking' : 'Show on tracking']]),
        ['retire', 'Remove photo'],
      ]) {
        const btn = document.createElement('button');
        btn.className = 'plain';
        btn.textContent = name;
        btn.type = 'button';
        btn.onclick = () => photoDialog(s, act, p, afterSave);
        nav.append(btn);
      }
      card.append(nav);
    }
    fragment.append(card);
  }
  if (!photos.length) {
    const empty = document.createElement('p');
    empty.className = 'field-hint';
    empty.textContent = controls
      ? 'No delivery photo attached. A photo is optional.'
      : 'No delivery photo is available. The delivery details are shown above.';
    fragment.append(empty);
  }
  if (!target.isConnected || target.dataset.read !== ticket) return;
  target.replaceChildren(fragment);
  target.dataset.signature = signature;
  target.dataset.loadedAt = String(Date.now());
}
async function proofGallery(id, target, shipment = null, afterSave = null) {
  try {
    const photos = await rpc('delivery_photos', { p_id: id });
    await drawProofGallery(target, photos, shipment, afterSave);
    const add = target.closest('.manage-proof')?.querySelector('[data-add-photo]');
    if (add) add.hidden = photos.length >= 5;
  } catch (e) {
    if (target?.isConnected) {
      target.textContent = 'Could not load delivery photos. Please refresh.';
      target.removeAttribute('data-signature');
    }
  }
}
async function publicProofGallery(code, target) {
  try {
    const photos = await rpc(session ? 'member_proof' : 'public_delivery_photos', { p_tracking: code });
    await drawProofGallery(target, photos);
  } catch {
    if (target?.isConnected) {
      target.replaceChildren();
      target.removeAttribute('data-signature');
      target.textContent = 'Photos could not load. Retrying automatically.';
    }
  }
}
function photoDialog(s, action, photo, afterSave) {
  const title = {
    replace: 'Replace delivery photo',
    attach: 'Add delivery photo',
    share: 'Show on tracking',
    hide: 'Hide from tracking',
    retire: 'Remove delivery photo',
  }[action];
  const text = {
    replace: 'The previous photo will leave tracking when the new photo is saved. The new photo starts private.',
    attach: 'This photo will be linked to the current delivery.',
    share:
      'Anyone with this tracking number will be able to view this image. Check for faces, labels, addresses and other sensitive details first.',
    hide: 'Only the owner and administrator will continue to see this image.',
    retire:
      'This photo will be removed from the owner and tracking views. The change is retained in admin history.',
  }[action];
  const upload = ['attach', 'replace'].includes(action);
  const layer = modal(
    title,
    `<form class="clean-form"><p>${text}</p>${photo?.published && action !== 'share' ? '<p class="field-hint">A link that was already opened may stay available until it expires.</p>' : ''}
 ${upload ? proofPicker(s.is_test, true) : ''}${['replace', 'retire'].includes(action) ? '<label>Reason for this change (admin only)<textarea name="reason" minlength="3" maxlength="300" required rows="2"></textarea></label>' : ''}
 ${action === 'share' ? '<label class="check-line"><input type="checkbox" required>I checked this image and it is safe to share.</label>' : ''}
 <div class="button-row"><button type="button" data-back class="btn outline">Cancel</button><button class="btn" type="submit">${title}</button></div><p class="inline-alert" role="alert"></p></form>`,
  );
  const form = layer.querySelector('form'),
    picker = upload ? bindProofPicker(form) : null,
    request = crypto.randomUUID();
  form.querySelector('[data-back]').onclick = closeModal;
  layer.addEventListener('modalclose', () => picker?.clear());
  form.onsubmit = async (e) => {
    e.preventDefault();
    const publish = action === 'share' || !!form.elements.publish?.checked;
    const reason = form.elements.reason?.value.trim() || (!form.elements.reason ? title : '');
    if (reason.length < 3) {
      form.querySelector(':scope>.inline-alert').textContent = 'Enter a reason with at least 3 characters.';
      return;
    }
    const active = [...form.elements].filter((el) => !el.disabled);
    active.forEach((el) => (el.disabled = true));
    form.setAttribute('aria-busy', 'true');
    try {
      const path = picker ? await picker.path(s.id) : null;
      if (!form.isConnected) return;
      await rpc('proof_change', {
        p_shipment: s.id,
        p_action: action,
        p_previous: photo?.id || null,
        p_path: path,
        p_publish: publish,
        p_reason: reason,
        p_request_id: request,
        p_last: s.history.at(-1).id,
      });
      if (!form.isConnected) return;
      closeModal();
      await afterSave('Delivery photos updated.');
    } catch (err) {
      form.querySelector(':scope>.inline-alert').textContent = err.message;
      active.forEach((el) => (el.disabled = false));
    } finally {
      form.removeAttribute('aria-busy');
    }
  };
}
async function deliveryProof(code, version) {
  shell('Delivery proof', '<p>Loading delivery details…</p>');
  let active = false,
    last = '',
    again = false;
  async function refresh() {
    if (version !== routeVersion) return;
    if (active) {
      again = true;
      return;
    }
    active = true;
    try {
      const s = await rpc('track', { p_tracking: normalizeTracking(code) });
      if (version !== routeVersion) return;
      if (!s) {
        shell(
          'Delivery proof',
          '<p>Tracking number not found. Check the number or sign in to view a private trial.</p>' +
            actionLink('track', 'Track a package'),
        );
        return;
      }
      const e = s.events.at(-1),
        delivered = s.status === 'delivered';
      if (last !== s.updated_at) {
        if (!last) {
          onResume = refresh;
          startTrackingStream(s, refresh, version, 15000);
        }
        last = s.updated_at;
        shell(
          'Delivery proof',
          `<section class="detail-body proof-report"><div class="proof-facts">${testBadge(s)}<div class="number-line"><strong class="number">${esc(s.tracking_number)}</strong>${copyButton(s.tracking_number)}</div>
     <h2>${esc(status(s.status))}</h2>
     ${delivered ? `<p>${esc(date(e.occurred_at))} · ${esc(e.location)}</p><p>${esc(e.delivery_method)}</p>` : '<p>There is no current delivery confirmation for this package.</p>'}
     <p class="field-hint">All times are US Eastern. Only photos explicitly shared by the carrier are public.</p>
     <div class="button-row">${actionLink('track/' + s.tracking_number, 'Full tracking history', 'btn outline')}<button id="refresh-proof" class="plain">Refresh</button></div><span id="proof-status" role="status"></span></div>${delivered ? '<div id="proof-view" class="proof-gallery"></div>' : ''}</section>`,
        );
        $('#refresh-proof').onclick = refresh;
      }
      if (delivered) await publicProofGallery(s.tracking_number, $('#proof-view'));
      if ($('#proof-status')) $('#proof-status').textContent = '';
    } catch (e) {
      if (version === routeVersion) {
        if ($('#proof-status'))
          $('#proof-status').textContent = 'Refresh failed. Check your connection and try again.';
        else
          shell(
            'Delivery proof',
            '<p>Could not load tracking.</p><button class="btn" id="reload-proof">Try again</button>',
          );
        if ($('#reload-proof')) $('#reload-proof').onclick = refresh;
      }
    } finally {
      active = false;
      if (again) {
        again = false;
        refresh();
      }
    }
  }
  await refresh();
}

function displayName(user) {
  const value =
    user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email?.split('@')[0] || 'My account';
  return typeof value === 'string' ? value.slice(0, 90) : 'My account';
}
function profileEdit() {
  const person = session?.user;
  if (!person) return;
  const layer = modal(
    'Edit display name',
    `<form class="clean-form">
  <label>Display name<input type="text" name="name" autocomplete="name" maxlength="80" required value="${esc(displayName(person))}"></label>
  <p class="field-hint">This is the name in your account and header. Existing labels keep their original details.</p>
  <div class="button-row"><button class="btn outline" type="button" data-back>Cancel</button><button class="btn" type="submit">Save name</button></div>
  <div role="alert" class="inline-alert"></div></form>`,
  );
  const form = layer.querySelector('form'),
    field = form.elements.name,
    err = layer.querySelector('[role=alert]');
  layer.querySelector('[data-back]').onclick = closeModal;
  field.focus();
  field.select();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const name = field.value.trim().replace(/\s+/g, ' ');
    if (!name || name.length > 80 || /[\u0000-\u001f\u007f]/.test(name)) {
      err.textContent = 'Use a display name of up to 80 characters.';
      field.focus();
      return;
    }
    if (!session || session.user.id !== person.id) return;
    if (name === displayName(person)) {
      closeModal();
      return;
    }
    busy(form, true);
    err.textContent = '';
    try {
      const { data, error } = await db.auth.updateUser({ data: { full_name: name } });
      if (error) throw error;
      if (data.user?.id !== person.id || session?.user.id !== person.id) return;
      session.user = data.user;
      updateAccountHeader();
      if (!form.isConnected) return;
      closeModal();
      const target = $('#display-name');
      if (target) target.textContent = displayName(data.user);
      const line = $('#profile-result');
      if (line) {
        line.textContent = 'Display name updated.';
        line.focus({ preventScroll: true });
      }
    } catch (error) {
      err.textContent = authError(error);
    } finally {
      busy(form, false);
    }
  };
}
function accountPanel(user, admin, trial, pending) {
  const menu = admin
    ? [
        ['operations', 'van', 'Manage tracking', 'Find a parcel, record a scan or correct a delivery.'],
        ['operations/trial', 'history', 'Trial shipments', 'Practice the full workflow in a private list.'],
        ['settings', 'edit', 'Carrier settings', 'Review domestic booking options.'],
      ]
    : [
        ['ship', 'add', 'Create a shipment', 'Enter the addresses and choose a service.'],
        ['shipments', 'box', 'My shipments', 'Find a label, a delivery photo or the shipment history.'],
        ['track', 'pin', 'Track a package', 'Enter a number, scan a label or look up a reference.'],
      ];
  const extra = admin ? [['shipments', 'box', 'My shipments', 'Open the parcels you created yourself.']] : [];
  const shortcut = ([path, icon, label, subtitle]) =>
    `<a class="profile-action" href="#${path}">${glyph(icon, 24)}<span><strong>${esc(label)}</strong><small>${esc(subtitle)}</small></span>${glyph('right', 18)}</a>`;
  return `<section class="workspace wide-frame profile-page">
  <div class="workspace-title"><div><p class="scene-label">${admin ? 'Carrier operations' : 'Fulfillment'}</p><h1>Your account</h1></div>
  <a class="btn" href="#${admin ? 'operations' : 'ship'}">${glyph(admin ? 'van' : 'add', 19)}${admin ? 'Manage tracking' : 'Create shipment'}</a></div>
  ${trial ? '<p class="trial-ribbon">Private trial · Shipments stay private and have no charge.</p>' : ''}
  ${pending ? '<div class="draft-notice"><span>Finish your shipment by reviewing the details.</span><a class="text-action" href="#resume">Resume shipment ' + glyph('arrow', 17) + '</a></div>' : ''}
  <div class="profile-layout"><section class="profile-main">
   <h2>${admin ? 'Manage shipments' : 'Shipping and tracking'}</h2>
   <nav aria-label="Shipment shortcuts">
    ${[...menu, ...extra, ['watchlist', 'bookmark', 'Watchlist', 'Open saved tracking numbers on your devices.']].map(shortcut).join('')}
   </nav>
  </section>
  <aside class="profile-side" aria-label="Profile details">
   <div class="profile-person">${glyph('user', 25)}<div><h2 id="display-name">${esc(displayName(user))}</h2><span>${admin ? 'Administrator' : 'Customer'}</span></div></div>
   <div class="profile-contact"><strong>Email address</strong><p>${esc(user.email)}</p>
   ${user.email_confirmed_at ? '<span class="verified-email">' + glyph('check', 15) + ' Email verified</span>' : ''}
   </div>
   <button type="button" class="plain" id="edit-profile">${glyph('edit', 17)} Edit display name</button>
   <div class="profile-result" role="status" id="profile-result" tabindex="-1"></div>
   <nav class="profile-links" aria-label="Account and help"><a href="#forgot-password">Reset password</a><a href="#support">Help and support</a>
   <button type="button" class="btn outline" id="logout">Log out</button></nav><div id="message" role="status"></div>
  </aside></div>
 </section>`;
}
function account() {
  if (!session) {
    authScreen('sign-in');
    return;
  }
  document.body.classList.remove('auth-mode');
  document.title = 'Your account | Fulfillment';
  app.innerHTML = accountPanel(session.user, !!isAdmin(), trialMode, !!(shipDraft?.sender && quotes.length));
  $('#edit-profile').onclick = profileEdit;
  $('.profile-links a[href="#forgot-password"]').onclick = () => {
    authEmail = session?.user?.email || '';
  };
  $('#logout').onclick = async (e) => {
    const button = e.currentTarget;
    button.disabled = true;
    button.textContent = 'Signing out…';
    try {
      const { error } = await db.auth.signOut({ scope: 'local' });
      if (error && !/session.*missing|session_not_found/i.test(error.message + ' ' + error.code)) throw error;
      authStorage.removeItem('sb-gbkvcpeejqsoyjrtfywq-auth-token');
      session = null;
      role = null;
      trialMode = false;
      nextAfterLogin = '';
      authEmail = '';
      resetCustomerDraft();
      updateAccountHeader();
      location.hash = 'home';
    } catch (error) {
      button.disabled = false;
      button.textContent = 'Log out';
      message(authError(error));
    }
  };
}

function parcelSummary(s) {
  if (!s || !trackingID(s.tracking_number)) return { missing: true };
  const last = s.events?.at(-1);
  return {
    state: s.status,
    is_test: !!s.is_test,
    when: last?.occurred_at || s.created_at,
    location: last?.location || '',
    service: s.service,
    from: cityLabel(s.origin),
    to: cityLabel(s.destination),
  };
}
function previewMarkup(item, info, ready, isWatch) {
  const n = esc(item.number),
    state = info?.state || item.status,
    unavailable = info?.missing || info?.failed;
  const terminal = ['cancelled', 'returned', 'exception'].includes(state);
  const tone = unavailable
    ? 'muted'
    : terminal
      ? 'held'
      : state === 'delivered'
        ? 'done'
        : state === 'label_created'
          ? 'new'
          : 'travel';
  const icon =
    state === 'delivered'
      ? 'check'
      : terminal
        ? 'stop'
        : state === 'label_created'
          ? 'label'
          : state === 'out_for_delivery'
            ? 'van'
            : 'box';
  const label = unavailable
    ? info.failed
      ? 'Check tracking'
      : 'Unavailable'
    : state
      ? status(state)
      : 'Checking…';
  const ref = `<a class="saved-number" href="#track/${n}" title="View package ${n}">${n}</a>`;
  const route = info?.to
    ? `<span class="saved-destination">${glyph('pin', 14)}<span>${esc(info.to)}</span></span>`
    : '';
  const stamp = info?.when ? `<time datetime="${esc(info.when)}">${esc(date(info.when))}</time>` : '';
  const pinned = item.account,
    old = item.local;
  const save = pinned || (old && isWatch) ? 'Remove from watchlist' : old ? 'Save to account' : 'Add to watchlist';
  const marker = pinned || (old && isWatch) ? 'bookmarkOn' : 'bookmark';
  const control = `<button type="button" class="saved-toggle ${pinned ? 'selected' : ''}" ${pinned || (old && isWatch) ? 'data-forget' : 'data-save'}="${n}" title="${save}" aria-label="${save} ${n}" aria-pressed="${pinned || (!!old && isWatch)}" ${ready && (!unavailable || pinned || old) ? '' : 'disabled'}>${glyph(marker, 21)}</button>`;
  const deviceOnly =
    old && isWatch
      ? `<button type="button" class="plain sync-old" data-save="${n}" ${ready ? '' : 'disabled'}>Save to account</button>`
      : '';
  return `<li class="saved-entry ${tone}">
 <div class="saved-ident"><span class="saved-glyph">${glyph(icon, 21)}</span><div>${ref}${route}</div></div>
 <div class="saved-info"><div class="saved-state"><i></i>${esc(label)}${info?.is_test || item.is_test ? '<small>Private trial</small>' : ''}</div>${stamp}</div>
 <div class="saved-buttons">${deviceOnly}${control}<a class="saved-open" href="#track/${n}" aria-label="Open tracking ${n}">Details ${glyph('right', 16)}</a></div>
 </li>`;
}
function blankShelf(list, owner, loading, fail) {
  const head = loading
    ? 'Checking saved packages…'
    : fail
      ? 'Unable to sync bookmarks'
      : !owner
        ? list
          ? 'Follow packages on any device'
          : 'See your recent packages'
        : list
          ? 'No packages on your watchlist'
          : 'No recently tracked packages';
  const caption = loading
    ? ''
    : fail
      ? 'Check your connection, then try again.'
      : !owner
        ? list
          ? 'Sign in to keep your watchlist with you.'
          : 'Sign in to keep recent tracking numbers on this device.'
        : list
          ? 'Select the bookmark next to a package to save it here.'
          : 'Enter a tracking number above to start your list.';
  return `<div class="saved-blank"><span class="saved-blank-icon">${glyph(list ? 'bookmark' : 'history', 26)}</span>
 <div><h2>${head}</h2>${caption ? '<p>' + caption + '</p>' : ''}</div>${owner ? '' : actionLink('sign-in', 'Sign in', 'btn outline')}</div>`;
}
function listPreviewFeed(valid, redraw, ignore) {
  const details = new Map(),
    channels = new Map(),
    locked = new Set(),
    dirty = new Set();
  let visible = [],
    closed = false,
    busy = false;
  const current = (n) => !closed && valid() && visible.includes(n);
  function schedule() {
    if (busy || closed || !valid()) return;
    busy = true;
    requestAnimationFrame(() => {
      busy = false;
      if (!closed && valid()) redraw();
    });
  }
  async function fresh(n) {
    if (!current(n) || document.hidden) return;
    if (locked.has(n)) {
      dirty.add(n);
      return;
    }
    locked.add(n);
    try {
      const item = await rpc('track', { p_tracking: n });
      if (!current(n)) return;
      details.set(n, parcelSummary(item));
    } catch {
      if (current(n)) details.set(n, { failed: true });
    } finally {
      locked.delete(n);
      if (current(n)) schedule();
      if (dirty.delete(n)) fresh(n);
    }
  }
  function show(items) {
    const next = items.map((item) => item.number);
    if (next.join(',') === visible.join(',')) return;
    const prev = visible;
    visible = next;
    for (const [n, c] of channels)
      if (!visible.includes(n)) {
        db.removeChannel(c);
        channels.delete(n);
      }
    for (const n of visible) {
      if (prev.includes(n)) continue;
      if (!ignore.includes(n))
        channels.set(
          n,
          db
            .channel('tracking:' + n)
            .on('broadcast', { event: 'shipment_updated' }, () => fresh(n))
            .subscribe(),
        );
      fresh(n);
    }
  }
  function update(s, n) {
    if (closed || !valid() || !visible.includes(n)) return;
    const summary = parcelSummary(s);
    if (JSON.stringify(details.get(n)) !== JSON.stringify(summary)) {
      details.set(n, summary);
      schedule();
    }
  }
  function sync() {
    if (!closed && valid())
      visible.forEach((n) => {
        if (!ignore.includes(n) || !details.has(n)) fresh(n);
      });
  }
  return {
    show,
    details,
    update,
    sync,
    close() {
      closed = true;
      for (const c of channels.values()) db.removeChannel(c);
      channels.clear();
    },
  };
}

function watchedItems(records, local) {
  const selected = new Set(),
    items = [];
  for (const item of Array.isArray(records) ? records : []) {
    const n = item?.tracking_number;
    if (!trackingID(n) || selected.has(n)) continue;
    selected.add(n);
    items.push({ number: n, status: item.status, is_test: !!item.is_test, account: true });
  }
  for (const n of Array.isArray(local) ? local : []) {
    if (!trackingID(n) || selected.has(n)) continue;
    selected.add(n);
    items.push({ number: n, account: false });
  }
  return items;
}
function trackGroups(items) {
  const groups = [];
  for (let i = 0; i < items.length; i += 25) {
    const some = items.slice(i, i + 25),
      label = items.length <= 25 ? 'Track all' : 'Track ' + (i + 1) + '–' + (i + some.length);
    groups.push(
      `<a class="text-action" href="#track/${encodeURIComponent(some.map((x) => x.number).join(','))}">${label} ${glyph('arrow', 16)}</a>`,
    );
  }
  return items.length > 1 ? groups.join('') : '';
}
function startWatchlist(version, watchOnly, codes = []) {
  const owner = session?.user?.id,
    host = $('#tracking-saved');
  let active = watchOnly ? 'watch' : 'recent',
    remote = [],
    ready = false,
    problem = '',
    writing = false,
    stamp = 0;
  const valid = () => version === routeVersion && host.isConnected && owner === session?.user?.id;
  const local = () => (owner ? savedTracking('watch') : []);
  const pages = { watch: 0, recent: 0 },
    limit = 5;
  const feed = listPreviewFeed(valid, () => saved(active), codes);
  const commands = $('#shelf-commands');
  const published = (n) => remote.some((r) => r.tracking_number === n);
  function toggleButtons() {
    for (const btn of all('[data-watch]')) {
      const n = btn.dataset.watch,
        subscribed = published(n),
        offline = local().includes(n);
      if (!owner) {
        btn.textContent = 'Sign in to save';
        btn.disabled = false;
        continue;
      }
      btn.disabled = writing || (!ready && !problem);
      btn.textContent = !ready
        ? problem
          ? 'Retry watchlist'
          : 'Checking watchlist…'
        : subscribed
          ? 'Remove from watchlist'
          : offline
            ? 'Save to account'
            : 'Watch package';
      btn.title = subscribed
        ? 'Remove this bookmark from your account'
        : 'Save this tracking number to your account';
    }
  }
  function bindRow(slot) {
    const btn = slot.querySelector('[data-watch]');
    if (!btn) return;
    btn.onclick = () => {
      const n = btn.dataset.watch;
      if (!owner) {
        nextAfterLogin = '#track/' + n;
        location.hash = 'sign-in';
        return;
      }
      if (!ready) {
        reload();
        return;
      }
      changeWatch(n, published(n) ? 'remove' : 'save', true);
    };
    toggleButtons();
  }
  const hint = document.createElement('div');
  hint.className = 'bookmark-feedback';
  hint.setAttribute('role', 'status');
  host.after(hint);
  function feedback(description, failure = false, code = '') {
    const notice = code ? all('[data-bookmark-note]').find((p) => p.dataset.bookmarkNote === code) : hint;
    if (!notice) return;
    notice.classList.toggle('failed', failure);
    notice.textContent = description;
  }
  function saved(key) {
    // Keep tab counters and focus stable while the status preview refreshes.
    if (!valid()) return;
    active = key;
    const list = active === 'watch',
      oldFocus = document.activeElement;
    for (const k of ['recent', 'watch']) {
      const b = $('#' + k + '-tab');
      b.classList.toggle('active', active === k);
      b.setAttribute('aria-pressed', String(active === k));
    }
    const onlyLocal = local();
    const watch = watchedItems(remote, onlyLocal).map((i) => ({ ...i, local: !i.account }));
    const recent = watchedItems([], owner ? savedTracking('recent') : []).map((i) => ({
      ...i,
      account: published(i.number),
      local: onlyLocal.includes(i.number) && !published(i.number),
    }));
    const items = list ? watch : recent;
    $('#watch-tab span').textContent = owner && watch.length ? String(watch.length) : '';
    $('#recent-tab span').textContent = owner && recent.length ? String(recent.length) : '';
    const page = (pages[key] = Math.min(pages[key], Math.max(0, Math.ceil(items.length / limit) - 1)));
    const slice = items.slice(page * limit, (page + 1) * limit);
    feed.show(slice);
    const controls =
      (items.length > 1
        ? items.length > 25
          ? trackGroups(slice).replace('Track all', 'Track this page')
          : trackGroups(items)
        : '') +
      (!list && items.length ? '<button class="plain" type="button" data-clear-recent>Clear recent</button>' : '');
    if (commands._controls !== controls) {
      commands.innerHTML = controls;
      commands._controls = controls;
    }
    const warning =
      list && problem
        ? '<div class="watch-retry" role="status">Watchlist sync interrupted. <button class="plain" type="button" data-reload>Try again</button></div>'
        : '';
    const more =
      items.length > limit
        ? `<div class="shelf-pager"><button class="plain" data-page="-1" ${page ? '' : 'disabled'}>Previous</button><span>${page * limit + 1}–${page * limit + slice.length} of ${items.length}</span><button class="plain" data-page="1" ${(page + 1) * limit >= items.length ? 'disabled' : ''}>Next</button></div>`
        : '';
    const html =
      warning +
      (items.length
        ? `<ul class="saved-entries">${slice.map((item) => previewMarkup(item, feed.details.get(item.number), ready, list)).join('')}</ul>${more}`
        : blankShelf(list, owner, list && owner && !ready && !problem, !!problem && list));
    if (host._savedView !== html) {
      const prior = host.contains(oldFocus)
        ? { cmd: oldFocus.dataset.save || oldFocus.dataset.forget, href: oldFocus.getAttribute('href') }
        : null;
      host.innerHTML = html;
      host._savedView = html;
      if (!owner)
        host.querySelector('a')?.addEventListener('click', () => {
          nextAfterLogin = list ? '#watchlist' : '#track';
        });
      if (prior) {
        const next = Array.from(host.querySelectorAll('a,button')).find((b) =>
          prior.href
            ? b.getAttribute('href') === prior.href
            : prior.cmd && (b.dataset.save === prior.cmd || b.dataset.forget === prior.cmd),
        );
        (next || $('#' + active + '-tab')).focus({ preventScroll: true });
      }
    }
    if (owner) toggleButtons();
  }
  async function reload() {
    if (!owner || !valid() || writing) return;
    const rev = ++stamp;
    try {
      const records = await rpc('watchlist');
      if (!valid() || stamp !== rev) return;
      if (!Array.isArray(records)) throw Error();
      remote = records;
      ready = true;
      problem = '';
    } catch {
      if (!valid() || stamp !== rev) return;
      problem = 'retry';
    }
    saved(active);
  }
  async function changeWatch(n, how, fromRow = false) {
    if (writing || !valid() || !owner || !trackingID(n)) return;
    const place = fromRow ? n : '',
      add = how === 'save';
    if (!ready) {
      await reload();
      if (!valid() || !ready) return;
    }
    if (writing) return;
    writing = true;
    stamp++;
    toggleButtons();
    host.setAttribute('aria-busy', 'true');
    feedback(add ? 'Saving…' : 'Removing…', false, place);
    try {
      if (add || published(n)) {
        const records = await rpc('set_watch', { p_tracking: n, p_watch: add });
        if (!valid()) return;
        if (!Array.isArray(records) || records.some((r) => r.tracking_number === n) !== add) throw Error();
        remote = records;
        ready = true;
        problem = '';
      }
      if (local().includes(n))
        saveTracking(
          'watch',
          local().filter((x) => x !== n),
        );
      feedback(add ? 'Saved to your account.' : 'Removed from your watchlist.', false, place);
    } catch (error) {
      if (!valid()) return;
      feedback(
        /limit is 100/.test(error.message)
          ? 'Remove a package before adding another. Up to 100 bookmarks are allowed.'
          : 'Could not confirm that change. Check your watchlist and try again.',
        true,
        place,
      );
    } finally {
      writing = false;
      host.removeAttribute('aria-busy');
      if (valid()) {
        saved(active);
        reload();
      }
    }
  }
  host.closest('.package-shelf').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!owner || !b || !valid()) return;
    if (b.dataset.page) {
      pages[active] = Math.max(0, pages[active] + Number(b.dataset.page));
      saved(active);
      host.querySelector('a')?.focus();
      return;
    }
    if (b.hasAttribute('data-clear-recent')) {
      saveTracking('recent', []);
      saved(active);
      feedback(
        savedTracking('recent').length
          ? 'Unable to clear this browser.'
          : 'Recent tracking cleared on this device.',
        !!savedTracking('recent').length,
      );
      return;
    }
    if (b.hasAttribute('data-reload')) {
      reload();
      return;
    }
    if (b.dataset.save || b.dataset.forget)
      changeWatch(b.dataset.save || b.dataset.forget, b.dataset.save ? 'save' : 'remove');
  });
  $('#recent-tab').onclick = () => {
    feedback('');
    saved('recent');
  };
  $('#watch-tab').onclick = () => {
    feedback('');
    saved('watch');
    reload();
  };
  saved(active);
  if (owner) {
    reload();
    trackingChannel = db
      .channel('fulfillment-owner:' + owner, { config: { private: true } })
      .on('broadcast', { event: 'watchlist_changed' }, reload)
      .on('broadcast', { event: 'workspace_changed' }, () => {
        if (active === 'watch') reload();
      })
      .subscribe((state) => {
        if (state === 'SUBSCRIBED') reload();
      });
    const refresh = () => {
      if (!document.hidden && valid()) {
        reload();
        feed.sync();
      }
    };
    const fallback = setInterval(() => {
      if (host.getBoundingClientRect().top < innerHeight || problem) refresh();
    }, 30000);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    const cleanup = routeCleanup;
    routeCleanup = () => {
      cleanup();
      feed.close();
      clearInterval(fallback);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }
  return { saved, activeTab: () => active, bindRow, update: feed.update };
}

function trackingCard(s) {
  const last = s.events.at(-1),
    code = s.tracking_number,
    delivered = s.status === 'delivered';
  return `<article class="tracking-item" data-tracking="${esc(code)}">
  <div class="resource-head"><div class="number-line"><span class="number">${esc(code)}</span>${copyButton(code)}</div>${testBadge(s)}
    <button class="plain" data-watch="${esc(code)}">Watch package</button></div>
  <div role="status" class="bookmark-feedback" data-bookmark-note="${esc(code)}"></div>
  <div class="tracking-main">
   <div><p class="scene-label">Fulfillment ${esc(status(s.service))}</p><h2 class="state-${esc(s.status)}">${esc(status(s.status))}</h2>
    <p>${esc(s.status === 'label_created' ? 'Shipment details received. Awaiting carrier pickup.' : last?.note || 'Waiting for a carrier update.')}</p></div>
   <div class="track-date"><span>${delivered ? 'Delivery recorded' : 'Last update'}</span><strong>${esc(date(last?.occurred_at || s.created_at))}</strong></div>
  </div>
  ${workflowSteps(s.status)}
  <div class="route-overview three">
    <div><small>Ship from</small><strong>${esc(cityLabel(s.origin))}</strong></div>
    <div><small>Last recorded location</small><strong>${esc(last?.location || 'Awaiting carrier update')}</strong></div>
    <div><small>Ship to</small><strong>${esc(cityLabel(s.destination))}</strong></div>
  </div>
  ${
    delivered
      ? `<section class="proof-block"><div class="resource-head"><h3>Delivery confirmation</h3>${actionLink('proof/' + code, 'View delivery proof')}</div>
     <p>${esc(last?.delivery_method || 'Delivery recorded')} · ${esc(date(last?.occurred_at))}</p><div class="proof-gallery" data-public-proof="${esc(code)}"></div></section>`
      : ''
  }
  <details open class="history-expander"><summary>Shipment history</summary>
  <div>${eventHistory(s)}<p class="field-hint">Times are US Eastern. Locations come from recorded shipment events.</p></div></details>
 </article>`;
}
function parseTracking(value) {
  return String(value || '')
    .split(/[\n,;]+/)
    .map(normalizeTracking)
    .filter(Boolean);
}
async function track(code, version, watchOnly = false) {
  const codes = Array.from(new Set(parseTracking(String(code || '').slice(0, 2100))));
  const showResult = watchOnly || (codes.length > 0 && codes.length <= 25 && codes.every(trackingID));
  app.innerHTML = `<section class="tracking-page ${showResult ? 'has-result' : ''}"><div class="track-heading"><h1>${watchOnly ? 'Your packages' : 'Track a package'}</h1>${showResult ? '<button type="button" class="plain" aria-expanded="false" aria-controls="entry-box" id="show-entry">' + glyph('add', 18) + (watchOnly ? 'Track a package' : 'Track another package') + '</button>' : ''}</div><div class="tracking-body"><div class="tracking-box" id="entry-box" ${showResult ? 'hidden' : ''}><label for="tracking-input">Tracking ${codes.length === 1 ? 'number' : 'numbers'}</label>${trackingForm(codes.join('\n'))}</div><div id="message" role="status"></div>
 ${codes.length ? '<div class="tracking-refresh"><span id="tracking-connection" role="status">Checking for updates…</span><button type="button" class="plain" id="refresh-tracking">Refresh now</button></div>' : ''}
 <div id="track-result" aria-busy="${!!codes.length}"></div>
 <section class="package-shelf" aria-label="Saved packages"><div class="shelf-bar"><div class="package-tabs" role="group" aria-label="Saved tracking"><button type="button" id="recent-tab">${glyph('history', 19)}Recently tracked<span aria-hidden="true"></span></button><button type="button" id="watch-tab">${glyph('bookmark', 18)}Watchlist<span aria-hidden="true"></span></button></div><div id="shelf-commands"></div></div><div id="tracking-saved"></div></section></div></section>`;
  $('#tracking-form textarea').id = 'tracking-input';
  bindTrack();
  const entry = $('#show-entry'),
    box = $('#entry-box'),
    area = $('#tracking-input');
  if (entry) {
    const toggle = (opening) => {
      entry.setAttribute('aria-expanded', String(opening));
      entry.innerHTML = opening
        ? glyph('down', 18) + 'Hide tracking form'
        : glyph('add', 18) + (watchOnly ? 'Track a package' : 'Track another package');
      smoothDisclosure(box, opening);
      if (opening) {
        area.focus({ preventScroll: true });
        area.select();
      } else entry.focus({ preventScroll: true });
    };
    entry.onclick = () => toggle(entry.getAttribute('aria-expanded') !== 'true');
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !document.querySelector('.modal-backdrop')) {
        e.preventDefault();
        toggle(false);
      }
    });
  }
  if (openCameraOnTrack) {
    openCameraOnTrack = false;
    scanCamera();
  }
  const { saved, activeTab, bindRow, update } = startWatchlist(version, watchOnly, codes);
  if (!codes.length) return;
  const results = $('#track-result');
  if (codes.length > 25) {
    message('Enter no more than 25 tracking numbers.');
    $('.tracking-refresh')?.remove();
    results.setAttribute('aria-busy', 'false');
    return;
  }
  let running = false,
    retry = false,
    first = true;
  const slots = codes.map(() => results.appendChild(document.createElement('div'))),
    snapshots = new Map(),
    markup = new WeakMap();
  async function refresh() {
    if (version !== routeVersion) return;
    if (running) {
      retry = true;
      return;
    }
    running = true;
    let errors = 0;
    const found = new Set();
    async function getOne(n, i) {
      const slot = slots[i];
      let html = '';
      if (!trackingID(n)) {
        html = `<article class="tracking-item"><h2>Check your tracking number</h2><p class="number">${esc(n)}</p><p>Use the F and all 20 characters that follow it on your label.</p></article>`;
      } else {
        try {
          const s = await rpc('track', { p_tracking: n });
          if (!slot.isConnected) return;
          update(s, n);
          if (!s) {
            html = `<article class="tracking-item"><h2>Tracking number not found</h2><p class="number">${esc(n)}</p><p>Check the number or contact the sender.</p></article>`;
            snapshots.delete(n);
          } else {
            found.add(n);
            if (snapshots.get(n) !== s.updated_at) {
              html = trackingCard(s);
              snapshots.set(n, s.updated_at);
            }
          }
        } catch {
          errors++;
          if (!slot.firstElementChild)
            html = `<article class="tracking-item"><p class="number">${esc(n)}</p><p>Could not load tracking. Check your connection.</p></article>`;
        }
      }
      if (html && markup.get(slot) !== html) {
        const previous = slot.querySelector('details');
        const closed = previous && (previous.dataset.expanded === 'false' || !previous.open);
        slot.innerHTML = html;
        markup.set(slot, html);
        if (closed) slot.querySelector('details')?.removeAttribute('open');
        bindRow(slot);
        revealPanel(slot);
      }
      const gallery = slot.querySelector('[data-public-proof]');
      if (gallery) await publicProofGallery(n, gallery);
    }
    try {
      for (let i = 0; i < codes.length && version === routeVersion; i += 4)
        await Promise.all(codes.slice(i, i + 4).map((n, j) => getOne(n, i + j)));
      if (version !== routeVersion) return;
      if (session && found.size && first) {
        const nums = codes.filter((c) => found.has(c));
        saveTracking('recent', [...nums, ...savedTracking('recent').filter((n) => !found.has(n))]);
        saved(activeTab());
        first = false;
      }
      $('#tracking-connection').textContent = errors
        ? 'Connection interrupted. Retrying automatically.'
        : 'Checked ' +
          new Date().toLocaleTimeString('en-US', { timeZone: 'America/New_York', timeZoneName: 'short' });
    } finally {
      running = false;
      results.setAttribute('aria-busy', 'false');
      if (retry) {
        retry = false;
        refresh();
      }
    }
  }
  results.hidden = false;
  $('#refresh-tracking').onclick = refresh;
  onResume = refresh;
  trackingChannels = codes.filter(trackingID).map((n) =>
    db
      .channel('tracking:' + n)
      .on('broadcast', { event: 'shipment_updated' }, refresh)
      .subscribe(),
  );
  if (trackingChannels.length)
    poll = setInterval(() => {
      if (!document.hidden) refresh();
    }, 15000);
  await refresh();
}

const handoffOptions = [
  'Handed to recipient',
  'Left in a safe place',
  'Reception or mailroom',
  'Collected at facility',
];
function methodSelect(selected = '') {
  return `<label>Delivery method<select name="delivery_method" required><option value="">Select a method</option>${handoffOptions.map((v) => `<option ${selected === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>`;
}
function eventHistory(s, admin = false) {
  const events = s.history || s.events || [];
  return `<ol class="event-log">${events
    .map((e, i) => ({ e, i }))
    .reverse()
    .map(
      ({ e, i }) => `<li>
  <div class="event-title"><strong>${esc(status(e.status))}</strong><time datetime="${esc(e.occurred_at)}">${esc(date(e.occurred_at))}</time></div>
  ${e.location ? `<span>${glyph('pin', 15)}${esc(e.location)}</span>` : ''}
  <p>${esc(e.note || e.public_note || '')}</p>${e.delivery_method ? `<p>${esc(e.delivery_method)}</p>` : ''}
  ${admin ? `<div class="row-links"><button class="plain" data-adjust="${i}">${glyph('edit', 15)} Edit details</button>${i > 0 ? `<button class="plain" data-withdraw="${i}">${glyph('undo', 15)} Undo from here</button>` : ''}</div>` : ''}
 </li>`,
    )
    .join('')}</ol>`;
}
function adjustDialog(s, index, undo, afterSave) {
  const chosen = s.history[index],
    prior = s.history[index - 1],
    rest = s.history.slice(index),
    original = easternInput(new Date(chosen.occurred_at));
  if (!chosen || (undo && !prior)) return;
  const title = undo ? 'Undo ' + status(chosen.status) + '?' : 'Edit ' + status(chosen.status);
  const body = undo
    ? `<p>The current status will return to <strong>${esc(status(prior.status))}</strong>. These updates will leave customer tracking.</p>
   <ol class="undo-list">${rest.map((e) => `<li>${esc(status(e.status))} · ${esc(date(e.occurred_at))}</li>`).join('')}</ol>
   ${s.status === 'delivered' ? '<p class="notice">All attached delivery photos will also leave tracking and the owner’s view. You can add proof again after a new, confirmed delivery.</p>' : ''}`
    : `<label>Location<input name="location" value="${esc(chosen.location)}" required minlength="2" maxlength="120"></label>
  <label>Public update<textarea name="note" minlength="3" maxlength="500" rows="3" required>${esc(chosen.note || '')}</textarea></label>
  ${chosen.status === 'delivered' ? methodSelect(chosen.delivery_method) : ''}
  ${
    index
      ? `<label>Actual event time · US Eastern<input type="datetime-local" name="at" required value="${original}" max="${easternInput()}"></label>
  <small>Change the time only to match the original handoff or scan. The previous record and correction time are kept.</small>`
      : `<p>Label created ${esc(date(chosen.occurred_at))}. The creation time is fixed.</p>`
  }`;
  const layer = modal(
    title,
    `<p class="number">${esc(s.tracking_number)}</p><form class="clean-form">${body}
  <label>Reason for correction (admin only)<textarea name="reason" rows="2" required minlength="3" maxlength="300"></textarea></label>
  <label class="check-line"><input type="checkbox" required>${s.is_test ? 'Apply to this trial only.' : 'I have checked the shipment and verified this correction.'}</label>
  <div class="button-row"><button type="button" data-cancel class="btn outline">Cancel</button><button type="submit" class="btn ${undo ? 'danger' : ''}">${undo ? 'Return to ' + esc(status(prior.status)) : 'Save correction'}</button></div>
  <div role="alert" class="inline-alert"></div></form>`,
  );
  const form = layer.querySelector('form'),
    rid = crypto.randomUUID();
  form.querySelector('[data-cancel]').onclick = closeModal;
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    busy(form, true);
    try {
      const fields = new FormData(form);
      const dt = fields.get('at'),
        when = dt && dt !== original ? easternInstant(dt) : chosen.occurred_at;
      if (
        !undo &&
        fields.get('location').trim() === chosen.location &&
        fields.get('note').trim() === chosen.note &&
        when === chosen.occurred_at &&
        (fields.get('delivery_method') || null) === (chosen.delivery_method || null)
      )
        throw Error('Change an event detail before saving.');
      await rpc('correct_event', {
        p_shipment: s.id,
        p_event: chosen.id,
        p_last: s.history.at(-1).id,
        p_action: undo ? 'withdraw' : 'edit',
        p_reason: fields.get('reason').trim(),
        p_request_id: rid,
        p_location: fields.get('location'),
        p_note: fields.get('note'),
        p_occurred_at: undo ? null : when,
        p_delivery_method: fields.get('delivery_method'),
      });
      if (!form.isConnected) return;
      closeModal();
      await afterSave(
        undo
          ? 'Status restored to ' + status(prior.status) + '.'
          : 'Event corrected. The original was kept in admin history.',
      );
    } catch (e) {
      form.querySelector('[role=alert]').textContent = e.message;
      busy(form, false);
    }
  };
}
async function showRevisions(id, target) {
  const actions = {
    edit: 'Edited event',
    withdraw: 'Withdrew updates',
    attach: 'Added photo',
    share: 'Shared photo',
    hide: 'Hid photo',
    retire: 'Removed photo',
    replace: 'Replaced photo',
  };
  try {
    const data = await rpc('revision_log', { p_shipment: id });
    if (!target.isConnected) return;
    target.innerHTML = data.length
      ? `<ol class="revision-list">${data
          .map(
            (r) => `<li>
  <strong>${r.fields?.length ? 'Corrected label' : esc(actions[r.action] || r.action)}${r.action === 'withdraw' ? ' (' + Number(r.affected) + ')' : ''}</strong>
  <div>${esc(r.reviewer)} · ${esc(date(r.changed_at))}</div>
  <p>${esc(r.reason)}</p>${r.fields?.length ? '<p>Changed ' + r.fields.map((k) => esc(k.replaceAll('_', ' ').replace('.', ' · '))).join(', ') + '</p>' : ''}
  ${r.old_time ? `<small>Original · ${esc(status(r.old_status))} · ${esc(date(r.old_time))}<br>${esc(r.old_location)} · ${esc(r.old_note)} ${esc(r.old_method || '')}</small>` : ''}
  </li>`,
          )
          .join('')}</ol>`
      : '<p>No corrections or photo changes.</p>';
  } catch {
    target.textContent = 'Could not load change history. Reopen this section to retry.';
  }
}

function scanEditor(s) {
  const opts = [...(eventTransitions[s.status] || [])];
  if (s.status === 'in_transit') opts.unshift(...opts.splice(opts.indexOf('out_for_delivery'), 1));
  const terminal = !opts.length;
  if (terminal)
    return `<div class="scan-complete">${glyph(s.status === 'delivered' ? 'check' : 'file', 26)}
  <h2>${s.status === 'delivered' ? 'Delivery recorded' : esc(status(s.status))}</h2><p>${esc(s.history.at(-1)?.delivery_method || s.history.at(-1)?.note)}</p>
  ${s.status === 'delivered' ? actionLink('proof/' + s.tracking_number, 'View delivery proof') : ''}
  </div>`;
  return `<h2>Next update</h2><form id="scan-form" class="clean-form">
  <label>Update status<select name="status" required>${opts.map((k) => `<option value="${k}">${esc(status(k))}</option>`).join('')}</select></label>
  <label>Facility or city and state<input name="location" maxlength="120" minlength="2" placeholder="City, State" autocomplete="off" required></label>
  <div class="where-buttons"><button class="plain" type="button" data-origin>Use origin</button><button class="plain" type="button" data-destination>Use destination</button></div>
  <label class="check-line"><input name="time_now" type="checkbox" checked>Record the current time (US Eastern)</label>
  <label id="scan-time-wrap" hidden>Actual event time (US Eastern)<input name="occurred_at" type="datetime-local" value="${easternInput()}"></label>
  <label>Customer-visible update<textarea name="note" rows="3" minlength="3" maxlength="500" required placeholder="Describe what happened. Leave out names and private details."></textarea></label>
  <div id="handoff" hidden>${methodSelect()}${proofPicker(s.is_test)}</div>
  <label class="check-line"><input name="accurate" type="checkbox" required>${s.is_test ? 'Record only on this private trial shipment.' : 'I confirm the event took place at the stated location and time.'}</label>
  <button class="btn" type="submit">Save update</button>
  <div role="alert" class="inline-alert"></div></form>`;
}
function bindScanForm(s, afterSave, setSaving) {
  const f = $('#scan-form');
  if (!f) return () => {};
  const fields = f.elements,
    save = f.querySelector('[type=submit]'),
    picker = bindProofPicker(f),
    rid = crypto.randomUUID(),
    photoId = crypto.randomUUID();
  const place = (v) => {
    fields.location.value = cityLabel(v);
    fields.location.focus();
  };
  f.querySelector('[data-origin]').onclick = () => place(s.sender);
  f.querySelector('[data-destination]').onclick = () => place(s.recipient);
  fields.status.onchange = () => {
    const delivery = fields.status.value === 'delivered';
    $('#handoff').hidden = !delivery;
    fields.delivery_method.required = delivery;
    fields.delivery_method.disabled = !delivery;
    fields.accurate.checked = false;
    save.textContent = 'Save ' + status(fields.status.value);
    if (delivery) revealPanel($('#handoff'));
  };
  fields.status.onchange();
  fields.time_now.onchange = () => {
    $('#scan-time-wrap').hidden = fields.time_now.checked;
    fields.occurred_at.required = !fields.time_now.checked;
  };
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    if (save.disabled) return;
    const chosen = fields.status.value,
      delivery = chosen === 'delivered',
      text = save.textContent;
    const values = {
      p_shipment: s.id,
      p_request_id: rid,
      p_proof_request: photoId,
      p_expected_status: s.status,
      p_previous_id: s.history.at(-1).id,
      p_status: chosen,
      p_note: fields.note.value.trim(),
      p_location: fields.location.value.trim(),
      p_delivery_method: delivery ? fields.delivery_method.value : null,
      p_publish: delivery && !!fields.publish?.checked,
    };
    const controls = [...f.elements].filter((el) => !el.disabled);
    const alert = f.querySelector(':scope>.inline-alert');
    alert.textContent = '';
    save.textContent = 'Saving…';
    controls.forEach((b) => (b.disabled = true));
    setSaving(true);
    f.setAttribute('aria-busy', 'true');
    try {
      values.p_occurred_at = fields.time_now.checked ? null : easternInstant(fields.occurred_at.value);
      values.p_upload = delivery ? await picker.path(s.id) : null;
      if (!f.isConnected) return;
      await rpc('submit_event', values);
      if (!f.isConnected) return;
      picker.clear();
      await afterSave(status(chosen) + ' saved. Tracking has been updated.');
    } catch (e) {
      alert.textContent = e.message;
      controls.forEach((b) => (b.disabled = false));
      save.textContent = text;
      f.removeAttribute('aria-busy');
    } finally {
      setSaving(false);
    }
  };
  return picker.clear;
}
async function scan(id, version, demo = false) {
  if (!requireUser()) return;
  if (!isAdmin()) {
    shell('Carrier operations', '<p>Administrator access required.</p>');
    return;
  }
  if (demo) return practiceScan(id, version, true);
  let current = null,
    loading = false,
    editing = false,
    clean = () => {},
    started = false,
    additional = false,
    storedNote = '';
  routeCleanup = () => clean();
  const reload = async (notice) => {
    if (version !== routeVersion) return;
    if (notice) storedNote = notice;
    if (loading) {
      additional = true;
      return;
    }
    loading = true;
    try {
      const s = await rpc('shipment', { p_id: id });
      if (version !== routeVersion) return;
      const note = storedNote;
      storedNote = '';
      if (current && s.updated_at === current.updated_at && !note) return;
      if (
        current &&
        !note &&
        (editing || document.querySelector('.modal-backdrop') || $('#scan-form')?.dataset.dirty)
      ) {
        const alert = $('#changed-elsewhere');
        if (alert) alert.hidden = false;
        return;
      }
      clean();
      current = s;
      const latest = s.history.at(-1),
        next = (eventTransitions[s.status] || []).length;
      app.innerHTML = `<section class="wide-frame workspace scan-work">
      <nav class="section-back"><a href="#operations${s.is_test ? '/trial' : ''}">← Manage tracking</a><a href="#shipment/${s.id}">Shipment details</a><a href="#track/${s.tracking_number}">Customer tracking ${glyph('arrow', 15)}</a></nav>
      <div class="workspace-title"><div><h1>Update status</h1><div class="number-line"><span class="number">${esc(s.tracking_number)}</span>${copyButton(s.tracking_number)} ${testBadge(s)}</div></div>${badgeFor(s.status)}</div>
      ${note ? `<p role="status" class="workflow-success">${esc(note)}</p>` : ''}
      <div role="alert" id="changed-elsewhere" class="trial-ribbon" hidden>Shipment updated elsewhere. <button type="button" class="plain">Reload activity</button></div>
      <div class="route-overview">
       <div><small>Origin</small><strong>${esc(cityLabel(s.sender))}</strong></div>
       <div><small>Last recorded location</small><strong>${esc(latest?.location || 'Awaiting pickup')}</strong></div>
       <div><small>Destination</small><strong>${esc(cityLabel(s.recipient))}</strong></div>
       <div><small>Last event · US Eastern</small><strong>${esc(date(latest?.occurred_at || s.created_at))}</strong></div>
      </div>
      ${workflowSteps(s.status)}
      <div class="event-columns">
       <div class="operator-form">
        ${s.status === 'label_created' ? '<p class="edit-label-hint"><a href="#shipment/' + s.id + '">Review addresses or correct the label ' + glyph('right', 16) + '</a></p>' : ''}
        ${scanEditor(s)}
        ${s.status === 'delivered' ? `<div class="manage-proof"><div class="resource-head"><h2>Delivery photos</h2><button type="button" data-add-photo class="plain">${glyph('add', 16)} Add photo</button></div><div class="proof-gallery" id="proof-gallery">Loading photos…</div></div>` : ''}
        ${s.history.length > 1 ? `<div class="latest-undo"><h3>Saved the wrong update?</h3><button class="plain" data-last-undo type="button">${glyph('undo', 17)} Undo ${esc(status(s.status))}</button></div>` : ''}
       </div>
       <div class="operator-log">
        <div class="resource-head"><h2>Activity history</h2><span>${s.history.length} event${s.history.length === 1 ? '' : 's'}</span></div>
        <p class="field-hint">US Eastern Time · Latest first</p>
        ${eventHistory(s, true)}
        <details class="correction-log"><summary>Admin change history</summary><div data-audit>Loading changes…</div></details>
       </div>
      </div>
      ${s.is_test ? '' : '<p class="practice-link"><a href="#admin-demo/' + id + '">Practice privately without changing this shipment</a></p>'}
    </section>`;
      $('#changed-elsewhere button').onclick = () => reload('Latest activity loaded.');
      clean = bindScanForm(s, reload, (v) => (editing = v));
      if (next) $('#scan-form').addEventListener('input', (e) => (e.currentTarget.dataset.dirty = 'true'));
      all('[data-adjust]').forEach((b) => (b.onclick = () => adjustDialog(s, +b.dataset.adjust, false, reload)));
      all('[data-withdraw]').forEach((b) => (b.onclick = () => adjustDialog(s, +b.dataset.withdraw, true, reload)));
      if ($('[data-last-undo]'))
        $('[data-last-undo]').onclick = () => adjustDialog(s, s.history.length - 1, true, reload);
      const log = $('.correction-log');
      log.addEventListener('toggle', () => {
        if (log.open) showRevisions(s.id, log.querySelector('[data-audit]'));
      });
      if ($('#proof-gallery')) {
        $('[data-add-photo]').onclick = () => photoDialog(s, 'attach', null, reload);
        proofGallery(s.id, $('#proof-gallery'), s, reload);
      }
      if (!started) {
        started = true;
        onResume = () => reload();
        startTrackingStream(s, () => reload(), version, 20000);
      }
      if (note)
        $('.workflow-success')?.scrollIntoView({
          block: 'nearest',
          behavior: releaseMotion ? 'smooth' : 'instant',
        });
    } catch (e) {
      if (version !== routeVersion) return;
      if (current) {
        const warn = $('#changed-elsewhere');
        if (warn) {
          warn.hidden = false;
          warn.firstChild.textContent = 'Could not confirm the latest update. ';
        }
      } else {
        shell('Update status', actionLink('operations', 'Back to shipments'));
        message(e.message);
      }
    } finally {
      loading = false;
      if (additional) {
        additional = false;
        reload();
      }
    }
  };
  shell('Update status', '<p>Loading shipment…</p>');
  await reload();
}

const vendorScripts = new Map();
function loadVendor(file, globalName) {
  if (window[globalName]) return Promise.resolve();
  if (vendorScripts.has(file)) return vendorScripts.get(file);
  const task = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'assets/' + file;
    script.async = true;
    const fail = () => {
      script.remove();
      vendorScripts.delete(file);
      reject(Error('Could not load ' + globalName));
    };
    script.onload = () => (window[globalName] ? resolve() : fail());
    script.onerror = fail;
    document.head.append(script);
  });
  vendorScripts.set(file, task);
  return task;
}
function styleShippingForm() {
  const f = $('#shipping-form');
  if (!f) return;
  const panel = $('#packaging-panel');
  if (packagingMode === 'branded' && packageTypes.some((p) => p.id === location.hash.split('/')[1])) {
    const chosen = packageTypes.find((p) => p.id === packageType);
    const line = f.querySelector('.booking-mode');
    if (chosen && line) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'plain';
      b.innerHTML = 'Packaging · ' + esc(chosen.name) + ' ' + glyph('down', 16);
      b.onclick = () => {
        panel.scrollIntoView({ behavior: releaseMotion ? 'smooth' : 'instant', block: 'start' });
        panel.querySelector('input[name=package_type]:checked')?.focus({ preventScroll: true });
      };
      line.append(b);
      panel.addEventListener('change', () => b.remove(), { once: true });
    }
  }

  const blocks = [...f.querySelectorAll('.ship-address-grid')];
  for (const [index, block] of blocks.entries()) {
    const key = index ? 'to_' : 'from_',
      name = index ? 'Recipient' : 'Sender';
    const title = block.previousElementSibling;
    title.id = key + 'heading';
    block.setAttribute('role', 'group');
    block.setAttribute('aria-labelledby', title.id);
    block.querySelectorAll('input:not([type=hidden]),select').forEach((el) => {
      const text = el.closest('label')?.querySelector('span')?.textContent;
      if (text) el.setAttribute('aria-label', name + ' ' + text.replace('*', ''));
    });
    const email = f.elements[key + 'email'];
    if (!index && session && !email.value) email.value = session.user.email || '';
    f.elements[key + 'region'].addEventListener('change', (e) => showFieldError(e.target));
    f.elements[key + 'phone'].addEventListener('input', (e) => e.target.setCustomValidity(''));
  }
}
function compactMeasure(d) {
  return shipmentMeasurements({
    ...d,
    weight_kg: d.weight,
    length_cm: d.length,
    width_cm: d.width,
    height_cm: d.height,
  });
}
function quote() {
  shell(
    'Calculate a shipping rate',
    `<form id="quote-form" class="card clean-form"><h2>Your package</h2>
 <p class="muted">Measure the outside of your packed box. Use the actual weight including packaging.</p>
 <label>Measurements<select name="unit"><option value="imperial">Pounds and inches</option><option value="metric">Kilograms and centimeters</option></select></label>
 <div class="pair-fields">${['weight', 'length', 'width', 'height'].map((name, index) => `<label>${status(name)} <span data-unit>${index ? '(in)' : '(lb)'}</span><input name="${name}" type="number" inputmode="decimal" step="any" min="0.001" required></label>`).join('')}</div>
 <button type="submit" class="btn">Calculate rate ${glyph('arrow', 18)}</button>
 <div class="inline-alert" role="alert"></div></form><div id="rates" aria-live="polite"></div>`,
  );
  const f = $('#quote-form'),
    out = $('#rates'),
    names = ['weight', 'length', 'width', 'height'];
  const unit = f.elements.unit;
  f.oninput = () => {
    out.innerHTML = '';
    f.querySelector('[role=alert]').textContent = '';
  };
  unit.onchange = () => {
    const imperial = unit.value === 'imperial';
    all('[data-unit]').forEach((el, i) => {
      el.textContent = imperial ? (i ? '(in)' : '(lb)') : i ? '(cm)' : '(kg)';
      const field = f.elements[names[i]],
        factor = i ? 2.54 : 0.45359237;
      if (field.value) field.value = Number((Number(field.value) * (imperial ? 1 / factor : factor)).toFixed(6));
    });
  };
  f.onsubmit = async (e) => {
    e.preventDefault();
    busy(f, true);
    const m = readMeasure(f),
      params = Object.fromEntries(
        names.map((name, i) => [
          name,
          Number((m[name] * (unit.value === 'metric' ? 1 : i ? 2.54 : 0.45359237)).toFixed(6)),
        ]),
      );
    const key = JSON.stringify(Object.fromEntries(new FormData(f)));
    try {
      const rates = await getQuotes(params);
      if (!f.isConnected || key !== JSON.stringify(Object.fromEntries(new FormData(f)))) return;
      const units = unit.value;
      out.innerHTML = `<section class="card"><h2>Service options</h2>${rates.map((q) => `<div class="rate"><div><h3>Fulfillment ${esc(status(q.service_code))}</h3><p>Billable weight · ${Number((q.billable_weight_kg / (units === 'imperial' ? 0.45359237 : 1)).toFixed(2))} ${units === 'imperial' ? 'lb' : 'kg'}</p></div><strong>${q.amount == null ? 'Quote pending' : money(q.amount, q.currency)}</strong></div>`).join('')}
    ${rates.some((r) => r.amount == null) ? '<p>Fulfillment will confirm the shipping charge and timing after reviewing your parcel.</p>' : ''}<a class="btn" href="#ship">Continue to shipping</a></section>`;
      out.querySelector('a').onclick = () => {
        shippingUnit = units;
        standardMeasures = { ...m };
        packingWeight = m.weight;
        packagingMode = 'standard';
        unpackaged = false;
        quotes = [];
        requestId = null;
      };
      revealPanel(out);
      out.scrollIntoView({ block: 'nearest', behavior: releaseMotion ? 'smooth' : 'instant' });
    } catch (error) {
      f.querySelector('[role=alert]').textContent = error.message;
    } finally {
      busy(f, false);
    }
  };
}
function shippingSteps(active) {
  const steps = ['Shipping details', 'Select service', 'Additional details', 'Charges', 'Review'];
  return `<ol class="ship-progress" aria-label="Shipping progress">${steps.map((s, i) => `<li class="${i === active ? 'active' : i < active ? 'done' : ''}" ${i === active ? 'aria-current="step"' : ''}><span>${i < active ? glyph('check', 16) : i + 1}</span><b>${s}</b></li>`).join('')}</ol>`;
}
function shippingShell(title, step, body) {
  window.scrollTo(0, 0);
  document.body.classList.add('shipping-mode');
  app.innerHTML = `<section class="shipment-page"><div class="ship-title"><p class="scene-label">Step ${step + 1} of 5</p><h1>${esc(title)}</h1>${!step ? '<p>* Required field</p>' : ''}</div>${shippingSteps(step)}${demoRibbon()}<div id="message" role="status" aria-live="polite"></div>${body}</section>`;
  const strip = $('.ship-progress');
  if (strip) strip.querySelectorAll('li').forEach((li, i) => li.style.setProperty('--n', i));
}
function showFieldError(input) {
  const error = $('#error-' + input.name);
  const zip = input.name.endsWith('_postal_code'),
    phone = input.type === 'tel';
  if (phone) {
    const v = input.value
      .trim()
      .split(/\s*(?:x|ext\.?)\s*\d+\s*$/i)[0]
      .replace(/\D/g, '');
    input.setCustomValidity(input.value && !/^1?\d{10}$/.test(v) ? 'Enter a 10-digit US phone number.' : '');
  }
  if (input.required && input.type === 'text')
    input.setCustomValidity(input.value && !input.value.trim() ? 'Enter a value.' : '');
  const valid = input.checkValidity();
  if (!error) return valid;
  input.classList.toggle('invalid', !valid);
  input.setAttribute('aria-invalid', String(!valid));
  input.setAttribute('aria-describedby', error.id);
  error.textContent = valid
    ? ''
    : input.validity.valueMissing
      ? 'This field is required.'
      : zip
        ? 'Enter 5 digits or a ZIP+4 code.'
        : input.type === 'email'
          ? 'Enter a valid email address.'
          : input.type === 'number'
            ? 'Enter a positive value within the supported range.'
            : input.validationMessage;
  return valid;
}

function field(name, label, type = 'text', value = '', extra = '') {
  return (
    '<label>' +
    label +
    '<input name="' +
    name +
    '" type="' +
    type +
    '" value="' +
    esc(value) +
    '" required maxlength="300" ' +
    extra +
    '></label>'
  );
}
function trackingForm(value = '') {
  return (
    '<form id="tracking-form"><div class="trackinput"><div class="track-entry"><textarea aria-label="Tracking numbers" name="tracking" placeholder="Enter up to 25 tracking numbers, one per line." required maxlength="2000" autocomplete="off">' +
    esc(value) +
    '</textarea><button type="button" class="camera-button" aria-label="Scan barcode" id="camera-open"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 7h4l2-3h6l2 3h4v14H3z"/><circle cx="12" cy="13" r="4"/></svg></button></div><button class="btn">Track ' +
    glyph('arrow', 18) +
    '</button></div><p class="tracking-count" id="tracking-count" aria-live="polite">0 of 25 tracking numbers entered.</p><div id="tracking-error" role="alert"></div></form><div class="tracking-tools"><button id="reference-open">Track by Reference Number</button><button id="import-open">Import Tracking Numbers</button><button id="other-open">Other Tracking Services</button><a href="#support">Help</a></div>'
  );
}

function bindTrack() {
  const f = $('#tracking-form');
  if (!f) return;
  const area = f.elements.tracking;
  const count = () => {
    $('#tracking-error').textContent = '';
    $('#tracking-count').textContent = parseTracking(area.value).length + ' of 25 tracking numbers entered.';
  };
  area.oninput = count;
  count();
  f.onsubmit = (e) => {
    e.preventDefault();
    const codes = parseTracking(area.value);
    if (!codes.length) {
      $('#tracking-error').textContent = 'Enter a tracking number.';
      area.focus();
      return;
    }
    if (codes.length > 25) {
      $('#tracking-error').innerHTML =
        '<div class="notice error">Enter no more than 25 tracking numbers at a time.</div>';
      return;
    }
    if (!codes.every(trackingID)) {
      $('#tracking-error').textContent =
        'Check number ' +
        (codes.findIndex((c) => !trackingID(c)) + 1) +
        '. Enter F followed by 20 letters (A–F) or digits.';
      area.focus();
      return;
    }
    const target = 'track/' + encodeURIComponent([...new Set(codes)].join(','));
    if (location.hash.slice(1) === target) route();
    else location.hash = target;
  };
  $('#camera-open').onclick = scanCamera;
  $('#import-open').onclick = importNumbers;
  $('#reference-open').onclick = referenceModal;
  $('#other-open').onclick = () =>
    modal(
      'Other Tracking Services',
      '<div class="menu-links"><a href="#shipments">View my shipments ›</a>' +
        (isAdmin() ? '<a href="#operations">Carrier operations ›</a>' : '') +
        '<a href="#support">Tracking help ›</a></div>',
    );
}
function savedTracking(key) {
  try {
    const arr = JSON.parse(localStorage.getItem('fulfillment:' + session.user.id + ':' + key) || '[]');
    return Array.isArray(arr)
      ? Array.from(new Set(arr.filter((n) => typeof n === 'string' && trackingID(n)))).slice(0, 100)
      : [];
  } catch {
    return [];
  }
}
function saveTracking(key, value) {
  try {
    localStorage.setItem('fulfillment:' + session.user.id + ':' + key, JSON.stringify(value.slice(0, 100)));
  } catch {}
}
let closeModal = () => {};
function modal(title, body) {
  closeModal();
  const layer = document.createElement('div');
  layer.className = 'modal-backdrop';
  layer.innerHTML =
    '<section class="modal" role="dialog" aria-modal="true" aria-label="' +
    esc(title) +
    '"><button class="modal-close" aria-label="Close dialog">×</button><h2>' +
    esc(title) +
    '</h2>' +
    body +
    '</section>';
  document.body.append(layer);
  const previous = document.activeElement;
  const key = (e) => {
    if (e.key === 'Escape') closeModal();
    if (e.key === 'Tab') {
      const list = [...layer.querySelectorAll('a,button,input,select,textarea')].filter(
        (x) => !x.disabled && x.getClientRects().length,
      );
      if (e.shiftKey && document.activeElement === list[0]) {
        e.preventDefault();
        list.at(-1).focus();
      } else if (!e.shiftKey && document.activeElement === list.at(-1)) {
        e.preventDefault();
        list[0].focus();
      }
    }
  };
  closeModal = () => {
    closeModal = () => {};
    layer.dispatchEvent(new Event('modalclose'));
    detachDialog(layer);
    document.removeEventListener('keydown', key);
    if (previous?.isConnected) previous.focus({ preventScroll: true });
  };
  layer.querySelector('.modal-close').onclick = closeModal;
  layer.onclick = (e) => {
    if (e.target === layer) closeModal();
  };
  layer.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => closeModal()));
  document.addEventListener('keydown', key);
  layer.querySelector('.modal-close').focus();
  revealPanel(layer.querySelector('.modal'));
  return layer;
}

function address(prefix, title, data = {}) {
  return (
    '<section class="card"><h2>' +
    title +
    '</h2><div class="fields">' +
    field(prefix + 'name', 'Full name or company *', 'text', data.name) +
    field(prefix + 'phone', 'Phone *', 'tel', data.phone) +
    '<div class="full">' +
    field(prefix + 'address', 'Street address *', 'text', data.address) +
    '</div>' +
    field(prefix + 'city', 'City *', 'text', data.city) +
    field(prefix + 'postal_code', 'Postal code *', 'text', data.postal_code) +
    field(prefix + 'country', 'Country / territory *', 'text', data.country || 'Bangladesh') +
    '</div></section>'
  );
}
function steps(n) {
  return (
    '<ol class="steps">' +
    ['1 Shipping details', '2 Service selection', '3 Review & confirm']
      .map((s, i) => '<li class="' + (i === n ? 'active' : '') + '">' + s + '</li>')
      .join('') +
    '</ol>'
  );
}
function measurementFields() {
  return (
    '<div class="measurements">' +
    field('weight', 'Weight (kg) *', 'number', shipDraft?.weight || '', 'min="0.001" max="1000" step="0.001"') +
    field('length', 'Length (cm) *', 'number', shipDraft?.length || '', 'min="0.01" max="500" step="0.01"') +
    field('width', 'Width (cm) *', 'number', shipDraft?.width || '', 'min="0.01" max="500" step="0.01"') +
    field('height', 'Height (cm) *', 'number', shipDraft?.height || '', 'min="0.01" max="500" step="0.01"') +
    '</div>'
  );
}
function readMeasure(f) {
  const d = Object.fromEntries(new FormData(f));
  return { weight: +d.weight, length: +d.length, width: +d.width, height: +d.height };
}
async function getQuotes(m) {
  return Promise.all(
    ['standard', 'express'].map((service) =>
      rpc('quote', {
        p_weight: m.weight,
        p_length: m.length,
        p_width: m.width,
        p_height: m.height,
        p_service: service,
      }),
    ),
  );
}

const packageTypes = [
  { id: 'letter', name: 'Fulfillment Letter', dims: null },
  { id: 'tube', name: 'Fulfillment Tube', dims: [39, 7, 7] },
  { id: 'pak', name: 'Fulfillment Pak', dims: [17, 13, 1] },
  { id: 'large', name: 'Fulfillment Express Box (Large)', dims: [19, 13, 4] },
  { id: 'medium', name: 'Fulfillment Express Box (Medium)', dims: [16, 12, 4] },
  { id: 'small', name: 'Fulfillment Express Box (Small)', dims: [13, 12, 3] },
];
let packagingMode = 'standard',
  packageType = 'letter',
  shippingUnit = 'imperial',
  standardMeasures = {},
  packingWeight = '',
  unpackaged = false;
function packageArt(type = 'large') {
  const tube = type === 'tube',
    flat = ['letter', 'pak'].includes(type);
  return (
    '<svg viewBox="0 0 100 90" aria-hidden="true"><ellipse cx="51" cy="76" rx="35" ry="7" fill="#000" opacity=".07"/><g transform="' +
    (tube ? 'translate(4 24) rotate(-22 45 30)' : flat ? 'translate(15 4)' : 'translate(7 8)') +
    '"><path d="' +
    (tube
      ? 'M4 28 16 15 83 15 91 28 80 41H13Z'
      : flat
        ? 'M10 19 59 6 69 14 69 65 20 80 10 71Z'
        : 'M10 25 51 7 79 22 79 61 39 80 10 63Z') +
    '" fill="#e9e6e1" stroke="#d3cec7"/><path d="' +
    (tube ? 'M13 28h67v13H13z' : flat ? 'M20 27 69 14v51L20 80Z' : 'M39 42 79 22v39L39 80Z') +
    '" fill="#fafafa"/><path d="' +
    (tube ? 'M18 16h20v25H18Z' : flat ? 'M31 24 48 19v52l-17 5Z' : 'M43 40 59 32v39l-16 7Z') +
    '" fill="#351c15"/><text x="' +
    (tube ? '23' : flat ? '34' : '47') +
    '" y="' +
    (tube ? '32' : flat ? '43' : '56') +
    '" fill="#ffc400" font-family="Arial" font-size="13" font-weight="bold">F</text><path d="' +
    (tube ? 'M64 21h13v4H64Z' : flat ? 'M54 50l8-2v8l-8 2Z' : 'M65 43l6-3v13l-6 3Z') +
    '" fill="#65554c"/></g></svg>'
  );
}
function measurementArt() {
  return '<svg viewBox="0 0 300 270" aria-label="Package length width and height diagram" role="img"><defs><linearGradient id="box-side"><stop stop-color="#a8782f"/><stop offset="1" stop-color="#815018"/></linearGradient></defs><path d="m40 85 96-40 95 37-95 43z" fill="#dca353"/><path d="m40 85 96 40v110l-96-43z" fill="#aa792f"/><path d="m136 125 95-43v111l-95 42z" fill="url(#box-side)"/><path d="m77 101 96-40 18 7-96 42v22l-18-8z" fill="#f3e5c9"/><path d="m14 231 85 35m63 0 96-40m19-134v108" fill="none" stroke="#aaa" stroke-dasharray="4 4"/><text x="44" y="259" font-size="16" fill="#555">L</text><text x="201" y="259" font-size="16" fill="#555">W</text><text x="271" y="153" font-size="16" fill="#555">H</text></svg>';
}
function shipFloat(name, label, value = '', type = 'text', required = false, extra = '') {
  return (
    '<label class="ship-floating"><input name="' +
    name +
    '" type="' +
    type +
    '" placeholder=" " value="' +
    esc(value) +
    '" ' +
    (required ? 'required' : '') +
    ' maxlength="300" ' +
    extra +
    '><span>' +
    esc(label) +
    (required ? '*' : '') +
    '</span><div class="field-error" id="error-' +
    name +
    '"></div></label>'
  );
}

function bindCountries() {}
function packageDimensions() {
  const p = packageTypes.find((p) => p.id === packageType);
  return packagingMode === 'branded' && p?.dims
    ? p.dims.map((n) => (shippingUnit === 'imperial' ? n : +(n * 2.54).toFixed(3)))
    : null;
}
function packageMeasurements() {
  const dims = packageDimensions(),
    unit = shippingUnit === 'imperial' ? 'in' : 'cm',
    weightUnit = shippingUnit === 'imperial' ? 'lbs' : 'kg';
  const measure = (name, label, value, suffix) =>
    '<label class="ship-floating"><input type="number" aria-label="' +
    label +
    ' (' +
    suffix +
    ')" name="' +
    name +
    '" value="' +
    esc(value ?? '') +
    '" placeholder=" " required min="0.001" max="' +
    (name === 'weight' ? 2204 : 1968) +
    '" step="any"><span>' +
    label +
    '*</span><i class="unit">' +
    suffix +
    '</i><div class="field-error" id="error-' +
    name +
    '"></div></label>';
  return (
    '<div class="' +
    (dims ? 'weight-only' : 'ship-measurements') +
    '">' +
    measure('weight', 'Weight', packingWeight, weightUnit) +
    (dims
      ? dims
          .map((v, i) => '<input type="hidden" name="' + ['length', 'width', 'height'][i] + '" value="' + v + '">')
          .join('')
      : ['length', 'width', 'height'].map((n) => measure(n, status(n), standardMeasures[n], unit)).join('')) +
    '</div>'
  );
}
function packagingPanel() {
  const branded = packagingMode === 'branded';
  return (
    '<h2>Packaging</h2><div class="pack-toggle" role="radiogroup" aria-label="Package Type"><label><input type="radio" name="packaging_mode" value="standard" ' +
    (!branded ? 'checked' : '') +
    '>Standard</label><label><input type="radio" name="packaging_mode" value="branded" ' +
    (branded ? 'checked' : '') +
    '>Fulfillment Packaging</label></div><p class="pack-description">' +
    (branded
      ? 'Choose the packaging that matches your parcel. Use Standard if your parcel has different dimensions.'
      : 'For accurate pricing and service selection, provide all 4 measurements.') +
    '</p><div class="pack-options-row">' +
    (!branded
      ? '<label class="ship-check"><input type="checkbox" name="unpackaged" ' +
        (unpackaged ? 'checked' : '') +
        '>My shipment is unpackaged or crated.</label>'
      : '<span></span>') +
    '<label class="unit-select">Measurements<select id="shipping-unit"><option value="imperial" ' +
    (shippingUnit === 'imperial' ? 'selected' : '') +
    '>lbs / in</option><option value="metric" ' +
    (shippingUnit === 'metric' ? 'selected' : '') +
    '>kg / cm</option></select></label></div>' +
    (!branded
      ? '<button type="button" class="ship-link" id="measurement-tip" aria-expanded="false" aria-controls="measurement-help">Measurement Tips ⓘ</button><aside id="measurement-help" class="measurement-tip" hidden><button type="button" aria-label="Close measurement tips">×</button><h3>What if I don’t know my package measurements?</h3><p>Weigh your packed parcel using a kitchen or bathroom scale. Measure the longest side, then the width and height. Use accurate measurements so the shipping quote reflects your package.</p></aside><div class="measure-illustration">' +
        measurementArt() +
        '</div>'
      : '<div class="pack-list" role="radiogroup" aria-label="Fulfillment Packaging Options">' +
        packageTypes
          .map(
            (p) =>
              '<label class="pack-card"><input type="radio" name="package_type" value="' +
              p.id +
              '" ' +
              (p.id === packageType ? 'checked' : '') +
              '><span class="pack-copy"><b>' +
              esc(p.name) +
              '</b>' +
              (p.dims
                ? '<small>' +
                  (shippingUnit === 'imperial'
                    ? p.dims.join(' × ') + ' in'
                    : p.dims.map((n) => Number((n * 2.54).toFixed(2))).join(' × ') + ' cm') +
                  '</small>'
                : '') +
              '</span>' +
              packageArt(p.id) +
              '</label>',
          )
          .join('') +
        '</div>' +
        (packageType === 'letter'
          ? '<p class="letter-measure-note">Enter the measurements of your packed letter or envelope.</p>'
          : '')) +
    '<div id="package-measurements">' +
    packageMeasurements() +
    '</div>'
  );
}
function rememberMeasurements() {
  const f = $('#shipping-form');
  if (!f) return;
  packingWeight = f.elements.weight?.value || '';
  if (!packageDimensions())
    ['length', 'width', 'height'].forEach((n) => (standardMeasures[n] = f.elements.namedItem(n)?.value || ''));
  unpackaged = !!f.elements.unpackaged?.checked;
}
function bindPackaging() {
  all('[name=packaging_mode]').forEach(
    (r) =>
      (r.onchange = () => {
        rememberMeasurements();
        packagingMode = r.value;
        $('#packaging-panel').innerHTML = packagingPanel();
        bindPackaging();
      }),
  );
  all('[name=package_type]').forEach(
    (r) =>
      (r.onchange = () => {
        rememberMeasurements();
        packageType = r.value;
        $('#package-measurements').innerHTML = packageMeasurements();
        const letterNote = $('#packaging-panel>.letter-measure-note');
        if (letterNote) letterNote.remove();
        if (packageType === 'letter') {
          const p = document.createElement('p');
          p.className = 'letter-measure-note';
          p.textContent = 'Enter the measurements of your packed letter or envelope.';
          $('#package-measurements').before(p);
        }
        bindFieldValidation();
      }),
  );
  $('#shipping-unit').onchange = (e) => {
    rememberMeasurements();
    const old = shippingUnit;
    shippingUnit = e.target.value;
    const convert = (v, factor) => (v === '' ? '' : +(Number(v) * factor).toFixed(8));
    packingWeight = convert(packingWeight, old === 'imperial' ? 0.45359237 : 1 / 0.45359237);
    for (const n of ['length', 'width', 'height'])
      standardMeasures[n] = convert(standardMeasures[n] ?? '', old === 'imperial' ? 2.54 : 1 / 2.54);
    $('#package-measurements').innerHTML = packageMeasurements();
    all('.pack-card').forEach((card, index) => {
      const d = packageTypes[index]?.dims;
      if (d && card.querySelector('small'))
        card.querySelector('small').textContent =
          shippingUnit === 'imperial'
            ? d.join(' × ') + ' in'
            : d.map((n) => Number((n * 2.54).toFixed(2))).join(' × ') + ' cm';
    });
    bindFieldValidation();
  };
  if ($('#measurement-tip')) {
    const tip = $('#measurement-tip'),
      panel = $('#measurement-help');
    tip.onclick = () => {
      const open = tip.getAttribute('aria-expanded') !== 'true';
      smoothDisclosure(panel, open);
      tip.setAttribute('aria-expanded', String(open));
    };
    panel.querySelector('button').onclick = () => {
      smoothDisclosure(panel, false);
      tip.setAttribute('aria-expanded', 'false');
      tip.focus();
    };
  }
  bindFieldValidation();
}
function bindFieldValidation() {
  all('#shipping-form input[name]:not([type=hidden])').forEach((input) => {
    input.onblur = () => {
      if (input.value || input.required) showFieldError(input);
    };
    input.oninput = () => {
      if (input.classList.contains('invalid')) showFieldError(input);
    };
  });
}

function ship() {
  shippingShell(
    'Create a Shipment',
    0,
    '<form id="shipping-form" novalidate><section class="booking-mode"><p>United States domestic shipping · 50 states and Washington, DC</p><p>Enter the actual pickup origin and delivery address to create your shipment.</p></section>' +
      shippingAddress('from_', 'Ship From', shipDraft?.sender) +
      shippingAddress('to_', 'Ship To', shipDraft?.recipient) +
      '<section class="ship-panel" id="packaging-panel">' +
      packagingPanel() +
      '</section><div class="ship-actions"><button class="btn">Select a Service ›</button></div></form>',
  );
  bindCountries();
  bindPackaging();
  styleShippingForm();
  rpc('booking_config')
    .then((c) => {
      if (document.querySelector('#shipping-form')) bindAddressSuggestions(c.address_public_key);
    })
    .catch(() => {});
  $('#shipping-form').onsubmit = async (e) => {
    e.preventDefault();
    message('');
    const f = e.target;
    let valid = true;
    [...f.elements]
      .filter((x) => (x.tagName === 'INPUT' || x.tagName === 'SELECT') && x.type !== 'hidden')
      .forEach((x) => {
        if (!showFieldError(x)) valid = false;
      });
    if (!valid) {
      f.querySelector('.invalid,:invalid')?.focus();
      message('Please complete the required shipment fields.');
      return;
    }
    rememberMeasurements();
    const d = Object.fromEntries(new FormData(f));
    const addr = (p) =>
      Object.fromEntries(
        [
          'name',
          'contact_name',
          'email',
          'phone',
          'address',
          'address2',
          'city',
          'region',
          'postal_code',
          'country',
        ].map((k) => [k, (d[p + k] || '').trim()]),
      );
    const factor = shippingUnit === 'imperial' ? 2.54 : 1;
    const measurements = {
      weight: Number((+d.weight * (shippingUnit === 'imperial' ? 0.45359237 : 1)).toFixed(6)),
      length: Number((+d.length * factor).toFixed(6)),
      width: Number((+d.width * factor).toFixed(6)),
      height: Number((+d.height * factor).toFixed(6)),
    };
    if (measurements.weight > 1000 || ['length', 'width', 'height'].some((k) => measurements[k] > 500)) {
      message(
        shippingUnit === 'imperial'
          ? 'Maximum weight is 2,204 lb. Each dimension must be 196.85 inches or less.'
          : 'Maximum weight is 1,000 kg. Each dimension must be 500 cm or less.',
      );
      $('#message').scrollIntoView({ block: 'center' });
      return;
    }
    shipDraft = {
      ...shipDraft,
      is_test: trialMode,
      ...measurements,
      sender: {
        ...shipDraft?.sender,
        ...addr('from_'),
        package_type: packagingMode === 'standard' ? 'standard' : packageType,
        unpackaged,
        measurement_unit: shippingUnit,
      },
      recipient: { ...addr('to_'), residential: !!d.to_residential },
    };
    requestId = crypto.randomUUID();
    busy(f, true);
    try {
      quotes = await getQuotes(shipDraft);
      if (f.isConnected) service();
    } catch (err) {
      message(err.message);
      busy(f, false);
    }
  };
}
function service() {
  shippingShell(
    'Select a Service',
    1,
    '<section class="ship-panel"><h2>Available Services</h2><p>' +
      esc(
        packagingMode === 'standard' ? 'Standard packaging' : packageTypes.find((p) => p.id === packageType).name,
      ) +
      ' · ' +
      esc(
        shipmentMeasurements({
          ...shipDraft,
          weight_kg: shipDraft.weight,
          length_cm: shipDraft.length,
          width_cm: shipDraft.width,
          height_cm: shipDraft.height,
        }),
      ) +
      '</p>' +
      rateCards() +
      '</section><div class="ship-actions"><button id="shipping-back" class="btn outline">‹ Shipping Details</button><button id="shipping-next" class="btn">Additional Details ›</button></div>',
  );
  $('#shipping-back').onclick = ship;
  all('[data-service]').forEach(
    (b) =>
      (b.onclick = () => {
        selected = b.dataset.service;
        service();
      }),
  );
  $('#shipping-next').onclick = additionalShipping;
}
function additionalShipping() {
  shippingShell(
    'Additional Details',
    2,
    '<form id="additional-form"><section class="ship-panel"><h2>Shipment Reference</h2>' +
      shipFloat('reference', 'Reference / Order Number', shipDraft.sender.reference || '') +
      '<p class="muted">Use this reference to find your own shipment after signing in.</p><h2 style="margin-top:30px">Delivery Instructions</h2><label>Instructions for the carrier (optional)<textarea class="delivery-note" name="instructions" maxlength="500">' +
      esc(shipDraft.sender.delivery_instructions || '') +
      '</textarea></label></section><div class="ship-actions"><button type="button" id="additional-back" class="btn outline">‹ Service Selection</button><button class="btn">Shipping Charges ›</button></div></form>',
  );
  $('#additional-back').onclick = service;
  $('#additional-form').onsubmit = (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    shipDraft.sender.reference = d.reference.trim();
    shipDraft.sender.delivery_instructions = d.instructions.trim();
    paymentShipping();
  };
}
function addressText(a) {
  return (
    '<div>' +
    esc(a.name) +
    '</div><div>' +
    esc(a.address) +
    '</div>' +
    (a.address2 ? '<div>' + esc(a.address2) + '</div>' : '') +
    '<div>' +
    esc(a.city) +
    (a.region ? ', ' + esc(a.region) : '') +
    ' ' +
    esc(a.postal_code) +
    '</div><div>' +
    esc(a.country) +
    '</div><div>' +
    esc(a.phone) +
    '</div>'
  );
}
function requireUser() {
  if (session) return true;
  shell(
    pageNames[location.hash.slice(1)] || 'Your shipments, in one place',
    '<section class="card"><h2>Log in to continue</h2><p>Create and manage shipments securely with your Fulfillment account.</p><a class="btn" href="#sign-in" data-login-return>Log in / create account ›</a></section>',
  );
  const resume = location.hash;
  $('#app [data-login-return]')?.addEventListener('click', () => {
    nextAfterLogin = resume;
  });
  return false;
}

function updateAccountHeader() {
  const adminLink = document.getElementById('admin-dashboard-link');
  if (adminLink) adminLink.hidden = !(session && role === 'admin');
  const navLink = document.getElementById('admin-nav-link');
  if (navLink) navLink.hidden = !(session && role === 'admin');
  const user = session?.user;
  const name = displayName(user);
  const button = document.getElementById('account-link');
  button.textContent = user ? name + ' ▾' : 'Register / Sign In';
  button.title = user ? 'Your account: ' + name : 'Register or sign in';
  button.setAttribute('aria-haspopup', user ? 'false' : 'true');
  updateSiteLinks();
}

const authScreenNames = {
  'sign-in': 'Sign In',
  register: 'Create an Account',
  'forgot-password': 'Forgot Password',
  'check-email': 'Check Your Email',
  'reset-password': 'Reset Password',
  'auth-confirmed': 'Email Confirmed',
};
let authEmail = '',
  authTimer = null,
  recoveryReady = false,
  authCallbackIssue = '';
function authFeedback(form, text, kind = 'error') {
  const target = form.querySelector('.auth-feedback');
  if (!target) return;
  target.className = 'auth-feedback ' + kind;
  target.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  target.textContent = text;
  target.hidden = !text;
}
function authError(error) {
  const code = error?.code || '',
    msg = String(error?.message || '');
  if (code === 'invalid_credentials' || /invalid login/i.test(msg))
    return 'The email or password is incorrect. Please check your details and try again.';
  if (code === 'email_not_confirmed')
    return 'Please confirm your email before signing in. Use Resend confirmation below if you need another email.';
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit' || error?.status === 429)
    return 'Too many requests. Please wait before trying again. If you recently requested an email, check your inbox and spam folder.';
  if (/email address not authorized|email_address_not_authorized/i.test(code + ' ' + msg))
    return 'Email delivery is temporarily unavailable for this address. Please contact Fulfillment support or try again later.';
  if (/sending.*email|smtp|unexpected_failure/i.test(code + ' ' + msg))
    return 'We could not send the email. Please try again later or contact Fulfillment support.';
  if (code === 'user_already_exists') return 'If you already have an account, sign in or reset your password.';
  if (code === 'weak_password') return 'Please choose a stronger password with at least 10 characters.';
  if (code === 'same_password') return 'Choose a new password that is different from your current password.';
  if (/expired|otp_expired|flow_state|session_not_found/i.test(code + ' ' + msg))
    return 'This link has expired or has already been used. Request a new reset link.';
  if (/fetch|network|offline/i.test(msg) || !navigator.onLine)
    return 'We could not connect. Check your internet connection, then try again.';
  return 'We could not complete your request. Please try again. If this continues, contact Fulfillment support.';
}
function authInput(name, label, type = 'text', autocomplete = '', hint = '') {
  return (
    '<div class="auth-field"><label for="auth-' +
    name +
    '">' +
    label +
    '</label><div class="' +
    (type === 'password' ? 'password-field' : 'input-field') +
    '"><input id="auth-' +
    name +
    '" name="' +
    name +
    '" type="' +
    type +
    '" autocomplete="' +
    autocomplete +
    '" required ' +
    (type === 'password' ? 'minlength="10" maxlength="128"' : 'maxlength="' + (type === 'email' ? 254 : 80) + '"') +
    (hint ? ' aria-describedby="auth-' + name + '-hint"' : '') +
    '>' +
    (type === 'password'
      ? '<button type="button" class="password-toggle" data-password="' +
        name +
        '" aria-label="Show ' +
        label.toLowerCase() +
        '" aria-pressed="false">Show</button>'
      : '') +
    '</div>' +
    (hint ? '<p class="field-hint" id="auth-' + name + '-hint">' + hint + '</p>' : '') +
    '</div>'
  );
}
function authLayout(page, body) {
  clearInterval(authTimer);
  authTimer = null;
  document.body.classList.add('auth-mode');
  document.title = authScreenNames[page] + ' | Fulfillment';
  app.innerHTML =
    '<section class="auth-page"><div class="auth-layout"><section class="auth-main"><a class="auth-back" href="#home">‹ Back to Fulfillment</a><h1>' +
    authScreenNames[page] +
    '</h1>' +
    body +
    '</section><aside class="auth-aside"><h2>Your deliveries.<br>One account.</h2><p>Manage your shipping details and follow your packages with Fulfillment.</p><ul><li>Create and manage shipments</li><li>Follow recorded tracking updates</li><li>Access your shipping labels</li></ul><div class="auth-help"><h3>Need a hand?</h3><p>Get help with your account or a delivery.</p><a href="#support">Contact Support ›</a></div></aside></div></section>';
  app.querySelectorAll('[data-password]').forEach(
    (b) =>
      (b.onclick = () => {
        const input = app.querySelector('[name="' + b.dataset.password + '"]');
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        b.textContent = show ? 'Hide' : 'Show';
        b.setAttribute('aria-pressed', String(show));
        b.setAttribute(
          'aria-label',
          (show ? 'Hide ' : 'Show ') + (b.dataset.password === 'confirm' ? 'confirm password' : 'password'),
        );
      }),
  );
}
function authMessageSlot() {
  return '<div class="auth-feedback" role="status" aria-live="polite" aria-atomic="true" tabindex="-1" hidden></div>';
}
function validateAuth(form) {
  const inputs = [...form.querySelectorAll('input[required]')];
  let first = null;
  inputs.forEach((input) => {
    const invalid = !input.checkValidity() || (input.type !== 'password' && !input.value.trim());
    input.setAttribute('aria-invalid', String(invalid));
    if (invalid && !first) first = input;
  });
  if (first) {
    authFeedback(
      form,
      first.type === 'email'
        ? 'Enter a valid email address.'
        : first.type === 'password'
          ? 'Enter a password with at least 10 characters.'
          : 'Please complete ' + first.labels[0].textContent.toLowerCase() + '.',
    );
    first.focus();
    return false;
  }
  const pass = form.elements.password,
    confirm = form.elements.confirm;
  if (confirm && pass.value !== confirm.value) {
    confirm.setAttribute('aria-invalid', 'true');
    authFeedback(form, 'Your passwords do not match. Please enter the same password in both fields.');
    confirm.focus();
    return false;
  }
  return true;
}
function authLoading(form, on, label) {
  form.setAttribute('aria-busy', String(on));
  form.querySelectorAll('button').forEach((b) => (b.disabled = on));
  const submit = form.querySelector('[type=submit]');
  if (submit) {
    submit.textContent = on ? 'Please wait…' : label;
  }
}
function authCooldown(form, button, key, label) {
  clearInterval(authTimer);
  const tick = () => {
    if (!form.isConnected) {
      clearInterval(authTimer);
      return;
    }
    let until = 0;
    try {
      until = Number(sessionStorage.getItem(key) || 0);
    } catch {}
    const seconds = Math.max(0, Math.ceil((until - Date.now()) / 1000));
    button.disabled = seconds > 0;
    button.textContent = seconds ? 'Try again in ' + seconds + 's' : label;
  };
  tick();
  authTimer = setInterval(tick, 1000);
}
function markAuthCooldown(key, seconds = 60) {
  try {
    sessionStorage.setItem(key, String(Date.now() + seconds * 1000));
  } catch {}
}
function authReturnUrl() {
  return location.origin + location.pathname;
}
function authScreen(page) {
  if (page === 'sign-in' && session) {
    account();
    return;
  }
  if (page === 'sign-in') {
    authLayout(
      page,
      '<p class="auth-intro">Welcome back. Sign in to manage your shipments.</p><form id="signin-form" novalidate>' +
        authInput('email', 'Email address', 'email', 'email') +
        authInput('password', 'Password', 'password', 'current-password') +
        '<div class="auth-options"><label class="remember"><input name="remember" type="checkbox">Remember me</label><a href="#forgot-password">Forgot password?</a></div><p class="field-hint">Use Remember me only on your own device.</p><button class="btn auth-submit" type="submit">Sign In</button>' +
        authMessageSlot() +
        '<p class="auth-alternative">New to Fulfillment? <a href="#register">Create an account</a></p><a class="auth-resend-link" href="#check-email">Resend confirmation email</a></form>',
    );
    const form = $('#signin-form');
    form.elements.email.value = authEmail;
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (!validateAuth(form)) return;
      authEmail = form.elements.email.value.trim();
      setRememberMode(form.elements.remember.checked);
      authLoading(form, true, 'Sign In');
      authFeedback(form, '');
      try {
        const { data, error } = await db.auth.signInWithPassword({
          email: authEmail,
          password: form.elements.password.value,
        });
        if (error) throw error;
        session = data.session;
        updateAccountHeader();
        await syncAccountType();
        updateAccountHeader();
        if (!form.isConnected) return;
        showSignInResult(form);
      } catch (error) {
        if (form.isConnected) authFeedback(form, authError(error));
      } finally {
        if (form.isConnected) authLoading(form, false, 'Sign In');
      }
    };
    return;
  }
  if (page === 'register') {
    authLayout(
      page,
      '<p class="auth-intro">Create your Fulfillment profile to keep shipping in one place.</p><form id="register-form" novalidate>' +
        authInput('full_name', 'Full name', 'text', 'name') +
        authInput('email', 'Email address', 'email', 'email') +
        authInput(
          'password',
          'Password',
          'password',
          'new-password',
          'Use at least 10 characters. A longer, unique password is best.',
        ) +
        authInput('confirm', 'Confirm password', 'password', 'new-password') +
        '<p class="auth-privacy">Read how we use your information in our <a href="#privacy">Privacy Notice</a>.</p><button class="btn auth-submit" type="submit">Create Account</button>' +
        authMessageSlot() +
        '<p class="auth-alternative">Already registered? <a href="#sign-in">Sign in</a></p></form>',
    );
    const form = $('#register-form');
    form.elements.email.value = authEmail;
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (!validateAuth(form)) return;
      authEmail = form.elements.email.value.trim();
      authLoading(form, true, 'Create Account');
      authFeedback(form, '');
      setRememberMode(false);
      try {
        const { data, error } = await db.auth.signUp({
          email: authEmail,
          password: form.elements.password.value,
          options: { data: { full_name: form.elements.full_name.value.trim() }, emailRedirectTo: authReturnUrl() },
        });
        if (error) throw error;
        if (!form.isConnected) return;
        form.elements.password.value = '';
        form.elements.confirm.value = '';
        if (data.session) {
          session = data.session;
          updateAccountHeader();
          authFeedback(form, 'Your account has been created. You are signed in.', 'success');
          form.querySelector('.auth-alternative').innerHTML = '<a href="#account">Continue to your account ›</a>';
        } else {
          markAuthCooldown('fulfillment.confirmCooldown');
          authFeedback(
            form,
            'Check your email to complete registration. If this address already has an account, sign in or reset your password.',
            'success',
          );
          form.querySelector('.auth-alternative').innerHTML =
            '<a href="#check-email">Check email and resend options ›</a>';
        }
        form.querySelector('[type=submit]').hidden = true;
      } catch (error) {
        if (form.isConnected) authFeedback(form, authError(error));
      } finally {
        if (form.isConnected) authLoading(form, false, 'Create Account');
      }
    };
    return;
  }
  if (page === 'forgot-password' || page === 'check-email') {
    const reset = page === 'forgot-password',
      label = reset ? 'Send Reset Link' : 'Resend Confirmation',
      key = reset ? 'fulfillment.resetCooldown' : 'fulfillment.confirmCooldown';
    authLayout(
      page,
      '<p class="auth-intro">' +
        (reset
          ? 'Enter your account email address. We will send a secure link to choose a new password.'
          : 'Open the confirmation email from Fulfillment and follow the link to verify your address.') +
        '</p><form id="email-form" novalidate>' +
        authInput('email', 'Email address', 'email', 'email') +
        '<button class="btn auth-submit" type="submit">' +
        label +
        '</button>' +
        authMessageSlot() +
        '<div class="auth-email-help"><h2>Haven’t received an email?</h2><p>Check your spam folder and confirm the email address above. You can request another email after the waiting period. Use the newest link.</p></div><p class="auth-alternative"><a href="#sign-in">Back to Sign In</a></p></form>',
    );
    const form = $('#email-form'),
      button = form.querySelector('[type=submit]');
    form.elements.email.value = authEmail;
    authCooldown(form, button, key, label);
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (!validateAuth(form)) return;
      authEmail = form.elements.email.value.trim();
      clearInterval(authTimer);
      authLoading(form, true, label);
      authFeedback(form, '');
      try {
        const { error } = reset
          ? await db.auth.resetPasswordForEmail(authEmail, { redirectTo: authReturnUrl() })
          : await db.auth.resend({
              type: 'signup',
              email: authEmail,
              options: { emailRedirectTo: authReturnUrl() },
            });
        if (error) throw error;
        markAuthCooldown(key);
        if (form.isConnected)
          authFeedback(
            form,
            reset
              ? 'If an account exists for this email, a password reset link has been requested. Check your inbox and spam folder.'
              : 'If this address has an unconfirmed account, a confirmation email has been requested. Check your inbox and spam folder.',
            'success',
          );
      } catch (error) {
        if (error.status === 429 || /rate_limit/.test(error.code || '')) markAuthCooldown(key);
        if (form.isConnected) authFeedback(form, authError(error));
      } finally {
        if (form.isConnected) {
          authLoading(form, false, label);
          authCooldown(form, button, key, label);
        }
      }
    };
    return;
  }
  if (page === 'auth-confirmed') {
    authLayout(
      page,
      '<div class="auth-feedback success" role="status">Your email has been confirmed. ' +
        (session ? 'Your account is ready.' : 'You can now sign in.') +
        '</div><a class="btn auth-submit" href="#' +
        (session ? 'account' : 'sign-in') +
        '">' +
        (session ? 'Go to Your Account' : 'Sign In') +
        '</a>',
    );
    return;
  }
  if (page === 'reset-password') {
    if (!session || authCallbackIssue) {
      authLayout(
        page,
        '<p class="auth-intro">Request a new link to securely reset your password.</p><div class="auth-feedback ' +
          (authCallbackIssue ? 'error' : 'info') +
          '" role="status">' +
          (authCallbackIssue
            ? 'This reset link has expired or is invalid. Please request a new link.'
            : 'Open the password reset link from your email to continue.') +
          '</div><a class="btn auth-submit" href="#forgot-password">Request a New Link</a><p class="auth-alternative"><a href="#sign-in">Back to Sign In</a></p>',
      );
      return;
    }
    authLayout(
      page,
      '<p class="auth-intro">Choose a new, unique password for your Fulfillment account.</p><form id="password-form" novalidate>' +
        authInput('password', 'New password', 'password', 'new-password', 'Use at least 10 characters.') +
        authInput('confirm', 'Confirm new password', 'password', 'new-password') +
        '<button class="btn auth-submit" type="submit">Save New Password</button>' +
        authMessageSlot() +
        '<p class="auth-alternative"><a href="#sign-in">Back to Sign In</a></p></form>',
    );
    const form = $('#password-form');
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (!validateAuth(form)) return;
      authLoading(form, true, 'Save New Password');
      authFeedback(form, '');
      try {
        const { error } = await db.auth.updateUser({ password: form.elements.password.value });
        if (error) throw error;
        recoveryReady = false;
        authCallbackIssue = '';
        if (form.isConnected) {
          form.elements.password.value = '';
          form.elements.confirm.value = '';
          authFeedback(form, 'Your password has been updated successfully.', 'success');
          form.querySelector('[type=submit]').hidden = true;
          form.querySelector('.auth-alternative').innerHTML = '<a href="#account">Continue to Your Account ›</a>';
        }
      } catch (error) {
        if (form.isConnected) authFeedback(form, authError(error));
      } finally {
        if (form.isConnected) authLoading(form, false, 'Save New Password');
      }
    };
    return;
  }
}
function resetPassword() {
  authScreen('reset-password');
}

function support() {
  shell(
    'How can we help you?',
    '<section class="card"><h2>Shipping & tracking support</h2><details open><summary>What does Label Created mean?</summary><p>The sender has created shipment information. Pickup has not yet been recorded. Contact your sender to arrange handover.</p></details><details><summary>How is billable weight calculated?</summary><p>The higher of actual weight and length × width × height ÷ 5000 (cm/kg), rounded up to the next half kilogram. Service rates are set by Fulfillment.</p></details><details><summary>Can I track a UPS package here?</summary><p>This site tracks Fulfillment shipments beginning with F. For a UPS shipment, use the UPS website.</p></details><details><summary>Can I cancel my shipment?</summary><p>You can cancel from My shipments while it is awaiting pickup. After pickup, contact the carrier.</p></details><details><summary>How do updates work?</summary><p>Authorized operators record physical pickup, transit and delivery events. Tracking receives live update notifications and checks for new records every 10 seconds as a fallback.</p></details><details><summary>How do I pay or arrange pickup?</summary><p>Contact Fulfillment to confirm coverage, payment and handover arrangements. Online card payment and automatic pickup dispatch are not currently available.</p></details><p><a class="btn" href="mailto:cityoftrader@gmail.com">Contact Fulfillment ›</a></p></section>',
  );
}
function privacy() {
  shell(
    'Privacy',
    '<section class="card"><p>Fulfillment stores account details, sender and recipient information, package measurements and shipment events to operate the shipping service. Signed-in customers can access their own shipments; authorized carrier operators can access operational records.</p><p>Public tracking shows status, event time, facility/city and public notes. It does not show sender or recipient addresses or phone numbers. Treat your tracking number as private when sharing it.</p><p>Supabase provides authentication and database hosting. This website uses browser storage to keep you signed in and save your recent tracking numbers and watchlist on this device. Contact cityoftrader@gmail.com for account and data requests.</p></section>',
  );
}
const usStates =
  'AL:Alabama|AK:Alaska|AZ:Arizona|AR:Arkansas|CA:California|CO:Colorado|CT:Connecticut|DE:Delaware|DC:District of Columbia|FL:Florida|GA:Georgia|HI:Hawaii|ID:Idaho|IL:Illinois|IN:Indiana|IA:Iowa|KS:Kansas|KY:Kentucky|LA:Louisiana|ME:Maine|MD:Maryland|MA:Massachusetts|MI:Michigan|MN:Minnesota|MS:Mississippi|MO:Missouri|MT:Montana|NE:Nebraska|NV:Nevada|NH:New Hampshire|NJ:New Jersey|NM:New Mexico|NY:New York|NC:North Carolina|ND:North Dakota|OH:Ohio|OK:Oklahoma|OR:Oregon|PA:Pennsylvania|RI:Rhode Island|SC:South Carolina|SD:South Dakota|TN:Tennessee|TX:Texas|UT:Utah|VT:Vermont|VA:Virginia|WA:Washington|WV:West Virginia|WI:Wisconsin|WY:Wyoming'
    .split('|')
    .map((x) => x.split(':'));
const eventTransitions = {
  label_created: ['picked_up', 'cancelled'],
  picked_up: ['in_transit', 'exception', 'returned'],
  in_transit: ['in_transit', 'out_for_delivery', 'exception', 'returned'],
  out_for_delivery: ['delivered', 'exception'],
  exception: ['in_transit', 'out_for_delivery', 'returned'],
};
function testBadge(s) {
  return s.is_test ? '<span class="test-badge">Private trial</span>' : '';
}
function shipmentCharge(s) {
  return s.is_test
    ? 'Test shipment · no charge'
    : s.price == null
      ? 'Shipping charge awaiting confirmation'
      : money(s.price, s.currency);
}
function cityLabel(a) {
  return [a?.city, a?.state || a?.region].filter(Boolean).join(', ');
}
function localDateTime(d = new Date()) {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function shippingAddress(prefix, title, data = {}) {
  const field = (key, label, type = 'text', required = false, extra = '') =>
    shipFloat(prefix + key, label, data[key] || '', type, required, extra);
  return (
    '<section class="ship-panel"><h2>' +
    title +
    '</h2><div class="ship-address-grid"><div class="domestic-country full"><span>Country</span><strong>United States</strong><input type="hidden" name="' +
    prefix +
    'country" value="United States"></div>' +
    field('name', 'Full Name or Company Name', 'text', true) +
    field('contact_name', 'Contact Name') +
    field('email', 'Email', 'email', prefix === 'from_') +
    field('phone', 'Phone', 'tel', true, 'autocomplete="tel"') +
    '<div class="full">' +
    field(
      'address',
      'Street Address',
      'text',
      true,
      'autocomplete="' + (prefix === 'from_' ? 'shipping' : 'billing') + ' address-line1"',
    ) +
    '</div><div class="full">' +
    field('address2', 'Apartment, suite, unit (optional)') +
    '</div>' +
    field('city', 'City', 'text', true) +
    '<label class="ship-state"><span>State*</span><select name="' +
    prefix +
    'region" required aria-label="' +
    title +
    ' state"><option value="">Select state</option>' +
    usStates
      .map(
        ([code, name]) =>
          '<option value="' + code + '" ' + (data.region === code ? 'selected' : '') + '>' + name + '</option>',
      )
      .join('') +
    '</select><div class="field-error" id="error-' +
    prefix +
    'region"></div></label>' +
    field(
      'postal_code',
      'ZIP Code',
      'text',
      true,
      'pattern="[0-9]{5}(-[0-9]{4})?" inputmode="numeric" autocomplete="postal-code"',
    ) +
    (prefix === 'to_'
      ? '<label class="ship-check"><input type="checkbox" name="to_residential" ' +
        (data.residential ? 'checked' : '') +
        '>Residential address</label>'
      : '') +
    '</div></section>'
  );
}
function rateCards(choose = true) {
  return quotes
    .map(
      (q) =>
        '<div class="rate ' +
        (selected === q.service_code ? 'selected' : '') +
        '"><div><h3>Fulfillment ' +
        esc(status(q.service_code)) +
        '</h3><p class="muted">' +
        Number((q.billable_weight_kg / (shippingUnit === 'imperial' ? 0.45359237 : 1)).toFixed(2)) +
        (shippingUnit === 'imperial' ? ' lb' : ' kg') +
        ' billable weight</p><small>US domestic service. Pickup and delivery timing confirmed by the carrier.</small></div><div><strong>' +
        (q.amount == null ? 'Quote pending' : money(q.amount, q.currency)) +
        '</strong>' +
        (choose
          ? '<p><button type="button" class="btn outline" data-service="' +
            q.service_code +
            '" aria-pressed="' +
            (selected === q.service_code) +
            '">' +
            (selected === q.service_code ? 'Selected' : 'Select') +
            '</button></p>'
          : '') +
        '</div></div>',
    )
    .join('');
}
function paymentShipping() {
  const q = quotes.find((q) => q.service_code === selected);
  shippingShell(
    'Shipping Charges',
    3,
    '<section class="ship-panel"><h2>Fulfillment ' +
      esc(status(selected)) +
      '</h2><p class="charge-total">' +
      (shipDraft.is_test
        ? 'Test shipment — no charge'
        : q.amount == null
          ? 'Shipping charge awaiting confirmation'
          : money(q.amount, q.currency)) +
      '</p><p>No payment is collected on this website. Creating a tracking number does not confirm a pickup or a delivery date.</p>' +
      (!shipDraft.is_test && q.amount == null
        ? '<p>Contact Fulfillment to confirm the shipping charge and handover arrangements.</p>'
        : '') +
      '<label class="ship-check"><input type="checkbox" id="payment-ack" ' +
      (shipDraft.sender.payment_ack ? 'checked' : '') +
      '>' +
      (shipDraft.is_test
        ? 'I understand this creates a private test shipment only.'
        : 'I understand that payment and pickup must be arranged with Fulfillment.') +
      '</label></section><div class="ship-actions"><button id="payment-back" class="btn outline">‹ Additional Details</button><button id="payment-next" class="btn">Review Shipment ›</button></div>',
  );
  $('#payment-back').onclick = additionalShipping;
  $('#payment-next').onclick = () => {
    if (!$('#payment-ack').checked) {
      message('Confirm the shipping charge and pickup information before continuing.');
      return;
    }
    shipDraft.sender.payment_ack = true;
    review();
  };
}
function review() {
  const q = quotes.find((q) => q.service_code === selected);
  shippingShell(
    'Review Your Shipment',
    4,
    '<section class="ship-panel">' +
      testBadge(shipDraft) +
      '<div class="grid"><div><h2>Ship From</h2>' +
      addressText(shipDraft.sender) +
      '</div><div><h2>Ship To</h2>' +
      addressText(shipDraft.recipient) +
      '</div></div><hr><h2>Package & Service</h2><p>' +
      esc(status(selected)) +
      ' · ' +
      esc(compactMeasure(shipDraft)) +
      '</p><p>Reference: ' +
      esc(shipDraft.sender.reference || 'None') +
      '</p><p>' +
      shipmentCharge({ is_test: shipDraft.is_test, price: q.amount, currency: q.currency }) +
      '</p>' +
      (shipDraft.is_test
        ? '<p>This creates a test record only. Do not use the label to ship a real parcel.</p>'
        : !q.booking_enabled
          ? '<div class="notice">Live booking is awaiting carrier pricing approval. Your details are kept while you navigate this page.</div>'
          : '<p>Your tracking number is generated after you confirm. Pickup must be arranged with the carrier.</p>') +
      (!session
        ? '<div class="notice">Sign in to create your shipment. <a href="#sign-in">Sign In</a> · <a href="#register">Register</a><p>After signing in, choose Resume shipment in Your Account.</p></div>'
        : '') +
      '</section><div class="ship-actions"><button id="back" class="btn outline">‹ Shipping Charges</button><button id="confirm" class="btn" ' +
      (!session || (!q.booking_enabled && !shipDraft.is_test) ? 'disabled' : '') +
      '>Create ' +
      (shipDraft.is_test ? 'Test ' : '') +
      'Shipment ›</button></div>',
  );
  $('#back').onclick = paymentShipping;
  $('#confirm').onclick = async (e) => {
    const button = e.target;
    button.disabled = true;
    button.textContent = 'Creating shipment…';
    try {
      const s = await rpc('book', {
        p_sender: shipDraft.sender,
        p_recipient: shipDraft.recipient,
        p_weight: shipDraft.weight,
        p_length: shipDraft.length,
        p_width: shipDraft.width,
        p_height: shipDraft.height,
        p_service: selected,
        p_idempotency_key: requestId,
        p_test: false,
      });
      rows = [s, ...rows];
      resetCustomerDraft();
      location.hash = 'shipment/' + s.id;
    } catch (err) {
      message(err.message);
      button.disabled = false;
      button.textContent = 'Retry Create Shipment';
    }
  };
}

const US_TIME_ZONE = 'America/New_York';
function easternInput(d = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: US_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute;
}
function easternInstant(value) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw Error('Enter a valid Eastern Time date and time.');
  const base = Date.parse(value + 'Z');
  const matches = [4, 5].map((h) => new Date(base + h * 3600000)).filter((d) => easternInput(d) === value);
  if (matches.length !== 1)
    throw Error(
      'This time falls in a daylight-saving clock change. Use the current time or a different unambiguous Eastern Time.',
    );
  return matches[0].toISOString();
}
let adminDemo = null,
  workflowNotice = '';
function workflowSteps(current) {
  const steps = ['label_created', 'picked_up', 'in_transit', 'out_for_delivery', 'delivered'];
  const at = steps.indexOf(current);
  return (
    '<ol class="admin-steps" aria-label="Delivery progress">' +
    steps
      .map(
        (k, i) =>
          '<li class="' +
          (i <= at ? 'done' : '') +
          '" ' +
          (i === at ? 'aria-current="step"' : '') +
          '><span>' +
          (i < at || current === 'delivered' ? '✓' : i + 1) +
          '</span>' +
          esc(status(k)) +
          '</li>',
      )
      .join('') +
    '</ol>'
  );
}

function activityTimeline(events) {
  return (
    '<ol class="activity-chain">' +
    events
      .slice()
      .reverse()
      .map(
        (e, i) =>
          '<li class="' +
          (i === 0 ? 'latest' : '') +
          '"><span class="activity-dot" aria-hidden="true"></span><div class="activity-row"><strong>' +
          esc(status(e.status)) +
          '</strong><span>' +
          esc(e.location) +
          '</span></div><time>' +
          esc(date(e.occurred_at)) +
          '</time><p>' +
          esc(e.note || e.public_note || '') +
          '</p>' +
          (e.delivery_method ? '<small>Delivery method: ' + esc(e.delivery_method) + '</small>' : '') +
          '</li>',
      )
      .join('') +
    '</ol>'
  );
}
async function practiceScan(id, version, demo = true) {
  if (!demo) return;
  if (!requireUser()) return;
  if (role !== 'admin') {
    shell('Admin Dashboard', '<p>Administrator access required.</p>');
    return;
  }
  try {
    let s;
    if (demo) {
      if (!adminDemo || adminDemo.source !== id) {
        const source = await rpc('shipment', { p_id: id });
        adminDemo = {
          ...source,
          source: id,
          is_test: true,
          status: 'label_created',
          history: [
            {
              status: 'label_created',
              location: cityLabel(source.sender),
              occurred_at: new Date().toISOString(),
              note: '[DEMO] Shipment information received.',
            },
          ],
          demoPhoto: null,
        };
      }
      s = adminDemo;
    } else s = await rpc('shipment', { p_id: id });
    if (version !== routeVersion) return;
    const options = [...(eventTransitions[s.status] || [])];
    if (s.status === 'in_transit') {
      options.splice(options.indexOf('out_for_delivery'), 1);
      options.unshift('out_for_delivery');
    }
    const terminal = options.length === 0;
    const next = options[0];
    shell(
      demo ? 'Practice Delivery Workflow' : 'Update Shipment Status',
      (workflowNotice ? '<div class="workflow-success" role="status">' + esc(workflowNotice) + '</div>' : '') +
        '<div class="actions"><a href="#operations">← Admin Dashboard</a><a href="#track/' +
        s.tracking_number +
        '">Customer Tracking ↗</a></div>' +
        (demo
          ? '<div class="notice"><strong>PRIVATE DEMONSTRATION</strong><p>Practice only. No customer status or real delivery record is changed. Reloading resets this demonstration.</p></div>'
          : '') +
        '<section class="ship-panel"><p class="mono">' +
        esc(s.tracking_number) +
        '</p><h2>' +
        esc(status(s.status)) +
        '</h2><p><b>Origin:</b> ' +
        esc(cityLabel(s.sender)) +
        ' → <b>Destination:</b> ' +
        esc(cityLabel(s.recipient)) +
        '</p><dl class="ops-position"><div><dt>Current location</dt><dd>' +
        esc(s.history.at(-1)?.location || cityLabel(s.sender)) +
        '</dd></div><div><dt>Last update</dt><dd>' +
        esc(date(s.history.at(-1)?.occurred_at || s.created_at)) +
        '</dd></div></dl><p class="field-hint">US Eastern Time (EST / EDT)</p>' +
        workflowSteps(s.status) +
        (terminal
          ? '<h3>Delivery workflow complete</h3><p>' +
            (demo
              ? 'Demonstration completed. The real shipment is unchanged.'
              : 'The recorded shipment history is available to the customer.') +
            '</p>'
          : '<h3>Next step: ' +
            esc(status(next)) +
            '</h3><form id="scan-form"><div class="fields"><label>Update status<select name="status" required>' +
            options.map((o) => '<option value="' + o + '">' + esc(status(o)) + '</option>').join('') +
            '</select></label><label>Actual facility / city and state<input name="location" maxlength="120" minlength="2" required placeholder="e.g. Georgetown, IN"></label></div><label class="ship-check"><input type="checkbox" name="time_now" checked>Record the current time (US Eastern)</label><label id="scan-time-wrap" hidden>Event time — US Eastern (EST / EDT)<input type="datetime-local" name="occurred_at" value="' +
            easternInput() +
            '"></label><label>Customer-visible update<textarea name="note" minlength="3" maxlength="500" rows="3" required placeholder="Describe what actually happened. Do not include personal contact details."></textarea></label><div id="delivery-method-wrap" hidden><label>How was it delivered?<select name="delivery_method"><option value="">Select delivery method</option>' +
            ['Handed to recipient', 'Left in a safe place', 'Reception or mailroom', 'Collected at facility']
              .map((x) => '<option>' + x + '</option>')
              .join('') +
            '</select></label><label>Delivery photo — optional<input type="file" name="photo" accept="image/jpeg,image/png,image/webp"></label><p class="field-hint">You can complete delivery without a photo, or add one later.</p><div id="selected-proof" class="selected-proof" hidden><img alt="Selected delivery photo preview"><button type="button" class="plain" id="remove-proof">Remove photo</button></div><p class="field-hint">JPG, PNG or WebP · Maximum 5 MB · Visible only to the admin and shipment owner.</p></div><label class="ship-check"><input name="accurate" type="checkbox" required>' +
            (demo
              ? 'I understand this is a private demonstration.'
              : 'I confirm this physical event occurred and these details are accurate.') +
            '</label><button class="btn" type="submit">Save ' +
            esc(status(next)) +
            ' & Continue</button><div class="auth-feedback" hidden role="status"></div></form>') +
        '</section><section class="ship-panel activity-panel"><div class="activity-heading"><h2>Activity History</h2><span>' +
        s.history.length +
        ' events</span></div>' +
        activityTimeline(s.history) +
        '' +
        (s.history.length ? '' : '<p>No demonstration updates yet.</p>') +
        '</section>' +
        (s.status === 'delivered'
          ? '<section class="ship-panel"><h2>Delivery Photos</h2><div id="proof-gallery" class="proof-gallery"></div>' +
            (!demo
              ? '<form id="proof-upload"><label>Add a delivery photo<input type="file" name="photo" required accept="image/jpeg,image/png,image/webp"></label><p>Maximum 5 MB. Visible only to the admin and shipment owner.</p><button class="btn">Upload Photo</button><div class="auth-feedback" hidden role="status"></div></form>'
              : '') +
            '</section>'
          : '') +
        (!demo
          ? '<p><a href="#admin-demo/' +
            id +
            '">Practice this workflow privately (does not change this shipment)</a></p>'
          : '<button class="btn outline" id="demo-reset">Restart demonstration</button>'),
    );
    workflowNotice = '';
    const panels = app.querySelectorAll('.ship-panel');
    if (panels.length >= 2) {
      const layout = document.createElement('div');
      layout.className = 'ops-workspace';
      panels[0].before(layout);
      layout.append(panels[0], panels[1]);
    }
    if (demo)
      $('#demo-reset').onclick = () => {
        if (adminDemo?.demoPhoto) URL.revokeObjectURL(adminDemo.demoPhoto);
        adminDemo = null;
        practiceScan(id, version, true);
      };
    if (s.status === 'delivered') {
      const gallery = $('#proof-gallery');
      if (demo) {
        if (s.demoPhoto) {
          const img = document.createElement('img');
          img.src = s.demoPhoto;
          img.alt = 'Demonstration photo — not proof of delivery';
          gallery.append(img);
        } else gallery.textContent = 'No demonstration photo selected.';
      } else {
        proofGallery(id, gallery);
        const pf = $('#proof-upload');
        let uploaded = null;
        pf.elements.photo.onchange = () => (uploaded = null);
        pf.onsubmit = async (e) => {
          e.preventDefault();
          busy(pf, true);
          try {
            uploaded = uploaded || (await uploadProof(id, pf.elements.photo.files[0]));
            await rpc('attach_delivery_photo', { p_id: id, p_path: uploaded });
            await practiceScan(id, version);
          } catch (err) {
            authFeedback(pf, err.message);
            busy(pf, false);
          }
        };
      }
    }
    if (terminal) return;
    const f = $('#scan-form'),
      key = crypto.randomUUID();
    let path = null,
      eventSaved = false;
    let selectedPreview = null;
    f.elements.photo.onchange = () => {
      path = null;
      if (selectedPreview) URL.revokeObjectURL(selectedPreview);
      const file = f.elements.photo.files[0],
        box = $('#selected-proof');
      box.hidden = !file;
      if (file) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5242880) {
          f.elements.photo.value = '';
          box.hidden = true;
          authFeedback(f, 'Choose a JPG, PNG or WebP photo up to 5 MB.');
          return;
        }
        selectedPreview = URL.createObjectURL(file);
        box.querySelector('img').src = selectedPreview;
      }
    };
    $('#remove-proof').onclick = () => {
      f.elements.photo.value = '';
      path = null;
      if (selectedPreview) URL.revokeObjectURL(selectedPreview);
      $('#selected-proof').hidden = true;
    };
    f.elements.status.onchange = () => {
      const delivery = f.elements.status.value === 'delivered';
      $('#delivery-method-wrap').hidden = !delivery;
      f.elements.delivery_method.required = delivery;
      f.querySelector('button[type=submit]').textContent =
        'Save ' + status(f.elements.status.value) + ' & Continue';
    };
    f.elements.status.onchange();
    f.elements.time_now.onchange = () => {
      $('#scan-time-wrap').hidden = f.elements.time_now.checked;
      f.elements.occurred_at.required = !f.elements.time_now.checked;
    };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const button = f.querySelector('button[type=submit]');
      button.disabled = true;
      const originalLabel = button.textContent;
      button.textContent = 'Saving update…';
      f.setAttribute('aria-busy', 'true');
      try {
        const st = f.elements.status.value,
          when = f.elements.time_now.checked
            ? new Date().toISOString()
            : easternInstant(f.elements.occurred_at.value),
          file = st === 'delivered' ? f.elements.photo.files[0] : null;
        if (file && (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5242880))
          throw Error('Choose a JPG, PNG or WebP photo up to 5 MB.');
        if (demo) {
          adminDemo.status = st;
          adminDemo.history.push({
            status: st,
            location: f.elements.location.value.trim(),
            note: '[DEMO] ' + f.elements.note.value.trim(),
            occurred_at: when,
            delivery_method: st === 'delivered' ? f.elements.delivery_method.value : null,
          });
          if (file) adminDemo.demoPhoto = URL.createObjectURL(file);
        } else {
          if (file && !path) path = await uploadProof(id, file);
          if (!eventSaved) {
            await rpc('event', {
              p_shipment: id,
              p_status: st,
              p_location: f.elements.location.value.trim(),
              p_note: f.elements.note.value.trim(),
              p_request_id: key,
              p_expected_status: s.status,
              p_occurred_at: when,
              p_delivery_method: st === 'delivered' ? f.elements.delivery_method.value : null,
            });
            eventSaved = true;
          }
          if (path) await rpc('attach_delivery_photo', { p_id: id, p_path: path });
        }
        workflowNotice =
          status(st) +
          ' saved. ' +
          (st === 'delivered' ? 'Delivery workflow complete.' : 'The next step is ready below.');
        if (selectedPreview) URL.revokeObjectURL(selectedPreview);
        await practiceScan(id, version, demo);
        const top = document.querySelector('.workflow-success');
        top?.scrollIntoView({
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
          block: 'start',
        });
      } catch (err) {
        authFeedback(f, (eventSaved ? 'Status saved, but photo attachment needs retry. ' : '') + err.message);
        button.disabled = false;
        button.textContent = eventSaved ? 'Retry photo attachment' : originalLabel;
        f.removeAttribute('aria-busy');
        if (eventSaved)
          Array.from(f.elements).forEach((el) => {
            if (el !== button) el.disabled = true;
          });
      }
    };
  } catch (e) {
    shell('Admin Dashboard', '<a href="#operations">Back to shipments</a>');
    message(e.message);
  }
}

async function ebayIntegration(version, selectedTracking = '') {
  if (!requireUser()) return;
  if (role !== 'admin') {
    shell('eBay Connection', '<p>Administrator access is required.</p>');
    return;
  }
  const active = () => version === routeVersion && role === 'admin';
  const validTracking = (s) => /^F[0-9A-F]{20}$/.test(s);
  const validOrder = (s) => /^\d{2}-\d{5}-\d{5}$/.test(s);
  const et = (value, short = false) =>
    value
      ? new Date(value).toLocaleString('en-US', {
          timeZone: 'America/New_York',
          timeZoneName: 'short',
          ...(short ? {} : { year: 'numeric', month: 'short', day: 'numeric' }),
          hour: 'numeric',
          minute: '2-digit',
          second: '2-digit',
        })
      : 'Unverified';
  const day = (v) =>
    v
      ? new Date(v + 'T12:00:00Z').toLocaleDateString('en-US', {
          timeZone: 'America/New_York',
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        })
      : 'Unverified';
  const sellerLink = (id) =>
    validOrder(id)
      ? '<a class="btn outline" href="https://www.ebay.com/mesh/ord/details?mode=SH&amp;orderid=' +
        esc(id) +
        '" rel="noopener noreferrer" target="_blank">Open order on eBay <span aria-hidden="true">↗</span></a>'
      : '';
  shell(
    'eBay tracking',
    `<div class="ew">
 <style>
 .ew{font-size:16px;line-height:1.45;color:var(--ink);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
 .ew .ew-tools,.ew .ew-line{display:flex;align-items:center;justify-content:space-between;gap:10px 22px;flex-wrap:wrap}
 .ew .ew-tools{margin:0 0 18px}.ew .ew-line{align-items:baseline}
 .ew h2,.ew h3,.ew p{margin:0}.ew h2{font-size:22px;letter-spacing:-.3px}.ew h3{font-size:18px;font-weight:600}
 .ew p{max-width:76ch}.ew .ew-small{font-size:14px;color:#545554;line-height:1.55}.ew .ew-warning{color:#844800;font-weight:500}
 .ew .ew-link{color:var(--blue);background:transparent;font-size:15px;font-weight:600;padding:5px 0;text-align:left}
 .ew .ew-link:hover{text-decoration:underline}.ew :focus-visible{outline:3px solid var(--blue);outline-offset:3px}
 .ew .ew-board{background:white;border-top:4px solid var(--blue);margin-bottom:20px}
 .ew .ew-board>section,.ew .ew-board>details{padding:22px 28px;border-bottom:1px solid var(--line)}
 .ew .ew-row{display:grid;grid-template-columns:minmax(145px,1fr) minmax(190px,1.3fr) minmax(115px,.8fr) minmax(150px,1fr);gap:6px 16px;text-align:left;width:100%;align-items:center;font-size:15px;padding:13px 14px;background:#fff;color:inherit;border-bottom:1px solid var(--line)}
 .ew .ew-row[aria-pressed=true]{box-shadow:inset 4px 0 var(--gold);background:#f4f7f9}
 .ew .ew-row:hover strong{text-decoration:underline}.ew .ew-row strong{color:var(--blue)}.ew .ew-head{background:#f7f7f6;color:#595754;font-weight:500;font-size:14px;margin-top:16px}
 .ew .ew-columns{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:24px 38px;margin:18px 0}
 .ew .ew-columns>section+section{border-left:1px solid var(--line);padding-left:34px}
 .ew .ew-state{font-size:26px;line-height:1.25;font-weight:500;margin:5px 0 1px}.ew .ew-warn{margin:14px 0 4px;border-left:3px solid #c78017;padding:8px 12px;background:#fff9ec;color:#663d09;font-size:14px}
 .ew .ew-log{list-style:none;padding:0;margin:18px 0 16px}.ew .ew-log li{position:relative;margin:0 0 0 6px;padding:0 0 14px 19px;border-left:2px solid var(--line);line-height:1.4}
 .ew .ew-log li:last-child{padding-bottom:0;border-color:transparent}.ew .ew-log li:before{content:"";width:12px;height:12px;border-radius:50%;border:2px solid #8c8981;background:white;position:absolute;left:-7px;top:5px;box-sizing:border-box}
 .ew .ew-log li.ew-local:before{background:var(--blue);border-color:var(--blue)}.ew .ew-log li.ew-done:before{background:var(--green);border-color:var(--green)}
 .ew .ew-log b{font-weight:600}.ew .ew-log time,.ew .ew-log small{font-size:14px;color:#525558;display:block}
 .ew .ew-links{display:flex;gap:12px 24px;align-items:center;flex-wrap:wrap;margin-top:16px}
 .ew summary{cursor:pointer;font-weight:600;color:var(--blue)}
 .ew .ew-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 20px;margin:16px 0}
 .ew label{margin:0;display:block}.ew input{min-width:0;width:100%;margin-top:5px}.ew .btn{font-size:15px;min-height:42px;max-width:100%;padding:10px 20px;white-space:normal}
 .ew [hidden]{display:none!important}.ew .ew-gap{margin-top:12px}
 @media(max-width:850px){.ew .ew-board>section,.ew .ew-board>details{padding:18px}.ew .ew-columns,.ew .ew-fields{grid-template-columns:1fr}.ew .ew-columns>section+section{border-left:0;border-top:1px solid var(--line);padding:18px 0 0}.ew .ew-row{grid-template-columns:1fr 1fr}.ew .ew-row:not(.ew-head) span:nth-child(3):before{content:'Fulfillment · '}.ew .ew-row:not(.ew-head) span:nth-child(4):before{content:'eBay · '}.ew .ew-head{display:none}.ew #ew-list{margin-top:12px}}
 @media(max-width:530px){.ew .ew-row{grid-template-columns:minmax(0,1fr);font-size:14px}.ew .ew-board>section,.ew .ew-board>details{padding:15px}.ew .ew-state{font-size:23px}.ew .ew-links .btn{width:100%}.ew .ew-line{gap:4px 12px}}
 </style>
 <div class="ew-tools"><a href="#operations">← Admin Dashboard</a><button class="ew-link" id="ew-refresh" type="button">Refresh Fulfillment</button></div>
 <div class="ew-board">
 <section><div class="ew-line"><h2>Order references</h2><span id="ew-sync" class="ew-small" role="status">Loading shipments…</span></div>
 <p class="ew-small">Enter the eBay order number as the shipment reference to list a parcel here.</p>
 <div id="ew-list"></div><div class="ew-links" id="ew-pages" hidden><button class="ew-link" id="ew-prev">Previous</button><button class="ew-link" id="ew-next">Next</button></div></section>
 <section id="ew-details" hidden><div id="ew-summary"></div><p role="status" class="ew-small ew-gap" id="ew-progress"></p></section>
 <details id="ew-find"><summary>Look up another shipment</summary>
 <form id="ebay-form"><div class="ew-fields">
 <label>Fulfillment tracking number<input name="tracking" required pattern="[Ff][0-9A-Fa-f]{20}" maxlength="21" autocomplete="off"></label>
 <label>eBay order number<input name="order" required pattern="[0-9]{2}-[0-9]{5}-[0-9]{5}" placeholder="00-00000-00000" autocomplete="off"></label>
 </div><div class="ew-links"><button class="btn" id="ebay-audit" type="submit">View shipment</button><button type="button" class="ew-link" hidden id="ebay-preview">Preview seller upload</button></div><div id="ebay-result" role="status"></div></form></details>
 <details><summary>Connection details</summary><p class="ew-gap" id="ebay-ready" role="status">Checking…</p><p class="ew-small">Fulfillment refreshes while this page is open. The eBay section shows a dated Seller Hub check. To see the latest scans, open the order and choose Track package.</p>
 <div class="ew-links"><button class="ew-link" id="ebay-refresh" type="button">Check connection</button><button class="ew-link" id="ew-carriers" type="button">Check eBay US carrier list</button></div>
 <p class="ew-small" id="ew-carrier-result" role="status">The US list shows carrier names. A listing alone cannot verify scans.</p></details>
 </div></div>`,
  );
  const f = $('#ebay-form'),
    result = $('#ebay-result'),
    details = $('#ew-details'),
    summary = $('#ew-summary'),
    progress = $('#ew-progress');
  let ready = null,
    selected = null,
    run = 0,
    offset = 0,
    listing = false,
    signature = '',
    first = true,
    watchBusy = false,
    retry = false,
    channelCode = '',
    lastDetail = 0,
    detailSignature = '',
    watchRows = [],
    inPreview = false;
  const labels = {
    SELLER_AUTHORIZATION_NOT_CONFIGURED: 'No seller account connected.',
    EXISTING_TRACKING_REQUIRES_REVIEW: 'Tracking already exists. Check the eBay order before making any changes.',
    RECIPIENT_MISMATCH: 'Check the recipient and address on both records.',
    SUBMISSION_ALREADY_CLAIMED: 'This order already has a submission. Check the existing record.',
    EBAY_HTTP_429: 'eBay requested a pause. Try later.',
    ADMIN_REQUIRED: 'Sign in as an administrator.',
    SIGN_IN_REQUIRED: 'Sign in to continue.',
    DATABASE_REQUEST_FAILED: 'The shipment records could not be read. Refresh Fulfillment to try again.',
  };
  labels.ORDER_REFERENCE_MISMATCH = 'The shipment has a different eBay reference. Verify the order number.';
  async function call(body) {
    const { data, error } = await db.functions.invoke('ebay-seller', { body });
    if (error) {
      let code = '';
      try {
        code = (await error.context.json()).error;
      } catch {}
      throw new Error(labels[code] || 'Unable to complete the check. Refresh and try again.');
    }
    return data;
  }
  async function readiness() {
    try {
      const r = await call({ action: 'readiness' });
      if (!active()) return;
      ready = r;
      $('#ebay-ready').textContent =
        (r.applicationConfigured
          ? 'Developer keys are configured. '
          : 'Developer keys are not set on this server. ') +
        (r.sellerCredentialsConfigured ? 'Seller credentials are configured. ' : 'No seller account connected. ') +
        (r.deliveryEventIntegration === 'not_connected'
          ? 'Carrier event feed to eBay is not connected.'
          : 'Check carrier feed status.');
      $('#ebay-preview').hidden = !r.sellerCredentialsConfigured || r.readOnly;
    } catch (e) {
      if (active()) {
        $('#ebay-ready').textContent = e.message;
        $('#ebay-preview').hidden = true;
      }
    }
  }
  $('#ew-carriers').onclick = async () => {
    const b = $('#ew-carriers'),
      out = $('#ew-carrier-result');
    if (b.disabled) return;
    b.disabled = true;
    out.textContent = 'Checking the US carrier directory…';
    try {
      const r = await call({ action: 'carrierMetadata' });
      if (!active()) return;
      if (r.state === 'checked') {
        out.textContent =
          (r.listed ? 'Fulfillment appeared in the US list.' : 'No exact Fulfillment match in the US list.') +
          ' ' +
          r.count +
          ' carriers checked ' +
          et(r.checkedAt) +
          '. Carrier scans require separate verification.';
      } else if (r.state === 'not_configured')
        out.textContent =
          'The server needs eBay application credentials to read the carrier list. No order was sent.';
      else if (r.state === 'retry_later')
        out.textContent = 'eBay asked us to pause. Try after ' + et(r.retryAt) + '.';
      else out.textContent = 'Carrier list unavailable. Check the application credentials and retry later.';
    } catch (e) {
      if (active()) out.textContent = e.message;
    } finally {
      if (active()) b.disabled = false;
    }
  };
  function scanReview(r, v) {
    const notes = [];
    if (r?.checksWithoutScans > 1 && Number.isFinite(r.comparisonSpanMs)) {
      const mins = Math.floor(r.comparisonSpanMs / 60000);
      const span =
        mins < 1 ? 'less than a minute' : (mins >= 60 ? Math.floor(mins / 60) + 'h ' : '') + (mins % 60) + 'm';
      notes.push(r.checksWithoutScans + ' Seller Hub checks over ' + span + ' showed no carrier scans.');
    } else if (v?.has_updates === false) notes.push('No carrier scans were visible at the last check.');
    if (r?.localChangedSinceCheck) notes.push('Fulfillment has new activity since that check.');
    else if (v && r?.checkNeeded) notes.push('This check is over a day old. Review Track package on eBay.');
    const hints = {
      today: 'The earliest handling date shown is today.',
      tomorrow: 'The earliest handling date shown is tomorrow.',
      review_handling: 'The earlier handling date has passed. Check the seller report.',
    };
    if (hints[r?.reminder]) notes.push(hints[r.reminder]);
    return notes.length ? '<p class="ew-warn">' + esc(notes.join(' ')) + '</p>' : '';
  }
  const range = (a, b) => (a && b ? esc(day(a)) + ' – ' + esc(day(b)) : 'Unverified');
  function render(a, parcel) {
    const v = a.lastEbayObservation,
      p = a.publication,
      id = parcel.order_id;
    const gap = a.pickupToDeliverySeconds;
    const carrierPublished = p?.state === 'published';
    const feedStatus = carrierPublished
      ? esc(p.verifiedEvents) + ' of ' + esc(p.expectedEvents) + ' events match the carrier API.'
      : 'Carrier API ' +
        (p?.state === 'different'
          ? 'differs from the saved records. Check again.'
          : 'could not be verified. Refresh to retry.');
    const scanItems = [
      ['Shipped to buyer', v?.shipped_step],
      ['Out for delivery', v?.out_for_delivery_step],
      ['Delivery', v?.delivery_step],
    ];
    const inspection = v
      ? '<p class="ew-small">Checked in Seller Hub on ' + esc(et(v.observed_at)) + '</p>'
      : '<p class="ew-small">No Seller Hub check saved for this pair.</p>';
    const signature = JSON.stringify([
      parcel.tracking_number,
      id,
      v,
      p,
      a.timeline,
      a.submission,
      a.localStatus,
      a.review,
    ]);
    if (detailSignature !== signature) {
      detailSignature = signature;
      const keepOpen = summary.querySelector('details')?.open;
      summary.innerHTML =
        '<div class="ew-line"><h2>Order ' +
        esc(id) +
        '</h2><a href="#track/' +
        esc(a.trackingNumber) +
        '">' +
        esc(a.trackingNumber) +
        '</a></div>' +
        '<div class="ew-columns"><section><h3>Fulfillment</h3><p class="ew-state">' +
        esc(status(a.localStatus)) +
        '</p><p class="ew-small' +
        (carrierPublished ? '' : ' ew-warning') +
        '">' +
        feedStatus +
        '</p>' +
        '<ol class="ew-log">' +
        a.timeline
          .map(
            (e) =>
              '<li class="ew-local"><b>' +
              esc(status(e.status)) +
              '</b>' +
              (e.location ? ' · ' + esc(e.location) : '') +
              '<time>' +
              esc(et(e.occurredAt)) +
              '</time>' +
              (e.deliveryMethod ? '<small>' + esc(e.deliveryMethod) + '</small>' : '') +
              '</li>',
          )
          .join('') +
        '</ol>' +
        (gap !== null && gap < 300
          ? '<p class="ew-warn">Pickup and delivery were recorded ' +
            esc(gap) +
            ' seconds apart. Check the original driver times.</p>'
          : '') +
        '<div class="ew-links"><a href="#scan/' +
        esc(parcel.id) +
        '">View driver activity</a><a href="#track/' +
        esc(a.trackingNumber) +
        '">Public tracking</a></div></section>' +
        '<section><h3>Last eBay check</h3><p class="ew-state">' +
        esc(v?.package_heading || 'Unverified') +
        '</p>' +
        inspection +
        '<ol class="ew-log">' +
        scanItems
          .map(
            ([title, step]) =>
              '<li class="' +
              (step === 'Complete' ? 'ew-done' : '') +
              '"><div class="ew-line"><b>' +
              title +
              '</b><span class="ew-small">' +
              esc(step || 'Unverified') +
              '</span></div></li>',
          )
          .join('') +
        '</ol>' +
        (v ? '<p class="ew-small">Order page · ' + esc(v.order_banner) + '</p>' : '') +
        scanReview(a.review, v) +
        '<div class="ew-links">' +
        sellerLink(id) +
        '</div><p class="ew-small ew-gap">Choose Track package on eBay to see its current status.</p></section></div>' +
        '<details' +
        (keepOpen ? ' open' : '') +
        '><summary>Deadlines and event times</summary><div class="ew-columns"><section><h3>Handling and delivery</h3>' +
        '<p>Carrier handoff by ' +
        esc(day(v?.handoff_by)) +
        '</p><p>Ship by ' +
        esc(day(v?.ship_by)) +
        '</p><p>Buyer estimate · ' +
        range(v?.estimate_start, v?.estimate_end) +
        '</p>' +
        '<p class="ew-small ew-gap">Exact tracking upload time and acceptance scan timing remain unverified. Review the seller performance report for any defects.</p></section>' +
        '<section><h3>Data entry times</h3>' +
        a.timeline
          .map((e) => '<p class="ew-small">' + esc(status(e.status)) + ' · ' + esc(et(e.recordedAt)) + '</p>')
          .join('') +
        '<p class="ew-small ew-gap">All times use US Eastern time. These are the times Fulfillment saved each update.</p></section></div></details>';
    }
    progress.textContent =
      'Fulfillment checked at ' +
      et(a.checkedAt, true) +
      ' · ' +
      (a.eventConnection === 'not_connected'
        ? 'No carrier feed connected to eBay.'
        : 'Review carrier feed status.');
  }
  function unsubscribe() {
    if (trackingChannel) {
      db.removeChannel(trackingChannel);
      trackingChannel = null;
    }
    channelCode = '';
  }
  function follow(s) {
    if (!active() || !s || !validOrder(s.order_id) || !validTracking(s.tracking_number)) return;
    run++;
    selected = s;
    detailSignature = '';
    lastDetail = 0;
    summary.textContent = 'Reading shipment history…';
    details.hidden = false;
    progress.textContent = '';
    if (channelCode !== s.tracking_number) {
      unsubscribe();
      channelCode = s.tracking_number;
      const code = channelCode;
      trackingChannel = db
        .channel('tracking:' + code)
        .on('broadcast', { event: 'shipment_updated' }, () => {
          if (active() && code === channelCode) {
            refreshDetail();
            loadList();
          }
        })
        .subscribe();
    }
    all('#ew-list button[data-parcel]').forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.parcel === s.id)),
    );
    refreshDetail();
  }
  async function refreshDetail() {
    if (!active() || !selected) return;
    if (watchBusy) {
      retry = true;
      return;
    }
    const ticket = run,
      s = selected;
    watchBusy = true;
    try {
      const a = await call({ action: 'diagnostics', shipmentId: s.id, orderId: s.order_id });
      if (!active() || run !== ticket) return;
      if (a.trackingNumber !== s.tracking_number || a.testShipment) throw Error('This shipment needs review.');
      lastDetail = Date.now();
      render(a, s);
    } catch (e) {
      if (active() && run === ticket) {
        if (!detailSignature) summary.textContent = 'Shipment check unavailable.';
        progress.textContent = 'Refresh failed. ' + e.message;
      }
    } finally {
      watchBusy = false;
      if (retry && active()) {
        retry = false;
        refreshDetail();
      }
    }
  }
  async function lookup(tracking, orderId) {
    if (!validTracking(tracking)) throw Error('Enter a valid Fulfillment tracking number.');
    const list = await rpc('list', { p_ops: true, p_search: tracking, p_status: '', p_offset: 0 });
    const s = list.items.find((x) => x.tracking_number === tracking && !x.is_test);
    if (!s) throw Error('Tracking number not found.');
    const ref = String(s.sender?.reference || '').trim();
    if (validOrder(ref) && orderId && ref !== orderId)
      throw Error('The shipment has a different eBay order reference. Check both numbers.');
    if (!validOrder(orderId || ref)) throw Error('Enter the corresponding eBay order number.');
    return { id: s.id, tracking_number: tracking, order_id: orderId || ref };
  }
  async function loadList(force = false) {
    if (!active() || listing) return;
    listing = true;
    try {
      const data = await call({ action: 'watch', offset });
      if (!active()) return;
      watchRows = data.items;
      const next = JSON.stringify([offset, watchRows]);
      if (next !== signature) {
        signature = next;
        $('#ew-list').innerHTML = !watchRows.length
          ? '<p class="ew-gap">No shipments on this page have an eBay order reference. Use the lookup below.</p>'
          : '<div class="ew-row ew-head" aria-hidden="true"><span>Order</span><span>Tracking number</span><span>Fulfillment</span><span>Last eBay check</span></div>' +
            watchRows
              .map(
                (s) =>
                  '<button class="ew-row" type="button" data-parcel="' +
                  esc(s.id) +
                  '" aria-pressed="' +
                  (selected?.id === s.id) +
                  '"><strong>' +
                  esc(s.order_id) +
                  '</strong><span>' +
                  esc(s.tracking_number) +
                  '</span><span>' +
                  esc(status(s.status)) +
                  '</span><span>' +
                  esc(s.package_heading || 'Unverified') +
                  '</span></button>',
              )
              .join('');
        all('#ew-list button[data-parcel]').forEach(
          (b) =>
            (b.onclick = () => {
              const s = watchRows.find((x) => x.id === b.dataset.parcel);
              if (s) follow(s);
            }),
        );
        $('#ew-pages').hidden = !offset && !data.more;
        $('#ew-prev').disabled = !offset;
        $('#ew-next').disabled = !data.more;
      }
      $('#ew-sync').textContent = 'Fulfillment refreshed at ' + et(data.checkedAt, true);
      if (first && !selected) {
        first = false;
        if (validTracking(selectedTracking)) {
          const existing = watchRows.find((s) => s.tracking_number === selectedTracking);
          if (existing) follow(existing);
          else {
            f.elements.tracking.value = selectedTracking;
            $('#ew-find').open = true;
            const ticket = run;
            try {
              const found = await lookup(selectedTracking, '');
              if (active() && run === ticket) follow(found);
            } catch (e) {
              if (active() && run === ticket) result.textContent = e.message;
            }
          }
        } else if (watchRows.length) follow(watchRows[0]);
        else $('#ew-find').open = true;
      } else if (selected) {
        const updated = watchRows.find((s) => s.id === selected.id);
        if (updated && updated.order_id !== selected.order_id) {
          unsubscribe();
          run++;
          selected = null;
          summary.textContent = 'The order reference changed. Select the shipment again.';
          progress.textContent = '';
        } else if (
          force ||
          Date.now() - lastDetail >= 60000 ||
          (updated && (updated.updated_at !== selected.updated_at || updated.observed_at !== selected.observed_at))
        ) {
          if (updated) selected = updated;
          refreshDetail();
        }
      }
    } catch (e) {
      if (active()) $('#ew-sync').textContent = 'List refresh failed. ' + e.message;
    } finally {
      listing = false;
    }
  }
  $('#ew-prev').onclick = () => {
    if (!listing && offset) {
      offset -= 25;
      loadList();
    }
  };
  $('#ew-next').onclick = () => {
    if (!listing && offset < 100000) {
      offset += 25;
      loadList();
    }
  };
  $('#ew-refresh').onclick = () => loadList(true);
  $('#ebay-refresh').onclick = readiness;
  f.onsubmit = async (e) => {
    e.preventDefault();
    if (inPreview || !f.reportValidity()) return;
    const tracking = f.elements.tracking.value.trim().toUpperCase(),
      id = f.elements.order.value.trim(),
      ticket = run;
    busy(f, true);
    result.textContent = 'Looking up the parcel…';
    try {
      const s = await lookup(tracking, id);
      if (!active() || run !== ticket) return;
      follow(s);
      result.textContent = '';
      $('#ew-find').open = false;
      details.scrollIntoView({ block: 'start' });
    } catch (e) {
      if (active()) result.textContent = e.message;
    } finally {
      if (active()) busy(f, false);
    }
  };
  f.addEventListener('input', () => {
    result.replaceChildren();
  });
  $('#ebay-preview').onclick = async () => {
    if (!ready?.sellerCredentialsConfigured || ready.readOnly || !f.reportValidity()) return;
    const tracking = f.elements.tracking.value.trim().toUpperCase(),
      orderId = f.elements.order.value.trim();
    inPreview = true;
    busy(f, true);
    result.textContent = 'Checking the seller order…';
    try {
      const s = await lookup(tracking, orderId);
      const plan = await call({ action: 'preview', shipmentId: s.id, orderId });
      if (
        !active() ||
        tracking !== f.elements.tracking.value.trim().toUpperCase() ||
        orderId !== f.elements.order.value.trim()
      )
        return;
      result.innerHTML =
        '<h3 class="ew-gap">Review tracking</h3><p>Order ' +
        esc(orderId) +
        ' · ' +
        esc(plan.payload.shippingCarrierCode) +
        ' ' +
        esc(plan.payload.trackingNumber) +
        '</p><p>Recipient matched. Saving may mark the order shipped. Carrier scans are verified separately.</p>';
      if (ready.submissionEnabled) {
        const send = document.createElement('button');
        send.type = 'button';
        send.className = 'btn';
        send.textContent = 'Confirm and send tracking';
        result.appendChild(send);
        send.onclick = async () => {
          if (!active() || inPreview || !send.isConnected) return;
          inPreview = true;
          busy(f, true);
          try {
            const saved = await call({ action: 'submit', shipmentId: s.id, orderId, confirm: true });
            result.textContent = saved.trackingRecordedOnEbay
              ? 'Tracking saved on eBay. Check Track package for carrier scans.'
              : 'Check the existing eBay record before retrying.';
          } catch (err) {
            result.textContent = err.message;
          } finally {
            inPreview = false;
            if (active()) busy(f, false);
          }
        };
      } else result.insertAdjacentHTML('beforeend', '<p>Seller uploads are disabled.</p>');
    } catch (e) {
      if (active()) result.textContent = e.message;
    } finally {
      inPreview = false;
      if (active()) busy(f, false);
    }
  };
  poll = setInterval(() => {
    if (active() && !document.hidden) loadList();
  }, 30000);
  await Promise.all([readiness(), loadList()]);
}

async function settings(version) {
  if (!requireUser()) return;
  try {
    const data = await rpc('settings');
    if (version !== routeVersion) return;
    const c = data.settings;
    shell(
      'Carrier Settings',
      '<form id="settings-form" class="ship-panel"><h2>United States domestic shipping</h2><p>Currency: USD · All 50 states and Washington, DC. International shipping is not available.</p><label class="ship-check"><input type="checkbox" name="manual_open" ' +
        (c.manual_booking_enabled ? 'checked' : '') +
        '>Accept booking requests now; confirm each shipping charge separately</label><p class="field-hint">Customers receive a tracking number. No online payment is collected and the charge stays pending until an admin confirms it.</p><h2>US Address Suggestions</h2><label>Geoapify browser API key (optional)<input name="address_key" maxlength="150" value="' +
        esc(c.address_public_key || '') +
        '" autocomplete="off"></label><p class="field-hint">Use a browser key restricted to fulfilment.site. This public key is visible to visitors; never enter a secret key. Without a key, customers can enter their address manually.</p><button class="btn">Save Settings</button>' +
        authMessageSlot() +
        '</form>',
    );
    const f = $('#settings-form');
    f.onsubmit = async (e) => {
      e.preventDefault();
      busy(f, true);
      try {
        await rpc('domestic_settings', {
          p_manual_open: f.elements.manual_open.checked,
          p_address_key: f.elements.address_key.value.trim(),
        });
        authFeedback(f, 'Settings saved.', 'success');
      } catch (err) {
        authFeedback(f, err.message);
      } finally {
        busy(f, false);
      }
    };
  } catch (e) {
    shell('Carrier Settings', '');
    message(e.message);
  }
}
function bindAddressSuggestions(key) {
  if (!key) return;
  for (const prefix of ['from_', 'to_']) {
    const input = document.querySelector('[name="' + prefix + 'address"]');
    if (!input) continue;
    const wrap = input.closest('.full');
    const menu = document.createElement('div');
    menu.className = 'address-suggestions';
    menu.hidden = true;
    wrap.append(menu);
    const credit = document.createElement('small');
    credit.className = 'address-credit';
    credit.innerHTML =
      'Address suggestions: <a href="https://www.geoapify.com/" target="_blank" rel="noopener">Geoapify</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
    wrap.append(credit);
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    input.autocomplete = 'off';
    menu.id = prefix + 'suggestions';
    input.setAttribute('aria-controls', menu.id);
    let timer,
      controller,
      items = [],
      active = -1,
      seq = 0;
    const close = () => {
      menu.hidden = true;
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
    };
    const select = (item) => {
      input.value = item.line1;
      for (const [k, v] of Object.entries({ city: item.city, region: item.state, postal_code: item.zip })) {
        const el = document.querySelector('[name="' + prefix + k + '"]');
        el.value = v;
        showFieldError(el);
      }
      showFieldError(input);
      close();
    };
    input.addEventListener('input', () => {
      clearTimeout(timer);
      controller?.abort();
      const ticket = ++seq;
      close();
      const text = input.value.trim();
      if (text.length < 5) return;
      timer = setTimeout(async () => {
        controller = new AbortController();
        try {
          const params = new URLSearchParams({
            text,
            filter: 'countrycode:us',
            format: 'json',
            lang: 'en',
            limit: '5',
            apiKey: key,
          });
          const r = await fetch('https://api.geoapify.com/v1/geocode/autocomplete?' + params, {
            signal: controller.signal,
          });
          if (!r.ok) throw Error();
          const data = await r.json();
          if (ticket !== seq || !input.isConnected || document.activeElement !== input) return;
          items = (data.results || [])
            .filter(
              (r) =>
                r.country_code === 'us' && r.housenumber && r.street && usStates.some((x) => x[0] === r.state_code),
            )
            .map((r) => ({
              line1: r.housenumber + ' ' + r.street,
              city: r.city || r.town || r.village || '',
              state: r.state_code,
              zip: r.postcode || '',
              label: r.formatted,
            }));
          active = -1;
          menu.innerHTML = items.length
            ? '<ul role="listbox">' +
              items
                .map(
                  (r, i) =>
                    '<li role="option" id="' +
                    prefix +
                    'suggestion-' +
                    i +
                    '" aria-selected="false">' +
                    esc(r.label || r.line1 + ', ' + r.city) +
                    '</li>',
                )
                .join('') +
              '</ul>'
            : '<p>No matching address. You can enter it manually.</p>';
          menu.querySelectorAll('li').forEach((el, i) => {
            el.onpointerdown = (e) => e.preventDefault();
            el.onclick = () => select(items[i]);
          });
          menu.hidden = false;
          input.setAttribute('aria-expanded', 'true');
        } catch (err) {
          if (err.name === 'AbortError' || ticket !== seq || document.activeElement !== input) return;
          menu.innerHTML = '<p>Suggestions unavailable. Enter your address manually.</p>';
          menu.hidden = false;
          input.setAttribute('aria-expanded', 'true');
        }
      }, 400);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        seq++;
        controller?.abort();
        close();
      } else if (!menu.hidden && items.length && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
        e.preventDefault();
        active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        menu.querySelectorAll('li').forEach((x, i) => x.setAttribute('aria-selected', String(i === active)));
        input.setAttribute('aria-activedescendant', prefix + 'suggestion-' + active);
      } else if (e.key === 'Enter' && !menu.hidden && active >= 0) {
        e.preventDefault();
        select(items[active]);
      }
    });
    input.addEventListener('blur', () => {
      seq++;
      controller?.abort();
      close();
    });
  }
}

async function route() {
  afterLeave();
  trackingChannels.forEach((c) => db.removeChannel(c));
  trackingChannels = [];
  if (trackingChannel) {
    db.removeChannel(trackingChannel);
    trackingChannel = null;
  }
  clearInterval(poll);
  poll = null;
  const version = ++routeVersion;
  const [page, arg] = location.hash.slice(1).split('/');
  document.body.dataset.route = page || 'home';
  document.body.classList.toggle('shipping-mode', page === 'ship');
  document.body.classList.toggle('auth-mode', !!authScreenNames[page] || (page === 'account' && !session));
  updateAccountHeader();
  clearInterval(authTimer);
  window.scrollTo(0, 0);
  try {
    if (authScreenNames[page]) {
      authScreen(page);
      return;
    }
    document.title = (pageNames[page] || 'Ship & Track') + ' | Fulfillment';
    if (page === 'international') {
      shell(
        'US Domestic Shipping',
        '<section class="ship-panel"><h2>Shipping within the United States</h2><p>Fulfillment currently accepts domestic shipments within the 50 states and Washington, DC. International shipping is not available.</p><a class="btn" href="#ship">Create a US Shipment</a></section>',
      );
      return;
    }
    if (contentRoute(page, arg)) return;
    switch (page) {
      case 'watchlist':
        if (requireUser()) await track('', version, true);
        break;
      case 'track':
        await track(decodeURIComponent(arg || '').toUpperCase(), version);
        break;
      case 'quote':
        quote();
        break;
      case 'ship':
        if (arg && packageTypes.some((p) => p.id === arg)) {
          packagingMode = 'branded';
          packageType = arg;
          unpackaged = false;
        }
        ship();
        break;
      case 'resume':
        if (session && shipDraft?.sender && quotes.length) {
          review();
        } else {
          location.hash = 'ship';
        }
        break;
      case 'shipments':
        await shipments(version, false, arg);
        break;
      case 'operations':
        await shipments(version, true, arg);
        break;
      case 'ebay':
        await ebayIntegration(version, arg);
        break;
      case 'settings':
        await settings(version);
        break;
      case 'label':
        await label(arg, version);
        break;
      case 'shipment':
        document.title = 'Shipment Details | Fulfillment';
        await shipmentDetail(arg, version);
        break;
      case 'scan':
        await scan(arg, version);
        break;
      case 'proof':
        await deliveryProof(arg, version);
        break;
      case 'admin-demo':
        await scan(arg, version, true);
        break;
      case 'account':
        account();
        break;
      case 'reset-password':
        resetPassword();
        break;
      case 'support':
        support();
        break;
      case 'privacy':
        privacy();
        break;
      case 'about':
        shell(
          'About Fulfillment',
          '<div class="card"><h2>Connecting senders and receivers.</h2><p>For the past six months, Fulfillment has supported customers as an independent carrier. We bring shipment creation, package labels and delivery tracking together in one place.</p><a class="btn" href="#ship">Ship with Fulfillment ›</a></div>',
        );
        break;
      case 'guide':
        shell(
          'Shipping Guides and Resources',
          '<div class="card"><h2>Prepare your shipment</h2><ol><li>Use a strong box and cushion the contents.</li><li>Measure length, width and height in centimetres. Weigh the packed parcel in kilograms.</li><li>Enter complete sender and recipient addresses.</li><li>Compare available services and confirm your shipment.</li><li>Print the shipping label and attach it flat, keeping the barcode visible.</li><li>Arrange pickup with Fulfillment support. A label alone does not confirm pickup.</li></ol><a class="btn" href="#quote">Calculate a rate ›</a></div>',
        );
        break;
      case 'safety':
        shell(
          'Protect Against Fraud',
          '<div class="card"><h2>Keep your shipment information safe</h2><p>Track packages directly on this website. Do not share your password or verification codes. Contact cityoftrader@gmail.com if you receive an unexpected payment request claiming to be from Fulfillment.</p></div>',
        );
        break;
      case 'home':
      case '':
        home();
        break;
      default:
        shell(
          'Page Not Found',
          '<p>The page you requested is not available.</p><a class="btn" href="#sitemap">Explore the Site Map ›</a>',
        );
    }
  } catch (e) {
    shell('Something went wrong', '<a class="btn" href="#home">Back to home</a>');
    message(e.message);
  }
}

const contentPages = {
  'proof-help': {
    title: 'How to View Delivery Photos',
    intro: 'Use your tracking number to find the delivery method, time and any available photo.',
    sections: [
      [
        'Open tracking',
        'Enter the number from your label in Track a Package. If delivery has been recorded, look for Delivery confirmation and select View delivery proof.',
      ],
      [
        'Who can see a photo?',
        'A shared photo is visible to anyone with the tracking number. Sign in to the sender account to see private photos. A photo is optional.',
      ],
      [
        'If a detail looks wrong',
        'Contact Fulfillment with the tracking number and describe the issue. The carrier can review the event and correct the record.',
      ],
    ],
    related: ['track', 'status', 'tracking-support'],
  },
  status: {
    title: 'Understanding Tracking Status',
    intro: 'Find out what each recorded step means for your Fulfillment package.',
    sections: [
      [
        'Label Created',
        'The sender has entered shipment information and created a label. This does not mean the parcel has been collected. Contact the sender if you are waiting for the first pickup update.',
      ],
      [
        'Picked Up and In Transit',
        'Picked Up confirms collection was recorded by the carrier. In Transit means your parcel is moving through the delivery process. Updates appear when an authorized operator records an event.',
      ],
      [
        'Out for Delivery',
        'Your package has been marked for the delivery stage. This status is not a guaranteed arrival time. Contact support if you need help coordinating receipt.',
      ],
      [
        'Delivered',
        'A delivery event has been recorded. If you cannot find the parcel, check with people at your address and contact Fulfillment with the tracking number.',
      ],
      [
        'Exception or Cancelled',
        'Exception means the carrier has recorded an issue; read the event notes. Cancelled means the shipment was cancelled before pickup.',
      ],
    ],
    related: ['track', 'where-package', 'delivery-change', 'claims'],
  },
  'where-package': {
    title: 'Where Is My Package?',
    intro: 'Start with your tracking number to see the most recent recorded event.',
    sections: [
      [
        'Check the latest update',
        'Open Track a Package and enter your F tracking number. The result shows status, event time and any public location or note recorded by the carrier.',
      ],
      [
        'There is no pickup update',
        'Label Created means information has been received. Ask the sender whether the parcel has been handed over. A label alone does not confirm collection.',
      ],
      [
        'The status has not changed',
        'Movement may occur between recorded events. Contact support with your tracking number when you need an investigation or an update on arrangements.',
      ],
      [
        'Delivered, but you cannot find it',
        'Check the delivery address, nearby safe places and anyone who may have accepted it. If it is still missing, contact the sender and Fulfillment.',
      ],
    ],
    related: ['track', 'status', 'claims', 'contact'],
  },
  'delivery-notice': {
    title: 'Missed Package Delivery',
    intro: 'Get help arranging the next step after an unsuccessful delivery attempt.',
    sections: [
      [
        'Read the tracking event',
        'Check your package history for the reason and any instructions entered by the carrier.',
      ],
      [
        'Confirm contact and address details',
        'Ask your sender to confirm the recipient phone number, street, city and postal code. Contact Fulfillment with corrections.',
      ],
      [
        'Arrange another attempt',
        'Contact our team to confirm the next handover arrangement. A request does not automatically schedule or guarantee a new delivery attempt.',
      ],
    ],
    related: ['track', 'delivery-change', 'contact'],
  },
  'delivery-change': {
    title: 'Change a Delivery',
    intro: 'Tell Fulfillment when your delivery details or receiving arrangements need attention.',
    sections: [
      [
        'Before pickup',
        'The sender can cancel an eligible shipment from My Shipments and create a corrected shipment when booking is available.',
      ],
      [
        'After pickup',
        'Contact Fulfillment with the tracking number and requested change. Our team must confirm whether the change is possible.',
      ],
      [
        'Protect recipient information',
        'Only the sender or an authorized person should request changes. Do not put passwords or verification codes in your message.',
      ],
    ],
    related: ['shipments', 'cancel-shipment', 'contact'],
  },
  pickup: {
    title: 'Schedule a Package Pickup',
    intro: 'Coordinate collection directly with the Fulfillment team.',
    sections: [
      [
        'Prepare your package',
        'Pack securely, measure and weigh the parcel, and keep the pickup address and contact number ready.',
      ],
      [
        'Confirm availability',
        'Share the pickup city, destination city, package count and preferred handover time with support. Coverage and collection times require confirmation.',
      ],
      [
        'Receive confirmation',
        'Pickup is arranged by the team. This website does not automatically dispatch a driver or reserve a time slot.',
      ],
      ['Follow the handover', 'Once the carrier records collection, your tracking history shows Picked Up.'],
    ],
    related: ['contact', 'coverage', 'packing', 'track'],
  },
  labels: {
    title: 'Create and Print Shipping Labels',
    intro: 'Keep the address and barcode clear so your package can be identified.',
    sections: [
      [
        'Create your shipment',
        'Enter accurate sender and recipient details, package measurements and service selection. A saved shipment receives a unique Fulfillment tracking number.',
      ],
      [
        'Open your label',
        'Sign in to My Shipments, find the package and select Print Label. The label includes a barcode and the shipment addresses.',
      ],
      [
        'Print and attach',
        'Print at actual size on a 4 × 6 inch label or suitable paper. Keep the barcode sharp, flat and visible. Remove old labels from reused packaging.',
      ],
      [
        'Reprint when needed',
        'Return to the same shipment to print its existing label. Printing again does not create a new tracking number.',
      ],
    ],
    related: ['ship', 'shipments', 'address-guide', 'packing'],
  },
  measurements: {
    title: 'Package Size and Weight',
    intro: 'Accurate measurements help calculate the space and weight your parcel uses.',
    sections: [
      [
        'Measure the packed parcel',
        'Measure the outside length, width and height at their widest points, including bulges. Weigh the entire parcel with its packaging.',
      ],
      [
        'Choose your units',
        'The shipping form supports pounds and inches or kilograms and centimetres. Changing units converts the measurements you entered.',
      ],
      [
        'Understand billable weight',
        'The calculator compares actual weight with dimensional weight: length × width × height in centimetres divided by the configured divisor. The current default is 5000. Billable weight rounds up to the next half kilogram.',
      ],
      [
        'Carrier packaging',
        'Tube, Pak and Express Box choices use the dimensions shown in the shipping form. Letter and your own packaging require actual measurements. Availability and acceptance must be confirmed with our team.',
      ],
    ],
    related: ['quote', 'packaging', 'ship', 'contact'],
  },
  packing: {
    title: 'Packaging Tips and Supplies',
    intro: 'Give your parcel a secure start before it enters the delivery process.',
    sections: [
      [
        'Choose a strong outer package',
        'Use an undamaged box suitable for the contents. Remove old labels and avoid weak or overfilled packaging.',
      ],
      [
        'Protect the contents',
        'Wrap items separately, cushion fragile surfaces and fill empty spaces so contents cannot move freely.',
      ],
      [
        'Seal the parcel',
        'Use suitable parcel tape on the main seam and edges. Keep closures secure and the label on a flat surface.',
      ],
      [
        'Check special requirements',
        'Contact Fulfillment before sending fragile, high-value, oversized or special-care items. Acceptance must be confirmed before handover.',
      ],
    ],
    related: ['packaging', 'measurements', 'restricted', 'contact'],
  },
  'address-guide': {
    title: 'How To Write a Shipping Address',
    intro: 'Complete addresses and reachable contacts help avoid delivery problems.',
    sections: [
      [
        'Sender information',
        'Enter the full name or company, street address, city, region, postal code and country. Include a contact name, email and phone number where requested.',
      ],
      [
        'Recipient information',
        'Enter the recipient name and phone number. Add a building, floor, apartment or unit in the second address line when needed.',
      ],
      [
        'Check before creating the label',
        'Review spelling, postal codes and both phone numbers. Confirm the state and ZIP code for both US addresses.',
      ],
    ],
    related: ['ship', 'coverage', 'labels'],
  },
  returns: {
    title: 'How To Return a Package',
    intro: 'Agree the return arrangements with your sender before preparing a return shipment.',
    sections: [
      [
        'Contact the original sender',
        'Confirm that the return is accepted and obtain the correct return address and any reference the sender needs.',
      ],
      [
        'Repack securely',
        'Use protective packaging and remove the previous shipping label. Include any return information requested by the sender inside the parcel.',
      ],
      [
        'Confirm the return shipment',
        'Contact Fulfillment to confirm coverage, charges and pickup. A return requires its own shipment and tracking number; the original label is not reusable.',
      ],
    ],
    related: ['contact', 'packing', 'ship', 'track'],
  },
  'cancel-shipment': {
    title: 'How To Cancel a Shipment',
    intro: 'Cancel eligible shipments from your account before the carrier records pickup.',
    sections: [
      ['Find the shipment', 'Sign in to My Shipments and locate the tracking number you want to cancel.'],
      [
        'Check eligibility',
        'The cancellation action is available while a shipment is at Label Created. After pickup, contact support to discuss the available options.',
      ],
      [
        'Confirm the result',
        'A successful cancellation changes the shipment status to Cancelled. Do not use its old label. Any payment adjustment must be confirmed separately with the team.',
      ],
    ],
    related: ['shipments', 'delivery-change', 'contact'],
  },
  international: {
    title: 'US Domestic Shipping',
    intro: 'Confirm route availability before planning a cross-border shipment.',
    sections: [
      [
        'Check the destination first',
        'International booking is not enabled on this website. Contact Fulfillment with your origin, destination and package details to discuss whether service can be arranged.',
      ],
      [
        'Prepare accurate information',
        'Keep the contents description, quantity, weight and declared value available for the team to review.',
      ],
      [
        'Confirm all arrangements',
        'Get confirmation of acceptance, documentation, charges and handover before sending goods. A selectable country is not a promise of service.',
      ],
    ],
    related: ['coverage', 'contact', 'packing'],
  },
  restricted: {
    title: 'Special-Care and Restricted Items',
    intro: 'Check acceptance with Fulfillment before handing over items that need special handling.',
    sections: [
      [
        'Describe your contents',
        'Tell support what you intend to send, including fragile, perishable, liquid, battery-powered, high-value or oversized items.',
      ],
      [
        'Get explicit acceptance',
        'Do not assume that an item is accepted because a label can be created. Our team must confirm service and packaging requirements.',
      ],
      [
        'Do not send unapproved goods',
        'This website does not provide dangerous-goods booking or specialized transport approval. Ask the team before arranging collection.',
      ],
    ],
    related: ['contact', 'packing', 'coverage'],
  },
  claims: {
    title: 'Lost or Damaged Packages',
    intro: 'Contact the team to investigate a missing parcel or damage reported after delivery.',
    sections: [
      [
        'Check shipment history',
        'Review the latest tracking events and confirm the delivery address with the sender.',
      ],
      [
        'Keep the evidence',
        'Keep the original packaging, tracking number and relevant photos or purchase records available. Share supporting material only when requested by support.',
      ],
      [
        'Contact Fulfillment',
        'Email the tracking number, a short description and a contact method. Our team will review the situation. This website does not automatically submit or adjudicate a claim.',
      ],
    ],
    related: ['track', 'where-package', 'email', 'contact'],
  },
  billing: {
    title: 'Billing and Payment Support',
    intro: 'Confirm charges and payment arrangements directly with Fulfillment.',
    sections: [
      [
        'Check the quote',
        'The calculator shows package-based estimates. Estimates awaiting carrier approval are identified before booking.',
      ],
      [
        'Confirm payment instructions',
        'Online card payment and automatic invoice settlement are not connected. Contact Fulfillment to agree the final charge and payment method.',
      ],
      [
        'Question a charge',
        'Include the tracking number and describe the charge you want checked. Never send card details, passwords or one-time codes by email.',
      ],
    ],
    related: ['quote', 'email', 'safety'],
  },
  'account-help': {
    title: 'Manage Your Fulfillment Account',
    intro: 'Access your shipments and keep your account secure.',
    sections: [
      [
        'Log in or create an account',
        'Use your email address to access your own shipments. New accounts may require email confirmation.',
      ],
      [
        'Recover access',
        'Choose Forgot Password on the login page and follow the recovery email. You choose and enter the replacement password yourself.',
      ],
      [
        'Manage shipments',
        'My Shipments lets you view saved shipments, print labels and cancel eligible packages before pickup. Recent tracking stays on this device. Watch a package to save it across your signed-in devices.',
      ],
    ],
    related: ['account', 'shipments', 'privacy', 'contact'],
  },
  coverage: {
    title: 'Service Areas and Availability',
    intro: 'Confirm pickup and destination coverage with the Fulfillment team.',
    sections: [
      [
        'Check both ends of the route',
        'Provide your pickup city and destination city when contacting support. Booking eligibility depends on the carrier-approved service area.',
      ],
      ['Domestic shipments', 'Use a US pickup and delivery address in the 50 states or Washington, DC.'],
      [
        'Book a shipment',
        'Enter both addresses and your package measurements. Select a service and sign in to create a tracking number. Arrange pickup with the carrier.',
      ],
    ],
    related: ['contact', 'quote', 'services'],
  },
  alerts: {
    title: 'Service Alerts and Updates',
    intro: 'Current information about using the Fulfillment website.',
    sections: [
      [
        'Online booking',
        'Create a US shipment online. If the charge is pending, confirm the rate and handover details with the team.',
      ],
      [
        'Tracking updates',
        'Tracking shows events recorded by authorized carrier staff. It is not a live GPS location feed.',
      ],
      [
        'Email and payment',
        'Customer email notifications and online payment are not activated. Contact the team to confirm pickup and payment arrangements.',
      ],
    ],
    related: ['track', 'coverage', 'contact'],
  },
  preferences: {
    title: 'Communication Preferences',
    intro: 'Understand which notifications and saved tracking features are available.',
    sections: [
      [
        'Shipment notifications',
        'Automatic email and SMS shipment notifications are not activated. Track your package on this site for recorded updates.',
      ],
      [
        'Recent tracking and watchlist',
        'Sign in and choose Watch package on a tracking result. Your watchlist follows your account. Older bookmarks stay on this device until you choose Save to account.',
      ],
      [
        'Contact preferences',
        'Email the support team if you need to update the contact arrangements for an existing shipment.',
      ],
    ],
    related: ['track', 'account', 'contact', 'privacy'],
  },
};
const pageNames = {
  home: 'Home',
  track: 'Track a Package',
  ship: 'Create a Shipment',
  quote: 'Calculate Time and Cost',
  shipments: 'My Shipments',
  support: 'Help and Support Center',
  'tracking-support': 'Tracking Support',
  guide: 'Shipping Guides and Resources',
  'how-to-ship': 'How To Ship a Package',
  services: 'Shipping Services',
  packaging: 'Fulfillment Packaging',
  about: 'About Fulfillment',
  business: 'Business Shipping',
  contact: 'Contact Fulfillment',
  email: 'Email Fulfillment',
  privacy: 'Privacy Notice',
  safety: 'Protect Against Fraud',
  account: 'Your Account',
  operations: 'Carrier Operations',
  settings: 'Carrier Settings',
  sitemap: 'Site Map',
  ...Object.fromEntries(Object.entries(contentPages).map(([k, v]) => [k, v.title])),
};
Object.assign(pageNames, {
  'sign-in': 'Sign In',
  register: 'Create an Account',
  'forgot-password': 'Reset Your Password',
  proof: 'Delivery Proof',
  shipment: 'Shipment Details',
  scan: 'Update Status',
});
pageNames.label = 'Shipping Label';
pageNames.watchlist = 'Watchlist';
const linkTo = (id, label) => '<a href="#' + id + '">' + esc(label || pageNames[id] || id) + ' ›</a>';
function editorialHero(title, intro = '', action = '', label = '') {
  return (
    '<header class="editorial-hero"><nav class="crumbs" aria-label="Breadcrumb"><a href="#home">Home</a><span>/</span>' +
    (title === 'Help and Support Center' ? '' : '<a href="#support">Support</a><span>/</span>') +
    '<span aria-current="page">' +
    esc(title) +
    '</span></nav><h1>' +
    esc(title) +
    '</h1>' +
    (intro ? '<p>' + intro + '</p>' : '') +
    (action ? '<a class="btn" href="#' + action + '">' + esc(label || pageNames[action]) + ' ›</a>' : '') +
    '</header>'
  );
}
function faqMarkup(items) {
  return (
    '<div class="faq-list">' +
    items.map(([q, a]) => '<details><summary>' + esc(q) + '</summary><div>' + a + '</div></details>').join('') +
    '</div>'
  );
}
function cardsMarkup(items) {
  return (
    '<div class="topic-grid">' +
    items
      .map(
        ([id, description, title]) =>
          '<article class="topic-card"><h3>' +
          esc(title || pageNames[id]) +
          '</h3><p>' +
          description +
          '</p>' +
          linkTo(id, 'Learn More') +
          '</article>',
      )
      .join('') +
    '</div>'
  );
}
function relatedMarkup(ids = ['track', 'support']) {
  return (
    '<aside class="article-side"><h3>Related Information</h3>' + ids.map((id) => linkTo(id)).join('') + '</aside>'
  );
}
function articlePage(id) {
  const p = contentPages[id];
  app.innerHTML =
    (id === 'where-package'
      ? splitHero(p.title, p.intro, 'track', 'Track Now')
      : editorialHero(p.title, esc(p.intro), id === 'labels' ? 'shipments' : '')) +
    '<div class="content-width editorial-article"><article class="article-main">' +
    p.sections.map(([h, b]) => '<section><h2>' + esc(h) + '</h2><p>' + esc(b) + '</p></section>').join('') +
    '</article>' +
    relatedMarkup(p.related) +
    '</div>' +
    contactBand();
}
function contactBand() {
  return '<section class="editorial-band"><h2>Still Need Help?</h2><p>Get help with your package, shipping details or account.</p><a class="btn outline" href="#contact">Contact Fulfillment ›</a></section>';
}
const commonFaq = [
  [
    'Where is my package?',
    'Use your tracking number to see the latest recorded status. ' + linkTo('where-package', 'Find your package'),
  ],
  [
    'What does Label Created mean?',
    'Shipment details have been saved, but pickup has not yet been recorded. ' + linkTo('status'),
  ],
  [
    'Can I change my delivery?',
    'Contact the team with your tracking number and requested change. Changes require carrier confirmation. ' +
      linkTo('delivery-change'),
  ],
  [
    'What do Fulfillment tracking numbers look like?',
    'A number begins with F followed by 20 hexadecimal characters (0–9 and A–F). This site tracks Fulfillment packages.',
  ],
  [
    'How are shipping charges calculated?',
    'Rates use the higher of actual and dimensional weight. A pending quote means the carrier will confirm your charge. ' +
      linkTo('measurements'),
  ],
];
function supportHub() {
  const groups = [
    ['Tracking', ['status', 'proof-help', 'delivery-notice', 'where-package'], 'tracking-support', '⌖'],
    ['Shipping', ['quote', 'how-to-ship', 'packaging', 'international'], 'guide', '▱'],
    ['Delivery Changes', ['delivery-change', 'pickup', 'returns'], 'delivery-change', '↶'],
    ['Claims', ['claims', 'where-package'], 'claims', '▤'],
    ['My Account', ['billing', 'account-help', 'preferences'], 'account-help', '♙'],
    ['Contact Us', ['contact', 'email', 'coverage'], 'contact', '☏'],
  ];
  app.innerHTML =
    editorialHero(
      'Help and Support Center',
      session
        ? 'Find a parcel, view delivery photos or <a href="#shipments">open your shipments</a>.'
        : 'Sign in to your shipper account to manage your shipments. <a href="#sign-in">Log In ›</a>',
    ) +
    '<section class="editorial-section content-width support-main"><div class="guided-help"><div class="guided-head"><img class="fulfillment-logo" src="assets/fulfillment.svg" width="1220" height="162" alt="Fulfillment" decoding="async"><span>Help</span></div><div class="guided-body"><h2>How can we help?</h2><p>Choose a topic to find the next step for your package.</p><div class="guided-actions">' +
    ['track', 'where-package', 'delivery-change', 'pickup'].map((id) => linkTo(id)).join('') +
    '</div><small>Guided support resources. To speak with our team, use Contact Fulfillment.</small></div></div><div class="topic-grid">' +
    groups
      .map(
        ([name, ids, last, icon]) =>
          '<section class="topic-card"><span class="topic-icon" aria-hidden="true">' +
          glyph(
            {
              Tracking: 'pin',
              Shipping: 'box',
              'Delivery Changes': 'undo',
              Claims: 'file',
              'My Account': 'user',
              'Contact Us': 'help',
            }[name],
            27,
          ) +
          '</span><h3>' +
          name +
          '</h3><div class="topic-links">' +
          ids.map((id) => linkTo(id)).join('') +
          '</div>' +
          linkTo(last, 'Get ' + name + ' Help') +
          '</section>',
      )
      .join('') +
    '</div></section><section class="editorial-section content-width"><h2 class="section-title">FAQ</h2><div class="support-tabs" role="tablist" aria-label="Support topics">' +
    ['Shipping and Tracking', 'Lost or Damaged Packages', 'Billing', 'Account and Password', 'Additional Contacts']
      .map(
        (t, i) =>
          '<button role="tab" id="faq-tab-' +
          i +
          '" aria-controls="faq-panel" aria-selected="' +
          (i === 0) +
          '" tabindex="' +
          (i === 0 ? '0' : '-1') +
          '">' +
          t +
          '</button>',
      )
      .join('') +
    '</div><div id="faq-panel" role="tabpanel" aria-labelledby="faq-tab-0"></div></section>' +
    contactBand();
  const sets = [
    commonFaq,
    [
      [
        'My package is missing. What should I do?',
        'Check the tracking history and contact the sender. ' + linkTo('claims'),
      ],
      [
        'Should I keep damaged packaging?',
        'Keep packaging and relevant photos available for the team to review. ' + linkTo('claims'),
      ],
    ],
    [
      [
        'How do I pay?',
        'Payment arrangements are confirmed directly by the team. Online card payment is not connected. ' +
          linkTo('billing'),
      ],
    ],
    [
      ['How do I reset my password?', 'Choose Forgot Password on the login page. ' + linkTo('account')],
      [
        'Where are my shipments?',
        'Log in using the account that created them, then open My Shipments. ' + linkTo('shipments'),
      ],
    ],
    [
      [
        'How can I contact Fulfillment?',
        'Email cityoftrader@gmail.com or use our email preparation page. ' + linkTo('email'),
      ],
    ],
  ];
  function choose(i) {
    all('[role=tab]').forEach((b, j) => {
      b.setAttribute('aria-selected', String(i === j));
      b.tabIndex = i === j ? 0 : -1;
    });
    $('#faq-panel').setAttribute('aria-labelledby', 'faq-tab-' + i);
    $('#faq-panel').innerHTML = faqMarkup(sets[i]);
  }
  all('[role=tab]').forEach((b, i) => {
    b.onclick = () => choose(i);
    b.onkeydown = (e) => {
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
        e.preventDefault();
        const n = e.key === 'Home' ? 0 : e.key === 'End' ? 4 : (i + (e.key === 'ArrowRight' ? 1 : 4)) % 5;
        choose(n);
        $('#faq-tab-' + n).focus();
      }
    };
  });
  choose(0);
}
function trackingSupport() {
  app.innerHTML =
    editorialHero(
      'Fulfillment Tracking Support',
      'Track your shipment, understand status updates and find help with delivery questions.',
      'track',
      'Track a Package',
    ) +
    '<section class="editorial-section content-width"><h2 class="section-title">Support for Every Tracking Stage</h2>' +
    cardsMarkup([
      ['status', 'Learn what each recorded status means.', 'Understand Tracking Status'],
      ['proof-help', 'See where to find an optional photo and who can view it.'],
      ['delivery-change', 'Ask about a correction or change to delivery arrangements.'],
      ['where-package', 'Find the latest recorded event and get help locating a package.'],
      ['preferences', 'Understand watchlists and available communication options.'],
      ['claims', 'Get help with a missing or damaged package.'],
    ]) +
    '</section><section class="editorial-band"><h2>Tracking Through Recorded Carrier Events</h2><p>Pickup, transit and delivery updates appear when authorized operators record them.</p><a href="#status" class="btn outline">Understand the Journey ›</a></section><section class="editorial-section content-width"><h2 class="section-title">FAQ</h2>' +
    faqMarkup(commonFaq) +
    '</section>' +
    contactBand();
}
function shippingGuide() {
  app.innerHTML =
    editorialHero(
      'Shipping Guides and Resources',
      'Prepare your package with clear guidance from packing and measuring to labels and handover.',
      'ship',
      'Ship Now',
    ) +
    '<section class="editorial-section content-width"><h2 class="section-title">Know Before You Ship</h2><p class="section-lead">Practical guidance for every step of your shipment.</p>' +
    cardsMarkup([
      ['how-to-ship', 'Follow the process from preparing a box to arranging handover.'],
      ['labels', 'Create and print a clear label for your package.'],
      ['measurements', 'Check actual and dimensional weight before shipping.'],
      ['packing', 'Choose suitable packaging and protect the contents.'],
      ['address-guide', 'Enter complete sender and recipient addresses.'],
      ['packaging', 'Explore Letter, Tube, Pak and Express Box options.'],
    ]) +
    '</section><section class="editorial-band"><h2>Confirm Your Shipping Route</h2><p>Check pickup and destination coverage before handing over a parcel.</p><a href="#coverage" class="btn">Explore Service Availability ›</a></section><section class="editorial-section content-width"><h2 class="section-title">Fulfillment Shipping Best Practices</h2>' +
    cardsMarkup([
      ['restricted', 'Check acceptance for items requiring special care.'],
      ['cancel-shipment', 'Cancel an eligible shipment before pickup.'],
      ['returns', 'Prepare a return with the original sender.'],
      ['pickup', 'Arrange collection directly with our team.'],
      ['international', 'Find which US destinations are served.'],
      ['billing', 'Understand quotes and payment arrangements.'],
    ]) +
    '</section>' +
    contactBand();
}
function howToShip() {
  const steps = [
    ['Prepare Your Package', 'Choose a strong box and protect the contents.', 'packing'],
    [
      'Measure and Weigh Your Package',
      'Measure the outside dimensions and weigh the complete packed parcel.',
      'measurements',
    ],
    [
      'Create a Shipping Label',
      'Enter sender and recipient details, choose your packaging and review the service.',
      'labels',
    ],
    ['Arrange Handover', 'Contact Fulfillment to confirm coverage, pickup and payment arrangements.', 'pickup'],
  ];
  app.innerHTML =
    splitHero(
      'How To Pack and Ship a Package',
      'Follow the steps to prepare your parcel, enter shipping details and arrange handover.',
      'ship',
      'Ship Now',
    ) +
    '<section class="editorial-section content-width"><div class="support-tabs" role="tablist" aria-label="Shipping guide steps">' +
    steps
      .map(
        (s, i) =>
          '<button role="tab" id="guide-tab-' +
          i +
          '" aria-controls="guide-panel" aria-selected="' +
          (i === 0) +
          '">' +
          (i + 1) +
          '. ' +
          s[0] +
          '</button>',
      )
      .join('') +
    '</div><div id="guide-panel" role="tabpanel"></div></section>' +
    contactBand();
  function choose(i) {
    all('[role=tab]').forEach((b, j) => {
      b.setAttribute('aria-selected', String(i === j));
      b.tabIndex = i === j ? 0 : -1;
    });
    $('#guide-panel').setAttribute('aria-labelledby', 'guide-tab-' + i);
    $('#guide-panel').innerHTML =
      '<div class="about-feature"><div class="about-visual">' +
      measurementArt() +
      '</div><div><h2>' +
      (i + 1) +
      '. ' +
      steps[i][0] +
      '</h2><p>' +
      steps[i][1] +
      '</p>' +
      linkTo(steps[i][2], 'Read the Guide') +
      '<p><a class="btn" href="#ship">Create a Shipment ›</a></p></div></div>';
  }
  all('[role=tab]').forEach((b, i) => {
    b.onclick = () => choose(i);
    b.onkeydown = (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const n = (i + (e.key === 'ArrowRight' ? 1 : 3)) % 4;
        choose(n);
        $('#guide-tab-' + n).focus();
      }
    };
  });
  choose(0);
}
function servicesPage() {
  app.innerHTML =
    editorialHero(
      'Fulfillment Shipping Services',
      'Explore the shipment tools and service options available to our customers.',
      'quote',
      'Calculate Time and Cost',
    ) +
    '<section class="editorial-section content-width"><h2 class="section-title">Choose the Right Next Step</h2>' +
    cardsMarkup([
      ['ship', 'Prepare a Standard or Express shipment using your package details.', 'Create a Shipment'],
      ['coverage', 'Confirm that both pickup and destination cities are served.'],
      ['pickup', 'Coordinate collection with the carrier team.'],
      ['returns', 'Agree return arrangements with the sender.'],
      ['business', 'Bring shipment details, labels and tracking together.'],
      ['international', 'See the domestic shipping area.'],
    ]) +
    '</section><section class="editorial-section content-width"><h2 class="section-title">Before You Book</h2>' +
    faqMarkup([
      [
        'Are Standard and Express available now?',
        'Choose a service when you book. Confirm the route, timing and any pending charge with Fulfillment before pickup.',
      ],
      [
        'Is a delivery date guaranteed?',
        'Service estimates depend on route availability and operational confirmation. A quote is not a guaranteed delivery appointment.',
      ],
    ]) +
    '</section>' +
    contactBand();
}
function packagingPage() {
  app.innerHTML =
    editorialHero(
      'Fulfillment Packaging',
      'Select your own package or explore carrier packaging choices in the shipping form.',
      'ship',
      'Create a Shipment',
    ) +
    '<section class="editorial-section content-width"><h2 class="section-title">Find Your Packaging Option</h2><p class="section-lead">Confirm physical packaging availability with our team. Choosing an option does not order supplies.</p><div class="topic-grid">' +
    packageTypes
      .map(
        (p) =>
          '<article class="topic-card"><div style="width:100%;height:140px;text-align:center">' +
          packageArt(p.id).replace('viewBox=', 'style="height:140px;width:160px" viewBox=') +
          '</div><h3>' +
          p.name +
          '</h3><p>' +
          (p.dims
            ? p.dims.join(' × ') + ' in. Enter the actual packed weight.'
            : 'Enter the actual envelope dimensions and weight.') +
          '</p><a href="#ship/' +
          p.id +
          '">Use in Shipping Form ›</a></article>',
      )
      .join('') +
    '</div></section>' +
    contactBand();
}
function aboutPage(business = false) {
  app.innerHTML =
    editorialHero(
      business ? 'Shipping for Your Business' : 'About Fulfillment',
      business
        ? 'Manage shipment information, labels and delivery records in one place.'
        : 'Six months of connecting senders and receivers as an independent carrier.',
      business ? 'ship' : 'contact',
      business ? 'Create a Shipment' : 'Connect With Us',
    ) +
    '<section class="editorial-section content-width"><div class="about-feature"><div class="about-visual">' +
    measurementArt() +
    '</div><div><h2>' +
    (business ? 'From Your Business to Their Door' : 'Every Package. Every Connection.') +
    '</h2><p>Fulfillment brings package preparation, shipment records and carrier tracking together. Our team has supported customers as a carrier for the past six months.</p><p>Clear shipment information helps senders, recipients and operators follow the same delivery journey.</p><a class="btn" href="#services">Explore Our Services ›</a></div></div></section><section class="editorial-section content-width"><h2 class="section-title">Shipping With Fulfillment</h2>' +
    cardsMarkup([
      ['guide', 'Prepare packages with practical shipping guidance.'],
      ['track', 'Follow recorded pickup, transit and delivery events.'],
      ['contact', 'Get help from the team with shipment arrangements.'],
    ]) +
    '</section>' +
    contactBand();
}
function contactPage(emailOnly = false) {
  app.innerHTML =
    editorialHero(
      emailOnly ? 'Email Fulfillment' : 'Contact Fulfillment',
      'Get help with your shipment, account or shipping arrangements.',
    ) +
    '<section class="editorial-section content-width">' +
    (!emailOnly
      ? '<div class="topic-grid"><article class="topic-card"><h3>Shipment Support</h3><p>Have your tracking number ready so we can identify your package.</p>' +
        linkTo('track', 'Track Your Package') +
        '</article><article class="topic-card"><h3>Email Our Team</h3><p>cityoftrader@gmail.com</p>' +
        linkTo('email', 'Prepare an Email') +
        '</article><article class="topic-card"><h3>Shipping Arrangements</h3><p>Confirm service areas, collection and payment with the carrier team.</p>' +
        linkTo('coverage') +
        '</article></div>'
      : '') +
    '<form class="contact-form" id="contact-compose"><h2>How Can We Help?</h2><label>Topic<select name="topic"><option>Tracking and delivery</option><option>Pickup arrangements</option><option>Shipping services</option><option>Missing or damaged package</option><option>Billing question</option><option>Account support</option></select></label><label>Tracking number (optional)<input name="tracking" maxlength="100" autocomplete="off"></label><label>Your message<textarea name="message" required maxlength="3000"></textarea></label><p class="notice">This opens a prepared email in your email app. Review it and press Send there. No message is sent by this form.</p><button class="btn">Open Email Draft ↗</button></form></section>';
  $('#contact-compose').onsubmit = (e) => {
    e.preventDefault();
    const d = new FormData(e.target);
    location.href =
      'mailto:cityoftrader@gmail.com?subject=' +
      encodeURIComponent('Fulfillment: ' + d.get('topic')) +
      '&body=' +
      encodeURIComponent(
        (d.get('tracking') ? 'Tracking number: ' + d.get('tracking') + '\n\n' : '') + d.get('message'),
      );
  };
}
function privacyPage() {
  app.innerHTML =
    editorialHero('Privacy Notice', 'How information is used in the Fulfillment website.') +
    '<div class="content-width editorial-article"><article class="article-main"><h2>Shipment and Account Information</h2><p>Fulfillment stores account details, sender and recipient information, package measurements and shipment events to operate its shipping service. Signed-in customers can access their own shipments; authorized carrier staff can access operational records.</p><h2>Public Tracking</h2><p>Public tracking shows status, event time, facility or city and public notes. It does not show private sender or recipient addresses or phone numbers. When a delivery photo is shared, anyone with the tracking number can view it. A private photo is available only to the sender and authorized carrier staff. Share tracking numbers carefully.</p><h2>Website Storage and Hosting</h2><p>Supabase provides authentication and database hosting. Browser storage keeps you signed in and stores recent tracking and older bookmarks on this device. Choosing Watch package or Save to account stores that bookmark with your account until you remove it. GitHub Pages hosts this website.</p><h2>Contact and Data Requests</h2><p>Contact cityoftrader@gmail.com for account or data requests. Do not include passwords or verification codes in messages.</p></article>' +
    relatedMarkup(['account-help', 'preferences', 'contact']) +
    '</div>';
}
function safetyPage() {
  app.innerHTML =
    editorialHero('Protect Against Fraud', 'Keep your account and shipment information safe.') +
    '<section class="editorial-section content-width"><h2 class="section-title">Check Before You Respond</h2>' +
    cardsMarkup([
      ['track', 'Use this website to verify a Fulfillment tracking number.', 'Check Your Package'],
      ['contact', 'Confirm unexpected payment or delivery messages with our team.', 'Verify a Request'],
      ['account-help', 'Do not share passwords or one-time verification codes.', 'Protect Your Account'],
    ]) +
    '</section>' +
    contactBand();
}

function contentRoute(page, arg) {
  if (contentPages[page]) {
    articlePage(page);
    return true;
  }
  const handlers = {
    support: supportHub,
    'tracking-support': trackingSupport,
    guide: shippingGuide,
    'how-to-ship': howToShip,
    services: servicesPage,
    packaging: packagingPage,
    about: companyPage,
    business: () => aboutPage(true),
    contact: () => contactPage(),
    email: () => contactPage(true),
    privacy: privacyPage,
    safety: safetyPage,
    search: () => searchPage(arg),
    sitemap: () => {
      app.innerHTML =
        editorialHero('Fulfillment Site Map', 'Find shipping tools, support topics and account pages.') +
        '<section class="editorial-section content-width site-map">' +
        Object.keys(pageNames)
          .filter((k) => k !== 'sitemap' && canSeePage(k) && !['proof', 'shipment', 'scan', 'label'].includes(k))
          .map((k) => linkTo(k))
          .join('') +
        '</section>';
    },
  };
  if (handlers[page]) {
    handlers[page]();
    return true;
  }
  return false;
}

// Shared interruptible disclosure motion; native keyboard interaction is retained.
const disclosureMotion = new WeakMap();
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
const disclosureTiming = { duration: 500, easing: 'ease-in-out' };
function smoothDisclosure(panel, opening) {
  if (!panel) return;
  const previous = disclosureMotion.get(panel);
  if (previous?.open === opening) return;
  if (!previous && panel.hidden === !opening) return;
  const style = getComputedStyle(panel);
  const start = {
    height: panel.hidden ? 0 : panel.getBoundingClientRect().height,
    paddingTop: panel.hidden ? '0px' : style.paddingTop,
    paddingBottom: panel.hidden ? '0px' : style.paddingBottom,
    opacity: 1,
  };
  if (previous) {
    previous.animation.onfinish = null;
    previous.animation.cancel();
  }
  panel.hidden = false;
  panel.inert = !opening;
  const natural = getComputedStyle(panel);
  const end = {
    height: opening ? panel.getBoundingClientRect().height : 0,
    paddingTop: opening ? natural.paddingTop : '0px',
    paddingBottom: opening ? natural.paddingBottom : '0px',
    opacity: 1,
  };
  if (motionPreference.matches || !panel.animate) {
    panel.hidden = !opening;
    panel.inert = !opening;
    if (previous) panel.style.overflow = previous.overflow;
    delete panel.dataset.animating;
    disclosureMotion.delete(panel);
    return;
  }
  const overflow = previous?.overflow ?? panel.style.overflow;
  panel.style.overflow = 'hidden';
  panel.dataset.animating = 'true';
  const animation = panel.animate(
    [
      { ...start, height: start.height + 'px' },
      { ...end, height: end.height + 'px' },
    ],
    disclosureTiming,
  );
  disclosureMotion.set(panel, { animation, open: opening, overflow });
  animation.onfinish = () => {
    if (disclosureMotion.get(panel)?.animation !== animation) return;
    panel.hidden = !opening;
    panel.inert = !opening;
    panel.style.overflow = overflow;
    delete panel.dataset.animating;
    disclosureMotion.delete(panel);
  };
}
function smoothDetails(details) {
  if (!details.dataset.expanded) details.dataset.expanded = String(details.open);
  let body = details.querySelector(':scope > .disclosure-body');
  if (!body) {
    body = document.createElement('div');
    body.className = 'disclosure-body';
    const content = document.createElement('div');
    content.className = 'disclosure-content';
    Array.from(details.childNodes)
      .filter((n) => n.nodeName !== 'SUMMARY')
      .forEach((n) => content.append(n));
    body.append(content);
    details.append(body);
    details.dataset.expanded = String(details.open);
  }
  const previous = disclosureMotion.get(details);
  if (previous) clearTimeout(previous.timer);
  const opening = details.dataset.expanded !== 'true';
  if (!details.open) {
    details.open = true;
    body.getBoundingClientRect();
  }
  details.dataset.expanded = String(opening);
  details.querySelector('summary').setAttribute('aria-expanded', String(opening));
  body.inert = !opening;
  const finish = () => {
    details.open = opening;
    delete details.dataset.animating;
    disclosureMotion.delete(details);
  };
  if (motionPreference.matches) {
    finish();
    return;
  }
  details.dataset.animating = 'true';
  const timer = setTimeout(finish, 500);
  disclosureMotion.set(details, { open: opening, timer });
}
document.addEventListener('click', (event) => {
  const summary = event.target.closest('summary');
  if (!summary || !summary.parentElement.matches('details') || event.target.closest('a,button,input')) return;
  event.preventDefault();
  smoothDetails(summary.parentElement);
});
function retireSiteOverlay(overlay, immediate = false) {
  if (!overlay) return;
  overlay.inert = true;
  overlay.setAttribute('aria-hidden', 'true');
  overlay.removeAttribute('id');
  if (!immediate && releaseMotion) {
    motionEngine.to(overlay, {
      opacity: 0,
      duration: 0.15,
      ease: 'power1.out',
      onComplete: () => overlay.remove(),
    });
  } else overlay.remove();
}

const accountButton = document.getElementById('account-link'),
  accountPopover = document.getElementById('account-popover');
function closeAccountMenu() {
  smoothDisclosure(accountPopover, false);
  accountButton.setAttribute('aria-expanded', 'false');
}
accountButton.onclick = () => {
  closeSitePanel();
  if (session) {
    location.hash = 'account';
    return;
  }
  const opening = accountButton.getAttribute('aria-expanded') !== 'true';
  smoothDisclosure(accountPopover, opening);
  accountButton.setAttribute('aria-expanded', String(opening));
};
document.addEventListener('click', (e) => {
  if (!e.target.closest('.account-menu')) closeAccountMenu();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !accountPopover.hidden) {
    closeAccountMenu();
    accountButton.focus();
  }
});
accountPopover.querySelectorAll('a').forEach((a) => (a.onclick = closeAccountMenu));
window.addEventListener('hashchange', () => {
  closeModal();
  route();
});
db.auth.onAuthStateChange((event, s) => {
  if (!applyAccountSignal(event, s)) return;
  updateAccountHeader();
  if (event === 'PASSWORD_RECOVERY') {
    recoveryReady = true;
    authCallbackIssue = '';
    location.hash = 'reset-password';
  }
});

function carrierScene() {
  return '<svg viewBox="0 0 640 390" role="img" aria-label="Illustration of Fulfillment packages and a delivery van"><defs><linearGradient id="scene-sky" x2="0" y2="1"><stop stop-color="#b9dce4"/><stop offset="1" stop-color="#edf3ed"/></linearGradient></defs><path fill="url(#scene-sky)" d="M0 0h640v390H0z"/><circle cx="530" cy="68" r="38" fill="#fff4bf"/><path d="M0 245 120 170l100 55 170-105 250 115v155H0Z" fill="#a8c9c1"/><path d="M0 285q160-80 320-30t320-15v150H0" fill="#e1e5da"/><path d="M0 335h640" stroke="#bac2bc" stroke-width="3"/><g transform="translate(245 150)"><rect x="0" y="0" width="224" height="135" rx="7" fill="#513326"/><path d="M224 40h57l54 65v30H224Z" fill="#71503a"/><path d="M239 52h34l34 42h-68Z" fill="#c7e7ec"/><path d="M6 109h323v24H6Z" fill="#38261d"/><rect x="18" y="18" width="70" height="76" rx="13" fill="#ffc400"/><text x="37" y="75" font-family="Arial" font-size="60" fill="#351c15" font-weight="bold">F</text><text x="103" y="65" fill="white" font-family="Arial" font-size="19">Fulfillment</text><circle cx="60" cy="139" r="28" fill="#343532"/><circle cx="60" cy="139" r="13" fill="#b5bbb7"/><circle cx="278" cy="139" r="28" fill="#343532"/><circle cx="278" cy="139" r="13" fill="#b5bbb7"/></g><g transform="translate(40 235)"><path d="m0 20 75-24 80 25-76 28Z" fill="#dfb576"/><path d="m0 20 79 29v91L0 107Z" fill="#bd8c4d"/><path d="m79 49 76-28v90l-76 29Z" fill="#a36f37"/><path d="m32 10 80 28 18-6-80-28Z" fill="#f0d7a9"/><rect x="13" y="48" width="40" height="43" rx="4" fill="#351c15"/><text x="23" y="81" font-size="30" font-family="Arial" font-weight="bold" fill="#ffc400">F</text></g><g fill="#39785e"><path d="m600 135-30 70h60z"/><path d="m600 173-38 80h76z"/></g><path d="M600 245v50" stroke="#79563b" stroke-width="10"/></svg>';
}
function splitHero(title, intro, action, label) {
  return (
    '<header class="editorial-hero hero-split"><nav class="crumbs" aria-label="Breadcrumb"><a href="#home">Home</a><span>/</span><a href="#guide">Shipping and Support</a><span>/</span><span aria-current="page">' +
    esc(title) +
    '</span></nav><div class="hero-copy"><h1>' +
    esc(title) +
    '</h1><p>' +
    esc(intro) +
    '</p><a class="btn" href="#' +
    action +
    '">' +
    esc(label) +
    ' ›</a></div><div class="hero-art">' +
    carrierScene() +
    '</div></header>'
  );
}
function companyPage() {
  app.innerHTML =
    '<section class="content-width"><h1 class="company-heading">Connecting people through every delivery.</h1><div class="company-story">' +
    carrierScene() +
    '<article class="story-copy"><p class="eyebrow">Our Company</p><h2>Six months of serving senders and receivers.</h2><p>Fulfillment is an independent carrier bringing shipment preparation, labels and recorded delivery updates into one place.</p><a class="btn" href="#services">Explore Our Services ›</a></article></div></section><section class="company-facts"><h2 class="section-title">Built Around Your Shipment</h2><div class="carrier-facts"><div><strong>6 Months</strong><p>Supporting customers as a carrier</p></div><div><strong>One Place</strong><p>Shipment details, labels and tracking</p></div><div><strong>Every Step</strong><p>Recorded carrier updates</p></div></div></section><section class="editorial-section content-width"><h2 class="section-title">Get to Know Fulfillment</h2>' +
    cardsMarkup([
      ['business', 'Shipping tools for your business and your customers.'],
      ['guide', 'Practical preparation guidance for your next parcel.'],
      ['contact', 'Contact the team about shipping and delivery arrangements.'],
    ]) +
    '</section>';
}

const navigationGroups = [
  ['Quick Tools', [['Quick Tools', ['track', 'quote', 'ship', 'pickup']]]],
  ['Send', [['Send', ['ship', 'quote', 'packaging', 'guide']]]],
  ['Receive', [['Receive', ['track', 'shipments', 'delivery-change', 'returns']]]],
  ['Shop', [['Shop', ['packaging']]]],
  ['Business', [['Business', ['business', 'services', 'contact']]]],
  ['Help', [['Help', ['support', 'tracking-support', 'claims', 'account-help']]]],
];
let openPanel = null;
function closeSitePanel(restore = false, immediate = false) {
  if (!openPanel) return;
  const opener =
    openPanel === 'menu' ? document.getElementById('menu-open') : document.getElementById('search-open');
  retireSiteOverlay(document.getElementById('site-overlay'), immediate);
  document.body.classList.remove('drawer-open');
  app.inert = false;
  document.querySelector('.foot').inert = false;
  document.getElementById('menu-open').textContent = '☰';
  document.getElementById('menu-open').setAttribute('aria-expanded', 'false');
  document.getElementById('search-open').setAttribute('aria-expanded', 'false');
  document.getElementById('menu-open').setAttribute('aria-label', 'Open navigation menu');
  openPanel = null;
  if (restore) opener.focus();
}
function openSitePanel(kind) {
  if (openPanel === kind) {
    closeSitePanel(true);
    return;
  }
  closeSitePanel(false, true);
  closeAccountMenu();
  openPanel = kind;
  const navBottom = document.querySelector('.nav').getBoundingClientRect().bottom;
  document.documentElement.style.setProperty('--nav-bottom', navBottom + 'px');
  const overlay = document.createElement('div');
  overlay.id = 'site-overlay';
  overlay.className = 'site-overlay' + (kind === 'search' ? ' search-overlay' : '');
  overlay.innerHTML =
    kind === 'menu'
      ? '<nav class="site-drawer" aria-label="Full site navigation">' +
        navigationGroups
          .map(
            ([name, groups], i) =>
              '<section class="drawer-group"><button class="drawer-toggle" aria-expanded="false" aria-controls="drawer-group-' +
              i +
              '">' +
              name +
              '</button><div class="drawer-links" id="drawer-group-' +
              i +
              '" hidden>' +
              groups
                .map(([heading, ids]) => '<h3>' + heading + '</h3>' + ids.map((id) => linkTo(id)).join(''))
                .join('') +
              '</div></section>',
          )
          .join('') +
        (session && role === 'admin' ? '<a class="drawer-direct" href="#operations">Manage Tracking</a>' : '') +
        '<a class="drawer-direct" href="#support">Support</a><p class="drawer-locale">United States · English</p></nav>'
      : '<section class="site-drawer search-drawer" aria-label="Website search"><button class="close-search" aria-label="Close search">×</button><form><label for="global-search">What are you looking for?</label><div class="search-line"><input id="global-search" aria-label="Track a package or search" name="query" required placeholder="Track a package or search" autocomplete="off"><button class="btn">Search ' +
        glyph('search', 17) +
        '</button></div><div class="search-suggestions">' +
        ['track', 'packaging', 'contact', 'delivery-change', 'claims', 'pickup', 'returns', 'account-help']
          .map((id) => linkTo(id))
          .join('') +
        '</div></form></section>';
  document.body.appendChild(overlay);
  animateDrawer(overlay.querySelector('.site-drawer'));
  document.body.classList.add('drawer-open');
  app.inert = true;
  document.querySelector('.foot').inert = true;
  overlay.onclick = (e) => {
    if (e.target === overlay || e.target.closest('a')) closeSitePanel();
  };
  if (kind === 'menu') {
    document.getElementById('menu-open').textContent = '×';
    document.getElementById('menu-open').setAttribute('aria-label', 'Close navigation menu');
    document.getElementById('menu-open').setAttribute('aria-expanded', 'true');
    overlay.querySelectorAll('.drawer-toggle').forEach(
      (b) =>
        (b.onclick = () => {
          const opening = b.getAttribute('aria-expanded') !== 'true';
          overlay.querySelectorAll('.drawer-toggle').forEach((t) => {
            const show = t === b && opening;
            t.setAttribute('aria-expanded', String(show));
            smoothDisclosure(document.getElementById(t.getAttribute('aria-controls')), show);
          });
        }),
    );
    overlay.querySelector('button').focus();
  } else {
    document.getElementById('search-open').setAttribute('aria-expanded', 'true');
    overlay.querySelector('.close-search').onclick = () => closeSitePanel(true);
    liveSearch(overlay);
    overlay.querySelector('input').focus();
  }
}
function initSiteNavigation() {
  document.querySelector('.skip').onclick = (e) => {
    e.preventDefault();
    app.focus();
    app.scrollIntoView({ block: 'start' });
  };
  document.getElementById('menu-open').setAttribute('aria-expanded', 'false');
  document.getElementById('menu-open').onclick = () => openSitePanel('menu');
  document.getElementById('search-open').onclick = () => openSitePanel('search');
  document.addEventListener('keydown', (e) => {
    if (!openPanel) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeSitePanel(true);
    }
    if (e.key === 'Tab') {
      const nodes = [
        ...document.querySelectorAll('.nav button,.site-overlay a,.site-overlay button,.site-overlay input'),
      ].filter((n) => n.offsetParent !== null);
      const first = nodes[0],
        last = nodes[nodes.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });
  window.addEventListener('hashchange', () => closeSitePanel());
  document.addEventListener('click', (e) => {
    if (openPanel === 'search' && !e.target.closest('.search-drawer') && !e.target.closest('#search-open'))
      closeSitePanel();
  });
  window.addEventListener('resize', () => {
    if (openPanel)
      document.documentElement.style.setProperty(
        '--nav-bottom',
        document.querySelector('.nav').getBoundingClientRect().bottom + 'px',
      );
  });
  renderFooter();
}

initSiteNavigation();

document
  .querySelectorAll('[data-page-label]')
  .forEach((a) => (a.textContent = pageNames[a.dataset.pageLabel] || a.dataset.pageLabel));
const primaryGroups = [...document.querySelectorAll('.primary-group')];
function closePrimary(except) {
  primaryGroups.forEach((g) => {
    if (g === except) return;
    g.querySelector('button').setAttribute('aria-expanded', 'false');
    smoothDisclosure(g.querySelector('.primary-panel'), false);
  });
}
primaryGroups.forEach((g) => {
  const b = g.querySelector('button'),
    p = g.querySelector('.primary-panel');
  let timer;
  const open = () => {
    clearTimeout(timer);
    closePrimary(g);
    closeAccountMenu();
    closeSitePanel();
    b.setAttribute('aria-expanded', 'true');
    smoothDisclosure(p, true);
  };
  b.onclick = () => {
    clearTimeout(timer);
    b.getAttribute('aria-expanded') === 'true' ? closePrimary() : open();
  };
  g.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'mouse' && matchMedia('(min-width:1100px)').matches) timer = setTimeout(open, 160);
  });
  g.addEventListener('pointerleave', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!g.contains(document.activeElement)) closePrimary();
    }, 140);
  });
  g.addEventListener('focusout', (e) => {
    if (!g.contains(e.relatedTarget)) closePrimary();
  });
  g.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closePrimary();
      b.focus();
    }
    if (e.key === 'ArrowDown' && e.target === b) {
      e.preventDefault();
      open();
      p.querySelector('a').focus();
    }
  });
});
document.addEventListener('click', (e) => {
  if (!e.target.closest('.primary-group')) closePrimary();
});
window.addEventListener('hashchange', () => {
  closePrimary();
  closeAccountMenu();
});

/* Language preference only: page translation is intentionally not enabled. */
const languageToggle = document.getElementById('language-toggle'),
  languageOptions = document.getElementById('language-options'),
  languagePicker = languageToggle.parentElement;
const languageNames = { en: 'English', es: 'Español', zh: '简体中文' };
let languageCloseTimer, languageOpenTimer, languageMotion;
function animateLanguage(open) {
  languageMotion?.cancel();
  languageMotion = null;
  languageToggle.setAttribute('aria-expanded', String(open));
  languageOptions.inert = !open;
  if (open) languageOptions.hidden = false;
  if (languageOptions.hidden) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    languageOptions.hidden = !open;
    return;
  }
  const animation = languageOptions.animate(
    open
      ? [
          { opacity: 0, transform: 'translateY(-4px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ]
      : [
          { opacity: 1, transform: 'translateY(0)' },
          { opacity: 0, transform: 'translateY(-3px)' },
        ],
    { duration: open ? 220 : 160, easing: 'cubic-bezier(.22,1,.36,1)' },
  );
  languageMotion = animation;
  animation.onfinish = () => {
    if (languageMotion !== animation) return;
    languageOptions.hidden = !open;
    languageMotion = null;
  };
}
function closeLanguage() {
  clearTimeout(languageOpenTimer);
  clearTimeout(languageCloseTimer);
  animateLanguage(false);
}
function openLanguage() {
  clearTimeout(languageOpenTimer);
  clearTimeout(languageCloseTimer);
  closeAccountMenu();
  closePrimary();
  animateLanguage(true);
}
function chooseLanguage(code) {
  if (!languageNames[code]) code = 'en';
  document.getElementById('language-label').textContent = languageNames[code];
  languageToggle.setAttribute('aria-label', 'Language: ' + languageNames[code]);
  languageOptions
    .querySelectorAll('button')
    .forEach((b) => b.setAttribute('aria-checked', String(b.dataset.language === code)));
  try {
    localStorage.setItem('fulfillment.languagePreference', code);
  } catch {}
  closeLanguage();
}
let initialLanguage = 'en';
try {
  initialLanguage = localStorage.getItem('fulfillment.languagePreference') || 'en';
} catch {}
chooseLanguage(initialLanguage);
languageToggle.onclick = () => {
  clearTimeout(languageOpenTimer);
  languageToggle.getAttribute('aria-expanded') === 'true' ? closeLanguage() : openLanguage();
};
languagePicker.addEventListener('pointerenter', (e) => {
  if (e.pointerType === 'mouse') {
    clearTimeout(languageCloseTimer);
    languageOpenTimer = setTimeout(openLanguage, 120);
  }
});
languagePicker.addEventListener('pointerleave', () => {
  clearTimeout(languageOpenTimer);
  languageCloseTimer = setTimeout(() => {
    if (!languagePicker.contains(document.activeElement)) closeLanguage();
  }, 140);
});
languageOptions.querySelectorAll('button').forEach(
  (b) =>
    (b.onclick = () => {
      chooseLanguage(b.dataset.language);
      languageToggle.focus();
    }),
);
languagePicker.addEventListener('focusout', (e) => {
  if (!languagePicker.contains(e.relatedTarget)) closeLanguage();
});
languagePicker.addEventListener('keydown', (e) => {
  const items = [...languageOptions.querySelectorAll('button')],
    index = items.indexOf(document.activeElement);
  if (e.key === 'Escape') {
    e.preventDefault();
    closeLanguage();
    languageToggle.focus();
  } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
    e.preventDefault();
    openLanguage();
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? items.length - 1
          : index < 0
            ? e.key === 'ArrowUp'
              ? items.length - 1
              : 0
            : (index + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length;
    items[next].focus();
  }
});
document.addEventListener('click', (e) => {
  if (!languagePicker.contains(e.target)) closeLanguage();
});
window.addEventListener('hashchange', closeLanguage);

try {
  const { data } = await db.auth.getSession();
  session = data.session;
  if (session) await syncAccountType();
} catch {}
if (initialAuthError) {
  authCallbackIssue = initialAuthError;
  history.replaceState(null, '', location.pathname + location.search + '#reset-password');
} else if (initialAuthType === 'recovery') {
  history.replaceState(null, '', location.pathname + location.search + '#reset-password');
} else if (initialAuthType === 'signup' && session) {
  history.replaceState(null, '', location.pathname + location.search + '#auth-confirmed');
}
if (!location.hash && !initialAuthType && !initialAuthError) {
  const q = new URLSearchParams(location.search),
    t = normalizeTracking(q.get('tracking'));
  if (trackingID(t)) {
    q.delete('tracking');
    history.replaceState(null, '', location.pathname + (q.size ? '?' + q.toString() : '') + '#track/' + t);
  }
}
await route();
