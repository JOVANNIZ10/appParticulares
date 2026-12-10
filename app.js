'use strict';

/* ==========================================================================
   Mis clases · Lógica de la aplicación
   HTML, CSS y JavaScript puro. Los datos viven en localStorage.
   ========================================================================== */

const STORAGE_KEY = 'mis-clases-particulares.v1';
const BACKUP_APP_ID = 'mis-clases-particulares';
const BACKUP_VERSION = 1;
const CLOUD_META_KEY = 'mis-clases-particulares.cloud.v1';
const CLOUD_COLLECTION = 'users';
const CLOUD_SCHEMA_VERSION = 1;

const euroFormatter = new Intl.NumberFormat('es-ES', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const decimalFormatter = new Intl.NumberFormat('es-ES', {
  maximumFractionDigits: 2,
});

const monthFormatter = new Intl.DateTimeFormat('es-ES', {
  month: 'long',
  year: 'numeric',
});

const dateTimeFormatter = new Intl.DateTimeFormat('es-ES', {
  dateStyle: 'short',
  timeStyle: 'short',
});

let state = {
  version: 1,
  children: [],
  classes: [],
  payments: [],
};

let view = {
  month: monthKeyFromDate(todayISO()),
  childFilter: 'all',
};

let editingClassId = null;
let classDateDraft = '';
let classDateTouched = false;
let editingChildId = null;
let toastTimer = null;
let deferredInstallPrompt = null;
let confirmResolver = null;
let storageHadError = false;
let els = {};
let authMode = 'signin';
let authBusy = false;
let dialogScrollY = 0;

const cloud = {
  configured: false,
  available: false,
  user: null,
  auth: null,
  db: null,
  docRef: null,
  unsub: null,
  status: 'disabled',
  error: '',
  conflict: null,
  applyingRemote: false,
  saveTimer: null,
  changeSeq: 0,
  sessionToken: 0,
  meta: null,
  ownRevisions: new Set(),
};

/* ==========================================================================
   Utilidades
   ========================================================================== */

function pad2(value) {
  return String(value).padStart(2, '0');
}

function todayISO() {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

function currentMonthKey() {
  return monthKeyFromDate(todayISO());
}

function monthKeyFromDate(dateString) {
  return typeof dateString === 'string' ? dateString.slice(0, 7) : '';
}

function parseDateLocal(dateString) {
  const parts = String(dateString).split('-').map(Number);
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function isValidISODate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = parseDateLocal(value);
  return (
    !Number.isNaN(date.getTime()) &&
    date.getFullYear() === Number(value.slice(0, 4)) &&
    date.getMonth() + 1 === Number(value.slice(5, 7)) &&
    date.getDate() === Number(value.slice(8, 10))
  );
}

function isValidMonthKey(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}$/.test(value);
}

function formatDateES(dateString) {
  if (!isValidISODate(dateString)) return '';
  return `${dateString.slice(8, 10)}/${dateString.slice(5, 7)}/${dateString.slice(0, 4)}`;
}

function shiftMonth(monthKey, delta) {
  const [year, month] = monthKey.split('-').map(Number);
  const date = new Date(year, month - 1 + delta, 1);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
}

function monthLabelES(monthKey) {
  if (!isValidMonthKey(monthKey)) return '';
  const [year, month] = monthKey.split('-').map(Number);
  const label = monthFormatter.format(new Date(year, month - 1, 1));
  return label.charAt(0).toLocaleUpperCase('es') + label.slice(1);
}

function shortMonthLabel(monthKey) {
  if (!isValidMonthKey(monthKey)) return '';
  const [year, month] = monthKey.split('-').map(Number);
  const label = monthFormatter.format(new Date(year, month - 1, 1));
  return `${label.charAt(0).toLocaleUpperCase('es')}${label.slice(1, 3)} ${year}`;
}

function getMonthsWithClasses(classes) {
  const counts = new Map();
  (Array.isArray(classes) ? classes : []).forEach((lesson) => {
    const monthKey = monthKeyFromDate(lesson.date);
    if (!isValidMonthKey(monthKey)) return;
    counts.set(monthKey, (counts.get(monthKey) || 0) + 1);
  });

  return Array.from(counts, ([month, count]) => ({ month, count })).sort((a, b) =>
    b.month.localeCompare(a.month),
  );
}

function formatMoney(cents) {
  const safeCents = Number.isFinite(cents) ? cents : 0;
  return euroFormatter.format(Math.round(safeCents) / 100);
}

function formatMoneyEuros(euros) {
  return euroFormatter.format(Number.isFinite(euros) ? euros : 0);
}

function formatRate(rate) {
  return `${formatMoneyEuros(rate)}/h`;
}

function formatHours(hours) {
  return `${decimalFormatter.format(Number(hours) || 0)} h`;
}

function roundToCents(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function roundHours(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function parseDecimal(value) {
  if (typeof value === 'number') return value;
  const cleaned = String(value ?? '')
    .trim()
    .replace(/\s/g, '')
    .replace(',', '.');
  if (!cleaned) return NaN;
  return Number(cleaned);
}

function parseHoursInput(value) {
  const hours = parseDecimal(value);
  if (!Number.isFinite(hours) || hours <= 0 || hours > 24) return null;
  return roundHours(hours);
}

function parseRateInput(value) {
  const rate = parseDecimal(value);
  if (!Number.isFinite(rate) || rate <= 0 || rate > 10000) return null;
  return roundToCents(rate);
}

function formatDecimalInput(value) {
  return String(value).replace('.', ',');
}

function createId(prefix) {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => {
    const entities = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character];
  });
}

function initials(name) {
  const words = String(name).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  return words
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join('')
    .toLocaleUpperCase('es');
}

function avatarTone(id) {
  const text = String(id);
  let hash = 0;
  for (let index = 0; index < text.length; index += 1) {
    hash = (hash * 31 + text.charCodeAt(index)) % 997;
  }
  return hash % 6;
}

function avatarMarkup(child, extraClass = '') {
  return `<span class="avatar avatar--${avatarTone(child.id)} ${extraClass}" aria-hidden="true">${escapeHtml(initials(child.name))}</span>`;
}

function pluralize(count, singular, plural) {
  return `${count} ${count === 1 ? singular : plural}`;
}

/* ==========================================================================
   Normalización y almacenamiento
   ========================================================================== */

function emptyData() {
  return {
    version: 1,
    children: [],
    classes: [],
    payments: [],
  };
}

function sanitizeState(raw) {
  const clean = emptyData();
  if (!raw || typeof raw !== 'object') return clean;

  const seenChildren = new Set();
  const rawChildren = Array.isArray(raw.children) ? raw.children : [];

  rawChildren.forEach((item) => {
    if (!item || typeof item !== 'object') return;
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 60) : '';
    const rate = parseRateInput(item.hourlyRate);
    if (!name || rate === null) return;

    let id = typeof item.id === 'string' && item.id ? item.id : createId('child');
    if (seenChildren.has(id)) id = createId('child');
    seenChildren.add(id);

    clean.children.push({
      id,
      name,
      hourlyRate: rate,
      createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
    });
  });

  const seenClasses = new Set();
  const rawClasses = Array.isArray(raw.classes) ? raw.classes : [];

  rawClasses.forEach((item) => {
    if (!item || typeof item !== 'object') return;
    const childId = typeof item.childId === 'string' ? item.childId : '';
    if (!seenChildren.has(childId)) return;
    if (!isValidISODate(item.date)) return;

    const hours = parseHoursInput(item.hours);
    const rate = parseDecimal(item.rate);
    if (hours === null || !Number.isFinite(rate) || rate < 0 || rate > 10000) return;

    let id = typeof item.id === 'string' && item.id ? item.id : createId('class');
    if (seenClasses.has(id)) id = createId('class');
    seenClasses.add(id);

    clean.classes.push({
      id,
      childId,
      date: item.date,
      hours,
      rate: roundToCents(rate),
      createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
    });
  });

  const rawPayments = Array.isArray(raw.payments) ? raw.payments : [];
  const seenPayments = new Set();

  rawPayments.forEach((item) => {
    if (!item || typeof item !== 'object') return;
    const childId = typeof item.childId === 'string' ? item.childId : '';
    if (!seenChildren.has(childId) || !isValidMonthKey(item.month)) return;
    const key = `${item.month}|${childId}`;
    if (seenPayments.has(key)) return;
    seenPayments.add(key);
    clean.payments.push({
      childId,
      month: item.month,
      paidAt: typeof item.paidAt === 'string' ? item.paidAt : new Date().toISOString(),
    });
  });

  return clean;
}

function loadState() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyData();
    const parsed = JSON.parse(raw);
    return sanitizeState(parsed);
  } catch (error) {
    console.error('No se pudieron leer los datos guardados:', error);
    storageHadError = true;
    return emptyData();
  }
}

function persistState({ sync = true } = {}) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    if (sync && cloud.available) scheduleCloudSave();
    return true;
  } catch (error) {
    console.error('No se pudieron guardar los datos:', error);
    return false;
  }
}

function buildBackup() {
  return {
    app: BACKUP_APP_ID,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    children: state.children,
    classes: state.classes,
    payments: state.payments,
  };
}

function parseBackup(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new Error('El archivo no tiene el formato esperado.');
  }
  if (!Array.isArray(raw.children) || !Array.isArray(raw.classes)) {
    throw new Error('La copia no contiene las listas de alumnos y clases.');
  }
  if (raw.app !== undefined && raw.app !== BACKUP_APP_ID) {
    throw new Error('Este archivo no es una copia de Mis clases.');
  }
  if (raw.payments !== undefined && !Array.isArray(raw.payments)) {
    throw new Error('La lista de pagos de la copia no es válida.');
  }

  const clean = sanitizeState(raw);

  if (clean.children.length !== raw.children.length) {
    throw new Error('La copia contiene alumnos no válidos.');
  }
  if (clean.classes.length !== raw.classes.length) {
    throw new Error('La copia contiene clases no válidas o asociadas a alumnos inexistentes.');
  }
  if (raw.payments !== undefined && clean.payments.length !== raw.payments.length) {
    throw new Error('La copia contiene pagos no válidos.');
  }

  return clean;
}

/* ==========================================================================
   Sincronización con Firebase
   ========================================================================== */

function emptyCloudMeta() {
  return {
    deviceId: createId('device'),
    ownerUid: '',
    dirty: false,
    lastLocalChangeAt: '',
    lastCloudSyncAt: '',
    lastCloudRevision: '',
  };
}

function loadCloudMeta() {
  try {
    const raw = window.localStorage.getItem(CLOUD_META_KEY);
    if (!raw) return emptyCloudMeta();
    const parsed = JSON.parse(raw);
    const fallback = emptyCloudMeta();
    if (!parsed || typeof parsed !== 'object') return fallback;
    return {
      deviceId:
        typeof parsed.deviceId === 'string' && parsed.deviceId ? parsed.deviceId : fallback.deviceId,
      ownerUid: typeof parsed.ownerUid === 'string' ? parsed.ownerUid : '',
      dirty: parsed.dirty === true,
      lastLocalChangeAt:
        typeof parsed.lastLocalChangeAt === 'string' ? parsed.lastLocalChangeAt : '',
      lastCloudSyncAt: typeof parsed.lastCloudSyncAt === 'string' ? parsed.lastCloudSyncAt : '',
      lastCloudRevision:
        typeof parsed.lastCloudRevision === 'string' ? parsed.lastCloudRevision : '',
    };
  } catch (error) {
    console.error('No se pudo leer el estado de sincronización:', error);
    return emptyCloudMeta();
  }
}

function persistCloudMeta() {
  try {
    window.localStorage.setItem(CLOUD_META_KEY, JSON.stringify(cloud.meta));
    return true;
  } catch (error) {
    console.error('No se pudo guardar el estado de sincronización:', error);
    return false;
  }
}

function isFirebaseConfigured() {
  const config = typeof window !== 'undefined' ? window.FIREBASE_CONFIG : null;
  if (!config) return false;
  return ['apiKey', 'authDomain', 'projectId', 'appId'].every(
    (key) => typeof config[key] === 'string' && config[key].trim() !== '',
  );
}

function hasAnyData(data) {
  return Boolean(
    data && (data.children.length > 0 || data.classes.length > 0 || data.payments.length > 0),
  );
}

function stateFingerprint(data) {
  return JSON.stringify({
    children: data.children,
    classes: data.classes,
    payments: data.payments,
  });
}

function isSameData(a, b) {
  return stateFingerprint(a) === stateFingerprint(b);
}

function rememberOwnRevision(revision) {
  cloud.ownRevisions.add(revision);
  while (cloud.ownRevisions.size > 8) {
    cloud.ownRevisions.delete(cloud.ownRevisions.values().next().value);
  }
}

function formatDateTimeES(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return dateTimeFormatter.format(date);
}

function firebaseErrorMessage(error) {
  const code = error && error.code ? String(error.code) : '';
  const messages = {
    'auth/invalid-email': 'El correo no tiene un formato válido.',
    'auth/missing-password': 'Escribe tu contraseña.',
    'auth/weak-password': 'La contraseña debe tener al menos 6 caracteres.',
    'auth/email-already-in-use': 'Ya existe una cuenta con este correo. Prueba a entrar.',
    'auth/invalid-credential': 'Correo o contraseña incorrectos.',
    'auth/wrong-password': 'Correo o contraseña incorrectos.',
    'auth/user-not-found': 'Correo o contraseña incorrectos.',
    'auth/user-disabled': 'Esta cuenta está desactivada.',
    'auth/too-many-requests': 'Demasiados intentos. Espera unos minutos y vuelve a probar.',
    'auth/network-request-failed': 'No hay conexión. Revisa tu red e inténtalo de nuevo.',
    'auth/operation-not-allowed':
      'El acceso con correo y contraseña no está activado en Firebase Authentication.',
    'auth/unauthorized-domain':
      'Este dominio no está autorizado en Firebase Authentication. Añádelo en Autenticación → Configuración → Dominios autorizados.',
    'permission-denied':
      'No tienes permiso para acceder a estos datos. Revisa las reglas de Firestore.',
    unavailable: 'No se pudo conectar con la nube. Se reintentará automáticamente.',
    'failed-precondition':
      'Firestore no pudo activar el almacenamiento local. Cierra otras pestañas e inténtalo de nuevo.',
  };
  if (messages[code]) return messages[code];
  if (code.startsWith('auth/')) return 'No se pudo completar el acceso. Inténtalo de nuevo.';
  if (code.startsWith('firestore/')) return 'No se pudo sincronizar con la nube. Inténtalo de nuevo.';
  return 'No se pudo conectar con la nube. Inténtalo de nuevo.';
}

function cloudStatusLabel() {
  const labels = {
    disabled: 'Solo local',
    'signed-out': 'Sin sesión',
    connecting: 'Conectando',
    saving: 'Guardando',
    synced: 'Sincronizado',
    offline: 'Sin conexión',
    error: 'Error',
    conflict: 'Conflicto',
  };
  return labels[cloud.status] || 'Sin sesión';
}

function cloudStatusDescription() {
  switch (cloud.status) {
    case 'connecting':
      return 'Conectando con la nube…';
    case 'saving':
      return 'Guardando los últimos cambios…';
    case 'synced':
      return 'Tus datos están guardados en la nube.';
    case 'offline':
      return 'Sin conexión. Los cambios se guardarán cuando vuelvas a estar en línea.';
    case 'error':
      return cloud.error || 'No se pudo sincronizar. Inténtalo de nuevo.';
    case 'conflict':
      return 'Hay datos distintos en la nube y en este dispositivo.';
    default:
      return '';
  }
}

function setCloudStatus(status) {
  cloud.status = status;
  updateCloudUi();
}

async function initializeCloud() {
  cloud.meta = loadCloudMeta();
  cloud.configured = isFirebaseConfigured();

  if (!cloud.configured) {
    cloud.status = 'disabled';
    updateCloudUi();
    return;
  }

  if (typeof firebase === 'undefined' || typeof firebase.initializeApp !== 'function') {
    cloud.status = 'error';
    cloud.error = 'No se pudo cargar el SDK de Firebase.';
    updateCloudUi();
    return;
  }

  try {
    const app =
      firebase.apps && firebase.apps.length
        ? firebase.app()
        : firebase.initializeApp(window.FIREBASE_CONFIG);

    cloud.auth = firebase.auth(app);
    cloud.db = firebase.firestore(app);
    cloud.available = true;

    if (window.FIREBASE_EMULATOR) {
      cloud.auth.useEmulator('http://127.0.0.1:9099');
      cloud.db.useEmulator('127.0.0.1', 8080);
    }

    if (typeof cloud.db.enablePersistence === 'function') {
      try {
        await cloud.db.enablePersistence({ synchronizeTabs: true });
      } catch (error) {
        if (!error || error.code !== 'failed-precondition') {
          console.warn('La persistencia offline de Firestore no está disponible:', error);
        }
      }
    }

    cloud.auth.onAuthStateChanged(handleAuthStateChanged);
  } catch (error) {
    console.error('No se pudo inicializar Firebase:', error);
    cloud.available = false;
    cloud.status = 'error';
    cloud.error = firebaseErrorMessage(error);
    updateCloudUi();
  }
}

async function handleAuthStateChanged(user) {
  cloud.sessionToken += 1;
  const token = cloud.sessionToken;

  cloud.user = user || null;
  cloud.conflict = null;
  cloud.error = '';
  cloud.ownRevisions.clear();

  if (cloud.unsub) {
    cloud.unsub();
    cloud.unsub = null;
  }
  cloud.docRef = null;
  window.clearTimeout(cloud.saveTimer);
  cloud.saveTimer = null;

  if (!user) {
    cloud.status = 'signed-out';
    updateCloudUi();
    return;
  }

  cloud.status = 'connecting';
  updateCloudUi();
  await startCloudSession(user, token);
}

async function startCloudSession(user, token) {
  try {
    cloud.docRef = cloud.db.collection(CLOUD_COLLECTION).doc(user.uid);
    const snapshot = await cloud.docRef.get();
    if (token !== cloud.sessionToken) return;

    const raw = snapshot.exists ? snapshot.data() : null;
    if (raw && Number(raw.schema) > CLOUD_SCHEMA_VERSION) {
      throw new Error(
        'La nube contiene datos de una versión más reciente de la app. Actualiza la aplicación.',
      );
    }

    const remote = raw ? sanitizeState(raw) : emptyData();
    const revision = raw && typeof raw.clientUpdatedAt === 'string' ? raw.clientUpdatedAt : '';
    const remoteHasData = hasAnyData(remote);
    const localHasData = hasAnyData(state);
    const fromCache = Boolean(snapshot.metadata && snapshot.metadata.fromCache);

    if (fromCache && cloud.meta.dirty) {
      // Sin conexión con el servidor: conservamos los cambios locales y esperamos.
      setCloudStatus(navigator.onLine ? 'connecting' : 'offline');
    } else if (!remoteHasData) {
      uploadLocalData();
    } else if (!localHasData) {
      applyRemoteData(remote, revision, { silent: true, fromCache });
    } else if (cloud.meta.ownerUid === user.uid && !cloud.meta.dirty) {
      if (revision && revision === cloud.meta.lastCloudRevision) {
        markCloudSynced(revision, { fromCache });
      } else {
        applyRemoteData(remote, revision, { silent: true, fromCache });
      }
    } else if (
      cloud.meta.ownerUid === user.uid &&
      cloud.meta.dirty &&
      isSameData(remote, state)
    ) {
      if (fromCache) {
        setCloudStatus(navigator.onLine ? 'connecting' : 'offline');
      } else {
        markCloudSynced(revision);
      }
    } else {
      openConflict({
        remote,
        revision,
        reason: cloud.meta.ownerUid === user.uid ? 'pending' : 'link',
      });
    }

    if (token === cloud.sessionToken) attachCloudListener(token);
  } catch (error) {
    if (token !== cloud.sessionToken) return;
    console.error('No se pudo iniciar la sesión en la nube:', error);
    cloud.status = navigator.onLine ? 'error' : 'offline';
    cloud.error =
      error && error.message && !error.code ? error.message : firebaseErrorMessage(error);
    updateCloudUi();
  }
}

function attachCloudListener(token) {
  if (!cloud.docRef) return;
  if (cloud.unsub) cloud.unsub();

  cloud.unsub = cloud.docRef.onSnapshot(
    { includeMetadataChanges: true },
    (snapshot) => {
      if (token !== cloud.sessionToken) return;
      handleCloudSnapshot(snapshot);
    },
    (error) => {
      if (token !== cloud.sessionToken) return;
      console.error('Error al escuchar los cambios de la nube:', error);
      cloud.status = navigator.onLine ? 'error' : 'offline';
      cloud.error = firebaseErrorMessage(error);
      updateCloudUi();
    },
  );
}

function handleCloudSnapshot(snapshot) {
  if (cloud.applyingRemote || cloud.conflict) return;

  if (!snapshot.exists) {
    if (cloud.meta && cloud.meta.dirty) uploadLocalData();
    return;
  }

  const raw = snapshot.data();
  const remote = sanitizeState(raw);
  const revision = typeof raw.clientUpdatedAt === 'string' ? raw.clientUpdatedAt : '';
  const fromCache = Boolean(snapshot.metadata && snapshot.metadata.fromCache);

  if (snapshot.metadata.hasPendingWrites) {
    setCloudStatus(navigator.onLine ? 'saving' : 'offline');
    return;
  }

  if (revision && cloud.ownRevisions.has(revision)) {
    if (isSameData(remote, state)) {
      if (fromCache) {
        setCloudStatus(navigator.onLine ? 'connecting' : 'offline');
      } else {
        markCloudSynced(revision);
      }
    } else {
      // Es una escritura nuestra anterior; hay cambios más recientes en cola.
      setCloudStatus(navigator.onLine ? 'saving' : 'offline');
    }
    return;
  }

  if (fromCache && cloud.meta.dirty) {
    // La caché local puede estar desactualizada: esperamos la confirmación del servidor.
    setCloudStatus(navigator.onLine ? 'connecting' : 'offline');
    return;
  }

  if (isSameData(remote, state)) {
    if (fromCache) {
      setCloudStatus(navigator.onLine ? 'connecting' : 'offline');
    } else {
      markCloudSynced(revision);
    }
    return;
  }

  if (revision && revision === cloud.meta.lastCloudRevision) {
    markCloudSynced(revision, { fromCache });
    return;
  }

  if (cloud.meta.dirty) {
    if (fromCache) {
      setCloudStatus(navigator.onLine ? 'connecting' : 'offline');
      return;
    }
    openConflict({ remote, revision, reason: 'pending' });
    return;
  }

  applyRemoteData(remote, revision, { silent: false, fromCache });
}

function markCloudSynced(revision, { fromCache = false } = {}) {
  if (!cloud.user) return;
  const changed =
    cloud.meta.dirty ||
    (revision && revision !== cloud.meta.lastCloudRevision) ||
    cloud.status === 'saving';

  cloud.meta.dirty = false;
  cloud.meta.ownerUid = cloud.user.uid;
  cloud.meta.lastCloudSyncAt = new Date().toISOString();
  if (revision) cloud.meta.lastCloudRevision = revision;

  if (changed) persistCloudMeta();
  setCloudStatus(fromCache ? (navigator.onLine ? 'connecting' : 'offline') : 'synced');
}

function applyRemoteData(remote, revision, { silent = false, fromCache = false } = {}) {
  if (!cloud.user) return;

  cloud.applyingRemote = true;
  const previousState = state;
  state = sanitizeState(remote);

  if (!persistState({ sync: false })) {
    state = previousState;
    cloud.applyingRemote = false;
    cloud.status = 'error';
    cloud.error = 'No se pudieron guardar los datos de la nube en este dispositivo.';
    updateCloudUi();
    showToast(cloud.error, 'error');
    return;
  }

  cloud.meta.dirty = false;
  cloud.meta.ownerUid = cloud.user.uid;
  cloud.meta.lastCloudSyncAt = new Date().toISOString();
  if (revision) cloud.meta.lastCloudRevision = revision;
  persistCloudMeta();

  if (view.childFilter !== 'all' && !findChild(view.childFilter)) {
    view.childFilter = 'all';
  }

  render();
  renderManageList();
  renderDataSummary();
  cloud.applyingRemote = false;
  setCloudStatus(fromCache ? (navigator.onLine ? 'connecting' : 'offline') : 'synced');

  if (!silent) showToast('Datos actualizados desde la nube.');
}

async function uploadLocalData({ manual = false } = {}) {
  if (!cloud.user || !cloud.docRef || cloud.conflict) return false;

  window.clearTimeout(cloud.saveTimer);
  cloud.saveTimer = null;

  const user = cloud.user;
  const sequence = cloud.changeSeq;
  const revision = `${new Date().toISOString()}#${cloud.meta.deviceId}`;
  const payload = {
    schema: CLOUD_SCHEMA_VERSION,
    children: state.children.map((item) => ({ ...item })),
    classes: state.classes.map((item) => ({ ...item })),
    payments: state.payments.map((item) => ({ ...item })),
    clientUpdatedAt: revision,
    updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    deviceId: cloud.meta.deviceId,
  };

  rememberOwnRevision(revision);
  cloud.meta.dirty = true;
  cloud.meta.ownerUid = user.uid;
  cloud.meta.lastLocalChangeAt = new Date().toISOString();
  persistCloudMeta();
  setCloudStatus(navigator.onLine ? 'saving' : 'offline');

  try {
    await cloud.docRef.set(payload);

    if (sequence === cloud.changeSeq) {
      cloud.meta.dirty = false;
      cloud.meta.lastCloudSyncAt = new Date().toISOString();
      cloud.meta.lastCloudRevision = revision;
      persistCloudMeta();
      setCloudStatus('synced');
    }

    if (manual) showToast('Datos sincronizados con la nube.');
    return true;
  } catch (error) {
    console.error('No se pudo guardar en la nube:', error);
    cloud.error = firebaseErrorMessage(error);
    setCloudStatus(navigator.onLine ? 'error' : 'offline');
    if (manual || (error && error.code === 'permission-denied')) {
      showToast(cloud.error, 'error');
    }
    return false;
  }
}

function scheduleCloudSave() {
  if (!cloud.available || !cloud.meta) return;

  cloud.changeSeq += 1;
  cloud.meta.dirty = true;
  if (cloud.user) cloud.meta.ownerUid = cloud.user.uid;
  cloud.meta.lastLocalChangeAt = new Date().toISOString();
  persistCloudMeta();

  if (!cloud.user || cloud.conflict) return;

  setCloudStatus(navigator.onLine ? 'saving' : 'offline');

  window.clearTimeout(cloud.saveTimer);
  cloud.saveTimer = window.setTimeout(() => {
    cloud.saveTimer = null;
    uploadLocalData();
  }, 700);
}

function openConflict({ remote, revision, reason }) {
  cloud.conflict = {
    remote: sanitizeState(remote),
    revision: revision || '',
    reason: reason || 'pending',
  };
  setCloudStatus('conflict');
  updateCloudUi();

  if (!els.syncConflictDialog) return;

  const pending = cloud.conflict.reason === 'pending';
  els.syncConflictTitle.textContent = 'Datos distintos';
  els.syncConflictMessage.textContent = pending
    ? 'Este dispositivo tiene cambios que aún no se han subido y la nube también ha cambiado. Elige qué datos quieres conservar.'
    : 'Esta cuenta ya tiene datos en la nube y este dispositivo también tiene datos. Elige qué datos quieres usar en ambos sitios.';

  const remoteDate = formatDateTimeES(String(cloud.conflict.revision).split('#')[0]);
  const localDate = formatDateTimeES(cloud.meta.lastLocalChangeAt);
  els.syncConflictMeta.textContent = [
    remoteDate ? `Nube: ${remoteDate}` : '',
    localDate ? `Este dispositivo: ${localDate}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  if (!els.syncConflictDialog.open) els.syncConflictDialog.showModal();
}

async function resolveConflictWithLocal() {
  if (!cloud.conflict) return;

  cloud.conflict = null;
  if (els.syncConflictDialog && els.syncConflictDialog.open) {
    els.syncConflictDialog.close();
  }

  cloud.changeSeq += 1;
  cloud.meta.dirty = true;
  cloud.meta.ownerUid = cloud.user ? cloud.user.uid : cloud.meta.ownerUid;
  persistCloudMeta();

  const uploaded = await uploadLocalData();
  if (uploaded) {
    showToast('Se han subido los datos de este dispositivo.');
  } else {
    updateCloudUi();
  }
}

function resolveConflictWithCloud() {
  if (!cloud.conflict) return;

  const conflict = cloud.conflict;
  cloud.conflict = null;
  if (els.syncConflictDialog && els.syncConflictDialog.open) {
    els.syncConflictDialog.close();
  }

  applyRemoteData(conflict.remote, conflict.revision, { silent: true });
  showToast('Se han usado los datos de la nube.');
}

function retryCloudSession() {
  if (!cloud.user) return;
  cloud.sessionToken += 1;
  const token = cloud.sessionToken;
  if (cloud.unsub) {
    cloud.unsub();
    cloud.unsub = null;
  }
  cloud.status = 'connecting';
  updateCloudUi();
  startCloudSession(cloud.user, token);
}

async function syncNow() {
  if (!cloud.user || !cloud.docRef) return;

  if (cloud.conflict) {
    openConflict(cloud.conflict);
    return;
  }

  if (cloud.meta.dirty) {
    await uploadLocalData({ manual: true });
    return;
  }

  setCloudStatus('connecting');

  try {
    const snapshot = await cloud.docRef.get({ source: 'server' });
    if (!snapshot.exists) {
      await uploadLocalData({ manual: true });
      return;
    }

    const remote = sanitizeState(snapshot.data());
    const revision = snapshot.data().clientUpdatedAt || '';

    if (isSameData(remote, state)) {
      markCloudSynced(revision);
      showToast('Todo está sincronizado.');
    } else {
      applyRemoteData(remote, revision, { silent: true });
      showToast('Datos actualizados desde la nube.');
    }
  } catch (error) {
    console.error('No se pudo sincronizar:', error);
    cloud.error = firebaseErrorMessage(error);
    setCloudStatus(navigator.onLine ? 'error' : 'offline');
    showToast(cloud.error, 'error');
  }
}

function setAuthMode(mode) {
  authMode = mode === 'signup' ? 'signup' : 'signin';

  document.querySelectorAll('[data-auth-mode]').forEach((button) => {
    const active = button.dataset.authMode === authMode;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-selected', String(active));
  });

  if (els.authSubmitButton) {
    els.authSubmitButton.textContent = authMode === 'signup' ? 'Crear cuenta' : 'Entrar';
  }
  if (els.authPassword) {
    els.authPassword.setAttribute(
      'autocomplete',
      authMode === 'signup' ? 'new-password' : 'current-password',
    );
  }
  if (els.authPasswordHint) els.authPasswordHint.hidden = authMode !== 'signup';
  if (els.authResetButton) els.authResetButton.hidden = authMode !== 'signin';
  clearInlineFeedback(els.authError);
  clearInlineFeedback(els.authFeedback);
}

function setAuthBusy(busy) {
  authBusy = busy;
  if (els.authSubmitButton) {
    els.authSubmitButton.disabled = busy;
    els.authSubmitButton.textContent = busy
      ? authMode === 'signup'
        ? 'Creando cuenta…'
        : 'Entrando…'
      : authMode === 'signup'
        ? 'Crear cuenta'
        : 'Entrar';
  }
  if (els.authResetButton) els.authResetButton.disabled = busy;
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  if (!cloud.auth || authBusy) return;

  clearInlineFeedback(els.authError);
  clearInlineFeedback(els.authFeedback);

  const email = els.authEmail.value.trim();
  const password = els.authPassword.value;

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showInlineFeedback(els.authError, 'Escribe un correo electrónico válido.', 'error');
    els.authEmail.focus();
    return;
  }
  if (password.length < 6) {
    showInlineFeedback(els.authError, 'La contraseña debe tener al menos 6 caracteres.', 'error');
    els.authPassword.focus();
    return;
  }

  setAuthBusy(true);

  try {
    if (authMode === 'signup') {
      await cloud.auth.createUserWithEmailAndPassword(email, password);
      showInlineFeedback(els.authFeedback, 'Cuenta creada. Preparando la sincronización…');
    } else {
      await cloud.auth.signInWithEmailAndPassword(email, password);
    }
    els.authPassword.value = '';
  } catch (error) {
    console.error('No se pudo completar el acceso:', error);
    showInlineFeedback(els.authError, firebaseErrorMessage(error), 'error');
  } finally {
    setAuthBusy(false);
  }
}

async function handlePasswordReset() {
  if (!cloud.auth || authBusy) return;

  clearInlineFeedback(els.authError);
  clearInlineFeedback(els.authFeedback);

  const email = els.authEmail.value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showInlineFeedback(els.authError, 'Escribe primero tu correo electrónico.', 'error');
    els.authEmail.focus();
    return;
  }

  setAuthBusy(true);
  try {
    await cloud.auth.sendPasswordResetEmail(email);
    showInlineFeedback(
      els.authFeedback,
      `Te hemos enviado un correo para restablecer la contraseña a ${email}.`,
    );
  } catch (error) {
    console.error('No se pudo enviar el correo de restablecimiento:', error);
    showInlineFeedback(els.authError, firebaseErrorMessage(error), 'error');
  } finally {
    setAuthBusy(false);
  }
}

async function handleSignOut() {
  if (!cloud.auth) return;

  if (cloud.meta.dirty && !cloud.conflict) {
    const accepted = await askConfirm({
      title: '¿Cerrar sesión?',
      message:
        'Hay cambios sin sincronizar. Si cierras sesión ahora, se quedarán solo en este dispositivo hasta que vuelvas a entrar.',
      confirmLabel: 'Cerrar sesión',
      cancelLabel: 'Cancelar',
      tone: 'info',
      icon: 'i-cloud',
    });
    if (!accepted) return;
  }

  try {
    await cloud.auth.signOut();
    cloud.conflict = null;
    showToast('Sesión cerrada. Tus datos siguen en este dispositivo.');
  } catch (error) {
    console.error('No se pudo cerrar la sesión:', error);
    showToast(firebaseErrorMessage(error), 'error');
  }
}

function openAccountDialog() {
  if (!els.accountDialog) return;
  clearInlineFeedback(els.authError);
  clearInlineFeedback(els.authFeedback);
  updateCloudUi();
  if (!els.accountDialog.open) els.accountDialog.showModal();

  if (cloud.configured && cloud.available && !cloud.user) {
    window.requestAnimationFrame(() => els.authEmail.focus());
  }
}

/* ==========================================================================
   Cálculos
   ========================================================================== */

function classAmountCents(lesson) {
  const hours = Number(lesson.hours);
  const rate = Number(lesson.rate);
  if (!Number.isFinite(hours) || !Number.isFinite(rate)) return 0;
  return Math.round(hours * rate * 100);
}

function removePaymentForMonthChild(payments, monthKey, childId) {
  return payments.filter(
    (payment) => !(payment.month === monthKey && payment.childId === childId),
  );
}

function getClassesForMonthChild(data, monthKey, childId) {
  return data.classes
    .filter((lesson) => lesson.childId === childId && monthKeyFromDate(lesson.date) === monthKey)
    .slice()
    .sort((a, b) => {
      const byDate = b.date.localeCompare(a.date);
      if (byDate !== 0) return byDate;
      return String(b.createdAt).localeCompare(String(a.createdAt));
    });
}

function getMonthSummary(data, monthKey) {
  const entriesById = new Map();

  data.children.forEach((child) => {
    entriesById.set(child.id, {
      childId: child.id,
      child,
      hours: 0,
      amountCents: 0,
      lessonCount: 0,
      paid: false,
    });
  });

  data.classes.forEach((lesson) => {
    if (monthKeyFromDate(lesson.date) !== monthKey) return;
    const entry = entriesById.get(lesson.childId);
    if (!entry) return;
    entry.hours = roundHours(entry.hours + Number(lesson.hours));
    entry.amountCents += classAmountCents(lesson);
    entry.lessonCount += 1;
  });

  const paidChildIds = new Set(
    data.payments.filter((payment) => payment.month === monthKey).map((payment) => payment.childId),
  );

  const children = Array.from(entriesById.values()).map((entry) => ({
    ...entry,
    paid: entry.lessonCount > 0 && paidChildIds.has(entry.childId),
  }));

  let totalCents = 0;
  let totalHours = 0;
  let paidCents = 0;
  let pendingCents = 0;
  let classCount = 0;
  let paidCount = 0;
  let pendingCount = 0;

  children.forEach((entry) => {
    if (entry.lessonCount === 0) return;
    totalCents += entry.amountCents;
    totalHours = roundHours(totalHours + entry.hours);
    classCount += entry.lessonCount;
    if (entry.paid) {
      paidCents += entry.amountCents;
      paidCount += 1;
    } else {
      pendingCents += entry.amountCents;
      pendingCount += 1;
    }
  });

  return {
    monthKey,
    children,
    activeChildren: children.filter((entry) => entry.lessonCount > 0),
    totalCents,
    totalHours,
    paidCents,
    pendingCents,
    classCount,
    paidCount,
    pendingCount,
    studentCount: children.filter((entry) => entry.lessonCount > 0).length,
  };
}

function getChildMonthSummary(summary, childId) {
  return summary.children.find((entry) => entry.childId === childId) || null;
}

/* ==========================================================================
   Renderizado
   ========================================================================== */

function cacheElements() {
  els = {
    monthLabel: document.getElementById('monthLabel'),
    monthLinks: document.getElementById('monthLinks'),
    prevMonthButton: document.getElementById('prevMonthButton'),
    nextMonthButton: document.getElementById('nextMonthButton'),
    todayMonthButton: document.getElementById('todayMonthButton'),
    monthTotal: document.getElementById('monthTotal'),
    monthHours: document.getElementById('monthHours'),
    monthStudents: document.getElementById('monthStudents'),
    monthPending: document.getElementById('monthPending'),
    monthPaid: document.getElementById('monthPaid'),
    monthPaymentBadge: document.getElementById('monthPaymentBadge'),
    filtersSection: document.getElementById('filtersSection'),
    filtersHint: document.getElementById('filtersHint'),
    childFilters: document.getElementById('childFilters'),
    overviewSection: document.getElementById('overviewSection'),
    overviewMeta: document.getElementById('overviewMeta'),
    childrenList: document.getElementById('childrenList'),
    withoutClasses: document.getElementById('withoutClasses'),
    childDetailSection: document.getElementById('childDetailSection'),
    detailTitle: document.getElementById('detailTitle'),
    detailMeta: document.getElementById('detailMeta'),
    detailSummary: document.getElementById('detailSummary'),
    classList: document.getElementById('classList'),
    addClassButton: document.getElementById('addClassButton'),
    classDialog: document.getElementById('classDialog'),
    classForm: document.getElementById('classForm'),
    classDialogEyebrow: document.getElementById('classDialogEyebrow'),
    classDialogTitle: document.getElementById('classDialogTitle'),
    classChild: document.getElementById('classChild'),
    classStudentsHint: document.getElementById('classStudentsHint'),
    classDate: document.getElementById('classDate'),
    classHours: document.getElementById('classHours'),
    hoursMinusButton: document.getElementById('hoursMinusButton'),
    hoursPlusButton: document.getElementById('hoursPlusButton'),
    classRateNote: document.getElementById('classRateNote'),
    classAmountPreview: document.getElementById('classAmountPreview'),
    classFormError: document.getElementById('classFormError'),
    classSubmitButton: document.getElementById('classSubmitButton'),
    studentsDialog: document.getElementById('studentsDialog'),
    manageList: document.getElementById('manageList'),
    showStudentFormButton: document.getElementById('showStudentFormButton'),
    studentForm: document.getElementById('studentForm'),
    studentFormTitle: document.getElementById('studentFormTitle'),
    studentName: document.getElementById('studentName'),
    studentRate: document.getElementById('studentRate'),
    studentFormError: document.getElementById('studentFormError'),
    studentSubmitButton: document.getElementById('studentSubmitButton'),
    cancelStudentFormButton: document.getElementById('cancelStudentFormButton'),
    cancelStudentEditButton: document.getElementById('cancelStudentEditButton'),
    studentsFeedback: document.getElementById('studentsFeedback'),
    dataDialog: document.getElementById('dataDialog'),
    exportButton: document.getElementById('exportButton'),
    importButton: document.getElementById('importButton'),
    importFileInput: document.getElementById('importFileInput'),
    dataSummary: document.getElementById('dataSummary'),
    dataFeedback: document.getElementById('dataFeedback'),
    installSection: document.getElementById('installSection'),
    installButton: document.getElementById('installButton'),
    confirmDialog: document.getElementById('confirmDialog'),
    confirmIcon: document.getElementById('confirmIcon'),
    confirmTitle: document.getElementById('confirmTitle'),
    confirmMessage: document.getElementById('confirmMessage'),
    confirmCancelButton: document.getElementById('confirmCancelButton'),
    confirmAcceptButton: document.getElementById('confirmAcceptButton'),
    toast: document.getElementById('toast'),
    toastMessage: document.getElementById('toastMessage'),
    toastIconUse: document.getElementById('toastIconUse'),
    accountButton: document.getElementById('accountButton'),
    cloudStatusDot: document.getElementById('cloudStatusDot'),
    accountDialog: document.getElementById('accountDialog'),
    cloudUnavailableSection: document.getElementById('cloudUnavailableSection'),
    cloudUnavailableMessage: document.getElementById('cloudUnavailableMessage'),
    cloudSignedOutSection: document.getElementById('cloudSignedOutSection'),
    cloudSignedInSection: document.getElementById('cloudSignedInSection'),
    authForm: document.getElementById('authForm'),
    authEmail: document.getElementById('authEmail'),
    authPassword: document.getElementById('authPassword'),
    authPasswordHint: document.getElementById('authPasswordHint'),
    authError: document.getElementById('authError'),
    authFeedback: document.getElementById('authFeedback'),
    authSubmitButton: document.getElementById('authSubmitButton'),
    authResetButton: document.getElementById('authResetButton'),
    cloudAccountEmail: document.getElementById('cloudAccountEmail'),
    cloudStatusPill: document.getElementById('cloudStatusPill'),
    cloudStatusText: document.getElementById('cloudStatusText'),
    cloudLastSync: document.getElementById('cloudLastSync'),
    cloudConflictBox: document.getElementById('cloudConflictBox'),
    resolveConflictButton: document.getElementById('resolveConflictButton'),
    syncNowButton: document.getElementById('syncNowButton'),
    signOutButton: document.getElementById('signOutButton'),
    syncConflictDialog: document.getElementById('syncConflictDialog'),
    syncConflictTitle: document.getElementById('syncConflictTitle'),
    syncConflictMessage: document.getElementById('syncConflictMessage'),
    syncConflictMeta: document.getElementById('syncConflictMeta'),
    conflictUseCloudButton: document.getElementById('conflictUseCloudButton'),
    conflictUseLocalButton: document.getElementById('conflictUseLocalButton'),
    dataIntro: document.getElementById('dataIntro'),
    dataTipText: document.getElementById('dataTipText'),
  };
}

function findChild(childId) {
  return state.children.find((child) => child.id === childId) || null;
}

function findClass(classId) {
  return state.classes.find((lesson) => lesson.id === classId) || null;
}

function render() {
  if (view.childFilter !== 'all' && !findChild(view.childFilter)) {
    view.childFilter = 'all';
  }

  const summary = getMonthSummary(state, view.month);
  renderMonthNavigation();
  renderHero(summary);
  renderFilters();
  renderMainSections(summary);

  document.title = `${monthLabelES(view.month)} · Mis clases`;
}

function renderMonthNavigation() {
  const label = monthLabelES(view.month);
  els.monthLabel.textContent = label;
  els.todayMonthButton.hidden = view.month === currentMonthKey();
  renderMonthLinks();
}

function renderMonthLinks() {
  if (!els.monthLinks) return;

  const months = getMonthsWithClasses(state.classes);
  const hasOtherMonth = months.some((entry) => entry.month !== view.month);
  if (!hasOtherMonth) {
    els.monthLinks.hidden = true;
    els.monthLinks.innerHTML = '';
    return;
  }

  els.monthLinks.innerHTML = months
    .map(({ month, count }) => {
      const active = month === view.month;
      const label = shortMonthLabel(month);
      const countLabel = pluralize(count, 'clase', 'clases');
      return `
        <button class="chip${active ? ' is-active' : ''}" type="button" data-action="select-month" data-month="${month}" aria-pressed="${active}" aria-label="${escapeHtml(`${label}: ${countLabel}`)}">
          ${escapeHtml(label)}
          <span class="month-link-count" aria-hidden="true">${count}</span>
        </button>
      `;
    })
    .join('');
  els.monthLinks.hidden = false;
}

function renderHero(summary) {
  els.monthTotal.textContent = formatMoney(summary.totalCents);
  els.monthHours.textContent = formatHours(summary.totalHours);
  els.monthStudents.textContent = pluralize(summary.studentCount, 'alumno', 'alumnos');
  els.monthPending.textContent = formatMoney(summary.pendingCents);
  els.monthPaid.textContent = formatMoney(summary.paidCents);

  let badgeText = 'Sin clases';
  let badgeVariant = 'empty';

  if (summary.studentCount > 0) {
    if (summary.paidCount === summary.studentCount) {
      badgeText = 'Todo pagado';
      badgeVariant = 'paid';
    } else if (summary.paidCount === 0) {
      badgeText = summary.studentCount === 1 ? 'Pendiente' : `${summary.studentCount} pendientes`;
      badgeVariant = 'pending';
    } else {
      badgeText = `${summary.paidCount} de ${summary.studentCount} pagados`;
      badgeVariant = 'partial';
    }
  }

  els.monthPaymentBadge.textContent = badgeText;
  els.monthPaymentBadge.className = `hero-badge hero-badge--${badgeVariant}`;
}

function renderFilters() {
  els.filtersSection.hidden = state.children.length === 0;
  els.filtersHint.textContent = state.children.length
    ? pluralize(state.children.length, 'alumno', 'alumnos')
    : '';

  if (state.children.length === 0) {
    els.childFilters.innerHTML = '';
    return;
  }

  const allActive = view.childFilter === 'all';
  const chips = [
    `<button class="chip${allActive ? ' is-active' : ''}" type="button" data-action="show-all" aria-pressed="${allActive}">Todos</button>`,
  ];

  state.children.forEach((child) => {
    const active = view.childFilter === child.id;
    chips.push(`
      <button class="chip${active ? ' is-active' : ''}" type="button" data-action="filter-child" data-child-id="${escapeHtml(child.id)}" aria-pressed="${active}">
        <span class="chip-dot chip-dot--${avatarTone(child.id)}" aria-hidden="true"></span>
        ${escapeHtml(child.name)}
      </button>
    `);
  });

  els.childFilters.innerHTML = chips.join('');
}

function renderMainSections(summary) {
  if (view.childFilter === 'all') {
    els.overviewSection.hidden = false;
    els.childDetailSection.hidden = true;
    renderOverview(summary);
  } else {
    els.overviewSection.hidden = true;
    els.childDetailSection.hidden = false;
    renderChildDetail(summary, view.childFilter);
  }
}

function renderOverview(summary) {
  const totalChildren = state.children.length;

  if (totalChildren === 0) {
    els.overviewMeta.textContent = '';
    els.childrenList.innerHTML = emptyStateMarkup({
      icon: 'i-users',
      title: 'Empieza añadiendo un alumno',
      text: 'Guarda su nombre y su precio por hora. Después podrás registrar sus clases en un toque.',
      action: 'add-student',
      actionLabel: 'Añadir primer alumno',
      actionIcon: 'i-plus',
    });
    els.withoutClasses.hidden = true;
    return;
  }

  els.overviewMeta.textContent =
    summary.studentCount === totalChildren
      ? pluralize(totalChildren, 'alumno', 'alumnos')
      : `${summary.studentCount} de ${totalChildren} con clases`;

  if (summary.activeChildren.length === 0) {
    els.childrenList.innerHTML = emptyStateMarkup({
      icon: 'i-calendar',
      title: 'Sin clases este mes',
      text: 'Cuando registres una clase aparecerá aquí, con las horas y el importe que corresponde.',
      action: 'add-class',
      actionLabel: 'Añadir clase',
      actionIcon: 'i-plus',
    });
    els.withoutClasses.hidden = true;
    return;
  }

  els.childrenList.innerHTML = summary.activeChildren.map(studentRowMarkup).join('');

  const activeIds = new Set(summary.activeChildren.map((entry) => entry.childId));
  const withoutClasses = state.children.filter((child) => !activeIds.has(child.id));
  if (withoutClasses.length > 0) {
    els.withoutClasses.hidden = false;
    els.withoutClasses.innerHTML = `<strong>Sin clases este mes:</strong> ${withoutClasses
      .map((child) => escapeHtml(child.name))
      .join(', ')}`;
  } else {
    els.withoutClasses.hidden = true;
  }
}

function studentRowMarkup(entry) {
  const child = entry.child;
  const safeId = escapeHtml(child.id);
  const safeName = escapeHtml(child.name);
  const statusIcon = entry.paid ? 'i-check' : 'i-clock';
  const statusLabel = entry.paid ? 'Pagado' : 'Pendiente';
  const statusAction = entry.paid ? 'marcar como pendiente' : 'marcar como pagado';

  return `
    <article class="student-row">
      ${avatarMarkup(child)}
      <button class="student-open" type="button" data-action="filter-child" data-child-id="${safeId}" aria-label="Ver las clases de ${safeName}">
        <span class="student-name" title="${safeName}">${safeName}</span>
        <span class="student-meta">${pluralize(entry.lessonCount, 'clase', 'clases')} · ${formatHours(entry.hours)}</span>
      </button>
      <div class="student-side">
        <span class="student-amount">${formatMoney(entry.amountCents)}</span>
        <button class="status-toggle ${entry.paid ? 'is-paid' : 'is-pending'}" type="button" data-action="toggle-payment" data-child-id="${safeId}" aria-pressed="${entry.paid}" aria-label="${safeName}: ${statusLabel}, ${statusAction}">
          <svg class="icon" aria-hidden="true"><use href="#${statusIcon}"></use></svg>
          <span>${statusLabel}</span>
        </button>
      </div>
    </article>
  `;
}

function renderChildDetail(summary, childId) {
  const child = findChild(childId);
  if (!child) return;

  const entry = getChildMonthSummary(summary, childId);
  const lessons = getClassesForMonthChild(state, view.month, childId);

  els.detailTitle.textContent = `Clases de ${child.name}`;
  els.detailMeta.textContent =
    entry && entry.lessonCount > 0
      ? `${pluralize(entry.lessonCount, 'clase', 'clases')} · ${formatHours(entry.hours)}`
      : 'Sin clases';

  const paid = Boolean(entry && entry.paid);
  const hasLessons = Boolean(entry && entry.lessonCount > 0);
  const statusIcon = paid ? 'i-check' : 'i-clock';
  const statusLabel = paid ? 'Pagado' : 'Pendiente';
  const toggleLabel = paid ? 'Marcar como pendiente' : 'Marcar como pagado';

  els.detailSummary.innerHTML = `
    <article class="student-detail">
      <div class="student-detail-top">
        <div class="detail-person">
          ${avatarMarkup(child)}
          <div>
            <h3 class="detail-name">${escapeHtml(child.name)}</h3>
            <p class="detail-meta">
              ${hasLessons ? `${pluralize(entry.lessonCount, 'clase', 'clases')} · ${formatHours(entry.hours)}` : 'Sin clases este mes'}
              · Precio actual: ${formatRate(child.hourlyRate)}
            </p>
          </div>
        </div>
        <div class="detail-total">
          <span>Este mes</span>
          <strong>${formatMoney(hasLessons ? entry.amountCents : 0)}</strong>
        </div>
      </div>
      <div class="student-detail-bottom">
        ${
          hasLessons
            ? `<span class="status-badge ${paid ? 'is-paid' : 'is-pending'}">
                 <svg class="icon" aria-hidden="true"><use href="#${statusIcon}"></use></svg>
                 ${statusLabel}
               </span>
               <button class="detail-pay-button" type="button" data-action="toggle-payment" data-child-id="${escapeHtml(childId)}">${toggleLabel}</button>`
            : '<span class="detail-inactive-note">Aún no hay clases registradas este mes.</span>'
        }
      </div>
    </article>
  `;

  if (lessons.length === 0) {
    els.classList.innerHTML = emptyStateMarkup({
      icon: 'i-calendar',
      title: 'Sin clases este mes',
      text: `Añade la primera clase de ${child.name} en ${monthLabelES(view.month)}.`,
      action: 'add-class',
      actionLabel: 'Añadir clase',
      actionIcon: 'i-plus',
    });
    return;
  }

  els.classList.innerHTML = lessons.map(lessonRowMarkup).join('');
}

function lessonRowMarkup(lesson) {
  const dateLabel = formatDateES(lesson.date);
  const classId = escapeHtml(lesson.id);
  return `
    <article class="lesson-row">
      <span class="lesson-date">${dateLabel}</span>
      <span class="lesson-amount">${formatMoney(classAmountCents(lesson))}</span>
      <span class="lesson-meta">${formatHours(lesson.hours)} · ${formatRate(lesson.rate)}</span>
      <div class="lesson-actions">
        <button class="icon-button icon-button--small" type="button" data-action="edit-class" data-class-id="${classId}" aria-label="Editar clase del ${dateLabel}">
          <svg class="icon" aria-hidden="true"><use href="#i-pencil"></use></svg>
        </button>
        <button class="icon-button icon-button--small icon-button--danger" type="button" data-action="delete-class" data-class-id="${classId}" aria-label="Eliminar clase del ${dateLabel}">
          <svg class="icon" aria-hidden="true"><use href="#i-trash"></use></svg>
        </button>
      </div>
    </article>
  `;
}

function emptyStateMarkup({ icon, title, text, action, actionLabel, actionIcon }) {
  return `
    <div class="empty-card">
      <span class="empty-icon"><svg class="icon" aria-hidden="true"><use href="#${icon}"></use></svg></span>
      <h3 class="empty-title">${escapeHtml(title)}</h3>
      <p class="empty-text">${escapeHtml(text)}</p>
      <button class="btn btn-primary" type="button" data-action="${action}">
        <svg class="icon" aria-hidden="true"><use href="#${actionIcon}"></use></svg>
        <span>${escapeHtml(actionLabel)}</span>
      </button>
    </div>
  `;
}

function renderManageList() {
  if (!els.manageList) return;

  if (state.children.length === 0) {
    els.manageList.innerHTML = '<p class="manage-empty">Aún no tienes alumnos. Añade el primero para empezar.</p>';
  } else {
    els.manageList.innerHTML = state.children
      .map((child) => {
        const safeName = escapeHtml(child.name);
        return `
          <div class="manage-row">
            <div class="manage-person">
              ${avatarMarkup(child)}
              <div class="manage-info">
                <p class="manage-name">${safeName}</p>
                <p class="manage-rate">${formatRate(child.hourlyRate)}</p>
              </div>
            </div>
            <div class="manage-actions">
              <button class="icon-button icon-button--small" type="button" data-action="edit-student" data-child-id="${escapeHtml(child.id)}" aria-label="Editar a ${safeName}">
                <svg class="icon" aria-hidden="true"><use href="#i-pencil"></use></svg>
              </button>
              <button class="icon-button icon-button--small icon-button--danger" type="button" data-action="delete-student" data-child-id="${escapeHtml(child.id)}" aria-label="Eliminar a ${safeName}">
                <svg class="icon" aria-hidden="true"><use href="#i-trash"></use></svg>
              </button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  const addStudentLabel = els.showStudentFormButton.querySelector('span');
  if (addStudentLabel) {
    addStudentLabel.textContent = state.children.length ? 'Añadir alumno' : 'Añadir el primer alumno';
  }
}

function renderDataSummary() {
  if (!els.dataSummary) return;
  els.dataSummary.textContent = `${pluralize(state.children.length, 'alumno', 'alumnos')} · ${pluralize(
    state.classes.length,
    'clase',
    'clases',
  )}`;
}

function updateCloudUi() {
  if (!els.accountButton) return;

  const status = cloud.status;
  els.accountButton.classList.toggle('is-busy', status === 'connecting' || status === 'saving');
  els.accountButton.classList.toggle('is-offline', status === 'offline');
  els.accountButton.classList.toggle('is-error', status === 'error');
  els.accountButton.classList.toggle('is-conflict', status === 'conflict');
  els.accountButton.setAttribute(
    'aria-label',
    cloud.user
      ? `Cuenta y sincronización: ${cloudStatusLabel()}`
      : 'Cuenta y sincronización',
  );

  if (els.cloudStatusDot) {
    els.cloudStatusDot.hidden =
      !cloud.configured || !cloud.user || status === 'synced' || status === 'disabled';
  }

  if (els.dataIntro) {
    els.dataIntro.textContent = cloud.user
      ? 'Tus datos se guardan en este dispositivo y se sincronizan con tu cuenta de Firebase. También puedes exportar una copia manual cuando quieras.'
      : 'Todo se guarda únicamente en este navegador. Exporta una copia de vez en cuando para no perder tus datos.';
  }

  if (els.dataTipText) {
    els.dataTipText.textContent = cloud.user
      ? 'La nube mantiene tus dispositivos al día; la copia JSON te permite restaurar o trasladar los datos manualmente.'
      : 'Si borras los datos del navegador o cambias de dispositivo, necesitarás el archivo de copia para recuperar la información.';
  }

  if (!els.cloudUnavailableSection) return;

  const showUnavailable = !cloud.configured || !cloud.available;
  els.cloudUnavailableSection.hidden = !showUnavailable;
  els.cloudSignedOutSection.hidden = showUnavailable || Boolean(cloud.user);
  els.cloudSignedInSection.hidden = showUnavailable || !cloud.user;

  if (!cloud.configured) {
    els.cloudUnavailableMessage.textContent =
      'Esta copia de la app guarda los datos solo en este dispositivo. Para activar la sincronización, añade la configuración de Firebase en firebase-config.js y vuelve a cargar la página.';
  } else if (!cloud.available) {
    els.cloudUnavailableMessage.textContent =
      cloud.error || 'No se pudo cargar Firebase. Revisa la configuración y la conexión.';
  }

  if (!cloud.user || !cloud.meta) return;

  els.cloudAccountEmail.textContent = cloud.user.email || 'Cuenta de Firebase';
  els.cloudStatusPill.textContent = cloudStatusLabel();
  els.cloudStatusPill.className = `cloud-status-pill is-${status}`;
  els.cloudStatusText.textContent = cloudStatusDescription();
  els.cloudLastSync.textContent = cloud.meta.lastCloudSyncAt
    ? `Última sincronización: ${formatDateTimeES(cloud.meta.lastCloudSyncAt)}`
    : 'Aún no se ha sincronizado.';
  els.cloudConflictBox.hidden = !cloud.conflict;
  els.syncNowButton.disabled = Boolean(cloud.conflict) || status === 'connecting';
}

function showToast(message, type = 'success') {
  if (!els.toast || !els.toastMessage) return;
  window.clearTimeout(toastTimer);
  els.toastMessage.textContent = message;
  els.toast.classList.toggle('is-error', type === 'error');
  if (els.toastIconUse) {
    els.toastIconUse.setAttribute('href', type === 'error' ? '#i-alert' : '#i-check-circle');
  }
  els.toast.classList.add('is-visible');
  toastTimer = window.setTimeout(() => {
    els.toast.classList.remove('is-visible');
  }, 3200);
}

function showInlineFeedback(element, message, type = 'success') {
  if (!element) return;
  element.textContent = message;
  element.hidden = false;
  element.classList.toggle('is-error', type === 'error');
}

function clearInlineFeedback(element) {
  if (!element) return;
  element.hidden = true;
  element.textContent = '';
  element.classList.remove('is-error');
}

/* ==========================================================================
   Acciones e interacción
   ========================================================================== */

function updateDialogScrollLock() {
  const root = document.documentElement;
  const hasOpenDialog = Boolean(document.querySelector('dialog[open]'));

  if (hasOpenDialog) {
    if (root.classList.contains('has-open-dialog')) return;
    dialogScrollY = window.scrollY;
    const scrollbarWidth = Math.max(0, window.innerWidth - root.clientWidth);
    root.style.setProperty('--dialog-scroll-top', `${-dialogScrollY}px`);
    root.style.setProperty('--dialog-scrollbar-width', `${scrollbarWidth}px`);
    root.classList.add('has-open-dialog');
    return;
  }

  if (!root.classList.contains('has-open-dialog')) return;
  root.classList.remove('has-open-dialog');
  root.style.removeProperty('--dialog-scroll-top');
  root.style.removeProperty('--dialog-scrollbar-width');
  window.scrollTo(0, dialogScrollY);
}

function bindEvents() {
  els.prevMonthButton.addEventListener('click', () => {
    view.month = shiftMonth(view.month, -1);
    render();
  });

  els.nextMonthButton.addEventListener('click', () => {
    view.month = shiftMonth(view.month, 1);
    render();
  });

  els.todayMonthButton.addEventListener('click', () => {
    view.month = currentMonthKey();
    render();
  });

  document.addEventListener('click', handleActionClick);

  document.querySelectorAll('[data-close]').forEach((button) => {
    button.addEventListener('click', () => {
      const dialog = button.closest('dialog');
      if (dialog) dialog.close();
    });
  });

  document.querySelectorAll('dialog.modal').forEach((dialog) => {
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) {
        dialog.close('cancel');
      }
    });
  });

  document.querySelectorAll('dialog').forEach((dialog) => {
    dialog.addEventListener('toggle', updateDialogScrollLock);
    dialog.addEventListener('close', updateDialogScrollLock);
  });

  els.classForm.addEventListener('submit', handleClassSubmit);
  els.classChild.addEventListener('change', updateClassPreview);
  const markClassDateTouched = (event) => {
    // Safari/iOS puede actualizar el valor del selector nativo sin disparar
    // input/change. Cualquier interacción real con el campo basta para confiar
    // en el valor visible; los eventos programáticos no cuentan.
    if (event && event.isTrusted === false) return;
    classDateTouched = true;
  };
  ['input', 'change', 'pointerdown', 'mousedown', 'touchstart', 'click', 'keydown'].forEach((type) => {
    els.classDate.addEventListener(type, markClassDateTouched);
  });
  els.classHours.addEventListener('input', updateClassPreview);
  els.classHours.addEventListener('focus', (event) => event.target.select());
  els.hoursMinusButton.addEventListener('click', () => adjustHours(-0.5));
  els.hoursPlusButton.addEventListener('click', () => adjustHours(0.5));
  els.classDialog.addEventListener('close', () => {
    editingClassId = null;
    classDateDraft = '';
    classDateTouched = false;
    clearInlineFeedback(els.classFormError);
  });

  els.studentForm.addEventListener('submit', handleStudentSubmit);
  els.showStudentFormButton.addEventListener('click', () => openStudentForm());
  els.cancelStudentFormButton.addEventListener('click', cancelStudentForm);
  els.cancelStudentEditButton.addEventListener('click', cancelStudentForm);
  els.studentsDialog.addEventListener('close', () => {
    hideStudentForm();
    clearInlineFeedback(els.studentsFeedback);
    clearInlineFeedback(els.studentFormError);
  });

  els.exportButton.addEventListener('click', exportData);
  els.importButton.addEventListener('click', () => {
    els.importFileInput.value = '';
    els.importFileInput.click();
  });
  els.importFileInput.addEventListener('change', handleImportFile);
  els.dataDialog.addEventListener('close', () => clearInlineFeedback(els.dataFeedback));

  document.querySelectorAll('[data-auth-mode]').forEach((button) => {
    button.addEventListener('click', () => setAuthMode(button.dataset.authMode));
  });
  els.authForm.addEventListener('submit', handleAuthSubmit);
  els.authResetButton.addEventListener('click', handlePasswordReset);
  els.syncNowButton.addEventListener('click', syncNow);
  els.signOutButton.addEventListener('click', handleSignOut);
  els.resolveConflictButton.addEventListener('click', () => {
    if (cloud.conflict) openConflict(cloud.conflict);
  });
  els.conflictUseLocalButton.addEventListener('click', resolveConflictWithLocal);
  els.conflictUseCloudButton.addEventListener('click', resolveConflictWithCloud);
  els.syncConflictDialog.addEventListener('close', () => {
    if (cloud.conflict) updateCloudUi();
  });
  els.accountDialog.addEventListener('close', () => {
    els.authPassword.value = '';
    clearInlineFeedback(els.authError);
    clearInlineFeedback(els.authFeedback);
  });

  window.addEventListener('online', () => {
    if (!cloud.user) return;
    if (cloud.meta && cloud.meta.dirty && !cloud.conflict) {
      uploadLocalData();
    } else if (cloud.status === 'offline' || cloud.status === 'error') {
      retryCloudSession();
    } else {
      setCloudStatus('connecting');
    }
  });

  window.addEventListener('offline', () => {
    if (cloud.user) setCloudStatus('offline');
  });

  els.confirmAcceptButton.addEventListener('click', () => els.confirmDialog.close('confirm'));
  els.confirmCancelButton.addEventListener('click', () => els.confirmDialog.close('cancel'));
  els.confirmDialog.addEventListener('close', () => {
    const accepted = els.confirmDialog.returnValue === 'confirm';
    const resolver = confirmResolver;
    confirmResolver = null;
    if (resolver) resolver(accepted);
  });

  els.installButton.addEventListener('click', handleInstallClick);
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    updateInstallSection();
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    updateInstallSection();
    if (els.dataDialog.open) {
      showInlineFeedback(els.dataFeedback, 'Aplicación instalada correctamente.');
    } else {
      showToast('Aplicación instalada correctamente.');
    }
  });

  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY) return;
    state = loadState();
    render();
    renderManageList();
    renderDataSummary();
  });
}

function handleActionClick(event) {
  const actionElement = event.target.closest('[data-action]');
  if (!actionElement || actionElement.disabled) return;

  const { action, childId, classId, month } = actionElement.dataset;

  switch (action) {
    case 'select-month':
      if (isValidMonthKey(month)) {
        view.month = month;
        render();
        window.requestAnimationFrame(() => {
          const target = els.monthLinks?.querySelector(`[data-month="${month}"]`);
          if (target) target.focus({ preventScroll: true });
        });
      }
      break;
    case 'show-all':
      selectChildFilter('all', actionElement.classList.contains('chip') ? 'chip' : 'back');
      break;
    case 'filter-child':
      selectChildFilter(
        childId,
        actionElement.classList.contains('student-open') ? 'row' : 'chip',
      );
      break;
    case 'add-class':
      openClassDialog();
      break;
    case 'add-student':
      openStudentsDialog({ startAdding: true });
      break;
    case 'manage-students':
      openStudentsDialog();
      break;
    case 'open-data':
      openDataDialog();
      break;
    case 'open-account':
      if (els.dataDialog.open) els.dataDialog.close();
      openAccountDialog();
      break;
    case 'toggle-payment':
      if (childId) togglePayment(childId);
      break;
    case 'edit-class':
      if (classId) openEditClassDialog(classId);
      break;
    case 'delete-class':
      if (classId) deleteClass(classId);
      break;
    case 'edit-student':
      if (childId) openStudentForm(childId);
      break;
    case 'delete-student':
      if (childId) deleteStudent(childId);
      break;
    default:
      break;
  }
}

function selectChildFilter(childId, focusTarget = 'chip') {
  if (childId !== 'all' && !findChild(childId)) return;
  view.childFilter = childId;
  render();

  window.requestAnimationFrame(() => {
    let target = null;
    if (focusTarget === 'row') {
      target = els.childDetailSection.querySelector('.back-to-all');
    } else if (childId === 'all') {
      target = els.childFilters.querySelector('[data-action="show-all"]');
    } else {
      target = Array.from(els.childFilters.querySelectorAll('[data-action="filter-child"]')).find(
        (button) => button.dataset.childId === childId,
      );
    }
    if (focusTarget === 'back') {
      target = els.childFilters.querySelector('[data-action="show-all"]');
    }
    if (target) target.focus({ preventScroll: true });
  });
}

function togglePayment(childId) {
  const child = findChild(childId);
  if (!child) return;

  const entry = getChildMonthSummary(getMonthSummary(state, view.month), childId);
  if (!entry || entry.lessonCount === 0) return;

  const existingIndex = state.payments.findIndex(
    (payment) => payment.childId === childId && payment.month === view.month,
  );
  const previousPayments = state.payments.slice();
  const markingPaid = existingIndex === -1;

  if (markingPaid) {
    state.payments.push({
      childId,
      month: view.month,
      paidAt: new Date().toISOString(),
    });
  } else {
    state.payments.splice(existingIndex, 1);
  }

  if (!persistState()) {
    state.payments = previousPayments;
    showToast('No se pudo guardar el cambio. Revisa el almacenamiento del navegador.', 'error');
    return;
  }

  render();
  showToast(
    markingPaid
      ? `${child.name}: mes marcado como pagado.`
      : `${child.name}: mes marcado como pendiente.`,
  );

  window.requestAnimationFrame(() => {
    const target = Array.from(document.querySelectorAll('[data-action="toggle-payment"]')).find(
      (button) => button.dataset.childId === childId,
    );
    if (target) target.focus({ preventScroll: true });
  });
}

function askConfirm({
  title,
  message,
  confirmLabel = 'Eliminar',
  cancelLabel = 'Cancelar',
  tone = 'danger',
  icon = 'i-trash',
}) {
  if (els.confirmDialog.open) {
    els.confirmDialog.close('cancel');
  }

  return new Promise((resolve) => {
    confirmResolver = resolve;
    els.confirmTitle.textContent = title;
    els.confirmMessage.textContent = message;
    els.confirmAcceptButton.textContent = confirmLabel;
    els.confirmCancelButton.textContent = cancelLabel;
    els.confirmAcceptButton.className = tone === 'info' ? 'btn btn-primary' : 'btn btn-danger';
    els.confirmIcon.classList.toggle('is-info', tone === 'info');
    const iconUse = els.confirmIcon.querySelector('use');
    if (iconUse) iconUse.setAttribute('href', `#${icon}`);
    els.confirmDialog.showModal();
  });
}

/* ==========================================================================
   Clases
   ========================================================================== */

function getDefaultChildId() {
  const latestLesson = state.classes
    .slice()
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
  if (latestLesson && findChild(latestLesson.childId)) return latestLesson.childId;
  return state.children[0]?.id || '';
}

function populateClassChildSelect(selectedChildId) {
  els.classChild.innerHTML = state.children
    .map(
      (child) =>
        `<option value="${escapeHtml(child.id)}">${escapeHtml(child.name)} · ${formatRate(child.hourlyRate)}</option>`,
    )
    .join('');

  const hasSelected = state.children.some((child) => child.id === selectedChildId);
  els.classChild.value = hasSelected ? selectedChildId : getDefaultChildId();
}

function setClassDateValue(date) {
  // En Safari/iOS el control nativo de fecha puede no refrescarse si estaba oculto.
  // Se limpia y se vuelve a asignar con el diálogo ya abierto.
  els.classDate.value = '';
  els.classDate.value = date;
}

function resolveClassDate(inputValue, draftDate, touched) {
  if (touched) return inputValue;
  return draftDate || inputValue;
}

function openClassDialog() {
  editingClassId = null;
  classDateDraft = todayISO();
  classDateTouched = false;
  const hasChildren = state.children.length > 0;
  const preferredChildId =
    view.childFilter !== 'all' && findChild(view.childFilter) ? view.childFilter : getDefaultChildId();

  populateClassChildSelect(preferredChildId);
  if (!hasChildren) {
    els.classChild.innerHTML = '<option value="">Sin alumnos</option>';
  }
  els.classChild.disabled = !hasChildren;
  els.classStudentsHint.hidden = hasChildren;
  els.classSubmitButton.disabled = !hasChildren;
  els.classDialogEyebrow.textContent = 'Nueva clase';
  els.classDialogTitle.textContent = 'Añadir clase';
  els.classSubmitButton.textContent = 'Añadir clase';
  clearInlineFeedback(els.classFormError);

  if (!els.classDialog.open) els.classDialog.showModal();

  els.classHours.value = '1';
  setClassDateValue(classDateDraft);
  updateClassPreview();

  window.requestAnimationFrame(() => {
    if (!els.classDialog.open) return;
    if (!classDateTouched && els.classDate.value !== classDateDraft) {
      setClassDateValue(classDateDraft);
    }
    els.classChild.focus({ preventScroll: true });
  });
}

function openEditClassDialog(classId) {
  const lesson = findClass(classId);
  if (!lesson || state.children.length === 0) return;

  editingClassId = lesson.id;
  classDateDraft = lesson.date;
  classDateTouched = false;
  populateClassChildSelect(lesson.childId);
  els.classChild.disabled = false;
  els.classStudentsHint.hidden = true;
  els.classSubmitButton.disabled = false;
  els.classDialogEyebrow.textContent = 'Editar registro';
  els.classDialogTitle.textContent = 'Editar clase';
  els.classSubmitButton.textContent = 'Guardar cambios';
  clearInlineFeedback(els.classFormError);

  if (!els.classDialog.open) els.classDialog.showModal();

  els.classHours.value = formatDecimalInput(lesson.hours);
  setClassDateValue(classDateDraft);
  updateClassPreview();

  window.requestAnimationFrame(() => {
    if (!els.classDialog.open) return;
    if (!classDateTouched && els.classDate.value !== classDateDraft) {
      setClassDateValue(classDateDraft);
    }
    els.classHours.focus();
    els.classHours.select();
  });
}

function getDraftRate() {
  const child = findChild(els.classChild.value);
  if (!child) return null;
  const editingLesson = editingClassId ? findClass(editingClassId) : null;
  if (editingLesson && editingLesson.childId === child.id) return editingLesson.rate;
  return child.hourlyRate;
}

function updateClassPreview() {
  const child = findChild(els.classChild.value);
  const rate = getDraftRate();
  const hours = parseHoursInput(els.classHours.value);

  if (!child || rate === null) {
    els.classAmountPreview.textContent = '—';
    els.classRateNote.textContent = '';
    return;
  }

  if (hours === null) {
    els.classAmountPreview.textContent = '—';
    els.classRateNote.textContent = `A ${formatRate(rate)}`;
    return;
  }

  els.classAmountPreview.textContent = formatMoney(Math.round(hours * rate * 100));

  const editingLesson = editingClassId ? findClass(editingClassId) : null;
  if (!editingLesson) {
    els.classRateNote.textContent = `A ${formatRate(rate)}`;
  } else if (editingLesson.childId === child.id) {
    if (roundToCents(child.hourlyRate) !== roundToCents(editingLesson.rate)) {
      els.classRateNote.textContent = `Precio conservado: ${formatRate(editingLesson.rate)}`;
    } else {
      els.classRateNote.textContent = `A ${formatRate(editingLesson.rate)}`;
    }
  } else {
    els.classRateNote.textContent = `Precio actual de ${child.name}: ${formatRate(child.hourlyRate)}`;
  }
}

function adjustHours(delta) {
  const current = parseDecimal(els.classHours.value);
  const base = Number.isFinite(current) ? current : 1;
  let next = roundHours(base + delta);
  if (next < 0.5) next = 0.5;
  if (next > 24) next = 24;
  els.classHours.value = formatDecimalInput(next);
  updateClassPreview();
}

function showClassFormError(message, focusElement) {
  els.classFormError.textContent = message;
  els.classFormError.hidden = false;
  if (focusElement) focusElement.focus();
}

function handleClassSubmit(event) {
  event.preventDefault();
  clearInlineFeedback(els.classFormError);

  const editingLesson = editingClassId ? findClass(editingClassId) : null;
  if (editingClassId && !editingLesson) {
    showClassFormError('Esta clase ya no existe. Cierra el formulario y vuelve a intentarlo.', els.classDate);
    return;
  }

  const childId = els.classChild.value;
  const child = findChild(childId);
  const date = resolveClassDate(els.classDate.value, classDateDraft, classDateTouched);
  const hours = parseHoursInput(els.classHours.value);

  if (!child) {
    showClassFormError('Selecciona un alumno.', els.classChild);
    return;
  }
  if (!isValidISODate(date)) {
    showClassFormError('Selecciona una fecha válida.', els.classDate);
    return;
  }
  if (hours === null) {
    showClassFormError('Introduce un número de horas entre 0,01 y 24. Puedes usar decimales como 0,5 o 1,5.', els.classHours);
    return;
  }

  const savedMonthLabel = monthLabelES(monthKeyFromDate(date)).toLocaleLowerCase('es');

  if (editingLesson) {
    const previousLesson = { ...editingLesson };
    const previousPayments = state.payments;
    const previousMonthKey = monthKeyFromDate(editingLesson.date);
    const previousChildId = editingLesson.childId;
    const previousAmount = classAmountCents(editingLesson);
    const nextRate =
      childId === editingLesson.childId ? editingLesson.rate : roundToCents(child.hourlyRate);

    editingLesson.childId = childId;
    editingLesson.date = date;
    editingLesson.hours = hours;
    editingLesson.rate = nextRate;

    const nextMonthKey = monthKeyFromDate(date);
    let paymentWasRemoved = false;

    if (previousMonthKey !== nextMonthKey || previousChildId !== childId) {
      if (invalidatePaymentForMonthChild(previousMonthKey, previousChildId)) {
        paymentWasRemoved = true;
      }
      if (invalidatePaymentForMonthChild(nextMonthKey, childId)) {
        paymentWasRemoved = true;
      }
    } else if (previousAmount !== classAmountCents(editingLesson)) {
      paymentWasRemoved = invalidatePaymentForMonthChild(nextMonthKey, childId);
    }

    if (!persistState()) {
      Object.assign(editingLesson, previousLesson);
      state.payments = previousPayments;
      showClassFormError('No se pudo guardar la clase. Revisa el almacenamiento del navegador.');
      return;
    }

    view.month = monthKeyFromDate(date);
    if (view.childFilter !== 'all') view.childFilter = childId;
    els.classDialog.close();
    render();
    showToast(
      paymentWasRemoved
        ? `Clase actualizada en ${savedMonthLabel}. El pago de ese mes vuelve a estar pendiente.`
        : `Clase actualizada en ${savedMonthLabel}.`,
    );
    return;
  }

  const newLesson = {
    id: createId('class'),
    childId,
    date,
    hours,
    rate: roundToCents(child.hourlyRate),
    createdAt: new Date().toISOString(),
  };

  const previousPayments = state.payments;
  state.classes.push(newLesson);
  const paymentWasRemoved = invalidatePaymentForMonthChild(monthKeyFromDate(date), childId);

  if (!persistState()) {
    state.classes.pop();
    state.payments = previousPayments;
    showClassFormError('No se pudo guardar la clase. Revisa el almacenamiento del navegador.');
    return;
  }

  view.month = monthKeyFromDate(date);
  if (view.childFilter !== 'all') view.childFilter = childId;
  els.classDialog.close();
  render();
  showToast(
    paymentWasRemoved
      ? `Clase añadida en ${savedMonthLabel}. El pago de ese mes vuelve a estar pendiente.`
      : `Clase añadida en ${savedMonthLabel}.`,
  );
}

async function deleteClass(classId) {
  const lesson = findClass(classId);
  if (!lesson) return;
  const child = findChild(lesson.childId);
  const dateLabel = formatDateES(lesson.date);
  const amountLabel = formatMoney(classAmountCents(lesson));

  const accepted = await askConfirm({
    title: '¿Eliminar esta clase?',
    message: `Se eliminará la clase de ${child ? child.name : 'este alumno'} del ${dateLabel} (${formatHours(lesson.hours)}, ${amountLabel}). Esta acción no se puede deshacer.`,
    confirmLabel: 'Eliminar clase',
    icon: 'i-trash',
  });
  if (!accepted) return;

  const previousClasses = state.classes;
  const previousPayments = state.payments;

  state.classes = state.classes.filter((item) => item.id !== classId);
  const paymentWasRemoved = invalidatePaymentForMonthChild(
    monthKeyFromDate(lesson.date),
    lesson.childId,
  );

  if (!persistState()) {
    state.classes = previousClasses;
    state.payments = previousPayments;
    showToast('No se pudo eliminar la clase. Inténtalo de nuevo.', 'error');
    return;
  }

  render();
  showToast(
    paymentWasRemoved
      ? 'Clase eliminada. El pago de ese mes vuelve a estar pendiente.'
      : 'Clase eliminada.',
  );
}

function invalidatePaymentForMonthChild(monthKey, childId) {
  if (!monthKey || !childId) return false;
  const previousLength = state.payments.length;
  state.payments = removePaymentForMonthChild(state.payments, monthKey, childId);
  return state.payments.length !== previousLength;
}

/* ==========================================================================
   Alumnos
   ========================================================================== */

function normalizeNameForComparison(value) {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function openStudentsDialog({ startAdding = false } = {}) {
  clearInlineFeedback(els.studentsFeedback);
  clearInlineFeedback(els.studentFormError);
  renderManageList();

  if (!els.studentsDialog.open) {
    els.studentsDialog.showModal();
  }

  if (startAdding) {
    openStudentForm();
  } else {
    hideStudentForm();
  }
}

function openStudentForm(childId = null) {
  const child = childId ? findChild(childId) : null;
  editingChildId = child ? child.id : null;

  clearInlineFeedback(els.studentFormError);
  clearInlineFeedback(els.studentsFeedback);

  els.studentForm.hidden = false;
  els.showStudentFormButton.hidden = true;
  els.studentFormTitle.textContent = child ? 'Editar alumno' : 'Añadir alumno';
  els.studentSubmitButton.textContent = child ? 'Guardar cambios' : 'Añadir alumno';
  els.cancelStudentEditButton.hidden = !child;
  els.studentName.value = child ? child.name : '';
  els.studentRate.value = child ? formatDecimalInput(child.hourlyRate) : '';

  els.studentForm.scrollIntoView({ block: 'nearest' });
  window.requestAnimationFrame(() => els.studentName.focus());
}

function hideStudentForm({ focusAddButton = false } = {}) {
  editingChildId = null;
  if (!els.studentForm) return;
  els.studentForm.hidden = true;
  els.showStudentFormButton.hidden = false;
  els.studentFormTitle.textContent = 'Añadir alumno';
  els.studentSubmitButton.textContent = 'Añadir alumno';
  els.cancelStudentEditButton.hidden = true;
  els.studentName.value = '';
  els.studentRate.value = '';
  clearInlineFeedback(els.studentFormError);

  if (focusAddButton) {
    window.requestAnimationFrame(() => els.showStudentFormButton.focus({ preventScroll: true }));
  }
}

function cancelStudentForm() {
  hideStudentForm({ focusAddButton: true });
}

function showStudentError(message, focusElement) {
  els.studentFormError.textContent = message;
  els.studentFormError.hidden = false;
  if (focusElement) focusElement.focus();
}

function handleStudentSubmit(event) {
  event.preventDefault();
  clearInlineFeedback(els.studentFormError);

  const name = els.studentName.value.trim().replace(/\s+/g, ' ');
  const rate = parseRateInput(els.studentRate.value);

  if (!name) {
    showStudentError('Escribe el nombre del alumno.', els.studentName);
    return;
  }
  if (rate === null) {
    showStudentError('Introduce un precio por hora mayor que 0.', els.studentRate);
    return;
  }

  const comparableName = normalizeNameForComparison(name);
  const duplicate = state.children.find(
    (child) =>
      child.id !== editingChildId && normalizeNameForComparison(child.name) === comparableName,
  );

  if (duplicate) {
    showStudentError(`Ya tienes un alumno llamado ${duplicate.name}.`, els.studentName);
    return;
  }

  const editingChild = editingChildId ? findChild(editingChildId) : null;
  let successMessage = '';

  if (editingChild) {
    const previousChild = { ...editingChild };
    editingChild.name = name;
    editingChild.hourlyRate = rate;

    if (!persistState()) {
      Object.assign(editingChild, previousChild);
      showStudentError('No se pudieron guardar los cambios. Revisa el almacenamiento del navegador.');
      return;
    }

    successMessage = 'Alumno actualizado. Las clases anteriores conservan su precio.';
  } else {
    const newChild = {
      id: createId('child'),
      name,
      hourlyRate: rate,
      createdAt: new Date().toISOString(),
    };
    state.children.push(newChild);

    if (!persistState()) {
      state.children.pop();
      showStudentError('No se pudo añadir el alumno. Revisa el almacenamiento del navegador.');
      return;
    }

    successMessage = 'Alumno añadido.';
  }

  renderManageList();
  render();
  renderDataSummary();
  hideStudentForm({ focusAddButton: true });
  showInlineFeedback(els.studentsFeedback, successMessage);
}

async function deleteStudent(childId) {
  const child = findChild(childId);
  if (!child) return;

  const childLessons = state.classes.filter((lesson) => lesson.childId === childId);
  const lessonWarning =
    childLessons.length > 0
      ? ` Se eliminarán también ${pluralize(childLessons.length, 'clase', 'clases')} de todos los meses y sus pagos registrados.`
      : '';

  const accepted = await askConfirm({
    title: `¿Eliminar a ${child.name}?`,
    message: `${lessonWarning.trim()} Esta acción no se puede deshacer.`,
    confirmLabel: 'Eliminar alumno',
    icon: 'i-trash',
  });
  if (!accepted) return;

  const previousChildren = state.children;
  const previousClasses = state.classes;
  const previousPayments = state.payments;

  state.children = state.children.filter((item) => item.id !== childId);
  state.classes = state.classes.filter((lesson) => lesson.childId !== childId);
  state.payments = state.payments.filter((payment) => payment.childId !== childId);

  if (view.childFilter === childId) view.childFilter = 'all';
  if (editingChildId === childId) hideStudentForm();

  if (!persistState()) {
    state.children = previousChildren;
    state.classes = previousClasses;
    state.payments = previousPayments;
    showInlineFeedback(els.studentsFeedback, 'No se pudo eliminar el alumno. Inténtalo de nuevo.', 'error');
    return;
  }

  render();
  renderManageList();
  renderDataSummary();
  hideStudentForm({ focusAddButton: true });
  showInlineFeedback(els.studentsFeedback, `${child.name} se ha eliminado.`);
}

/* ==========================================================================
   Copias de seguridad e instalación
   ========================================================================== */

function openDataDialog() {
  clearInlineFeedback(els.dataFeedback);
  renderDataSummary();
  updateInstallSection();
  updateCloudUi();
  if (!els.dataDialog.open) els.dataDialog.showModal();
}

function exportData() {
  try {
    const content = JSON.stringify(buildBackup(), null, 2);
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `mis-clases-copia-${todayISO()}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    showInlineFeedback(els.dataFeedback, 'Copia exportada. Guárdala en un lugar seguro.');
  } catch (error) {
    console.error('No se pudo exportar la copia:', error);
    showInlineFeedback(els.dataFeedback, 'No se pudo crear el archivo de copia.', 'error');
  }
}

async function handleImportFile(event) {
  const file = event.target.files && event.target.files[0];
  event.target.value = '';
  if (!file) return;

  clearInlineFeedback(els.dataFeedback);

  try {
    if (file.size > 10 * 1024 * 1024) {
      throw new Error('El archivo es demasiado grande para ser una copia de Mis clases.');
    }

    const text = await file.text();
    let raw;
    try {
      raw = JSON.parse(text);
    } catch {
      throw new Error('El archivo no contiene un JSON válido.');
    }

    const clean = parseBackup(raw);
    const accepted = await askConfirm({
      title: '¿Importar esta copia?',
      message: `La copia contiene ${pluralize(clean.children.length, 'alumno', 'alumnos')} y ${pluralize(clean.classes.length, 'clase', 'clases')}. Se sustituirán todos los datos actuales de este dispositivo.`,
      confirmLabel: 'Importar copia',
      cancelLabel: 'Cancelar',
      tone: 'info',
      icon: 'i-upload',
    });
    if (!accepted) return;

    const previousState = state;
    const previousView = view;
    state = clean;
    view = { month: currentMonthKey(), childFilter: 'all' };

    if (!persistState()) {
      state = previousState;
      view = previousView;
      showInlineFeedback(els.dataFeedback, 'No se pudo guardar la copia importada. Revisa el almacenamiento del navegador.', 'error');
      return;
    }

    render();
    renderManageList();
    renderDataSummary();
    els.dataDialog.close();
    showToast('Copia importada correctamente.');
  } catch (error) {
    console.error('No se pudo importar la copia:', error);
    showInlineFeedback(
      els.dataFeedback,
      error && error.message ? error.message : 'No se pudo importar el archivo.',
      'error',
    );
  }
}

function updateInstallSection() {
  if (!els.installSection) return;
  const standalone =
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    window.navigator.standalone === true;
  els.installSection.hidden = standalone || !deferredInstallPrompt;
}

async function handleInstallClick() {
  if (!deferredInstallPrompt) return;

  const promptEvent = deferredInstallPrompt;
  deferredInstallPrompt = null;
  updateInstallSection();

  try {
    promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === 'accepted') {
      showInlineFeedback(els.dataFeedback, 'Instalación iniciada. La app aparecerá en tu pantalla de inicio.');
    } else {
      showInlineFeedback(els.dataFeedback, 'Puedes instalarla más adelante desde el menú del navegador.');
    }
  } catch (error) {
    console.error('No se pudo abrir el instalador:', error);
    showInlineFeedback(els.dataFeedback, 'No se pudo iniciar la instalación desde aquí.', 'error');
  }
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !/^https?:$/.test(window.location.protocol)) return;

  const register = () => {
    navigator.serviceWorker
      .register('sw.js')
      .catch((error) => console.warn('No se pudo registrar el service worker:', error));
  };

  if (document.readyState === 'complete') {
    register();
  } else {
    window.addEventListener('load', register, { once: true });
  }
}

/* ==========================================================================
   Arranque
   ========================================================================== */

function init() {
  cacheElements();
  state = loadState();
  bindEvents();
  setAuthMode('signin');
  hideStudentForm();
  render();
  renderManageList();
  renderDataSummary();
  updateInstallSection();
  registerServiceWorker();
  initializeCloud();

  if (storageHadError) {
    showToast('No se pudieron leer los datos guardados en este navegador.', 'error');
  }
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    classAmountCents,
    getClassesForMonthChild,
    getMonthSummary,
    getChildMonthSummary,
    removePaymentForMonthChild,
    formatDateES,
    formatMoney,
    formatHours,
    monthLabelES,
    shiftMonth,
    getMonthsWithClasses,
    parseHoursInput,
    parseRateInput,
    resolveClassDate,
    roundToCents,
    sanitizeState,
    parseBackup,
    hasAnyData,
    isSameData,
  };
}



