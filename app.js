/* ==========================================================================
   Respiro PWA — Presupuesto Personal y Agenda Familiar
   Vanilla JS · Offline-first (IndexedDB + Service Worker) · Zero Frameworks
   ========================================================================== */

(function () {
  'use strict';

  /* ------------------------------------------------------------------------
     1. CONFIGURACIÓN DE LICENCIAMIENTO (EDITABLE PARA PRODUCCIÓN)
     ------------------------------------------------------------------------
     Para activar verificación criptográfica estricta en el cliente:
     1) Cambia `strictSignatureCheck` a `true`.
     2) Elige `signatureMode`:
        - 'hmac': coloca tu secreto compartido en `hmacSecret` (nota: en el
          cliente el secreto es visible si alguien inspecciona el código; ideal
          para licencias ligeras offline o validación interna).
        - 'ecdsa-spki': RECOMENDADO para producción. Firma las licencias en tu
          servidor con tu clave privada ECDSA P-256 y coloca aquí solo tu clave
          pública en formato SPKI Base64 (`publicKeySpkiBase64`).
     El payload canónico que se firma se construye con `canonicalLicensePayload()`.
  ------------------------------------------------------------------------- */
  const LICENSE_CONFIG = {
    strictSignatureCheck: false, // Pon `true` al configurar hmacSecret o publicKeySpkiBase64
    signatureMode: 'hmac',       // 'hmac' | 'ecdsa-spki'
    hmacSecret: '',              // Ej. 'MI_SECRETO_SUPER_SEGURO_2026'
    publicKeySpkiBase64: '',     // Ej. clave pública ECDSA P-256 SPKI en Base64
    warningDaysThreshold: 3,     // Mostrar alerta si quedan 3 días o menos
    defaultTrialDays: 5          // Días activos de prueba por defecto antes de exigir licencia
  };

  /* ------------------------------------------------------------------------
     2. CONSTANTES, CATEGORÍAS Y VALORES POR DEFECTO
     ------------------------------------------------------------------------- */
  const DB_NAME = 'respiro_pwa_db';
  const DB_VERSION = 1;
  const LICENSE_LS_KEY = 'respiro_license_mirror_v1';
  const TRIAL_LS_KEY = 'respiro_trial_mirror_v1';
  const FALLBACK_LS_KEY = 'respiro_fallback_store_v1';

  const CATEGORIES = {
    hogar:      { id: 'hogar',      label: 'Hogar',      color: '#2563EB', icon: '⌂' },
    pareja:     { id: 'pareja',     label: 'Pareja',     color: '#E11D48', icon: '♥' },
    hijos:      { id: 'hijos',      label: 'Hijos',      color: '#D97706', icon: '★' },
    personal:   { id: 'personal',   label: 'Personal',   color: '#7C3AED', icon: '◆' },
    otros:      { id: 'otros',      label: 'Otros',      color: '#64748B', icon: '•' }
  };

  const CALENDAR_CATEGORIES = [
    { id: 'all',        label: 'Todos',              color: '#0F766E' },
    { id: 'hogar',      label: 'Hogar',              color: '#2563EB' },
    { id: 'pareja',     label: 'Pareja',             color: '#E11D48' },
    { id: 'hijos',      label: 'Hijos',              color: '#D97706' },
    { id: 'cumpleanos', label: 'Cumpleaños',         color: '#EC4899' },
    { id: 'fechas',     label: 'Fechas Importantes', color: '#0891B2' },
    { id: 'personal',   label: 'Personal',           color: '#7C3AED' },
    { id: 'otros',      label: 'Otros',              color: '#64748B' }
  ];

  const MONTHS_ES = [
    'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
    'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'
  ];

  const MONTHS_SHORT_ES = [
    'ene', 'feb', 'mar', 'abr', 'may', 'jun',
    'jul', 'ago', 'sep', 'oct', 'nov', 'dic'
  ];

  const WEEKDAYS_ES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

  const LATAM_CURRENCIES = [
    { code: 'VES', name: 'Bolívar venezolano',  country: 'Venezuela',                       symbol: 'Bs.', locale: 'es-VE', defaultRate: 50,    decimals: 2 },
    { code: 'ARS', name: 'Peso argentino',      country: 'Argentina',                       symbol: 'ARS', locale: 'es-AR', defaultRate: 1000,  decimals: 2 },
    { code: 'BOB', name: 'Boliviano',           country: 'Bolivia',                         symbol: 'Bs',  locale: 'es-BO', defaultRate: 6.91,  decimals: 2 },
    { code: 'BRL', name: 'Real brasileño',      country: 'Brasil',                          symbol: 'R$',  locale: 'pt-BR', defaultRate: 5.8,   decimals: 2 },
    { code: 'CLP', name: 'Peso chileno',        country: 'Chile',                           symbol: 'CLP', locale: 'es-CL', defaultRate: 970,   decimals: 0 },
    { code: 'COP', name: 'Peso colombiano',     country: 'Colombia',                        symbol: 'COP', locale: 'es-CO', defaultRate: 4200,  decimals: 0 },
    { code: 'CRC', name: 'Colón costarricense', country: 'Costa Rica',                      symbol: '₡',   locale: 'es-CR', defaultRate: 510,   decimals: 2 },
    { code: 'CUP', name: 'Peso cubano',         country: 'Cuba',                            symbol: 'CUP', locale: 'es-CU', defaultRate: 24,    decimals: 2 },
    { code: 'DOP', name: 'Peso dominicano',     country: 'Rep. Dominicana',                 symbol: 'RD$', locale: 'es-DO', defaultRate: 60,    decimals: 2 },
    { code: 'GTQ', name: 'Quetzal',             country: 'Guatemala',                       symbol: 'Q',   locale: 'es-GT', defaultRate: 7.75,  decimals: 2 },
    { code: 'HNL', name: 'Lempira',             country: 'Honduras',                        symbol: 'L',   locale: 'es-HN', defaultRate: 25.3,  decimals: 2 },
    { code: 'HTG', name: 'Gourde haitiano',     country: 'Haití',                           symbol: 'G',   locale: 'fr-HT', defaultRate: 131,   decimals: 2 },
    { code: 'MXN', name: 'Peso mexicano',       country: 'México',                          symbol: 'MX$', locale: 'es-MX', defaultRate: 20,    decimals: 2 },
    { code: 'NIO', name: 'Córdoba',             country: 'Nicaragua',                       symbol: 'C$',  locale: 'es-NI', defaultRate: 36.8,  decimals: 2 },
    { code: 'PAB', name: 'Balboa',              country: 'Panamá',                          symbol: 'B/.', locale: 'es-PA', defaultRate: 1,     decimals: 2 },
    { code: 'PEN', name: 'Sol peruano',         country: 'Perú',                            symbol: 'S/',  locale: 'es-PE', defaultRate: 3.75,  decimals: 2 },
    { code: 'PYG', name: 'Guaraní',             country: 'Paraguay',                        symbol: '₲',   locale: 'es-PY', defaultRate: 7800,  decimals: 0 },
    { code: 'UYU', name: 'Peso uruguayo',       country: 'Uruguay',                         symbol: '$U',  locale: 'es-UY', defaultRate: 43,    decimals: 2 },
    { code: 'USD', name: 'Dólar estadounidense',country: 'EE. UU. / EC / SV / PA / PR',     symbol: '$',   locale: 'en-US', defaultRate: 1,     decimals: 2 }
  ];

  const LATAM_CURRENCY_MAP = Object.fromEntries(LATAM_CURRENCIES.map((c) => [c.code, c]));

  const DEFAULT_SETTINGS = {
    displayCurrency: 'USD', // Código ISO visible (compat: 'LOCAL' se normaliza a localCurrency)
    secondaryCurrency: 'AUTO', // 'AUTO' | 'NONE' | código ISO de LATAM_CURRENCIES
    localCurrency: 'VES',   // ISO code de LATAM_CURRENCIES
    localCode: 'Bs.',       // Símbolo/etiqueta editable de la moneda local
    exchangeRate: 50,       // Tasa de la moneda local (1 USD = exchangeRate)
    currencyRates: {},      // Tasas personalizadas por código ISO { MXN: 20, ... }
    showSecondary: true,
    theme: 'light',         // 'light' por defecto ('auto' | 'light' | 'dark')
    notifBills: true,
    notifEvents: true,
    notifLicense: true,
    demoDismissed: false,
    lastBackupAt: null
  };

  const DEFAULT_BUDGETS = {
    hogar: 0,
    pareja: 0,
    hijos: 0,
    personal: 0,
    otros: 0
  };

  /* ------------------------------------------------------------------------
     3. ESTADO EN MEMORIA
     ------------------------------------------------------------------------- */
  const state = {
    license: null,
    trial: null,         // { startDate, endDate, daysTotal }
    accessMode: 'trial', // 'trial' | 'license'
    licenseStatus: null, // { valid, isTrial, expired, remainingDays, reason }
    dataLoaded: false,
    transactions: [],
    events: [],
    budgets: { ...DEFAULT_BUDGETS },
    settings: { ...DEFAULT_SETTINGS },
    currencyFormLocal: null,
    currencyDraftRates: null,
    notifiedKeys: {},
    activeTab: 'inicio',
    currentMonth: { year: new Date().getFullYear(), month: new Date().getMonth() }, // 0-indexed month
    dashTxFilter: 'all',
    calFilter: 'all',
    calSelectedDate: null,
    eventsKindFilter: 'all',
    eventsSearch: '',
    pendingBackup: null,
    deferredInstallPrompt: null,
    swRegistration: null,
    confirmCallback: null,
    notifTimerId: null
  };

  /* ------------------------------------------------------------------------
     4. UTILIDADES DE FECHA (LOCAL, SIN DESFASES UTC), FORMATO Y SEGURIDAD
     ------------------------------------------------------------------------- */
  const pad2 = (n) => String(n).padStart(2, '0');

  function getTodayLocalStr() {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function toDateStr(year, month0, day) {
    return `${year}-${pad2(month0 + 1)}-${pad2(day)}`;
  }

  function parseDateStr(str) {
    if (typeof str !== 'string') return null;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str.trim());
    if (!match) return null;
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
    return { year: y, month: m - 1, day: d, date: dt };
  }

  function diffDaysLocal(fromStr, toStr) {
    const a = parseDateStr(fromStr);
    const b = parseDateStr(toStr);
    if (!a || !b) return 0;
    const utcA = Date.UTC(a.year, a.month, a.day);
    const utcB = Date.UTC(b.year, b.month, b.day);
    return Math.round((utcB - utcA) / 86400000);
  }

  function daysInMonth(year, month0) {
    return new Date(year, month0 + 1, 0).getDate();
  }

  function monthKeyOf(year, month0) {
    return `${year}-${pad2(month0 + 1)}`;
  }

  function formatMonthTitle(year, month0) {
    return `${MONTHS_ES[month0]} ${year}`;
  }

  function formatShortDate(dateStr) {
    const p = parseDateStr(dateStr);
    if (!p) return dateStr || '';
    return `${p.day} ${MONTHS_SHORT_ES[p.month]}`;
  }

  function formatFullDate(dateStr) {
    const p = parseDateStr(dateStr);
    if (!p) return dateStr || '';
    return `${WEEKDAYS_ES[p.date.getDay()]} ${p.day} de ${MONTHS_ES[p.month]} de ${p.year}`;
  }

  function formatCountdown(days) {
    if (days === 0) return { label: '¡Hoy!', cls: 'tag-urgent' };
    if (days === 1) return { label: 'Mañana', cls: 'tag-soon' };
    if (days > 1 && days <= 3) return { label: `En ${days} días`, cls: 'tag-soon' };
    if (days > 3) return { label: `En ${days} días`, cls: '' };
    if (days === -1) return { label: 'Ayer', cls: 'tag-urgent' };
    return { label: `Hace ${Math.abs(days)} días`, cls: '' };
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function generateId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `id-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
  }

  function getLocalCurrencyInfo() {
    return LATAM_CURRENCY_MAP[state.settings.localCurrency] || LATAM_CURRENCY_MAP.VES;
  }

  function isValidCurrencyCode(code) {
    return Boolean(code && Object.prototype.hasOwnProperty.call(LATAM_CURRENCY_MAP, code));
  }

  function normalizeCurrencyCode(code, fallback = 'USD') {
    if (code === 'LOCAL') return getLocalCurrencyInfo().code;
    if (isValidCurrencyCode(code)) return code;
    if (isValidCurrencyCode(fallback)) return fallback;
    return 'USD';
  }

  function getCurrencyInfo(code) {
    return LATAM_CURRENCY_MAP[normalizeCurrencyCode(code, 'USD')] || LATAM_CURRENCY_MAP.USD;
  }

  function getDisplayCurrencyCode() {
    return normalizeCurrencyCode(state.settings.displayCurrency, 'USD');
  }

  function getDefaultSecondaryCurrencyCode(primaryCode = getDisplayCurrencyCode()) {
    if (primaryCode !== 'USD') return 'USD';
    const localCode = getLocalCurrencyInfo().code;
    return localCode !== 'USD' ? localCode : null;
  }

  function getSecondaryCurrencyCode() {
    const raw = state.settings.secondaryCurrency;
    const primaryCode = getDisplayCurrencyCode();
    if (raw === 'NONE') return null;
    if (!raw || raw === 'AUTO') {
      const fallback = getDefaultSecondaryCurrencyCode(primaryCode);
      return fallback && fallback !== primaryCode ? fallback : null;
    }
    if (!isValidCurrencyCode(raw)) {
      const fallback = getDefaultSecondaryCurrencyCode(primaryCode);
      return fallback && fallback !== primaryCode ? fallback : null;
    }
    return raw !== primaryCode ? raw : null;
  }

  function getRateForCurrency(code) {
    const resolved = normalizeCurrencyCode(code, 'USD');
    if (resolved === 'USD') return 1;
    if (resolved === getLocalCurrencyInfo().code) {
      const localRate = Number(state.settings.exchangeRate);
      if (Number.isFinite(localRate) && localRate > 0) return localRate;
    }
    const rates = state.settings.currencyRates;
    if (rates && typeof rates === 'object') {
      const custom = Number(rates[resolved]);
      if (Number.isFinite(custom) && custom > 0) return custom;
    }
    const info = LATAM_CURRENCY_MAP[resolved];
    return info ? Math.max(0.0001, Number(info.defaultRate) || 1) : 1;
  }

  function toUsdBase(amount, currency, rate) {
    const num = Number(amount) || 0;
    const resolved = normalizeCurrencyCode(currency, 'USD');
    if (resolved === 'USD') return num;
    const r = Number.isFinite(Number(rate)) && Number(rate) > 0
      ? Number(rate)
      : getRateForCurrency(resolved);
    return num / r;
  }

  function convertFromUsd(usdAmount, targetCurrency = null) {
    const num = Number(usdAmount) || 0;
    const code = targetCurrency ? normalizeCurrencyCode(targetCurrency, 'USD') : getDisplayCurrencyCode();
    if (code === 'USD') return num;
    return num * getRateForCurrency(code);
  }

  function getCurrencyButtonLabel(currency = null) {
    const code = currency ? normalizeCurrencyCode(currency, 'USD') : getDisplayCurrencyCode();
    if (code === 'USD') return 'USD';
    const info = LATAM_CURRENCY_MAP[code] || LATAM_CURRENCY_MAP.USD;
    if (code === getLocalCurrencyInfo().code) {
      return String(state.settings.localCode || '').trim() || info.symbol;
    }
    return code;
  }

  function formatCurrencyValue(amount, currency = null) {
    const code = currency ? normalizeCurrencyCode(currency, 'USD') : getDisplayCurrencyCode();
    const info = LATAM_CURRENCY_MAP[code] || LATAM_CURRENCY_MAP.USD;
    const val = Number(amount) || 0;
    const abs = Math.abs(val);
    const sign = val < -0.004 ? '-' : '';
    if (code === 'USD') {
      const formatted = abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      return `${sign}$${formatted}`;
    }
    const isLocal = code === getLocalCurrencyInfo().code;
    const label = isLocal
      ? (String(state.settings.localCode || '').trim() || info.symbol)
      : info.symbol;
    const decimals = info.decimals ?? 2;
    const formatted = abs.toLocaleString(info.locale || 'es-VE', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
    return `${sign}${formatted} ${label}`;
  }

  function formatMoney(usdAmount, currency = null) {
    const code = currency ? normalizeCurrencyCode(currency, 'USD') : getDisplayCurrencyCode();
    return formatCurrencyValue(convertFromUsd(usdAmount, code), code);
  }

  function formatAltMoney(usdAmount) {
    const alt = getSecondaryCurrencyCode();
    if (!alt) return '';
    return `≈ ${formatMoney(usdAmount, alt)}`;
  }

  function buildEffectiveRates() {
    const rates = {};
    for (const c of LATAM_CURRENCIES) {
      if (c.code === 'USD') continue;
      rates[c.code] = Number(getRateForCurrency(c.code).toFixed(6));
    }
    return rates;
  }

  function populateLocalCurrencySelect() {
    const sel = document.getElementById('setting-local-currency');
    if (!sel) return;
    sel.innerHTML = LATAM_CURRENCIES.map((c) =>
      `<option value="${c.code}">${c.code} — ${escapeHtml(c.name)} (${escapeHtml(c.country)})</option>`
    ).join('');
  }

  function populateCurrencySelect(selectId, includeNone = false) {
    const sel = document.getElementById(selectId);
    if (!sel) return;
    const localInfo = getLocalCurrencyInfo();
    const ordered = [
      ...LATAM_CURRENCIES.filter((c) => c.code === 'USD'),
      ...LATAM_CURRENCIES.filter((c) => c.code !== 'USD' && c.code === localInfo.code),
      ...LATAM_CURRENCIES.filter((c) => c.code !== 'USD' && c.code !== localInfo.code)
    ];
    const options = [];
    if (includeNone) options.push('<option value="NONE">Sin segunda moneda</option>');
    for (const c of ordered) {
      const isLocal = c.code === localInfo.code && c.code !== 'USD';
      const symbolText = isLocal ? (state.settings.localCode || c.symbol) : c.symbol;
      options.push(`<option value="${c.code}">${escapeHtml(c.code)} · ${escapeHtml(c.name)} (${escapeHtml(symbolText)})</option>`);
    }
    sel.innerHTML = options.join('');
  }

  function populateEntryCurrencySelect(selectId) {
    const sel = document.getElementById(selectId);
    if (!sel) return;
    const previousValue = sel.value;
    const localInfo = getLocalCurrencyInfo();
    const localLabel = state.settings.localCode || localInfo.symbol;
    const localOption = localInfo.code !== 'USD'
      ? `<option value="${localInfo.code}">${escapeHtml(localInfo.code)} · ${escapeHtml(localInfo.name)} (${escapeHtml(localLabel)})</option>`
      : '';
    const others = LATAM_CURRENCIES.filter((c) => c.code !== 'USD' && c.code !== localInfo.code);
    sel.innerHTML = `
      <option value="USD">USD · Dólar estadounidense ($)</option>
      ${localOption}
      <optgroup label="Otras monedas de Latinoamérica">
        ${others.map((c) => `<option value="${c.code}">${escapeHtml(c.code)} · ${escapeHtml(c.name)} (${escapeHtml(c.symbol)})</option>`).join('')}
      </optgroup>
    `;
    if (previousValue) {
      const resolved = normalizeCurrencyCode(previousValue, 'USD');
      if (Array.from(sel.options).some((option) => option.value === resolved)) {
        sel.value = resolved;
      }
    }
  }

  function renderCurrencyRatesList(localCode, ratesSnapshot = null) {
    const el = document.getElementById('currency-rates-list');
    if (!el) return;
    const localInfo = LATAM_CURRENCY_MAP[localCode] || getLocalCurrencyInfo();
    const snapshot = ratesSnapshot || state.currencyDraftRates || buildEffectiveRates();
    const others = LATAM_CURRENCIES.filter((c) => c.code !== 'USD' && c.code !== localInfo.code);
    if (others.length === 0) {
      el.innerHTML = '<span class="muted micro-text">No hay otras monedas para configurar.</span>';
      return;
    }
    el.innerHTML = others.map((c) => {
      const savedRate = Number(snapshot[c.code]);
      const rate = Number.isFinite(savedRate) && savedRate > 0 ? savedRate : getRateForCurrency(c.code);
      return `
        <label class="rate-row" for="rate-input-${c.code}">
          <span class="rate-currency">
            <strong>${escapeHtml(c.code)}</strong>
            <small>${escapeHtml(c.name)}</small>
          </span>
          <span class="rate-input-wrap">
            <span class="muted micro-text">1 USD =</span>
            <input type="number" id="rate-input-${c.code}" data-rate-currency="${c.code}" step="0.0001" min="0.0001" inputmode="decimal" value="${Number(rate.toFixed(4))}" aria-label="Tasa de cambio de ${escapeHtml(c.code)}" />
          </span>
        </label>`;
    }).join('');
  }

  function collectCurrencyRatesDraft(localCode) {
    const draft = buildEffectiveRates();
    if (state.currencyDraftRates && typeof state.currencyDraftRates === 'object') {
      for (const [code, rawVal] of Object.entries(state.currencyDraftRates)) {
        const val = Number(rawVal);
        if (isValidCurrencyCode(code) && code !== 'USD' && Number.isFinite(val) && val > 0) {
          draft[code] = val;
        }
      }
    }
    const localRateInput = document.getElementById('setting-exchange-rate');
    if (localCode && localCode !== 'USD' && localRateInput) {
      const localVal = Number(localRateInput.value);
      if (Number.isFinite(localVal) && localVal > 0) draft[localCode] = localVal;
    }
    document.querySelectorAll('#currency-rates-list [data-rate-currency]').forEach((input) => {
      const code = input.dataset.rateCurrency;
      const val = Number(input.value);
      if (isValidCurrencyCode(code) && code !== 'USD' && Number.isFinite(val) && val > 0) {
        draft[code] = val;
      }
    });
    return draft;
  }

  function syncCurrencyOptionLabels() {
    populateCurrencySelect('setting-display-currency', false);
    populateCurrencySelect('setting-secondary-currency', true);
    populateEntryCurrencySelect('tx-currency');
    populateEntryCurrencySelect('event-currency');
  }

  /* ------------------------------------------------------------------------
     5. BASE DE DATOS LOCAL (IndexedDB + Fallback localStorage)
     ------------------------------------------------------------------------- */
  class RespiroDB {
    constructor() {
      this.db = null;
      this.useFallback = false;
    }

    async open() {
      if (this.db) return this.db;
      if (!('indexedDB' in window)) {
        this.useFallback = true;
        return null;
      }
      return new Promise((resolve) => {
        try {
          const req = indexedDB.open(DB_NAME, DB_VERSION);
          req.onupgradeneeded = (event) => {
            const db = event.target.result;
            if (!db.objectStoreNames.contains('transactions')) {
              db.createObjectStore('transactions', { keyPath: 'id' });
            }
            if (!db.objectStoreNames.contains('events')) {
              db.createObjectStore('events', { keyPath: 'id' });
            }
            if (!db.objectStoreNames.contains('budgets')) {
              db.createObjectStore('budgets', { keyPath: 'category' });
            }
            if (!db.objectStoreNames.contains('meta')) {
              db.createObjectStore('meta', { keyPath: 'key' });
            }
          };
          req.onsuccess = () => {
            this.db = req.result;
            resolve(this.db);
          };
          req.onerror = () => {
            this.useFallback = true;
            resolve(null);
          };
        } catch (_err) {
          this.useFallback = true;
          resolve(null);
        }
      });
    }

    readFallback() {
      try {
        const raw = localStorage.getItem(FALLBACK_LS_KEY);
        if (raw) return JSON.parse(raw);
      } catch (_e) { /* noop */ }
      return { transactions: {}, events: {}, budgets: {}, meta: {} };
    }

    writeFallback(data) {
      try {
        localStorage.setItem(FALLBACK_LS_KEY, JSON.stringify(data));
      } catch (_e) { /* noop */ }
    }

    async getAll(storeName) {
      await this.open();
      if (this.useFallback) {
        const data = this.readFallback();
        return Object.values(data[storeName] || {});
      }
      return new Promise((resolve) => {
        const tx = this.db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => resolve([]);
      });
    }

    async get(storeName, key) {
      await this.open();
      if (this.useFallback) {
        const data = this.readFallback();
        return (data[storeName] && data[storeName][key]) || null;
      }
      return new Promise((resolve) => {
        const tx = this.db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    }

    async put(storeName, value) {
      await this.open();
      if (this.useFallback) {
        const data = this.readFallback();
        if (!data[storeName]) data[storeName] = {};
        const key = storeName === 'budgets' ? value.category : (storeName === 'meta' ? value.key : value.id);
        data[storeName][key] = value;
        this.writeFallback(data);
        return value;
      }
      return new Promise((resolve, reject) => {
        const tx = this.db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).put(value);
        tx.oncomplete = () => resolve(value);
        tx.onerror = () => reject(tx.error);
      });
    }

    async delete(storeName, key) {
      await this.open();
      if (this.useFallback) {
        const data = this.readFallback();
        if (data[storeName]) delete data[storeName][key];
        this.writeFallback(data);
        return;
      }
      return new Promise((resolve, reject) => {
        const tx = this.db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }

    async clearStore(storeName) {
      await this.open();
      if (this.useFallback) {
        const data = this.readFallback();
        data[storeName] = {};
        this.writeFallback(data);
        return;
      }
      return new Promise((resolve, reject) => {
        const tx = this.db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }
  }

  const db = new RespiroDB();

  /* ------------------------------------------------------------------------
     6. SISTEMA DE LICENCIAMIENTO Y FIRMA CRIPTOGRÁFICA (Web Crypto API)
     ------------------------------------------------------------------------- */
  function canonicalLicensePayload(license) {
    // Orden determinista de claves (excluye `signature`) para que servidor y cliente coincidan siempre.
    const fields = ['email', 'endDate', 'issuedAt', 'licenseId', 'name', 'phone', 'startDate', 'v'];
    const ordered = {};
    for (const k of fields) {
      if (license[k] !== undefined && license[k] !== null) {
        ordered[k] = license[k];
      }
    }
    return JSON.stringify(ordered);
  }

  function base64ToBytes(b64) {
    const clean = String(b64).trim().replace(/\s+/g, '');
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  function bytesToBase64(bytes) {
    let binary = '';
    const arr = new Uint8Array(bytes);
    for (let i = 0; i < arr.length; i += 1) {
      binary += String.fromCharCode(arr[i]);
    }
    return btoa(binary);
  }

  function timingSafeEqualStr(a, b) {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i += 1) {
      diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }
    return diff === 0;
  }

  /**
   * Verifica la firma `license.signature` mediante Web Crypto API.
   * Soporta HMAC-SHA256 (secreto compartido) y ECDSA P-256 (clave pública SPKI).
   */
  async function verifySignature(license) {
    if (!license || typeof license.signature !== 'string' || !license.signature.trim()) {
      return { ok: false, reason: 'La licencia no incluye una firma válida.' };
    }

    // Validación básica de formato Base64
    let sigBytes;
    try {
      sigBytes = base64ToBytes(license.signature);
      if (sigBytes.length < 16) {
        return { ok: false, reason: 'El formato de la firma es demasiado corto.' };
      }
    } catch (_e) {
      return { ok: false, reason: 'La firma no está codificada correctamente en Base64.' };
    }

    const hasHmacSecret = Boolean(LICENSE_CONFIG.hmacSecret && LICENSE_CONFIG.hmacSecret.trim());
    const hasPublicKey = Boolean(LICENSE_CONFIG.publicKeySpkiBase64 && LICENSE_CONFIG.publicKeySpkiBase64.trim());
    const shouldVerifyCrypto = LICENSE_CONFIG.strictSignatureCheck || hasHmacSecret || hasPublicKey;

    if (!shouldVerifyCrypto) {
      return { ok: true, mode: 'format-only' };
    }

    if (!window.crypto || !window.crypto.subtle) {
      return { ok: false, reason: 'Este navegador no soporta Web Crypto API para validar la firma.' };
    }

    const enc = new TextEncoder();
    const payloadBytes = enc.encode(canonicalLicensePayload(license));

    try {
      if (LICENSE_CONFIG.signatureMode === 'ecdsa-spki') {
        if (!hasPublicKey) {
          return { ok: false, reason: 'Falta configurar `publicKeySpkiBase64` en LICENSE_CONFIG.' };
        }
        const spkiBytes = base64ToBytes(LICENSE_CONFIG.publicKeySpkiBase64);
        const pubKey = await crypto.subtle.importKey(
          'spki',
          spkiBytes,
          { name: 'ECDSA', namedCurve: 'P-256' },
          false,
          ['verify']
        );
        const valid = await crypto.subtle.verify(
          { name: 'ECDSA', hash: { name: 'SHA-256' } },
          pubKey,
          sigBytes,
          payloadBytes
        );
        return valid
          ? { ok: true, mode: 'ecdsa-spki' }
          : { ok: false, reason: 'La firma digital de la licencia no es válida.' };
      }

      // Modo HMAC-SHA256
      if (!hasHmacSecret) {
        return { ok: false, reason: 'Falta configurar `hmacSecret` en LICENSE_CONFIG.' };
      }
      const key = await crypto.subtle.importKey(
        'raw',
        enc.encode(LICENSE_CONFIG.hmacSecret),
        { name: 'HMAC', hash: { name: 'SHA-256' } },
        false,
        ['sign']
      );
      const computed = await crypto.subtle.sign('HMAC', key, payloadBytes);
      const expectedB64 = bytesToBase64(computed);
      const valid = timingSafeEqualStr(expectedB64, license.signature.trim());
      return valid
        ? { ok: true, mode: 'hmac' }
        : { ok: false, reason: 'La firma HMAC de la licencia no coincide. Verifica el archivo.' };
    } catch (_err) {
      return { ok: false, reason: 'No se pudo verificar criptográficamente la firma de la licencia.' };
    }
  }

  async function validateLicenseObject(license, inputEmail = null) {
    if (!license || typeof license !== 'object' || Array.isArray(license)) {
      return { valid: false, reason: 'El contenido no es un objeto JSON válido.' };
    }

    const required = ['v', 'licenseId', 'email', 'startDate', 'endDate', 'signature'];
    const missing = required.filter((field) => {
      const val = license[field];
      return val === undefined || val === null || (typeof val === 'string' && !val.trim());
    });
    if (missing.length > 0) {
      return { valid: false, reason: `Faltan campos requeridos en la licencia: ${missing.join(', ')}.` };
    }

    if (Number(license.v) !== 1) {
      return { valid: false, reason: `Versión de licencia no soportada (v=${license.v}).` };
    }

    const licEmail = String(license.email).trim().toLowerCase();
    if (inputEmail !== null) {
      const entered = String(inputEmail).trim().toLowerCase();
      if (!entered) {
        return { valid: false, reason: 'Ingresa el correo electrónico vinculado a tu licencia.' };
      }
      if (entered !== licEmail) {
        return { valid: false, reason: 'El correo ingresado no coincide con el correo vinculado a esta licencia.' };
      }
    }

    const startParsed = parseDateStr(license.startDate);
    const endParsed = parseDateStr(license.endDate);
    if (!startParsed || !endParsed) {
      return { valid: false, reason: 'Las fechas startDate o endDate no tienen formato válido (YYYY-MM-DD).' };
    }
    if (diffDaysLocal(license.startDate, license.endDate) < 0) {
      return { valid: false, reason: 'El rango de vigencia es inválido (endDate es anterior a startDate).' };
    }

    const sigCheck = await verifySignature(license);
    if (!sigCheck.ok) {
      return { valid: false, reason: sigCheck.reason };
    }

    const today = getTodayLocalStr();
    if (diffDaysLocal(today, license.startDate) > 0) {
      return {
        valid: false,
        expired: false,
        notStarted: true,
        reason: `Esta licencia aún no está vigente. Inicia el ${formatFullDate(license.startDate)}.`
      };
    }

    const remainingDays = diffDaysLocal(today, license.endDate);
    if (remainingDays < 0) {
      return {
        valid: false,
        expired: true,
        remainingDays: 0,
        reason: `Tu licencia venció el ${formatFullDate(license.endDate)}. Renueva o carga una nueva licencia para continuar.`
      };
    }

    return {
      valid: true,
      expired: false,
      remainingDays,
      signatureMode: sigCheck.mode,
      reason: ''
    };
  }

  async function saveActiveLicense(license) {
    state.license = license;
    try {
      localStorage.setItem(LICENSE_LS_KEY, JSON.stringify(license));
    } catch (_e) { /* noop */ }
    await db.put('meta', { key: 'license', value: license });
  }

  async function loadStoredLicense() {
    const metaRec = await db.get('meta', 'license');
    if (metaRec && metaRec.value) return metaRec.value;
    try {
      const mirror = localStorage.getItem(LICENSE_LS_KEY);
      if (mirror) {
        const parsed = JSON.parse(mirror);
        await db.put('meta', { key: 'license', value: parsed });
        return parsed;
      }
    } catch (_e) { /* noop */ }
    return null;
  }

  function addDaysLocalStr(dateStr, days) {
    const p = parseDateStr(dateStr);
    if (!p) return dateStr;
    const dt = new Date(p.year, p.month, p.day + days);
    return toDateStr(dt.getFullYear(), dt.getMonth(), dt.getDate());
  }

  async function loadOrInitTrial() {
    const metaRec = await db.get('meta', 'trial');
    if (metaRec && metaRec.value && parseDateStr(metaRec.value.startDate) && parseDateStr(metaRec.value.endDate)) {
      return metaRec.value;
    }
    try {
      const mirror = localStorage.getItem(TRIAL_LS_KEY);
      if (mirror) {
        const parsed = JSON.parse(mirror);
        if (parsed && parseDateStr(parsed.startDate) && parseDateStr(parsed.endDate)) {
          await db.put('meta', { key: 'trial', value: parsed });
          return parsed;
        }
      }
    } catch (_e) { /* noop */ }

    const today = getTodayLocalStr();
    const totalDays = Math.max(1, Number(LICENSE_CONFIG.defaultTrialDays) || 5);
    const trial = {
      startDate: today,
      endDate: addDaysLocalStr(today, totalDays),
      daysTotal: totalDays,
      createdAt: new Date().toISOString()
    };
    try {
      localStorage.setItem(TRIAL_LS_KEY, JSON.stringify(trial));
    } catch (_e) { /* noop */ }
    await db.put('meta', { key: 'trial', value: trial });
    return trial;
  }

  function evaluateTrial(trial) {
    const today = getTodayLocalStr();
    const remainingDays = diffDaysLocal(today, trial.endDate);
    if (remainingDays < 0) {
      return {
        valid: false,
        isTrial: true,
        expired: true,
        remainingDays: 0,
        reason: `Tu período de prueba de ${trial.daysTotal || 5} días finalizó el ${formatFullDate(trial.endDate)}. Activa tu archivo JSON de licencia para continuar.`
      };
    }
    return {
      valid: true,
      isTrial: true,
      expired: false,
      remainingDays,
      reason: ''
    };
  }

  function formatActiveDaysText(days) {
    if (days <= 0) return 'Último día activo';
    return `${days} ${days === 1 ? 'día activo' : 'días activos'}`;
  }

  async function evaluateCurrentAccess() {
    const storedLicense = await loadStoredLicense();
    if (storedLicense) {
      const validation = await validateLicenseObject(storedLicense);
      state.license = storedLicense;
      state.accessMode = 'license';
      state.licenseStatus = { ...validation, isTrial: false };
      return state.licenseStatus;
    }

    const trial = await loadOrInitTrial();
    state.license = null;
    state.trial = trial;
    state.accessMode = 'trial';
    state.licenseStatus = evaluateTrial(trial);
    return state.licenseStatus;
  }

  /* ------------------------------------------------------------------------
     7. MOTOR DE RECURRENCIA, EVENTOS Y PRESUPUESTOS
     ------------------------------------------------------------------------- */
  function getTransactionsForMonth(year, month0) {
    const targetKey = monthKeyOf(year, month0);
    const maxDay = daysInMonth(year, month0);
    const result = [];

    for (const tx of state.transactions) {
      if (!tx || !tx.date) continue;
      if (tx.recurring) {
        const startParsed = parseDateStr(tx.date);
        if (!startParsed) continue;
        const startKey = monthKeyOf(startParsed.year, startParsed.month);
        if (targetKey < startKey) continue;
        const day = Math.min(Math.max(1, Number(tx.recurringDay) || startParsed.day), maxDay);
        const occDate = toDateStr(year, month0, day);
        const isPaid = Array.isArray(tx.paidMonths) && tx.paidMonths.includes(targetKey);
        result.push({
          ...tx,
          masterId: tx.id,
          occurrenceDate: occDate,
          occurrenceMonthKey: targetKey,
          isRecurringOccurrence: true,
          isPaid
        });
      } else {
        if (tx.date.startsWith(targetKey)) {
          result.push({
            ...tx,
            masterId: tx.id,
            occurrenceDate: tx.date,
            occurrenceMonthKey: targetKey,
            isRecurringOccurrence: false,
            isPaid: true
          });
        }
      }
    }

    result.sort((a, b) => a.occurrenceDate.localeCompare(b.occurrenceDate) || (b.createdAt || '').localeCompare(a.createdAt || ''));
    return result;
  }

  function getEventOccurrenceInYear(ev, year) {
    const p = parseDateStr(ev.date);
    if (!p) return null;
    if (ev.annual || ev.kind === 'birthday') {
      const maxD = daysInMonth(year, p.month);
      const day = Math.min(p.day, maxD);
      const occDate = toDateStr(year, p.month, day);
      const age = ev.kind === 'birthday' ? Math.max(0, year - p.year) : null;
      return { occDate, age, year };
    }
    if (p.year === year) {
      return { occDate: ev.date, age: null, year };
    }
    return null;
  }

  function getEventsForMonth(year, month0) {
    const targetKey = monthKeyOf(year, month0);
    const items = [];
    for (const ev of state.events) {
      const occ = getEventOccurrenceInYear(ev, year);
      if (occ && occ.occDate.startsWith(targetKey)) {
        const linkedTx = state.transactions.find(
          (tx) => tx.linkedEventId === ev.id && tx.date && tx.date.startsWith(targetKey)
        );
        items.push({
          ...ev,
          occurrenceDate: occ.occDate,
          ageTurning: occ.age,
          isLinkedRegistered: Boolean(linkedTx),
          linkedTxId: linkedTx ? linkedTx.id : null
        });
      }
    }
    items.sort((a, b) => a.occurrenceDate.localeCompare(b.occurrenceDate));
    return items;
  }

  function getNextEventOccurrence(ev, fromStr = getTodayLocalStr()) {
    const fromP = parseDateStr(fromStr);
    if (!fromP) return null;
    const baseP = parseDateStr(ev.date);
    if (!baseP) return null;

    if (!ev.annual && ev.kind !== 'birthday') {
      const daysAway = diffDaysLocal(fromStr, ev.date);
      return { occDate: ev.date, daysAway, age: null };
    }

    let occ = getEventOccurrenceInYear(ev, fromP.year);
    let daysAway = diffDaysLocal(fromStr, occ.occDate);
    if (daysAway < 0) {
      occ = getEventOccurrenceInYear(ev, fromP.year + 1);
      daysAway = diffDaysLocal(fromStr, occ.occDate);
    }
    return { occDate: occ.occDate, daysAway, age: occ.age };
  }

  function getUpcomingItems(limit = 3, maxDays = 60) {
    const today = getTodayLocalStr();
    const todayP = parseDateStr(today);
    const items = [];

    // Eventos (cumpleaños y fechas importantes)
    for (const ev of state.events) {
      const next = getNextEventOccurrence(ev, today);
      if (next && next.daysAway >= 0 && next.daysAway <= maxDays) {
        items.push({
          type: 'event',
          event: ev,
          date: next.occDate,
          daysAway: next.daysAway,
          age: next.age,
          title: ev.title,
          color: ev.kind === 'birthday' ? '#EC4899' : '#0891B2',
          icon: ev.kind === 'birthday' ? '🎂' : '★',
          subtitle: ev.kind === 'birthday'
            ? `Cumple ${next.age} años · ${formatShortDate(next.occDate)}`
            : `Fecha importante · ${formatShortDate(next.occDate)}`,
          amountUsd: Number(ev.estimatedBudgetUsd) || 0
        });
      }
    }

    // Gastos recurrentes no pagados próximos (mes actual y siguiente)
    const monthsToCheck = [
      { year: todayP.year, month: todayP.month },
      todayP.month === 11
        ? { year: todayP.year + 1, month: 0 }
        : { year: todayP.year, month: todayP.month + 1 }
    ];

    for (const ym of monthsToCheck) {
      const list = getTransactionsForMonth(ym.year, ym.month);
      for (const tx of list) {
        if (tx.type !== 'expense' || !tx.isRecurringOccurrence || tx.isPaid) continue;
        const dAway = diffDaysLocal(today, tx.occurrenceDate);
        if (dAway >= 0 && dAway <= maxDays) {
          const cat = CATEGORIES[tx.category] || CATEGORIES.otros;
          items.push({
            type: 'bill',
            tx,
            date: tx.occurrenceDate,
            daysAway: dAway,
            title: tx.title,
            color: cat.color,
            icon: cat.icon,
            subtitle: `Pago fijo · ${cat.label} · ${formatShortDate(tx.occurrenceDate)}`,
            amountUsd: Number(tx.amountUsd) || 0
          });
        }
      }
    }

    items.sort((a, b) => a.daysAway - b.daysAway || a.title.localeCompare(b.title));
    return limit ? items.slice(0, limit) : items;
  }

  /* ------------------------------------------------------------------------
     8. NOTIFICACIONES MÓVILES (Notifications API + Service Worker)
     ------------------------------------------------------------------------- */
  function buildActiveAlerts() {
    const today = getTodayLocalStr();
    const alerts = [];

    // 1) Licencia o prueba por vencer (<= 3 días)
    if (state.settings.notifLicense && state.licenseStatus && state.licenseStatus.valid) {
      const days = state.licenseStatus.remainingDays;
      const isTrial = Boolean(state.licenseStatus.isTrial);
      if (days <= LICENSE_CONFIG.warningDaysThreshold) {
        const label = isTrial ? 'prueba gratuita' : 'licencia';
        const msg = days === 0
          ? `Hoy es el último día de tu ${label}. Activa tu licencia JSON.`
          : days === 1
            ? `Tu ${label} vence mañana. Activa tu licencia en Ajustes.`
            : `Tu ${label} vence en ${days} días. Activa tu licencia en Ajustes.`;
        alerts.push({
          key: `${isTrial ? 'trial' : 'license'}-${today}-${days}`,
          title: isTrial ? 'Período de prueba por vencer' : 'Licencia próxima a vencer',
          body: msg,
          tab: 'ajustes',
          date: today,
          tag: 'respiro-license',
          priority: 'urgent',
          icon: '🔑',
          color: '#D97706'
        });
      }
    }

    // 2) Pagos / gastos que vencen hoy o mañana
    if (state.settings.notifBills) {
      const bills = getUpcomingItems(null, 1).filter((i) => i.type === 'bill');
      for (const b of bills) {
        const whenText = b.daysAway === 0 ? 'vence hoy' : 'vence mañana';
        alerts.push({
          key: `bill-${b.tx.masterId}-${b.date}-${today}`,
          title: `Pago próximo: ${b.title}`,
          body: `${formatMoney(b.amountUsd)} ${whenText} (${formatShortDate(b.date)}).`,
          tab: 'calendario',
          date: b.date,
          tag: `respiro-bill-${b.tx.masterId}`,
          priority: b.daysAway === 0 ? 'urgent' : 'soon',
          icon: '💳',
          color: b.color
        });
      }
    }

    // 3) Cumpleaños y fechas importantes (3 días antes y el mismo día)
    if (state.settings.notifEvents) {
      const upcomingEv = getUpcomingItems(null, 3).filter((i) => i.type === 'event' && (i.daysAway === 0 || i.daysAway === 3));
      for (const evItem of upcomingEv) {
        const isBirthday = evItem.event.kind === 'birthday';
        const heading = isBirthday
          ? (evItem.daysAway === 0 ? `¡Hoy es el cumpleaños de ${evItem.title}!` : `Cumpleaños en 3 días: ${evItem.title}`)
          : (evItem.daysAway === 0 ? `Hoy: ${evItem.title}` : `En 3 días: ${evItem.title}`);
        const extra = evItem.amountUsd > 0 ? ` · Presupuesto: ${formatMoney(evItem.amountUsd)}` : '';
        const ageTxt = isBirthday && evItem.age !== null ? `Cumple ${evItem.age} años` : 'Fecha importante';
        alerts.push({
          key: `event-${evItem.event.id}-${evItem.date}-${evItem.daysAway}`,
          title: heading,
          body: `${ageTxt} (${formatShortDate(evItem.date)})${extra}.`,
          tab: 'fechas',
          date: evItem.date,
          tag: `respiro-event-${evItem.event.id}-${evItem.daysAway}`,
          priority: evItem.daysAway === 0 ? 'urgent' : 'soon',
          icon: isBirthday ? '🎂' : '★',
          color: evItem.color
        });
      }
    }

    return alerts;
  }

  async function dispatchBrowserNotification(alert) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return false;
    try {
      if (state.swRegistration && typeof state.swRegistration.showNotification === 'function') {
        await state.swRegistration.showNotification(alert.title, {
          body: alert.body,
          icon: './icons/icon-192.png',
          badge: './icons/icon-192.png',
          tag: alert.tag || 'respiro-alert',
          vibrate: [120, 60, 120],
          data: { tab: alert.tab || 'inicio', date: alert.date || null }
        });
        return true;
      }
      new Notification(alert.title, {
        body: alert.body,
        icon: './icons/icon-192.png',
        tag: alert.tag || 'respiro-alert'
      });
      return true;
    } catch (_err) {
      return false;
    }
  }

  async function checkAndTriggerNotifications() {
    const alerts = buildActiveAlerts();
    const badge = document.getElementById('alerts-badge');
    if (badge) badge.classList.toggle('hidden', alerts.length === 0);

    if (!('Notification' in window) || Notification.permission !== 'granted') return;

    let changed = false;
    for (const alert of alerts) {
      if (!state.notifiedKeys[alert.key]) {
        const sent = await dispatchBrowserNotification(alert);
        if (sent) {
          state.notifiedKeys[alert.key] = Date.now();
          changed = true;
        }
      }
    }

    if (changed) {
      // Limpia claves muy antiguas (> 45 días)
      const cutoff = Date.now() - 45 * 86400000;
      for (const k of Object.keys(state.notifiedKeys)) {
        if (state.notifiedKeys[k] < cutoff) delete state.notifiedKeys[k];
      }
      await db.put('meta', { key: 'notifiedKeys', value: state.notifiedKeys });
    }
  }

  function updateNotificationPermissionUI() {
    const pill = document.getElementById('notif-permission-pill');
    const btn = document.getElementById('request-notif-btn');
    if (!pill || !btn) return;

    if (!('Notification' in window)) {
      pill.textContent = 'No disponible';
      pill.className = 'status-pill status-danger';
      btn.disabled = true;
      return;
    }

    const perm = Notification.permission;
    if (perm === 'granted') {
      pill.textContent = 'Activas';
      pill.className = 'status-pill status-ok';
      btn.textContent = 'Permiso activo';
      btn.disabled = true;
    } else if (perm === 'denied') {
      pill.textContent = 'Bloqueadas';
      pill.className = 'status-pill status-danger';
      btn.textContent = 'Bloqueado en navegador';
      btn.disabled = true;
    } else {
      pill.textContent = 'Sin permiso';
      pill.className = 'status-pill status-warn';
      btn.textContent = 'Solicitar permiso';
      btn.disabled = false;
    }
  }

  /* ------------------------------------------------------------------------
     9. TEMA CLARO / OSCURO / AUTO
     ------------------------------------------------------------------------- */
  function applyTheme(theme = state.settings.theme) {
    document.documentElement.setAttribute('data-theme', theme);
    const metaTheme = document.getElementById('meta-theme-color');
    const isDark = theme === 'dark' || (theme === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (metaTheme) metaTheme.setAttribute('content', isDark ? '#0C1413' : '#0F766E');

    const icon = document.getElementById('theme-icon');
    if (icon) {
      icon.innerHTML = isDark
        ? '<circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/>'
        : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z"/>';
    }

    document.querySelectorAll('#theme-selector button').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.themeChoice === theme);
    });
  }

  /* ------------------------------------------------------------------------
     10. TOASTS, MODALES Y CONFIRMACIÓN
     ------------------------------------------------------------------------- */
  function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.22s ease';
      setTimeout(() => toast.remove(), 240);
    }, 3200);
  }

  function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('hidden');
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('hidden');
  }

  function askConfirm(title, message, onConfirm, okLabel = 'Confirmar') {
    document.getElementById('confirm-title').textContent = title;
    document.getElementById('confirm-message').textContent = message;
    document.getElementById('confirm-ok-btn').textContent = okLabel;
    state.confirmCallback = onConfirm;
    openModal('confirm-modal');
  }

  /* ------------------------------------------------------------------------
     11. RENDERIZADO PRINCIPAL
     ------------------------------------------------------------------------- */
  function switchTab(tab) {
    const valid = ['inicio', 'calendario', 'fechas', 'ajustes'];
    const target = valid.includes(tab) ? tab : 'inicio';
    state.activeTab = target;

    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    const viewEl = document.getElementById(`view-${target}`);
    if (viewEl) viewEl.classList.add('active');

    document.querySelectorAll('.bottom-nav .nav-item').forEach((btn) => {
      const active = btn.dataset.nav === target;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-current', active ? 'page' : 'false');
    });

    const titles = {
      inicio: 'Inicio',
      calendario: 'Calendario',
      fechas: 'Fechas',
      ajustes: 'Ajustes'
    };
    document.getElementById('header-title').textContent = titles[target];
    document.getElementById('fab-btn').classList.toggle('hidden', target === 'ajustes');

    if (target === 'inicio') renderDashboard();
    if (target === 'calendario') renderCalendar();
    if (target === 'fechas') renderEventsView();
    if (target === 'ajustes') renderSettings();

    document.getElementById('app-main').scrollTo?.({ top: 0, behavior: 'auto' });
    window.scrollTo(0, 0);
  }

  function renderHeader() {
    const isTrial = Boolean(state.licenseStatus?.isTrial);
    const name = state.license?.name
      ? `Hola, ${state.license.name}`
      : (isTrial ? `Prueba gratuita · ${formatActiveDaysText(state.licenseStatus.remainingDays)}` : 'Presupuesto y agenda');
    document.getElementById('header-subtitle').textContent = name;
    const primaryCode = getDisplayCurrencyCode();
    const secondaryCode = getSecondaryCurrencyCode();
    const toggleBtn = document.getElementById('currency-toggle-btn');
    toggleBtn.textContent = getCurrencyButtonLabel(primaryCode);
    toggleBtn.title = secondaryCode
      ? `Cambiar moneda visible a ${getCurrencyButtonLabel(secondaryCode)}`
      : `Moneda visible: ${primaryCode}`;
    toggleBtn.setAttribute('aria-label', `Cambiar moneda visible (actual: ${primaryCode})`);

    // Banner licencia o prueba por vencer
    const warnBanner = document.getElementById('license-warning-banner');
    if (state.licenseStatus && state.licenseStatus.valid && state.licenseStatus.remainingDays <= LICENSE_CONFIG.warningDaysThreshold) {
      const d = state.licenseStatus.remainingDays;
      const subject = isTrial ? 'Tu período de prueba' : 'Tu licencia';
      document.getElementById('license-warning-text').textContent =
        d === 0 ? `${subject} vence hoy. Activa tu licencia.`
          : d === 1 ? `${subject} vence mañana.`
            : `${subject} vence en ${d} días.`;
      warnBanner.classList.remove('hidden');
    } else {
      warnBanner.classList.add('hidden');
    }
  }

  function renderDashboard() {
    const { year, month } = state.currentMonth;
    document.getElementById('dash-month-label').textContent = formatMonthTitle(year, month);

    const monthTxs = getTransactionsForMonth(year, month);
    const monthEvents = getEventsForMonth(year, month);

    let totalIncomeUsd = 0;
    let totalExpenseUsd = 0;
    const catTotals = { hogar: 0, pareja: 0, hijos: 0, personal: 0, otros: 0 };

    for (const tx of monthTxs) {
      const usd = Number(tx.amountUsd) || 0;
      if (tx.type === 'income') {
        totalIncomeUsd += usd;
      } else {
        totalExpenseUsd += usd;
        const cKey = CATEGORIES[tx.category] ? tx.category : 'otros';
        catTotals[cKey] += usd;
      }
    }

    // Presupuesto estimado de regalos/celebraciones del mes aún no convertidos en gasto
    const pendingGiftBudgetUsd = monthEvents
      .filter((ev) => !ev.isLinkedRegistered && Number(ev.estimatedBudgetUsd) > 0)
      .reduce((acc, ev) => acc + Number(ev.estimatedBudgetUsd), 0);

    const balanceUsd = totalIncomeUsd - totalExpenseUsd;
    document.getElementById('dash-balance').textContent = formatMoney(balanceUsd);
    document.getElementById('dash-income').textContent = formatMoney(totalIncomeUsd);
    document.getElementById('dash-expense').textContent = formatMoney(totalExpenseUsd);

    const altEl = document.getElementById('dash-balance-alt');
    const primaryCode = getDisplayCurrencyCode();
    const secondaryCode = getSecondaryCurrencyCode();
    const showAlt = Boolean(state.settings.showSecondary) && Boolean(secondaryCode) && secondaryCode !== primaryCode;
    altEl.classList.toggle('hidden', !showAlt);
    altEl.textContent = showAlt ? formatAltMoney(balanceUsd) : '';

    const primaryInfo = getCurrencyInfo(primaryCode);
    const rateChip = document.getElementById('dash-rate-chip');
    if (primaryCode === 'USD') {
      rateChip.textContent = 'Moneda: USD';
    } else {
      const primaryRate = getRateForCurrency(primaryCode);
      const primaryLabel = getCurrencyButtonLabel(primaryCode);
      rateChip.textContent = `1 USD = ${Number(primaryRate).toLocaleString(primaryInfo.locale || 'es-VE', { maximumFractionDigits: 2 })} ${primaryLabel}`;
    }

    const committedEl = document.getElementById('dash-committed-note');
    if (pendingGiftBudgetUsd > 0) {
      const projected = balanceUsd - pendingGiftBudgetUsd;
      committedEl.textContent =
        `🎁 Presupuesto estimado en fechas este mes: ${formatMoney(pendingGiftBudgetUsd)} · Saldo proyectado: ${formatMoney(projected)}`;
      committedEl.classList.remove('hidden');
    } else {
      committedEl.classList.add('hidden');
    }

    // Starter card si está vacío
    const isEmpty = state.transactions.length === 0 && state.events.length === 0;
    document.getElementById('starter-card').classList.toggle('hidden', !isEmpty || state.settings.demoDismissed);

    // Próximos 3 eventos / vencimientos
    const upcoming = getUpcomingItems(3, 90);
    const upList = document.getElementById('dash-upcoming-list');
    if (upcoming.length === 0) {
      upList.innerHTML = '<div class="empty-state"><span>No tienes cumpleaños, fechas ni pagos fijos próximos.</span></div>';
    } else {
      upList.innerHTML = upcoming.map((item) => {
        const cd = formatCountdown(item.daysAway);
        const amountHtml = item.amountUsd > 0
          ? `<span class="item-amount tabular">${formatMoney(item.amountUsd)}</span>`
          : '';
        return `
          <button type="button" class="list-item" data-upcoming-type="${item.type}" data-upcoming-date="${item.date}" data-upcoming-id="${item.type === 'event' ? item.event.id : item.tx.masterId}">
            <span class="item-icon" style="background:${item.color}">${item.icon}</span>
            <div class="item-main">
              <span class="item-title">${escapeHtml(item.title)}</span>
              <span class="item-sub">${escapeHtml(item.subtitle)}</span>
            </div>
            <div class="item-right">
              <span class="tag ${cd.cls}">${cd.label}</span>
              ${amountHtml}
            </div>
          </button>`;
      }).join('');
    }

    // Barras de presupuesto por categoría
    const barsEl = document.getElementById('dash-budget-bars');
    barsEl.innerHTML = Object.values(CATEGORIES).map((cat) => {
      const spent = catTotals[cat.id] || 0;
      const limit = Number(state.budgets[cat.id]) || 0;
      if (limit <= 0) {
        return `
          <div class="budget-row">
            <div class="budget-row-top">
              <span class="budget-cat-name"><span class="color-dot" style="background:${cat.color}"></span>${cat.label}</span>
              <span class="tabular muted">${formatMoney(spent)} <small>(sin límite)</small></span>
            </div>
            <div class="progress-track"><div class="progress-fill" style="width:${spent > 0 ? 18 : 0}%; background:${cat.color}; opacity:0.45"></div></div>
          </div>`;
      }
      const pct = Math.round((spent / limit) * 100);
      const barClass = pct >= 100 ? 'progress-danger' : (pct >= 75 ? 'progress-warn' : 'progress-ok');
      const remaining = limit - spent;
      return `
        <div class="budget-row">
          <div class="budget-row-top">
            <span class="budget-cat-name"><span class="color-dot" style="background:${cat.color}"></span>${cat.label}</span>
            <span class="tabular"><strong>${formatMoney(spent)}</strong> <span class="muted">/ ${formatMoney(limit)}</span></span>
          </div>
          <div class="progress-track">
            <div class="progress-fill ${barClass}" style="width:${Math.min(100, pct)}%"></div>
          </div>
          <div class="budget-meta">
            <span>${pct}% usado</span>
            <span class="tabular">${remaining >= 0 ? `Quedan ${formatMoney(remaining)}` : `Excedido por ${formatMoney(Math.abs(remaining))}`}</span>
          </div>
        </div>`;
    }).join('');

    // Movimientos del mes
    const filteredTxs = monthTxs.filter((tx) => state.dashTxFilter === 'all' || tx.type === state.dashTxFilter);
    const txListEl = document.getElementById('dash-tx-list');
    if (filteredTxs.length === 0) {
      txListEl.innerHTML = '<div class="empty-state"><span>Sin movimientos registrados en este mes.</span></div>';
    } else {
      txListEl.innerHTML = filteredTxs
        .slice()
        .sort((a, b) => b.occurrenceDate.localeCompare(a.occurrenceDate))
        .map((tx) => renderTransactionItemHtml(tx))
        .join('');
    }
  }

  function renderTransactionItemHtml(tx, showPaidButton = false) {
    const isIncome = tx.type === 'income';
    const cat = CATEGORIES[tx.category] || CATEGORIES.otros;
    const iconBg = isIncome ? '#10B981' : cat.color;
    const iconChar = isIncome ? '↓' : cat.icon;
    const prefix = isIncome ? '+' : '-';
    const badges = [];
    if (tx.isRecurringOccurrence) {
      badges.push(`<span class="tag tag-primary">↻ Mensual</span>`);
      if (!isIncome) {
        badges.push(tx.isPaid
          ? `<span class="tag tag-ok">Pagado</span>`
          : `<span class="tag tag-soon">Pendiente</span>`);
      }
    }
    const altText = state.settings.showSecondary ? formatAltMoney(tx.amountUsd) : '';
    const altHtml = altText ? `<span class="item-alt tabular">${altText}</span>` : '';
    const origCode = tx.origCurrency ? normalizeCurrencyCode(tx.origCurrency, getDisplayCurrencyCode()) : null;
    const origAmountNum = Number(tx.origAmount);
    const showOrigTag = Boolean(origCode && origAmountNum > 0 && origCode !== getDisplayCurrencyCode());
    const origTag = showOrigTag
      ? `<span class="tag">Orig · ${escapeHtml(formatCurrencyValue(origAmountNum, origCode))}</span>`
      : '';

    const paidActionBtn = showPaidButton && tx.isRecurringOccurrence && !isIncome
      ? `<button type="button" class="btn btn-secondary btn-sm" data-toggle-paid="${tx.masterId}" data-paid-month="${tx.occurrenceMonthKey}">${tx.isPaid ? 'Marcar pendiente' : 'Marcar pagado'}</button>`
      : '';

    return `
      <div class="list-item" role="button" tabindex="0" data-edit-tx="${tx.masterId}">
        <span class="item-icon" style="background:${iconBg}">${iconChar}</span>
        <div class="item-main">
          <span class="item-title">${escapeHtml(tx.title)}</span>
          <span class="item-sub">
            <span>${isIncome ? 'Ingreso' : cat.label}</span> · <span>${formatShortDate(tx.occurrenceDate)}</span>
            ${badges.join('')}
            ${origTag}
          </span>
          ${paidActionBtn ? `<div class="day-item-actions">${paidActionBtn}</div>` : ''}
        </div>
        <div class="item-right">
          <span class="item-amount tabular ${isIncome ? 'income' : 'expense'}">${prefix}${formatMoney(tx.amountUsd)}</span>
          ${altHtml}
        </div>
      </div>`;
  }

  function renderCalendar() {
    const { year, month } = state.currentMonth;
    document.getElementById('cal-month-label').textContent = formatMonthTitle(year, month);

    // Filter chips
    const chipsEl = document.getElementById('cal-category-chips');
    chipsEl.innerHTML = CALENDAR_CATEGORIES.map((c) => {
      const dot = c.id === 'all' ? '' : `<span class="color-dot" style="background:${c.color}"></span>`;
      return `<button type="button" class="filter-chip ${state.calFilter === c.id ? 'active' : ''}" data-cal-filter="${c.id}">${dot}${c.label}</button>`;
    }).join('');

    // Legend
    document.getElementById('cal-legend').innerHTML = CALENDAR_CATEGORIES
      .filter((c) => c.id !== 'all')
      .map((c) => `<div class="legend-item"><span class="color-dot" style="background:${c.color}"></span><span>${c.label}</span></div>`)
      .join('');

    // Recopilar registros del mes por fecha
    const monthTxs = getTransactionsForMonth(year, month);
    const monthEvents = getEventsForMonth(year, month);
    const byDate = {};

    const addDot = (dateStr, color, filterId) => {
      if (state.calFilter !== 'all' && state.calFilter !== filterId) return;
      if (!byDate[dateStr]) byDate[dateStr] = [];
      byDate[dateStr].push(color);
    };

    let visibleCount = 0;
    let incUsd = 0;
    let expUsd = 0;

    for (const tx of monthTxs) {
      if (tx.type === 'income') {
        incUsd += Number(tx.amountUsd) || 0;
        if (state.calFilter === 'all') {
          addDot(tx.occurrenceDate, '#10B981', 'all');
          visibleCount += 1;
        }
      } else {
        expUsd += Number(tx.amountUsd) || 0;
        const cat = CATEGORIES[tx.category] || CATEGORIES.otros;
        if (state.calFilter === 'all' || state.calFilter === cat.id) {
          addDot(tx.occurrenceDate, cat.color, cat.id);
          visibleCount += 1;
        }
      }
    }

    for (const ev of monthEvents) {
      const fId = ev.kind === 'birthday' ? 'cumpleanos' : 'fechas';
      const color = ev.kind === 'birthday' ? '#EC4899' : '#0891B2';
      if (state.calFilter === 'all' || state.calFilter === fId) {
        addDot(ev.occurrenceDate, color, fId);
        visibleCount += 1;
      }
    }

    // Construir cuadrícula Lun-Dom
    const firstOfMonth = new Date(year, month, 1);
    const startOffset = (firstOfMonth.getDay() + 6) % 7; // 0 = Lun, 6 = Dom
    const totalDays = daysInMonth(year, month);
    const prevMonthYear = month === 0 ? year - 1 : year;
    const prevMonth0 = month === 0 ? 11 : month - 1;
    const prevTotalDays = daysInMonth(prevMonthYear, prevMonth0);
    const nextMonthYear = month === 11 ? year + 1 : year;
    const nextMonth0 = month === 11 ? 0 : month + 1;

    const cellsCount = Math.ceil((startOffset + totalDays) / 7) * 7;
    const todayStr = getTodayLocalStr();
    const cells = [];

    for (let i = 0; i < cellsCount; i += 1) {
      let cellDateStr;
      let dayNum;
      let isOther = false;

      if (i < startOffset) {
        dayNum = prevTotalDays - startOffset + 1 + i;
        cellDateStr = toDateStr(prevMonthYear, prevMonth0, dayNum);
        isOther = true;
      } else if (i >= startOffset + totalDays) {
        dayNum = i - (startOffset + totalDays) + 1;
        cellDateStr = toDateStr(nextMonthYear, nextMonth0, dayNum);
        isOther = true;
      } else {
        dayNum = i - startOffset + 1;
        cellDateStr = toDateStr(year, month, dayNum);
      }

      const rawDots = isOther ? [] : (byDate[cellDateStr] || []);
      const uniqueDots = [...new Set(rawDots)];
      const shownDots = uniqueDots.slice(0, 4);
      const extraCount = rawDots.length > shownDots.length && uniqueDots.length > 4 ? uniqueDots.length - 4 : 0;

      const dotsHtml = shownDots.map((c) => `<span class="cal-dot" style="background:${c}"></span>`).join('') +
        (extraCount > 0 ? `<span class="cal-dot-more">+${extraCount}</span>` : '');

      const cls = ['cal-day'];
      if (isOther) cls.push('other-month');
      if (cellDateStr === todayStr) cls.push('today');
      if (cellDateStr === state.calSelectedDate) cls.push('selected');

      cells.push(`
        <button type="button" class="${cls.join(' ')}" data-cal-date="${cellDateStr}" aria-label="${formatFullDate(cellDateStr)}${rawDots.length ? `, ${rawDots.length} elementos` : ''}">
          <span class="cal-day-num tabular">${dayNum}</span>
          <span class="cal-dots">${dotsHtml}</span>
        </button>`);
    }

    document.getElementById('calendar-grid').innerHTML = cells.join('');
    document.getElementById('cal-summary-count').textContent = `${visibleCount} ${visibleCount === 1 ? 'registro' : 'registros'}`;
    document.getElementById('cal-summary-stats').innerHTML = `
      <div class="mini-stat"><span>Ingresos</span><strong class="tabular" style="color:var(--ok)">${formatMoney(incUsd)}</strong></div>
      <div class="mini-stat"><span>Gastos</span><strong class="tabular">${formatMoney(expUsd)}</strong></div>
      <div class="mini-stat"><span>Eventos</span><strong class="tabular" style="color:#0891B2">${monthEvents.length}</strong></div>
    `;
  }

  function openDaySheet(dateStr) {
    state.calSelectedDate = dateStr;
    const p = parseDateStr(dateStr);
    if (!p) return;

    document.getElementById('day-sheet-title').textContent = formatFullDate(dateStr);
    const monthTxs = getTransactionsForMonth(p.year, p.month).filter((t) => t.occurrenceDate === dateStr);
    const monthEvents = getEventsForMonth(p.year, p.month).filter((e) => e.occurrenceDate === dateStr);

    const subtitleParts = [];
    if (monthEvents.length) subtitleParts.push(`${monthEvents.length} fecha${monthEvents.length > 1 ? 's' : ''}`);
    if (monthTxs.length) subtitleParts.push(`${monthTxs.length} movimiento${monthTxs.length > 1 ? 's' : ''}`);
    document.getElementById('day-sheet-subtitle').textContent =
      subtitleParts.length ? subtitleParts.join(' · ') : 'Sin registros todavía';

    const content = document.getElementById('day-sheet-content');
    const blocks = [];

    for (const ev of monthEvents) {
      const isBday = ev.kind === 'birthday';
      const color = isBday ? '#EC4899' : '#0891B2';
      const icon = isBday ? '🎂' : '★';
      const ageLine = isBday && ev.ageTurning !== null ? `Cumple ${ev.ageTurning} años` : 'Fecha importante';
      const budgetUsd = Number(ev.estimatedBudgetUsd) || 0;
      const budgetLine = budgetUsd > 0 ? ` · Presupuesto: ${formatMoney(budgetUsd)}` : '';
      const giftAction = budgetUsd > 0 && !ev.isLinkedRegistered
        ? `<button type="button" class="btn btn-primary btn-sm" data-convert-event="${ev.id}" data-convert-date="${dateStr}">Registrar gasto</button>`
        : (ev.isLinkedRegistered ? `<span class="tag tag-ok">Gasto registrado</span>` : '');

      blocks.push(`
        <div class="list-item" role="button" tabindex="0" data-edit-event="${ev.id}">
          <span class="item-icon" style="background:${color}">${icon}</span>
          <div class="item-main">
            <span class="item-title">${escapeHtml(ev.title)}</span>
            <span class="item-sub">${ageLine}${budgetLine}</span>
            ${giftAction ? `<div class="day-item-actions">${giftAction}</div>` : ''}
          </div>
          <span class="tag">${isBday ? 'Cumpleaños' : 'Evento'}</span>
        </div>`);
    }

    for (const tx of monthTxs) {
      blocks.push(renderTransactionItemHtml(tx, true));
    }

    content.innerHTML = blocks.length
      ? blocks.join('')
      : '<div class="empty-state"><span>No hay gastos, ingresos ni fechas en este día. Usa los botones de arriba para agregar uno.</span></div>';

    openModal('day-sheet');
    if (state.activeTab === 'calendario') renderCalendar();
  }

  function renderEventsView() {
    const today = getTodayLocalStr();
    const todayP = parseDateStr(today);
    const search = state.eventsSearch.trim().toLowerCase();

    const enriched = state.events.map((ev) => {
      const next = getNextEventOccurrence(ev, today);
      const occMonth = next ? next.occDate.slice(0, 7) : '';
      const linkedTx = state.transactions.find(
        (tx) => tx.linkedEventId === ev.id && tx.date && tx.date.startsWith(occMonth)
      );
      return {
        ...ev,
        nextOccDate: next ? next.occDate : ev.date,
        daysAway: next ? next.daysAway : 9999,
        ageTurning: next ? next.age : null,
        isLinkedRegistered: Boolean(linkedTx)
      };
    });

    const filtered = enriched
      .filter((ev) => state.eventsKindFilter === 'all' || ev.kind === state.eventsKindFilter)
      .filter((ev) => !search || ev.title.toLowerCase().includes(search) || (ev.notes || '').toLowerCase().includes(search))
      .sort((a, b) => a.daysAway - b.daysAway || a.title.localeCompare(b.title));

    // Resumen superior
    const next30Count = enriched.filter((e) => e.daysAway >= 0 && e.daysAway <= 30).length;
    const thisMonthEvents = getEventsForMonth(todayP.year, todayP.month);
    const thisMonthBudgetUsd = thisMonthEvents.reduce((sum, e) => sum + (Number(e.estimatedBudgetUsd) || 0), 0);

    document.getElementById('events-summary-strip').innerHTML = `
      <div class="card" style="padding:12px 14px; gap:2px">
        <span class="muted micro-text">Próximos 30 días</span>
        <strong class="tabular" style="font-size:20px">${next30Count}</strong>
      </div>
      <div class="card" style="padding:12px 14px; gap:2px">
        <span class="muted micro-text">Presupuesto este mes</span>
        <strong class="tabular" style="font-size:18px; color:var(--primary)">${formatMoney(thisMonthBudgetUsd)}</strong>
      </div>
    `;

    const listEl = document.getElementById('events-list');
    if (filtered.length === 0) {
      listEl.innerHTML = `
        <div class="card empty-state">
          <span>No hay fechas guardadas con este filtro.</span>
          <button type="button" class="btn btn-primary btn-sm" id="empty-add-event-btn">Agregar cumpleaños o fecha</button>
        </div>`;
      const btn = document.getElementById('empty-add-event-btn');
      if (btn) btn.addEventListener('click', () => openEventModal(null, 'birthday'));
      return;
    }

    listEl.innerHTML = filtered.map((ev) => {
      const isBday = ev.kind === 'birthday';
      const color = isBday ? '#EC4899' : '#0891B2';
      const icon = isBday ? '🎂' : '★';
      const cd = formatCountdown(ev.daysAway);
      const budgetUsd = Number(ev.estimatedBudgetUsd) || 0;
      const ageText = isBday && ev.ageTurning !== null ? `Cumple <strong>${ev.ageTurning} años</strong> · ` : '';
      const bornText = isBday ? `Nac. ${ev.date}` : (ev.annual ? 'Anual' : 'Evento único');

      const footerBudget = budgetUsd > 0
        ? `<span class="event-budget-info">🎁 <strong>${formatMoney(budgetUsd)}</strong> <span class="muted">(${formatShortDate(ev.nextOccDate)})</span></span>`
        : `<span class="muted micro-text">Sin presupuesto asignado</span>`;

      const footerAction = budgetUsd > 0
        ? (ev.isLinkedRegistered
            ? `<span class="tag tag-ok">Gasto registrado ✓</span>`
            : `<button type="button" class="btn btn-secondary btn-sm" data-convert-event="${ev.id}" data-convert-date="${ev.nextOccDate}">Registrar gasto</button>`)
        : `<button type="button" class="btn-link" data-edit-event="${ev.id}">Editar</button>`;

      return `
        <article class="event-card">
          <div class="event-card-top" role="button" tabindex="0" data-edit-event="${ev.id}">
            <span class="item-icon" style="background:${color}">${icon}</span>
            <div class="item-main">
              <span class="item-title">${escapeHtml(ev.title)}</span>
              <span class="item-sub">${ageText}${formatShortDate(ev.nextOccDate)} · ${bornText}</span>
              ${ev.notes ? `<span class="muted micro-text">${escapeHtml(ev.notes)}</span>` : ''}
            </div>
            <span class="tag ${cd.cls}">${cd.label}</span>
          </div>
          <div class="event-card-footer">
            ${footerBudget}
            ${footerAction}
          </div>
        </article>`;
    }).join('');
  }

  function renderSettings() {
    // Licencia o prueba gratuita
    const lic = state.license;
    const trial = state.trial;
    const st = state.licenseStatus;
    const actionBtn = document.getElementById('open-renew-license-btn');
    const pill = document.getElementById('settings-license-status');
    const alertBox = document.getElementById('settings-license-alert');

    if (lic && st && !st.isTrial) {
      document.getElementById('lic-info-name').textContent = lic.name || '—';
      document.getElementById('lic-info-email').textContent = lic.email || '—';
      document.getElementById('lic-info-dates').textContent = `${lic.startDate} → ${lic.endDate}`;
      document.getElementById('lic-info-days').textContent =
        st.remainingDays === 0 ? 'Vence hoy' : `${st.remainingDays} ${st.remainingDays === 1 ? 'día' : 'días'}`;
      document.getElementById('lic-info-id').textContent = `ID: ${lic.licenseId}${lic.phone ? ` · Tel: ${lic.phone}` : ''}`;
      actionBtn.textContent = 'Renovar o cambiar licencia';

      if (st.remainingDays <= LICENSE_CONFIG.warningDaysThreshold) {
        pill.textContent = st.remainingDays === 0 ? 'Último día' : 'Por vencer';
        pill.className = 'status-pill status-warn';
        document.getElementById('settings-license-alert-text').textContent =
          st.remainingDays === 0
            ? 'Tu licencia vence hoy. Renueva tu archivo JSON para no perder acceso.'
            : `Faltan ${st.remainingDays} ${st.remainingDays === 1 ? 'día' : 'días'} para que venza tu licencia.`;
        alertBox.classList.remove('hidden');
      } else {
        pill.textContent = 'Activa';
        pill.className = 'status-pill status-ok';
        alertBox.classList.add('hidden');
      }
    } else if (trial && st) {
      document.getElementById('lic-info-name').textContent = 'Modo prueba';
      document.getElementById('lic-info-email').textContent = 'Sin licencia vinculada';
      document.getElementById('lic-info-dates').textContent = `${trial.startDate} → ${trial.endDate}`;
      document.getElementById('lic-info-days').textContent =
        st.remainingDays === 0 ? 'Último día' : `${st.remainingDays} ${st.remainingDays === 1 ? 'día' : 'días'}`;
      document.getElementById('lic-info-id').textContent = `Prueba por defecto de ${trial.daysTotal || 5} días. Activa tu licencia JSON para acceso permanente.`;
      actionBtn.textContent = 'Activar licencia';

      pill.textContent = st.remainingDays <= LICENSE_CONFIG.warningDaysThreshold
        ? (st.remainingDays === 0 ? 'Último día' : 'Prueba por vencer')
        : 'Prueba activa';
      pill.className = 'status-pill status-warn';
      document.getElementById('settings-license-alert-text').textContent =
        st.remainingDays === 0
          ? 'Hoy finaliza tu prueba gratuita. Activa tu archivo JSON de licencia para no perder acceso.'
          : `Estás usando la app en modo prueba (${st.remainingDays} ${st.remainingDays === 1 ? 'día' : 'días'} activos). Activa tu licencia JSON cuando la tengas.`;
      alertBox.classList.remove('hidden');
    }

    // Monedas y tasas (todas las monedas de Latinoamérica)
    populateLocalCurrencySelect();
    syncCurrencyOptionLabels();
    const localInfo = getLocalCurrencyInfo();
    const displayCode = getDisplayCurrencyCode();
    const secondaryCode = getSecondaryCurrencyCode();
    const localLabel = state.settings.localCode || localInfo.symbol;
    document.getElementById('setting-local-currency').value = localInfo.code;
    document.getElementById('setting-display-currency').value = displayCode;
    document.getElementById('setting-secondary-currency').value = secondaryCode || 'NONE';
    document.getElementById('setting-local-code').value = localLabel;
    const localRateInput = document.getElementById('setting-exchange-rate');
    localRateInput.value = Number(getRateForCurrency(localInfo.code).toFixed(4));
    localRateInput.disabled = localInfo.code === 'USD';
    const rateLabel = document.getElementById('setting-rate-label');
    if (rateLabel) {
      rateLabel.textContent = localInfo.code === 'USD'
        ? 'Tasa de cambio (USD = 1)'
        : `Tasa de cambio (1 USD = ? ${localLabel})`;
    }
    document.getElementById('setting-show-secondary').checked = Boolean(state.settings.showSecondary);
    state.currencyFormLocal = localInfo.code;
    state.currencyDraftRates = buildEffectiveRates();
    renderCurrencyRatesList(localInfo.code, state.currencyDraftRates);

    // Presupuestos mensuales (en moneda activa para comodidad del usuario)
    const activeCur = displayCode;
    const activeCode = getCurrencyButtonLabel(activeCur);
    document.getElementById('budgets-currency-hint').textContent = `en ${activeCode}`;
    document.getElementById('settings-budgets-form').innerHTML = Object.values(CATEGORIES).map((cat) => {
      const valDisplay = convertFromUsd(state.budgets[cat.id] || 0, activeCur);
      return `
        <div class="budget-editor-row">
          <label for="budget-input-${cat.id}">
            <span class="color-dot" style="background:${cat.color}"></span>${cat.label}
          </label>
          <input type="number" id="budget-input-${cat.id}" data-budget-cat="${cat.id}" step="0.01" min="0" inputmode="decimal" value="${valDisplay > 0 ? Number(valDisplay.toFixed(2)) : ''}" placeholder="0.00" />
        </div>`;
    }).join('');

    // Notificaciones
    document.getElementById('setting-notif-bills').checked = Boolean(state.settings.notifBills);
    document.getElementById('setting-notif-events').checked = Boolean(state.settings.notifEvents);
    document.getElementById('setting-notif-license').checked = Boolean(state.settings.notifLicense);
    updateNotificationPermissionUI();

    // Respaldo
    const backupInfo = document.getElementById('last-backup-info');
    if (state.settings.lastBackupAt) {
      const dt = new Date(state.settings.lastBackupAt);
      backupInfo.textContent = `Último respaldo exportado: ${dt.toLocaleString('es-VE')}`;
    } else {
      backupInfo.textContent = 'Aún no has exportado un respaldo desde este dispositivo.';
    }

    // Tema
    applyTheme(state.settings.theme);

    // PWA / Service Worker
    const swPill = document.getElementById('sw-status-pill');
    if (state.swRegistration) {
      swPill.textContent = 'Listo offline';
      swPill.className = 'status-pill status-ok';
    } else if ('serviceWorker' in navigator) {
      swPill.textContent = 'Registrando…';
      swPill.className = 'status-pill status-warn';
    } else {
      swPill.textContent = 'No soportado';
      swPill.className = 'status-pill status-danger';
    }

    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
    document.getElementById('ios-install-hint').textContent =
      isIOS && !isStandalone
        ? 'En iPhone/iPad: toca Compartir → "Añadir a pantalla de inicio" para instalar Respiro.'
        : '';

    document.getElementById('settings-install-btn').classList.toggle('hidden', !state.deferredInstallPrompt);
  }

  function renderAll() {
    renderHeader();
    if (state.activeTab === 'inicio') renderDashboard();
    if (state.activeTab === 'calendario') renderCalendar();
    if (state.activeTab === 'fechas') renderEventsView();
    if (state.activeTab === 'ajustes') renderSettings();
    checkAndTriggerNotifications();
  }

  /* ------------------------------------------------------------------------
     12. FORMULARIOS: TRANSACCIONES Y EVENTOS
     ------------------------------------------------------------------------- */
  function setTxTypeUI(type) {
    document.querySelectorAll('#tx-type-toggle button').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.txType === type);
    });
    document.getElementById('tx-category-field').classList.toggle('hidden', type === 'income');
  }

  function getSelectedTxType() {
    const active = document.querySelector('#tx-type-toggle button.active');
    return active ? active.dataset.txType : 'expense';
  }

  function openTxModal(tx = null, defaultType = 'expense', defaultDate = null, prefill = null) {
    document.getElementById('tx-form').reset();
    document.getElementById('tx-id').value = tx ? tx.id : '';
    document.getElementById('tx-linked-event-id').value = (tx && tx.linkedEventId) || (prefill && prefill.linkedEventId) || '';
    populateEntryCurrencySelect('tx-currency');

    const type = tx ? tx.type : defaultType;
    setTxTypeUI(type);

    document.getElementById('tx-modal-title').textContent = tx ? 'Editar movimiento' : (type === 'income' ? 'Nuevo ingreso' : 'Nuevo gasto');
    document.getElementById('tx-delete-btn').classList.toggle('hidden', !tx);

    const displayCode = getDisplayCurrencyCode();
    if (tx) {
      document.getElementById('tx-title').value = tx.title || '';
      const useCur = tx.origCurrency ? normalizeCurrencyCode(tx.origCurrency, displayCode) : displayCode;
      const origAmountNum = Number(tx.origAmount);
      const hasOrigAmount = Boolean(tx.origCurrency) && Number.isFinite(origAmountNum) && origAmountNum > 0;
      const showAmt = hasOrigAmount ? origAmountNum : convertFromUsd(tx.amountUsd, useCur);
      document.getElementById('tx-amount').value = Number(showAmt.toFixed(2));
      document.getElementById('tx-currency').value = useCur;
      document.getElementById('tx-category').value = tx.category || 'hogar';
      document.getElementById('tx-date').value = tx.date || getTodayLocalStr();
      document.getElementById('tx-recurring').checked = Boolean(tx.recurring);
      document.getElementById('tx-recurring-day').value = tx.recurringDay || (parseDateStr(tx.date)?.day || 1);
      document.getElementById('tx-recurring-day-field').classList.toggle('hidden', !tx.recurring);
      document.getElementById('tx-notes').value = tx.notes || '';
    } else {
      const targetDate = defaultDate || getTodayLocalStr();
      document.getElementById('tx-date').value = targetDate;
      document.getElementById('tx-currency').value = displayCode;
      document.getElementById('tx-recurring-day').value = parseDateStr(targetDate)?.day || 1;
      document.getElementById('tx-recurring-day-field').classList.add('hidden');
      if (prefill) {
        if (prefill.title) document.getElementById('tx-title').value = prefill.title;
        const prefillCur = prefill.currency ? normalizeCurrencyCode(prefill.currency, displayCode) : displayCode;
        const prefillAmount = Number(prefill.amount);
        if (prefill.amount && Number.isFinite(prefillAmount) && prefillAmount > 0) {
          document.getElementById('tx-currency').value = prefillCur;
          document.getElementById('tx-amount').value = Number(prefillAmount.toFixed(2));
        } else if (prefill.amountUsd) {
          document.getElementById('tx-currency').value = prefillCur;
          document.getElementById('tx-amount').value = Number(convertFromUsd(prefill.amountUsd, prefillCur).toFixed(2));
        }
        if (prefill.category) document.getElementById('tx-category').value = prefill.category;
        if (prefill.notes) document.getElementById('tx-notes').value = prefill.notes;
      }
    }

    openModal('tx-modal');
  }

  async function saveTxFromForm(e) {
    e.preventDefault();
    const id = document.getElementById('tx-id').value || generateId();
    const type = getSelectedTxType();
    const title = document.getElementById('tx-title').value.trim();
    const amountRaw = Number(document.getElementById('tx-amount').value);
    const currency = normalizeCurrencyCode(document.getElementById('tx-currency').value, getDisplayCurrencyCode());
    const category = type === 'income' ? 'ingreso' : document.getElementById('tx-category').value;
    const date = document.getElementById('tx-date').value;
    const recurring = document.getElementById('tx-recurring').checked;
    const recurringDay = Math.min(31, Math.max(1, Number(document.getElementById('tx-recurring-day').value) || parseDateStr(date)?.day || 1));
    const notes = document.getElementById('tx-notes').value.trim();
    const linkedEventId = document.getElementById('tx-linked-event-id').value || null;

    if (!title) {
      showToast('Escribe un concepto para el movimiento.', 'warning');
      return;
    }
    if (!Number.isFinite(amountRaw) || amountRaw <= 0) {
      showToast('Ingresa un monto mayor a cero.', 'warning');
      return;
    }
    if (!parseDateStr(date)) {
      showToast('Selecciona una fecha válida.', 'warning');
      return;
    }

    const existing = state.transactions.find((t) => t.id === id);
    const rate = getRateForCurrency(currency);
    const amountUsd = Number(toUsdBase(amountRaw, currency, rate).toFixed(6));

    const record = {
      id,
      type,
      title,
      amountUsd,
      origAmount: amountRaw,
      origCurrency: currency,
      origRate: rate,
      category,
      date,
      recurring,
      recurringDay: recurring ? recurringDay : null,
      paidMonths: existing && Array.isArray(existing.paidMonths) ? existing.paidMonths : [],
      linkedEventId,
      notes,
      createdAt: existing ? existing.createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    await db.put('transactions', record);
    if (existing) {
      const idx = state.transactions.findIndex((t) => t.id === id);
      state.transactions[idx] = record;
    } else {
      state.transactions.push(record);
    }

    closeModal('tx-modal');
    showToast(existing ? 'Movimiento actualizado.' : 'Movimiento guardado.', 'success');
    renderAll();

    if (!document.getElementById('day-sheet').classList.contains('hidden') && state.calSelectedDate) {
      openDaySheet(state.calSelectedDate);
    }
  }

  function setEventKindUI(kind) {
    document.querySelectorAll('#event-kind-toggle button').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.eventKind === kind);
    });
    const isBday = kind === 'birthday';
    document.getElementById('event-title-label').textContent = isBday ? 'Nombre de la persona' : 'Título del evento';
    document.getElementById('event-date-label').textContent = isBday ? 'Fecha de nacimiento' : 'Fecha del evento';
    document.getElementById('event-annual-row').classList.toggle('hidden', isBday);
    if (isBday) document.getElementById('event-annual').checked = true;
  }

  function getSelectedEventKind() {
    const active = document.querySelector('#event-kind-toggle button.active');
    return active ? active.dataset.eventKind : 'birthday';
  }

  function openEventModal(ev = null, defaultKind = 'birthday', defaultDate = null) {
    document.getElementById('event-form').reset();
    document.getElementById('event-id').value = ev ? ev.id : '';
    populateEntryCurrencySelect('event-currency');

    const kind = ev ? ev.kind : defaultKind;
    setEventKindUI(kind);
    document.getElementById('event-modal-title').textContent = ev ? 'Editar fecha especial' : (kind === 'birthday' ? 'Nuevo cumpleaños' : 'Nueva fecha importante');
    document.getElementById('event-delete-btn').classList.toggle('hidden', !ev);

    const displayCode = getDisplayCurrencyCode();
    if (ev) {
      document.getElementById('event-title').value = ev.title || '';
      document.getElementById('event-date').value = ev.date || getTodayLocalStr();
      document.getElementById('event-annual').checked = ev.kind === 'birthday' ? true : Boolean(ev.annual);
      const useCur = ev.origCurrency ? normalizeCurrencyCode(ev.origCurrency, displayCode) : displayCode;
      const origBudgetNum = Number(ev.origBudget);
      const hasOrigBudget = Boolean(ev.origCurrency) && Number.isFinite(origBudgetNum) && origBudgetNum > 0;
      const showBudget = Number(ev.estimatedBudgetUsd) > 0
        ? (hasOrigBudget ? origBudgetNum : convertFromUsd(ev.estimatedBudgetUsd, useCur))
        : 0;
      document.getElementById('event-budget').value = showBudget > 0 ? Number(showBudget.toFixed(2)) : '';
      document.getElementById('event-currency').value = useCur;
      document.getElementById('event-budget-category').value = ev.budgetCategory || 'otros';
      document.getElementById('event-notes').value = ev.notes || '';
    } else {
      document.getElementById('event-date').value = defaultDate || getTodayLocalStr();
      document.getElementById('event-annual').checked = true;
      document.getElementById('event-currency').value = displayCode;
      document.getElementById('event-budget-category').value = defaultKind === 'birthday' ? 'pareja' : 'hogar';
    }

    openModal('event-modal');
  }

  async function saveEventFromForm(e) {
    e.preventDefault();
    const id = document.getElementById('event-id').value || generateId();
    const kind = getSelectedEventKind();
    const title = document.getElementById('event-title').value.trim();
    const date = document.getElementById('event-date').value;
    const annual = kind === 'birthday' ? true : document.getElementById('event-annual').checked;
    const budgetRaw = Number(document.getElementById('event-budget').value) || 0;
    const currency = normalizeCurrencyCode(document.getElementById('event-currency').value, getDisplayCurrencyCode());
    const budgetCategory = document.getElementById('event-budget-category').value;
    const notes = document.getElementById('event-notes').value.trim();

    if (!title) {
      showToast('Escribe un nombre o título para la fecha.', 'warning');
      return;
    }
    if (!parseDateStr(date)) {
      showToast('Selecciona una fecha válida.', 'warning');
      return;
    }

    const existing = state.events.find((ev) => ev.id === id);
    const rate = getRateForCurrency(currency);
    const estimatedBudgetUsd = budgetRaw > 0 ? Number(toUsdBase(budgetRaw, currency, rate).toFixed(6)) : 0;

    const record = {
      id,
      kind,
      title,
      date,
      annual,
      estimatedBudgetUsd,
      origBudget: budgetRaw,
      origCurrency: currency,
      budgetCategory,
      notes,
      createdAt: existing ? existing.createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    await db.put('events', record);
    if (existing) {
      const idx = state.events.findIndex((ev) => ev.id === id);
      state.events[idx] = record;
    } else {
      state.events.push(record);
    }

    closeModal('event-modal');
    showToast(existing ? 'Fecha actualizada.' : 'Fecha especial guardada.', 'success');
    renderAll();

    if (!document.getElementById('day-sheet').classList.contains('hidden') && state.calSelectedDate) {
      openDaySheet(state.calSelectedDate);
    }
  }

  /* ------------------------------------------------------------------------
     13. RESPALDO Y RESTAURACIÓN JSON (EXPORTAR / FUSIONAR / REEMPLAZAR)
     ------------------------------------------------------------------------- */
  async function exportBackup() {
    const today = getTodayLocalStr();
    const payload = {
      app: 'respiro',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      // Nota de seguridad: la licencia NO se incluye en el respaldo portable.
      transactions: state.transactions,
      events: state.events,
      budgets: state.budgets,
      settings: state.settings
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `respaldo-presupuesto-${today}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    state.settings.lastBackupAt = new Date().toISOString();
    await db.put('meta', { key: 'settings', value: state.settings });
    renderSettings();
    showToast('Respaldo descargado correctamente.', 'success');
  }

  function parseAndPreviewBackup(rawText) {
    let data;
    try {
      data = JSON.parse(rawText);
    } catch (_e) {
      showToast('El archivo seleccionado no es un JSON válido.', 'error');
      return;
    }

    if (!data || typeof data !== 'object' || !Array.isArray(data.transactions) || !Array.isArray(data.events)) {
      showToast('Este archivo no tiene el formato de respaldo de Respiro.', 'error');
      return;
    }

    const bdaysCount = data.events.filter((e) => e && e.kind === 'birthday').length;
    const importantCount = data.events.filter((e) => e && e.kind !== 'birthday').length;
    const budgetsCount = data.budgets && typeof data.budgets === 'object'
      ? Object.values(data.budgets).filter((v) => Number(v) > 0).length
      : 0;

    state.pendingBackup = data;
    document.getElementById('backup-meta-text').textContent = data.exportedAt
      ? `Respaldo generado el ${new Date(data.exportedAt).toLocaleString('es-VE')}`
      : 'Respaldo listo para importar.';

    document.getElementById('backup-stats-grid').innerHTML = `
      <div class="backup-stat"><strong class="tabular">${data.transactions.length}</strong><span>Movimientos</span></div>
      <div class="backup-stat"><strong class="tabular">${budgetsCount}</strong><span>Presupuestos activos</span></div>
      <div class="backup-stat"><strong class="tabular">${bdaysCount}</strong><span>Cumpleaños</span></div>
      <div class="backup-stat"><strong class="tabular">${importantCount}</strong><span>Fechas importantes</span></div>
    `;

    openModal('backup-preview-modal');
  }

  async function applyBackup(mode) {
    const data = state.pendingBackup;
    if (!data) return;

    if (mode === 'replace') {
      await db.clearStore('transactions');
      await db.clearStore('events');
      await db.clearStore('budgets');

      state.transactions = data.transactions.filter((t) => t && t.id && t.date);
      state.events = data.events.filter((ev) => ev && ev.id && ev.date);
      state.budgets = { ...DEFAULT_BUDGETS, ...(data.budgets || {}) };
      if (data.settings && typeof data.settings === 'object') {
        state.settings = { ...DEFAULT_SETTINGS, ...data.settings };
        normalizeCurrencySettings();
      }

      for (const tx of state.transactions) await db.put('transactions', tx);
      for (const ev of state.events) await db.put('events', ev);
      for (const [cat, limit] of Object.entries(state.budgets)) {
        if (CATEGORIES[cat]) await db.put('budgets', { category: cat, limitUsd: Number(limit) || 0 });
      }
      await db.put('meta', { key: 'settings', value: state.settings });

      showToast('Respaldo restaurado por completo.', 'success');
    } else {
      // Modo Fusionar: agrega registros nuevos por ID sin borrar existentes
      const txIds = new Set(state.transactions.map((t) => t.id));
      let addedTx = 0;
      for (const tx of data.transactions) {
        if (tx && tx.id && tx.date && !txIds.has(tx.id)) {
          state.transactions.push(tx);
          txIds.add(tx.id);
          await db.put('transactions', tx);
          addedTx += 1;
        }
      }

      const evIds = new Set(state.events.map((ev) => ev.id));
      let addedEv = 0;
      for (const ev of data.events) {
        if (ev && ev.id && ev.date && !evIds.has(ev.id)) {
          state.events.push(ev);
          evIds.add(ev.id);
          await db.put('events', ev);
          addedEv += 1;
        }
      }

      if (data.budgets && typeof data.budgets === 'object') {
        for (const [cat, limit] of Object.entries(data.budgets)) {
          if (CATEGORIES[cat] && !(Number(state.budgets[cat]) > 0) && Number(limit) > 0) {
            state.budgets[cat] = Number(limit);
            await db.put('budgets', { category: cat, limitUsd: Number(limit) });
          }
        }
      }

      showToast(`Fusión lista: +${addedTx} movimientos y +${addedEv} fechas.`, 'success');
    }

    state.pendingBackup = null;
    closeModal('backup-preview-modal');
    applyTheme(state.settings.theme);
    renderAll();
  }

  /* ------------------------------------------------------------------------
     14. DATOS DE EJEMPLO (OPCIONAL)
     ------------------------------------------------------------------------- */
  async function loadDemoData() {
    const todayP = parseDateStr(getTodayLocalStr());
    const y = todayP.year;
    const m = todayP.month;
    const addDays = (offset) => {
      const dt = new Date(todayP.year, todayP.month, todayP.day + offset);
      return toDateStr(dt.getFullYear(), dt.getMonth(), dt.getDate());
    };
    const nowIso = new Date().toISOString();

    const demoBudgets = { hogar: 450, pareja: 120, hijos: 180, personal: 80, otros: 60 };
    const demoTxs = [
      { id: generateId(), type: 'income',  title: 'Salario mensual',         amountUsd: 1200, origAmount: 1200, origCurrency: 'USD', origRate: 1, category: 'ingreso', date: toDateStr(y, m, 1), recurring: true, recurringDay: 1, paidMonths: [monthKeyOf(y, m)], notes: 'Nómina principal', createdAt: nowIso },
      { id: generateId(), type: 'expense', title: 'Alquiler / Condominio',   amountUsd: 260,  origAmount: 260,  origCurrency: 'USD', origRate: 1, category: 'hogar',   date: toDateStr(y, m, Math.min(28, todayP.day + 1)), recurring: true, recurringDay: Math.min(28, todayP.day + 1), paidMonths: [], notes: 'Pago fijo mensual', createdAt: nowIso },
      { id: generateId(), type: 'expense', title: 'Mercado semanal',         amountUsd: 118,  origAmount: 118,  origCurrency: 'USD', origRate: 1, category: 'hogar',   date: addDays(-2), recurring: false, recurringDay: null, paidMonths: [], notes: 'Frutas, verduras y despensa', createdAt: nowIso },
      { id: generateId(), type: 'expense', title: 'Cena de pareja',          amountUsd: 48,   origAmount: 48,   origCurrency: 'USD', origRate: 1, category: 'pareja',  date: addDays(-1), recurring: false, recurringDay: null, paidMonths: [], notes: '', createdAt: nowIso },
      { id: generateId(), type: 'expense', title: 'Mensualidad escolar',     amountUsd: 145,  origAmount: 145,  origCurrency: 'USD', origRate: 1, category: 'hijos',   date: toDateStr(y, m, 5), recurring: true, recurringDay: 5, paidMonths: [monthKeyOf(y, m)], notes: '', createdAt: nowIso },
      { id: generateId(), type: 'expense', title: 'Internet y telefonía',    amountUsd: 42,   origAmount: 42,   origCurrency: 'USD', origRate: 1, category: 'hogar',   date: addDays(0), recurring: true, recurringDay: todayP.day, paidMonths: [], notes: 'Revisar factura', createdAt: nowIso },
      { id: generateId(), type: 'expense', title: 'Suscripciones y lectura', amountUsd: 25,   origAmount: 25,   origCurrency: 'USD', origRate: 1, category: 'personal',date: addDays(-4), recurring: false, recurringDay: null, paidMonths: [], notes: '', createdAt: nowIso }
    ];

    const demoEvents = [
      { id: generateId(), kind: 'birthday',  title: 'Sofía (Hija)',            date: `${y - 8}-${pad2(new Date(y, m, todayP.day + 3).getMonth() + 1)}-${pad2(new Date(y, m, todayP.day + 3).getDate())}`, annual: true, estimatedBudgetUsd: 55, origBudget: 55, origCurrency: 'USD', budgetCategory: 'hijos', notes: 'Torta y regalo de pintura', createdAt: nowIso },
      { id: generateId(), kind: 'important', title: 'Aniversario de pareja',   date: `${y - 5}-${pad2(new Date(y, m, todayP.day + 10).getMonth() + 1)}-${pad2(new Date(y, m, todayP.day + 10).getDate())}`, annual: true, estimatedBudgetUsd: 70, origBudget: 70, origCurrency: 'USD', budgetCategory: 'pareja', notes: 'Reservar restaurante', createdAt: nowIso },
      { id: generateId(), kind: 'birthday',  title: 'Mamá',                    date: `${y - 58}-${pad2(new Date(y, m, todayP.day + 22).getMonth() + 1)}-${pad2(new Date(y, m, todayP.day + 22).getDate())}`, annual: true, estimatedBudgetUsd: 40, origBudget: 40, origCurrency: 'USD', budgetCategory: 'otros', notes: 'Flores y almuerzo familiar', createdAt: nowIso }
    ];

    for (const [cat, lim] of Object.entries(demoBudgets)) {
      state.budgets[cat] = lim;
      await db.put('budgets', { category: cat, limitUsd: lim });
    }
    for (const tx of demoTxs) {
      state.transactions.push(tx);
      await db.put('transactions', tx);
    }
    for (const ev of demoEvents) {
      state.events.push(ev);
      await db.put('events', ev);
    }

    state.settings.demoDismissed = true;
    await db.put('meta', { key: 'settings', value: state.settings });

    showToast('Datos de ejemplo cargados.', 'success');
    renderAll();
  }

  /* ------------------------------------------------------------------------
     15. PANTALLA DE BIENVENIDA, ACTIVACIÓN Y RENOVACIÓN DE LICENCIA
     ------------------------------------------------------------------------- */
  function showWelcomeScreen() {
    document.getElementById('boot-loader').classList.add('hidden');
    document.getElementById('app-shell').classList.add('hidden');
    document.getElementById('license-screen').classList.add('hidden');
    document.getElementById('welcome-screen').classList.remove('hidden');

    const st = state.licenseStatus;
    const isTrial = Boolean(st?.isTrial);
    const days = st ? st.remainingDays : 0;
    const daysText = formatActiveDaysText(days);

    const pill = document.getElementById('welcome-status-pill');
    const title = document.getElementById('welcome-title');
    const enterChip = document.getElementById('welcome-days-chip');
    const licBtn = document.getElementById('welcome-license-btn');

    enterChip.textContent = daysText;

    if (isTrial) {
      title.textContent = 'Bienvenido a Respiro';
      pill.textContent = `Prueba activa · ${daysText}`;
      pill.className = `welcome-pill ${days <= LICENSE_CONFIG.warningDaysThreshold ? 'is-warn' : ''}`;
      licBtn.textContent = 'Activar licencia';
    } else {
      title.textContent = state.license?.name ? `¡Hola, ${state.license.name}!` : 'Bienvenido a Respiro';
      pill.textContent = `Licencia activa · ${daysText}`;
      pill.className = `welcome-pill ${days <= LICENSE_CONFIG.warningDaysThreshold ? 'is-warn' : 'is-ok'}`;
      licBtn.textContent = 'Cambiar o renovar licencia';
    }
  }

  function showLicenseScreen(reasonText = '', allowBack = false) {
    document.getElementById('boot-loader').classList.add('hidden');
    document.getElementById('app-shell').classList.add('hidden');
    document.getElementById('welcome-screen').classList.add('hidden');
    document.getElementById('license-screen').classList.remove('hidden');

    const backBtn = document.getElementById('license-back-btn');
    if (backBtn) backBtn.classList.toggle('hidden', !allowBack);

    const notice = document.getElementById('license-lock-notice');
    const title = document.getElementById('license-screen-title');
    if (reasonText) {
      document.getElementById('license-lock-notice-text').textContent = reasonText;
      notice.classList.remove('hidden');
      title.textContent = allowBack ? 'Activa tu licencia' : 'Licencia requerida';
    } else {
      notice.classList.add('hidden');
      title.textContent = 'Activa tu licencia';
    }
  }

  function showAppShell() {
    document.getElementById('boot-loader').classList.add('hidden');
    document.getElementById('welcome-screen').classList.add('hidden');
    document.getElementById('license-screen').classList.add('hidden');
    document.getElementById('app-shell').classList.remove('hidden');
    renderAll();
  }

  async function handleLicenseSubmit(rawJson, email, errorBoxId, errorTextId, onSuccess) {
    const errBox = document.getElementById(errorBoxId);
    const errText = document.getElementById(errorTextId);
    errBox.classList.add('hidden');

    let parsed;
    try {
      parsed = JSON.parse(rawJson.trim());
    } catch (_e) {
      errText.textContent = 'El código JSON tiene errores de formato. Verifica comillas y llaves.';
      errBox.classList.remove('hidden');
      return;
    }

    const result = await validateLicenseObject(parsed, email);
    if (!result.valid) {
      errText.textContent = result.reason;
      errBox.classList.remove('hidden');
      return;
    }

    await saveActiveLicense(parsed);
    state.accessMode = 'license';
    state.licenseStatus = { ...result, isTrial: false };
    onSuccess(parsed, state.licenseStatus);
  }

  /* ------------------------------------------------------------------------
     16. CARGA DE DATOS E INICIALIZACIÓN DE EVENTOS
     ------------------------------------------------------------------------- */
  function normalizeCurrencySettings() {
    const s = state.settings;
    const rawRates = s.currencyRates && typeof s.currencyRates === 'object' && !Array.isArray(s.currencyRates)
      ? s.currencyRates
      : {};
    const cleanRates = {};
    for (const [code, rawVal] of Object.entries(rawRates)) {
      const val = Number(rawVal);
      if (!isValidCurrencyCode(code) || code === 'USD') continue;
      if (Number.isFinite(val) && val > 0) cleanRates[code] = val;
    }
    s.currencyRates = cleanRates;

    if (!isValidCurrencyCode(s.localCurrency)) s.localCurrency = DEFAULT_SETTINGS.localCurrency;
    if (s.localCurrency === 'USD') {
      s.exchangeRate = 1;
    } else {
      let localRate = Number(s.exchangeRate);
      if (!Number.isFinite(localRate) || localRate <= 0) {
        localRate = Number(cleanRates[s.localCurrency]) > 0
          ? Number(cleanRates[s.localCurrency])
          : (Number(LATAM_CURRENCY_MAP[s.localCurrency]?.defaultRate) || 1);
      }
      s.exchangeRate = localRate;
      s.currencyRates[s.localCurrency] = localRate;
    }

    if (s.displayCurrency === 'LOCAL') {
      s.displayCurrency = s.localCurrency;
    } else if (!isValidCurrencyCode(s.displayCurrency)) {
      s.displayCurrency = 'USD';
    }

    if (s.secondaryCurrency === undefined || s.secondaryCurrency === null || s.secondaryCurrency === '') {
      s.secondaryCurrency = 'AUTO';
    }
    if (s.secondaryCurrency !== 'AUTO' && s.secondaryCurrency !== 'NONE') {
      if (!isValidCurrencyCode(s.secondaryCurrency)) {
        s.secondaryCurrency = 'AUTO';
      } else if (s.secondaryCurrency === s.displayCurrency) {
        s.secondaryCurrency = 'NONE';
      }
    }
    if (typeof s.showSecondary !== 'boolean') s.showSecondary = Boolean(s.showSecondary);
  }

  async function loadUserData() {
    const [txs, evs, bds, settingsRec, notifiedRec] = await Promise.all([
      db.getAll('transactions'),
      db.getAll('events'),
      db.getAll('budgets'),
      db.get('meta', 'settings'),
      db.get('meta', 'notifiedKeys')
    ]);

    state.transactions = Array.isArray(txs) ? txs : [];
    state.events = Array.isArray(evs) ? evs : [];
    state.budgets = { ...DEFAULT_BUDGETS };
    for (const b of bds || []) {
      if (b && CATEGORIES[b.category]) state.budgets[b.category] = Number(b.limitUsd) || 0;
    }
    state.settings = { ...DEFAULT_SETTINGS, ...(settingsRec?.value || {}) };
    normalizeCurrencySettings();
    state.notifiedKeys = notifiedRec?.value || {};
    state.dataLoaded = true;
  }

  function shiftMonth(delta) {
    let { year, month } = state.currentMonth;
    month += delta;
    if (month < 0) { month = 11; year -= 1; }
    if (month > 11) { month = 0; year += 1; }
    state.currentMonth = { year, month };
    renderAll();
  }

  function wireFileToTextarea(fileInputId, textareaId, emailInputId, nameHintId) {
    const input = document.getElementById(fileInputId);
    if (!input) return;
    input.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const text = String(reader.result || '');
        document.getElementById(textareaId).value = text;
        if (nameHintId) {
          const hint = document.getElementById(nameHintId);
          hint.textContent = `Archivo cargado: ${file.name}`;
          hint.classList.remove('hidden');
        }
        try {
          const parsed = JSON.parse(text);
          const emailField = document.getElementById(emailInputId);
          if (parsed && parsed.email && emailField && !emailField.value.trim()) {
            emailField.value = parsed.email;
          }
        } catch (_err) { /* se valida al enviar */ }
      };
      reader.readAsText(file);
      e.target.value = '';
    });
  }

  function bindEvents() {
    // Pantalla de bienvenida
    document.getElementById('welcome-enter-btn').addEventListener('click', async () => {
      if (!state.licenseStatus || !state.licenseStatus.valid) {
        showLicenseScreen(state.licenseStatus?.reason || 'Activa tu licencia JSON para continuar.', false);
        return;
      }
      if (!state.dataLoaded) await loadUserData();
      applyTheme(state.settings.theme);
      showAppShell();
      handleUrlParams();
      if (state.notifTimerId) clearInterval(state.notifTimerId);
      state.notifTimerId = setInterval(() => {
        if (document.visibilityState === 'visible') checkAndTriggerNotifications();
      }, 30 * 60 * 1000);
    });

    document.getElementById('welcome-license-btn').addEventListener('click', () => {
      const canGoBack = Boolean(state.licenseStatus && state.licenseStatus.valid);
      showLicenseScreen(
        state.licenseStatus?.isTrial
          ? `Puedes activar tu licencia ahora o continuar con tus ${formatActiveDaysText(state.licenseStatus.remainingDays)} de prueba.`
          : '',
        canGoBack
      );
    });

    document.getElementById('license-back-btn').addEventListener('click', () => {
      if (state.licenseStatus && state.licenseStatus.valid) {
        showWelcomeScreen();
      }
    });

    // Activación inicial
    wireFileToTextarea('license-file-input', 'license-json-input', 'license-email-input', 'license-file-name');
    document.getElementById('license-form').addEventListener('submit', (e) => {
      e.preventDefault();
      handleLicenseSubmit(
        document.getElementById('license-json-input').value,
        document.getElementById('license-email-input').value,
        'license-error-box',
        'license-error-text',
        async (lic) => {
          showToast(`¡Bienvenido${lic.name ? `, ${lic.name}` : ''}! Licencia activada.`, 'success');
          if (!state.dataLoaded) await loadUserData();
          applyTheme(state.settings.theme);
          showAppShell();
          handleUrlParams();
        }
      );
    });

    // Renovación desde Ajustes
    wireFileToTextarea('renew-file-input', 'renew-json-input', 'renew-email-input', null);
    document.getElementById('open-renew-license-btn').addEventListener('click', () => {
      document.getElementById('renew-license-form').reset();
      document.getElementById('renew-error-box').classList.add('hidden');
      document.getElementById('renew-email-input').value = state.license?.email || '';
      openModal('license-modal');
    });
    document.getElementById('renew-license-form').addEventListener('submit', (e) => {
      e.preventDefault();
      handleLicenseSubmit(
        document.getElementById('renew-json-input').value,
        document.getElementById('renew-email-input').value,
        'renew-error-box',
        'renew-error-text',
        () => {
          closeModal('license-modal');
          showToast('Licencia actualizada correctamente.', 'success');
          renderAll();
        }
      );
    });

    // Navegación inferior y enlaces data-nav
    document.addEventListener('click', (e) => {
      const navTarget = e.target.closest('[data-nav]');
      if (navTarget) {
        switchTab(navTarget.dataset.nav);
        return;
      }

      const closeTarget = e.target.closest('[data-close]');
      if (closeTarget) {
        closeModal(closeTarget.dataset.close);
        return;
      }

      // Clic fuera del sheet para cerrar
      if (e.target.classList.contains('overlay')) {
        e.target.classList.add('hidden');
        return;
      }

      // Toggle pagado en gasto recurrente
      const paidBtn = e.target.closest('[data-toggle-paid]');
      if (paidBtn) {
        e.stopPropagation();
        toggleRecurringPaid(paidBtn.dataset.togglePaid, paidBtn.dataset.paidMonth);
        return;
      }

      // Convertir presupuesto de evento a gasto real
      const convBtn = e.target.closest('[data-convert-event]');
      if (convBtn) {
        e.stopPropagation();
        const ev = state.events.find((item) => item.id === convBtn.dataset.convertEvent);
        if (ev) {
          closeModal('day-sheet');
          const evCurrency = ev.origCurrency
            ? normalizeCurrencyCode(ev.origCurrency, getDisplayCurrencyCode())
            : getDisplayCurrencyCode();
          openTxModal(null, 'expense', convBtn.dataset.convertDate || getTodayLocalStr(), {
            title: ev.kind === 'birthday' ? `Regalo: ${ev.title}` : ev.title,
            amountUsd: ev.estimatedBudgetUsd,
            amount: Number(ev.origBudget) > 0 ? Number(ev.origBudget) : null,
            currency: evCurrency,
            category: ev.budgetCategory || 'otros',
            linkedEventId: ev.id,
            notes: `Vinculado a fecha especial (${ev.title})`
          });
        }
        return;
      }

      // Editar transacción
      const editTxEl = e.target.closest('[data-edit-tx]');
      if (editTxEl) {
        const tx = state.transactions.find((item) => item.id === editTxEl.dataset.editTx);
        if (tx) openTxModal(tx);
        return;
      }

      // Editar evento
      const editEvEl = e.target.closest('[data-edit-event]');
      if (editEvEl) {
        const ev = state.events.find((item) => item.id === editEvEl.dataset.editEvent);
        if (ev) openEventModal(ev);
        return;
      }

      // Próximos eventos en dashboard
      const upBtn = e.target.closest('[data-upcoming-type]');
      if (upBtn) {
        if (upBtn.dataset.upcomingType === 'event') {
          const ev = state.events.find((item) => item.id === upBtn.dataset.upcomingId);
          if (ev) openEventModal(ev);
        } else {
          const tx = state.transactions.find((item) => item.id === upBtn.dataset.upcomingId);
          if (tx) openTxModal(tx);
        }
        return;
      }

      // Filtros calendario
      const calFilterBtn = e.target.closest('[data-cal-filter]');
      if (calFilterBtn) {
        state.calFilter = calFilterBtn.dataset.calFilter;
        renderCalendar();
        return;
      }

      // Día calendario
      const calDayBtn = e.target.closest('[data-cal-date]');
      if (calDayBtn) {
        openDaySheet(calDayBtn.dataset.calDate);
        return;
      }
    });

    // Header actions
    document.getElementById('currency-toggle-btn').addEventListener('click', async () => {
      const primary = getDisplayCurrencyCode();
      const secondary = getSecondaryCurrencyCode();
      let nextPrimary = null;
      if (secondary && secondary !== primary) {
        nextPrimary = secondary;
        state.settings.displayCurrency = nextPrimary;
        state.settings.secondaryCurrency = primary;
      } else {
        const localCode = getLocalCurrencyInfo().code;
        nextPrimary = primary === 'USD'
          ? (localCode !== 'USD' ? localCode : null)
          : 'USD';
        if (!nextPrimary || nextPrimary === primary) {
          showToast('Configura una segunda moneda en Ajustes para cambiar la vista.', 'info');
          return;
        }
        state.settings.displayCurrency = nextPrimary;
      }
      await db.put('meta', { key: 'settings', value: state.settings });
      renderAll();
      showToast(`Mostrando montos en ${getCurrencyButtonLabel(getDisplayCurrencyCode())}`, 'info');
    });

    document.getElementById('theme-quick-btn').addEventListener('click', async () => {
      const current = state.settings.theme;
      const isDarkNow = current === 'dark' || (current === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
      state.settings.theme = isDarkNow ? 'light' : 'dark';
      await db.put('meta', { key: 'settings', value: state.settings });
      applyTheme(state.settings.theme);
    });

    document.getElementById('alerts-btn').addEventListener('click', () => {
      const alerts = buildActiveAlerts();
      const body = document.getElementById('alerts-modal-body');
      if (alerts.length === 0) {
        body.innerHTML = '<div class="empty-state"><span>Todo al día. No tienes alertas urgentes para hoy ni los próximos días.</span></div>';
      } else {
        body.innerHTML = alerts.map((a) => `
          <button type="button" class="list-item" data-alert-nav="${a.tab}" data-alert-date="${a.date || ''}">
            <span class="item-icon" style="background:${a.color}">${a.icon}</span>
            <div class="item-main">
              <span class="item-title">${escapeHtml(a.title)}</span>
              <span class="item-sub">${escapeHtml(a.body)}</span>
            </div>
            <span class="tag ${a.priority === 'urgent' ? 'tag-urgent' : 'tag-soon'}">${a.priority === 'urgent' ? 'Hoy' : 'Pronto'}</span>
          </button>`).join('');
        body.querySelectorAll('[data-alert-nav]').forEach((btn) => {
          btn.addEventListener('click', () => {
            closeModal('alerts-modal');
            switchTab(btn.dataset.alertNav);
            if (btn.dataset.alertNav === 'calendario' && btn.dataset.alertDate) {
              openDaySheet(btn.dataset.alertDate);
            }
          });
        });
      }
      openModal('alerts-modal');
    });

    // License warning banner
    document.getElementById('license-warning-banner').addEventListener('click', () => switchTab('ajustes'));

    // Month navigators
    document.getElementById('dash-prev-month').addEventListener('click', () => shiftMonth(-1));
    document.getElementById('dash-next-month').addEventListener('click', () => shiftMonth(1));
    document.getElementById('dash-month-today').addEventListener('click', () => {
      const now = new Date();
      state.currentMonth = { year: now.getFullYear(), month: now.getMonth() };
      renderAll();
    });
    document.getElementById('cal-prev-month').addEventListener('click', () => shiftMonth(-1));
    document.getElementById('cal-next-month').addEventListener('click', () => shiftMonth(1));
    document.getElementById('cal-today-btn').addEventListener('click', () => {
      const now = new Date();
      state.currentMonth = { year: now.getFullYear(), month: now.getMonth() };
      state.calSelectedDate = getTodayLocalStr();
      renderAll();
    });

    // Dashboard buttons
    document.getElementById('dash-edit-budgets-btn').addEventListener('click', () => {
      switchTab('ajustes');
      setTimeout(() => document.getElementById('settings-budgets-card').scrollIntoView({ behavior: 'smooth', block: 'center' }), 100);
    });
    document.getElementById('load-demo-btn').addEventListener('click', loadDemoData);
    document.getElementById('dismiss-demo-btn').addEventListener('click', async () => {
      state.settings.demoDismissed = true;
      await db.put('meta', { key: 'settings', value: state.settings });
      renderDashboard();
    });
    document.querySelectorAll('#dash-tx-filter button').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#dash-tx-filter button').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.dashTxFilter = btn.dataset.filter;
        renderDashboard();
      });
    });

    // FAB & Quick Add
    document.getElementById('fab-btn').addEventListener('click', () => openModal('quick-add-sheet'));
    document.querySelectorAll('[data-quick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        closeModal('quick-add-sheet');
        const q = btn.dataset.quick;
        if (q === 'expense' || q === 'income') openTxModal(null, q, getTodayLocalStr());
        else openEventModal(null, q, getTodayLocalStr());
      });
    });

    // Day Sheet quick buttons
    document.getElementById('day-add-expense').addEventListener('click', () => openTxModal(null, 'expense', state.calSelectedDate));
    document.getElementById('day-add-income').addEventListener('click', () => openTxModal(null, 'income', state.calSelectedDate));
    document.getElementById('day-add-event').addEventListener('click', () => openEventModal(null, 'important', state.calSelectedDate));

    // Transaction Modal controls
    document.querySelectorAll('#tx-type-toggle button').forEach((btn) => {
      btn.addEventListener('click', () => setTxTypeUI(btn.dataset.txType));
    });
    document.getElementById('tx-recurring').addEventListener('change', (e) => {
      document.getElementById('tx-recurring-day-field').classList.toggle('hidden', !e.target.checked);
    });
    document.getElementById('tx-date').addEventListener('change', (e) => {
      const p = parseDateStr(e.target.value);
      if (p && !document.getElementById('tx-id').value) {
        document.getElementById('tx-recurring-day').value = p.day;
      }
    });
    document.getElementById('tx-form').addEventListener('submit', saveTxFromForm);
    document.getElementById('tx-delete-btn').addEventListener('click', () => {
      const id = document.getElementById('tx-id').value;
      if (!id) return;
      askConfirm('Eliminar movimiento', '¿Seguro que deseas eliminar este movimiento? Si es recurrente, dejará de aparecer todos los meses.', async () => {
        await db.delete('transactions', id);
        state.transactions = state.transactions.filter((t) => t.id !== id);
        closeModal('tx-modal');
        showToast('Movimiento eliminado.', 'info');
        renderAll();
        if (!document.getElementById('day-sheet').classList.contains('hidden') && state.calSelectedDate) {
          openDaySheet(state.calSelectedDate);
        }
      }, 'Eliminar');
    });

    // Event Modal controls
    document.querySelectorAll('#event-kind-toggle button').forEach((btn) => {
      btn.addEventListener('click', () => setEventKindUI(btn.dataset.eventKind));
    });
    document.getElementById('event-form').addEventListener('submit', saveEventFromForm);
    document.getElementById('event-delete-btn').addEventListener('click', () => {
      const id = document.getElementById('event-id').value;
      if (!id) return;
      askConfirm('Eliminar fecha especial', '¿Deseas eliminar esta fecha de tu agenda?', async () => {
        await db.delete('events', id);
        state.events = state.events.filter((ev) => ev.id !== id);
        closeModal('event-modal');
        showToast('Fecha eliminada.', 'info');
        renderAll();
        if (!document.getElementById('day-sheet').classList.contains('hidden') && state.calSelectedDate) {
          openDaySheet(state.calSelectedDate);
        }
      }, 'Eliminar');
    });

    // Fechas view controls
    document.getElementById('add-event-inline-btn').addEventListener('click', () => openEventModal(null, state.eventsKindFilter === 'important' ? 'important' : 'birthday'));
    document.querySelectorAll('#events-kind-filter button').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#events-kind-filter button').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.eventsKindFilter = btn.dataset.kind;
        renderEventsView();
      });
    });
    document.getElementById('events-search-input').addEventListener('input', (e) => {
      state.eventsSearch = e.target.value;
      renderEventsView();
    });

    // Settings: Currency & Rate (Latin America catalog)
    const localCurrencySel = document.getElementById('setting-local-currency');
    localCurrencySel.addEventListener('change', (e) => {
      const chosen = LATAM_CURRENCY_MAP[e.target.value];
      if (!chosen) return;
      document.getElementById('setting-local-code').value = chosen.symbol;
      document.getElementById('setting-exchange-rate').value = chosen.defaultRate;
      const localOpt = document.querySelector('#setting-display-currency option[value="LOCAL"]');
      if (localOpt) localOpt.textContent = `${chosen.code} (${chosen.symbol})`;
      const rateLabel = document.getElementById('setting-rate-label');
      if (rateLabel) rateLabel.textContent = `Tasa de cambio (1 USD = ? ${chosen.symbol})`;
    });

    document.getElementById('save-currency-btn').addEventListener('click', async () => {
      const localCurrency = localCurrencySel.value || 'VES';
      const chosenInfo = LATAM_CURRENCY_MAP[localCurrency] || LATAM_CURRENCY_MAP.VES;
      const displayCurrency = localCurrency === 'USD'
        ? 'USD'
        : document.getElementById('setting-display-currency').value;
      const localCode = document.getElementById('setting-local-code').value.trim() || chosenInfo.symbol;
      const rate = localCurrency === 'USD'
        ? 1
        : Number(document.getElementById('setting-exchange-rate').value);
      const showSecondary = document.getElementById('setting-show-secondary').checked;

      if (!Number.isFinite(rate) || rate <= 0) {
        showToast('Ingresa una tasa de cambio válida mayor a 0.', 'warning');
        return;
      }

      state.settings.localCurrency = localCurrency;
      state.settings.displayCurrency = displayCurrency;
      state.settings.localCode = localCode;
      state.settings.exchangeRate = rate;
      state.settings.secondaryCurrency = document.getElementById('setting-secondary-currency').value;
      await db.put('meta', { key: 'settings', value: state.settings });
      syncCurrencyOptionLabels();
      renderAll();
      showToast(`Moneda actualizada: ${chosenInfo.name} (${chosenInfo.code}).`, 'success');
    });

    // Settings: Budgets
    document.getElementById('save-budgets-btn').addEventListener('click', async () => {
      const cur = state.settings.displayCurrency;
      const rate = Number(state.settings.exchangeRate) || 1;
      for (const cat of Object.keys(CATEGORIES)) {
        const input = document.getElementById(`budget-input-${cat}`);
        const raw = Number(input?.value) || 0;
        const usdLimit = raw > 0 ? Number(toUsdBase(raw, cur, rate).toFixed(6)) : 0;
        state.budgets[cat] = usdLimit;
        await db.put('budgets', { category: cat, limitUsd: usdLimit });
      }
      renderAll();
      showToast('Presupuestos mensuales actualizados.', 'success');
    });

    // Settings: Notifications
    document.getElementById('request-notif-btn').addEventListener('click', async () => {
      if (!('Notification' in window)) return;
      const perm = await Notification.requestPermission();
      updateNotificationPermissionUI();
      if (perm === 'granted') {
        showToast('¡Notificaciones activadas!', 'success');
        checkAndTriggerNotifications();
      } else {
        showToast('Permiso de notificaciones no concedido.', 'warning');
      }
    });

    document.getElementById('test-notif-btn').addEventListener('click', async () => {
      const testAlert = {
        title: 'Respiro · Recordatorio de prueba',
        body: 'Las notificaciones locales están listas en este dispositivo.',
        tab: 'ajustes',
        date: getTodayLocalStr(),
        tag: 'respiro-test'
      };
      const sent = await dispatchBrowserNotification(testAlert);
      if (sent) {
        showToast('Notificación de prueba enviada.', 'success');
      } else {
        showToast('Activa primero el permiso de notificaciones en tu navegador.', 'warning');
      }
    });

    ['setting-notif-bills', 'setting-notif-events', 'setting-notif-license'].forEach((id) => {
      document.getElementById(id).addEventListener('change', async () => {
        state.settings.notifBills = document.getElementById('setting-notif-bills').checked;
        state.settings.notifEvents = document.getElementById('setting-notif-events').checked;
        state.settings.notifLicense = document.getElementById('setting-notif-license').checked;
        await db.put('meta', { key: 'settings', value: state.settings });
        checkAndTriggerNotifications();
      });
    });

    // Settings: Backup JSON
    document.getElementById('export-backup-btn').addEventListener('click', exportBackup);
    document.getElementById('import-backup-input').addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => parseAndPreviewBackup(String(reader.result || ''));
      reader.readAsText(file);
      e.target.value = '';
    });
    document.getElementById('backup-merge-btn').addEventListener('click', () => applyBackup('merge'));
    document.getElementById('backup-replace-btn').addEventListener('click', () => {
      askConfirm(
        'Reemplazar datos actuales',
        'Esto reemplazará tus movimientos, presupuestos y fechas por el contenido del respaldo. Tu licencia permanecerá activa.',
        () => applyBackup('replace'),
        'Reemplazar'
      );
    });

    // Settings: Theme
    document.querySelectorAll('#theme-selector button').forEach((btn) => {
      btn.addEventListener('click', async () => {
        state.settings.theme = btn.dataset.themeChoice;
        await db.put('meta', { key: 'settings', value: state.settings });
        applyTheme(state.settings.theme);
      });
    });

    // Settings: Clear data (keeps license)
    document.getElementById('clear-data-btn').addEventListener('click', () => {
      askConfirm(
        'Borrar todos mis datos',
        'Se eliminarán todos tus movimientos, presupuestos, cumpleaños y fechas importantes. Tu licencia activa NO se borrará.',
        async () => {
          await db.clearStore('transactions');
          await db.clearStore('events');
          await db.clearStore('budgets');
          state.transactions = [];
          state.events = [];
          state.budgets = { ...DEFAULT_BUDGETS };
          state.settings.demoDismissed = false;
          await db.put('meta', { key: 'settings', value: state.settings });
          renderAll();
          showToast('Datos locales eliminados.', 'info');
        },
        'Borrar todo'
      );
    });

    // Confirm modal buttons
    document.getElementById('confirm-cancel-btn').addEventListener('click', () => {
      state.confirmCallback = null;
      closeModal('confirm-modal');
    });
    document.getElementById('confirm-ok-btn').addEventListener('click', async () => {
      const cb = state.confirmCallback;
      state.confirmCallback = null;
      closeModal('confirm-modal');
      if (cb) await cb();
    });

    // Install PWA banner
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
      document.getElementById('install-banner').classList.remove('hidden');
      document.getElementById('settings-install-btn').classList.remove('hidden');
    });

    const triggerInstall = async () => {
      if (!state.deferredInstallPrompt) return;
      state.deferredInstallPrompt.prompt();
      const { outcome } = await state.deferredInstallPrompt.userChoice;
      state.deferredInstallPrompt = null;
      document.getElementById('install-banner').classList.add('hidden');
      document.getElementById('settings-install-btn').classList.add('hidden');
      if (outcome === 'accepted') showToast('¡Respiro instalado!', 'success');
    };
    document.getElementById('install-banner-btn').addEventListener('click', triggerInstall);
    document.getElementById('settings-install-btn').addEventListener('click', triggerInstall);
    document.getElementById('install-banner-dismiss').addEventListener('click', () => {
      document.getElementById('install-banner').classList.add('hidden');
    });

    // System theme change listener
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (state.settings.theme === 'auto') applyTheme('auto');
    });

    // Revalidar licencia o prueba y alertas al reactivar la app
    document.addEventListener('visibilitychange', async () => {
      if (document.visibilityState === 'visible') {
        const res = await evaluateCurrentAccess();
        if (!res.valid) {
          showLicenseScreen(res.reason, false);
        } else if (!document.getElementById('welcome-screen').classList.contains('hidden')) {
          showWelcomeScreen();
        } else if (!document.getElementById('app-shell').classList.contains('hidden')) {
          renderHeader();
          checkAndTriggerNotifications();
        }
      }
    });

    // Tecla Escape cierra modales
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.overlay:not(.hidden)').forEach((el) => el.classList.add('hidden'));
      }
    });
  }

  async function toggleRecurringPaid(masterId, monthKey) {
    const tx = state.transactions.find((t) => t.id === masterId);
    if (!tx) return;
    if (!Array.isArray(tx.paidMonths)) tx.paidMonths = [];
    const idx = tx.paidMonths.indexOf(monthKey);
    if (idx >= 0) {
      tx.paidMonths.splice(idx, 1);
      showToast('Marcado como pendiente.', 'info');
    } else {
      tx.paidMonths.push(monthKey);
      showToast('¡Pago marcado como realizado!', 'success');
    }
    tx.updatedAt = new Date().toISOString();
    await db.put('transactions', tx);
    renderAll();
    if (!document.getElementById('day-sheet').classList.contains('hidden') && state.calSelectedDate) {
      openDaySheet(state.calSelectedDate);
    }
  }

  /* ------------------------------------------------------------------------
     17. REGISTRO DEL SERVICE WORKER Y ARRANQUE
     ------------------------------------------------------------------------- */
  async function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
      state.swRegistration = reg;
      navigator.serviceWorker.addEventListener('message', (event) => {
        const data = event.data;
        if (data && data.type === 'NOTIFICATION_NAVIGATE') {
          switchTab(data.tab || 'inicio');
          if (data.tab === 'calendario' && data.date) openDaySheet(data.date);
        }
      });
    } catch (_err) {
      // Silencioso en file:// o entornos sin HTTPS/localhost
    }
  }

  function handleUrlParams() {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab');
    const action = params.get('action');
    const date = params.get('date');

    if (tab) switchTab(tab);
    if (tab === 'calendario' && date && parseDateStr(date)) {
      const p = parseDateStr(date);
      state.currentMonth = { year: p.year, month: p.month };
      renderCalendar();
      openDaySheet(date);
    }
    if (action === 'new-tx') {
      openTxModal(null, 'expense', getTodayLocalStr());
    }
  }

  async function init() {
    applyTheme('light');
    bindEvents();
    await db.open();
    registerServiceWorker();

    await loadUserData();
    applyTheme(state.settings.theme);

    const status = await evaluateCurrentAccess();
    if (!status.valid) {
      showLicenseScreen(status.reason, false);
      return;
    }

    // Pantalla de bienvenida por defecto mostrando días activos y acceso a licencia
    showWelcomeScreen();
  }

  // Exposición útil para depuración y pruebas
  window.Respiro = {
    verifySignature,
    validateLicenseObject,
    canonicalLicensePayload,
    LICENSE_CONFIG
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
