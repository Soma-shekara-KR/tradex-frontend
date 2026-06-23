/**
 * TradeX API Client
 * Shared across all frontend pages. Handles auth tokens, requests, and errors.
 */
const API_BASE = 'http://localhost:5000/api/v1';

const TradeXAPI = {

  // ── Token management ──────────────────────────────
  getToken()        { return sessionStorage.getItem('tx_access_token'); },
  getRefreshToken()  { return sessionStorage.getItem('tx_refresh_token'); },
  setTokens(access, refresh) {
    sessionStorage.setItem('tx_access_token', access);
    if (refresh) sessionStorage.setItem('tx_refresh_token', refresh);
  },
  clearTokens() {
    sessionStorage.removeItem('tx_access_token');
    sessionStorage.removeItem('tx_refresh_token');
    sessionStorage.removeItem('tx_user');
  },
  getUser() {
    const raw = sessionStorage.getItem('tx_user');
    return raw ? JSON.parse(raw) : null;
  },
  setUser(user) { sessionStorage.setItem('tx_user', JSON.stringify(user)); },
  isLoggedIn() { return !!this.getToken(); },

  // ── Core request wrapper ──────────────────────────
  async request(method, path, body = null, opts = {}) {
    const headers = { 'Content-Type': 'application/json' };
    const token = this.getToken();
    if (token && !opts.skipAuth) headers['Authorization'] = `Bearer ${token}`;

    const config = { method, headers };
    if (body) config.body = JSON.stringify(body);

    let res;
    try {
      res = await fetch(`${API_BASE}${path}`, config);
    } catch (err) {
      throw new Error('Cannot reach server. Is the backend running on port 5000?');
    }

    let data;
    try { data = await res.json(); }
    catch { data = { success: false, message: 'Invalid server response' }; }

    // Auto-refresh on 401 once, then retry
    if (res.status === 401 && !opts.isRetry && this.getRefreshToken()) {
      const refreshed = await this.tryRefresh();
      if (refreshed) return this.request(method, path, body, { ...opts, isRetry: true });
      this.clearTokens();
      window.location.href = 'login.html';
      return;
    }

    if (!res.ok) throw new Error(data.message || `Request failed (${res.status})`);
    return data;
  },

  async tryRefresh() {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: this.getRefreshToken() }),
      });
      const data = await res.json();
      if (data.success) { this.setTokens(data.data.accessToken); return true; }
    } catch {}
    return false;
  },

  get(path)        { return this.request('GET', path); },
  post(path, body) { return this.request('POST', path, body); },
  put(path, body)  { return this.request('PUT', path, body); },
  del(path)        { return this.request('DELETE', path); },

  // ── Auth ───────────────────────────────────────────
  async login(email, password) {
    const res = await this.post('/auth/login', { email, password });
    this.setTokens(res.data.accessToken, res.data.refreshToken);
    this.setUser(res.data.user);
    return res.data;
  },

  async register(payload) {
    return this.post('/auth/register', payload);
  },

  async logout() {
    try { await this.post('/auth/logout', { refreshToken: this.getRefreshToken() }); }
    catch {}
    this.clearTokens();
  },

  // ── User ───────────────────────────────────────────
  getMe()            { return this.get('/users/me'); },
  getDashboard()      { return this.get('/users/me/dashboard'); },
  getNotifications()  { return this.get('/users/notifications'); },

  // ── Accounts ─────────────────────────────────────
  getAccounts()       { return this.get('/accounts'); },
  createAccount(body) { return this.post('/accounts', body); },

  // ── Trading ────────────────────────────────────────
  getOpenTrades()           { return this.get('/trades/open'); },
  openTrade(body)           { return this.post('/trades', body); },
  closeTrade(id)            { return this.put(`/trades/${id}/close`); },
  getTradeHistory(accId)    { return this.get(`/trades/history/${accId}`); },

  // ── Transactions ───────────────────────────────────
  deposit(body)       { return this.post('/transactions/deposit', body); },
  withdraw(body)       { return this.post('/transactions/withdraw', body); },
  getTxHistory(query = '') { return this.get(`/transactions${query}`); },
  getTxSummary()       { return this.get('/transactions/summary'); },

  // ── Markets ─────────────────────────────────────────
  getPrices(symbols)   { return this.get(`/markets/prices${symbols ? '?symbols=' + symbols : ''}`); },
  getPrice(symbol)     { return this.get(`/markets/price/${symbol}`); },
  getInstruments(cat)  { return this.get(`/markets/instruments${cat ? '?category=' + cat : ''}`); },

  // ── KYC ─────────────────────────────────────────────
  async uploadKYC(docType, file) {
    const formData = new FormData();
    formData.append('docType', docType);
    formData.append('document', file);
    const res = await fetch(`${API_BASE}/kyc/upload`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${this.getToken()}` },
      body: formData,
    });
    return res.json();
  },
  getMyKYC() { return this.get('/kyc'); },
};

// ── Page guard helper — call at top of protected pages ──
function requireAuth() {
  if (!TradeXAPI.isLoggedIn()) {
    window.location.href = 'login.html';
  }
}

// ── Toast notification helper ────────────────────────
function showToast(message, type = 'info') {
  let toast = document.getElementById('tx-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'tx-toast';
    toast.style.cssText = `
      position:fixed; bottom:24px; right:24px; z-index:9999;
      padding:14px 20px; border-radius:10px; font-size:14px; font-weight:500;
      color:#fff; box-shadow:0 8px 24px rgba(0,0,0,.4);
      opacity:0; transform:translateY(10px); transition:all .25s;
      max-width:320px; font-family:'Inter',sans-serif;
    `;
    document.body.appendChild(toast);
  }
  const colors = { success: '#00c896', error: '#ff4d6a', info: '#ff6b35' };
  toast.style.background = colors[type] || colors.info;
  toast.textContent = message;
  requestAnimationFrame(() => { toast.style.opacity = '1'; toast.style.transform = 'translateY(0)'; });
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => {
    toast.style.opacity = '0'; toast.style.transform = 'translateY(10px)';
  }, 3500);
}
