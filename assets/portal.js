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
    .map((x, i, a) =>
      i > 0 && i < a.length - 1 && ['of', 'for', 'and', 'to', 'by', 'in'].includes(x)
        ? x
        : x[0]?.toUpperCase() + x.slice(1),
    )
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
const money = (a, c) => new Intl.NumberFormat('en-US', { style: 'currency', currency: c || 'USD' }).format(a);
const $ = (s) => app.querySelector(s);
const all = (s) => [...app.querySelectorAll(s)];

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
const publicCompany = {
  name: 'Fulfillment',
  operatingSince: '2025-11-08',
  url: 'https://fulfilment.site',
  street: '7901 4th St N, Ste 18005',
  city: 'St. Petersburg, FL 33702',
  locality: 'St. Petersburg',
  state: 'FL',
  zip: '33702',
  phone: '+1 (727) 225-5768',
  tel: '+17272255768',
  email: 'support@fulfilment.site',
  domainEmail: 'domain@fulfilment.site',
  inboxActive: false,
};
const publicPages = {
  home: {
    path: '/',
    title: 'Fulfillment | US Parcel Carrier, Shipping & Package Tracking',
    description:
      'Ship a package in the United States with Fulfillment. Create a shipping label, request a pickup or track a package from the first scan to delivery.',
  },
  track: {
    path: '/tracking/',
    title: 'Track a Package | Fulfillment Tracking',
    description:
      'Track up to 25 Fulfillment packages without signing in. Enter tracking numbers or scan a label to see the latest recorded location and shipment history.',
  },
  services: {
    path: '/shipping-services/',
    title: 'US Shipping Services | Fulfillment',
    description:
      'Compare Standard and Express shipping, review package measurements and choose a delivery service for your US shipment.',
  },
  coverage: {
    path: '/service-area/',
    title: 'US Service Area | Fulfillment',
    description:
      'Check pickup and destination ZIP Codes for domestic package delivery. Review US service coverage and request help with a specific route.',
  },
  pickup: {
    path: '/pickup/',
    title: 'Request a Package Pickup | Fulfillment',
    description:
      'Prepare a package for pickup, request a collection window and learn what to expect when your shipment is collected.',
  },
  business: {
    path: '/business-shipping/',
    title: 'Business Shipping | Fulfillment',
    description:
      'Organize US business shipments, pickup addresses, order references and delivery tracking in your Fulfillment account.',
  },
  about: {
    path: '/about/',
    title: 'About Fulfillment | US Parcel Carrier Since 2025',
    description:
      'Our business began on November 8, 2025. Learn about Fulfillment package pickup and delivery in the United States and find our phone number and mailing address.',
  },
  contact: {
    path: '/contact/',
    title: 'Contact Fulfillment | Customer Support',
    description:
      'Call Fulfillment at +1 (727) 225-5768 or send a private message about a shipment, pickup or delivery. Find our business mailing address in St. Petersburg, Florida.',
  },
  support: {
    path: '/support/',
    title: 'Help Center | Fulfillment',
    description:
      'Find answers about sending a package, tracking a delivery, reporting damage and getting help with your Fulfillment account.',
  },
  guide: {
    path: '/shipping-guide/',
    title: 'Shipping Guide | Fulfillment',
    description:
      'Learn how to prepare your parcel, choose packaging, measure your shipment and attach a shipping label before pickup.',
  },
  'how-to-ship': {
    path: '/how-to-ship/',
    title: 'How to Ship a Package | Fulfillment',
    description:
      'Follow the steps to create a US shipment, print your label, prepare the package for pickup and share tracking with the recipient.',
  },
  returns: {
    path: '/returns/',
    title: 'Returning a Package | Fulfillment',
    description:
      'Check return instructions, prepare the correct label and follow the progress of a return shipment with Fulfillment.',
  },
  'tracking-support': {
    path: '/tracking-help/',
    title: 'Package Tracking Help | Fulfillment',
    description:
      'Find your tracking number, understand the latest scan and get help with missing updates or a package marked delivered.',
  },
  'proof-help': {
    path: '/delivery-photos/',
    title: 'Delivery Photos and Proof of Delivery | Fulfillment',
    description:
      'Learn when a delivery photo is available, how to view proof of delivery and what to do if you cannot find your package.',
  },
  privacy: {
    path: '/privacy/',
    title: 'Privacy Notice | Fulfillment',
    description:
      'Learn how Fulfillment handles shipment details, contact information, delivery photos and account data.',
  },
  safety: {
    path: '/fraud-prevention/',
    title: 'Protect Yourself from Shipping Fraud | Fulfillment',
    description:
      'Check a delivery message before following a link, protect your account and report suspicious requests to Fulfillment.',
  },
};
function pageSchema(key) {
  const c = publicCompany,
    base = c.url + '/',
    page = publicPages[key],
    url = c.url + page.path;
  const entity = { '@id': base + '#carrier' },
    site = { '@id': base + '#website' },
    service = { '@id': base + '#parcel-service' };
  const us = { '@type': 'Country', name: 'United States' };
  const contactPoint = {
    '@type': 'ContactPoint',
    contactType: 'Customer support',
    telephone: c.tel,
    url: c.url + publicPages.contact.path,
    areaServed: 'US',
    availableLanguage: 'English',
  };
  if (c.inboxActive) contactPoint.email = c.email;
  const organization = {
    '@type': 'Organization',
    ...entity,
    name: c.name,
    url: base,
    logo: base + '/assets/fulfillment.svg',
    telephone: c.tel,
    description:
      'Fulfillment provides domestic parcel pickup, shipping, package tracking and delivery in the United States.',
    areaServed: us,
    contactPoint,
    address: {
      '@type': 'PostalAddress',
      streetAddress: c.street,
      addressLocality: c.locality,
      addressRegion: c.state,
      postalCode: c.zip,
      addressCountry: 'US',
    },
  };
  const type = key === 'contact' ? 'ContactPage' : key === 'about' ? 'AboutPage' : 'WebPage';
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organization,
      { '@type': 'WebSite', ...site, name: c.name, url: base, inLanguage: 'en-US', publisher: entity },
      {
        '@type': 'Service',
        ...service,
        name: 'Fulfillment US Parcel Delivery',
        serviceType: 'Domestic parcel shipping and delivery',
        areaServed: us,
        provider: entity,
        url: c.url + publicPages.services.path,
      },
      {
        '@type': type,
        '@id': url + '#webpage',
        url,
        name: page.title,
        description: page.description,
        inLanguage: 'en-US',
        isPartOf: site,
        publisher: entity,
        about: type === 'WebPage' ? service : entity,
      },
    ],
  };
}
// Native public links are usable without JavaScript. The old #route links still
// use the in-page router, including authenticated workflows and private lookups.
function requestedPage() {
  const path = Object.keys(publicPages).find((key) => publicPages[key].path === location.pathname);
  const fragment = location.hash.slice(1);
  if (!fragment || fragment === 'app') return [path || 'home', ''];
  return fragment.split('/');
}
function setPageInformation(page, arg) {
  const key = page || 'home';
  const item = !arg && Object.hasOwn(publicPages, key) ? publicPages[key] : null;
  const title =
    item?.title || (Object.hasOwn(pageNames, page) ? pageNames[page] : 'Ship & Track') + ' | Fulfillment';
  document.title = title;
  const set = (selector, value) => {
    const tag = document.head.querySelector(selector);
    if (tag) tag.content = value;
  };
  const description = item?.description || 'Manage your Fulfillment shipments and account.';
  set('meta[name="robots"]', item ? 'index,follow,max-image-preview:large' : 'noindex,nofollow');
  set('meta[name="description"]', description);
  set('meta[property="og:description"]', description);
  set('meta[name="twitter:description"]', description);
  set('meta[property="og:title"]', title);
  set('meta[name="twitter:title"]', title);
  const url = publicCompany.url + (item?.path || '/');
  set('meta[property="og:url"]', url);
  const canonical = document.head.querySelector('link[rel="canonical"]');
  if (canonical) canonical.href = url;
  const data = document.getElementById('page-data');
  if (data) data.textContent = item ? JSON.stringify(pageSchema(key)) : '{}';
}
function publicLinks(container) {
  for (const a of container.querySelectorAll('a[href^="#"]')) {
    const id = a.getAttribute('href').slice(1);
    if (Object.hasOwn(publicPages, id) && !a.hasAttribute('data-login-return'))
      a.setAttribute('href', publicPages[id].path);
  }
}

// Timeout only reads and the idempotent reservation. Other mutations keep their
// original semantics. Realtime packets invalidate data; never trust packet content.
const boundedOperations = new Set([
  'track',
  'track_packages',
  'workspace',
  'shipment',
  'operator_role',
  'is_trial',
  'account_summary',
  'watchlist',
  'member_proof',
  'public_delivery_photos',
  'delivery_photos',
  'quote',
  'reserve',
  'reservation_status',
  'review_charge',
]);
async function rpc(name, args = {}) {
  const limited = boundedOperations.has(name) && typeof AbortController === 'function';
  const controller = limited ? new AbortController() : null;
  const timer = limited ? setTimeout(() => controller.abort(), name === 'reserve' ? 24000 : 14000) : null;
  try {
    let call = db.rpc('fulfillment_' + name, args);
    if (controller && typeof call.abortSignal === 'function') call = call.abortSignal(controller.signal);
    const { data, error, status: code } = await call;
    if (!error) return data;
    const cause = new Error(error.message || 'The service did not respond.');
    cause.temporary = code === 0 || code === 408 || code === 429 || code >= 500 || controller?.signal.aborted;
    if (error.message?.includes('permission denied'))
      cause.message = 'Your account cannot perform this action. Check your sign-in and try again.';
    throw cause;
  } catch (error) {
    if (
      controller?.signal.aborted ||
      error?.temporary ||
      error?.name === 'AbortError' ||
      error instanceof TypeError
    ) {
      const issue = new Error('Connection interrupted. Check your connection and try again.');
      issue.temporary = true;
      throw issue;
    }
    throw error;
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

function checkedTime(now = new Date()) {
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    timeZone: 'America/New_York',
    timeZoneName: 'short',
  }).format(now);
}

// A single scheduler coalesces rapid changes, detects reconnects and does not
// overwrite an in-flight screen update. A manual refresh can always run now.
function liveReads({ isCurrent, read, report, interval = 15000, joined = false }) {
  let busy = false,
    closed = false,
    queued = false,
    timer = null,
    pollTimer = null,
    failures = 0,
    isJoined = joined,
    last = '';
  const active = () => !closed && isCurrent();
  const state = (name) => {
    if (active()) report({ name, last, joined: isJoined });
  };
  const defer = (ms) => {
    clearTimeout(pollTimer);
    if (active()) pollTimer = setTimeout(() => run(false), ms);
  };
  const schedule = (delay = 105) => {
    if (!active() || document.hidden) return;
    if (busy) {
      queued = true;
      return;
    }
    if (timer !== null) return;
    timer = setTimeout(() => {
      timer = null;
      run(false);
    }, delay);
  };
  async function run(manual = false) {
    if (!active()) return;
    if (!manual && document.hidden && last) return;
    if (navigator.onLine === false && !manual) {
      state('offline');
      defer(interval);
      return;
    }
    if (busy) {
      queued = true;
      return;
    }
    clearTimeout(timer);
    timer = null;
    clearTimeout(pollTimer);
    busy = true;
    if (!last || manual) state('checking');
    try {
      const accepted = await read();
      if (accepted === false) return;
      if (!active()) return;
      failures = 0;
      last = checkedTime();
      state(navigator.onLine === false ? 'offline' : 'checked');
    } catch {
      failures++;
      state(navigator.onLine === false ? 'offline' : 'failed');
    } finally {
      busy = false;
      if (active()) {
        const again = queued;
        queued = false;
        if (again && !document.hidden && !failures) schedule(50);
        else defer(failures ? Math.min(30000, 1500 * 2 ** Math.min(5, failures - 1)) : interval);
      }
    }
  }
  const offline = () => state('offline');
  function connection(value) {
    if (!active()) return;
    const was = isJoined;
    isJoined = value === true;
    if (isJoined && !was) schedule();
    if (last && !failures && !busy) state(navigator.onLine === false ? 'offline' : 'checked');
  }
  window.addEventListener('offline', offline);
  return {
    signal: schedule,
    connection,
    run,
    stop: () => {
      closed = true;
      clearTimeout(timer);
      clearTimeout(pollTimer);
      window.removeEventListener('offline', offline);
    },
  };
}
function connectionLabel({ name, last, joined }) {
  const previous = last ? ' Last checked ' + last + '.' : '';
  if (name === 'offline') return 'Offline. Updates will resume when connected.' + previous;
  if (name === 'failed') return 'Update delayed. Retrying automatically.' + previous;
  if (name === 'checking') return 'Checking for updates…';
  return (joined ? 'Live updates' : 'Automatic refresh') + ' · Checked ' + last;
}
function connectionNote(el, state) {
  el.textContent = connectionLabel(state);
  el.classList.toggle('refresh-warning', state.name === 'failed' || state.name === 'offline');
}
function attachReads(feed) {
  const cleanup = routeCleanup;
  onResume = () => feed.signal(0);
  routeCleanup = () => {
    feed.stop();
    cleanup();
  };
}

// Do not treat a failed first lookup as proof that a shipment doesn't exist.
// Only retry reads. An invalid ID or a permissions error needs user action.
function firstReadRetry(version, read) {
  let timer = null,
    attempt = 0,
    closed = false;
  const active = () => !closed && routeVersion === version;
  const resume = () => {
    if (!active() || document.hidden) return;
    clearTimeout(timer);
    read();
  };
  const previous = routeCleanup;
  routeCleanup = () => {
    closed = true;
    clearTimeout(timer);
    previous();
  };
  return {
    succeed() {
      clearTimeout(timer);
      attempt = 0;
      if (onResume === resume) onResume = null;
    },
    fail(error, title, back) {
      if (!active()) return;
      clearTimeout(timer);
      const retry = !!error?.temporary || navigator.onLine === false;
      shell(
        title,
        '<div class="button-row"><button class="btn outline" type="button" id="retry-shipment">Try Again</button>' +
          back +
          '</div>',
      );
      message(retry ? 'Connection interrupted. Retrying automatically.' : error.message);
      $('#retry-shipment').onclick = resume;
      if (retry) {
        onResume = resume;
        timer = setTimeout(resume, Math.min(30000, 1500 * 2 ** Math.min(5, attempt++)));
      } else if (onResume === resume) onResume = null;
    },
  };
}
function checkShipment(s, id) {
  if (
    !s ||
    s.id !== id ||
    !trackingID(s.tracking_number) ||
    !s.sender ||
    !s.recipient ||
    !s.status ||
    !Array.isArray(s.history) ||
    !s.history.length ||
    typeof s.is_test !== 'boolean'
  )
    throw Error('This shipment is unavailable. Check My Shipments and sign in with the correct account.');
  return s;
}

// A cold private channel must be authorized before its first join. Each tab owns
// its current user and every event only requests a fresh, scoped server read.
function privateUpdates(topic, handlers, connection = () => {}) {
  const owner = session?.user?.id,
    version = routeVersion;
  const canJoin = () =>
    owner &&
    session?.user?.id === owner &&
    version === routeVersion &&
    (topic === 'fulfillment-owner:' + owner || (topic === 'fulfillment-ops' && isAdmin()));
  if (!canJoin()) return;
  let closed = false,
    joining = false,
    joined = false,
    channel = null,
    retry = null,
    errors = 0;
  const active = () => !closed && canJoin();
  const release = async () => {
    const previous = channel;
    channel = null;
    if (previous)
      try {
        await db.removeChannel(previous);
      } catch {}
  };
  function failed() {
    if (!active()) return;
    joined = false;
    connection(false);
    if (retry !== null || errors >= 4 || navigator.onLine === false) return;
    const delay = [1200, 3600, 10000, 30000][errors++];
    retry = setTimeout(() => {
      retry = null;
      if (!document.hidden) join();
    }, delay);
  }
  async function join() {
    if (!active() || joining || joined || navigator.onLine === false) return;
    clearTimeout(retry);
    retry = null;
    joining = true;
    try {
      if (channel) await release();
      if (!active()) return;
      const { data, error } = await db.auth.getSession();
      if (!active()) return;
      if (error || data?.session?.user?.id !== owner) {
        failed();
        return;
      }
      // The SDK uses the current tab's stored session. Do not cache or log credentials.
      await db.realtime.setAuth();
      if (!active()) return;
      const current = (channel = db.channel(topic, { config: { private: true } }));
      for (const [event, request] of Object.entries(handlers)) {
        current.on('broadcast', { event }, () => {
          if (active() && channel === current && joined && !document.hidden) request();
        });
      }
      current.subscribe((state) => {
        if (!active() || channel !== current) return;
        if (state === 'SUBSCRIBED') {
          clearTimeout(retry);
          retry = null;
          errors = 0;
          joined = true;
          connection(true);
        } else if (['TIMED_OUT', 'CHANNEL_ERROR', 'CLOSED'].includes(state)) failed();
      });
    } catch {
      failed();
    } finally {
      joining = false;
    }
  }
  function resume() {
    if (!active() || document.hidden || navigator.onLine === false || joined || joining) return;
    errors = 0;
    join();
  }
  const before = routeCleanup;
  routeCleanup = () => {
    closed = true;
    clearTimeout(retry);
    void release();
    document.removeEventListener('visibilitychange', resume);
    window.removeEventListener('online', resume);
    before();
  };
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('online', resume);
  void join();
}

// Only an opaque request UUID goes in tab storage, names, addresses, prices
// and order references remain out of storage. Server lookups are owner-only.
const recentReservations = new Map(),
  inFlightReservations = new Set();
function pendingReservation(owner) {
  if (!owner) return '';
  const memory = recentReservations.get(owner);
  if (memory) return memory;
  try {
    const key = sessionStorage.getItem('fulfillment-reservation:' + owner);
    return key && requestID.test(key) ? key : '';
  } catch {
    return '';
  }
}
function rememberReservation(owner, key) {
  if (!owner || !requestID.test(key)) return;
  recentReservations.set(owner, key);
  try {
    sessionStorage.setItem('fulfillment-reservation:' + owner, key);
  } catch {}
}
function clearReservation(owner, key) {
  if (pendingReservation(owner) !== key) return;
  recentReservations.delete(owner);
  try {
    sessionStorage.removeItem('fulfillment-reservation:' + owner);
  } catch {}
}
function receiptMatches(data) {
  return !!(
    data &&
    typeof data.id === 'string' &&
    requestID.test(data.id) &&
    trackingID(data.tracking_number) &&
    typeof data.is_test === 'boolean'
  );
}
async function readReceipt(owner, key) {
  if (!owner || session?.user?.id !== owner || !requestID.test(key))
    throw Error('Sign in again to check this shipment.');
  const r = await rpc('reservation_status', { p_key: key });
  if (session?.user?.id !== owner) throw Error('Sign in again to check this shipment.');
  if (!['missing', 'processing', 'found'].includes(r?.state) || (r.state === 'found' && !receiptMatches(r)))
    throw Error('The booking response could not be verified. Check My Shipments before retrying.');
  return r;
}
function showReceiptReminder(after) {
  const owner = session?.user?.id,
    key = pendingReservation(owner);
  if (!owner || !key || !after?.isConnected) return;
  const bar = document.createElement('div');
  bar.className = 'receipt-check';
  bar.setAttribute('role', 'status');
  after.after(bar);
  const current = () => bar.isConnected && session?.user?.id === owner && pendingReservation(owner) === key;
  let timer = null,
    checking = false;
  const previous = routeCleanup;
  routeCleanup = () => {
    previous();
    clearTimeout(timer);
  };
  const dismiss = () => {
    if (current()) clearReservation(owner, key);
    bar.remove();
  };
  async function show() {
    if (!current()) {
      bar.remove();
      return;
    }
    if (checking) return;
    checking = true;
    clearTimeout(timer);
    bar.textContent = 'Checking your last shipment request…';
    try {
      const r = await readReceipt(owner, key);
      if (!current()) {
        bar.remove();
        return;
      }
      if (r.state === 'processing' || inFlightReservations.has(owner)) {
        bar.textContent = 'A shipment request is still being processed. Please wait before creating another label.';
        timer = setTimeout(show, 3000);
        return;
      }
      if (r.state === 'found') {
        bar.innerHTML = `<div><strong>Shipment Already Created</strong><p class="number">${esc(r.tracking_number)}</p></div><div class="button-row"><a class="btn outline" href="#shipment/${esc(r.id)}">Open Shipment</a><button type="button" class="plain" data-clear>Dismiss</button></div>`;
        bar.querySelector('a').onclick = dismiss;
        bar.querySelector('[data-clear]').onclick = dismiss;
      } else {
        bar.innerHTML =
          '<span>No label was found for the last request. Check My Shipments before starting again.</span><div class="button-row"><a href="#shipments">My Shipments</a><button type="button" class="plain" data-check>Check Again</button><button type="button" class="plain" data-clear>Dismiss</button></div>';
        bar.querySelector('[data-clear]').onclick = dismiss;
        bar.querySelector('[data-check]').onclick = show;
      }
    } catch {
      if (!current()) return;
      bar.innerHTML =
        '<span>We could not confirm your last request. Please check before creating another label.</span><button type="button" class="plain">Check Again</button>';
      bar.querySelector('button').onclick = show;
    } finally {
      checking = false;
    }
  }
  show();
}
async function submitBooking(button, q) {
  const owner = session?.user?.id,
    key = requestId,
    draft = shipDraft,
    service = selected,
    back = $('#back');
  if (button.disabled || !owner || !draft || !requestID.test(key) || inFlightReservations.has(owner)) return;
  const here = () => button.isConnected && session?.user?.id === owner && requestId === key && draft === shipDraft;
  const stage = (value) => {
    if (here()) button.textContent = value;
  };
  const complete = (s) => {
    if (!receiptMatches(s) || (s.owner_id && s.owner_id !== owner) || s.is_test !== draft.is_test)
      throw Error('Check My Shipments before trying again.');
    if (!here()) return;
    clearReservation(owner, key);
    resetCustomerDraft();
    location.hash = 'shipment/' + s.id;
  };
  const previous = pendingReservation(owner);
  inFlightReservations.add(owner);
  button.disabled = true;
  back.disabled = true;
  button.setAttribute('aria-busy', 'true');
  message('');
  try {
    stage('Checking booking…');
    if (previous) {
      const r = await readReceipt(owner, previous);
      if (!here()) return;
      if (r.state === 'processing')
        throw Error('The previous request is still processing. Wait a moment, then check again.');
      if (r.state === 'found') {
        if (previous === key) {
          complete(r);
          return;
        }
        const area = $('#message');
        area.className = 'notice';
        area.innerHTML = `Your earlier shipment is ready. Check it before creating another label. <a href="#shipment/${esc(r.id)}">Open ${esc(r.tracking_number)}</a> <button type="button" class="plain">Continue with a Different Shipment</button>`;
        area.querySelector('a').onclick = () => clearReservation(owner, previous);
        area.querySelector('button').onclick = () => {
          clearReservation(owner, previous);
          message(
            'The earlier label is saved. Review these details and confirm if you need another shipment.',
            'success',
          );
          stage('Create Shipment');
        };
        area.scrollIntoView({ block: 'center' });
        return;
      }
      if (previous !== key) clearReservation(owner, previous);
    }
    const isTrial = await rpc('is_trial');
    if (!here()) return;
    if (
      isTrial !== draft.is_test ||
      typeof isTrial !== 'boolean' ||
      !draft.sender.payment_ack ||
      q.service_code !== service
    ) {
      if (typeof isTrial === 'boolean') trialMode = draft.is_test = isTrial;
      draft.sender.payment_ack = false;
      paymentShipping();
      message('Review the shipping charge for this account before confirming.');
      return;
    }
    stage('Creating shipment…');
    rememberReservation(owner, key);
    const input = {
      p_sender: draft.sender,
      p_recipient: draft.recipient,
      p_weight: draft.weight,
      p_length: draft.length,
      p_width: draft.width,
      p_height: draft.height,
      p_service: service,
      p_idempotency_key: key,
      p_revision: q.revision,
      p_expected: q.amount,
    };
    let result;
    try {
      result = await rpc('reserve', input);
    } catch (err) {
      if (!err.temporary) {
        clearReservation(owner, key);
        throw err;
      }
      if (!here()) return;
      stage('Checking for your tracking number…');
      const recovered = await readReceipt(owner, key);
      if (recovered.state !== 'found')
        throw Error(
          'We could not confirm this shipment yet. Check again to reuse the same request and prevent a duplicate label.',
        );
      result = recovered;
    }
    complete(result);
  } catch (err) {
    if (!here()) return;
    message(err.message);
    $('#message')?.scrollIntoView({ block: 'center' });
  } finally {
    inFlightReservations.delete(owner);
    if (here()) {
      button.disabled = false;
      back.disabled = false;
      button.removeAttribute('aria-busy');
      stage(pendingReservation(owner) ? 'Check Booking' : 'Retry Create Shipment');
    }
  }
}

// One source of truth for both the keyboard-friendly select and queue shortcuts.
function dispatchFilters(ops, trial) {
  return [
    ...(trial ? [] : [['needs_quote', ops ? 'Needs a Quote' : 'Price Pending']]),
    ['pickup_requested', ops ? 'Pickup Requests' : 'Awaiting Reply'],
    ['pickup_confirmed', 'Confirmed Pickups'],
    ['pickup_today', 'Today’s Pickups'],
    ['pickup_overdue', 'Window Passed'],
  ];
}
function dispatchShortcuts(ops, trial) {
  const choices = dispatchFilters(ops, trial);
  return `<section class="pickup-queue" aria-label="${ops ? 'Dispatch queue' : 'Pickup and pricing'}">
  <div class="queue-heading"><h2>${ops ? 'Dispatch Queue' : 'Pickup and Pricing'}</h2><span>Dates use the pickup time zone.</span></div>
  <div class="queue-tasks" role="group" aria-label="Filter shipping tasks">
  ${choices.map(([k, v]) => `<button type="button" aria-pressed="false" data-state="${k}"><span>${v}</span><strong>–</strong></button>`).join('')}
  </div>
 </section>`;
}
function dispatchNotes(s, ops) {
  const p = s.status === 'label_created' && s.pickup;
  const pieces = [];
  if (p) {
    const line =
      p.state === 'confirmed'
        ? 'Pickup Confirmed' + (p.needs_reply ? (ops ? ' · Needs Reply' : ' · Waiting for Team') : '')
        : p.state === 'open'
          ? 'Pickup Requested'
          : 'Team Replied';
    pieces.push(`<div class="pickup-line"><span class="pickup-label${p.elapsed ? ' expired' : ''}">${p.elapsed ? 'Window Passed · ' + line : p.today ? 'Today · ' + line : line}</span>
     ${dateWindow(p)}
     <a href="#${esc(threadRoute(ops, s.is_test, p.id))}">${ops && (p.needs_reply || p.state === 'open') ? 'Review Request' : p.elapsed ? 'Review Pickup' : 'View Request'} ${glyph('right', 16)}</a></div>`);
  }
  return pieces.join('');
}
function dispatchLinks(s, ops) {
  const code = esc(s.tracking_number);
  if (!ops && s.status === 'label_created' && !s.pickup)
    return `<a href="#requests/pickup~${code}">Request a Pickup</a>`;
  if (ops && s.needs_quote && !s.is_test)
    return `<button type="button" class="plain" data-review-charge="${esc(s.id)}">Review Price</button>`;
  return '';
}
function listService(s) {
  const code = s.service_code;
  if (!code) return '';
  const line = ['standard', 'express'].includes(code) ? 'Fulfillment ' + status(code) : status(code);
  const price = s.is_test
    ? 'Private trial'
    : s.price == null
      ? ['cancelled', 'returned'].includes(s.status)
        ? ''
        : 'Price pending'
      : money(s.price, s.currency);
  return `<span class="service-summary">${esc(line)}${price ? ' · ' + esc(price) : ''}</span>`;
}
function shipmentAction(s, ops) {
  if (!ops) return actionLink('track/' + s.tracking_number, 'Track Package', 'btn outline small-btn');
  return actionLink(
    'scan/' + s.id,
    { delivered: 'View Delivery', returned: 'View History', cancelled: 'View History' }[s.status] ||
      'Update Status',
    'btn outline small-btn',
  );
}
function filterExplanation(filter, ops = false) {
  if (!ops) {
    const customer = {
      needs_quote: 'We’re reviewing your shipping charge. Check the price here or in Shipment Details.',
      pickup_requested:
        'These requests and follow-ups are waiting for our reply. A confirmed pickup keeps its scheduled time.',
      pickup_confirmed: 'These times are confirmed. Tracking will update when the driver records the pickup.',
      pickup_today: 'Pickup windows for today in the local time zone. Check that your time is confirmed.',
      pickup_overdue: 'Your pickup window ended without a recorded pickup. Open the request to contact the team.',
      label_created: 'These labels are ready for pickup. Open an existing request or select Request a Pickup.',
      exception: 'Open your tracking history to see what happened. Contact the team if you need help.',
    };
    return Object.hasOwn(customer, filter) ? customer[filter] : '';
  }
  return (
    {
      needs_quote: 'These shipping charges still need confirmation. No payment has been taken online.',
      pickup_requested:
        'These requests and follow-ups need a reply. A message on a confirmed pickup keeps its scheduled time.',
      pickup_confirmed: 'The team confirmed these times. A pickup scan is still required.',
      pickup_today: 'These windows fall on today’s date in the pickup time zone. Check whether each is confirmed.',
      pickup_overdue:
        'The requested or confirmed time passed without a pickup scan. Check with the driver before updating tracking.',
      label_created: 'These labels have no pickup scan yet. Check the requested window or arrange a pickup.',
      exception: 'Review the latest activity and resolve the issue before moving the shipment forward.',
    }[filter] || ''
  );
}
function validatedQueue(data, trial) {
  if (
    !data ||
    data.trial !== !!trial ||
    !Array.isArray(data.items) ||
    !Number.isInteger(data.total) ||
    data.total < 0 ||
    !data.counts ||
    data.items.length > 25 ||
    !data.items.every(
      (s) =>
        s.is_test === !!trial && trackingID(s.tracking_number) && requestID.test(s.id) && s.recipient && s.sender,
    )
  )
    throw Error('Shipment list could not be verified.');
  return data;
}
function rememberFocus(list) {
  const el = document.activeElement,
    row = el?.closest('.parcel-row');
  if (!row || !list.contains(row)) return () => {};
  const code = row.querySelector('.number')?.textContent;
  const order = Array.from(row.querySelectorAll('a,button')).indexOf(el);
  const label = el?.textContent?.trim();
  return () => {
    const match = Array.from(list.querySelectorAll('.parcel-row')).find(
      (x) => x.querySelector('.number')?.textContent === code,
    );
    const child = match?.querySelectorAll('a,button')[order];
    if (child?.textContent?.trim() === label) child.focus({ preventScroll: true });
    else (match?.querySelector('.number') || $('#refresh-list'))?.focus({ preventScroll: true });
  };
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
  if (shipDraft) {
    if (shipDraft.is_test !== trialMode && shipDraft.sender) shipDraft.sender.payment_ack = false;
    shipDraft.is_test = trialMode;
  }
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
    pendingAddress = null;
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
  phone: '<path d="m6 3 3 4-2 3a15 15 0 0 0 7 7l3-2 4 3v2a2 2 0 0 1-2 2A19 19 0 0 1 2 5a2 2 0 0 1 2-2h2Z"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>',
  outside: '<path d="M14 4h6v6m0-6L9 15m1-10H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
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
  screenMotion,
  usingKeys = false;
window.addEventListener(
  'keydown',
  () => {
    usingKeys = true;
  },
  true,
);
for (const kind of ['pointermove', 'pointerdown'])
  window.addEventListener(
    kind,
    () => {
      usingKeys = false;
    },
    { passive: true, capture: true },
  );
const canMove = () => releaseMotion && !usingKeys && !matchMedia('(prefers-reduced-motion: reduce)').matches;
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
  if (!canMove() || !node) return;
  motionEngine.fromTo(
    node,
    { opacity: 0.45 },
    { opacity: 1, duration: 0.17, overwrite: 'auto', ease: 'power2.out', clearProps: 'opacity' },
  );
}
// Only change the entrance on a new page. A live data refresh never moves a user's work.
let presentedRoute;
function presentScreen() {
  screenMotion?.progress(1).kill();
  const key = document.body.dataset.route;
  const main = app.firstElementChild;
  if (!main || !canMove() || key === presentedRoute || !app.querySelector('h1')) {
    presentedRoute = key;
    return;
  }
  presentedRoute = key;
  const target = app.querySelector(
    '[data-entrance],.journey-book,.desk-head .wide-frame,.auth-main>h1,.track-heading',
  );
  if (!target) return;
  screenMotion = motionEngine
    .timeline({ defaults: { ease: 'power3.out' } })
    .fromTo(target, { opacity: 0.68 }, { opacity: 1, duration: 0.18, clearProps: 'opacity' });
}
const routePaint = new MutationObserver(() => presentScreen());
routePaint.observe(app, { childList: true });
function animateDrawer(node) {
  if (!canMove() || !node) return;
  const from = node.matches('.search-drawer') ? {} : { xPercent: 8 };
  motionEngine.fromTo(
    node,
    { ...from, opacity: 0.2 },
    { opacity: 1, xPercent: 0, y: 0, duration: 0.25, ease: 'power3.out', clearProps: 'opacity,transform' },
  );
}
function copyButton(code) {
  return `<button type="button" class="copy-number" data-copy="${esc(code)}" aria-label="Copy Tracking Number" title="Copy Tracking Number">${glyph('copy', 17)}<span>Copy</span></button>`;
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
        b.setAttribute('aria-label', 'Copy Tracking Number');
      }
    }, 1700);
  } catch {
    const d = modal(
      'Copy Tracking Number',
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
    mobile.setAttribute('aria-label', 'Manage Tracking');
    mobile.title = 'Manage Tracking';
    mobile.innerHTML = glyph('van', 22) + '<span>Manage Tracking</span>';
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
    .on('broadcast', { event: 'shipment_updated' }, () => {
      if (version === routeVersion && !document.hidden) refresh();
    })
    .subscribe((state) => {
      if (state === 'SUBSCRIBED' && version === routeVersion && !document.hidden) refresh();
    });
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
window.addEventListener('pageshow', (e) => {
  if (e.persisted) onResume?.();
});
function afterLeave() {
  onResume = null;
  routeCleanup();
  routeCleanup = () => {};
  closeModal();
  document.onclick = null;
}

let nextAfterLogin = '';
function safeAccountReturn(hash) {
  const match =
    hash === '#email' ||
    /^#(?:operations|shipment|proof|label|scan|settings|shipments|watchlist|track|requests|request-inbox|service-notices|address-book|account)(?:\/[A-Za-z0-9-]{1,55}(?:~[A-Za-z0-9-]{1,55})?)?$/.test(
      hash,
    );
  return match ? hash.slice(1) : '';
}
function showSignInResult(form) {
  if (!form.isConnected || !session?.user) return;
  form.elements.password.value = '';
  const target = shipDraft?.sender && quotes.length ? 'resume' : safeAccountReturn(nextAfterLogin) || 'account';
  nextAfterLogin = '';
  if (location.hash === '#' + target) route();
  else location.replace('#' + target);
}

function detachDialog(layer) {
  const box = layer.querySelector('.modal');
  layer.inert = true;
  if (!canMove() || !box) {
    layer.remove();
    return;
  }
  // Detach from form and dialog queries during the short exit animation.
  layer.classList.add('is-closing');
  layer.setAttribute('aria-hidden', 'true');
  layer.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
  box.removeAttribute('role');
  motionEngine.killTweensOf(box);
  motionEngine.to(layer, {
    opacity: 0,
    duration: 0.145,
    ease: 'power2.out',
    onComplete: () => layer.remove(),
    onInterrupt: () => layer.remove(),
  });
}

// Five original parcel illustrations. These describe the guide, never a shipment's progress.
const deliveryLegs = [
  [
    'label_created',
    'label',
    'Print Your Shipping Label',
    'labels',
    'A tracking number is ready. A driver still needs to collect the parcel.',
    'If you’re sending it, attach the label and arrange pickup. If you’re receiving it, check back after the handoff.',
  ],
  [
    'picked_up',
    'box',
    'See Pickup Details',
    'pickup',
    'A Fulfillment driver has collected the package from the sender.',
    'The pickup entry shows the first handoff. Look for the next stop in the shipment history.',
  ],
  [
    'in_transit',
    'van',
    'Find a Package',
    'where-package',
    'Your package is moving between stops on its way to the delivery address.',
    'Each scan adds a time and location to the history. Long stretches of the route can pass without a new scan.',
  ],
  [
    'out_for_delivery',
    'pin',
    'Missed a Delivery?',
    'delivery-notice',
    'A local driver has your package and is on the way to the delivery address.',
    'Keep the entrance accessible. If the driver cannot reach you, check the latest note for instructions.',
  ],
  [
    'delivered',
    'check',
    'How to See Delivery Photos',
    'proof-help',
    'The driver has recorded a handoff or left the package at its destination.',
    'Review the time and delivery method in tracking. If a photo was shared, select View delivery proof.',
  ],
];
function parcelSketch(x, y, k = 1) {
  return `<g transform="translate(${x} ${y}) scale(${k})">
 <path d="M0 22 57 0l69 17-56 24Z" fill="#ffda94"/>
 <path d="M0 22v66l70 22V41Z" fill="#ecad5a"/><path d="M70 41v69l56-23V17Z" fill="#c78647"/>
 <path d="M24 13 95 31v22l12-5V26L36 8Z" fill="#ffe6b4"/>
 <path d="m10 42 38 10v29L10 70Z" fill="white" stroke-width="1.4"/>
 <g stroke-width="2"><path d="M16 51v11m4-10v11m3-10v11m6-9v11m3-10v11m5-9v11m4-10v11M17 67l16 5M101 86l15-6m-13 0v-9m-3 4 3-4 3 2m7 3v-9m-3 4 3-4 3 2"/></g>
 </g>`;
}
function parcelVan() {
  return `<g class="sketch-subject" stroke-linejoin="round" stroke-linecap="round">
 <ellipse cx="227" cy="214" rx="159" ry="9" fill="#a8c7e6" stroke="none"/>
 <path d="M97 162V91q0-9 9-9h153v115H97Z" fill="#fff"/>
 <path d="M259 105h40q13 0 21 13l23 36 22 7q7 3 7 11v24H259Z" fill="#fdfefe"/>
 <path d="M273 116h25q7 0 11 8l16 27h-52Z" fill="#9fd2f0"/>
 <path d="m285 118-9 14m23-13-19 30m27-25-16 25" stroke="#e9f7ff" stroke-width="4"/>
 <path d="M267 111v73h65v-28m-56 4h12m36-12h11v11" fill="none"/>
 <path d="M97 164h162v21H97Z" fill="#0c3669"/><path d="M96 165h123l-9 12H96Zm132 0h12l-9 12h-13Z" fill="#df1939" stroke="none"/>
 <path d="M98 185h274v13H98Z" fill="#103764"/><path d="M354 169h18v8h-18Z" fill="#ffcc66"/>
 <rect x="359" y="187" width="18" height="10" rx="3" fill="#dfeefa"/>
 <image href="/assets/fulfillment.svg" x="118" y="109" width="121" height="24" preserveAspectRatio="xMidYMid meet"/>
 <path d="M116 146h53m-41 6h29" stroke="#88a8c9" stroke-width="1.75"/>
 ${[147, 320].map((x) => `<g transform="translate(${x} 196)"><circle r="20" fill="#0b2446"/><circle r="10" fill="#dbedff"/><circle r="3" fill="#507fa9"/></g>`).join('')}
 <path d="M56 119h23m-49 16h41m-18 16h33m-22 18h13m-35 0h9" stroke="#517faa" stroke-width="3"/>
 </g>`;
}
function mapPin(x, y, check = false) {
  return `<g class="sketch-pin" transform="translate(${x} ${y})" fill="#da153a"><path d="M0 57C-6 48-23 34-23 21A23 23 0 1 1 23 21C23 34 5 49 0 57Z"/><circle cy="21" r="14" fill="white" stroke="none"/>${check ? '<path d="m-7 21 5 5 10-11" fill="none" stroke-width="4"/>' : '<circle cy="21" r="6" stroke="none" fill="#da153a"/>'}</g>`;
}
function deliverySketch(i) {
  const houses = `<g stroke="#9dbadb" stroke-width="2" fill="#eff7ff">
 <path d="M71 207V103l60-44 53 42v106m-123-99 70-54 59 49M273 208V91l60-43 59 43v117m-130-111 71-54 68 54" />
 <path d="M302 76h16V43h-16v20M117 124h26V96h-26zm199-32h24v28h-24zM109 168h40v39h-40zm195 40v-69h58v69" fill="#c8def3"/>
 <path d="M316 106h24m-12 13V92m-211 18h26m-13-14v27M295 131h74m-260 35h40" fill="none"/></g>`;
  const city = `<g fill="#c2dafa" stroke="none"><path d="M16 210v-64h39v-42h58V62h38V46h13V28h26v18h11v66h29V85h23v61h28V79h40v-24h32V40h5v15h16v75h38v80Z"/><path d="M22 210v-34h54v-64h65v59h165V99h35v61h40v-31h23v81Z" fill="#abc9ec"/>
 <path d="M326 74h9m11 0h9m-29 15h9m11 0h9m-9 16h9M64 121h6m10 0h6m-22 13h6m10 0h6M160 57h7m10 0h7m-24 12h7m10 0h7" stroke="#ecf6ff" stroke-width="6" stroke-linecap="butt"/></g>`;
  const floor =
    '<path d="M13 211h417M26 221h51m227 4h89m-348 9h63m259 2h13" fill="none" stroke="#678bb3" stroke-width="2"/>';
  const cloud =
    '<path d="M22 81h66a12 12 0 0 0-16-11c-7-22-34-14-34 1q-13-1-16 10Zm181-29h53q-3-13-14-10-13-26-27 0-10 0-12 10Z" fill="#fff" stroke="none"/>';
  const trees = `<g fill="#94bce4" stroke="#678db9"><path d="M61 203c-50-8-14-92 1-92s44 85-1 92zm324-8c-50-7-13-90 1-90s46 82-1 90Z"/><path d="M61 211v-54m0 20-12-12m12 25 13-14m311 35v-61m0 19-9-8m10 21 12-14" fill="none"/></g>`;
  let part;
  switch (i) {
    case 0:
      part =
        cloud +
        floor +
        `<g class="sketch-subject">
 <ellipse cx="221" cy="212" rx="162" ry="8" stroke="none" fill="#b2cae6"/>
 <path d="M90 81V45h140v38" fill="white"/><path d="M102 51h116v35H102Z" fill="#c5e1f6"/>
 <rect x="61" y="75" width="194" height="116" rx="15" fill="#5684b3"/><rect x="61" y="75" width="194" height="94" rx="15" fill="#fff"/>
 <path d="M83 128h150v17H83z" fill="#0a2852"/><path d="M96 93h54v17H96Z" fill="#bbe4f5"/>
 <circle cx="227" cy="104" r="6" fill="#d8193a"/><circle cx="206" cy="104" r="6" fill="#d7edff"/>
 <path d="M98 136h121l-20 77H78Z" fill="#fff"/><path d="M110 150h42m-45 8h25m-27 7h58" stroke-width="3"/>
 <path d="M108 180h1m4 0h3m3 0h1m5 0h4m4 0h6m3 0h1m4 0h3m3 0h8m4 0h2m4 0h2m3 0h6m4 0h2" stroke-width="17" stroke-linecap="butt" transform="skewX(-13) translate(37 7)"/>
 ${parcelSketch(226, 83, 1.2)}<path d="M278 44h24m-12-12v24m39 20h18m-9-9v18" stroke="#d8193a" stroke-width="4"/></g>`;
      break;
    case 1:
      part =
        cloud +
        trees +
        floor +
        `<g class="sketch-subject"><path d="m104 77 115-51 118 51v133H104Z" fill="#fff"/>
 <path d="m92 83 1-11 126-56 130 56v11L219 28Z" fill="#143d71"/><path d="M122 209v-106h194v106Z" fill="#406892"/>
 <path d="M122 103h194v36H122z" fill="#d9e9f9"/><path d="M122 115h194m-194 12h194M111 204v-22m216 22v-22" fill="none"/>
 <image x="152" y="57" width="133" height="27" href="/assets/fulfillment.svg"/>${parcelSketch(145, 138, 0.65)}${parcelSketch(213, 105, 0.98)}${parcelSketch(90, 166, 0.45)}<path d="M293 212h71l17-86h14" stroke-width="6" fill="none"/><circle cx="356" cy="215" r="10" fill="#fff"/></g>`;
      break;
    case 2:
      part = city + cloud + floor + parcelVan() + mapPin(387, 40);
      break;
    case 3:
      part =
        houses +
        cloud +
        trees +
        floor +
        `<g transform="translate(-4 48) scale(.78)">${parcelVan()}</g>${mapPin(332, 26)}`;
      break;
    default:
      part =
        cloud +
        trees +
        floor +
        `<g class="sketch-subject">
 <path d="M108 208V30h183v178Z" fill="#fcfdff"/><path d="M122 205V42h155v163Z" fill="#427bb3"/><path d="M137 56h127v52H137Z" fill="#cbebf8"/><path d="M199 57v51m-62-26h127M140 129h64v59h-64Z" fill="none"/>
 <circle cx="258" cy="127" r="6" fill="#ffcb72"/><path d="M90 198h218v13H90Z" fill="#c5d8ef"/>
 ${parcelSketch(222, 115, 0.96)}
 <path d="M98 173c-34 0-36-23-36-29q22 1 33 21-12-41 4-47 18 17 6 44 12-23 28-23 1 32-35 34Z" fill="#548db7"/><path d="M80 174h39l-7 36H87Z" fill="#e88752"/></g>
 ${mapPin(332, 25, true)}`;
  }
  return `<svg aria-hidden="true" focusable="false" class="postal-sketch" viewBox="0 0 442 252" fill="none" stroke="#102f55" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"><path d="M46 210C39 141 84 36 190 22c105-15 190 20 214 188" stroke="none" fill="#d8e9fc"/>${part}</svg>`;
}
function trackingGuide(arg) {
  const data = contentPages.status;
  let current = deliveryLegs.findIndex(([key]) => key === arg);
  if (current < 0) current = 0;
  const issueIndex = ['exception', 'returned', 'cancelled'].indexOf(arg);
  const names = data.sections.slice(0, 5).map(([t]) => t);
  const issues = [
    [
      'Delivery Exception',
      'The driver couldn’t complete a step. Read the event note first. If the driver missed you, you can ask for another attempt.',
      'delivery-notice',
      'Request Redelivery',
    ],
    [
      'Returned to Sender',
      'The parcel is going back to the sender. Check the latest location and contact the sender about a replacement or another shipment.',
      'returns',
      'Return Instructions',
    ],
    [
      'Cancelled',
      'An unused label was cancelled. Ask the sender for a new tracking number if you still expect the parcel.',
      'cancel-shipment',
      'About Cancellations',
    ],
  ];
  app.innerHTML =
    `<section class="journey-guide wide-frame">
   <nav class="crumbs" aria-label="Breadcrumb"><a href="#home">Home</a>${glyph('right', 14)}<a href="#tracking-support">Tracking Help</a>${glyph('right', 14)}<span aria-current="page">Status Guide</span></nav>
   <div class="journey-intro"><div><h1>Tracking Status Explained</h1><p>Choose a step to see what it means and what to do next.</p></div>${actionLink('track', 'Track My Package', 'btn outline')}</div>
   <div class="journey-book">
    <div class="journey-tabs" role="tablist" aria-label="Delivery Stages">${deliveryLegs.map(([, icon], i) => `<button type="button" id="journey-tab-${i}" role="tab" aria-controls="journey-panel-${i}" aria-selected="${i === current}" tabindex="${i === current ? 0 : -1}"><span>${glyph(icon, 23)}</span>${esc(names[i])}</button>`).join('')}</div>
    <div class="journey-stage" id="journey-stage">
     <div class="journey-visual"></div>
     <div class="journey-notes">
      ${deliveryLegs
        .map(
          (
            [, icon, cta, key, meaning, tip],
            n,
          ) => `<section class="journey-copy" id="journey-panel-${n}" role="tabpanel" aria-labelledby="journey-tab-${n}" ${n === current ? '' : 'hidden inert'}>
        <p class="journal-index">Step ${n + 1} of ${names.length}</p><h2>${esc(names[n])}</h2>
        <p>${esc(meaning)}</p><p>${esc(tip)}</p>${actionLink(key, cta)}
      </section>`,
        )
        .join('')}
      <nav aria-label="Guide Controls"><button type="button" data-dir="-1" aria-label="Previous Step">${glyph('arrow', 20)}</button><button type="button" data-dir="1" aria-label="Next Step">${glyph('arrow', 20)}</button></nav>
     </div>
    </div>
   </div>
   <div class="journey-help"><section><h2>Other Tracking Messages</h2>${issues.map(([name, copy, key, label], i) => `<details class="journey-issue" ${i === issueIndex ? 'open' : ''}><summary>${name}${glyph('down', 20)}</summary><div><p>${copy}</p>${actionLink(key, label)}</div></details>`).join('')}</section>
   <aside><h2>Check a Shipment</h2>${deliveryLookup()}<p>Tracking shows the latest recorded scan. All times use US Eastern Time.</p>${actionLink('where-package', 'Where Is My Package?')}</aside></div>
  </section>` + companyBand();
  const tabs = all('.journey-tabs button'),
    stage = $('#journey-stage');
  const panels = all('.journey-copy'),
    sketchBox = stage.querySelector('.journey-visual');
  const paint = (n, animate = false, moveFocus = '') => {
    const dir = n >= current ? 1 : -1;
    current = n;
    tabs.forEach((b, j) => {
      b.setAttribute('aria-selected', String(n === j));
      b.tabIndex = j === n ? 0 : -1;
      panels[j].hidden = n !== j;
      panels[j].inert = n !== j;
    });
    stage.querySelector('[data-dir="-1"]').disabled = n === 0;
    stage.querySelector('[data-dir="1"]').disabled = n === tabs.length - 1;
    sketchBox.innerHTML = deliverySketch(n);
    if (moveFocus) {
      const btn = stage.querySelector('[data-dir="' + moveFocus + '"]:enabled');
      (btn || tabs[n]).focus({ preventScroll: true });
    }
    if (animate && canMove()) {
      const sketch = stage.querySelector('.sketch-subject'),
        pin = stage.querySelector('.sketch-pin');
      const tl = motionEngine.timeline({
        defaults: { ease: 'power3.out', overwrite: 'auto', clearProps: 'opacity,transform' },
      });
      tl.fromTo(panels[n], { opacity: 0.35 }, { opacity: 1, duration: 0.18 }, 0);
      if (sketch) tl.from(sketch, { x: -20 * dir, opacity: 0.35, duration: 0.34 }, 0);
      if (pin) tl.from(pin, { opacity: 0, y: '-=9', duration: 0.24, clearProps: 'opacity' }, 0.12);
    }
  };
  const change = (n) => {
    try {
      history.replaceState(history.state, '', '#status/' + deliveryLegs[n][0]);
    } catch {}
  };
  tabs.forEach((b, i) => {
    b.onclick = () => {
      if (i !== current) {
        paint(i, true);
        change(i);
      }
    };
    b.onkeydown = (e) => {
      const n = {
        Home: 0,
        End: tabs.length - 1,
        ArrowRight: (i + 1) % tabs.length,
        ArrowLeft: (i + tabs.length - 1) % tabs.length,
      }[e.key];
      if (n == null) return;
      e.preventDefault();
      paint(n);
      change(n);
      tabs[n].focus({ preventScroll: true });
    };
  });
  stage.onclick = (e) => {
    const button = e.target.closest('button[data-dir]');
    if (!button || button.disabled) return;
    const n = current + Number(button.dataset.dir);
    paint(n, true, button.dataset.dir);
    change(n);
  };
  paint(current);
  if (issueIndex >= 0) {
    const issue = app.querySelector('.journey-issue[open]');
    requestAnimationFrame(() => {
      if (issue?.isConnected) issue.scrollIntoView({ block: 'center' });
    });
  }
}

// Package diagrams accompany the sizes in the catalog and shipment picker.
function packageArt(type = 'large') {
  const ink = '#12315a',
    seal = '#d61e3b';
  const svg = (art) =>
    `<svg class="pack-model" viewBox="0 0 124 96" fill="none" stroke="${ink}" stroke-linejoin="round" stroke-linecap="round" stroke-width="2" aria-hidden="true"><ellipse cx="62" cy="83" rx="51" ry="6" fill="#dce6f2" stroke="none"/>${art}</svg>`;
  if (type === 'tube')
    return svg(
      `<g transform="rotate(-25 62 50)"><path d="m9 55 10-24h83l11 24-8 10H18Z" fill="#eff7ff"/><path d="M9 55h83l10-24m-10 24 13 10" fill="#bad2ec"/><path d="M32 32h22l-10 22H22Z" fill="${ink}" stroke="none"/><path d="M59 32h6l-10 22h-6Z" fill="${seal}" stroke="none"/><path d="M75 39h13M72 45h12"/></g>`,
    );
  if (type === 'letter')
    return svg(`<g transform="rotate(-9 62 50)"><rect x="12" y="18" width="100" height="62" rx="3" fill="#fdfdff"/><path d="m12 80 43-34h14l43 34Z" fill="#e1edfa"/>
 <path d="M12 18h100L67 54q-5 4-10 0Z" fill="white"/>
 <path d="M26 26h27m-21 6h11" stroke="#9aafc6"/><path d="M78 69h25" stroke="${seal}" stroke-width="5"/></g>`);
  if (type === 'pak')
    return svg(`<g transform="rotate(9 62 50)"><path d="M30 8h65l-3 7q10 36 0 62l3 7H30l3-7q-10-26 0-62Z" fill="#e0edfc"/><path d="M33 15h59M33 77h59m-16-9 8 8m-45-9-6 10"/>
 <path d="M40 19h14v54H40Z" fill="${ink}" stroke="none"/><path d="M57 19h5v54h-5Z" fill="${seal}" stroke="none"/><rect x="68" y="27" height="26" width="17" rx="2" fill="white"/><path d="M72 34h9m-9 5h6"/></g>`);
  const n = type === 'small' ? 24 : type === 'medium' ? 36 : 46;
  return svg(`<g transform="translate(0 ${46 - n})"><path d="M11 20 68 4l45 17-57 19Z" fill="white"/><path d="M11 20v${n}l45 18V40Z" fill="#b5d0eb"/><path d="M56 40v${n - 2}l57-17V21Z" fill="#e1edf9"/>
 <path d="m30 15 45 18v${n - 2}l12-4V30L42 12Z" fill="${ink}" stroke="none"/>
 <path d="M91 30v${n - 3}l5-2V28Z" stroke="none" fill="${seal}"/><path d="m18 32 21 8v12l-21-8Z" fill="white" stroke-width="1.5"/><path d="m22 37 12 5m-12-1 8 3" stroke-width="1.4"/></g>`);
}

// Desktop and mobile use the same inventory and a single accessible link per destination.
const navNotes = {
  track: ['pin', 'Use a number or scan a label'],
  ship: ['box', 'Get a label for a US shipment'],
  quote: ['calculator', 'Compare weight and dimensions'],
  pickup: ['calendar', 'Plan a driver handoff'],
  zip: ['search', 'Find a US city by ZIP code'],
  shipments: ['label', 'View details and print a label'],
  requests: ['file', 'Follow up with our team'],
  'address-book': ['user', 'Save addresses for next time'],
  'how-to-ship': ['file', 'From packaging to pickup'],
  returns: ['undo', 'Send a parcel back'],
  restricted: ['stop', 'Review before packing'],
  watchlist: ['bookmark', 'Revisit your saved packages'],
  'proof-help': ['camera', 'See where to find a handoff photo'],
  'where-package': ['pin', 'Understand the most recent scan'],
  'delivery-change': ['edit', 'Ask about a change in transit'],
  'delivery-notice': ['calendar', 'Request another attempt'],
  claims: ['file', 'Report a delivery issue'],
  packaging: ['box', 'Compare package types and sizes'],
  packing: ['check', 'Work through a packing checklist'],
  measurements: ['calculator', 'Weigh and measure a parcel'],
  labels: ['label', 'Prepare and attach your label'],
  business: ['box', 'Plan recurring shipments'],
  services: ['van', 'Compare Standard and Express'],
  coverage: ['pin', 'Check a US destination'],
  billing: ['file', 'Review a shipment charge'],
  about: ['user', 'How Fulfillment delivers in the US'],
  contact: ['mail', 'Get help with a shipment or account'],
  support: ['help', 'Search common questions'],
  'tracking-support': ['pin', 'Find a tracking update'],
  'account-help': ['user', 'Get help with signing in'],
  alerts: ['clock', 'See current service notices'],
  privacy: ['file', 'Read about your information'],
  'address-guide': ['mail', 'Write a US Shipping Address'],
  safety: ['stop', 'Stay safe online'],
  international: ['pin', 'Domestic shipping routes'],
  'cancel-shipment': ['stop', 'Close an unused label'],
  preferences: ['bookmark', 'Choose what to save'],
  status: ['history', 'See each step of the journey'],
  guide: ['file', 'Explore the shipping guide'],
};
const navStories = [
  [],
  ['packaging', 'Compare Packaging', 'Check the dimensions of each box, envelope and tube before you ship.'],
  ['status', 'Tracking Guide', 'See what each scan means, from pickup through delivery.'],
  ['ship', 'Use Your Own Box', 'Enter the outside dimensions and weight of your packed box to get started.'],
  ['how-to-ship', 'Shipping Guide', 'Prepare a package, create a label and arrange a pickup.'],
  ['where-package', 'Where Is My Package?', 'Use your latest tracking update to decide what to do next.'],
];
function refreshAccountMenu(user) {
  const old = document.querySelector('#account-popover');
  if (!old) return;
  const mode = !user ? 'guest' : isAdmin() ? 'admin' : 'member';
  if (old.dataset.mode === mode) return;
  if (old.dataset.mode && !old.hidden) closeAccountMenu();
  old.dataset.mode = mode;
  if (!user) {
    old.innerHTML = `<h2>Welcome to Fulfillment</h2><p>Sign in to print labels, manage shipments and follow your watchlist.</p>
 <a class="btn" href="#sign-in">Sign In</a><a class="btn outline" href="#register">Create an Account</a>
 <a href="#forgot-password">Forgot Password?</a>`;
    return;
  }
  const choices = [
    ['account', 'user', isAdmin() ? 'Carrier Dashboard' : 'My Dashboard'],
    ...(isAdmin() ? [['operations', 'van', 'Manage Tracking']] : []),
    ['shipments', 'box', 'My Shipments'],
    ['watchlist', 'bookmark', 'Watchlist'],
    ['account/profile', 'edit', 'My Profile'],
  ];
  old.innerHTML = `<nav class="signed-links" aria-label="My Account">
  ${choices.map(([path, icon, label]) => `<a href="#${path}">${glyph(icon, 18)} ${label}</a>`).join('')}
  <button type="button" class="plain" data-leave-account>${glyph('outside', 18)} Log Out</button>
  <div role="alert"></div>
 </nav>`;
  old.querySelector('[data-leave-account]').onclick = (e) => signOutHere(e.currentTarget);
}
function enrichNavigation() {
  const old = document.querySelector('#account-popover');
  refreshAccountMenu(session?.user);
  old.addEventListener('click', (e) => {
    if (e.target.closest('a')) closeAccountMenu();
  });
  document.querySelector('.account-menu').addEventListener('focusout', (e) => {
    if (!e.currentTarget.contains(e.relatedTarget)) closeAccountMenu();
  });
  const back = document.querySelector('.nav .brand');
  if (back && !document.querySelector('.auth-home-link')) {
    const backHome = document.createElement('a');
    backHome.className = 'auth-home-link';
    backHome.href = '#home';
    backHome.innerHTML = glyph('arrow', 17) + ' Home';
    back.after(backHome);
  }
  const icon = document.createElement('span');
  icon.className = 'account-avatar';
  icon.innerHTML = glyph('user', 16);
  accountButton.before(icon);
  for (const [i, g] of [...document.querySelectorAll('.primary-group')].entries()) {
    const p = g.querySelector('.primary-panel'),
      b = g.querySelector('.primary-toggle');
    const links = [...p.querySelectorAll('[data-page-label]')];
    const [id, title, description] = navStories[i];
    const groupName = b.textContent;
    b.insertAdjacentHTML('beforeend', glyph('down', 14));
    p.innerHTML = `<div class="wide-frame menu-directory${i === 0 ? ' quick-directory' : ''}">
      <div class="menu-index"></div>
      ${i === 0 ? '' : `<aside class="directory-tip">${glyph(navNotes[id][0], 30)}<a href="#${id}" class="menu-feature">${esc(title)} ${glyph('arrow', 18)}</a><p>${esc(description)}</p></aside>`}
     </div>`;
    const index = p.querySelector('.menu-index');
    index.setAttribute('role', 'group');
    index.setAttribute('aria-label', groupName);
    for (const a of links) {
      const key = a.dataset.pageLabel,
        [icon, note] = navNotes[key] || ['file', ''];
      const label = a.textContent;
      a.innerHTML =
        glyph(icon, i === 0 ? 34 : 22) +
        '<span><strong>' +
        esc(label) +
        '</strong>' +
        (i ? '<small aria-hidden="true">' + esc(note) + '</small>' : '') +
        '</span>';
      index.append(a);
    }
    p.addEventListener('click', (e) => {
      if (e.target.closest('a')) closePrimary();
    });
  }
}
function polishDrawer(overlay) {
  const menu = overlay.querySelector('.site-drawer:not(.search-drawer)');
  if (!menu) return;
  for (const a of menu.querySelectorAll('.drawer-links a')) {
    const k = a.hash.slice(1),
      label = menuLabels[k] || pageNames[k] || k;
    a.innerHTML = glyph(navNotes[k]?.[0] || 'file', 19) + '<span>' + esc(label) + '</span>';
  }
  const language = document.getElementById('language-label')?.textContent || 'English';
  menu.querySelector('.drawer-locale').textContent = 'United States · ' + language;
}
function renderFooter() {
  const groups = [
    ['Track & Receive', ['track', 'watchlist', 'status', 'proof-help', 'where-package', 'delivery-change']],
    ['Send a Package', ['ship', 'quote', 'pickup', 'guide', 'packaging', 'returns', 'cancel-shipment']],
    ['Support', ['support', 'tracking-support', 'account-help', 'alerts', 'requests', 'contact']],
    [
      'Fulfillment',
      ['about', 'services', 'business', 'coverage', 'account', 'shipments', 'operations', 'settings', 'sitemap'],
    ],
  ];
  const footer = document.querySelector('.foot');
  footer.innerHTML = `<div class="foot-stripe"><div class="wide-frame foot-start">
  <a href="#home" aria-label="Fulfillment Home"><img alt="Fulfillment" width="210" height="28" src="/assets/fulfillment.svg"></a>
  <div class="foot-contacts"><a href="tel:${companyInfo.tel}">${glyph('phone', 18)} ${esc(companyInfo.phone)}</a><a href="#email">${glyph('mail', 19)} Message Support</a><a href="#support">${glyph('help', 19)} Help Center</a></div>
  <button type="button" class="to-start" aria-label="Back to Top" title="Back to Top">${glyph('arrow', 20)}</button>
 </div></div>
 <div class="wide-frame">
  <div class="site-groups">${groups.map(([name, pages]) => `<section><h2>${name}</h2>${pages.map((k) => `<a href="#${k}" ${['settings', 'operations'].includes(k) ? 'data-admin-only hidden' : ''}>${esc(menuLabels[k] || { guide: 'Shipping Guide', sitemap: 'Site Map', operations: 'Manage Tracking', settings: 'Rate Settings', status: 'Tracking Guide', 'cancel-shipment': 'Cancel a Shipment' }[k] || pageNames[k])}</a>`).join('')}</section>`).join('')}</div>
  <div class="business-footer">
   <div class="business-identity"><strong>Fulfillment</strong> · US Parcel Carrier <span class="business-year">· ${businessSince()}</span>
    <address><a href="#about">Business Mailing Address</a> · ${companyInfo.street}, ${companyInfo.city}</address>
    <a href="#coverage" class="service-region">${glyph('pin', 16)} United States Service Area</a>
   </div>
   <section class="footer-inboxes" aria-label="Fulfillment email addresses" data-nosnippet>${inboxAddresses()}${companyInfo.inboxActive ? '' : '<small>Email setup in progress. <a href="#email">Message us online</a> or call us.</small>'}</section>
  </div>
  <div class="legal-row"><span>© ${new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric' }).format(new Date())} Fulfillment. All rights reserved.</span><nav aria-label="Legal and Safety"><a href="#safety">Protect Against Fraud</a><a href="#privacy">Privacy Notice</a><a href="#preferences">Preferences</a></nav></div>
  <p class="independent">For package returns, use the address on your return label.</p>
 </div>`;
  footer.querySelector('.to-start').onclick = () => {
    window.scrollTo({ top: 0, behavior: canMove() ? 'smooth' : 'instant' });
    document.querySelector('.nav .brand')?.focus({ preventScroll: true });
  };
  updateSiteLinks();
}

function trackingForm(value = '') {
  return `<form id="tracking-form">
 <div class="trackinput">
  <div class="track-entry">
   <textarea id="tracking-input" aria-label="Tracking Numbers" aria-describedby="tracking-count tracking-error" name="tracking" placeholder="One tracking number per line" required maxlength="2000" autocomplete="off" spellcheck="false" autocapitalize="characters">${esc(value)}</textarea>
   <button type="button" class="camera-button" id="camera-open" title="Scan or upload a label" aria-label="Scan Barcode">${glyph('camera', 24)}</button>
  </div>
  <button class="btn">Track ${glyph('arrow', 19)}</button>
 </div>
 <p class="tracking-count" id="tracking-count" aria-live="polite">0 of 25 tracking numbers entered.</p><div id="tracking-error" role="alert"></div>
 </form><div class="tracking-tools">
  <button type="button" id="reference-open">${glyph('search', 17)}Track by Reference</button>
  <button type="button" id="import-open">${glyph('file', 17)}Import Numbers</button>
  <button type="button" id="other-open">${glyph('add', 17)}More Options</button>
  <a href="#tracking-support">${glyph('help', 17)}Tracking Help</a>
 </div>`;
}
function trackingIntro(value) {
  return `<div class="track-intro"><div class="wide-frame"><div><h1>Track a Package</h1>
 <p>Enter up to 25 Fulfillment tracking numbers or scan a shipping label.</p>
 <div class="tracking-box" id="entry-box"><label for="tracking-input" class="sr-only">Tracking Numbers</label>${trackingForm(value)}</div></div>
 <aside class="number-guide" aria-label="Tracking Number Help"><h2>Find Your Tracking Number</h2>
 <p>Look below the barcode on your shipping label or check the message from your sender. A Fulfillment tracking number starts with F and has 21 characters.</p>
 ${actionLink('shipments', 'Find My Shipments')}</aside></div></div>`;
}
function trackingShortcuts() {
  return `<nav class="tracking-shortcuts" aria-label="Tracking Help">
 ${[
   ['status', 'van', 'Understand a Status', 'Explore each step in the journey.'],
   ['proof-help', 'photo', 'Delivery Photos', 'Find a photo of the handoff.'],
   ['where-package', 'pin', 'Missing a Package?', 'See what to check and who to ask.'],
 ]
   .map(
     ([key, icon, label, hint]) =>
       `<a href="#${key}">${glyph(icon, 22)}<span><strong>${label}</strong><small>${hint}</small></span>${glyph('right', 17)}</a>`,
   )
   .join('')}
 </nav>`;
}
function memberEntry() {
  const page = location.hash.slice(1).split('/')[0];
  const options = {
    'address-book': [
      'Address Book',
      'Sign in to save a pickup or delivery address and reuse it on your next shipment.',
      'order',
    ],
    watchlist: [
      'Watchlist',
      'Sign in to keep packages on your watchlist and follow their latest updates across devices.',
      'delivery',
    ],
    shipments: [
      'My Shipments',
      'Sign in to open a shipment, print a shipping label or check the latest delivery details.',
      'sealing',
    ],
    requests: ['My Requests', 'Sign in to ask about a shipment or follow up on a reply from the team.', 'office'],
  };
  const [title, copy, photo] = options[page] || [
    pageNames[page] || 'Your Account',
    'Sign in to your Fulfillment account to continue.',
    'business',
  ];
  app.innerHTML = `<div class="wide-frame member-entry" data-entrance><section>
  <h1>${esc(title)}</h1><p>${esc(copy)}</p>
  <div class="button-row"><a class="btn" href="#sign-in" data-login-return>Sign In ${glyph('arrow', 18)}</a>${actionLink('register', 'Create an Account', 'btn outline')}</div>
  <div class="track-guest">${glyph('pin', 18)}<a href="#track">Track a Package Without Signing In</a></div>
 </section><div>${editorialImage(photo, true)}</div></div>`;
  const resume = location.hash;
  app.querySelector('[data-login-return]').onclick = () => {
    nextAfterLogin = resume;
  };
}
function accountScreen(page, body) {
  const help = {
    'sign-in': [
      'Your Shipments in One Place',
      'Manage pickups, reprint a shipping label or check your saved packages.',
    ],
    register: [
      'An Easier Way to Ship',
      'Save frequent addresses, print your labels and follow pickups from the same account.',
    ],
    'forgot-password': [
      'Look for a Reset Link',
      'Use the email address you signed up with. Check your spam folder if the message is missing.',
    ],
    'check-email': ['Open Your Inbox', 'Use the newest email from Fulfillment to finish confirming your account.'],
    'reset-password': ['Protect Your Account', 'Choose a password you haven’t used on another website.'],
    'auth-confirmed': ['Ready to Ship', 'Open your account to create a shipment or follow a delivery.'],
  };
  const [title, note] = help[page] || help['sign-in'];
  return `<section class="auth-page"><div class="auth-layout"><section class="auth-main">
 <a class="auth-back" href="#home">${glyph('arrow', 16)} Home</a>
 <h1>${esc(authScreenNames[page])}</h1>${body}</section>
 <aside class="auth-aside">${['sign-in', 'register'].includes(page) ? `<div class="auth-scene">${editorialImage(page === 'register' ? 'order' : 'business', true)}</div>` : glyph(page === 'reset-password' ? 'user' : 'mail', 30)}
 <h2>${title}</h2><p>${note}</p>
 <div class="auth-help">${glyph('help', 19)}<a href="#account-help">Account Help</a><a href="#contact">Contact Us</a></div></aside></div></section>`;
}
function bindPasswordFeedback() {
  const f = app.querySelector('#register-form,#password-form');
  if (!f?.elements.password || !f.elements.confirm) return;
  const { password, confirm } = f.elements;
  const output = document.createElement('div');
  output.className = 'password-status';
  output.setAttribute('role', 'status');
  f.querySelector('.auth-field:has(input[name=confirm])')?.append(output);
  const update = () => {
    const started = !!confirm.value,
      match = password.value === confirm.value;
    output.classList.toggle('match', started && match && password.value.length >= 10);
    output.innerHTML =
      started && password.value.length >= 10
        ? match
          ? glyph('check', 16) + ' Passwords match.'
          : 'Passwords don’t match yet.'
        : '';
  };
  password.addEventListener('input', update);
  confirm.addEventListener('input', update);
}

// Public contact details are separate from shipment addresses and user identities.
const companyInfo = Object.freeze(publicCompany);
function businessSince(full = false) {
  const date = companyInfo.operatingSince;
  // A date without a clock time must never move to the previous day in US time zones.
  const name = full
    ? new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(
        new Date(date + 'T00:00:00Z'),
      )
    : 'Since ' + date.slice(0, 4);
  return `<time datetime="${esc(date)}" class="business-since">${esc(name)}</time>`;
}
const editorialPhotos = {
  office: [
    'preparing-labels.jpg',
    900,
    1428,
    'A shipping associate holding a clipboard by shelves of packed boxes',
  ],
  business: ['warehouse-order.jpg', 1100, 733, 'An order picker taking a box from a shelf'],
  order: ['order-packing.jpg', 900, 601, 'A wrapped item being placed inside a shipping box'],
  sealing: ['sealing-a-package.jpg', 960, 640, 'Packing tape applied along a box seam'],
  delivery: ['doorstep-handoff-sm.jpg', 960, 541, 'A courier handing two parcels to a customer'],
};
function editorialImage(key, priority = false) {
  const [file, w, h, alt] = editorialPhotos[key];
  return `<img src="/assets/${file}" width="${w}" height="${h}" alt="${esc(alt)}" ${priority ? 'fetchpriority="high"' : 'loading="lazy"'}>`;
}
const requestTags = {
  pickup: 'Pickup',
  redelivery: 'Redelivery',
  change: 'Delivery Change',
  missing: 'Missing Package',
  claim: 'Loss or damage',
  returns: 'Return',
  billing: 'Billing',
  coverage: 'Route Check',
  contents: 'Item Review',
  business: 'Business Shipping',
  other: 'General Question',
};
const requestPrompt = {
  pickup: 'Request a Pickup',
  redelivery: 'Request another attempt',
  change: 'Ask for a Change',
  missing: 'Report a Missing Package',
  claim: 'Report damage or loss',
  returns: 'Get Help with a Return',
  billing: 'Ask About a Charge',
  coverage: 'Check a Route',
  contents: 'Ask About an Item',
  business: 'Plan Business Shipments',
  other: 'Start a Request',
};
function contactLinks() {
  const history = document.body.dataset.route === 'requests';
  return `<div class="contact-links"><a href="#email">${glyph('mail', 19)} Message Fulfillment</a><a href="${history ? '#account-help' : '#requests'}">${history ? glyph('user', 19) + ' Account Help' : glyph('file', 19) + ' My Requests'}</a></div>`;
}
function inboxAddresses() {
  const c = companyInfo;
  const channel = (label, mail) =>
    `<div><dt>${label}</dt><dd>${c.inboxActive ? '<a href="mailto:' + esc(mail) + '">' + esc(mail) + '</a>' : esc(mail)}</dd></div>`;
  return `<dl class="support-mail" data-nosnippet>${channel('Customer Support', c.email)}${channel('Domain Inquiries', c.domainEmail)}</dl>`;
}
function supportAddress(onForm = false) {
  const c = companyInfo;
  const instructions = onForm
    ? session?.user
      ? 'Use this form to reach our team.'
      : 'Sign in to message our team, or call the number above.'
    : 'Use <a href="#email">Message Fulfillment</a> or call us.';
  return `<div class="support-channels">
  <a class="support-phone" href="tel:${c.tel}">${glyph('phone', 18)} ${esc(c.phone)}</a>
  ${inboxAddresses()}
  ${c.inboxActive ? '' : '<small data-nosnippet>These inboxes are being set up. ' + instructions + '</small>'}
 </div>`;
}
function addressBlock() {
  const c = companyInfo;
  return `<address class="company-address"><strong>${esc(c.name)}</strong><br>${c.street}<br>${c.city}<br>United States</address>`;
}
function deskHead(title, intro, group = 'Help Center', link = 'support', controls = '', widget = '') {
  const page = document.body.dataset.route;
  const compact = ['sitemap', 'quote', 'address-book', 'requests', 'request-inbox', 'service-notices'].includes(
    page,
  );
  return `<header class="desk-head ${compact ? 'compact-head' : widget ? 'with-lookup' : 'guide-head'}"><div class="wide-frame">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="#home">Home</a>${group && title !== group ? `${glyph('right', 14)}<a href="#${link}">${esc(group)}</a>` : ''}${glyph('right', 14)}<span aria-current="page">${esc(title)}</span></nav>
  <div class="topic-title"><h1>${esc(title)}</h1><p>${esc(intro)}</p>${controls ? `<div class="button-row">${controls}</div>` : ''}${widget}</div>
 </div></header>`;
}
function routeList(list, label = 'Useful Links') {
  return `<nav class="desk-list" aria-label="${esc(label)}">${list.map(([key, title, hint, icon]) => `<a href="#${esc(key)}">${icon ? glyph(icon, 23) : ''}<div><strong>${esc(title || menuLabels[key] || pageNames[key])}</strong>${hint ? `<p>${esc(hint)}</p>` : ''}</div>${glyph('right', 18)}</a>`).join('')}</nav>`;
}
function companyBand() {
  return `<aside class="service-foot"><div class="wide-frame"><div><h2>Need Help with a Shipment?</h2><p>Have your tracking number handy if you already have a label.</p></div><div class="button-row">${actionLink('contact', 'Contact Us', 'btn outline')}${actionLink('requests', 'Service Requests')}</div></div></aside>`;
}
function deskSteps(steps) {
  const numbered = [
    'pickup',
    'labels',
    'delivery-notice',
    'delivery-change',
    'measurements',
    'packing',
    'returns',
    'cancel-shipment',
    'claims',
    'how-to-ship',
    'business',
  ].includes(document.body.dataset.route);
  const list = numbered ? 'ol' : 'ul';
  return `<${list} class="desk-steps ${numbered ? 'ordered' : 'by-topic'}">${steps.map(([title, details, id, label]) => `<li><h2>${esc(title)}</h2><p>${esc(details)}</p>${id ? actionLink(id, label || menuLabels[id] || pageNames[id]) : ''}</li>`).join('')}</${list}>`;
}
function deliveryLookup() {
  return `<form class="desk-lookup" data-lookup><label>Tracking Number<input autocomplete="off" maxlength="55" name="tracking" required autocapitalize="characters" spellcheck="false" placeholder="Tracking number"></label><button class="btn">Track ${glyph('arrow', 18)}</button><small role="alert"></small></form>`;
}
app.addEventListener('submit', (event) => {
  const form = event.target;
  if (!form.matches('[data-lookup]')) return;
  event.preventDefault();
  const value = normalizeTracking(form.elements.tracking.value);
  if (!trackingID(value)) {
    form.querySelector('[role=alert]').textContent =
      'Check the number on your label. Enter F followed by 20 digits or letters A to F.';
    form.elements.tracking.focus();
    return;
  }
  location.hash = 'track/' + value;
});
function articlePage(id) {
  const p = contentPages[id],
    photos = p.photo,
    tracker = ['where-package', 'status', 'proof-help', 'delivery-notice', 'claims'].includes(id);
  const section = [
    'packing',
    'measurements',
    'restricted',
    'labels',
    'address-guide',
    'cancel-shipment',
    'pickup',
  ].includes(id)
    ? ['Shipping Guide', 'guide']
    : ['where-package', 'status', 'proof-help', 'delivery-notice'].includes(id)
      ? ['Tracking Help', 'tracking-support']
      : ['Help Center', 'support'];
  const hasForm = tracker && p.action === 'track';
  const consult =
    p.topic && p.action !== 'requests/' + p.topic ? actionLink('requests/' + p.topic, requestPrompt[p.topic]) : '';
  app.innerHTML =
    deskHead(
      p.title,
      p.intro,
      ...section,
      hasForm ? '' : actionLink(p.action, p.cta, 'btn'),
      hasForm ? deliveryLookup() : '',
    ) +
    `<div class="desk-main wide-frame"><article>
   ${id === 'alerts' ? '<div data-public-alerts class="live-alerts" aria-live="polite">Checking published notices…</div>' : ''}
   ${id === 'coverage' ? coverageTool() : ''}
   ${id === 'measurements' ? '<div class="measure-guide">' + measurementArt() + '</div>' : ''}
   ${id === 'address-guide' ? '<div class="address-example"><p class="scene-label">Business Mailing Example</p>' + addressBlock() + '<small>For correspondence only. Confirm any drop-off with the team first.</small></div>' : ''}
   ${id === 'packing' ? packingCheck() : ''}
   <div>${deskSteps(p.sections)}</div>
   <div class="button-row">${actionLink(p.action, p.cta, 'btn outline')}${consult}</div>
  </article><aside>${photos ? `<div class="desk-thumb">${editorialImage(photos, true)}</div>` : ''}
  <h2>Related Tools</h2>${routeList(
    p.related.map((k) => [k, null, null, navNotes[k]?.[0]]),
    'Related Tools',
  )}
  ${!hasForm && tracker ? deliveryLookup() : ''}
  <div class="desk-support"><h3>Talk to Our Team</h3>${contactLinks()}</div></aside></div>` +
    companyBand();
  if (id === 'alerts') showServiceAlerts(routeVersion);
  if (id === 'coverage') bindCoverage();
  if (id === 'packing') bindPackingCheck();
}
function coverageTool() {
  const states = usStates.map(([key, label]) => `<option value="${key}">${esc(label)} (${key})</option>`).join('');
  return `<form id="route-check" class="desk-tool clean-form"><h2>Check the Service Area</h2><div class="pair-fields">${['Pickup State', 'Destination State'].map((label, i) => `<label>${label}<select name="state${i}" required><option value="">Choose State</option>${states}<option value="outside">Outside the Listed Area</option></select></label>`).join('')}</div>
 <button class="btn outline">Check Coverage</button><div aria-live="polite"></div></form>`;
}
function bindCoverage() {
  const f = $('#route-check'),
    out = f.querySelector('[aria-live]');
  f.onchange = () => out.replaceChildren();
  f.onsubmit = (e) => {
    e.preventDefault();
    const a = f.elements.state0.value,
      b = f.elements.state1.value;
    out.innerHTML = [a, b].every((v) => usStates.some(([code]) => code === v))
      ? `<strong>${esc(a)} to ${esc(b)} is within our US booking area.</strong><p>Request a route check with both ZIP codes for pickup availability and timing.</p>${actionLink('requests/coverage', 'Request a Route Check')}`
      : 'We only book shipments within the 50 states and Washington, DC.';
  };
}
function packingCheck() {
  return `<div class="desk-tool checklist"><div><h2>Packing Checklist</h2><output aria-live="polite">0 of 4</output></div><progress value="0" max="4" aria-label="Packing Progress"></progress>
 ${['Contents Are Secured', 'Box Is Sealed', 'Weight and Size Are Checked', 'Label Is Flat and Readable'].map((s) => `<label><input type="checkbox">${esc(s)}</label>`).join('')}<div data-packed hidden>${actionLink('pickup', 'Arrange Pickup')}</div></div>`;
}
function bindPackingCheck() {
  const el = $('.checklist');
  el.onchange = () => {
    const n = el.querySelectorAll(':checked').length;
    el.querySelector('output').value = n + ' of 4';
    el.querySelector('progress').value = n;
    el.querySelector('[data-packed]').hidden = n < 4;
  };
}
function companyPage() {
  app.innerHTML =
    `<section class="wide-frame about-feature" data-entrance><div><p class="scene-label" data-enter>About Fulfillment</p><h1 data-enter>US Package Delivery</h1>
 <p>Our business began on ${businessSince(true)}. Fulfillment is a US parcel carrier serving individuals and businesses across the United States.</p>
 <p>Create a label, request a pickup and share the tracking number with your recipient. Both of you can follow the same shipment from pickup to delivery.</p>
 <div class="button-row">${actionLink('ship', 'Create a Shipment', 'btn')}${actionLink('services', 'Our Services')}</div></div><div class="about-portrait">${editorialImage('office', true)}</div></section>
 <section class="wide-frame desk-main company-record"><article><h2>Shipping with Fulfillment</h2>
 ${routeList(
   [
     ['coverage', 'Check Your Route', 'See where we ship in the United States.', 'pin'],
     ['quote', 'Calculate a Rate', 'Enter package dimensions and weight to compare service options.', 'calculator'],
     ['track', 'Track a Package', 'Check the most recent recorded event without signing in.', 'history'],
     ['proof-help', 'Delivery Photos', 'Learn when a photo is available and who can see it.', 'box'],
   ],
   'Fulfillment services',
 )}</article>
 <aside class="contact-office"><h2>Business Mailing Address</h2>${addressBlock()}${supportAddress()}<p>For correspondence only. Use the address on your return label when sending a package back.</p>${actionLink('returns', 'Start a Return')}</aside></section>` +
    companyBand();
}
function businessPage() {
  app.innerHTML =
    `<section class="wide-frame about-feature business-feature" data-entrance><div><p class="scene-label">Business Shipping</p><h1 data-enter>Keep Orders and Labels Together</h1>
 <p>Use your order number as the shipment reference. Find a label again, check a handoff or follow a return from your account.</p>
 <div class="button-row">${actionLink('ship', 'Create a Shipment', 'btn')}${actionLink('requests/business', 'Plan Regular Pickups')}</div></div><div class="about-portrait">${editorialImage('business', true)}</div></section>
 <div class="wide-frame desk-main"><article>
 ${deskSteps([
   [
     'Save Pickup Locations',
     'Choose a saved sender or recipient before adding a new package. Check any unit or dock number for this order.',
     'address-book',
     'Manage Addresses',
   ],
   [
     'Keep One Reference per Order',
     'Use Additional details to link the label to your store order. Only your signed-in account can look up your references.',
     'shipments',
     'View Shipments',
   ],
   [
     'Give Your Customer a Way to Track',
     'Share the unique tracking number. The recipient can see recorded events and any shared delivery proof without creating an account.',
     'track',
     'Open Tracking',
   ],
 ])}
 </article><aside><h2>Shipping Tools</h2>${routeList([
   ['quote', 'Calculate a Rate', null, 'calculator'],
   ['packaging', 'Pick Packaging', null, 'box'],
   ['billing', 'Review Charges', null, 'file'],
   ['returns', 'Arrange a Return', null, 'undo'],
 ])}<button type="button" id="company-reference" class="btn outline">Find by Reference</button></aside></div>` +
    companyBand();
  $('#company-reference').onclick = referenceModal;
}
// Keep the original #email bookmark. All customer messages use the same private support inbox.
function contactPage(messageOnly = false) {
  if (messageOnly && session?.user) return createThread(routeVersion, 'other', '', true);
  if (messageOnly) {
    app.innerHTML =
      deskHead(
        'Message Fulfillment',
        'Sign in to send a message and read replies in My Requests. You can track a package without an account.',
        'Help Center',
        'support',
        actionLink('sign-in', 'Sign In to Send a Message', 'btn') + actionLink('register', 'Create an Account'),
      ) +
      `<section class="wide-frame desk-main"><article><h2>Get Help Without Signing In</h2>${routeList([
        ['track', 'Track a Package', 'Enter the tracking number from your label.', 'pin'],
        [
          'forgot-password',
          'Reset Your Password',
          'Request a reset link at the email address on your account.',
          'user',
        ],
        ['account-help', 'Account Help', 'Get help signing in or confirming your email address.', 'help'],
      ])}</article>
   <aside class="contact-office"><h2>Fulfillment Support</h2>${supportAddress(true)}<h2>Mailing Address</h2>${addressBlock()}<p>For correspondence only. Do not include passwords, payment details or verification codes.</p>${actionLink('support', 'Help Center')}</aside></section>`;
    for (const a of app.querySelectorAll('a[href="#sign-in"],a[href="#register"]'))
      a.addEventListener('click', () => {
        nextAfterLogin = '#email';
      });
    return;
  }
  app.innerHTML =
    deskHead(
      'Contact Fulfillment',
      'Choose a request below or send a message to Fulfillment Support. You can follow the conversation in My Requests.',
    ) +
    `<div class="wide-frame desk-main"><article><h2>How Can We Help?</h2>${routeList([
      [
        'requests/pickup',
        'Request a Pickup',
        'Choose a collection day and time window for your package.',
        'calendar',
      ],
      ['requests/missing', 'Locate a Shipment', 'Report a missed delivery or a gap in tracking.', 'pin'],
      ['requests/change', 'Update Delivery Details', 'Request a change to an upcoming delivery.', 'edit'],
      ['requests/claim', 'Report Damage', 'Keep the box, label and photos for review.', 'box'],
      ['requests/billing', 'Review a Charge', 'Ask about a quote or a charge on a shipment.', 'file'],
      ['account-help', 'Account Help', 'Get help signing in or resetting your password.', 'user'],
    ])}</article>
 <aside class="contact-office"><h2>Fulfillment Support</h2>${contactLinks()}${supportAddress()}<p>For help with a package, include your tracking number. Keep passwords and payment details private.</p>
 <h2>Business Mailing Address</h2>${addressBlock()}<p>For correspondence only. Send returns to the address on your return label.</p>${actionLink('about', 'About Fulfillment')}</aside></div>`;
}

function shippingGuide() {
  const groups = [
    [
      'Before Booking',
      [
        ['coverage', 'Check Your Route', 'Confirm pickup and destination coverage.', 'pin'],
        ['restricted', 'Check the Contents', 'Find out when to ask for a review.', 'file'],
        ['quote', 'Calculate a Rate', 'Compare scale and dimensional weight.', 'calculator'],
      ],
    ],
    [
      'Pack and Label',
      [
        ['packaging', 'Find Packaging', 'Compare the available sizes.', 'box'],
        ['packing', 'Pack a Parcel', 'Use the four-step checklist.', 'check'],
        ['measurements', 'Measure a Box', 'Convert ounces to pounds.', 'calculator'],
        ['address-guide', 'Write an Address', 'Check street, unit, state and ZIP.', 'pin'],
      ],
    ],
    [
      'After Booking',
      [
        ['labels', 'Print a Label', 'Open the correct label and save a copy.', 'label'],
        ['pickup', 'Request a Pickup', 'Pick a preferred collection window.', 'calendar'],
        ['track', 'Check the Journey', 'View the most recent recorded event.', 'van'],
        ['returns', 'Send a Return', 'Prepare a replacement label.', 'undo'],
      ],
    ],
  ];
  app.innerHTML =
    deskHead(
      'Shipping Guide',
      'Start with the route and contents. Then choose packaging, create a label and prepare for pickup.',
      'Help Center',
      'support',
      actionLink('how-to-ship', 'How to Ship', 'btn') + actionLink('ship', 'Create a Shipment'),
    ) +
    `<div class="wide-frame guide-columns">${groups.map(([t, links]) => `<section><h2>${t}</h2>${routeList(links, t)}</section>`).join('')}</div>` +
    companyBand();
}
function howToShip() {
  app.innerHTML =
    deskHead(
      'How to Ship a Package',
      'Create one label per box. Keep a scale, measuring tape and both addresses handy.',
      'Shipping Guide',
      'guide',
      actionLink('ship', 'Start a Shipment', 'btn'),
    ) +
    `<div class="desk-main wide-frame"><article>${deskSteps([
      [
        'Check the Route',
        'The pickup and destination must be within the 50 US states or Washington, DC. Check special handling before you pack.',
        'coverage',
        'Check the Service Area',
      ],
      [
        'Pack and Weigh Your Box',
        'Fill the gaps and seal the package. Record the total weight and outside measurements.',
        'packing',
        'Use the Packing Checklist',
      ],
      [
        'Add Pickup and Delivery Details',
        'Choose an address suggestion or enter a complete street address manually. Include each unit, full name and a reachable phone number.',
        'address-guide',
        'See the US Address Format',
      ],
      [
        'Select a Service',
        'Compare the two services, add an optional order reference and review the charge status. Sign in before creating the shipment.',
        'services',
        'Compare Services',
      ],
      [
        'Print Your Label',
        'Confirm the tracking number and both addresses. Place the barcode on a clean, flat area.',
        'labels',
        'See Label Instructions',
      ],
      [
        'Hand Off the Parcel',
        'Request collection, check the carrier reply and have the labeled box ready. Share the tracking number with the recipient.',
        'pickup',
        'Arrange Collection',
      ],
    ])}</article><aside><div class="desk-thumb">${editorialImage('order', true)}</div><h2>Get Started</h2>${routeList([['quote'], ['ship'], ['address-book'], ['shipments']])}</aside></div>` +
    companyBand();
}
function servicesPage() {
  app.innerHTML =
    deskHead(
      'Shipping Services',
      'Compare Standard and Express shipping within the United States. Confirm the delivery window and any pending charges before pickup.',
      'Business Shipping',
      'business',
    ) +
    `<div class="wide-frame service-compare">${[
      [
        'van',
        'Standard',
        'Everyday Packages',
        'Choose this when your pickup and delivery dates are flexible.',
        'standard',
      ],
      [
        'clock',
        'Express',
        'Time-Sensitive Packages',
        'Request priority handling. Give us your required date so we can confirm availability before you commit.',
        'express',
      ],
    ]
      .map(
        ([icon, title, label, body, k]) => `<section>
 ${glyph(icon, 34)}<p class="scene-label">${label}</p><h2>Fulfillment ${title}</h2><p>${body}</p>${actionLink('ship/' + k, 'Choose ' + title, 'btn outline')}</section>`,
      )
      .join('')}</div>
 <section class="wide-frame detail-band"><h2>What Both Services Include</h2>${routeList([
   ['labels', 'A Unique Tracking Number', 'Print your label from My shipments.', 'label'],
   ['status', 'Tracking History', 'See the location and time of recorded events.', 'pin'],
   ['proof-help', 'Delivery Confirmation', 'Check the handoff method and any available photo.', 'camera'],
 ])}
 <div class="button-row">${actionLink('quote', 'Calculate a Rate', 'btn')}${actionLink('coverage', 'Check Service Area')}</div></section>` +
    companyBand();
}
function packagingPage() {
  const types = {
    letter: 'Paper and flat documents',
    tube: 'Rolled plans and posters',
    pak: 'Lightweight, flexible items',
    small: 'Small boxed items',
    medium: 'Folded clothing and accessories',
    large: 'Larger items with padding',
  };
  const sorted = [...packageTypes].sort(
    (a, b) =>
      ['letter', 'pak', 'tube', 'small', 'medium', 'large'].indexOf(a.id) -
      ['letter', 'pak', 'tube', 'small', 'medium', 'large'].indexOf(b.id),
  );
  app.innerHTML =
    deskHead(
      'Find Your Packaging',
      'Pick a size to start shipping. If you need supplies, ask our team about availability.',
      'Shipping Guide',
      'guide',
    ) +
    `<div class="wide-frame package-catalog"><div class="pack-bar"><div><h2>Package Sizes</h2><p>Length × width × height</p></div><div class="resource-switch" role="group" aria-label="Box Measurements"><button aria-pressed="true">Inches</button><button aria-pressed="false">Centimeters</button></div></div>
 <ul>${sorted
   .map(
     (
       p,
     ) => `<li><div class="catalog-art">${packageArt(p.id)}</div><div><h3>${esc(p.name)}</h3><p>${esc(types[p.id])}</p></div>
 <strong data-dims>${p.dims ? p.dims.join(' × ') + ' in' : 'Use Actual Size'}</strong><a href="#ship/${p.id}" aria-label="Use ${esc(p.name)}" class="text-action">Use this Size ${glyph('arrow', 17)}</a></li>`,
   )
   .join('')}</ul>
 <div class="pack-bar"><div><h2>Using Your Own Box?</h2><p>Choose standard packaging and enter its actual outside measurements.</p></div>${actionLink('ship/own', 'Use My Packaging', 'btn outline')}</div></div>` +
    companyBand();
  const buttons = all('.pack-bar button');
  buttons.forEach(
    (b, j) =>
      (b.onclick = () => {
        buttons.forEach((el, i) => el.setAttribute('aria-pressed', String(j === i)));
        all('[data-dims]').forEach((el, i) => {
          const dims = sorted[i].dims;
          if (dims)
            el.textContent =
              dims.map((n) => (j ? Number((n * 2.54).toFixed(2)) : n)).join(' × ') + (j ? ' cm' : ' in');
        });
      }),
  );
}
function supportHub() {
  const groups = [
    [
      'pin',
      'Track and Receive',
      [
        ['track', 'Track a Package'],
        ['status', 'Understand a Status'],
        ['proof-help', 'View Delivery Photos'],
        ['where-package', 'Find a Missing Parcel'],
      ],
    ],
    [
      'box',
      'Send a Package',
      [
        ['how-to-ship', 'How to Ship'],
        ['quote', 'Calculate a Rate'],
        ['pickup', 'Request a Pickup'],
        ['labels', 'Print a Shipping Label'],
      ],
    ],
    [
      'undo',
      'Change or Return',
      [
        ['delivery-change', 'Change Delivery Details'],
        ['delivery-notice', 'Request Redelivery'],
        ['cancel-shipment', 'Cancel a Shipment'],
        ['returns', 'Return an Item'],
      ],
    ],
    [
      'file',
      'Charges and Claims',
      [
        ['billing', 'Check Charges'],
        ['claims', 'Report Loss or Damage'],
        ['requests', 'Follow Up on a Request'],
      ],
    ],
    [
      'user',
      'Manage an Account',
      [
        ['account', 'Your Account'],
        ['address-book', 'Address Book'],
        ['account-help', 'Sign-in Help'],
        ['preferences', 'Tracking Preferences'],
      ],
    ],
    [
      'help',
      'Speak to the Team',
      [
        ['contact', 'Customer Service'],
        ['email', 'Message Support'],
        ['alerts', 'Service Alerts'],
        ['coverage', 'US Coverage'],
      ],
    ],
  ];
  const helpBox = `<form class="help-search" role="search"><label for="support-search" class="sr-only">Search for Help</label><div><input required name="help" type="search" id="support-search" autocomplete="off" maxlength="130" placeholder="Search help topics"><button class="btn">Search ${glyph('search', 18)}</button></div><div id="support-matches" hidden></div></form>`;
  app.innerHTML =
    deskHead(
      'Help Center',
      'Get help with Fulfillment package tracking, US shipping, pickups and your account.',
      '',
      'support',
      '',
      helpBox,
    ) +
    `<div class="wide-frame help-desk">
 <div class="guide-columns">${groups.map(([icon, name, links]) => `<section><h2>${glyph(icon, 24)} ${name}</h2>${routeList(links, name)}</section>`).join('')}</div>
 <section class="desk-faq"><h2>Frequently Asked Questions</h2>${faqMarkup(commonFaq)}</section></div>` +
    companyBand();
  bindHelpSearch();
}
function trackingSupport() {
  app.innerHTML =
    deskHead(
      'Tracking Help',
      'Find the number on your label or in the sender’s message. You can track a package without signing in.',
      'Help Center',
      'support',
      '',
      deliveryLookup(),
    ) +
    `<div class="wide-frame desk-main"><article><h2>Other Ways to Find a Package</h2>
 ${routeList([
   [
     'track',
     'Scan a Label or Upload a Picture',
     'Open the camera icon in tracking. Confirm the number before looking it up.',
     'camera',
   ],
   ['watchlist', 'Open Watched Packages', 'Sign in to see numbers you saved to your account.', 'bookmark'],
   ['shipments', 'Look Up Your Own Labels', 'Search by tracking number, name or reference.', 'box'],
 ])}
 <button class="btn outline" data-find-ref>Track by Reference</button></article>
 <aside><h2>Resolve a Tracking Issue</h2>${routeList([['status'], ['delivery-notice'], ['proof-help'], ['claims'], ['where-package']])}</aside></div>` +
    companyBand();
  $('[data-find-ref]').onclick = referenceModal;
}
function policyPage(privacy) {
  const sections = privacy
    ? [
        [
          'Details Used for Shipping',
          'Fulfillment uses account details, addresses, contact information, instructions and measurements to arrange bookings, identify parcels and deliver them. Support requests and replies are retained in your account.',
        ],
        [
          'Tracking and Photos',
          'A person with a tracking number can see public events, reported locations and any shared delivery photo. A private proof photo is restricted to the sender and authorized carrier staff. Share tracking details only with people involved in the shipment.',
        ],
        [
          'Address Suggestions',
          'When automatic suggestions are active, the street text you type is sent to Geoapify to look for US matches. Names, email and phone fields are excluded from the lookup. Switch to manual entry before typing to skip the search.',
        ],
        [
          'Accounts and Service Providers',
          'Supabase provides sign-in, data storage and updates. Brevo handles account email. Your saved addresses and watchlist are tied to your account. Remove saved entries from their respective pages. Removing an address does not change previous labels.',
        ],
        [
          'On Your Device',
          'Remember me keeps your session across browser restarts. Recent tracking is saved locally for your account. The barcode and photo reader process images in the browser. A delivery photo selected by the carrier is uploaded separately when saved.',
        ],
        [
          'Questions About Your Data',
          'Use our contact options for access, correction or account questions. Avoid including passwords and payment information.',
          'contact',
          'Contact Our Team',
        ],
      ]
    : [
        [
          'Open Tracking Directly',
          'Use fulfilment.site and enter the number from your label. Verify the destination before following a link or sharing a tracking number.',
          'track',
          'Track Directly',
        ],
        [
          'Check Unexpected Payment Requests',
          'Review charges in your Fulfillment account. If an amount looks wrong, open a billing request before paying. We do not collect card details in a tracking search or support message.',
          'billing',
          'Check Billing Information',
        ],
        [
          'Protect Your Sign-In',
          'Never share passwords or verification codes. Use a password unique to your account and sign out when you use a shared device.',
          'forgot-password',
          'Reset a Password',
        ],
        [
          'Report Suspicious Activity',
          'Tell us what happened, including the date, sender and any suspicious text. Remove sensitive details from any message you forward.',
          'contact',
          'Contact Us',
        ],
      ];
  app.innerHTML =
    deskHead(
      privacy ? 'Privacy Notice' : 'Protect Against Fraud',
      privacy
        ? 'How Fulfillment uses information for delivery, tracking, account access and support.'
        : 'Check your Fulfillment account before acting on a payment or delivery message.',
    ) +
    `<div class="wide-frame desk-main"><article>${deskSteps(sections)}</article><aside>${privacy ? '<h2>Fulfillment Mailing Address</h2>' + addressBlock() : '<h2>Fulfillment Support</h2>'}${contactLinks()}${routeList([['about'], [privacy ? 'safety' : 'privacy'], ['preferences']])}</aside></div>`;
}
function directoryMap() {
  const sets = [
    [
      'Send',
      [
        'ship',
        'quote',
        'pickup',
        'shipments',
        'services',
        'guide',
        'how-to-ship',
        'packaging',
        'packing',
        'measurements',
        'zip',
        'address-guide',
        'labels',
        'restricted',
        'cancel-shipment',
      ],
    ],
    [
      'Receive',
      [
        'track',
        'status',
        'tracking-support',
        'proof-help',
        'where-package',
        'delivery-change',
        'delivery-notice',
        'returns',
        'claims',
        'watchlist',
      ],
    ],
    ['Business', ['business', 'billing', 'coverage', 'international', 'about', 'contact', 'email']],
    [
      'Account',
      [
        'account',
        'address-book',
        'requests',
        'account-help',
        'preferences',
        ...(!session ? ['register', 'sign-in', 'forgot-password'] : []),
      ],
    ],
    ['Help', ['support', 'alerts', 'safety', 'privacy']],
  ];
  if (isAdmin()) sets.push(['Operations', ['operations', 'settings', 'request-inbox', 'service-notices', 'ebay']]);
  app.innerHTML =
    deskHead('Site Map', 'Find shipping tools and help by topic.', '') +
    `<div class="wide-frame guide-columns map-links">${sets
      .map(
        ([title, links]) =>
          `<section><h2>${title}</h2>${routeList(
            links.map((k) => [k]),
            title,
          )}</section>`,
      )
      .join('')}</div>`;
}
function contentRoute(page, arg) {
  if (page === 'status') {
    trackingGuide(arg);
    return true;
  }
  if (Object.hasOwn(contentPages, page)) {
    articlePage(page);
    return true;
  }
  const pages = {
    zip: zipLookup,
    support: supportHub,
    'tracking-support': trackingSupport,
    guide: shippingGuide,
    'how-to-ship': howToShip,
    services: servicesPage,
    packaging: packagingPage,
    about: companyPage,
    business: businessPage,
    contact: () => contactPage(),
    email: () => contactPage(true),
    privacy: () => policyPage(true),
    safety: () => policyPage(false),
    search: () => searchPage(arg),
    sitemap: directoryMap,
  };
  if (Object.hasOwn(pages, page)) {
    pages[page]();
    return true;
  }
  return false;
}

// Support messages and pickup windows do not create tracking events.
const pickupZones = {
  'America/New_York': 'Eastern',
  'America/Chicago': 'Central',
  'America/Denver': 'Mountain',
  'America/Phoenix': 'Arizona (Phoenix)',
  'America/Los_Angeles': 'Pacific',
  'America/Anchorage': 'Alaska',
  'America/Adak': 'Aleutian',
  'Pacific/Honolulu': 'Hawaii',
};
const pickupTimes = { am: 'Morning · 9 am–noon', pm: 'Afternoon · noon–5 pm', day: 'Flexible · 9 am–5 pm' };
const requestState = {
  open: 'Waiting for Team',
  responded: 'Team Replied',
  confirmed: 'Pickup Confirmed',
  declined: 'Declined',
  resolved: 'Resolved',
  cancelled: 'Cancelled',
  collected: 'Collected',
};
const requestStatus = (s) =>
  `<span class="case-state request-${esc(s)}">${esc(requestState[s] || status(s))}</span>`;
const requestClosed = (s) => ['resolved', 'cancelled', 'declined', 'collected'].includes(s);
const requestID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
function pickupZone(region) {
  if (region === 'HI') return 'Pacific/Honolulu';
  if (region === 'AZ') return 'America/Phoenix';
  if (region === 'AK') return 'America/Anchorage';
  if (['WA', 'CA', 'NV', 'OR'].includes(region)) return 'America/Los_Angeles';
  if (['CO', 'ID', 'MT', 'NM', 'UT', 'WY'].includes(region)) return 'America/Denver';
  if (
    ['AL', 'AR', 'IL', 'IA', 'KS', 'LA', 'MN', 'MS', 'MO', 'NE', 'ND', 'OK', 'SD', 'TN', 'TX', 'WI'].includes(
      region,
    )
  )
    return 'America/Chicago';
  return 'America/New_York';
}
function pickupDate(zone, add = 0, day = new Date()) {
  const a = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: 'numeric', day: 'numeric' })
      .formatToParts(day)
      .map((x) => [x.type, Number(x.value)]),
  );
  return new Date(Date.UTC(a.year, a.month - 1, a.day + add)).toISOString().slice(0, 10);
}
function dateWindow(row) {
  if (!row.preferred_day) return '';
  const day = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    weekday: 'short',
    year: 'numeric',
  }).format(new Date(row.preferred_day + 'T12:00:00Z'));
  return `<span class="window-note">${glyph('calendar', 17)} ${day} · ${esc(pickupTimes[row.preferred_window])} · ${esc(pickupZones[row.time_zone] || row.time_zone)}</span>`;
}
function deskRPC(action, params = {}) {
  return rpc('service_desk', { p_action: action, p_data: params });
}
function deskUpdates(admin, version, refresh) {
  let tick;
  const signal = () => {
    if (version !== routeVersion) return;
    clearTimeout(tick);
    tick = setTimeout(() => {
      if (version === routeVersion) refresh();
    }, 130);
  };
  onResume = signal;
  const topic = admin ? 'fulfillment-ops' : 'fulfillment-owner:' + session.user.id;
  poll = setInterval(() => {
    if (!document.hidden) signal();
  }, 18000);
  const before = routeCleanup;
  routeCleanup = () => {
    before();
    clearTimeout(tick);
  };
  privateUpdates(topic, { desk_changed: signal }, (joined) => {
    if (joined) signal();
  });
}
function requestBadges(t, admin) {
  const reply = t.state === 'confirmed' && t.needs_reply ? (admin ? 'Needs Reply' : 'Waiting for Team') : '';
  return requestStatus(t.state) + (reply ? '<span class="case-state request-open">' + reply + '</span>' : '');
}
function requestHeader(admin, trial, heading, extra = '') {
  return `<div class="workspace-title"><div><p class="scene-label">${admin ? 'Carrier Operations' : 'Your Account'}</p><h1 data-enter>${esc(heading)}</h1></div><div class="button-row">${extra}</div></div>
 ${trial ? '<p class="trial-ribbon">Private trial · These requests stay in the trial inbox. No real collection is arranged.</p>' : ''}`;
}
function threadRoute(admin, trial, id = '') {
  return (
    (admin ? 'request-inbox' : 'requests') +
    (id || (admin && trial) ? '/' + (admin && trial ? 'trial' + (id ? '~' : '') : '') + id : '')
  );
}
async function requestsPage(version, admin = false, arg = '') {
  const [key, num] = String(arg || '').split('~');
  if (!session) {
    app.innerHTML =
      deskHead(
        'Service Requests',
        'Sign in to request a pickup, read carrier replies and manage your requests.',
        'Help Center',
        'support',
        actionLink('sign-in', 'Sign In', 'btn') + actionLink('register', 'Create Account'),
      ) +
      `<section class="wide-frame desk-main"><article><h2>Other Ways to Get Help</h2>${routeList([
        ['track', 'Track Without Signing In', 'Use the number from your shipping label.', 'pin'],
        ['contact', 'Contact the Team', 'Find help with shipping, tracking or your account.', 'help'],
      ])}</article><aside><h2>Customer Service</h2>${contactLinks()}</aside></section>`;
    $('#app a[href="#sign-in"]')?.addEventListener('click', () => {
      nextAfterLogin = location.hash;
    });
    return;
  }
  if (admin && !isAdmin()) {
    shell('Support Inbox', '<p>Administrator access required.</p>' + actionLink('requests', 'View My Requests'));
    return;
  }
  const trial = admin ? key === 'trial' : trialMode;
  const id = admin && trial ? num : key;
  if (requestID.test(id || '')) {
    await readThread(version, admin, trial, id);
    return;
  }
  if (!admin && key && (Object.hasOwn(requestTags, key) || key === 'new')) {
    await createThread(version, key === 'new' ? 'other' : key, trackingID(num) ? num : '');
    return;
  }
  const extra = admin
    ? actionLink('operations', 'Manage Tracking', 'btn outline')
    : actionLink('requests/new', 'New Request', 'btn');
  app.innerHTML = `<section class="wide-frame workspace cases">
  ${requestHeader(admin, trial, admin ? 'Support Inbox' : 'My Service Requests', extra)}
  ${admin ? `<nav class="workspace-modes" aria-label="Inbox Type"><a href="#request-inbox" ${trial ? '' : 'aria-current="page"'}>Customer Requests</a><a href="#request-inbox/trial" ${trial ? 'aria-current="page"' : ''}>Trial Requests</a></nav>` : '<p class="muted">Follow the team’s replies here. Pickup windows require confirmation.</p>'}
  <nav class="case-tools">${admin ? actionLink('service-notices', 'Manage Service Notices') : actionLink('requests/pickup', 'Request a Pickup') + actionLink('requests/change', 'Change Delivery') + actionLink('requests/claim', 'Report a Problem')}</nav>
  <form class="workspace-search" id="case-search"><label>Find a Request<input type="search" name="q" maxlength="100" placeholder="Subject, request ID or tracking number"></label>
  <label>Show<select name="filter"><option value="all">All Requests</option><option value="pending">${admin ? 'Needs Reply' : 'Waiting for Team'}</option><option value="active">Active</option><option value="pickups">Pickup Requests</option><option value="closed">Closed</option></select></label>
  <button class="btn outline">Refresh</button></form>
  <p role="status" class="case-summary">Checking requests…</p><div id="case-queue"></div>
  <div class="button-row" id="desk-pages" hidden><button type="button" class="btn outline" data-prev>Previous</button><button type="button" class="btn outline" data-next>Next</button></div></section>`;
  const f = $('#case-search'),
    summary = $('.case-summary'),
    list = $('#case-queue'),
    pager = $('#desk-pages');
  if ((admin && key === 'pending') || (!admin && key === 'active')) f.elements.filter.value = key;
  let stamp = '',
    seq = 0,
    offset = 0,
    timer;
  const refresh = async () => {
    const n = ++seq;
    try {
      const data = await deskRPC('list', {
        admin,
        trial,
        offset,
        search: f.elements.q.value.trim(),
        filter: f.elements.filter.value,
      });
      if (routeVersion !== version || n !== seq) return;
      if (offset && data.total <= offset) {
        offset = Math.max(0, offset - 20);
        return refresh();
      }
      summary.textContent =
        (data.total
          ? `${offset + 1}–${Math.min(offset + 20, data.total)} of ${data.total}`
          : 'No Matching Requests') +
        ` · ${data.open} waiting for team · ${data.confirmed} pickups confirmed · ${date(new Date())}`;
      const next = JSON.stringify(data.items);
      if (stamp !== next) {
        stamp = next;
        list.innerHTML =
          data.items
            .map(
              (t) => `<a class="request-row" href="#${threadRoute(admin, trial, t.id)}">
      <div><small>${esc(requestTags[t.category])} · #${esc(t.id.slice(0, 8).toUpperCase())}</small><strong>${esc(t.topic)}</strong>${t.tracking ? `<span>${esc(t.tracking)}</span>` : ''}${dateWindow(t)}</div>
      <div>${requestBadges(t, admin)}<small>${esc(date(t.updated_at))}</small></div>${glyph('right', 19)}</a>`,
            )
            .join('') ||
          `<div class="empty-pool">${glyph('mail', 32)}<h2>No Requests Here</h2><p>${admin ? 'New requests appear here as customers submit them.' : 'Start a request or change your filters.'}</p></div>`;
      }
      pager.hidden = data.total <= 20;
      pager.querySelector('[data-next]').disabled = offset + 20 >= data.total;
      pager.querySelector('[data-prev]').disabled = offset === 0;
    } catch (err) {
      if (version === routeVersion) summary.textContent = err.message;
    }
  };
  const apply = () => {
    offset = 0;
    clearTimeout(timer);
    refresh();
  };
  f.onsubmit = (e) => {
    e.preventDefault();
    apply();
  };
  f.elements.filter.onchange = apply;
  f.elements.q.oninput = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (version === routeVersion) apply();
    }, 250);
  };
  pager.querySelector('[data-next]').onclick = () => {
    offset += 20;
    refresh();
  };
  pager.querySelector('[data-prev]').onclick = () => {
    offset = Math.max(0, offset - 20);
    refresh();
  };
  deskUpdates(admin, version, refresh);
  await refresh();
}

function composeFields() {
  return `<section id="pick-window" hidden>
 <label>Package<select name="label"><option value="">Checking available labels…</option></select></label><div class="eligible-issue" role="status"></div>
 <div class="pair-fields"><label>Preferred Pickup Day<input name="day" type="date"></label><label>Preferred Window<select name="window">${Object.entries(
   pickupTimes,
 )
   .map(([k, v]) => `<option value="${k}">${v}</option>`)
   .join('')}</select></label></div>
 <label>Time Zone at Pickup<select name="zone">${Object.entries(pickupZones)
   .map(([k, v]) => `<option value="${k}">${v}</option>`)
   .join('')}</select></label>
 <small>Check the local time zone, especially near a state border. Wait for our team to confirm the window.</small></section>`;
}
async function createThread(version, topic, number, support = false) {
  const reqID = crypto.randomUUID();
  app.innerHTML = `<section class="wide-frame workspace cases"><a class="section-back" href="#requests">← My Service Requests</a>
 ${requestHeader(false, trialMode, support ? 'Message Fulfillment' : 'New Service Request')}
 <div class="desk-main"><form id="case-form" class="clean-form">
  <label>What Do You Need?<select name="kind">${Object.entries(requestTags)
    .map(([k, label]) => `<option value="${k}" ${k === topic ? 'selected' : ''}>${label}</option>`)
    .join('')}</select></label>
  ${composeFields()}
  <label id="case-number">Tracking Number <span></span><input name="tracking" autocomplete="off" spellcheck="false" maxlength="70" value="${esc(number)}"></label>
  <label>Subject<input required minlength="3" maxlength="110" name="topic" value="${esc(requestPrompt[topic])}"></label>
  <label>Details<textarea required rows="5" maxlength="2000" name="message"></textarea></label>
  <div class="button-row"><a class="btn outline" href="#requests">Back</a><button type="submit" class="btn">${support ? 'Send Message' : 'Send Request'} ${glyph('arrow', 18)}</button></div>
  <div role="alert" class="inline-alert"></div>
 </form><aside><h2>What Happens Next?</h2><p>Fulfillment Support will reply in your <a href="#requests">service requests</a>. Sending a message does not change your label or tracking history.</p>
 <p>Keep passwords, card numbers and access codes out of your message.</p>${support ? supportAddress(true) : ''}${routeList(
   [
     ['shipments', 'View Labels'],
     ['pickup', 'How Pickup Works'],
     ['contact', 'Customer Service'],
   ],
 )}</aside></div></section>`;
  const f = $('#case-form'),
    el = (k) => f.elements.namedItem(k),
    box = $('#pick-window'),
    issue = $('.eligible-issue'),
    err = f.querySelector('[role=alert]'),
    submit = f.querySelector('[type=submit]');
  let eligible = null,
    loading = false,
    userEdited = false,
    last = topic;
  function setDates() {
    if (!el('zone').value) return;
    const day = el('day'),
      zone = el('zone').value;
    day.min = pickupDate(zone, 1);
    day.max = pickupDate(zone, 30);
    if (day.value && day.value < day.min) day.value = '';
  }
  function choose() {
    const shipment = eligible?.find((p) => p.tracking_number === el('label').value);
    if (shipment) {
      el('zone').value = pickupZone(shipment.region);
      setDates();
    }
  }
  async function labels() {
    if (eligible || loading) return;
    loading = true;
    submit.disabled = true;
    try {
      const list = await deskRPC('eligible');
      if (routeVersion !== version) return;
      eligible = list;
      el('label').innerHTML =
        '<option value="">Select a Label</option>' +
        list
          .map(
            (s) =>
              `<option value="${esc(s.tracking_number)}">${esc(s.tracking_number)} · ${esc(s.city)}, ${esc(s.region)} → ${esc(s.destination)}</option>`,
          )
          .join('');
      const hit = number && list.some((s) => s.tracking_number === number);
      if (hit) el('label').value = number;
      if (!list.length) {
        issue.innerHTML =
          'No unused labels waiting for pickup. ' +
          linkTo('ship', 'Create a Shipment') +
          ' or ' +
          linkTo('requests', 'check your current requests') +
          '.';
      } else if (number && !hit)
        issue.textContent = 'That label is unavailable or already has a pickup. Choose another eligible label.';
      else if (list.length === 100)
        issue.textContent = 'Showing your 100 newest eligible labels. Contact the team for older shipments.';
      choose();
    } catch {
      issue.innerHTML = 'Could not load labels. <button type="button" class="plain">Try Again</button>';
      issue.querySelector('button').onclick = () => {
        issue.textContent = 'Checking labels…';
        labels();
      };
    } finally {
      loading = false;
      submit.disabled = el('kind').value === 'pickup' && !eligible?.length;
    }
  }
  function syncTopic() {
    const kind = el('kind').value,
      pick = kind === 'pickup';
    if (!userEdited || el('topic').value === requestPrompt[last]) el('topic').value = requestPrompt[kind];
    last = kind;
    err.textContent = '';
    box.hidden = !pick;
    $('#case-number').hidden = pick;
    el('tracking').disabled = pick;
    el('tracking').required = ['redelivery', 'change', 'claim', 'missing'].includes(kind);
    $('#case-number span').textContent = el('tracking').required ? ' (required)' : ' (optional)';
    for (const k of ['label', 'day', 'window', 'zone']) {
      el(k).disabled = !pick;
      el(k).required = pick;
    }
    el('message').placeholder = pick
      ? 'Where should the driver meet you at the pickup address?'
      : kind === 'coverage'
        ? 'Enter both ZIP codes, the package size and a preferred pickup day.'
        : 'Tell us what happened and how we can help.';
    submit.disabled = pick && !eligible?.length;
    if (pick) {
      setDates();
      labels();
    }
  }
  el('label').onchange = choose;
  el('zone').onchange = setDates;
  el('kind').onchange = syncTopic;
  el('topic').oninput = () => (userEdited = true);
  syncTopic();
  f.onsubmit = async (e) => {
    e.preventDefault();
    if (submit.disabled) return;
    const pick = el('kind').value === 'pickup',
      value = pick ? el('label').value : el('tracking').value,
      tracking = normalizeTracking(value);
    if (value.trim() && !trackingID(tracking)) {
      err.textContent = 'Check the tracking number from your label.';
      return;
    }
    const data = {
      id: reqID,
      category: el('kind').value,
      topic: el('topic').value.trim(),
      tracking,
      message: el('message').value.trim(),
    };
    if (!data.message || data.topic.length < 3) {
      err.textContent = 'Enter a subject and message.';
      return;
    }
    if (pick) Object.assign(data, { day: el('day').value, window: el('window').value, zone: el('zone').value });
    busy(f, true);
    err.textContent = '';
    try {
      const r = await deskRPC('create', data);
      if (!requestID.test(r?.id || ''))
        throw new Error('We could not confirm your request. Try again here to avoid creating a duplicate.');
      if (version === routeVersion) location.hash = threadRoute(false, trialMode, r.id);
    } catch (ex) {
      err.textContent = ex.message;
      busy(f, false);
    }
  };
}
function responseOptions(t, admin) {
  const options = admin
    ? [
        ['responded', 'Reply to Customer'],
        ...(t.category === 'pickup' ? [['confirmed', 'Confirm Selected Pickup Window']] : []),
        ['resolved', 'Resolve Request'],
        ['declined', 'Decline Request'],
        ['cancelled', 'Cancel Request'],
      ]
    : [
        ['open', 'Reply to Team'],
        ['cancelled', 'Cancel Request'],
      ];
  return `<form id="case-reply" class="clean-form"><h2>Reply</h2><p data-confirmed-note class="field-hint" hidden>Sending a reply keeps the confirmed pickup window. Closing or cancelling this request ends the pickup arrangement.</p><label>Action<select name="state">${options.map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
 <label>Message<textarea name="message" maxlength="2000" rows="4" required placeholder="Write a reply"></textarea></label>
 <label class="check-line" hidden><input name="ack" type="checkbox"><span></span></label><button class="btn">Send Reply ${glyph('send', 17)}</button><div role="alert" class="inline-alert"></div></form>`;
}
async function readThread(version, admin, trial, id) {
  const back = threadRoute(admin, trial);
  app.innerHTML = `<section class="wide-frame workspace cases"><a class="section-back" href="#${back}">← ${admin ? 'Support Inbox' : 'My Service Requests'}</a>
 <div id="case-title"></div><div class="case-summary" role="status">Opening conversation…</div>
 <div class="desk-main" hidden><article><ol class="conversation" aria-label="Conversation" aria-live="polite"></ol><div id="reply-area"></div></article>
 <aside id="case-detail"></aside></div></section>`;
  const state = $('.case-summary'),
    head = $('#case-title'),
    aside = $('#case-detail'),
    log = $('.conversation'),
    area = $('#reply-area');
  let rev = 0,
    seq = 0,
    receipt = crypto.randomUUID(),
    sending = false;
  async function refresh() {
    const n = ++seq;
    try {
      const t = await deskRPC('read', { id, admin, trial });
      if (n !== seq || version !== routeVersion) return;
      const oldRev = rev;
      rev = t.rev;
      if (oldRev === rev && !state.dataset.error) return;
      head.innerHTML = requestHeader(admin, trial, t.topic, requestBadges(t, admin));
      $('.desk-main').hidden = false;
      state.textContent = `${requestTags[t.category]} · Request #${id.slice(0, 8).toUpperCase()} · ${date(t.updated_at)}`;
      delete state.dataset.error;
      aside.innerHTML = `<h2>Request Details</h2>
   ${t.owner_email ? `<p>${esc(t.owner_email)}</p>` : ''}${t.preferred_day ? `<h3>${t.state === 'confirmed' ? 'Confirmed Window' : 'Requested Window'}</h3>${dateWindow(t)}` : ''}
   ${t.tracking ? `<h3>Package</h3><a class="number" href="#track/${esc(t.tracking)}">${esc(t.tracking)}</a>${t.shipment ? `<p>${actionLink('shipment/' + t.shipment, 'Shipment Details')}</p>` : ''}` : ''}
   <p>Replies use Eastern Time. Pickup windows use the selected local time zone.</p>
   ${actionLink(back, 'All Requests')}`;
      log.innerHTML = t.messages
        .map(
          (m) =>
            `<li class="${m.team ? 'from-team' : ''}"><div><strong>${m.automated ? 'Shipment Update' : m.team ? 'Fulfillment Team' : admin ? 'Customer' : 'You'}</strong><time datetime="${esc(m.date)}">${esc(date(m.date))}</time></div><p>${esc(m.text)}</p>${requestStatus(m.state)}</li>`,
        )
        .join('');
      if (requestClosed(t.state)) {
        area.innerHTML = `<div class="desk-tool"><strong>Request Closed</strong>${admin ? '' : '<p>' + linkTo('requests/new', 'Start a New Request') + '</p>'}</div>`;
        return;
      }
      function showBookingState() {
        const form = area.querySelector('form');
        const note = form.querySelector('[data-confirmed-note]');
        const confirm = form.elements.state.querySelector('[value="confirmed"]');
        note.hidden = t.category !== 'pickup' || t.state !== 'confirmed';
        if (confirm) {
          confirm.disabled = t.state === 'confirmed';
          confirm.hidden = confirm.disabled;
          if (confirm.disabled && form.elements.state.value === 'confirmed') {
            form.elements.state.value = 'responded';
            form.elements.state.onchange?.();
          }
        }
      }
      if (area.querySelector('form')) {
        showBookingState();
        const f = area.querySelector('form');
        if (!sending && oldRev !== rev && (f.elements.message.value.trim() || f.elements.ack.checked)) {
          f.querySelector('[role=alert]').textContent = 'A new update arrived. Check it before sending your reply.';
          f.elements.ack.checked = false;
        }
        return;
      }
      area.innerHTML = responseOptions(t, admin);
      const f = area.querySelector('form'),
        a = f.elements.ack,
        issue = f.querySelector('[role=alert]');
      function mark() {
        const s = f.elements.state.value,
          needed = ['confirmed', 'resolved', 'declined', 'cancelled'].includes(s);
        a.checked = false;
        a.required = needed;
        a.closest('label').hidden = !needed;
        a.nextElementSibling.textContent =
          s === 'confirmed'
            ? trial
              ? 'Simulate this pickup in the private trial inbox only. No driver will be dispatched.'
              : 'I verified this pickup address, local window and driver availability.'
            : 'I understand this closes the request.';
      }
      f.elements.state.onchange = mark;
      mark();
      showBookingState();
      f.onsubmit = async (e) => {
        e.preventDefault();
        if (sending) return;
        const message = f.elements.message.value.trim(),
          payload = { id, admin, trial, receipt, rev, state: f.elements.state.value, message };
        if (!message) {
          issue.textContent = 'Add your reply.';
          return;
        }
        sending = true;
        busy(f, true);
        issue.textContent = '';
        try {
          await deskRPC('reply', payload);
          receipt = crypto.randomUUID();
          f.reset();
          mark();
          await refresh();
        } catch (ex) {
          issue.textContent = ex.message;
          await refresh();
        } finally {
          sending = false;
          busy(f, false);
        }
      };
    } catch (e) {
      if (version === routeVersion && n === seq) {
        state.textContent = e.message;
        state.dataset.error = '1';
      }
    }
  }
  deskUpdates(admin, version, refresh);
  await refresh();
}

// Public alerts are independent of package events. Never infer a parcel status from an alert.
async function showServiceAlerts(version) {
  const feed = $('[data-public-alerts]');
  if (!feed) return;
  let running = false,
    last;
  async function sync() {
    if (version !== routeVersion || running) return;
    running = true;
    try {
      const notices = await rpc('notices');
      if (version !== routeVersion) return;
      const key = JSON.stringify(notices);
      if (key === last) return;
      last = key;
      feed.innerHTML =
        notices
          .map(
            (n) =>
              `<article><small>${esc(n.area)}</small><h2>${esc(n.title)}</h2><p>${esc(n.body)}</p><small>Posted ${esc(date(n.published))} · Expires ${esc(date(n.expires))}</small></article>`,
          )
          .join('') ||
        '<article><h2>No Active Service Notices</h2><p>Check the tracking history for any changes to your shipment.</p></article>';
    } catch {
      if (version === routeVersion) {
        last = null;
        feed.innerHTML =
          '<p role="alert">Could not check service notices. <button type="button" class="plain">Try Again</button></p>';
        feed.querySelector('button').onclick = sync;
      }
    } finally {
      running = false;
    }
  }
  onResume = sync;
  poll = setInterval(() => {
    if (!document.hidden) sync();
  }, 30000);
  await sync();
}
async function noticesPage(version) {
  if (!requireUser()) return;
  if (!isAdmin()) {
    shell(
      'Service Notices',
      '<p>Administrator access required.</p>' + actionLink('alerts', 'See Public Service Notices'),
    );
    return;
  }
  app.innerHTML = `<section class="wide-frame workspace cases">
 <a class="section-back" href="#operations">← Manage Tracking</a>
 ${requestHeader(true, false, 'Service Notices', actionLink('alerts', 'View Public Notices', 'btn outline'))}
 <div class="desk-main notice-work">
 <article><h2>Public Updates</h2>
 <p>Active notices appear on the Service alerts page. Expired or retired notices stay private.</p>
 <div role="status" id="notice-result">Checking notices…</div>
 <div id="notice-list" class="live-alerts"></div></article>
 <aside><h2>New Notice</h2>
 <form class="clean-form" id="post-notice">
 <label>Area or route<input name="area" required maxlength="90" minlength="2" placeholder="City, state or ZIP range"></label>
 <label>Headline<input name="title" required maxlength="110" minlength="4"></label>
 <label>What Customers Should Know<textarea name="body" maxlength="1000" rows="6" required minlength="5"></textarea></label>
 <label>Keep Visible For<select name="hours">${[
   [1, '1 hour'],
   [4, '4 hours'],
   [12, '12 hours'],
   [24, '24 hours'],
   [48, '2 days'],
   [72, '3 days'],
   [168, '1 week'],
 ]
   .map(([n, name]) => `<option value="${n}" ${n === 24 ? 'selected' : ''}>${name}</option>`)
   .join('')}</select></label>
 <label class="check-line"><input type="checkbox" name="confirm" required><span>I checked the details and removed all personal information. This notice will be public.</span></label>
 <button class="btn">Publish Notice</button><div role="alert" class="inline-alert"></div></form></aside></div></section>`;
  const f = $('#post-notice'),
    list = $('#notice-list'),
    summary = $('#notice-result'),
    issue = f.querySelector('[role=alert]');
  let seq = 0,
    saving = false,
    id = crypto.randomUUID();
  async function update(action = 'list', data = {}) {
    const n = ++seq;
    const result = await rpc('manage_notice', { p_action: action, p_data: data });
    if (version !== routeVersion || seq !== n) return;
    const visible = result.filter((r) => r.active);
    summary.textContent = `${visible.length} active · ${result.length} recent notices`;
    list.innerHTML =
      result
        .map(
          (
            r,
          ) => `<article><small>${r.active ? 'Active' : r.retired_at ? 'Retired' : 'Expired'} · ${esc(r.area)}</small>
      <h3>${esc(r.headline)}</h3><p>${esc(r.body)}</p>
      <small>Published ${esc(date(r.published_at))} · ${r.retired_at ? 'Retired' : r.active ? 'Expires' : 'Expired'} ${esc(date(r.retired_at || r.expires_at))}</small>
      ${r.active ? `<button type="button" class="plain" data-retire="${esc(r.id)}">Retire Notice</button>` : ''}</article>`,
        )
        .join('') || '<p>No notices published yet.</p>';
    list.querySelectorAll('[data-retire]').forEach(
      (b) =>
        (b.onclick = () => {
          if (saving) return;
          const row = visible.find((r) => r.id === b.dataset.retire);
          const layer = modal(
            'Retire this Notice?',
            `<p>${esc(row.headline)}</p><p>This removes it from public view.</p><div class="button-row"><button class="btn outline" data-keep>Keep Active</button><button class="btn" data-retire-now>Retire Notice</button></div><div role="alert"></div>`,
          );
          layer.querySelector('[data-keep]').onclick = closeModal;
          layer.querySelector('[data-retire-now]').onclick = async () => {
            if (saving) return;
            saving = true;
            busy(layer, true);
            try {
              await update('retire', { id: row.id });
              if (layer.isConnected) closeModal();
            } catch (e) {
              layer.querySelector('[role=alert]').textContent = e.message;
            } finally {
              saving = false;
              busy(layer, false);
            }
          };
        }),
    );
  }
  f.onsubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    const values = Object.fromEntries(new FormData(f));
    const data = {
      id,
      area: values.area.trim(),
      title: values.title.trim(),
      body: values.body.trim(),
      expires: new Date(Date.now() + Number(values.hours) * 3600000).toISOString(),
    };
    issue.classList.remove('notice-success');
    if (data.area.length < 2 || data.title.length < 4 || data.body.length < 5) {
      issue.textContent = 'Complete all three fields before publishing.';
      return;
    }
    saving = true;
    busy(f, true);
    issue.textContent = 'Publishing…';
    try {
      await update('publish', data);
      id = crypto.randomUUID();
      f.reset();
      issue.textContent = 'Notice published.';
      issue.classList.add('notice-success');
    } catch (ex) {
      issue.textContent = ex.message;
    } finally {
      saving = false;
      busy(f, false);
    }
  };
  async function refresh() {
    if (saving) return;
    try {
      await update();
    } catch (e) {
      summary.textContent = e.message;
    }
  }
  poll = setInterval(() => {
    if (!document.hidden) refresh();
  }, 60000);
  onResume = refresh;
  await refresh();
}

// US address tools. Only street text, never the rest of the form, is sent for lookup.
const zipChunks = new Map();
const postalCredit = '<a href="https://www.geonames.org/" target="_blank" rel="noopener">GeoNames</a>';
const addressCredit =
  'Powered by <a href="https://www.geoapify.com/" target="_blank" rel="noopener">Geoapify</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a> · ' +
  postalCredit;
const postalPattern = /^\d{5}(?:-\d{4})?$/;
function readZipRows(text) {
  const bucket = new Map();
  for (const line of text.split(/\r?\n/)) {
    const [zip, region, city] = line.split('\t');
    if (zip?.length === 5 && city && region?.length === 2) bucket.set(zip, { region, city });
  }
  return bucket;
}
async function postalLocation(zip) {
  if (!postalPattern.test(zip || '')) return null;
  const key = zip[0];
  let wait = zipChunks.get(key);
  if (!wait) {
    wait = fetch('/assets/us-zip-' + key + '.txt?v=20261231', {
      credentials: 'omit',
      signal: AbortSignal.timeout(5200),
    })
      .then((r) => {
        if (!r.ok) throw Error('Postal data unavailable');
        return r.text();
      })
      .then(readZipRows)
      .catch((e) => {
        zipChunks.delete(key);
        throw e;
      });
    zipChunks.set(key, wait);
  }
  return (await wait).get(zip.slice(0, 5)) || null;
}
function suggestedAddress(x, postal, query) {
  if (!x || !x.line1 || !x.city || !postalPattern.test(x.postal_code) || !usStates.some((s) => s[0] === x.region))
    return null;
  const typed = query.match(/^\s*(\d+[-\w]*)\s+/i)?.[1];
  if (typed && x.line1.split(/\s+/)[0].toLowerCase() !== typed.toLowerCase()) return null;
  const city = postal?.region === x.region ? postal.city : x.city;
  return {
    line1: x.line1,
    postal_code: x.postal_code,
    region: x.region,
    city,
    locality: city.toLowerCase() !== x.city.toLowerCase() ? x.city : '',
  };
}
function validPhone(raw) {
  const phone = String(raw || '')
    .trim()
    .replace(/\s*(?:x|ext\.?)\s*\d{1,7}\s*$/i, '');
  return /^\+?[\d(). -]+$/.test(phone) && /^1?[2-9]\d{2}[2-9]\d{6}$/.test(phone.replace(/\D/g, ''));
}
function displayPhone(raw) {
  if (!validPhone(raw)) return raw.trim();
  const ext = raw.match(/(?:x|ext\.?)\s*(\d{1,7})\s*$/i),
    d = raw
      .slice(0, ext?.index ?? raw.length)
      .replace(/\D/g, '')
      .slice(-10);
  return '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6) + (ext ? ' ext ' + ext[1] : '');
}
function bindPhone(el) {
  if (!el || el.dataset.formatted) return;
  el.dataset.formatted = '1';
  el.inputMode = 'tel';
  el.maxLength = 33;
  el.placeholder = el.closest('.ship-floating') ? ' ' : '(201) 555-0123';
  const validate = () =>
    el.setCustomValidity(
      el.value && !validPhone(el.value) ? 'Enter a US phone number with area code, like (201) 555-0123.' : '',
    );
  el.addEventListener('input', validate);
  el.addEventListener('blur', () => {
    el.value = displayPhone(el.value);
    validate();
  });
}
function bindPostal(form, prefix) {
  const field = (k) => form.elements.namedItem(prefix + k),
    zip = field('postal_code');
  if (!zip || zip.dataset.postal) return;
  zip.maxLength = 10;
  zip.dataset.postal = '1';
  let job = 0;
  const hint = document.createElement('small');
  hint.className = 'postal-hint';
  hint.setAttribute('role', 'status');
  hint.hidden = true;
  zip.closest('label').after(hint);
  const refresh = async () => {
    const id = ++job,
      code = zip.value.trim();
    hint.hidden = true;
    hint.replaceChildren();
    if (!postalPattern.test(code) || code.slice(0, 5) === '00000') return;
    let found;
    try {
      found = await postalLocation(code);
    } catch {
      return;
    }
    if (!found || id !== job || !zip.isConnected || zip.value.trim() !== code) return;
    const c = field('city'),
      s = field('region');
    if (!c || !s) return;
    const apply = () => {
      c.value = found.city;
      s.value = found.region;
      if (form.id === 'shipping-form') {
        showFieldError(c);
        showFieldError(s);
      }
      hint.hidden = true;
      hint.replaceChildren();
    };
    if (s.value === found.region && c.value.trim().toLowerCase() === found.city.toLowerCase()) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'plain';
    btn.textContent = 'Use ' + found.city + ', ' + found.region;
    btn.onclick = apply;
    hint.append(
      document.createTextNode(
        s.value && found.region !== s.value ? 'Check the state for ' + code + '. ' : 'ZIP match · ',
      ),
      btn,
    );
    hint.hidden = false;
  };
  zip.addEventListener('input', () => {
    if (/^\d{6,9}$/.test(zip.value)) zip.value = zip.value.slice(0, 5) + '-' + zip.value.slice(5);
    zip.setCustomValidity(zip.value.startsWith('00000') ? 'Enter a valid ZIP code.' : '');
    refresh();
  });
  for (const k of ['region', 'city']) field(k)?.addEventListener('change', refresh);
  form.addEventListener('address-picked', () => {
    ++job;
    hint.hidden = true;
    hint.replaceChildren();
  });
}
function streetLookup(form, prefix) {
  const key = (k) => form.elements.namedItem(prefix + k),
    input = key('address');
  bindPhone(key('phone'));
  bindPostal(form, prefix);
  if (!input || input.hasAttribute('aria-controls')) return;
  const label = input.closest('label');
  const main = document.createElement('div');
  main.className = 'street-control';
  label.before(main);
  main.append(label);
  const id = 'lookup-' + prefix.replace(/[^a-z]+/gi, '') + '-' + crypto.randomUUID().slice(0, 6);
  main.insertAdjacentHTML(
    'beforeend',
    `<div id="${id}" class="street-menu" role="listbox" aria-label="US Address Suggestions" hidden></div>
  <div class="street-note"><button type="button" class="plain" aria-pressed="false">Enter Manually</button><small>${addressCredit}</small></div>
  <small class="street-feedback" id="${id}-info" role="status" aria-live="polite"></small>`,
  );
  const list = main.querySelector('.street-menu'),
    toggle = main.querySelector('button'),
    note = main.querySelector('.street-feedback');
  input.autocomplete = 'off';
  input.spellcheck = false;
  for (const [k, v] of Object.entries({
    role: 'combobox',
    'aria-autocomplete': 'list',
    'aria-controls': id,
    'aria-expanded': 'false',
    'aria-haspopup': 'listbox',
    'aria-describedby': id + '-info',
  }))
    input.setAttribute(k, v);
  let seq = 0,
    timer,
    controller,
    items = [],
    active = -1,
    manual = false,
    picked = null;
  const memo = new Map();
  function dismiss() {
    active = -1;
    list.hidden = true;
    input.removeAttribute('aria-activedescendant');
    input.setAttribute('aria-expanded', 'false');
  }
  function reset() {
    ++seq;
    clearTimeout(timer);
    controller?.abort();
    dismiss();
    items = [];
    note.textContent = '';
  }
  function select(item) {
    if (!item) return;
    reset();
    input.value = item.line1;
    for (const [k, v] of Object.entries({ city: item.city, region: item.region, postal_code: item.postal_code })) {
      const el = key(k);
      el.value = v;
      el.setCustomValidity('');
    }
    form.dispatchEvent(new Event('address-picked'));
    picked = item;
    if (form.id === 'shipping-form')
      for (const field of [input, key('city'), key('region'), key('postal_code')]) showFieldError(field);
    note.textContent = 'Check the address and add a unit if needed.';
    (key('address2') || key('city')).focus({ preventScroll: true });
  }
  function show(source) {
    items = source;
    list.replaceChildren();
    active = -1;
    if (!items.length) {
      note.textContent = 'No matching street found. Add a city or ZIP, or enter the address manually.';
      dismiss();
      return;
    }
    items.forEach((item, i) => {
      const option = document.createElement('div');
      option.id = id + '-' + i;
      option.role = 'option';
      option.setAttribute('aria-selected', 'false');
      option.innerHTML =
        glyph('pin', 19) +
        `<div><strong>${esc(item.line1)}</strong><small>${esc(item.city)}, ${esc(item.region)} ${esc(item.postal_code)}${item.locality ? ' · ' + esc(item.locality) : ''}</small></div>`;
      option.onmousedown = (e) => e.preventDefault();
      option.onclick = () => select(item);
      list.append(option);
    });
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    note.textContent = items.length + ' suggestions. Use the arrow keys to choose.';
    const field = input.getBoundingClientRect(),
      space = window.innerHeight - field.bottom,
      base = main.getBoundingClientRect();
    list.style.setProperty('--field-edge', field.bottom - base.top + 4 + 'px');
    list.style.setProperty('--field-top', base.bottom - field.top + 4 + 'px');
    list.classList.toggle('above', space < 195 && field.top > 250 && !main.closest('.modal'));
    revealPanel(list);
  }
  const activate = (i) => {
    active = (i + items.length) % items.length;
    [...list.children].forEach((el, j) => el.setAttribute('aria-selected', String(j === active)));
    const el = list.children[active];
    input.setAttribute('aria-activedescendant', el.id);
    el.scrollIntoView({ block: 'nearest' });
  };
  async function search(q, n) {
    if (n !== seq || !input.isConnected || manual) return;
    if (memo.has(q)) return show(memo.get(q));
    const ac = new AbortController();
    controller = ac;
    note.textContent = 'Looking up US streets…';
    const timeout = setTimeout(() => ac.abort(), 9200);
    try {
      const { data, error } = await db.functions.invoke('us-address', { body: { text: q }, signal: ac.signal });
      if (error || !Array.isArray(data?.matches) || ac.signal.aborted) throw Error('Unavailable');
      if (n !== seq || !input.isConnected) return;
      const results = await Promise.all(
        data.matches.map(async (a) =>
          suggestedAddress(a, await postalLocation(a.postal_code).catch(() => null), q),
        ),
      );
      if (n !== seq || input.value.trim() !== q || !input.isConnected || manual) return;
      const unique = [
        ...new Map(results.filter(Boolean).map((a) => [[a.line1, a.region, a.postal_code].join('|'), a])).values(),
      ];
      if (memo.size > 20) memo.clear();
      memo.set(q, unique);
      show(unique);
    } catch {
      if (n === seq && input.isConnected) {
        dismiss();
        note.textContent = 'Suggestions are unavailable. You can enter the address manually.';
      }
    } finally {
      clearTimeout(timeout);
    }
  }
  function schedule() {
    reset();
    const q = input.value.trim();
    if (manual || q.length < 4 || q.length > 110 || !/[a-z]/i.test(q) || /[<>@]/.test(q)) return;
    const n = seq;
    timer = setTimeout(() => search(q, n), 380);
  }
  input.addEventListener('input', (e) => {
    if (picked && picked.line1 !== input.value) {
      for (const k of ['city', 'region', 'postal_code']) if (key(k).value === picked[k]) key(k).value = '';
      picked = null;
    }
    if (!e.isComposing) schedule();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && (!list.hidden || controller || timer)) {
      e.preventDefault();
      e.stopPropagation();
      reset();
      return;
    }
    if (e.key === 'Tab') {
      reset();
      return;
    }
    if (e.key === 'Enter' && list.hidden && !manual) {
      e.preventDefault();
      if (picked && picked.line1 === input.value) (key('address2') || key('city')).focus();
      else schedule();
      return;
    }
    if (e.key === 'Enter' && !list.hidden) {
      e.preventDefault();
      if (active >= 0) select(items[active]);
      else {
        dismiss();
        note.textContent = 'Select a match or complete the address manually.';
      }
      return;
    }
    if (!['ArrowDown', 'ArrowUp'].includes(e.key) || manual) return;
    e.preventDefault();
    if (list.hidden) {
      if (items.length) show(items);
      else {
        schedule();
        return;
      }
    }
    activate(active < 0 ? (e.key === 'ArrowUp' ? items.length - 1 : 0) : active + (e.key === 'ArrowDown' ? 1 : -1));
  });
  input.addEventListener('focus', () => {
    if (!manual && memo.has(input.value.trim()) && input.value !== picked?.line1)
      show(memo.get(input.value.trim()));
  });
  input.addEventListener('blur', () => {
    clearTimeout(timer);
    setTimeout(() => {
      if (document.activeElement !== input) reset();
    }, 180);
  });
  toggle.onclick = () => {
    manual = !manual;
    reset();
    toggle.textContent = manual ? 'Use Address Suggestions' : 'Enter Manually';
    toggle.setAttribute('aria-pressed', String(manual));
    input.focus({ preventScroll: true });
    if (!manual) schedule();
  };
  form.addEventListener('address-reset', () => {
    picked = null;
    reset();
  });
}
function bindAddressSuggestions(f) {
  for (const prefix of ['from_', 'to_']) {
    streetLookup(f, prefix);
    placeBookTools(f, prefix);
  }
}
function serializeAddress(form, prefix) {
  const fields = ['name', 'contact_name', 'email', 'phone', 'address', 'address2', 'city', 'region', 'postal_code'];
  const data = Object.fromEntries(fields.map((k) => [k, form.elements.namedItem(prefix + k)?.value.trim() || '']));
  data.country = 'United States';
  data.phone = displayPhone(data.phone);
  data.residential = !!form.elements.namedItem(prefix + 'residential')?.checked;
  return data;
}
function setFormAddress(f, prefix, addr) {
  f.dispatchEvent(new Event('address-reset'));
  for (const k of [
    'name',
    'contact_name',
    'email',
    'phone',
    'address',
    'address2',
    'city',
    'region',
    'postal_code',
    'residential',
  ]) {
    const field = f.elements.namedItem(prefix + k);
    if (!field) continue;
    if (k === 'residential') field.checked = !!addr[k];
    else field.value = addr[k] || '';
    field.setCustomValidity('');
    if (f.id === 'shipping-form' && (field.value || field.classList.contains('invalid'))) showFieldError(field);
  }
  f.dispatchEvent(new Event('address-picked'));
}
function zipLookup() {
  app.innerHTML =
    deskHead(
      'Look Up a ZIP Code',
      'Find the city and state for a US ZIP code before entering a shipping address.',
      'Shipping Guide',
      'guide',
    ) +
    `<div class="wide-frame desk-main"><article>
 <form id="zip-checker" class="clean-form"><label>US ZIP Code<input required name="zip" inputmode="numeric" maxlength="10" placeholder="5 digits or ZIP+4" autocomplete="postal-code" pattern="[0-9]{5}(-[0-9]{4})?"></label><button class="btn">Look Up ZIP ${glyph('search', 17)}</button>
 <div role="status"></div><p class="field-hint">US postal places adapted from ${postalCredit} under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>. A ZIP can serve several neighborhoods. Confirm the address with the recipient.</p></form></article>
 <aside><h2>Next Steps</h2>${routeList([['address-guide'], ['ship'], ['coverage'], ['address-book']])}</aside></div>`;
  const f = $('#zip-checker'),
    out = f.querySelector('[role=status]');
  f.oninput = () => out.replaceChildren();
  f.onsubmit = async (e) => {
    e.preventDefault();
    const zip = f.elements.zip.value;
    try {
      const a = await postalLocation(zip);
      if (zip !== f.elements.zip.value) return;
      out.innerHTML = a
        ? `<div class="zip-answer"><h2>${esc(a.city)}, ${esc(a.region)} ${esc(zip)}</h2><p>${esc(usStates.find(([v]) => v === a.region)?.[1])}, United States</p></div>`
        : 'This ZIP is not in our US directory. Check it with the recipient.';
    } catch {
      out.textContent = 'The directory could not load. Please retry.';
    }
  };
}

// Modal editors are scoped to the current account. No personal details in local storage.
function contactSummary(a) {
  return `<strong>${esc(a.name)}</strong><span>${esc([a.address, a.address2].filter(Boolean).join(', '))}</span><span>${esc(a.city)}, ${esc(a.region)} ${esc(a.postal_code)}</span>`;
}
function pickContact(prefix, form) {
  const list = modal(
    prefix === 'from_' ? 'Choose a Sender' : 'Choose a Recipient',
    `<div class="contact-picker"><label>Search Saved Addresses<input type="search" placeholder="Name, address or city"></label><div role="status">Opening address book…</div><div class="picker-results"></div><a href="#address-book">Manage Addresses</a></div>`,
  );
  const el = list.querySelector('.picker-results'),
    msg = list.querySelector('[role=status]'),
    field = list.querySelector('input');
  rpc('saved_contacts')
    .then((items) => {
      if (!el.isConnected) return;
      function paint() {
        const q = field.value.trim().toLowerCase();
        const subset = items.filter((it) => contactMatches(it, q));
        msg.textContent = items.length
          ? subset.length
            ? ''
            : 'No matching addresses.'
          : 'No saved addresses. Fill in the form, then select Save address.';
        el.innerHTML = subset
          .map(
            (it) =>
              `<button type="button" class="contact-pick"><b>${esc(it.nickname)}</b>${contactSummary(it.address)}${prefix === 'from_' && !it.address.email ? '<small>Add the sender email after choosing this address.</small>' : ''}</button>`,
          )
          .join('');
        el.querySelectorAll('button').forEach(
          (b, i) =>
            (b.onclick = () => {
              closeModal();
              if (!form.isConnected) return;
              setFormAddress(form, prefix, subset[i].address);
              const email = form.elements.namedItem(prefix + 'email');
              if (prefix === 'from_' && !email.value) email.value = session?.user?.email || '';
              const focus = form.elements.namedItem(prefix + 'name');
              focus?.focus();
            }),
        );
      }
      field.oninput = paint;
      paint();
      field.focus();
    })
    .catch((e) => (msg.textContent = e.message));
}
function contactMatches(it, q) {
  const a = it.address;
  return (
    !q ||
    [it.nickname, a.name, a.contact_name, a.address, a.address2, a.city, a.region, a.postal_code, a.phone, a.email]
      .join(' ')
      .toLowerCase()
      .includes(q)
  );
}
function placeBookTools(form, prefix) {
  const block = form.elements.namedItem(prefix + 'name').closest('.ship-address-grid');
  if (!block) return;
  const header = block.previousElementSibling;
  const layout = document.createElement('div');
  layout.className = 'contact-heading';
  header.before(layout);
  layout.append(header);
  if (session) {
    layout.insertAdjacentHTML(
      'beforeend',
      `<div class="button-row"><button class="plain" type="button" data-use>${glyph('bookmark', 17)} Use Saved Address</button><button class="plain" type="button" data-store>Save Address</button></div>`,
    );
    layout.querySelector('[data-use]').onclick = () => pickContact(prefix, form);
    layout.querySelector('[data-store]').onclick = () => {
      const fields = [...block.querySelectorAll('input[name]:not([type=hidden]),select')];
      const bad = fields.filter((x) => !showFieldError(x));
      if (bad.length) {
        bad[0].focus();
        return;
      }
      const a = serializeAddress(form, prefix);
      const id = crypto.randomUUID();
      const layer = modal(
        'Save to Address Book',
        `<div class="stored-line">${contactSummary(a)}</div><form class="clean-form"><label>Address Label<input name="nickname" required maxlength="48" placeholder="Home, store or warehouse"></label><p class="field-hint">Only you can use this address in your account. Existing labels stay unchanged.</p>
      <button class="btn">Save Address</button><div role="alert" class="inline-alert"></div></form>`,
      );
      const editor = layer.querySelector('form');
      editor.elements.nickname.focus();
      editor.onsubmit = async (e) => {
        e.preventDefault();
        busy(editor, true);
        try {
          await rpc('saved_contacts', {
            p_action: 'add',
            p_id: id,
            p_nickname: editor.elements.nickname.value.trim(),
            p_entry: a,
          });
          if (!editor.isConnected) return;
          closeModal();
          layout.querySelector('[data-store]').textContent = 'Saved to Address Book';
          const reset = () => {
            layout.querySelector('[data-store]').textContent = 'Save Address';
            block.removeEventListener('input', reset);
            form.removeEventListener('address-picked', reset);
          };
          block.addEventListener('input', reset);
          form.addEventListener('address-picked', reset);
        } catch (err) {
          editor.querySelector('[role=alert]').textContent = err.message;
          busy(editor, false);
        }
      };
    };
  } else {
    layout.insertAdjacentHTML(
      'beforeend',
      '<a href="#zip" target="_blank" rel="noopener" class="text-action">ZIP Lookup ' +
        glyph('outside', 15) +
        '</a>',
    );
  }
}
function addressDialog(item, onSuccess) {
  const key = item?.id || crypto.randomUUID(),
    a = item?.address || {},
    nick = item?.nickname || '';
  const field = (title, name, type = 'text', required = false, attrs = '') =>
    `<label>${title}${required ? ' *' : ''}<input type="${type}" maxlength="${name === 'postal_code' ? 10 : 254}" ${required ? 'required' : ''} name="book_${name}" value="${esc(a[name])}" ${attrs}></label>`;
  const layer = modal(
    item ? 'Edit Saved Address' : 'Add a US Address',
    `<form class="clean-form book-modal">
  <label>Address label *<input required maxlength="48" name="nickname" value="${esc(nick)}" placeholder="Home or office"></label>
  <div class="pair-fields">${field('Name or Company', 'name', 'text', true)}${field('Contact Person', 'contact_name')}${field('Phone', 'phone', 'tel', true)}${field('Email', 'email', 'email')}</div>
  ${field('Street Address', 'address', 'text', true)}${field('Apartment, suite or unit', 'address2')}
  <div class="address-trio">${field('City', 'city', 'text', true)}
   <label>State *<select name="book_region" required><option value="">Choose</option>${usStates.map(([id, n]) => `<option value="${id}" ${a.region === id ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
   ${field('ZIP Code', 'postal_code', 'text', true, 'inputmode="numeric" pattern="[0-9]{5}(-[0-9]{4})?"')}</div>
   <label class="check-line"><input type="checkbox" name="book_residential" ${a.residential ? 'checked' : ''}>Residential Address</label>
  <p class="field-hint">Updates apply to future shipments. Existing labels stay unchanged.</p>
  <div class="button-row"><button type="button" class="btn outline" data-back>Cancel</button><button type="submit" class="btn">Save Address</button></div><div class="inline-alert" role="alert"></div></form>`,
  );
  layer.querySelector('.modal').classList.add('wide-label');
  const f = layer.querySelector('form');
  streetLookup(f, 'book_');
  f.elements.nickname.focus();
  layer.querySelector('[data-back]').onclick = closeModal;
  f.onsubmit = async (e) => {
    e.preventDefault();
    busy(f, true);
    try {
      const rows = await rpc('saved_contacts', {
        p_id: key,
        p_action: item ? 'edit' : 'add',
        p_rev: item?.rev || null,
        p_nickname: f.elements.nickname.value.trim(),
        p_entry: serializeAddress(f, 'book_'),
      });
      if (!f.isConnected) return;
      closeModal();
      onSuccess(rows, 'Address saved.');
    } catch (err) {
      f.querySelector('[role=alert]').textContent = err.message;
      busy(f, false);
    }
  };
}
function removeSavedContact(item, onSuccess) {
  const layer = modal(
    'Remove Saved Address?',
    `<p>Remove ${esc(item.nickname)} from your address book? This keeps all existing shipments and labels unchanged.</p>
  <div class="button-row"><button class="btn outline" data-cancel>Keep Address</button><button class="btn danger" data-remove>Remove Address</button></div>
  <div role="alert"></div>`,
  );
  layer.querySelector('[data-cancel]').onclick = closeModal;
  layer.querySelector('[data-remove]').onclick = async (e) => {
    const b = e.target;
    b.disabled = true;
    try {
      const rows = await rpc('saved_contacts', { p_action: 'remove', p_id: item.id, p_rev: item.rev });
      if (b.isConnected) {
        closeModal();
        onSuccess(rows, 'Address removed.');
      }
    } catch (err) {
      layer.querySelector('[role=alert]').textContent = err.message;
      b.disabled = false;
    }
  };
}
let pendingAddress = null;
async function addressBookPage(version) {
  if (!requireUser()) return;
  app.innerHTML = `<section class="workspace wide-frame book-page"><a class="section-back" href="#account">← Your Account</a>
 <div class="workspace-title"><div><h1>Address Book</h1><p>Keep your pickup and delivery addresses in one place.</p></div>
 <button class="btn" id="add-contact">${glyph('add', 18)} Add Address</button></div>
 <div class="contact-search"><label>Search Addresses<input type="search" placeholder="Name, city or ZIP"></label>${actionLink('zip', 'Look Up ZIP Code')}</div>
 <p role="status">Opening your address book…</p><div class="contact-entries"></div></section>`;
  const f = $('.contact-search input'),
    out = $('.contact-entries'),
    message = $('.book-page [role=status]');
  let items = [];
  function refresh(updated, notice) {
    if (routeVersion !== version) return;
    if (updated) {
      items = updated;
      f.value = '';
    }
    const found = items.filter((item) => contactMatches(item, f.value.trim().toLowerCase()));
    message.textContent = notice || found.length + ' saved ' + (found.length === 1 ? 'address' : 'addresses');
    out.innerHTML =
      found
        .map(
          (
            item,
          ) => `<article><div><strong>${esc(item.nickname)}</strong><small>${esc(item.address.phone)}</small></div>
    <div class="stored-line">${contactSummary(item.address)}</div>
    <div class="button-row"><button class="plain" data-from>Ship From</button><button class="plain" data-to>Ship To</button><button class="plain" data-edit>Edit</button><button class="plain" data-remove>Remove</button></div></article>`,
        )
        .join('') ||
      `<div class="empty-pool">${glyph('pin', 28)}<h2>${items.length ? 'No Matching Addresses' : 'No Addresses Saved Yet'}</h2><p>${items.length ? 'Try a shorter name or ZIP code.' : 'Choose Add Address, or save a contact from the shipping form.'}</p></div>`;
    out.querySelectorAll('article').forEach((row, i) => {
      const item = found[i];
      row.querySelector('[data-edit]').onclick = () => addressDialog(item, refresh);
      row.querySelector('[data-remove]').onclick = () => removeSavedContact(item, refresh);
      for (const key of ['from', 'to'])
        row.querySelector('[data-' + key + ']').onclick = () => {
          pendingAddress = { prefix: key + '_', entry: item.address, owner: session.user.id };
          location.hash = 'ship';
        };
    });
  }
  $('#add-contact').onclick = () => addressDialog(null, refresh);
  f.oninput = () => refresh();
  try {
    refresh(await rpc('saved_contacts'));
  } catch (e) {
    message.textContent = e.message;
  }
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
    const path = '/assets/ocr-' + id + '-' + tag.slice(0, 8) + '-' + i + '.txt';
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
          workerPath: '/assets/ocr-worker-6.min.js',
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
    (many ? 'Select Tracking Numbers' : 'Printed Tracking Number') +
    '</strong>' +
    (many ? '<button type="button" class="plain" data-all>Select All</button>' : '') +
    '</div>' +
    '<div class="print-matches">' +
    list
      .map(
        (n, i) => `<div class="print-match">
 ${many ? '<input type="checkbox" title="Include this Number" aria-label="Select number ' + (i + 1) + '" ' + (i === 0 ? 'checked' : '') + '>' : ''}
 <input type="text" value="${esc(n)}" id="${i ? 'scan-read-' + i : 'scan-read'}" aria-label="${many ? 'Tracking number ' + (i + 1) : 'Printed Tracking Number'}" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="45">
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
    apply.innerHTML = (chosen > 1 ? 'Use ' + chosen + ' numbers' : 'Use this Number') + glyph('arrow', 16);
    if (allBtn) allBtn.textContent = chosen === rows.length ? 'Deselect All' : 'Select All';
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
    'Scan a Package',
    `<p>Scan a barcode or QR code, or choose an image with a printed tracking number.</p>
  <video id="scan-video" playsinline muted hidden></video>
  <div id="scan-status" role="status">Loading scanner…</div><div data-read-text hidden></div><div class="scan-actions">
  <button class="btn" id="scan-start">${glyph('camera', 19)} Start Camera</button>
  <label class="choose-label">${glyph('photo', 19)} Choose a Photo<input id="scan-image" type="file" accept="image/*"></label></div>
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
    start.innerHTML = glyph('camera', 19) + ' Start Camera';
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
      start.textContent = 'Stop Camera';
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
    'Import Tracking Numbers',
    `<p>Select a TXT or CSV file, or paste up to 25 tracking numbers below. Use one number per line.</p><label>Choose File<input id="tracking-file" type="file" accept=".txt,.csv,text/plain,text/csv"></label>
 <label for="import-text">Tracking Numbers</label><textarea id="import-text" rows="5" maxlength="2000" placeholder="One tracking number per line"></textarea>
 <div id="import-error" role="alert"></div><button class="btn" id="import-apply">Import Numbers ${glyph('arrow', 18)}</button>`,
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
     <a href="#shipment/${esc(s.id)}">← Shipment Details</a>
     <div class="resource-head"><h1>Shipping Label</h1>${active ? '<button id="print" type="button" class="btn" disabled>' + glyph('label', 19) + ' Print Label</button>' : actionLink('track/' + s.tracking_number, 'Track Package', 'btn')}</div>
     <p>${esc(note)}</p>
     <div id="label-state" role="status" aria-live="polite"></div>
   </div>
   <article class="labelsheet" aria-label="Fulfillment Shipping Label">
    <div class="label-banner"><img class="fulfillment-logo" src="/assets/fulfillment.svg" alt="Fulfillment" width="1220" height="162"><strong>${esc(status(s.service_code))}</strong></div>
    ${banner ? '<div class="stamp">' + esc(banner) + '</div>' : ''}
    <div class="paper-origin"><small>From</small>${person(s.sender)}</div>
    <div class="paper-dest"><div><small>Ship To</small>${person(s.recipient)}</div>${active ? '<div class="label-qr"></div>' : ''}</div>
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
  shell('Shipping Label', '<p>Loading your label…</p>');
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
            'Shipping Label',
            '<p role="alert">Unable to confirm the current label. Check your connection and access to this shipment.</p><div class="button-row"><button type="button" class="btn" id="retry-label">Try Again</button>' +
              actionLink('shipments', 'My Shipments') +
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

// Real tasks from the first screen, all keyed to the same routes as the main navigation.
function toolIcon(key) {
  return glyph(key, 34).replace('class="f-icon"', 'class="tool-icon"');
}
function home() {
  const tools = [
    ['box', 'Create a Shipment', 'ship'],
    ['calculator', 'Calculate a Rate', 'quote'],
    ['calendar', 'Request a Pickup', 'pickup'],
    ['label', 'Print a Label', 'shipments'],
  ];
  const resources = [
    [
      ['pin', 'Find a Missing Package', 'Check the last stop and get help with the next step.', 'where-package'],
      [
        'camera',
        'View a Delivery Photo',
        'Find the image attached to the delivery record, if available.',
        'proof-help',
      ],
      ['undo', 'Make a Return', 'Prepare a parcel for its trip back to the sender.', 'returns'],
      ['bookmark', 'My Watchlist', 'Save tracking numbers to check on any signed-in device.', 'watchlist'],
    ],
    [
      ['box', 'Choose Packaging', 'Match a letter, tube, pak or box to your shipment.', 'packaging'],
      ['file', 'Review Charges', 'Understand billable weight and pending prices.', 'billing'],
      ['user', 'Save an Address', 'Keep frequent destinations in your address book.', 'address-book'],
      ['van', 'Plan Regular Pickups', 'Tell the team about your routes, volumes and schedule.', 'business'],
    ],
  ];
  const tasks = [
    ['pin', 'Track'],
    ['box', 'Ship'],
    ['help', 'Help'],
  ];
  const tips = [
    [
      'Choose the Right Box',
      'Allow room for padding on all sides. Seal the seams so nothing shifts in transit.',
      'packaging',
      'Compare Packaging',
    ],
    [
      'Weigh and Measure',
      'Weigh the sealed parcel. Measure the longest side first, then the width and height at their widest points.',
      'measurements',
      'Check Size and Weight',
    ],
    [
      'Attach Your Label',
      'Remove old barcodes. Apply your label to the largest flat surface and keep it clear of corners and seams.',
      'labels',
      'Print a Shipping Label',
    ],
  ];
  app.innerHTML = `<section class="dispatch-hero">
   <div class="dispatch-photo" data-frame="0">
    <img src="/assets/doorstep-handoff.jpg" srcset="/assets/doorstep-handoff-sm.jpg 960w, /assets/doorstep-handoff.jpg 1680w" sizes="(max-width:760px) 100vw, (max-width:1400px) 880px, 54vw" width="1680" height="946" alt="A courier hands two parcels to a customer at her door" fetchpriority="high">
    ${editorialImage('order')}${editorialImage('office')}
   </div>
   <div class="wide-frame"><div class="dispatch-copy" data-entrance>
     <p class="carrier-intro">US Parcel Carrier <span aria-hidden="true"></span> ${businessSince()}</p>
     <h1>Ship a Package.<br>Track Its Journey.</h1>
     <div class="dispatch-tabs" aria-label="Shipping Tools" role="tablist">${tasks.map(([icon, name], i) => `<button role="tab" type="button" id="dispatch-${i}" aria-controls="dispatch-panel-${i}" aria-selected="${!i}" tabindex="${i ? -1 : 0}">${glyph(icon, 20)}${name}</button>`).join('')}</div>
     <div class="dispatch-tools">
     ${tasks
       .map(
         (
           _,
           i,
         ) => `<div id="dispatch-panel-${i}" role="tabpanel" aria-labelledby="dispatch-${i}" ${i ? 'hidden inert' : ''}>
      ${
        i === 0
          ? `<form id="front-track" class="front-track">
       <div class="front-input"><label for="front-code" class="sr-only">Tracking Number</label><input id="front-code" name="tracking" placeholder="Enter Tracking Number" spellcheck="false" autocomplete="off" autocapitalize="characters" required maxlength="2000" aria-describedby="front-error">
        <button type="button" id="front-camera" title="Scan a label or choose a photo" aria-label="Scan a Barcode">${glyph('camera', 23)}</button></div>
       <button class="btn" type="submit">Track ${glyph('arrow', 19)}</button></form>
       <p class="inline-alert" id="front-error" role="alert"></p>
       <div class="front-more"><a href="#track">Track Multiple Packages ${glyph('right', 15)}</a><span></span><button id="front-reference" type="button">Track by Reference ${glyph('right', 15)}</button></div>`
          : i === 1
            ? `<form id="front-ship" class="front-track"><div class="front-input">
       <label for="front-box" class="sr-only">Packaging Type</label>
       <select name="box" id="front-box"><option value="own">My Own Packaging</option>${packageTypes.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></div>
       <button class="btn" type="submit">Start ${glyph('arrow', 19)}</button></form>
       <div class="front-more"><a href="#quote">Calculate a Rate ${glyph('right', 15)}</a><span></span><a href="#pickup">Request a Pickup ${glyph('right', 15)}</a></div>`
            : `<form id="front-help" class="front-track"><div class="front-input"><input name="help" aria-label="Search for Help" placeholder="Search help topics" maxlength="120" autocomplete="off" required></div><button class="btn">Search ${glyph('search', 19)}</button></form>
       <div class="front-more"><a href="#where-package">Find a Package</a><span></span><a href="#support">Help Center</a><span></span><a href="#contact">Contact Us</a></div>`
      }
     </div>`,
       )
       .join('')}
     </div>
   </div></div>
  </section>
  <nav class="quick-bar wide-frame" aria-label="Popular Shipping Tools">${tools.map(([icon, label, id]) => `<a href="#${id}"><span class="quick-symbol">${toolIcon(icon)}</span><span>${label}</span>${glyph('right', 17)}</a>`).join('')}</nav>
  <section class="wide-frame home-feature">
   <div class="home-packing-image"><img src="/assets/packing-at-home.jpg" width="900" height="1350" alt="A sender prepares to seal a cardboard box at home" loading="lazy"></div>
   <div class="home-packing-copy"><h2>Prepare for Pickup</h2><p>Before your driver arrives, check the box, weight and label.</p>
    <div class="prep-list">${tips.map(([title, detail, action, cta], i) => `<details class="journey-issue" ${i ? '' : 'open'}><summary><span>${i + 1}</span>${title}${glyph('down', 19)}</summary><div><p>${detail}</p>${actionLink(action, cta)}</div></details>`).join('')}</div>
    ${actionLink('packing', 'Open Packing Checklist', 'btn outline')}</div>
  </section>
  <section class="home-resources"><div class="wide-frame">
    <div class="resource-head"><h2>Shipping Resources</h2><div role="group" class="resource-switch" aria-label="Shipping Resources"><button aria-pressed="true">Personal</button><button aria-pressed="false">Business</button></div></div>
    <div id="resource-body" class="resource-links"></div>
  </div></section>
  <section class="wide-frame home-lower">
    <div class="home-vehicle">${editorialImage('business')}</div>
    <div><h2>${session ? 'Manage Your Shipments' : 'Keep Track of Every Shipment'}</h2><p>${session ? 'Open a label, follow a pickup or check the latest scan from your dashboard.' : 'Create an account to save addresses, print labels and follow deliveries across your devices.'}</p>
    <div class="button-row">${actionLink(session ? 'account' : 'register', session ? (isAdmin() ? 'Carrier Dashboard' : 'My Dashboard') : 'Create an Account', 'btn')}${actionLink('status', 'Explore Tracking Statuses')}</div></div>
  </section>`;
  const tabs = all('.dispatch-tabs button'),
    frame = $('.dispatch-photo');
  let selectedIndex = 0;
  function choose(i, animate = true) {
    if (i === selectedIndex) return;
    selectedIndex = i;
    tabs.forEach((b, j) => {
      b.setAttribute('aria-selected', String(i === j));
      b.tabIndex = i === j ? 0 : -1;
      const panel = $('#dispatch-panel-' + j);
      panel.hidden = i !== j;
      panel.inert = i !== j;
    });
    frame.dataset.frame = String(i);
    frame.classList.toggle('snap-mode', !canMove());
    [...frame.children].forEach((el, j) => el.setAttribute('aria-hidden', String(j !== i)));
    if (animate) revealPanel($('#dispatch-panel-' + i));
  }
  tabs.forEach((b, i) => {
    b.onclick = () => choose(i);
    b.onkeydown = (e) => {
      const dest = { ArrowRight: (i + 1) % 3, ArrowLeft: (i + 2) % 3, Home: 0, End: 2 }[e.key];
      if (dest != null) {
        e.preventDefault();
        choose(dest, false);
        tabs[dest].focus();
      }
    };
  });
  [...frame.children].forEach((el, j) => el.setAttribute('aria-hidden', String(j !== 0)));
  const code = $('#front-code'),
    err = $('#front-error');
  code.oninput = () => {
    err.textContent = '';
    code.removeAttribute('aria-invalid');
  };
  code.onpaste = (e) => {
    const raw = e.clipboardData?.getData('text') || '';
    if (!/[\r\n]/.test(raw)) return;
    const codes = parseTracking(raw);
    if (codes.length > 1 && codes.every(trackingID)) {
      e.preventDefault();
      code.setRangeText(codes.join(', '), code.selectionStart, code.selectionEnd, 'end');
      code.oninput();
    }
  };
  $('#front-track').onsubmit = (e) => {
    e.preventDefault();
    const codes = parseTracking(code.value);
    if (!codes.length || codes.length > 25 || !codes.every(trackingID)) {
      err.textContent =
        codes.length > 25
          ? 'Enter up to 25 numbers at once.'
          : 'Check your number. It starts with F, followed by 20 digits or letters A–F.';
      code.setAttribute('aria-invalid', 'true');
      code.focus();
      return;
    }
    location.hash = 'track/' + encodeURIComponent([...new Set(codes)].join(','));
  };
  $('#front-help').onsubmit = (e) => {
    e.preventDefault();
    goSearch(e.target.elements.help.value);
  };
  $('#front-ship').onsubmit = (e) => {
    e.preventDefault();
    location.hash = 'ship/' + e.target.elements.box.value;
  };
  $('#front-reference').onclick = referenceModal;
  $('#front-camera').onclick = () => {
    openCameraOnTrack = true;
    location.hash = 'track';
  };
  const controls = all('.resource-switch button');
  const showGroup = (index, animate = true) => {
    controls.forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
    $('#resource-body').innerHTML = resources[index]
      .map(
        ([icon, title, copy, key]) =>
          `<a href="#${key}">${glyph(icon, 26)}<div><h3>${title} ${glyph('right', 17)}</h3><p>${copy}</p></div></a>`,
      )
      .join('');
    if (animate) revealPanel($('#resource-body'));
  };
  controls.forEach(
    (b, i) =>
      (b.onclick = () => {
        if (b.getAttribute('aria-pressed') !== 'true') showGroup(i);
      }),
  );
  showGroup(0, false);
}
let openCameraOnTrack = false;

function referenceModal() {
  if (!session) {
    modal(
      'Track by Reference',
      '<p>Sign in to search your own shipments by reference or order number.</p>' +
        actionLink('sign-in', 'Sign In', 'btn'),
    );
    return;
  }
  const today = easternInput().slice(0, 10),
    start = easternInput(new Date(Date.now() - 90 * 86400000)).slice(0, 10);
  const box = modal(
    'Track by Reference',
    `<p>Search shipments you created. Dates use US Eastern Time.</p>
 <form class="clean-form"><label>Shipment reference or order number<input name="reference" required maxlength="300"></label>
 <div class="pair-fields"><label>From<input type="date" name="start" value="${start}" required></label><label>Through<input type="date" name="end" value="${today}" required></label></div>
 <label>Destination ZIP Code (optional)<input name="postal" inputmode="numeric" maxlength="10" placeholder="5-digit ZIP or ZIP+4" pattern="[0-9]{5}(-[0-9]{4})?"></label>
 <button class="btn">Find Shipments</button><div class="ref-result" role="status"></div></form>`,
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
  'address-book': 'saved addresses senders recipients contact address book street lookup autofill',
  'request-inbox': 'admin incoming support request messages',
  'service-notices': 'administrator publish service alerts',
  requests: 'message conversation pickup redelivery claim support ticket reply answers',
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
  contact: 'customer service mailing address contact us questions help reach support',
  email: 'email message support write team contact help send question case',
  support: 'help center questions FAQ help support',
  operations: 'manage tracking admin update status change photo correct delivery',
  settings: 'administrator pricing USD confirm rates',
};
function canSeePage(id) {
  return !!isAdmin() || !['operations', 'settings', 'ebay', 'service-notices', 'request-inbox'].includes(id);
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
    list.dataset.caption = trackingID(code) ? 'Tracking Number' : q ? 'Suggested Results' : 'Popular Topics';
    list.innerHTML = trackingID(code)
      ? `<a href="#track/${code}">${glyph('pin', 18)} Track ${esc(code)}</a>`
      : hits.length
        ? hits.map(([k, v]) => `<a href="#${esc(k)}"><span>${esc(v)}</span>${glyph('right', 16)}</a>`).join('')
        : '<p>No matching topics. Try a tracking number or <a href="#support">visit help and support</a>.</p>';
    if (q && session && !trackingID(code))
      list.innerHTML += actionLink(
        (isAdmin() ? 'operations' : 'shipments') + '/' + encodeURIComponent(q.slice(0, 100)),
        isAdmin() ? 'Search Carrier Shipments' : 'Search My Shipments',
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
function bindHelpSearch() {
  const form = $('.help-search'),
    input = form.elements.help,
    panel = $('#support-matches');
  panel.setAttribute('aria-label', 'Suggested Help Topics');
  panel.setAttribute('role', 'region');
  input.setAttribute('aria-controls', panel.id);
  input.setAttribute('enterkeyhint', 'search');
  const hide = () => {
    panel.hidden = true;
    panel.replaceChildren();
  };
  const draw = () => {
    const q = input.value.trim(),
      code = normalizeTracking(q);
    if (q.length < 2) {
      hide();
      return;
    }
    const entries = trackingID(code) ? [['track/' + code, 'Track ' + code]] : rankedPages(q, 5);
    panel.innerHTML = entries.length
      ? entries
          .map(
            ([k, v]) =>
              `<a href="#${esc(k)}">${glyph(navNotes[k]?.[0] || 'search', 17)}<span>${esc(v)}</span>${glyph('right', 16)}</a>`,
          )
          .join('')
      : '<p>No matching topics. Try a shorter phrase.</p>';
    panel.hidden = false;
  };
  input.oninput = draw;
  input.onfocus = draw;
  form.onfocusout = (e) => {
    if (!form.contains(e.relatedTarget)) hide();
  };
  form.onkeydown = (e) => {
    if (e.key === 'Escape') {
      input.focus();
      hide();
      return;
    }
    if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    if (panel.hidden) draw();
    const links = [...panel.querySelectorAll('a')];
    if (!links.length) return;
    e.preventDefault();
    const i = links.indexOf(e.target);
    (e.key === 'ArrowUp' ? (i === -1 ? links.at(-1) : links[i - 1] || input) : links[i + 1] || input).focus();
  };
  form.onsubmit = (e) => {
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
    deskHead(
      'Search Fulfillment',
      q
        ? matches.length + ' ' + (matches.length === 1 ? 'result' : 'results') + ' for “' + q + '”'
        : 'Find shipping tools and answers.',
      '',
    ) +
    `<section class="editorial-section content-width"><form id="results-search" class="search-line"><input aria-label="Search Website" name="q" required maxlength="150" value="${esc(q)}"><button class="btn">Search ${glyph('search', 18)}</button></form>
    ${session && q ? actionLink((isAdmin() ? 'operations' : 'shipments') + '/' + encodeURIComponent(q.slice(0, 100)), isAdmin() ? 'Search Carrier Shipments' : 'Search My Shipments') : ''}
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
   ${listService(s)}
   ${s.sender.reference ? `<span class="reference-label">Ref. ${esc(s.sender.reference)}</span>` : ''}</div>
  <div class="row-route"><strong>${esc(s.recipient.name)}</strong><span>${esc(cityLabel(s.sender))} → ${esc(cityLabel(s.recipient))}</span></div>
  <div class="row-state">${badgeFor(s.status)}<span>${esc(s.status === 'cancelled' ? 'Label Voided' : s.last_location || 'Awaiting Pickup')}${s.photos ? ` · ${s.photos} photo${s.photos === 1 ? '' : 's'}` : ''}</span>${s.last_event_at ? `<time class="scan-stamp" datetime="${esc(s.last_event_at)}">${esc(date(s.last_event_at))}</time>` : ''} </div>
  <div class="row-direct">${shipmentAction(s, ops)}</div>
  ${dispatchNotes(s, ops)}
  <nav class="row-links" aria-label="Shipment Actions">
   <button class="plain quick-history" type="button" aria-expanded="false" aria-controls="latest-${esc(id)}" data-query-history="${esc(id)}">${glyph('history', 16)} Recent Activity ${glyph('down', 15)}</button>
   <a href="#shipment/${id}">View Details</a>
   ${dispatchLinks(s, ops)}
   ${ops ? `<a href="#track/${code}">Customer Tracking</a>` : ''}
   <a href="#label/${id}">${s.status === 'label_created' ? 'Print Label' : 'View Label'}</a>
   ${s.status === 'delivered' ? `<a href="#proof/${code}">Delivery Proof</a>` : ''}
   ${ops && !s.is_test && /^\d{2}-\d{5}-\d{5}$/.test(s.sender.reference || '') ? `<a href="#ebay/${code}">eBay Tracking</a>` : ''}
   ${!ops && s.status === 'label_created' ? `<button type="button" class="plain" data-cancel="${id}">Cancel Shipment</button>` : ''}
  </nav><section id="latest-${esc(id)}" class="row-peek" aria-label="Recent Activity" hidden></section></article>`;
}
// On-demand history uses the same owner/admin RPC as the full shipment page.
function bindRowHistory(list, rows, activeId) {
  const buttons = list.querySelectorAll('[data-query-history]');
  for (const b of buttons) {
    const id = b.dataset.queryHistory;
    const slot = b.closest('.parcel-row').querySelector('.row-peek');
    const shipment = rows.find((row) => row.id === id);
    let order = 0;
    const load = async () => {
      if (!shipment || !slot.isConnected) return;
      const current = ++order;
      slot.setAttribute('aria-busy', 'true');
      slot.innerHTML = '<p role="status">Checking the shipment history…</p>';
      try {
        const data = await rpc('shipment', { p_id: id });
        if (!slot.isConnected || current !== order) return;
        if (data?.id !== id || data.tracking_number !== shipment.tracking_number || !Array.isArray(data.history))
          throw Error();
        const recent = data.history.slice(-3);
        slot.innerHTML = `<div class="peek-title"><strong>Latest Activity</strong><span>US Eastern Time</span></div>
       ${recent.length ? eventHistory({ history: recent }) : '<p>No updates recorded.</p>'}
       ${actionLink('track/' + shipment.tracking_number, 'Full Tracking History')}`;
        revealPanel(slot.querySelector('.event-log'));
      } catch {
        if (!slot.isConnected || current !== order) return;
        slot.innerHTML =
          '<p role="alert">Could not read the latest activity. <button type="button" class="plain">Try Again</button></p>';
        slot.querySelector('button').onclick = load;
      } finally {
        if (current === order) slot.removeAttribute('aria-busy');
      }
    };
    const setOpen = (open, now = false) => {
      b.setAttribute('aria-expanded', String(open));
      if (!open) {
        order++;
        slot.removeAttribute('aria-busy');
      }
      if (now) {
        slot.hidden = !open;
        if (open) load();
        return;
      }
      if (open) {
        slot.innerHTML = '<p role="status">Checking the shipment history…</p>';
      }
      smoothDisclosure(slot, open, () => {
        if (open) load();
        else slot.replaceChildren();
      });
    };
    b.onclick = () => {
      const show = b.getAttribute('aria-expanded') !== 'true';
      if (show)
        for (const other of buttons)
          if (other !== b && other.getAttribute('aria-expanded') === 'true') other.click();
      setOpen(show);
    };
    if (activeId === id) setOpen(true, true);
  }
}
function cancelParcel(id, success) {
  const layer = modal(
    'Cancel Shipment?',
    `<p>Cancellation is available before pickup. The tracking history will remain on your account.</p><div class="actions"><button type="button" class="btn outline" data-back>Keep Shipment</button><button type="button" class="btn danger" data-go>Cancel Shipment</button></div><div role="status"></div>`,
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
      'Carrier Operations',
      '<p>Use the administrator account to manage tracking.</p><a class="btn outline" href="#shipments">View My Shipments</a>',
    );
    return;
  }
  let trial = ops ? rawQuery === 'trial' : trialMode;
  const prefilter =
    /^status~(label_created|moving|delivered|exception|pickup_requested|pickup_today|pickup_confirmed|pickup_overdue|needs_quote|out_for_delivery)$/.exec(
      rawQuery,
    )?.[1];
  const first = prefilter || (rawQuery === 'trial' && ops) ? '' : decodeURIComponent(rawQuery || '').slice(0, 100);
  const stats = [
    ['', 'All Shipments'],
    ['label_created', 'Awaiting Pickup'],
    ['moving', 'On the Way'],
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
  app.innerHTML = `<section class="workspace wide-frame parcel-desk ${ops ? 'operator-list' : 'owner-list'}">
  <div class="workspace-title" data-entrance>
   <div><a class="desk-back" href="#account">${glyph('right', 15)} Dashboard</a><h1>${ops ? 'Manage Tracking' : 'My Shipments'}</h1></div>
   <a href="#ship" class="btn desk-create">${glyph('add', 18)} Create a Shipment</a>
  </div>
  <div class="desk-tools">
   ${ops ? `<nav class="workspace-modes" aria-label="Shipment Lists"><a href="#operations" ${!trial ? 'aria-current="page"' : ''}>Live<span> Shipments</span></a><a href="#operations/trial" ${trial ? 'aria-current="page"' : ''}>Trial<span> Shipments</span></a></nav>` : ''}
   <button type="button" id="more-tools" class="plain" aria-controls="parcel-tools" aria-expanded="false">${ops ? 'Tools' : 'Shipping Tools'} ${glyph('down', 15)}</button>
   <nav class="case-tools" id="parcel-tools" aria-label="Related Services">${ops ? actionLink(threadRoute(true, trial), 'Support Inbox') + actionLink('service-notices', 'Service Notices') + actionLink('settings', 'Booking Settings') + actionLink('ebay', 'eBay Connection') : actionLink('requests', 'My Requests') + actionLink('requests/pickup', 'Request a Pickup') + actionLink('address-book', 'Address Book')}</nav>
  </div>
  ${trial ? '<div class="trial-ribbon">Private trial · Test shipments have no charge, public tracking or marketplace updates.</div>' : ''}
  <form id="shipment-search" class="workspace-search">
   <label><span class="sr-only">Search shipments by tracking number, name, reference, city or ZIP</span><span class="input-icon">${glyph('search', 19)}<input type="search" name="query" maxlength="100" value="${esc(first)}" autocomplete="off" enterkeyhint="search" placeholder="Tracking number, name, reference, city or ZIP"></span></label>
   <label class="filter-select"><span class="sr-only">Filter Shipments</span><select name="state"><option value="">All Statuses</option><optgroup label="Pickup and Pricing">${dispatchFilters(
     ops,
     trial,
   )
     .map(([k, v]) => `<option value="${k}">${v}</option>`)
     .join(
       '',
     )}</optgroup><optgroup label="Tracking Status">${options.map((k) => `<option value="${k}">${k === 'moving' ? 'On the Way' : esc(status(k))}</option>`).join('')}</optgroup></select></label>
   <button type="submit" class="btn outline" aria-label="Search Shipments">${glyph('search', 18)} <span>Search</span></button>
   <button type="button" class="plain" id="more-filters" aria-controls="parcel-filters" aria-expanded="false">Counts ${glyph('down', 15)}</button>
  </form>
  <div id="parcel-filters">
   <div class="status-strip" role="group" aria-label="Filter by Status">${stats.map(([k, v]) => `<button type="button" data-state="${k}" aria-pressed="${k === ''}"><span>${glyph({ '': 'box', label_created: 'label', moving: 'van', delivered: 'check', exception: 'stop' }[k], 18)}${v}</span><strong>–</strong></button>`).join('')}</div>
   ${dispatchShortcuts(ops, trial)}
  </div>
  <p id="filter-hint" class="queue-hint" hidden></p>
  <div class="list-controls"><div class="list-health"><strong id="list-summary">Loading shipments…</strong><span id="list-checked" role="status"></span></div><div class="list-switch"><button type="button" class="plain" id="reset-shipment-list" hidden>Clear Filters</button><button type="button" class="plain" id="refresh-list">${glyph('history', 16)} Refresh</button></div></div>
  <div id="list-message" role="status"></div>
  <div id="shipment-list" aria-busy="true"></div>
  <div id="list-pagination" class="button-row" hidden><button class="btn outline" id="list-prev" disabled>Previous</button><button class="btn outline" id="list-next" disabled>Next</button></div>
 </section>`;
  const f = $('#shipment-search'),
    list = $('#shipment-list'),
    summary = $('#list-summary'),
    filters = all('[data-state]'),
    pager = $('#list-pagination');
  if (prefilter) f.elements.state.value = prefilter;
  const compact = matchMedia('(max-width: 900px)'),
    small = matchMedia('(max-width: 600px)'),
    narrow = matchMedia('(max-width: 359px)');
  const groups = [
    ['#more-tools', '#parcel-tools'],
    ['#more-filters', '#parcel-filters'],
  ].map(([a, b]) => [$(a), $(b)]);
  function expandDesk(button, panel, open) {
    button.setAttribute('aria-expanded', String(open));
    smoothDisclosure(panel, open);
  }
  for (const [button, panel] of groups) {
    button.onclick = () => expandDesk(button, panel, button.getAttribute('aria-expanded') !== 'true');
    panel.onkeydown = (e) => {
      if (e.key === 'Escape' && compact.matches) {
        expandDesk(button, panel, false);
        button.focus({ preventScroll: true });
      }
    };
  }
  function sizeDesk() {
    for (const [button, panel] of groups) {
      if (compact.matches && panel.contains(document.activeElement)) button.focus({ preventScroll: true });
      else if (!compact.matches && document.activeElement === button)
        f.elements.query.focus({ preventScroll: true });
      const moving = disclosureMotion.get(panel);
      if (moving) expandDesk(button, panel, !compact.matches);
      else {
        panel.hidden = compact.matches;
        panel.inert = compact.matches;
        button.setAttribute('aria-expanded', String(!compact.matches));
      }
    }
  }
  function sizeHint() {
    f.elements.query.placeholder = narrow.matches
      ? 'Search'
      : small.matches || compact.matches
        ? 'Number, name or ZIP'
        : 'Tracking number, name, reference, city or ZIP';
  }
  sizeDesk();
  sizeHint();
  compact.addEventListener('change', sizeDesk);
  compact.addEventListener('change', sizeHint);
  small.addEventListener('change', sizeHint);
  narrow.addEventListener('change', sizeHint);

  if (!ops) showReceiptReminder(f.closest('.workspace').querySelector('.workspace-title'));
  let offset = 0,
    last = null,
    timer,
    filterVersion = 0;
  const owner = session.user.id,
    check = $('#list-checked'),
    hint = $('#filter-hint'),
    msg = $('#list-message');
  const active = () => version === routeVersion && owner === session?.user?.id && list.isConnected;
  function readFilter() {
    const state = f.elements.state.value,
      query = f.elements.query.value.trim(),
      code = normalizeTracking(query);
    return { state, query, search: trackingID(code) ? code : query };
  }
  function reflectFilter() {
    const { state, query } = readFilter();
    for (const b of filters) b.setAttribute('aria-pressed', String(b.dataset.state === state));
    $('#reset-shipment-list').hidden = !query && !state;
    hint.textContent = filterExplanation(state, ops);
    hint.hidden = !hint.textContent;
  }
  async function refresh() {
    const token = filterVersion,
      view = readFilter(),
      { state, query, search } = view;
    list.setAttribute('aria-busy', 'true');
    try {
      const data = await rpc('workspace', {
        p_ops: ops,
        p_search: search,
        p_status: state,
        p_offset: offset,
        p_trial: trial,
      });
      if (!active() || token !== filterVersion) return false;
      validatedQueue(data, trial);
      if (offset > 0 && offset >= data.total) {
        offset = Math.max(0, 25 * Math.floor((data.total - 1) / 25));
        return refresh();
      }
      rows = data.items;
      for (const b of filters) b.querySelector('strong').textContent = data.counts[b.dataset.state || 'all'] ?? '–';
      summary.textContent = data.total
        ? `${offset + 1}–${Math.min(data.total, offset + 25)} of ${data.total}`
        : '0 shipments';
      const key = JSON.stringify([rows, !!query || !!state]);
      const previous = list.querySelector('[data-query-history][aria-expanded="true"]')?.dataset.queryHistory;
      if (last !== key) {
        const restore = rememberFocus(list);
        last = key;
        list.innerHTML = rows.length
          ? rows.map((s) => shipmentRow(s, ops)).join('')
          : `<div class="empty-pool">${glyph('box', 38)}<h2>${query || state ? 'No Matching Shipments' : 'No Shipments Yet'}</h2>${query || state ? '<button type="button" class="text-action" id="clear-results">Clear Search and Filters</button>' : trial && ops ? '<p>A booking from the trial account will appear here.</p>' : actionLink('ship', 'Create a Shipment')}</div>`;
        bindRowHistory(list, rows, previous);
        list
          .querySelectorAll('[data-cancel]')
          .forEach((b) => (b.onclick = () => cancelParcel(b.dataset.cancel, () => feed.run(true))));
        if (ops)
          list.querySelectorAll('[data-review-charge]').forEach(
            (b) =>
              (b.onclick = () => {
                const row = rows.find((x) => x.id === b.dataset.reviewCharge);
                if (!row || row.is_test || !row.needs_quote || !isAdmin()) return;
                confirmQuote(row, async () => {
                  if (!active()) return;
                  msg.textContent =
                    'Shipping quote saved for ' + row.tracking_number + '. No payment was collected.';
                  await feed.run(true);
                });
              }),
          );
        const clear = $('#clear-results');
        if (clear) clear.onclick = resetSearch;
        restore();
      }
      pager.hidden = data.total <= 25;
      $('#list-prev').disabled = offset === 0;
      $('#list-next').disabled = offset + 25 >= data.total;
    } finally {
      if (active() && token === filterVersion) list.setAttribute('aria-busy', 'false');
    }
  }
  const feed = liveReads({
    isCurrent: active,
    read: refresh,
    report: (state) => {
      connectionNote(check, state);
      if ((state.name === 'failed' || state.name === 'offline') && last === null) {
        summary.textContent = 'No current results';
        list.setAttribute('aria-busy', 'false');
      }
    },
  });
  function resetSearch() {
    f.elements.query.value = '';
    f.elements.state.value = '';
    f.elements.query.focus({ preventScroll: true });
    apply();
  }
  function apply(next = 0, delay = 0) {
    clearTimeout(timer);
    offset = next;
    filterVersion++;
    reflectFilter();
    msg.textContent = '';
    last = null;
    rows = [];
    list.replaceChildren();
    pager.hidden = true;
    list.setAttribute('aria-busy', 'true');
    summary.textContent = 'Updating results…';
    check.textContent = '';
    if (delay) timer = setTimeout(() => feed.run(true), delay);
    else feed.run(true);
  }
  $('#reset-shipment-list').onclick = resetSearch;
  f.onsubmit = (e) => {
    e.preventDefault();
    apply();
  };
  f.elements.state.onchange = () => apply();
  f.elements.query.oninput = () => apply(0, 240);
  filters.forEach(
    (b) =>
      (b.onclick = () => {
        f.elements.state.value = f.elements.state.value === b.dataset.state ? '' : b.dataset.state;
        if (compact.matches) {
          expandDesk(...groups[1], false);
          groups[1][0].focus({ preventScroll: true });
        }
        apply();
      }),
  );
  $('#list-prev').onclick = () => apply(Math.max(0, offset - 25));
  $('#list-next').onclick = () => apply(offset + 25);
  $('#refresh-list').onclick = () => {
    clearTimeout(timer);
    feed.run(true);
  };
  const leave = routeCleanup;
  routeCleanup = () => {
    clearTimeout(timer);
    compact.removeEventListener('change', sizeDesk);
    compact.removeEventListener('change', sizeHint);
    small.removeEventListener('change', sizeHint);
    narrow.removeEventListener('change', sizeHint);
    leave();
  };
  attachReads(feed);
  reflectFilter();
  const topic = ops ? 'fulfillment-ops' : 'fulfillment-owner:' + owner;
  privateUpdates(
    topic,
    { workspace_changed: () => feed.signal(), desk_changed: () => feed.signal() },
    feed.connection,
  );
  await feed.run();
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
   <div class="pair-fields">${field('name', 'Name or Company', 'text', true)}${field('contact_name', 'Contact Name')}
    ${field('phone', 'Phone', 'tel', true)}${field('email', 'Email', 'email', who === 'sender' && !!source.email)}</div>
   ${
     locked
       ? `<p>${esc([source.address, source.address2, source.city, source.region, source.postal_code].filter(Boolean).join(', '))}</p>`
       : `${field('address', 'Street Address', 'text', true)}${field('address2', 'Apt, Suite, Unit')}
    <div class="address-trio">${field('city', 'City', 'text', true)}
    <label>State *<select name="${who}.region" required>${usStates.map(([id, name]) => `<option value="${id}" ${source.region === id ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select></label>
    ${field('postal_code', 'ZIP Code', 'text', true, 'inputmode="numeric" pattern="[0-9]{5}(-[0-9]{4})?"')}</div>`
   }
  </fieldset>`;
  }
  const order = s.sender.reference || '',
    linked = /^\d{2}-\d{5}-\d{5}$/.test(order);
  const layer = modal(
    'Correct Label Details',
    `<p class="number">${esc(s.tracking_number)}</p>
 <p>Update an uncollected package and reprint its label. The tracking number and creation time stay the same.</p>
 ${locked ? '<p class="notice">A shipping charge was quoted. Address changes require a new label.</p>' : ''}
 <form class="clean-form label-editor">
  ${addressBlock('sender', 'Ship From')}${addressBlock('recipient', 'Ship To')}
  <fieldset><legend>Shipment Information</legend>
    <label>Reference<input name="sender.reference" value="${esc(order)}" maxlength="300" ${linked ? 'readonly' : ''}></label>
    ${linked ? '<small>Marketplace order numbers are fixed.</small>' : ''}
    <label>Delivery Instructions<textarea name="sender.delivery_instructions" rows="2" maxlength="500">${esc(s.sender.delivery_instructions)}</textarea></label>
  </fieldset>
  <label>Reason for Correction (Admin Only)<textarea name="reason" minlength="3" maxlength="300" rows="2" required></textarea></label>
  <label class="check-line"><input type="checkbox" required>${s.is_test ? 'Apply to this trial label only.' : 'The sender confirmed these details and the package has not been collected.'}</label>
  <div class="button-row"><button type="button" class="btn outline" data-back>Cancel</button><button class="btn" type="submit">Save Label Changes</button></div>
  <div class="inline-alert" role="alert"></div>
 </form>`,
  );
  layer.querySelector('.modal').classList.add('wide-label');
  const form = layer.querySelector('form'),
    err = form.querySelector('[role="alert"]'),
    key = crypto.randomUUID();
  for (const side of ['sender.', 'recipient.']) streetLookup(form, side);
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

async function confirmQuote(row, refresh) {
  if (!isAdmin() || !row?.id || row.is_test) return;
  const box = modal(
    'Review Shipping Charge',
    '<div class="review-estimate" role="status">Checking the current shipment…</div>',
  );
  const frame = box.querySelector('.review-estimate');
  const active = () => !!frame?.isConnected && isAdmin();
  try {
    const s = await rpc('shipment', { p_id: row.id });
    if (!active()) return;
    if (
      !s ||
      s.id !== row.id ||
      s.is_test ||
      s.tracking_number !== row.tracking_number ||
      ['returned', 'cancelled'].includes(s.status)
    )
      throw Error('This shipment cannot be quoted. Return to the list and refresh it.');
    frame.removeAttribute('role');
    const billable = Number((s.billable_weight_kg / 0.45359237).toFixed(2));
    frame.innerHTML = `<form class="clean-form charge-check">
    <div class="charge-context"><strong class="number">${esc(s.tracking_number)}</strong>
     <span>${esc(cityLabel(s.sender))} → ${esc(cityLabel(s.recipient))}</span>
     <span>Fulfillment ${esc(status(s.service_code))} · ${esc(shipmentMeasurements(s))}</span>
     <strong>Billable Weight · ${billable} lb</strong>
     <span>Current quote · ${s.price == null ? 'Not Set' : money(s.price, 'USD')}</span>
    </div>
    <label>Shipping Charge (USD)<input type="number" inputmode="decimal" name="amount" min="0" max="100000" step="0.01" required value="${esc(s.price ?? '')}"></label>
    <p>The customer can see this quote in My Shipments. No payment will be collected.</p>
    <div class="button-row"><button type="submit" class="btn">Confirm Quote</button><button type="button" class="btn outline" data-keep>Cancel</button></div>
    <div class="inline-alert" role="alert"></div></form>`;
    const f = frame.querySelector('form');
    f.querySelector('[data-keep]').onclick = () => closeModal();
    const input = f.elements.amount;
    input.focus({ preventScroll: true });
    f.onsubmit = async (e) => {
      e.preventDefault();
      if (!active() || input.disabled) return;
      const value = input.valueAsNumber;
      if (!Number.isFinite(value) || !f.reportValidity()) return;
      const err = f.querySelector('[role=alert]');
      err.textContent = '';
      busy(f, true);
      input.disabled = true;
      try {
        await rpc('review_charge', { p_id: s.id, p_amount: value, p_updated_at: s.updated_at });
        if (active()) closeModal();
        await refresh();
      } catch (ex) {
        if (!active()) return;
        err.textContent = ex.temporary
          ? 'Connection interrupted. Close this window and check the current price before trying again.'
          : ex.message;
        busy(f, false);
        input.disabled = false;
        if (ex.temporary || /shipment changed/i.test(ex.message)) f.querySelector('[type=submit]').disabled = true;
      }
    };
  } catch (err) {
    if (active()) frame.textContent = err.message;
  }
}
function shipmentMeasurements(s) {
  const metric = s.sender?.measurement_unit === 'metric';
  const w = metric ? Number(s.weight_kg) : Number(s.weight_kg) / 0.45359237,
    dims = [s.length_cm, s.width_cm, s.height_cm]
      .map((n) => Number((n / (metric ? 1 : 2.54)).toFixed(3)))
      .join(' × ');
  return Number(w.toFixed(4)) + (metric ? ' kg' : ' lb') + ' · ' + dims + (metric ? ' cm' : ' in');
}
function pickupSummary(s, inbox = false) {
  if (s.status !== 'label_created') return '';
  const p = s.pickup;
  if (!p)
    return inbox
      ? ''
      : `<div class="label-pickup"><strong>Your label is ready.</strong>${actionLink('requests/pickup~' + s.tracking_number, 'Request a Pickup')}</div>`;
  const path = threadRoute(inbox, s.is_test, p.id);
  return `<div class="label-pickup" role="status">${requestStatus(p.state)}<span>${p.state === 'confirmed' ? 'Confirmed Window' : 'Requested Window'} ${dateWindow(p)}</span>${actionLink(path, 'View Pickup Request')}</div>`;
}
function shipmentRevision(s) {
  return [s.updated_at, s.pickup?.id, s.pickup?.rev].join('|');
}
function watchLabelPickup(s, admin, refresh, version) {
  const topic = admin ? 'fulfillment-ops' : 'fulfillment-owner:' + session.user.id;
  let queued;
  function check() {
    if (version !== routeVersion) return;
    clearTimeout(queued);
    queued = setTimeout(() => {
      if (version === routeVersion) refresh();
    }, 145);
  }
  privateUpdates(topic, { desk_changed: check }, (joined) => {
    if (joined) check();
  });
  const cleanup = routeCleanup;
  routeCleanup = () => {
    cleanup();
    clearTimeout(queued);
  };
}
async function shipmentDetail(id, version) {
  if (!requireUser()) return;
  shell('Shipment Details', '<p>Loading shipment…</p>');
  let previous = null,
    busyNow = false,
    again = false;
  const recover = firstReadRetry(version, refresh);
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
      checkShipment(s, id);
      recover.succeed();
      if ($('#detail-status')) $('#detail-status').textContent = '';
      if (previous === shipmentRevision(s)) {
        const gallery = $('#detail-photos');
        if (proofReadDue(gallery)) void proofGallery(id, gallery);
        return;
      }
      const first = !previous;
      previous = shipmentRevision(s);
      const owner = s.owner_id === session?.user?.id;
      const back = isAdmin() && !owner ? 'operations' + (s.is_test ? '/trial' : '') : 'shipments';
      app.innerHTML = `<div class="wide-frame workspace details-main">
     <nav class="section-back"><a href="#${back}">← ${back === 'shipments' ? 'My Shipments' : 'Manage Tracking'}</a><a href="#ship">Create Another Shipment</a></nav>
     <div class="workspace-title" data-entrance><div><p class="scene-label">Fulfillment ${esc(status(s.service_code))}</p><h1>Shipment Details</h1></div>${badgeFor(s.status)}</div>
     <section class="tracking-header">
      ${testBadge(s)}<p>Tracking Number</p>
      <div class="number-line"><strong class="number">${esc(s.tracking_number)}</strong>${copyButton(s.tracking_number)}</div>
      <p>Created ${esc(date(s.created_at))}</p>
      <div class="button-row">${actionLink('track/' + s.tracking_number, 'Track Package', 'btn')}
       <a class="btn outline" href="#label/${id}">${glyph('label', 18)} ${s.status === 'label_created' ? 'Print Label' : 'View Label'}</a>
       ${!s.is_test ? '<button class="plain" id="copy-tracking">Copy Tracking Link</button>' : ''}
       ${isAdmin() && s.status === 'label_created' ? '<button type="button" class="plain" id="edit-label">' + glyph('edit', 16) + ' Correct Label Details</button>' : ''}
       ${isAdmin() ? actionLink('scan/' + s.id, 'Update Status') : ''}</div><span role="status" id="copy-result"></span>
      ${pickupSummary(s, !owner)}
     </section>
     <div class="detail-lanes"><section><h2>Ship From</h2>${addressText(s.sender)}</section><section><h2>Ship To</h2>${addressText(s.recipient)}</section>
       <section><h2>Package</h2><p>${esc(shipmentMeasurements(s))}</p>${s.billable_weight_kg > 0 ? `<p>Billable weight · ${Number((s.billable_weight_kg / 0.45359237).toFixed(2))} lb</p>` : ''}<p>${esc(shipmentCharge(s))}</p>
       ${s.sender.reference ? `<p>Reference · ${esc(s.sender.reference)}</p>` : ''}${s.sender.delivery_instructions ? `<p>Instructions · ${esc(s.sender.delivery_instructions)}</p>` : ''}
       ${isAdmin() && !s.is_test && !['returned', 'cancelled'].includes(s.status) ? '<button type="button" class="plain" id="pricing">Confirm Shipping Charge</button>' : ''}
       ${owner && s.status === 'label_created' ? '<button type="button" class="plain" id="cancel-package">Cancel Shipment</button>' : ''}</section>
     </div>
     ${s.status === 'delivered' ? `<section class="proof-block"><div class="resource-head"><h2>Delivery Photos</h2>${actionLink('proof/' + s.tracking_number, 'View Delivery Proof')}</div><div class="proof-gallery" id="detail-photos"></div></section>` : ''}
     <section class="record-detail"><h2>Shipment History</h2>${eventHistory(s)}</section>
     <p id="detail-status" role="status"></p>
   </div>`;
      if ($('#copy-tracking'))
        $('#copy-tracking').onclick = async () => {
          const link = location.origin + '/' + '#track/' + s.tracking_number,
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
        watchLabelPickup(s, !owner, refresh, version);
      }
    } catch (err) {
      if (version !== routeVersion) return;
      if ($('#detail-status')) $('#detail-status').textContent = 'Could not refresh. Checking again shortly.';
      else recover.fail(err, 'Shipment Details', actionLink('shipments', 'My Shipments'));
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
  return `<div class="image-picker"><label>${required ? 'Choose New Photo' : 'Delivery Photo (optional)'}<input type="file" name="photo" accept="${photoMime}" ${required ? 'required' : ''}></label>
 <p class="field-hint">JPG, PNG or WebP, up to 5 MB. Choose a clear photo without names, faces, labels or private information.</p>
 <div class="photo-preview" hidden><img alt="Selected photo preview"><button type="button" class="plain">Remove Selected Photo</button></div>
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
    'Delivery Photo',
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
  if (
    target.dataset.signature === signature &&
    Number(target.dataset.loadedAt) <= Date.now() &&
    Date.now() - Number(target.dataset.loadedAt) < 44000
  )
    return;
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
    const label = shared ? 'Shared on Tracking' : 'Private · owner and admin';
    const dated = 'Added ' + date(p.created_at);
    card.innerHTML = `<button class="photo-open" type="button" aria-label="Enlarge Delivery Photo"><img alt="Delivery photo"><span>Enlarge</span></button><figcaption>${esc(dated)}<br>${esc(label)}</figcaption>`;
    const img = card.querySelector('img');
    img.decoding = 'async';
    img.onerror = () => {
      if (!img.isConnected) return;
      target.removeAttribute('data-signature');
      card.querySelector('.photo-open span').textContent = 'Retry Photo';
      img.alt = 'Photo unavailable';
    };
    img.src = data.signedUrl;
    card.querySelector('button').onclick = () => openProofViewer(img, dated + ' · ' + label, p.path);
    if (controls) {
      const nav = document.createElement('div');
      nav.className = 'row-links';
      for (const [act, name] of [
        ['replace', 'Replace Photo'],
        ...(s.is_test ? [] : [[shared ? 'hide' : 'share', shared ? 'Hide from Tracking' : 'Show on Tracking']]),
        ['retire', 'Remove Photo'],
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
      : 'No photo is available for this delivery.';
    fragment.append(empty);
  }
  if (!target.isConnected || target.dataset.read !== ticket) return;
  target.replaceChildren(fragment);
  target.dataset.signature = signature;
  target.dataset.loadedAt = String(Date.now());
}
function proofReadDue(target, now = Date.now()) {
  if (!target?.isConnected || target.dataset.pending) return false;
  const stamp = Number(target.dataset.loadedAt);
  return !target.dataset.signature || !Number.isFinite(stamp) || stamp > now || now - stamp >= 44000;
}
async function proofGallery(id, target, shipment = null, afterSave = null) {
  if (!target?.isConnected || target.dataset.pending) return;
  target.dataset.pending = '1';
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
  } finally {
    delete target.dataset.pending;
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
    replace: 'Replace Delivery Photo',
    attach: 'Add Delivery Photo',
    share: 'Show on Tracking',
    hide: 'Hide from Tracking',
    retire: 'Remove Delivery Photo',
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
 ${upload ? proofPicker(s.is_test, true) : ''}${['replace', 'retire'].includes(action) ? '<label>Reason for this Change (Admin Only)<textarea name="reason" minlength="3" maxlength="300" required rows="2"></textarea></label>' : ''}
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
function proofSummary(s) {
  const event = s.events?.at(-1);
  const confirmed = s.status === 'delivered' && event?.status === 'delivered' && !!event.occurred_at;
  return `<section class="detail-body proof-report">
    <div class="proof-facts">
      <div class="number-line"><strong class="number">${esc(s.tracking_number)}</strong>${copyButton(s.tracking_number)}${testBadge(s)}</div>
      ${
        confirmed
          ? `<h2 class="proof-confirmed">${glyph('check', 24)} Delivered</h2>
      <dl class="proof-timeline">
       <div><dt>${glyph('clock', 17)} Delivery Time</dt><dd><time datetime="${esc(event.occurred_at)}">${esc(date(event.occurred_at))}</time></dd></div>
       <div><dt>${glyph('pin', 17)} Location</dt><dd>${esc(event.location || 'Not Recorded')}</dd></div>
       <div><dt>${glyph('box', 17)} Delivery Method</dt><dd>${esc(event.delivery_method || 'Not Recorded')}</dd></div>
      </dl>`
          : `<h2>${s.status === 'delivered' ? 'Awaiting Delivery Details' : esc(status(s.status))}</h2><p>There is no current delivery confirmation for this package.</p>`
      }
      <div class="button-row">${actionLink('track/' + s.tracking_number, 'Full Tracking History', 'btn outline')}<button id="refresh-proof" class="plain" type="button">Refresh</button></div><span id="proof-status" role="status"></span>
    </div>
    ${confirmed ? `<div class="proof-images"><h3>Delivery Photos</h3><div id="proof-view" class="proof-gallery" aria-label="Delivery Photos"><p class="field-hint">Checking for photos…</p></div><p class="field-hint">${s.is_test ? 'Only the trial customer and administrator can see these photos.' : 'Only photos shared by the carrier appear on public tracking.'} <a href="#proof-help">About Delivery Photos</a></p></div>` : ''}
   </section>`;
}
async function deliveryProof(code, version) {
  shell('Delivery Proof', '<p>Loading delivery details…</p>');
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
          'Delivery Proof',
          '<p>Tracking number not found. Check the number or sign in to view a private trial.</p>' +
            actionLink('track', 'Track a Package'),
        );
        return;
      }
      const delivered = s.status === 'delivered';
      if (last !== s.updated_at) {
        if (!last) {
          onResume = refresh;
          startTrackingStream(s, refresh, version, 15000);
        }
        last = s.updated_at;
        shell('Delivery Proof', proofSummary(s));
        $('#refresh-proof').onclick = refresh;
      }
      if (delivered && $('#proof-view')) await publicProofGallery(s.tracking_number, $('#proof-view'));
      if (version !== routeVersion) return;
      if ($('#proof-status')) $('#proof-status').textContent = '';
    } catch (e) {
      if (version === routeVersion) {
        if ($('#proof-status'))
          $('#proof-status').textContent = 'Refresh failed. Check your connection and try again.';
        else
          shell(
            'Delivery Proof',
            '<p>Could not load tracking.</p><button class="btn" id="reload-proof">Try Again</button>',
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
    user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email?.split('@')[0] || 'My Account';
  return typeof value === 'string' ? value.slice(0, 90) : 'My Account';
}
function profileEdit() {
  const person = session?.user;
  if (!person) return;
  const layer = modal(
    'Edit Display Name',
    `<form class="clean-form">
  <label>Display Name<input type="text" name="name" autocomplete="name" maxlength="80" required value="${esc(displayName(person))}"></label>
  <p class="field-hint">This is the name in your account and header. Existing labels keep their original details.</p>
  <div class="button-row"><button class="btn outline" type="button" data-back>Cancel</button><button class="btn" type="submit">Save Name</button></div>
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
  const links = admin
    ? [
        ['operations', 'van', 'Manage Tracking'],
        ['request-inbox', 'mail', 'Support Inbox'],
        ['settings', 'edit', 'Booking Settings'],
        ['service-notices', 'file', 'Service Notices'],
        ['operations/trial', 'history', 'Trial Shipments'],
        ['address-book', 'pin', 'Address Book'],
        ['requests', 'send', 'My Requests'],
      ]
    : [
        ['requests/pickup', 'calendar', 'Request a Pickup'],
        ['watchlist', 'bookmark', 'Watchlist'],
        ['requests', 'mail', 'Service Requests'],
        ['address-book', 'pin', 'Address Book'],
        ['quote', 'calculator', 'Calculate a Rate'],
      ];
  const tool = ([path, icon, label]) =>
    `<a href="#${path}">${glyph(icon, 19)}<span>${esc(label)}</span>${glyph('right', 15)}</a>`;
  return `<section class="wide-frame workspace profile-page post-office${admin ? ' is-operator' : ''}">
  <div class="workspace-title" data-entrance>
   <h1 tabindex="-1">${admin ? 'Carrier Dashboard' : 'My Dashboard'}</h1>
   <div class="dash-buttons">
    <button type="button" class="plain profile-trigger" id="profile-switch" aria-controls="account-profile" aria-expanded="false">${glyph('user', 17)} My Profile ${glyph('down', 14)}</button>
    <a class="btn" href="#ship">${glyph('add', 18)} Create a Shipment</a>
   </div>
  </div>
  <section class="profile-side" id="account-profile" aria-label="Profile Details" hidden>
   <div class="profile-person">${glyph('user', 25)}<div><h2 id="display-name">${esc(displayName(user))}</h2><span>${admin ? 'Administrator' : 'Customer'}</span></div></div>
   <div class="profile-contact"><strong>Email Address</strong><p>${esc(user.email || '')}</p>
    ${user.email_confirmed_at ? '<span class="verified-email">' + glyph('check', 15) + ' Email verified</span>' : ''}
   </div>
   <nav class="profile-links" aria-label="Account and Help">
    <button type="button" class="plain" id="edit-profile">${glyph('edit', 16)} Edit Display Name</button>
    <a href="#forgot-password">Reset Password</a><a href="#support">Help and Support</a>
    <button type="button" class="btn outline" id="logout">Log Out</button>
   </nav>
   <div class="profile-result" role="status" id="profile-result" tabindex="-1"></div>
  </section>
  <div id="message" role="status"></div>
  ${trial ? '<p class="trial-ribbon">Private trial · Shipments stay private and have no charge.</p>' : ''}
  ${pending ? `<div class="draft-notice"><span>You have an unfinished shipment.</span><a class="text-action" href="#resume">Resume Shipment ${glyph('arrow', 17)}</a></div>` : ''}
  <div class="dash-body">
   <section class="dash-inventory" aria-label="Shipment overview">
    <div class="dash-heading"><h2>${admin ? 'Live Shipments' : 'My Shipments'}</h2>
     <a id="all-shipments" href="#${admin ? 'operations' : 'shipments'}">View All ${glyph('right', 15)}</a>
    </div>
    <div class="dash-picker"><div id="account-numbers"></div>
     <button type="button" class="plain" id="dash-jump" aria-controls="${admin ? 'dash-requests' : 'dash-track'}">${glyph(admin ? 'van' : 'search', 17)} ${admin ? 'Dispatch' : 'Track'}</button>
    </div>
    <div id="dash-parcels" aria-busy="true"><p class="dash-wait" role="status">Loading shipments…</p></div>
    <div class="dash-end"><div><span id="dash-coverage"></span><span id="dash-fresh" role="status"></span></div><button type="button" id="dash-reload" class="plain">${glyph('history', 15)} Refresh</button></div>
   </section>
   <aside class="dash-aside" aria-label="Shipping Tools">
    ${
      admin
        ? ''
        : `<section class="dash-track"><h2>Track a Package</h2>
     <form id="dash-track"><label class="sr-only" for="dash-number">Tracking Number</label><input type="text" name="number" id="dash-number" placeholder="Tracking number" maxlength="72" autocomplete="off" spellcheck="false" autocapitalize="characters" aria-describedby="dash-issue">
      <button type="submit" class="btn" aria-label="Track Package">${glyph('arrow', 20)}</button></form>
     <div id="dash-issue" role="alert"></div>
     <div class="dash-track-links"><a href="#track">Track Multiple Packages</a><button type="button" class="plain" id="dash-reference">By Reference</button></div></section>`
    }
    <section id="dash-requests" tabindex="-1" aria-label="${admin ? 'Dispatch queue' : 'Service Requests'}">${admin ? '<h2>Dispatch Queue</h2><p role="status">Loading tasks…</p>' : ''}</section>
    <nav class="dash-utilities" aria-label="Shipment Shortcuts"><h2>${admin ? 'Carrier Tools' : 'Shipping Tools'}</h2>${links.map(tool).join('')}</nav>
   </aside>
  </div>
 </section>`;
}

async function signOutHere(button) {
  if (!session || button.disabled) return;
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
    closeAccountMenu();
    updateAccountHeader();
    if (location.hash === '#home') route();
    else location.hash = 'home';
  } catch (error) {
    button.disabled = false;
    button.textContent = 'Log Out';
    const messageBox = button.closest('.account-popover')?.querySelector('[role=alert]') || $('#message');
    if (messageBox) messageBox.textContent = authError(error);
  }
}
function account() {
  if (!session) {
    authScreen('sign-in');
    return;
  }
  document.body.classList.remove('auth-mode');
  document.title = (isAdmin() ? 'Carrier Dashboard' : 'My Dashboard') + ' | Fulfillment';
  const admin = !!isAdmin();
  app.innerHTML = accountPanel(session.user, admin, !admin && trialMode, !!(shipDraft?.sender && quotes.length));
  showReceiptReminder($('.profile-page .workspace-title'));
  const profile = $('#account-profile'),
    toggle = $('#profile-switch');
  toggle.onclick = (e) => {
    const open = toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', String(open));
    smoothDisclosure(profile, open);
    if (!open && location.hash === '#account/profile') history.replaceState(null, '', '#account');
  };
  if (location.hash === '#account/profile') {
    toggle.setAttribute('aria-expanded', 'true');
    profile.hidden = false;
  }
  $('#edit-profile').onclick = profileEdit;
  $('.profile-links a[href="#forgot-password"]').onclick = () => {
    authEmail = session?.user?.email || '';
  };
  $('#logout').onclick = (e) => signOutHere(e.currentTarget);
  $('#dash-jump').onclick = () => {
    const target = $(admin ? '#dash-requests' : '#dash-number');
    target.focus({ preventScroll: true });
    (admin ? target : target.closest('.dash-track')).scrollIntoView({
      block: 'start',
      behavior: canMove() ? 'smooth' : 'instant',
    });
  };
  const form = $('#dash-track');
  if (form) {
    $('#dash-reference').onclick = referenceModal;
    const field = $('#dash-number'),
      hint = $('#dash-issue');
    field.oninput = () => {
      field.removeAttribute('aria-invalid');
      hint.textContent = '';
    };
    form.onsubmit = (e) => {
      e.preventDefault();
      const n = normalizeTracking(field.value);
      if (!trackingID(n)) {
        hint.textContent = 'Use the F and all 20 characters on the label.';
        field.setAttribute('aria-invalid', 'true');
        field.focus();
        return;
      }
      location.hash = 'track/' + n;
    };
  }
  followDashboard(routeVersion, admin);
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
      ? 'Check Tracking'
      : 'Unavailable'
    : state
      ? status(state)
      : 'Checking…';
  const ref = `<a class="saved-number" href="#track/${n}" title="View Package ${n}">${n}</a>`;
  const route = info?.to
    ? `<span class="saved-destination">${glyph('pin', 14)}<span>${esc(info.to)}</span></span>`
    : '';
  const stamp = info?.when ? `<time datetime="${esc(info.when)}">${esc(date(info.when))}</time>` : '';
  const pinned = item.account,
    old = item.local;
  const save = pinned || (old && isWatch) ? 'Remove from Watchlist' : old ? 'Save to Account' : 'Add to Watchlist';
  const marker = pinned || (old && isWatch) ? 'bookmarkOn' : 'bookmark';
  const control = `<button type="button" class="saved-toggle ${pinned ? 'selected' : ''}" ${pinned || (old && isWatch) ? 'data-forget' : 'data-save'}="${n}" title="${save}" aria-label="${save} ${n}" aria-pressed="${pinned || (!!old && isWatch)}" ${ready && (!unavailable || pinned || old) ? '' : 'disabled'}>${glyph(marker, 21)}</button>`;
  const deviceOnly =
    old && isWatch
      ? `<button type="button" class="plain sync-old" data-save="${n}" ${ready ? '' : 'disabled'}>Save to Account</button>`
      : '';
  return `<li class="saved-entry ${tone}">
 <div class="saved-ident"><span class="saved-glyph">${glyph(icon, 21)}</span><div>${ref}${route}</div></div>
 <div class="saved-info"><div class="saved-state"><i></i>${esc(label)}${info?.is_test || item.is_test ? '<small>Private trial</small>' : ''}</div>${stamp}</div>
 <div class="saved-buttons">${deviceOnly}${control}<a class="saved-open" href="#track/${n}" aria-label="Open Tracking ${n}">Details ${glyph('right', 16)}</a></div>
 </li>`;
}
function blankShelf(list, owner, loading, fail) {
  const head = loading
    ? 'Checking saved packages…'
    : fail
      ? 'Unable to sync bookmarks'
      : !owner
        ? list
          ? 'Follow Packages on Any Device'
          : 'See Your Recent Packages'
        : list
          ? 'No Packages on Your Watchlist'
          : 'No Recently Tracked Packages';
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
 <div><h2>${head}</h2>${caption ? '<p>' + caption + '</p>' : ''}</div>${owner ? '' : actionLink('sign-in', 'Sign In', 'btn outline')}</div>`;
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
      label = items.length <= 25 ? 'Track All' : 'Track ' + (i + 1) + '–' + (i + some.length);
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
        btn.textContent = 'Sign In to Save';
        btn.disabled = false;
        continue;
      }
      btn.disabled = writing || (!ready && !problem);
      btn.textContent = !ready
        ? problem
          ? 'Retry Watchlist'
          : 'Checking watchlist…'
        : subscribed
          ? 'Remove from Watchlist'
          : offline
            ? 'Save to Account'
            : 'Watch Package';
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
    const changed = active !== key;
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
          ? trackGroups(slice).replace('Track All', 'Track this Page')
          : trackGroups(items)
        : '') +
      (!list && items.length ? '<button class="plain" type="button" data-clear-recent>Clear Recent</button>' : '');
    if (commands._controls !== controls) {
      commands.innerHTML = controls;
      commands._controls = controls;
    }
    const warning =
      list && problem
        ? '<div class="watch-retry" role="status">Watchlist sync interrupted. <button class="plain" type="button" data-reload>Try Again</button></div>'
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
      if (changed) revealPanel(host);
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
    privateUpdates(
      'fulfillment-owner:' + owner,
      {
        watchlist_changed: () => reload(),
        workspace_changed: () => {
          if (active === 'watch') reload();
        },
      },
      (joined) => {
        if (joined) reload();
      },
    );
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
    <button class="plain" data-watch="${esc(code)}">Watch Package</button></div>
  <div role="status" class="bookmark-feedback" data-bookmark-note="${esc(code)}"></div>
  <div class="tracking-main">
   <div><p class="scene-label">Fulfillment ${esc(status(s.service))}</p><h2 class="state-${esc(s.status)}">${esc(status(s.status))}</h2>
    <p>${esc(s.status === 'label_created' ? 'Shipment details received. Awaiting carrier pickup.' : last?.note || 'Waiting for a carrier update.')}</p>
    <a class="status-explanation" href="#status/${esc(s.status)}">What Does this Status Mean?</a></div>
   <div class="track-date"><span>${delivered ? 'Delivery Recorded' : 'Last Update'}</span><strong>${esc(date(last?.occurred_at || s.created_at))}</strong></div>
  </div>
  ${workflowSteps(s.status)}
  <div class="route-overview three">
    <div><small>Ship From</small><strong>${esc(cityLabel(s.origin))}</strong></div>
    <div><small>Last Recorded Location</small><strong>${esc(last?.location || 'Awaiting Carrier Update')}</strong></div>
    <div><small>Ship To</small><strong>${esc(cityLabel(s.destination))}</strong></div>
  </div>
  ${
    delivered
      ? `<section class="proof-block"><div class="resource-head"><h3>Delivery Confirmation</h3>${actionLink('proof/' + code, 'View Delivery Proof')}</div>
     <p>${esc(last?.delivery_method || 'Delivery Recorded')} · ${esc(date(last?.occurred_at))}</p><div class="proof-gallery" data-public-proof="${esc(code)}" data-proof-revision="${esc(s.updated_at || '')}"><p class="field-hint">Checking for photos…</p></div></section>`
      : ''
  }
  <details open class="history-expander"><summary>Shipment History</summary>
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
  app.innerHTML = `<section class="tracking-page ${showResult ? 'has-result' : ''}">${showResult ? `<div class="track-heading"><h1>${watchOnly ? 'Your Packages' : 'Track a Package'}</h1>${showResult ? '<button type="button" class="plain" aria-expanded="false" aria-controls="entry-box" id="show-entry">' + glyph('add', 18) + (watchOnly ? 'Track a Package' : 'Track Another Package') + '</button>' : ''}</div>` : trackingIntro(codes.join('\n'))}<div class="tracking-body">${showResult ? `<div class="tracking-box" id="entry-box" hidden><label for="tracking-input">Tracking ${codes.length === 1 ? 'number' : 'numbers'}</label>${trackingForm(codes.join('\n'))}</div>` : ''}<div id="message" role="status"></div>
 ${codes.length ? '<div class="tracking-refresh"><span id="tracking-connection" role="status">Checking for updates…</span><button type="button" class="plain" id="refresh-tracking">Refresh Now</button></div>' : ''}
 <div id="track-result" aria-busy="${!!codes.length}"></div>
 <section class="package-shelf" aria-label="Saved Packages"><div class="shelf-bar"><div class="package-tabs" role="group" aria-label="Saved Tracking"><button type="button" id="recent-tab">${glyph('history', 19)}Recently Tracked<span aria-hidden="true"></span></button><button type="button" id="watch-tab">${glyph('bookmark', 18)}Watchlist<span aria-hidden="true"></span></button></div><div id="shelf-commands"></div></div><div id="tracking-saved"></div></section>${!showResult ? trackingShortcuts() : ''}</div></section>`;
  bindTrack();
  const entry = $('#show-entry'),
    box = $('#entry-box'),
    area = $('#tracking-input');
  if (entry) {
    const toggle = (opening) => {
      entry.setAttribute('aria-expanded', String(opening));
      entry.innerHTML = opening
        ? glyph('down', 18) + 'Hide Tracking Form'
        : glyph('add', 18) + (watchOnly ? 'Track a Package' : 'Track Another Package');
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
  const slots = codes.map(() => results.appendChild(document.createElement('div'))),
    snapshots = new Map(),
    markup = new WeakMap();
  const valid = codes.filter(trackingID),
    joined = new Set(),
    owner = session?.user?.id;
  const active = () => version === routeVersion && results.isConnected && owner === session?.user?.id;
  const notice = $('#tracking-connection'),
    refreshButton = $('#refresh-tracking');
  let first = true;
  async function read() {
    results.setAttribute('aria-busy', 'true');
    try {
      const items = await packageSnapshots(valid);
      if (!active()) return;
      const found = [],
        galleries = [];
      for (const [i, n] of codes.entries()) {
        const slot = slots[i],
          s = items.get(n);
        let html = '';
        if (!trackingID(n)) {
          html = `<article class="tracking-item"><h2>Check Your Tracking Number</h2><p class="number">${esc(n)}</p><p>Use the F and all 20 characters that follow it on your label.</p></article>`;
        } else {
          update(s, n);
          if (!s) {
            html = `<article class="tracking-item"><h2>Tracking Number Not Found</h2><p class="number">${esc(n)}</p><p>Check the number or contact the sender.</p></article>`;
            snapshots.delete(n);
          } else {
            found.push(n);
            if (!snapshots.has(n) || snapshots.get(n) !== s.updated_at) {
              html = trackingCard(s);
              snapshots.set(n, s.updated_at);
            }
          }
        }
        if (html && markup.get(slot) !== html) {
          const previous = slot.querySelector('details');
          const closed = previous && (previous.dataset.expanded === 'false' || !previous.open);
          const focus = slot.contains(document.activeElement) ? document.activeElement : null;
          slot.innerHTML = html;
          markup.set(slot, html);
          if (closed) slot.querySelector('details')?.removeAttribute('open');
          bindRow(slot);
          if (focus?.matches('summary')) slot.querySelector('summary')?.focus({ preventScroll: true });
          if (focus?.matches('[data-watch]')) slot.querySelector('[data-watch]')?.focus({ preventScroll: true });
          revealPanel(slot);
        }
        const gallery = slot.querySelector('[data-public-proof]');
        if (gallery && proofReadDue(gallery)) galleries.push([n, gallery]);
      }
      if (session && found.length && first) {
        saveTracking('recent', [...found, ...savedTracking('recent').filter((n) => !found.includes(n))]);
        saved(activeTab());
        first = false;
        for (const n of found) update(items.get(n), n);
      }
      // Photos use a separate, access-controlled read. Never block a status on them.
      void refreshProofs(galleries, active);
    } finally {
      if (active()) results.setAttribute('aria-busy', 'false');
    }
  }
  const feed = liveReads({
    isCurrent: active,
    read,
    report: (state) => {
      connectionNote(notice, state);
      if (state.name === 'offline' || state.name === 'failed') results.setAttribute('aria-busy', 'false');
    },
  });
  results.hidden = false;
  refreshButton.onclick = () => {
    for (const gallery of results.querySelectorAll('[data-public-proof]'))
      gallery.removeAttribute('data-loaded-at');
    feed.run(true);
  };
  attachReads(feed);
  for (const n of valid) {
    const channel = db
      .channel('tracking:' + n)
      .on('broadcast', { event: 'shipment_updated' }, () => feed.signal())
      .subscribe((state) => {
        if (!active()) return;
        if (state === 'SUBSCRIBED') joined.add(n);
        else joined.delete(n);
        feed.connection(joined.size === valid.length);
      });
    trackingChannels.push(channel);
  }
  await feed.run();
}
async function packageSnapshots(numbers) {
  const valid = [...new Set(numbers)];
  if (!valid.length) return new Map();
  if (valid.length > 25 || !valid.every(trackingID)) throw Error('Invalid tracking list');
  const list =
    valid.length === 1
      ? [await rpc('track', { p_tracking: valid[0] })]
      : await rpc('track_packages', { p_numbers: valid });
  if (!Array.isArray(list) || list.length !== valid.length) throw Error('Incomplete tracking response');
  const rows = new Map();
  for (const [i, n] of valid.entries()) {
    const parcel = list[i];
    if (parcel !== null && (parcel?.tracking_number !== n || !Array.isArray(parcel?.events) || !parcel.status))
      throw Error('Unmatched tracking data');
    rows.set(n, parcel);
  }
  return rows;
}
async function refreshProofs(pairs, current) {
  let cursor = 0;
  const run = async () => {
    while (current() && cursor < pairs.length) {
      const [n, el] = pairs[cursor++];
      if (!el.isConnected || el.dataset.pending) continue;
      el.dataset.pending = '1';
      try {
        await publicProofGallery(n, el);
      } finally {
        delete el.dataset.pending;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, pairs.length) }, run));
}

const handoffOptions = [
  'Handed to recipient',
  'Left in a safe place',
  'Reception or mailroom',
  'Collected at facility',
];
function methodSelect(selected = '') {
  return `<label>Delivery Method<select name="delivery_method" required><option value="">Select a Method</option>${handoffOptions.map((v) => `<option ${selected === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>`;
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
  ${admin ? `<div class="row-links"><button class="plain" data-adjust="${i}">${glyph('edit', 15)} Edit Details</button>${i > 0 ? `<button class="plain" data-withdraw="${i}">${glyph('undo', 15)} Undo from Here</button>` : ''}</div>` : ''}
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
  <label>Public Update<textarea name="note" minlength="3" maxlength="500" rows="3" required>${esc(statusDraftText(chosen.note, s.is_test))}</textarea></label>
  ${chosen.status === 'delivered' ? methodSelect(chosen.delivery_method) : ''}
  ${
    index
      ? `<label>Actual event time · US Eastern<input type="datetime-local" name="at" required value="${original}" max="${easternInput()}"></label>
  <small>Change the time only to match the original handoff or scan. The previous record and correction time are kept.</small>`
      : `<p>Label Created ${esc(date(chosen.occurred_at))}. The creation time is fixed.</p>`
  }`;
  const layer = modal(
    title,
    `<p class="number">${esc(s.tracking_number)}</p><form class="clean-form">${body}
  <label>Reason for Correction (Admin Only)<textarea name="reason" rows="2" required minlength="3" maxlength="300"></textarea></label>
  <label class="check-line"><input type="checkbox" required>${s.is_test ? 'Apply to this trial only.' : 'I have checked the shipment and verified this correction.'}</label>
  <div class="button-row"><button type="button" data-cancel class="btn outline">Cancel</button><button type="submit" class="btn ${undo ? 'danger' : ''}">${undo ? 'Return to ' + esc(status(prior.status)) : 'Save Correction'}</button></div>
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
      const content = undo ? null : statusDraftText(fields.get('note'), s.is_test);
      if (!undo && content.length < 3) throw Error('Enter an update of at least 3 characters.');
      const dt = fields.get('at'),
        when = dt && dt !== original ? easternInstant(dt) : chosen.occurred_at;
      if (
        !undo &&
        fields.get('location').trim() === chosen.location &&
        content === statusDraftText(chosen.note, s.is_test) &&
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
        p_note: content,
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
    edit: 'Edited Event',
    withdraw: 'Withdrew Updates',
    attach: 'Added Photo',
    share: 'Shared Photo',
    hide: 'Hid Photo',
    retire: 'Removed Photo',
    replace: 'Replaced Photo',
  };
  try {
    const data = await rpc('revision_log', { p_shipment: id });
    if (!target.isConnected) return;
    target.innerHTML = data.length
      ? `<ol class="revision-list">${data
          .map(
            (r) => `<li>
  <strong>${r.fields?.length ? 'Corrected Label' : esc(actions[r.action] || r.action)}${r.action === 'withdraw' ? ' (' + Number(r.affected) + ')' : ''}</strong>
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

// save_scan adds its own trial marker. Keep live event notes intact.
function statusDraftText(input, trial = false) {
  const value = String(input ?? '').trim();
  return trial ? value.replace(/^(?:\[TEST\]\s*)+/i, '').trim() : value;
}

function scanEditor(s) {
  const opts = [...(eventTransitions[s.status] || [])];
  if (s.status === 'in_transit') opts.unshift(...opts.splice(opts.indexOf('out_for_delivery'), 1));
  const terminal = !opts.length;
  if (terminal)
    return `<div class="scan-complete">${glyph(s.status === 'delivered' ? 'check' : 'file', 26)}
  <h2>${s.status === 'delivered' ? 'Delivery Recorded' : esc(status(s.status))}</h2><p>${esc(s.history.at(-1)?.delivery_method || s.history.at(-1)?.note)}</p>
  ${s.status === 'delivered' ? actionLink('proof/' + s.tracking_number, 'View Delivery Proof') : ''}
  </div>`;
  return `<h2>Next Update</h2><form id="scan-form" class="clean-form">
  <label>Update Status<select name="status" required>${opts.map((k) => `<option value="${k}">${esc(status(k))}</option>`).join('')}</select></label>
  <label>Facility or city and state<input name="location" maxlength="120" minlength="2" placeholder="City, State" autocomplete="off" required></label>
  <div class="where-buttons"><button class="plain" type="button" data-origin>Use Origin</button><button class="plain" type="button" data-destination>Use Destination</button></div>
  <label class="check-line"><input name="time_now" type="checkbox" checked>Record the Current Time (US Eastern)</label>
  <label id="scan-time-wrap" hidden>Actual Event Time (US Eastern)<input name="occurred_at" type="datetime-local" value="${easternInput()}"></label>
  <label>Customer-Visible Update<textarea name="note" rows="3" minlength="3" maxlength="500" required placeholder="Describe what happened. Leave out names and private details."></textarea></label>
  <aside id="scan-draft" class="scan-draft" aria-label="Customer View Before Saving" hidden><span>Customer preview · Unsaved</span><h3></h3><div></div><p></p></aside>
  <div id="handoff" hidden>${methodSelect()}${proofPicker(s.is_test)}</div>
  <label class="check-line"><input name="accurate" type="checkbox" required>${s.is_test ? 'Record only on this private trial shipment.' : 'I confirm the event took place at the stated location and time.'}</label>
  <button class="btn" type="submit">Save Update</button>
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
  const draft = f.querySelector('#scan-draft');
  const updatePreview = () => {
    if (!draft) return;
    const content = statusDraftText(fields.note.value, s.is_test);
    fields.note.setCustomValidity(content.length < 3 ? 'Enter an update of at least 3 characters.' : '');
    draft.hidden = !content;
    if (draft.hidden) return;
    draft.querySelector('h3').textContent = status(fields.status.value);
    const method = fields.status.value === 'delivered' ? fields.delivery_method.value : '';
    draft.querySelector('div').textContent = [fields.location.value.trim(), method].filter(Boolean).join(' · ');
    draft.querySelector('p').textContent = (s.is_test ? '[TEST] ' : '') + content;
  };
  f.addEventListener('input', updatePreview);
  fields.delivery_method.addEventListener('change', updatePreview);
  const place = (v) => {
    fields.location.value = cityLabel(v);
    fields.location.dispatchEvent(new Event('input', { bubbles: true }));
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
    updatePreview();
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
      p_note: statusDraftText(fields.note.value, s.is_test),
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
    shell('Carrier Operations', '<p>Administrator access required.</p>');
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
  const recover = firstReadRetry(version, () => reload());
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
      checkShipment(s, id);
      recover.succeed();
      const note = storedNote;
      storedNote = '';
      if (current && s.updated_at === current.updated_at && !note) {
        const gallery = $('#proof-gallery');
        if (proofReadDue(gallery) && !document.querySelector('.modal-backdrop'))
          void proofGallery(s.id, gallery, s, reload);
        const warning = $('#changed-elsewhere');
        if (warning) warning.hidden = true;
        if (shipmentRevision(s) !== shipmentRevision(current)) {
          const info = $('#ops-pickup');
          if (info) info.innerHTML = pickupSummary(s, true);
          current = s;
        }
        return;
      }
      if (
        current &&
        !note &&
        (editing || document.querySelector('.modal-backdrop') || $('#scan-form')?.dataset.dirty)
      ) {
        const alert = $('#changed-elsewhere');
        if (alert) {
          alert.firstChild.textContent = 'Shipment updated elsewhere. ';
          alert.hidden = false;
        }
        return;
      }
      clean();
      current = s;
      const latest = s.history.at(-1),
        next = (eventTransitions[s.status] || []).length;
      app.innerHTML = `<section class="wide-frame workspace scan-work">
      <nav class="section-back"><a href="#operations${s.is_test ? '/trial' : ''}">← Manage Tracking</a><a href="#shipment/${s.id}">Shipment Details</a><a href="#track/${s.tracking_number}">Customer Tracking ${glyph('arrow', 15)}</a></nav>
      <div class="workspace-title" data-entrance><div><h1>Update Status</h1><div class="number-line"><span class="number">${esc(s.tracking_number)}</span>${copyButton(s.tracking_number)} ${testBadge(s)}</div></div>${badgeFor(s.status)}</div>
      ${note ? `<p role="status" class="workflow-success">${esc(note)}</p>` : ''}
      <div role="alert" id="changed-elsewhere" class="trial-ribbon" hidden>Shipment updated elsewhere. <button type="button" class="plain">Reload Activity</button></div>
      <div class="route-overview">
       <div><small>Origin</small><strong>${esc(cityLabel(s.sender))}</strong></div>
       <div><small>Last Recorded Location</small><strong>${esc(latest?.location || 'Awaiting Pickup')}</strong></div>
       <div><small>Destination</small><strong>${esc(cityLabel(s.recipient))}</strong></div>
       <div><small>Last event · US Eastern</small><strong>${esc(date(latest?.occurred_at || s.created_at))}</strong></div>
      </div>
      ${workflowSteps(s.status)}
      <div class="event-columns">
       <div class="operator-form">
        ${s.status === 'label_created' ? '<p class="edit-label-hint"><a href="#shipment/' + s.id + '">Review Addresses or Correct the Label ' + glyph('right', 16) + '</a></p>' : ''}
        <div id="ops-pickup">${pickupSummary(s, true)}</div>
        ${scanEditor(s)}
        ${s.status === 'delivered' ? `<div class="manage-proof"><div class="resource-head"><h2>Delivery Photos</h2><button type="button" data-add-photo class="plain">${glyph('add', 16)} Add Photo</button></div><div class="proof-gallery" id="proof-gallery">Loading photos…</div></div>` : ''}
        ${s.history.length > 1 ? `<div class="latest-undo"><h3>Saved the Wrong Update?</h3><button class="plain" data-last-undo type="button">${glyph('undo', 17)} Undo ${esc(status(s.status))}</button></div>` : ''}
       </div>
       <div class="operator-log">
        <div class="resource-head"><h2>Activity History</h2><span>${s.history.length} event${s.history.length === 1 ? '' : 's'}</span></div>
        <p class="field-hint">US Eastern Time · Latest first</p>
        ${eventHistory(s, true)}
        <details class="correction-log"><summary>Admin Change History</summary><div data-audit>Loading changes…</div></details>
       </div>
      </div>
      ${s.is_test ? '' : '<p class="practice-link"><a href="#admin-demo/' + id + '">Practice Privately Without Changing this Shipment</a></p>'}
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
        watchLabelPickup(s, true, () => reload(), version);
      }
      if (note)
        $('.workspace-title')?.scrollIntoView({ block: 'start', behavior: releaseMotion ? 'smooth' : 'instant' });
    } catch (e) {
      if (version !== routeVersion) return;
      if (current) {
        const warn = $('#changed-elsewhere');
        if (warn) {
          warn.hidden = false;
          warn.firstChild.textContent = 'Could not confirm the latest update. ';
        }
      } else recover.fail(e, 'Update Status', actionLink('operations', 'Back to Shipments'));
    } finally {
      loading = false;
      if (additional) {
        additional = false;
        reload();
      }
    }
  };
  shell('Update Status', '<p>Loading shipment…</p>');
  await reload();
}

// One compact, read-only view of the existing owner and operations queues.
function overviewMark(state, scheduling = false) {
  const index = ['label_created', 'picked_up', 'in_transit', 'out_for_delivery', 'delivered'].indexOf(state);
  const icon = scheduling
    ? 'calendar'
    : ['label', 'box', 'van', 'pin', 'check'][index] || (state === 'returned' ? 'undo' : 'stop');
  const segments = index < 0 ? 5 : index + 1;
  return `<span class="progress-emblem" aria-hidden="true">
   <svg class="progress-loop" viewBox="0 0 48 48" fill="none" stroke-width="3.25">
    <circle cx="24" cy="24" r="20" pathLength="100" stroke="#dbe5ee" stroke-dasharray="17 3"/>
    <circle cx="24" cy="24" r="20" pathLength="100" stroke="currentColor" stroke-dasharray="${'17 3 '.repeat(segments)}0 100"/>
   </svg>${glyph(icon, 19)}
 </span>`;
}
function overviewParcel(s, admin) {
  const state = s.status;
  const scheduling = state === 'label_created' && !!s.pickup;
  const tint =
    scheduling && s.pickup.elapsed
      ? 'interrupted'
      : state === 'delivered'
        ? 'complete'
        : state === 'exception'
          ? 'interrupted'
          : state === 'cancelled' || state === 'returned'
            ? 'closed'
            : '';
  const target = admin ? 'scan/' + s.id : 'track/' + s.tracking_number;
  const from = cityLabel(s.sender),
    to = cityLabel(s.recipient);
  const time = s.last_event_at || s.created_at;
  const label = scheduling
    ? s.pickup.elapsed
      ? 'Pickup Window Passed'
      : s.pickup.state === 'confirmed'
        ? 'Pickup Confirmed'
        : s.pickup.state === 'open'
          ? 'Pickup Requested'
          : status(state)
    : status(state);
  return `<a class="dash-parcel ${tint}" href="#${esc(target)}">
  ${overviewMark(state, scheduling)}
  <span class="dash-package">
   <strong>${esc(label)}</strong>
   <span class="dash-route">${esc(from)}${from && to ? ' <span aria-hidden="true">→</span><span class="sr-only"> to </span> ' : ''}${esc(to)}</span>
  </span>
  <span class="dash-detail">
   <span class="dash-code">${esc(s.tracking_number)}</span>
   ${time && Number.isFinite(Date.parse(time)) ? `<time datetime="${esc(time)}">${esc(date(time))}</time>` : ''}
  </span>
  ${glyph('right', 17)}
 </a>`;
}
function overviewTasks(admin, counts, requests) {
  const total = Number.isInteger(requests) && requests >= 0 ? requests : null;
  const tasks = admin
    ? [
        ['operations/status~needs_quote', 'Needs a Quote', counts?.needs_quote],
        ['operations/status~pickup_requested', 'Pickup Requests', counts?.pickup_requested],
        ['operations/status~pickup_today', 'Today’s Pickups', counts?.pickup_today],
        ['operations/status~pickup_overdue', 'Window Passed', counts?.pickup_overdue],
        ['request-inbox/pending', 'Needs Reply', total],
      ]
    : [['requests/active', 'Active Requests', total]];
  if (!admin && !total && total !== null) return '';
  return (
    (admin ? '<h2>Dispatch Queue</h2>' : '') +
    tasks
      .map(
        ([path, label, count]) => `<a href="#${path}" class="task-link">
   <span>${label}</span><strong>${Number.isInteger(count) && count >= 0 ? count.toLocaleString('en-US') : '–'}</strong>${glyph('right', 15)}</a>`,
      )
      .join('')
  );
}
function followDashboard(version, admin) {
  const root = $('#account-numbers'),
    list = $('#dash-parcels'),
    tasks = $('#dash-requests');
  if (!root || !list || !tasks) return;
  const main = admin ? 'operations' : 'shipments',
    trial = !admin && !!trialMode;
  const filters = [
    ['', 'Recent'],
    ['label_created', 'Awaiting Pickup'],
    ['moving', 'On the Way'],
    ['delivered', 'Delivered'],
    ['exception', 'Exceptions'],
  ];
  root.innerHTML = `<div class="dash-tabs" role="group" aria-label="Filter shipments">
   ${filters.map(([id, label]) => `<button type="button" aria-pressed="${id === ''}" data-overview="${id}">${label} <b>–</b></button>`).join('')}
  </div><label class="dash-compact"><span class="sr-only">Filter shipments</span><select id="dash-filter">
  ${filters.map(([id, label]) => `<option value="${id}">${label}</option>`).join('')}</select></label>`;
  const select = $('#dash-filter'),
    more = $('#all-shipments'),
    tabs = [...root.querySelectorAll('[data-overview]')];
  const statusLine = $('#dash-fresh'),
    coverage = $('#dash-coverage'),
    refresh = $('#dash-reload');
  const owner = session.user.id,
    scope = admin ? 'operations' : trial ? 'trial' : 'owner';
  const valid = () =>
    version === routeVersion && root.isConnected && session?.user?.id === owner && !!isAdmin() === admin;
  let revision = 0,
    hasRows = false,
    lastList = '',
    lastTasks = '',
    knownRequests = null,
    counts = null;
  function choose(value) {
    if (!valid() || !filters.some(([k]) => k === value)) return;
    revision++;
    select.value = value;
    for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.overview === value));
    more.href = '#' + main + (value ? '/status~' + value : '');
    more.setAttribute(
      'aria-label',
      'View all ' + (value ? filters.find(([id]) => id === value)[1].toLowerCase() + ' shipments' : 'shipments'),
    );
    hasRows = false;
    lastList = '';
    coverage.textContent = '';
    list.innerHTML = '<p role="status" class="dash-wait">Loading shipments…</p>';
    list.setAttribute('aria-busy', 'true');
    feed.run(true);
  }
  const feed = liveReads({
    isCurrent: valid,
    interval: 30000,
    async read() {
      const run = revision,
        filter = select.value;
      const [queue, summary] = await Promise.allSettled([
        rpc('workspace', { p_ops: admin, p_search: '', p_status: filter, p_offset: 0, p_trial: trial }).then(
          (data) => validatedQueue(data, trial),
        ),
        rpc('account_summary', { p_ops: admin }),
      ]);
      if (!valid() || revision !== run) return false;
      const ok =
        summary.status === 'fulfilled' &&
        summary.value?.scope === scope &&
        Number.isInteger(summary.value.requests) &&
        summary.value.requests >= 0;
      if (ok) knownRequests = summary.value.requests;
      if (queue.status === 'fulfilled') {
        const data = queue.value;
        counts = data.counts;
        filters.forEach(([id, label], i) => {
          const count = counts[id || 'all'];
          const n = Number.isInteger(count) && count >= 0 ? count.toLocaleString('en-US') : '–';
          tabs[i].querySelector('b').textContent = n;
          const caption = label + ' (' + n + ')';
          if (select.options[i].textContent !== caption) select.options[i].textContent = caption;
        });
        const entries = data.items.slice(0, 4);
        const html = entries.length
          ? entries.map((s) => overviewParcel(s, admin)).join('')
          : `<div class="dash-empty">${glyph('box', 38)}<h3>${filter ? 'No Matching Shipments' : 'No Shipments Yet'}</h3>
       ${filter ? '<button class="plain" type="button" data-return-to-all>Show Recent Shipments</button>' : admin ? '<p>New bookings will appear here.</p>' : '<p>Create a shipping label to start tracking your first package.</p><a href="#ship" class="btn outline">Create a Shipment</a>'}</div>`;
        if (html !== lastList) {
          const focus = list.contains(document.activeElement) ? document.activeElement.getAttribute('href') : null;
          list.innerHTML = html;
          lastList = html;
          if (focus)
            ([...list.querySelectorAll('a')].find((el) => el.getAttribute('href') === focus) || more).focus({
              preventScroll: true,
            });
          const back = list.querySelector('[data-return-to-all]');
          if (back)
            back.onclick = () => {
              (select.offsetWidth ? select : tabs[0]).focus({ preventScroll: true });
              choose('');
            };
        }
        coverage.textContent = entries.length
          ? 'Showing ' + entries.length + ' of ' + data.total.toLocaleString('en-US')
          : '';
        hasRows = true;
        list.setAttribute('aria-busy', 'false');
      }
      const markup = overviewTasks(admin, counts, knownRequests);
      if (markup !== lastTasks) {
        const focus = tasks.contains(document.activeElement) ? document.activeElement.getAttribute('href') : null;
        tasks.innerHTML = lastTasks = markup;
        if (focus)
          ([...tasks.querySelectorAll('a')].find((el) => el.getAttribute('href') === focus) || more).focus({
            preventScroll: true,
          });
      }
      if (queue.status !== 'fulfilled' || !ok) throw Error('Dashboard update incomplete');
    },
    report(state) {
      statusLine.textContent = connectionLabel(state);
      statusLine.classList.toggle('is-delayed', ['failed', 'offline'].includes(state.name));
      if (!hasRows && (state.name === 'failed' || state.name === 'offline')) {
        list.setAttribute('aria-busy', 'false');
        list.innerHTML = '<p class="dash-wait">Shipment details are unavailable. Use Refresh to try again.</p>';
      }
    },
  });
  tabs.forEach(
    (tab) =>
      (tab.onclick = () => {
        if (tab.dataset.overview !== select.value) choose(tab.dataset.overview);
      }),
  );
  select.onchange = () => choose(select.value);
  refresh.onclick = () => feed.run(true);
  attachReads(feed);
  privateUpdates(
    admin ? 'fulfillment-ops' : 'fulfillment-owner:' + owner,
    { workspace_changed: () => feed.signal(), desk_changed: () => feed.signal() },
    feed.connection,
  );
  feed.run();
}

// A schematic shared by the quote, measurement guide and booking form.
// The business dimensions and rate calculation always come from the original inputs.
const parcelAxes = ['length', 'width', 'height'];
function diagramValues(values, metric = false) {
  const supplied = values.map((x) => {
    const n = Number(x);
    return n > 0 && Number.isFinite(n) ? n : 0;
  });
  const example = [16, 11, 9],
    unit = metric ? 'cm' : 'in';
  const max = Math.max(...supplied) || 16;
  const ratios = supplied.map((v, i) => (v ? v / max : example[i] / 16));
  // Retain a legible face on flat or narrow packages, even when a value is missing.
  const scale = Math.min(1, 229 / (108 * (ratios[0] + ratios[1]) + 76));
  const edges = { l: (38 + 108 * ratios[0]) * scale, w: (38 + 108 * ratios[1]) * scale, h: 29 + 71 * ratios[2] };
  const labels = supplied.map((v, i) => {
    const name = parcelAxes[i];
    const value = +v.toFixed(3);
    if (i !== 2 && edges.l + edges.w < 133 && String(value).length > 3)
      return name[0].toUpperCase() + name.slice(1);
    return value > 0 && value <= 9999
      ? name[0].toUpperCase() + ' ' + value + ' ' + unit
      : name[0].toUpperCase() + name.slice(1);
  });
  return { edges, labels };
}
function parcelGeometry({ l, w, h }) {
  // Project the three axes from the nearest bottom corner.
  const x = 197 + (l - w) / 2,
    y = 122 + (h + (l + w) * 0.35) / 2;
  const pt = (a, b, c) => [+(x - a * l + b * w).toFixed(2), +(y - 0.35 * (a * l + b * w) - c * h).toFixed(2)];
  const quad = (p, ...points) => [p, ...points].join(' ');
  const face = (p, r, s, z) => quad(pt(p, 0, z), pt(r, 0, z), pt(r, 0, s), pt(p, 0, s));
  const left = face(0, 1, 1, 0),
    right = quad(pt(0, 0, 0), pt(0, 1, 0), pt(0, 1, 1), pt(0, 0, 1));
  const lid = (start, end) => quad(pt(0, start, 1), pt(1, start, 1), pt(1, end, 1), pt(0, end, 1));
  const mark = (a, b, start, end) => quad(pt(0, a, start), pt(0, b, start), pt(0, b, end), pt(0, a, end));
  return {
    parts: [
      quad(pt(0, 0, 0), pt(1, 0, 0), pt(1, 1, 0), pt(0, 1, 0)),
      left,
      right,
      lid(0, 1),
      lid(0.41, 0.59),
      mark(0.41, 0.59, 1, 0.73),
      face(0.47, 0.86, 0.67, 0.21),
      ...[0.32, 0.41, 0.5].map((v, i) => face(i === 2 ? 0.66 : 0.55, 0.79, v + 0.035, v)),
    ],
    dims: [
      [x - l, y - 0.35 * l + 13, x, y + 13, x - l / 2 - 9, y - 0.175 * l + 32, -0.35],
      [x, y + 13, x + w, y - 0.35 * w + 13, x + w / 2 + 9, y - 0.175 * w + 32, 0.35],
      [x + w + 14, y - 0.35 * w - h, x + w + 14, y - 0.35 * w, x + w + 36, y - 0.35 * w - h / 2, 0],
    ],
  };
}
function measurementArt() {
  const { labels, edges } = diagramValues([0, 0, 0]);
  const { parts, dims } = parcelGeometry(edges);
  return `<svg class="parcel-sketch" viewBox="0 0 394 266" aria-label="Package length, width and height diagram" role="img" focusable="false">
 <g stroke-width="2" stroke-linejoin="round" stroke="#15365d">${parts.map((p, i) => `<polygon points="${p}" ${i === 0 ? 'transform="translate(4,5)"' : ''} fill="${['#cdddf0', '#f7cc86', '#d8a562', '#ffe3ad', '#fff5d7', '#f5e5c2', '#fff'][i] || '#26476e'}" ${[0, 4, 5, 7, 8, 9].includes(i) ? 'stroke="none"' : ''}/>`).join('')}</g>
 ${dims
   .map(
     ([u, v, r, s, tx, ty, angle], i) => `<g data-edge="${parcelAxes[i]}">
    <path d="${guideTicks(u, v, r, s, i)}" fill="none" stroke="currentColor" stroke-width="1.5"/>
    <text transform="translate(${tx},${ty}) rotate(${i === 2 ? -90 : angle < 0 ? 19.29 : -19.29})" fill="currentColor" text-anchor="middle" dy=".32em">${labels[i]}</text>
 </g>`,
   )
   .join('')}</svg>`;
}
function guideTicks(x, y, u, v, i) {
  const tick = (a, b) => (i === 2 ? `M${a - 4} ${b}h8` : `M${a} ${b - 4}v8`);
  return `M${x} ${y}L${u} ${v}${tick(x, y)}${tick(u, v)}`;
}
const parcelDrawings = new WeakMap();
function showMeasurement(form, container, metric) {
  const svg = container?.querySelector('.parcel-sketch');
  if (!svg) return;
  let state = parcelDrawings.get(svg);
  if (!state) {
    state = {
      shape: diagramValues([0, 0, 0]).edges,
      parts: [...svg.querySelectorAll('polygon')],
      axes: [...svg.querySelectorAll('[data-edge]')],
    };
    parcelDrawings.set(svg, state);
  }
  const { edges, labels } = diagramValues(
    parcelAxes.map((k) => form.elements.namedItem(k)?.value),
    metric,
  );
  state.axes.forEach((g, i) => {
    g.classList.toggle(
      'highlight',
      form.contains(document.activeElement) && document.activeElement.name === parcelAxes[i],
    );
    if (g.lastElementChild.textContent !== labels[i]) g.lastElementChild.textContent = labels[i];
  });
  const key = JSON.stringify(edges);
  if (key === state.key) return;
  const animate = !!state.key && canMove();
  state.key = key;
  const draw = () => {
    const { parts, dims } = parcelGeometry(state.shape);
    state.parts.forEach((polygon, i) => polygon.setAttribute('points', parts[i]));
    state.axes.forEach((g, i) => {
      const [x, y, u, v, tx, ty] = dims[i];
      g.firstElementChild.setAttribute('d', guideTicks(x, y, u, v, i));
      g.lastElementChild.setAttribute('transform', `translate(${tx},${ty}) rotate(${[19.29, -19.29, -90][i]})`);
    });
  };
  state.tween?.kill();
  if (animate)
    state.tween = motionEngine.to(state.shape, { ...edges, duration: 0.24, onUpdate: draw, ease: 'power3.out' });
  else {
    Object.assign(state.shape, edges);
    draw();
  }
}
function bindDimensionDiagram(f, box, metric) {
  const refresh = () => showMeasurement(f, box, metric());
  for (const name of ['input', 'change', 'focusin', 'focusout'])
    f.addEventListener(name, (e) => {
      if (e.target.closest('#packaging-panel,#quote-form')) queueMicrotask(refresh);
    });
  refresh();
}

const vendorScripts = new Map();
function loadVendor(file, globalName) {
  if (window[globalName]) return Promise.resolve();
  if (vendorScripts.has(file)) return vendorScripts.get(file);
  const task = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = '/assets/' + file;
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
function shippingMap(form) {
  const column = form.querySelector('.booking-mode');
  const sections = [...form.querySelectorAll(':scope > .ship-panel')];
  const titles = ['Ship From', 'Ship To', 'Packaging'];
  if (!column || sections.length !== titles.length) return;
  column.innerHTML = `<nav aria-label="Jump to Shipping Details"><h2>On this Step</h2>${titles.map((name, i) => `<button type="button" data-jump="${i}"><span>${glyph(['pin', 'pin', 'box'][i], 19)}</span>${name}${glyph('down', 15)}</button>`).join('')}</nav>
 <div class="booking-note"><strong>Shipping Within the US</strong><p>We serve all 50 states and Washington, DC.</p><p>Start typing a street to see address suggestions, or choose Enter manually.</p></div>`;
  const links = [...column.querySelectorAll('[data-jump]')];
  let active = -1;
  function showSection(index) {
    if (active === index) return;
    active = index;
    links.forEach((link, i) =>
      i === index ? link.setAttribute('aria-current', 'location') : link.removeAttribute('aria-current'),
    );
  }
  sections.forEach((section, i) => {
    if (!section.id) section.id = 'booking-' + i;
    links[i].setAttribute('aria-controls', section.id);
    links[i].onclick = () => {
      const title = section.querySelector('h2');
      title.tabIndex = -1;
      title.focus({ preventScroll: true });
      section.scrollIntoView({ block: 'start', behavior: canMove() ? 'smooth' : 'instant' });
      showSection(i);
    };
    section.addEventListener('focusin', () => showSection(i));
  });
  function countFields() {
    sections.forEach((section, i) => {
      const fields = [...section.querySelectorAll('input[required]:not([type="hidden"]),select[required]')];
      const filled =
        fields.length > 0 &&
        fields.every(
          (el) =>
            el.value.trim() &&
            el.validity.valid &&
            (el.type !== 'tel' || validPhone(el.value)) &&
            (!el.name.endsWith('_postal_code') || !el.value.startsWith('00000')),
        );
      const btn = links[i];
      if (filled === btn.classList.contains('ready')) return;
      btn.classList.toggle('ready', filled);
      btn.setAttribute('aria-label', titles[i] + (filled ? ', required fields complete' : ''));
      btn.firstElementChild.innerHTML = glyph(filled ? 'check' : i === 2 ? 'box' : 'pin', 19);
    });
  }
  for (const name of ['input', 'change', 'address-picked', 'address-reset', 'focusout'])
    form.addEventListener(name, () => queueMicrotask(countFields));
  showSection(0);
  queueMicrotask(countFields);
  // Track normal scrolling as well as keyboard focus. The observer owns only this form.
  if ('IntersectionObserver' in window) {
    const old = routeCleanup;
    let observer;
    const attach = () => {
      observer?.disconnect();
      const band = Math.max(110, Math.round(innerHeight * 0.32));
      observer = new IntersectionObserver(
        (records) => {
          if (!form.isConnected) {
            observer.disconnect();
            return;
          }
          for (const row of records) if (row.isIntersecting) showSection(sections.indexOf(row.target));
        },
        { rootMargin: `-${band}px 0px -${Math.max(0, innerHeight - band - 3)}px 0px` },
      );
      sections.forEach((section) => observer.observe(section));
    };
    attach();
    window.addEventListener('resize', attach, { passive: true });
    routeCleanup = () => {
      observer.disconnect();
      window.removeEventListener('resize', attach);
      old();
    };
  }
}
function styleShippingForm() {
  const f = $('#shipping-form');
  if (!f) return;
  const panel = $('#packaging-panel');
  shippingMap(f);
  bindDimensionDiagram(f, panel, () => shippingUnit === 'metric');
  if (packagingMode === 'branded' && packageTypes.some((p) => p.id === location.hash.split('/')[1])) {
    const chosen = packageTypes.find((p) => p.id === packageType);
    const line = f.querySelector('.booking-mode');
    if (chosen && line) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'plain';
      b.innerHTML = 'Packaging · ' + esc(chosen.name) + ' ' + glyph('down', 16);
      b.onclick = () => {
        panel.scrollIntoView({ behavior: canMove() ? 'smooth' : 'instant', block: 'start' });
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
function shippingSteps(active) {
  const steps = ['Shipping Details', 'Select Service', 'Additional Details', 'Charges', 'Review'];
  return `<ol class="ship-progress" aria-label="Shipping Progress">${steps.map((s, i) => `<li aria-label="${s}" class="${i === active ? 'active' : i < active ? 'done' : ''}" ${i === active ? 'aria-current="step"' : ''}><span>${i < active ? glyph('check', 16) : i + 1}</span><b>${s}</b></li>`).join('')}</ol>`;
}
function shippingShell(title, step, body) {
  if (document.querySelector('#shipping-form')) {
    routeCleanup();
    routeCleanup = () => {};
  }
  window.scrollTo(0, 0);
  document.body.classList.add('shipping-mode');
  app.innerHTML = `<section class="shipment-page"><div class="ship-title" data-entrance><p class="scene-label">Step ${step + 1} of 5${step === 0 ? '<span class="mobile-step-name"> · Shipping Details</span>' : ''}</p><h1>${esc(title)}</h1>${!step ? '<p>* Required fields</p>' : ''}</div>${shippingSteps(step)}${demoRibbon()}<div id="message" role="status" aria-live="polite"></div>${body}</section>`;
  if (step > 0) {
    const titleNode = app.querySelector('h1');
    titleNode.tabIndex = -1;
    titleNode.focus({ preventScroll: true });
  }
}
function showFieldError(input) {
  const error = $('#error-' + input.name);
  const zip = input.name.endsWith('_postal_code'),
    phone = input.type === 'tel';
  if (phone) {
    input.setCustomValidity(
      input.value && !validPhone(input.value) ? 'Enter a US phone number with area code, like (201) 555-0123.' : '',
    );
  }
  if (input.required && input.type === 'text')
    input.setCustomValidity(input.value && !input.value.trim() ? 'Enter a value.' : '');
  if (zip) input.setCustomValidity(input.value.startsWith('00000') ? 'Enter a valid ZIP code.' : '');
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

// Shipping quote obtained from the same server calculation that creates the label.
const retailTable = '/assets/postal-retail-20261004.json';
const retailSource = 'https://pe.usps.com/text/dmm300/Notice123.htm';
const priceLink = (url, text) =>
  `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)} ${glyph('arrow', 14)}</a>`;
const roundedUS = (n) => Math.ceil(+n.toFixed(5));
function parcelMetrics(m) {
  const edges = [m.length, m.width, m.height].map((cm) => roundedUS(cm / 2.54)).sort((a, b) => b - a);
  const volume = edges.reduce((a, b) => a * b, 1),
    lb = +(m.weight / 0.45359237).toFixed(5);
  return { edges, volume, lb, girth: edges[0] + 2 * (edges[1] + edges[2]), dim: Math.ceil(volume / 139) };
}
function retailReference(m, table, zone = 0) {
  const { edges, lb, girth, volume, dim } = parcelMetrics(m);
  if (lb > 70 || girth > 130 || !Number.isInteger(zone) || zone < 0 || zone > 8 || lb <= 0) return [];
  const chargeWeight = volume > 1728 ? Math.max(lb, Math.min(70, dim)) : lb;
  return ['ground', 'express'].flatMap((service) => {
    const express = service === 'express';
    if (express && girth > 108) return [];
    const row = table[service].find(([limit]) => (girth > 108 ? limit === 'large' : Number(limit) >= chargeWeight));
    if (!row) return [];
    const fee =
      (edges[0] > 30 ? (express ? 2100 : 1000) : edges[0] > 22 ? 450 : 0) +
      (volume > 3456 ? (express ? 3500 : 2100) : 0);
    const amounts = zone ? [row[zone]] : row.slice(1, 9);
    return [
      {
        service,
        bracket: row[0],
        fee: fee / 100,
        low: (Math.min(...amounts) + fee) / 100,
        high: (Math.max(...amounts) + fee) / 100,
      },
    ];
  });
}
function weightSummary(m, q) {
  const { edges, volume, lb, dim } = parcelMetrics(m);
  const pounds = q.billable_weight_lb ?? Math.max(dim, Math.ceil(lb));
  return `<section class="weight-explainer"><div><h3>Billable Weight</h3><strong>${pounds.toLocaleString('en-US')} lb</strong></div>
 <dl><div><dt>Scale Weight</dt><dd>${lb.toLocaleString('en-US', { maximumFractionDigits: 5 })} lb</dd></div><div><dt>Outside Size</dt><dd>${edges.join(' × ')} in</dd></div>
 <div><dt>Dimensional Weight</dt><dd>${dim.toLocaleString('en-US')} lb</dd></div></dl><p>Each side rounds up to an inch. We divide ${volume.toLocaleString('en-US')} cubic inches by 139, then round up to the next pound. The higher of scale and dimensional weights applies, in whole pounds.</p></section>`;
}
function rateLines(rates, choose = false, trial = false) {
  return rates
    .map((q) => {
      const active = choose && selected === q.service_code,
        closed = !q.booking_enabled && !trial;
      const hint =
        q.service_code === 'standard'
          ? 'Routine domestic shipments.'
          : 'Request an expedited route and confirm the cutoff before pickup.';
      const total = closed
        ? 'Booking Paused'
        : trial
          ? 'Private trial · no charge'
          : q.amount == null
            ? 'By Quote'
            : money(q.amount, 'USD');
      return `<div class="rate${active ? ' selected' : ''}"><div><h3>Fulfillment ${esc(status(q.service_code))}</h3><p>${hint}</p>
      ${!closed && !trial && q.amount == null && q.max_instant_lb ? `<small>Over the ${Number(q.max_instant_lb)} lb instant quote limit. We’ll review the parcel.</small>` : ''}</div>
      <div><strong>${esc(total)}</strong>${choose ? `<p><button type="button" class="btn outline" data-service="${esc(q.service_code)}" aria-label="Select ${esc(status(q.service_code))}" aria-pressed="${active}" ${closed ? 'disabled' : ''}>${active ? 'Selected' : 'Select'}</button></p>` : ''}</div></div>`;
    })
    .join('');
}
function rateCards(choose = true) {
  return rateLines(quotes, choose, shipDraft.is_test) + weightSummary(shipDraft, quotes[0]);
}
function referenceControls() {
  return `<section class="postal-reference"><h3>USPS Retail Comparison</h3>
 <p>Use this public price list to compare a rectangular box. Fulfillment confirms its own shipping charges separately.</p>
 <label>USPS Zone<select name="zone"><option value="0">All zones 1–8 (price range)</option>${Array.from({ length: 8 }, (_, i) => `<option value="${i + 1}">Zone ${i + 1}</option>`).join('')}</select></label>
 <div id="retail-lines" aria-live="polite">Looking up weight brackets…</div>
 <p>${priceLink('https://postcalc.usps.com/domesticzonechart', 'Find Your Zone by ZIP Code')} · ${priceLink(retailSource, 'USPS Notice 123')}</p>
 <p>Check the current retail rate directly with ${priceLink('https://www.ups.com/us/en/support/shipping-support/shipping-costs-rates/retail-rates', 'UPS')} or ${priceLink('https://www.fedex.com/en-us/online/rating.html', 'FedEx')} for their route, pricing and surcharges.</p></section>`;
}
async function loadComparison(m, out, asOf) {
  const select = out.querySelector('[name=zone]'),
    target = out.querySelector('#retail-lines');
  try {
    const res = await fetch(retailTable);
    if (!res.ok) throw Error();
    const data = await res.json();
    if (!target.isConnected) return;
    if (!asOf || Date.parse(asOf) >= Date.parse(data.until) || Date.parse(asOf) < Date.parse(data.effective)) {
      target.textContent =
        'These published prices are outside their effective period. Check the current price list below.';
      select.closest('label').hidden = true;
      return;
    }
    const render = () => {
      const entries = retailReference(m, data, Number(select.value));
      const show = ({
        low,
        high,
        bracket,
        service,
        fee,
      }) => `<div class="retail-line"><span>${service === 'ground' ? 'Ground Advantage' : 'Priority Mail Express'}<small>${bracket === 'large' ? 'Oversized' : bracket < 1 ? +(bracket * 16).toFixed(3) + ' oz bracket' : bracket + ' lb bracket'}${fee ? ' · Includes ' + money(fee) + ' size fee' : ''}</small></span>
   <strong>${money(low)}${low !== high ? ' – ' + money(high) : ''}</strong></div>`;
      target.innerHTML = entries.length
        ? entries.map(show).join('') +
          `<small>Retail comparison effective Oct 4, 2026. Includes applicable length and volume fees for ordinary boxes. Special handling, nonstandard contents and optional services are excluded. Service availability depends on the route.</small>`
        : '<p>Outside the weight or size limits for this comparison. Check with the carrier before shipping.</p>';
    };
    select.onchange = render;
    render();
  } catch {
    if (target.isConnected) {
      target.textContent = 'The comparison is unavailable. Use the published price list below.';
      select.closest('label').hidden = true;
    }
  }
}
function quote() {
  app.innerHTML =
    deskHead(
      'Calculate a Shipping Rate',
      'Enter the weight and outside dimensions of your packed box to compare services.',
      'Shipping Guide',
      'guide',
    ) +
    `<div class="wide-frame quote-grid"><form id="quote-form" class="clean-form">
 <h2>Your Package</h2>
 <label>Measurements<select name="unit"><option value="imperial">Pounds and Inches</option><option value="oz">Ounces and Inches</option><option value="metric">Kilograms and Centimeters</option></select></label>
 <div class="measure-compact" aria-hidden="true">${measurementArt()}</div>
 <div class="pair-fields">${['weight', 'length', 'width', 'height'].map((name, index) => `<label>${status(name)} <span data-unit>${index ? '(in)' : '(lb)'}</span><input name="${name}" type="number" inputmode="decimal" step="any" min="0.001" required></label>`).join('')}</div>
 <div class="scale-hint" aria-live="polite">16 ounces = 1 pound. Measure the longest side as length.</div>
 <button type="submit" class="btn">Calculate Rate ${glyph('arrow', 18)}</button><div class="inline-alert" role="alert"></div>
 <p>${linkTo('measurements', 'How to Measure a Parcel')} · ${linkTo('billing', 'How Charges Work')}</p>
 </form><div id="rates"><div class="before-rate"><div class="measure-wide">${measurementArt()}</div>
 <h2>What Affects Your Rate?</h2><p>We compare scale weight with the space your package takes up. Measure the longest side first, then the width and height.</p>${actionLink('requests/coverage', 'Check a Route')}</div></div></div>` +
    companyBand();
  const f = $('#quote-form'),
    out = $('#rates'),
    names = ['weight', 'length', 'width', 'height'];
  const unit = f.elements.unit,
    initial = out.innerHTML,
    err = f.querySelector('[role=alert]');
  let prev = unit.value;
  bindDimensionDiagram(f, out, () => unit.value === 'metric');
  bindDimensionDiagram(f, f, () => unit.value === 'metric');
  function factor(value, i) {
    return value === 'metric' ? 1 : i ? 2.54 : value === 'oz' ? 0.45359237 / 16 : 0.45359237;
  }
  const showHint = () => {
    const w = (Number(f.elements.weight.value) * factor(unit.value, 0)) / 0.45359237;
    f.querySelector('.scale-hint').textContent =
      w > 0 && Number.isFinite(w)
        ? `Scale weight · ${+w.toFixed(5)} lb / ${+(w * 16).toFixed(4)} oz / ${+(w * 0.45359237).toFixed(4)} kg`
        : '16 ounces = 1 pound. Measure the longest side as length.';
  };
  f.oninput = () => {
    if (!out.querySelector('.before-rate')) out.innerHTML = initial;
    err.textContent = '';
    showHint();
  };
  unit.onchange = () => {
    all('[data-unit]').forEach((el, i) => {
      el.textContent =
        unit.value === 'metric' ? (i ? '(cm)' : '(kg)') : i ? '(in)' : unit.value === 'oz' ? '(oz)' : '(lb)';
      const field = f.elements.namedItem(names[i]);
      if (field.value)
        field.value = Number(((Number(field.value) * factor(prev, i)) / factor(unit.value, i)).toFixed(11));
    });
    prev = unit.value;
    showHint();
  };
  f.onsubmit = async (e) => {
    e.preventDefault();
    busy(f, true);
    err.textContent = '';
    const m = readMeasure(f),
      params = Object.fromEntries(
        names.map((name, i) => [name, Number((m[name] * factor(unit.value, i)).toFixed(11))]),
      );
    const key = JSON.stringify(Object.fromEntries(new FormData(f)));
    try {
      const rates = await getQuotes(params);
      if (!f.isConnected || key !== JSON.stringify(Object.fromEntries(new FormData(f)))) return;
      const units = unit.value;
      const open = rates.some((r) => r.booking_enabled) || trialMode;
      out.innerHTML = `<section><h2 tabindex="-1">Service Options</h2>${rateLines(rates, false, trialMode)}
    ${!open ? '<p>New bookings are paused. Contact us for availability.</p>' : !trialMode && rates.some((r) => r.amount == null) ? '<p>We confirm pending charges and pickup availability after reviewing the addresses and package. No online payment is taken.</p>' : ''}
    <div class="button-row">${open ? actionLink('ship', 'Continue to Shipping', 'btn') : actionLink('contact', 'Contact Us', 'btn')}${actionLink('requests/billing', 'Ask About a Price')}</div>
    ${weightSummary(params, rates[0])}${referenceControls()}</section>`;
      const next = out.querySelector('a[href="#ship"]');
      if (next)
        next.onclick = () => {
          shippingUnit = units === 'metric' ? 'metric' : 'imperial';
          if (units === 'oz') m.weight = m.weight / 16;
          standardMeasures = { ...m };
          packingWeight = m.weight;
          packagingMode = 'standard';
          unpackaged = false;
          quotes = [];
          requestId = null;
        };
      loadComparison(params, out, rates[0].quoted_at);
      revealPanel(out);
      const heading = out.querySelector('h2');
      heading.focus({ preventScroll: true });
      if (heading.getBoundingClientRect().top > innerHeight * 0.65 || heading.getBoundingClientRect().top < 80)
        out.scrollIntoView({ block: 'start', behavior: releaseMotion ? 'smooth' : 'instant' });
    } catch (error) {
      err.textContent = error.message;
    } finally {
      busy(f, false);
    }
  };
}

function pricingInput(c, id, label, min = '0', max = '9999.99') {
  const val = c[id];
  return `<label>${label}<input name="${id}" type="number" inputmode="${id === 'max_lb' ? 'numeric' : 'decimal'}" min="${min}" max="${max}" step="${id === 'max_lb' ? '1' : '0.01'}" value="${val == null ? '' : esc(val)}" required></label>`;
}
async function settings(version) {
  if (!requireUser()) return;
  if (!isAdmin()) {
    shell(
      'Booking Settings',
      '<p>Administrator access required.</p>' + actionLink('shipments', 'View My Shipments'),
    );
    return;
  }
  try {
    let c = await rpc('carrier_pricing', { p_action: 'read' });
    if (version !== routeVersion) return;
    app.innerHTML = `<section class="workspace wide-frame cases">
  <a href="#operations" class="section-back">← Manage Tracking</a>
  ${requestHeader(true, false, 'Booking Settings', actionLink('quote', 'Open Rate Calculator', 'btn outline'))}
  <div class="desk-main"><form class="clean-form" id="settings-form">
   <h2>US Service Rates</h2><p class="case-summary" id="booking-current"></p>
   <label>New Bookings<select name="mode">
    ${c.mode === 'legacy' ? '<option value="legacy" disabled>Existing Rate Schedule</option>' : ''}
    <option value="review">Review Each Price</option><option value="instant">Quote by Billable Pound</option><option value="paused">Pause New Bookings</option></select></label>
   <p id="mode-info" class="field-hint"></p>
   <fieldset id="instant-prices" hidden disabled><legend>Approved Charges in USD</legend>
   ${['standard', 'express'].map((k) => `<h3>${status(k)}</h3><div class="pair-fields">${pricingInput(c, k + '_first', 'First Pound ($)', '0.01')}${pricingInput(c, k + '_next', 'Each Additional lb ($)')}</div>`).join('')}
   ${pricingInput(c, 'max_lb', 'Maximum Billable lb for an Instant Price', '1', '150')}
   <p class="field-hint">Heavier packages require review. The same USD schedule applies across all domestic routes.</p>
   <div id="preview-prices" class="weight-explainer" role="status"></div></fieldset>
   <label class="check-line"><input required type="checkbox" name="ack"><span id="confirm-text"></span></label>
   <button class="btn">Save Booking Settings</button>
   <div class="inline-alert" role="alert"></div>
  </form><aside><h2>How a Booking Works</h2><p>Customers can get a tracking number after sign-in. No payment is collected online. Pickup is arranged separately.</p>
   <h3>Address Suggestions</h3><p>The address service runs on the server. Customers can always enter their US address by hand.</p>
   <h3>Billable Weight</h3><p>We use the higher of actual weight and package volume in cubic inches divided by 139. Each exterior side rounds up to a whole inch and billable weight rounds up to a whole pound.</p>
   ${routeList([
     ['billing', 'Shipping Charges'],
     ['request-inbox', 'Customer Requests'],
     ['service-notices', 'Service Notices'],
   ])}
  </aside></div></section>`;
    const f = $('#settings-form'),
      el = (k) => f.elements.namedItem(k),
      field = $('#instant-prices'),
      msg = f.querySelector('[role=alert]');
    const modes = {
      review: 'Review Each Price',
      paused: 'Bookings Paused',
      instant: 'Instant USD Rates',
      legacy: 'Existing Schedule',
    };
    function current() {
      $('#booking-current').textContent =
        'Current setting · ' + modes[c.mode] + (c.revision ? ' · Updated ' + date(c.updated_at) : '');
    }
    function preview() {
      const out = $('#preview-prices'),
        weights = Math.min(7, Number(el('max_lb').value) || 7);
      if (field.disabled) return;
      if (![...field.querySelectorAll('input')].every((input) => input.validity.valid)) {
        out.textContent = 'Complete the rate fields to preview a shipping charge.';
        return;
      }
      out.innerHTML = `<h3>Preview for ${weights} billable lb</h3><dl>${['standard', 'express'].map((k) => `<div><dt>${status(k)}</dt><dd>${money(Number(el(k + '_first').value) + (weights - 1) * Number(el(k + '_next').value), 'USD')}</dd></div>`).join('')}</dl>`;
    }
    function sync() {
      const m = el('mode').value;
      field.disabled = field.hidden = m !== 'instant';
      $('#mode-info').textContent = {
        review: 'Customers can book immediately. Confirm the price from each shipment after reviewing the parcel.',
        instant: 'Set the price for the first pound, then the charge for each additional billable pound.',
        paused:
          'This pauses new customer bookings. Existing shipments, tracking and private trials stay available.',
        legacy: 'Select a new setting to replace the previous schedule.',
      }[m];
      $('#confirm-text').textContent =
        m === 'instant'
          ? 'I approve these prices for new US shipments.'
          : m === 'paused'
            ? 'Pause new bookings for all customers.'
            : 'Accept new requests and confirm the price individually.';
      el('ack').checked = false;
      preview();
    }
    current();
    el('mode').value = c.mode;
    sync();
    el('mode').onchange = sync;
    field.oninput = () => {
      el('ack').checked = false;
      preview();
    };
    f.onsubmit = async (e) => {
      e.preventDefault();
      if (!el('ack').checked) return;
      const data = { ...Object.fromEntries(new FormData(f)), revision: c.revision, confirmed: true };
      delete data.ack;
      if (data.mode === 'legacy') return;
      msg.classList.remove('notice-success');
      msg.textContent = 'Saving…';
      f.querySelectorAll('input,select,button').forEach((input) => (input.disabled = true));
      try {
        c = await rpc('carrier_pricing', { p_action: 'save', p_data: data });
        if (version !== routeVersion) return;
        el('mode').value = c.mode;
        current();
        sync();
        msg.textContent = 'Settings saved. Existing shipments are unchanged.';
        msg.classList.add('notice-success');
      } catch (ex) {
        msg.textContent = ex.message;
      } finally {
        f.querySelectorAll('input,select,button').forEach((input) => (input.disabled = false));
      }
    };
  } catch (e) {
    if (version === routeVersion) {
      shell('Booking Settings', '');
      message(e.message);
    }
  }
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
      'Tracking Options',
      '<div class="menu-links"><a href="#shipments">View My Shipments ›</a>' +
        (isAdmin() ? '<a href="#operations">Carrier Operations ›</a>' : '') +
        '<a href="#watchlist">Watchlist ›</a><a href="#status">Status Guide ›</a><a href="#proof-help">Delivery Photos ›</a></div>',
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
    '"><button class="modal-close" aria-label="Close Dialog">×</button><h2>' +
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
    (name === 'weight'
      ? shippingUnit === 'imperial'
        ? 2204.6226
        : 1000
      : shippingUnit === 'imperial'
        ? 196.85039
        : 500) +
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
      : 'Weigh the sealed parcel and measure its outside edges.') +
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
      ? '<button type="button" class="ship-link" id="measurement-tip" aria-expanded="false" aria-controls="measurement-help">How to Measure Your Package ' +
        glyph('down', 16) +
        '</button><aside id="measurement-help" class="measurement-tip" hidden><button type="button" aria-label="Close Measurement Tips">×</button><h3>What if I Don’t Know My Package Measurements?</h3><p>Weigh your packed parcel using a kitchen or bathroom scale. Measure the longest side, then the width and height. Use accurate measurements so the shipping quote reflects your package.</p></aside><div class="measure-illustration">' +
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
        $('#packaging-panel [name=packaging_mode]:checked')?.focus({ preventScroll: true });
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
    '<form id="shipping-form" novalidate><section class="booking-mode"><p>US domestic service · 50 states and Washington, DC</p><p>Start typing a street and select a matching address, or choose Enter manually. Include the area code for each phone number.</p></section>' +
      shippingAddress('from_', 'Ship From', shipDraft?.sender) +
      shippingAddress('to_', 'Ship To', shipDraft?.recipient) +
      '<section class="ship-panel" id="packaging-panel">' +
      packagingPanel() +
      '</section><div class="ship-actions"><button class="btn">Select a Service ' +
      glyph('arrow', 18) +
      '</button></div></form>',
  );
  bindCountries();
  bindPackaging();
  styleShippingForm();
  showReceiptReminder($('.ship-title'));
  bindAddressSuggestions($('#shipping-form'));
  if (pendingAddress && pendingAddress.owner === session?.user.id) {
    setFormAddress($('#shipping-form'), pendingAddress.prefix, pendingAddress.entry);
  }
  pendingAddress = null;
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
    const addr = (p) => serializeAddress(f, p);
    const factor = shippingUnit === 'imperial' ? 2.54 : 1;
    const measurements = {
      weight: Number((+d.weight * (shippingUnit === 'imperial' ? 0.45359237 : 1)).toFixed(11)),
      length: Number((+d.length * factor).toFixed(8)),
      width: Number((+d.width * factor).toFixed(8)),
      height: Number((+d.height * factor).toFixed(8)),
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
    shipDraft.sender.payment_ack = false;
    quotes = [];
    busy(f, true);
    try {
      const currentDraft = shipDraft;
      const quoted = await getQuotes(currentDraft);
      if (f.isConnected && shipDraft === currentDraft) {
        quotes = quoted;
        if (!quotes.some((q) => q.service_code === selected && q.booking_enabled))
          selected = quotes.find((q) => q.booking_enabled)?.service_code || 'standard';
        service();
      }
    } catch (err) {
      if (!f.isConnected) return;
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
        packagingMode === 'standard' ? 'Standard Packaging' : packageTypes.find((p) => p.id === packageType).name,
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
        if (selected !== b.dataset.service) shipDraft.sender.payment_ack = false;
        selected = b.dataset.service;
        service();
      }),
  );
  $('#shipping-next').disabled =
    !shipDraft.is_test && !quotes.some((q) => q.booking_enabled && q.service_code === selected);
  $('#shipping-next').onclick = additionalShipping;
}
function additionalShipping() {
  shippingShell(
    'Additional Details',
    2,
    '<form id="additional-form"><section class="ship-panel"><h2>Shipment Reference</h2>' +
      shipFloat('reference', 'Reference / Order Number', shipDraft.sender.reference || '') +
      '<p class="muted">Use this reference to find your own shipment after signing in.</p><h2 style="margin-top:30px">Delivery Instructions</h2><label>Instructions for the Carrier (optional)<textarea class="delivery-note" name="instructions" maxlength="500">' +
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
  memberEntry();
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
  button.removeAttribute('aria-haspopup');
  button.setAttribute('aria-controls', 'account-popover');
  updateSiteLinks();
  refreshAccountMenu(user);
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
  app.innerHTML = accountScreen(page, body);
  bindPasswordFeedback();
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
  return location.origin + '/';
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
        authInput('email', 'Email Address', 'email', 'email') +
        authInput('password', 'Password', 'password', 'current-password') +
        '<div class="auth-options"><label class="remember"><input name="remember" type="checkbox">Remember Me</label><a href="#forgot-password">Forgot Password?</a></div><p class="field-hint">Use Remember Me only on your own device.</p><button class="btn auth-submit" type="submit">Sign In</button>' +
        authMessageSlot() +
        '<p class="auth-alternative">New to Fulfillment? <a href="#register">Create an Account</a></p><a class="auth-resend-link" href="#check-email">Resend Confirmation Email</a></form>',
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
        authInput('full_name', 'Full Name', 'text', 'name') +
        authInput('email', 'Email Address', 'email', 'email') +
        authInput(
          'password',
          'Password',
          'password',
          'new-password',
          'Use at least 10 characters. A longer, unique password is best.',
        ) +
        authInput('confirm', 'Confirm Password', 'password', 'new-password') +
        '<p class="auth-privacy">Read how we use your information in our <a href="#privacy">Privacy Notice</a>.</p><button class="btn auth-submit" type="submit">Create Account</button>' +
        authMessageSlot() +
        '<p class="auth-alternative">Already Registered? <a href="#sign-in">Sign In</a></p></form>',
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
          form.querySelector('.auth-alternative').innerHTML = '<a href="#account">Continue to Your Account ›</a>';
        } else {
          markAuthCooldown('fulfillment.confirmCooldown');
          authFeedback(
            form,
            'Check your email to complete registration. If this address already has an account, sign in or reset your password.',
            'success',
          );
          form.querySelector('.auth-alternative').innerHTML =
            '<a href="#check-email">Check Email and Resend Options ›</a>';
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
        authInput('email', 'Email Address', 'email', 'email') +
        '<button class="btn auth-submit" type="submit">' +
        label +
        '</button>' +
        authMessageSlot() +
        '<div class="auth-email-help"><h2>Haven’t Received an Email?</h2><p>Check your spam folder and confirm the email address above. You can request another email after the waiting period. Use the newest link.</p></div><p class="auth-alternative"><a href="#sign-in">Back to Sign In</a></p></form>',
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
        authInput('password', 'New Password', 'password', 'new-password', 'Use at least 10 characters.') +
        authInput('confirm', 'Confirm New Password', 'password', 'new-password') +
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
          form.querySelector('.password-status')?.replaceChildren();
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
    field('address2', 'Apartment, Suite, Unit (optional)') +
    '</div>' +
    field('city', 'City', 'text', true) +
    '<label class="ship-state"><span>State*</span><select name="' +
    prefix +
    'region" required aria-label="' +
    title +
    ' state"><option value="">Select State</option>' +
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
        '>Residential Address</label>'
      : '') +
    '</div></section>'
  );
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
      '</p><p>Billable weight · ' +
      Number(q.billable_weight_lb) +
      ' lb</p><p>Reference: ' +
      esc(shipDraft.sender.reference || 'None') +
      '</p><p>' +
      shipmentCharge({ is_test: shipDraft.is_test, price: q.amount, currency: q.currency }) +
      '</p>' +
      (shipDraft.is_test
        ? '<p>This creates a test record only. Do not use the label to ship a real parcel.</p>'
        : !q.booking_enabled
          ? '<div class="notice">New bookings are currently paused. Contact us before sending this parcel.</div>'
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
  $('#confirm').onclick = (e) => submitBooking(e.currentTarget, q);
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
  if (at < 0)
    return (
      '<div class="progress-hold">' +
      glyph('stop', 20) +
      '<span>' +
      esc(status(current)) +
      ' · Check the latest event in the shipment history.</span></div>'
    );
  return (
    '<ol class="admin-steps" aria-label="Delivery Progress">' +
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
        '</p><dl class="ops-position"><div><dt>Current Location</dt><dd>' +
        esc(s.history.at(-1)?.location || cityLabel(s.sender)) +
        '</dd></div><div><dt>Last Update</dt><dd>' +
        esc(date(s.history.at(-1)?.occurred_at || s.created_at)) +
        '</dd></div></dl><p class="field-hint">US Eastern Time (EST / EDT)</p>' +
        workflowSteps(s.status) +
        (terminal
          ? '<h3>Delivery Workflow Complete</h3><p>' +
            (demo
              ? 'Demonstration completed. The real shipment is unchanged.'
              : 'The recorded shipment history is available to the customer.') +
            '</p>'
          : '<h3>Next Step: ' +
            esc(status(next)) +
            '</h3><form id="scan-form"><div class="fields"><label>Update Status<select name="status" required>' +
            options.map((o) => '<option value="' + o + '">' + esc(status(o)) + '</option>').join('') +
            '</select></label><label>Actual Facility / City and State<input name="location" maxlength="120" minlength="2" required placeholder="e.g. Georgetown, IN"></label></div><label class="ship-check"><input type="checkbox" name="time_now" checked>Record the Current Time (US Eastern)</label><label id="scan-time-wrap" hidden>Event time — US Eastern (EST / EDT)<input type="datetime-local" name="occurred_at" value="' +
            easternInput() +
            '"></label><label>Customer-Visible Update<textarea name="note" minlength="3" maxlength="500" rows="3" required placeholder="Describe what actually happened. Do not include personal contact details."></textarea></label><div id="delivery-method-wrap" hidden><label>How Was It Delivered?<select name="delivery_method"><option value="">Select Delivery Method</option>' +
            ['Handed to recipient', 'Left in a safe place', 'Reception or mailroom', 'Collected at facility']
              .map((x) => '<option>' + x + '</option>')
              .join('') +
            '</select></label><label>Delivery photo — optional<input type="file" name="photo" accept="image/jpeg,image/png,image/webp"></label><p class="field-hint">You can complete delivery without a photo, or add one later.</p><div id="selected-proof" class="selected-proof" hidden><img alt="Selected delivery photo preview"><button type="button" class="plain" id="remove-proof">Remove Photo</button></div><p class="field-hint">JPG, PNG or WebP · Maximum 5 MB · Visible only to the admin and shipment owner.</p></div><label class="ship-check"><input name="accurate" type="checkbox" required>' +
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
              ? '<form id="proof-upload"><label>Add a Delivery Photo<input type="file" name="photo" required accept="image/jpeg,image/png,image/webp"></label><p>Maximum 5 MB. Visible only to the admin and shipment owner.</p><button class="btn">Upload Photo</button><div class="auth-feedback" hidden role="status"></div></form>'
              : '') +
            '</section>'
          : '') +
        (!demo
          ? '<p><a href="#admin-demo/' +
            id +
            '">Practice this workflow privately (does not change this shipment)</a></p>'
          : '<button class="btn outline" id="demo-reset">Restart Demonstration</button>'),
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
        button.textContent = eventSaved ? 'Retry Photo Attachment' : originalLabel;
        f.removeAttribute('aria-busy');
        if (eventSaved)
          Array.from(f.elements).forEach((el) => {
            if (el !== button) el.disabled = true;
          });
      }
    };
  } catch (e) {
    shell('Admin Dashboard', '<a href="#operations">Back to Shipments</a>');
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
        '" rel="noopener noreferrer" target="_blank">Open Order on eBay <span aria-hidden="true">↗</span></a>'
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
 .ew :focus-visible{outline:3px solid var(--blue);outline-offset:3px}
 .ew .ew-board{background:white;border-top:4px solid var(--blue);margin-bottom:20px}
 .ew .ew-path{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:18px 0 24px;padding:15px 0;background:#f5f8fa;border-radius:6px}
 .ew .ew-path>div{padding:0 18px}.ew .ew-path>div+div{border-left:1px solid var(--line)}
 .ew .ew-path dt{font-size:13px;color:#49586a;font-weight:600}.ew .ew-path dd{margin:3px 0 0;font-size:16px;font-weight:650}
 .ew .ew-path dd small{display:block;font-size:13px;font-weight:400;color:#49586a;margin-top:3px}
 @media(max-width:850px){.ew .ew-path{grid-template-columns:1fr;gap:10px;padding:12px 14px}.ew .ew-path>div{padding:0}.ew .ew-path>div+div{border-left:0;border-top:1px solid var(--line);padding-top:10px}}
 .ew .ew-board>section,.ew .ew-board>details{padding:22px 28px;border-bottom:1px solid var(--line)}
 .ew .ew-row{display:grid;grid-template-columns:minmax(145px,1fr) minmax(190px,1.3fr) minmax(115px,.8fr) minmax(150px,1fr);gap:6px 16px;text-align:left;width:100%;align-items:center;font-size:15px;padding:13px 14px;background:#fff;color:inherit;border-bottom:1px solid var(--line)}
 .ew .ew-row[aria-pressed=true]{box-shadow:inset 4px 0 var(--gold);background:#f4f7f9}
 .ew .ew-row strong{color:var(--blue)}.ew .ew-head{background:#f7f7f6;color:#595754;font-weight:500;font-size:14px;margin-top:16px}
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
 <section><div class="ew-line"><h2>Order References</h2><span id="ew-sync" class="ew-small" role="status">Loading shipments…</span></div>
 <p class="ew-small">Enter the eBay order number as the shipment reference to list a parcel here.</p>
 <div id="ew-list"></div><div class="ew-links" id="ew-pages" hidden><button class="ew-link" id="ew-prev">Previous</button><button class="ew-link" id="ew-next">Next</button></div></section>
 <section id="ew-details" hidden><div id="ew-summary"></div><p role="status" class="ew-small ew-gap" id="ew-progress"></p></section>
 <details id="ew-find"><summary>Look Up Another Shipment</summary>
 <form id="ebay-form"><div class="ew-fields">
 <label>Fulfillment Tracking Number<input name="tracking" required pattern="[Ff][0-9A-Fa-f]{20}" maxlength="21" autocomplete="off"></label>
 <label>eBay order number<input name="order" required pattern="[0-9]{2}-[0-9]{5}-[0-9]{5}" placeholder="00-00000-00000" autocomplete="off"></label>
 </div><div class="ew-links"><button class="btn" id="ebay-audit" type="submit">View Shipment</button><button type="button" class="ew-link" hidden id="ebay-preview">Preview Seller Upload</button></div><div id="ebay-result" role="status"></div></form></details>
 <details><summary>Connection Details</summary><p class="ew-gap" id="ebay-ready" role="status">Checking…</p><p class="ew-small">Fulfillment refreshes while this page is open. The eBay section shows a dated Seller Hub check. To see the latest scans, open the order and choose Track package.</p>
 <div class="ew-links"><button class="ew-link" id="ebay-refresh" type="button">Check Connection</button><button class="ew-link" id="ew-carriers" type="button">Check eBay US Carrier List</button></div>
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
        (r.sellerCredentialsConfigured
          ? 'Seller credentials are configured. '
          : 'No seller account connected to this server. ') +
        (r.deliveryEventIntegration === 'not_connected'
          ? 'This integration has no carrier feed configured.'
          : 'Verify the carrier feed separately.');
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
  function carrierEvidence(a) {
    // The application can compare the public API, but it cannot infer third-party receipt.
    const p = a.publication,
      v = a.lastEbayObservation;
    const published =
      p?.state === 'published' &&
      Number.isInteger(p.expectedEvents) &&
      p.expectedEvents > 0 &&
      p.expectedEvents === p.verifiedEvents;
    const api = published
      ? p.verifiedEvents + ' of ' + p.expectedEvents + ' events match'
      : p?.state === 'different'
        ? 'Records differ'
        : p?.state === 'excluded'
          ? 'Trial excluded'
          : 'Unverified';
    const dated =
      !!v?.observed_at &&
      Number.isFinite(Date.parse(v.observed_at)) &&
      Date.parse(v.observed_at) <= Date.parse(a.checkedAt);
    const scan = !dated
      ? 'Unverified'
      : v.has_updates === true
        ? 'Updates visible'
        : v.has_updates === false
          ? 'No updates visible'
          : 'Unverified';
    const partner = a.providerReceipt != null ? 'Review receipt' : 'Unverified';
    const note =
      a.providerReceipt != null
        ? 'Check the provider reference for this package.'
        : a.eventConnection === 'not_connected'
          ? 'No carrier feed is set up here.'
          : 'No receipt is available for these events.';
    const item = (label, state, detail) =>
      '<div><dt>' + esc(label) + '</dt><dd>' + esc(state) + '<small>' + esc(detail) + '</small></dd></div>';
    return (
      '<dl class="ew-path" aria-label="Tracking evidence">' +
      item(
        'Fulfillment API',
        api,
        published
          ? 'Compared with saved shipment events.'
          : p?.state === 'excluded'
            ? 'Private trial data stays off the public API.'
            : 'Refresh Fulfillment to check again.',
      ) +
      item('Partner Receipt', partner, note) +
      item(
        'eBay Tracking History',
        scan,
        dated ? 'Checked ' + et(v.observed_at) : 'Open Track package on eBay to check.',
      ) +
      '</dl>'
    );
  }
  function render(a, parcel) {
    const v = a.lastEbayObservation,
      p = a.publication,
      id = parcel.order_id;
    const gap = a.pickupToDeliverySeconds;
    const scanItems = [
      ['Shipped to Buyer', v?.shipped_step],
      ['Out for Delivery', v?.out_for_delivery_step],
      ['Delivery', v?.delivery_step],
    ];
    const signature = JSON.stringify([
      parcel.tracking_number,
      id,
      v,
      p,
      a.timeline,
      a.submission,
      a.localStatus,
      a.review,
      a.eventConnection,
      a.providerReceipt != null,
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
        carrierEvidence(a) +
        '<div class="ew-columns"><section><h3>Fulfillment</h3><p class="ew-state">' +
        esc(status(a.localStatus)) +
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
        '">View Driver Activity</a><a href="#track/' +
        esc(a.trackingNumber) +
        '">Public Tracking</a></div></section>' +
        '<section><h3>Last eBay Check</h3><p class="ew-state">' +
        esc(v?.package_heading || 'Unverified') +
        '</p>' +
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
        '><summary>Deadlines and Event Times</summary><div class="ew-columns"><section><h3>Handling and Delivery</h3>' +
        '<p>Carrier handoff by ' +
        esc(day(v?.handoff_by)) +
        '</p><p>Ship by ' +
        esc(day(v?.ship_by)) +
        '</p><p>Buyer estimate · ' +
        range(v?.estimate_start, v?.estimate_end) +
        '</p>' +
        '<p class="ew-small ew-gap">Exact tracking upload time and acceptance scan timing remain unverified. Review the seller performance report for any defects.</p></section>' +
        '<section><h3>Data Entry Times</h3>' +
        a.timeline
          .map((e) => '<p class="ew-small">' + esc(status(e.status)) + ' · ' + esc(et(e.recordedAt)) + '</p>')
          .join('') +
        '<p class="ew-small ew-gap">All times use US Eastern time. These are the times Fulfillment saved each update.</p></section></div></details>';
    }
    progress.textContent =
      'Fulfillment refreshed at ' +
      et(a.checkedAt, true) +
      '. The eBay result comes from the dated Seller Hub check.';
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
          : '<div class="ew-row ew-head" aria-hidden="true"><span>Order</span><span>Tracking Number</span><span>Fulfillment</span><span>Last eBay Check</span></div>' +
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
        '<h3 class="ew-gap">Review Tracking</h3><p>Order ' +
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
        send.textContent = 'Confirm and Send Tracking';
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
  const [page, arg] = requestedPage();
  setPageInformation(page, arg);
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
        if (arg === 'own') {
          packagingMode = 'standard';
          unpackaged = false;
        }
        if (['standard', 'express'].includes(arg)) selected = arg;
        if (arg && packageTypes.some((p) => p.id === arg)) {
          packagingMode = 'branded';
          packageType = arg;
          unpackaged = false;
        }
        ship();
        break;
      case 'resume':
        if (session && shipDraft?.sender && quotes.length) {
          if (shipDraft.sender.payment_ack) review();
          else paymentShipping();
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
      case 'requests':
        await requestsPage(version, false, arg);
        break;
      case 'request-inbox':
        await requestsPage(version, true, arg);
        break;
      case 'address-book':
        await addressBookPage(version);
        break;
      case 'service-notices':
        await noticesPage(version);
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
    shell('Something Went Wrong', '<a class="btn" href="#home">Back to Home</a>');
    message(e.message);
  } finally {
    if (version === routeVersion && Object.hasOwn(publicPages, page) && !arg) {
      publicLinks(app);
      publicLinks(document.querySelector('.foot'));
    }
  }
}

const contentPages = {
  status: {
    title: 'Tracking Status Explained',
    intro:
      'Read the newest event first. Times are shown in US Eastern Time, including the applicable daylight saving adjustment.',
    sections: [
      [
        'Label Created',
        'The sender has a tracking number. Check for a pickup event before assuming that the package has left the sender.',
      ],
      [
        'Picked Up',
        'A driver has recorded collection. Compare the location with the pickup city and state on your booking.',
      ],
      [
        'In Transit',
        'The package is moving between stops. Each update reflects a recorded event. There may be a gap between updates on longer routes.',
      ],
      [
        'Out for Delivery',
        'A driver has the parcel for the final leg. Make sure the entrance is accessible and the name or unit is easy to find.',
      ],
      [
        'Delivered',
        'Check the handoff time, delivery method and any photo that the sender or carrier has shared. If the package is missing, ask the people at your delivery address and then contact us.',
      ],
      [
        'Exception, returned or cancelled',
        'An exception needs attention. Read the event note before requesting help. A return sends the package back. A cancellation closes an unused label.',
      ],
    ],
    related: ['track', 'proof-help', 'where-package', 'claims'],
    action: 'track',
    cta: 'Track a Package',
  },
  'where-package': {
    title: 'Where Is My Package?',
    intro: 'Enter the number from your label or the sender’s message to see the last recorded location.',
    sections: [
      [
        'Look for the Latest Event',
        'Check the city, state, date and time in the shipment history. This is a record of stops, not continuous GPS.',
      ],
      [
        'Only a Label Is Showing',
        'Ask the sender whether a driver collected the box. A label can be printed before a pickup is requested.',
      ],
      [
        'No Recent Updates',
        'Check for a delivery exception. If an agreed arrival window has passed, include the last event and your tracking number in a support request.',
      ],
      [
        'It Says Delivered',
        'Check your doorstep, mailroom and anyone who could have accepted the package. Review any available delivery photo and report a missing item promptly.',
      ],
    ],
    related: ['tracking-support', 'status', 'delivery-notice', 'claims'],
    action: 'track',
    cta: 'Track a Package',
    topic: 'missing',
  },
  'proof-help': {
    title: 'How to View Delivery Photos',
    intro:
      'A driver can include a photo when recording delivery. Look for the delivery confirmation in your tracking result.',
    sections: [
      [
        'Find the Handoff',
        'Open the delivered package and check the delivery time, location and handoff method. Select View delivery proof when an image is available.',
      ],
      [
        'Who Can See the Photo?',
        'Anyone with the tracking number can view a shared image. A private image is available to the signed-in sender and authorized carrier staff.',
      ],
      [
        'When No Photo Appears',
        'A photo is optional. Some handoffs only have a time and delivery method. Contact us if the image or delivery details appear to belong to another package.',
      ],
    ],
    related: ['track', 'status', 'claims', 'privacy'],
    action: 'track',
    cta: 'Find Delivery Proof',
    topic: 'missing',
  },
  'delivery-notice': {
    title: 'Missed a Delivery?',
    intro: 'Use your most recent event to find the reason and ask the carrier about a new attempt.',
    sections: [
      [
        'Read the Attempted Delivery Note',
        'Look for access instructions, an address issue or a request for someone to receive the parcel.',
      ],
      [
        'Request a New Attempt',
        'Include the tracking number, a preferred day and any building hours. Avoid posting gate codes or other private credentials.',
      ],
      [
        'Wait for a Reply',
        'Keep the original tracking number. Check Service requests for confirmation before planning around the new date.',
      ],
    ],
    related: ['track', 'delivery-change', 'requests'],
    action: 'requests/redelivery',
    cta: 'Request Redelivery',
    topic: 'redelivery',
  },
  'delivery-change': {
    title: 'Change a Delivery',
    intro:
      'Tell us what needs to change. The team checks the shipment and verifies the request before making any change.',
    sections: [
      [
        'Before Collection',
        'The sender can open My shipments and cancel an unused label. If you create a replacement, use the new barcode and discard the cancelled label.',
      ],
      [
        'After Pickup',
        'Request help with the tracking number, the detail that is wrong and the best time to reach you. We may need to check with the sender.',
      ],
      [
        'Follow the Decision',
        'Look in Service requests for the reply. Keep using the original address and timing until a change is confirmed.',
      ],
    ],
    related: ['shipments', 'cancel-shipment', 'delivery-notice', 'requests'],
    action: 'requests/change',
    cta: 'Request a Change',
    topic: 'change',
  },
  pickup: {
    title: 'Request a Pickup',
    intro: 'Have your shipment number ready. Choose a day and pickup window at the sender address on the label.',
    sections: [
      [
        'Create a Label',
        'Enter the actual collection address when you create the shipment. A label alone does not schedule a driver.',
      ],
      [
        'Choose a Time',
        'Use the sender account to select an eligible label and enter a preferred day and window in local pickup time. Add business hours and a safe meeting point.',
      ],
      [
        'Check for Confirmation',
        'The team checks the route and shipping charge, then replies in Service requests. Keep the sealed, labeled parcel ready for the confirmed time.',
      ],
      [
        'At Handoff',
        'Give the correct package to the driver. Open tracking to see the pickup once it has been recorded.',
      ],
    ],
    related: ['ship', 'shipments', 'requests', 'labels', 'coverage'],
    action: 'requests/pickup',
    cta: 'Choose a Pickup Time',
    topic: 'pickup',
    photo: 'sealing',
  },
  labels: {
    title: 'Create and Print a Shipping Label',
    intro: 'Each package needs its own active label and a readable tracking number.',
    sections: [
      [
        'Generate the Label',
        'Complete Create a shipment and review the two addresses. Once you confirm, open Shipment details to find your tracking number.',
      ],
      [
        'Print or Save a PDF',
        'Open My shipments, select Print label and use the print preview. Make sure the full address and both codes fit on the page. You can save a PDF from the print dialog.',
      ],
      [
        'Secure the Label',
        'Remove old labels. Attach the new one to a flat surface clear of seams and edges. Avoid glare across the barcode.',
      ],
      [
        'Need Another Copy?',
        'Reprint the same active label from your account. Never reuse one number on two different parcels.',
      ],
    ],
    related: ['ship', 'shipments', 'pickup', 'cancel-shipment'],
    action: 'shipments',
    cta: 'Find a Label',
    topic: null,
    photo: 'sealing',
  },
  measurements: {
    title: 'Package Size and Weight',
    intro: 'Weigh the sealed parcel. Measure the outside edges in inches, including any parts that stick out.',
    sections: [
      [
        'Start with the Longest Side',
        'Record length first, then width and height. For a round tube, measure the widest cross section twice. Use the outer box for an irregular object.',
      ],
      [
        'Weigh Everything Together',
        'Include the box, padding, tape and contents. There are 16 ounces in one pound. A 2 lb 8 oz package weighs 2.5 lb.',
      ],
      [
        'Check Dimensional Weight',
        'Larger boxes can take up more space than their scale weight suggests. Our calculator explains the volume, weight and rounding used for the estimate.',
      ],
      [
        'If Your Box Changes',
        'Recalculate after repacking. The carrier confirms the charge using the package actually presented for pickup.',
      ],
    ],
    related: ['quote', 'packaging', 'packing', 'billing'],
    action: 'quote',
    cta: 'Calculate a Rate',
  },
  packing: {
    title: 'Pack a Parcel for Shipping',
    intro: 'Protect the contents, seal the seams and check your final measurements before booking.',
    sections: [
      [
        'Choose a Clean, Rigid Box',
        'Avoid crushed corners and torn cardboard. Remove any old shipping labels and barcodes. Allow space for padding on every side.',
      ],
      [
        'Keep the Contents Still',
        'Wrap pieces separately. Fill empty spaces so nothing shifts when the closed box is gently moved. Use extra protection around corners.',
      ],
      [
        'Seal the Top and Bottom',
        'Apply packing tape along the center seam and both edge seams to form an H on each side. Leave a broad, even spot for the shipping label.',
      ],
      [
        'Run the Final Check',
        'Weigh and measure the closed package and check the recipient’s address. For special-care contents, contact us before you book.',
      ],
    ],
    related: ['packaging', 'measurements', 'restricted', 'labels'],
    action: 'packaging',
    cta: 'Compare Packaging',
    topic: null,
    photo: 'sealing',
  },
  'address-guide': {
    title: 'Write a US Shipping Address',
    intro:
      'Use a street address with a full name, city, state and ZIP code. Put the apartment or suite on its own line.',
    sections: [
      [
        'Address Line 1',
        'Type a building number and street name. Pick the matching result to fill the city, state and ZIP. Similar street names can appear in several states.',
      ],
      [
        'Apartment or Suite',
        'Add the unit number on the second line. Keep gate codes and sensitive information out of the address.',
      ],
      [
        'City, State and ZIP',
        'Check the two-letter state and five-digit ZIP or ZIP+4. You can type all fields manually if a suggestion is missing.',
      ],
      [
        'Contact Information',
        'Use an active US phone number including the area code. Provide the name of a person who can arrange access at a business.',
      ],
    ],
    related: ['address-book', 'ship', 'coverage', 'delivery-change'],
    action: 'ship',
    cta: 'Enter Shipping Details',
  },
  returns: {
    title: 'Start a Return',
    intro: 'Ask the original seller or sender which address to use and who will pay the return charge.',
    sections: [
      [
        'Confirm the Return First',
        'Get the return address, any authorization number and instructions for packaging. Use a return label already provided by the seller if you have one.',
      ],
      [
        'Prepare a New Shipment',
        'For a new return, enter your location as Ship from and the approved return location as Ship to. Use the authorization number as the reference.',
      ],
      [
        'Send and Track',
        'Remove the previous label, add the new one and request collection. Keep the return tracking number until the receiving party confirms receipt.',
      ],
    ],
    related: ['ship', 'labels', 'pickup', 'track'],
    action: 'ship',
    cta: 'Create a Return Shipment',
    topic: 'returns',
    photo: 'order',
  },
  'cancel-shipment': {
    title: 'Cancel a Shipment',
    intro: 'Unused labels can be cancelled by the sender while they are still at Label created.',
    sections: [
      ['Choose the Right Label', 'In My shipments, compare the tracking number and destination with your parcel.'],
      [
        'Confirm Cancellation',
        'Select Cancel shipment and confirm. The unused label is void and the history stays in your account. Remove it from the package.',
      ],
      [
        'Already Collected?',
        'Contact the team with your tracking number. A return or an address change may require approval instead.',
      ],
    ],
    related: ['requests', 'returns', 'delivery-change'],
    action: 'shipments',
    cta: 'Open My Shipments',
    topic: 'change',
  },
  international: {
    title: 'US Domestic Shipping',
    intro:
      'Fulfillment serves domestic routes within the 50 states and Washington, DC. Both addresses must be in the United States.',
    sections: [
      [
        'Check Both Addresses',
        'Use a US state and ZIP code for pickup and delivery. Confirm the route with our team before arranging a handoff.',
      ],
      [
        'Shipping Abroad',
        'We do not accept international parcels, customs shipments or destinations outside the listed service area.',
      ],
    ],
    related: ['coverage', 'address-guide', 'services'],
    action: 'coverage',
    cta: 'Check US Coverage',
  },
  restricted: {
    title: 'Special-Care and Restricted Items',
    intro: 'Check with us before preparing a parcel that could leak, spoil, break or pose a safety risk.',
    sections: [
      [
        'Describe the Item',
        'Tell us what you plan to send and how it is packaged. Include the quantity, size and any storage or temperature requirements.',
      ],
      [
        'Pause Before Booking',
        'Ask for a review for batteries, chemicals, liquids, perishables and other items with special handling needs. Do not hand over a dangerous or prohibited item.',
      ],
      [
        'Get a Decision',
        'Wait for written instructions about acceptance, packaging and route availability. Creating a label does not establish eligibility.',
      ],
    ],
    related: ['packing', 'coverage', 'contact'],
    action: 'requests/contents',
    cta: 'Ask About an Item',
    topic: 'contents',
  },
  claims: {
    title: 'Report a Lost or Damaged Package',
    intro: 'Start with your tracking number and describe what was missing or damaged and when you noticed it.',
    sections: [
      [
        'Compare the Tracking Record',
        'Check the last scan, delivery location and any shared delivery photo. Ask people at the address if they accepted the package.',
      ],
      [
        'Keep the Evidence',
        'Retain the box, label, packing materials and the item. Take clear photos of the damage. Keep your proof of value until the review is complete.',
      ],
      [
        'Open a Request',
        'Describe the issue and include the tracking number. We will use your request thread to ask for any additional documents. A report starts a review and does not guarantee payment.',
      ],
    ],
    related: ['proof-help', 'where-package', 'requests', 'contact'],
    action: 'requests/claim',
    cta: 'Report a Problem',
    topic: 'claim',
  },
  billing: {
    title: 'Shipping Charges and Payment',
    intro:
      'The booking shows your charge status in US dollars. Check it again if the weight, size or route changes.',
    sections: [
      [
        'Before Booking',
        'Use the calculator to compare weight and size. A published postal comparison helps you plan. A pending Fulfillment quote still requires carrier review.',
      ],
      [
        'After Booking',
        'Open Shipment details to see the latest charge. Confirm the amount and pickup arrangements with the team. Creating a label does not debit a card.',
      ],
      [
        'Ask About a Charge',
        'Include the shipment number and the amount in question. Never send card numbers, passwords or bank information in a service request.',
      ],
    ],
    related: ['quote', 'shipments', 'safety', 'requests'],
    action: 'shipments',
    cta: 'View Shipping Charges',
    topic: 'billing',
  },
  'account-help': {
    title: 'Manage Your Account',
    intro: 'Your account brings together shipments, labels, saved addresses, watched packages and requests.',
    sections: [
      [
        'Sign In or Register',
        'Use your email address and confirm it through the link in your inbox. On a shared device, leave Remember me unchecked.',
      ],
      [
        'Recover Your Password',
        'Select Forgot password on the sign-in page and use the most recent link. Check spam and wait for the resend option if no message arrives.',
      ],
      [
        'Update Your Profile',
        'Open Your account to edit your display name or change your password. Existing shipment labels keep their original addresses.',
      ],
    ],
    related: ['sign-in', 'register', 'forgot-password', 'privacy'],
    action: 'account',
    cta: 'Open My Account',
  },
  coverage: {
    title: 'US Service Area',
    intro:
      'Our booking form supports the 50 US states and Washington, DC. Collection and delivery depend on availability for the specific route.',
    sections: [
      [
        'Check Pickup and Delivery',
        'Use the state and ZIP code for each address. Street suggestions can help you fill in the form. Confirm that the suggested address is correct.',
      ],
      [
        'Confirm a Route',
        'Tell us both ZIP codes, the size of the package and your preferred day. Wait for confirmation before promising a delivery date.',
      ],
      [
        'Outside the Service Area',
        'We cannot book international shipments or routes outside the 50 states and Washington, DC.',
      ],
    ],
    related: ['address-guide', 'ship', 'services', 'international'],
    action: 'requests/coverage',
    cta: 'Ask About a Route',
    topic: 'coverage',
  },
  alerts: {
    title: 'Service Alerts',
    intro: 'Check posted service notices and your own tracking history before planning a pickup or delivery.',
    sections: [
      [
        'For a Specific Package',
        'Look at the latest tracking event for an exception, a change of route or delivery instructions.',
      ],
      [
        'For Planned Shipments',
        'If timing is critical, request a route check using both ZIP codes. The team will confirm the pickup window.',
      ],
    ],
    related: ['track', 'coverage', 'requests'],
    action: 'track',
    cta: 'Check a Shipment',
    topic: 'coverage',
  },
  preferences: {
    title: 'Communication Preferences',
    intro: 'Choose what to keep in your account and how to follow a shipment.',
    sections: [
      [
        'Watch a Package',
        'Sign in and select Watch package from a tracking result. To stop watching, open Watchlist and remove the package.',
      ],
      [
        'Manage Recent Tracking',
        'Recent lookups stay in this browser for your account. Use the controls in Recently Tracked to remove a number.',
      ],
      [
        'Read Replies',
        'Open Service requests to see replies from the carrier. Watchlist changes do not sign you up for marketing emails or text messages.',
      ],
    ],
    related: ['account', 'track', 'requests', 'privacy'],
    action: 'watchlist',
    cta: 'Open Watchlist',
  },
};

const pageNames = {
  home: 'Home',
  zip: 'ZIP Code Lookup',
  watchlist: 'Watchlist',
  requests: 'Service Requests',
  'request-inbox': 'Support Inbox',
  'address-book': 'Address Book',
  'service-notices': 'Manage Notices',
  ebay: 'eBay connection',
  'sign-in': 'Sign In',
  register: 'Create an Account',
  'forgot-password': 'Forgot Password',
  track: 'Track a Package',
  ship: 'Create a Shipment',
  quote: 'Calculate a Rate',
  shipments: 'My Shipments',
  support: 'Help and Support Center',
  'tracking-support': 'Tracking Support',
  guide: 'Shipping Guides and Resources',
  'how-to-ship': 'How to Ship a Package',
  services: 'Shipping Services',
  packaging: 'Fulfillment Packaging',
  about: 'About Fulfillment',
  business: 'Business Shipping',
  contact: 'Contact Fulfillment',
  email: 'Message Fulfillment',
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

const commonFaq = [
  [
    'Where Is My Package?',
    'Use your tracking number to see the latest recorded status. ' + linkTo('where-package', 'Find Your Package'),
  ],
  [
    'What Does Label Created Mean?',
    'Shipment details have been saved, but pickup has not yet been recorded. ' + linkTo('status'),
  ],
  [
    'Can I Change My Delivery?',
    'Contact the team with your tracking number and requested change. Changes require carrier confirmation. ' +
      linkTo('delivery-change'),
  ],
  [
    'What Do Fulfillment Tracking Numbers Look Like?',
    'A number begins with F followed by 20 hexadecimal characters (0–9 and A–F). This site tracks Fulfillment packages.',
  ],
  [
    'How Are Shipping Charges Calculated?',
    'Rates use the higher of actual and dimensional weight. A pending quote means the carrier will confirm your charge. ' +
      linkTo('measurements'),
  ],
];

// Retarget from the currently drawn frame when a person reverses a panel.
// Hidden panels are removed from the keyboard sequence before their exit.
const disclosureMotion = new WeakMap();
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
const panelCurve = 'cubic-bezier(0.23, 1, 0.32, 1)';
function smoothDisclosure(panel, opening, done) {
  if (!panel) return;
  const old = disclosureMotion.get(panel);
  if (old?.open === opening) return;
  if (!old && panel.hidden === !opening) {
    done?.();
    return;
  }
  const floats = panel.matches('.primary-panel,.account-popover,#language-options');
  const measure = (collapsed) => {
    if (collapsed)
      return floats ? { opacity: 0 } : { height: '0px', paddingTop: '0px', paddingBottom: '0px', opacity: 0.15 };
    const style = getComputedStyle(panel);
    return floats
      ? { opacity: style.opacity }
      : {
          height: panel.getBoundingClientRect().height + 'px',
          paddingTop: style.paddingTop,
          paddingBottom: style.paddingBottom,
          opacity: style.opacity,
        };
  };
  const start = measure(panel.hidden);
  if (old) {
    old.animation.onfinish = null;
    old.animation.cancel();
  }
  panel.hidden = false;
  panel.inert = !opening;
  panel.toggleAttribute('data-closing', !opening);
  const overflow = old?.overflow ?? panel.style.overflow;
  const finish = () => {
    panel.hidden = !opening;
    panel.inert = !opening;
    panel.style.overflow = overflow;
    panel.removeAttribute('data-closing');
    delete panel.dataset.animating;
    disclosureMotion.delete(panel);
    done?.();
  };
  if (!canMove() || !panel.animate) {
    finish();
    return;
  }
  const end = measure(!opening);
  if (!floats) panel.style.overflow = 'hidden';
  panel.dataset.animating = 'true';
  const animation = panel.animate([start, end], {
    duration: floats ? (opening ? 160 : 120) : opening ? 220 : 170,
    easing: panelCurve,
  });
  disclosureMotion.set(panel, { animation, open: opening, overflow });
  animation.onfinish = () => {
    if (disclosureMotion.get(panel)?.animation === animation) finish();
  };
}
function smoothDetails(details) {
  let body = details.querySelector(':scope > .disclosure-body');
  const summary = details.querySelector(':scope > summary');
  if (!body) {
    body = document.createElement('div');
    body.className = 'disclosure-body';
    const content = document.createElement('div');
    content.className = 'disclosure-content';
    Array.from(details.childNodes)
      .filter((x) => x !== summary)
      .forEach((item) => content.append(item));
    body.append(content);
    body.hidden = !details.open;
    details.append(body);
  }
  const opening = details.dataset.expanded === undefined ? !details.open : details.dataset.expanded !== 'true';
  if (opening) details.open = true;
  details.dataset.expanded = String(opening);
  summary.setAttribute('aria-expanded', String(opening));
  smoothDisclosure(body, opening, () => {
    details.open = opening;
    delete details.dataset.expanded;
  });
}
document.addEventListener('click', (e) => {
  const summary = e.target.closest('summary');
  if (!summary || !summary.parentElement.matches('details') || e.target.closest('button,a,input,select')) return;
  e.preventDefault();
  smoothDetails(summary.parentElement);
});

function retireSiteOverlay(overlay, immediate = false) {
  if (!overlay) return;
  overlay.inert = true;
  overlay.setAttribute('aria-hidden', 'true');
  overlay.removeAttribute('id');
  if (!immediate && canMove()) {
    const panel = overlay.querySelector('.site-drawer');
    if (panel && !panel.matches('.search-drawer'))
      motionEngine.to(panel, { x: 18, ease: 'power3.out', duration: 0.15, overwrite: 'auto' });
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

const navigationGroups = [
  [
    'Quick Tools',
    [['Quick Tools', ['track', 'ship', 'quote', 'pickup', 'zip', 'shipments', 'requests', 'status']]],
  ],
  ['Send', [['Send', ['ship', 'quote', 'pickup', 'how-to-ship', 'address-book', 'returns', 'restricted']]]],
  [
    'Receive',
    [
      [
        'Receive',
        ['track', 'watchlist', 'proof-help', 'where-package', 'delivery-change', 'delivery-notice', 'claims'],
      ],
    ],
  ],
  ['Shop', [['Shop', ['packaging', 'packing', 'measurements', 'labels']]]],
  ['Business', [['Business', ['business', 'services', 'coverage', 'billing', 'about', 'contact']]]],
  ['Help', [['Help', ['support', 'tracking-support', 'account-help', 'alerts', 'requests', 'contact']]]],
];
const menuLabels = {
  status: 'Tracking Guide',
  'tracking-support': 'Tracking Help',
  restricted: 'Restricted Items',
  'delivery-notice': 'Missed a Delivery?',
  'delivery-change': 'Change a Delivery',
  'account-help': 'Account Help',
  'where-package': 'Find a Package',
  packing: 'Packing Tips',
  measurements: 'Size and Weight',
  'proof-help': 'Delivery Photos',
  coverage: 'Service Area',
  labels: 'Print a Label',
  claims: 'Lost or Damaged Packages',
  international: 'Domestic Shipping Only',
  requests: 'Service Requests',
  'address-book': 'Address Book',
  shipments: 'My Shipments',
  alerts: 'Service Alerts',
  business: 'Business Shipping',
  account: 'My Account',
  billing: 'Billing and Charges',
  packaging: 'Packaging Options',
  quote: 'Calculate a Rate',
  ship: 'Create a Shipment',
  pickup: 'Request a Pickup',
  'how-to-ship': 'How to Ship',
  services: 'Shipping Services',
  track: 'Track a Package',
  returns: 'Start a Return',
  contact: 'Contact Us',
  support: 'Help Center',
  about: 'About Fulfillment',
  watchlist: 'Watchlist',
};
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
  document.getElementById('menu-open').setAttribute('aria-label', 'Open Navigation Menu');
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
      ? '<nav class="site-drawer" aria-label="Full Site Navigation">' +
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
              groups.map(([heading, ids]) => ids.map((id) => linkTo(id, menuLabels[id])).join('')).join('') +
              '</div></section>',
          )
          .join('') +
        (session && role === 'admin' ? '<a class="drawer-direct" href="#operations">Manage Tracking</a>' : '') +
        '<a class="drawer-direct" href="#support">Support</a><p class="drawer-locale">United States · English</p></nav>'
      : '<section class="site-drawer search-drawer" aria-label="Website Search"><button class="close-search" aria-label="Close Search">×</button><form><label for="global-search">What Are You Looking For?</label><div class="search-line"><input id="global-search" aria-label="Track a package or search" name="query" required placeholder="Track a package or search" autocomplete="off"><button class="btn">Search ' +
        glyph('search', 17) +
        '</button></div><div class="search-suggestions">' +
        ['track', 'packaging', 'contact', 'delivery-change', 'claims', 'pickup', 'returns', 'account-help']
          .map((id) => linkTo(id))
          .join('') +
        '</div></form></section>';
  polishDrawer(overlay);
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
    document.getElementById('menu-open').setAttribute('aria-label', 'Close Navigation Menu');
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
  .forEach(
    (a) =>
      (a.textContent = menuLabels[a.dataset.pageLabel] || pageNames[a.dataset.pageLabel] || a.dataset.pageLabel),
  );
enrichNavigation();
const primaryGroups = [...document.querySelectorAll('.primary-group')];
// One group owns a delayed hover at a time. A mouseleave timer must never close another group.
const primaryState = new Map();
function closeGroup(g) {
  const state = primaryState.get(g);
  if (!state) return;
  clearTimeout(state.timer);
  state.hover = false;
  state.b.setAttribute('aria-expanded', 'false');
  smoothDisclosure(state.p, false);
}
function closePrimary(except) {
  primaryGroups.forEach((g) => {
    if (g !== except) closeGroup(g);
  });
}
primaryGroups.forEach((g, order) => {
  const b = g.querySelector('button'),
    p = g.querySelector('.primary-panel');
  const item = { b, p, hover: false, timer: 0 };
  primaryState.set(g, item);
  const expanded = () => b.getAttribute('aria-expanded') === 'true';
  const open = (hover = false) => {
    clearTimeout(item.timer);
    closePrimary(g);
    closeAccountMenu();
    closeLanguage();
    closeSitePanel();
    p.style.transformOrigin = b.getBoundingClientRect().left + b.offsetWidth / 2 + 'px top';
    item.hover = hover;
    b.setAttribute('aria-expanded', 'true');
    smoothDisclosure(p, true);
  };
  b.onclick = () => {
    clearTimeout(item.timer);
    if (!expanded() || item.hover) open(false);
    else closeGroup(g);
  };
  g.addEventListener('pointerenter', (e) => {
    if (
      e.pointerType !== 'mouse' ||
      !matchMedia('(hover:hover) and (pointer:fine)').matches ||
      !matchMedia('(min-width:1100px)').matches
    )
      return;
    clearTimeout(item.timer);
    if (!expanded()) item.timer = setTimeout(() => open(true), 160);
  });
  g.addEventListener('pointerleave', () => {
    clearTimeout(item.timer);
    item.timer = setTimeout(() => {
      if ((item.hover && !p.contains(document.activeElement)) || !g.contains(document.activeElement)) closeGroup(g);
    }, 150);
  });
  g.addEventListener('focusout', (e) => {
    if (!g.contains(e.relatedTarget)) closeGroup(g);
  });
  g.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeGroup(g);
      b.focus();
      return;
    }
    if (e.target === b && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      const dir = e.key === 'ArrowLeft' ? -1 : 1;
      const next = primaryGroups[(order + dir + primaryGroups.length) % primaryGroups.length];
      closeGroup(g);
      next.querySelector('button').focus();
      return;
    }
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
      e.preventDefault();
      const links = [...p.querySelectorAll('a')];
      if (!links.length) return;
      const at = links.indexOf(e.target),
        last = links.length - 1;
      open(false);
      const index =
        e.key === 'Home'
          ? 0
          : e.key === 'End'
            ? last
            : e.key === 'ArrowDown'
              ? (at + 1) % links.length
              : at <= 0
                ? last
                : at - 1;
      links[index].focus();
    }
  });
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && [...primaryState.values()].some(({ b }) => b.getAttribute('aria-expanded') === 'true'))
    closePrimary();
});
matchMedia('(min-width:1100px)').addEventListener('change', (e) => {
  closePrimary();
  if (e.matches && openPanel === 'menu') closeSitePanel();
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
let languageCloseTimer,
  languageOpenTimer,
  languageHover = false;
function animateLanguage(open) {
  languageToggle.setAttribute('aria-expanded', String(open));
  smoothDisclosure(languageOptions, open);
}
function closeLanguage() {
  languageHover = false;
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
  if (languageHover) {
    languageHover = false;
    openLanguage();
  } else if (languageToggle.getAttribute('aria-expanded') === 'true') closeLanguage();
  else openLanguage();
};
languagePicker.addEventListener('pointerenter', (e) => {
  if (e.pointerType === 'mouse') {
    clearTimeout(languageCloseTimer);
    if (languageToggle.getAttribute('aria-expanded') !== 'true')
      languageOpenTimer = setTimeout(() => {
        languageHover = true;
        openLanguage();
      }, 120);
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
