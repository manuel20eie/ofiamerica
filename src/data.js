// Capa de datos: Supabase en producción; almacenamiento local solo para desarrollo/pruebas.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const URL_ = import.meta.env.VITE_SUPABASE_URL || SUPABASE_URL;
const KEY_ = import.meta.env.VITE_SUPABASE_ANON_KEY || SUPABASE_ANON_KEY;
export const MODE = URL_ && KEY_ ? 'cloud' : 'local';

const PENDING_KEY = 'ofi-pending';
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (_) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };

let sb = null;
async function client() {
  if (sb) return sb;
  const { createClient } = await import('@supabase/supabase-js');
  sb = createClient(URL_, KEY_, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' } });
  return sb;
}

/* ---------- Modo local (desarrollo) ---------- */
const local = {
  async getUser() { return lsGet('ofi-local-user', null); },
  async signIn(email, pw) { if (!email || !pw) throw new Error('Escribe tu correo y contraseña.'); const u = { id: 'local', email, name: '' }; lsSet('ofi-local-user', u); return u; },
  async signOut() { try { localStorage.removeItem('ofi-local-user'); } catch (_) {} },
  async resetPassword() {},
  async updatePassword() {},
  async updateName(name) { const u = lsGet('ofi-local-user', null); if (u) { u.name = name; lsSet('ofi-local-user', u); } },
  onAuth() {},
  async loadAll() { return { clients: lsGet('ofi-local-clients', []), settings: lsGet('ofi-local-settings', null) }; },
  async saveClient(c) { const all = lsGet('ofi-local-clients', []); const i = all.findIndex(x => x.id === c.id); if (i >= 0) all[i] = c; else all.push(c); lsSet('ofi-local-clients', all); },
  async deleteClient(id) { lsSet('ofi-local-clients', lsGet('ofi-local-clients', []).filter(x => x.id !== id)); },
  async saveSettings(s) { lsSet('ofi-local-settings', s); },
  subscribe() {}
};

/* ---------- Modo nube (Supabase) ---------- */
const userOf = u => u ? { id: u.id, email: u.email, name: (u.user_metadata && u.user_metadata.name) || '' } : null;
const cloud = {
  async getUser() { const s = await client(); const { data } = await s.auth.getSession(); return userOf(data.session && data.session.user); },
  async signIn(email, pw) {
    const s = await client(); const { data, error } = await s.auth.signInWithPassword({ email, password: pw });
    if (error) throw new Error(/invalid/i.test(error.message) ? 'Correo o contraseña incorrectos.' : /confirm/i.test(error.message) ? 'Falta confirmar el correo de esta cuenta.' : 'No se pudo ingresar: ' + error.message);
    return userOf(data.user);
  },
  async signOut() { const s = await client(); await s.auth.signOut(); },
  async resetPassword(email) { const s = await client(); const { error } = await s.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }); if (error) throw new Error(error.message); },
  async updatePassword(pw) { const s = await client(); const { error } = await s.auth.updateUser({ password: pw }); if (error) throw new Error(error.message); },
  async updateName(name) { const s = await client(); const { error } = await s.auth.updateUser({ data: { name } }); if (error) throw new Error(error.message); },
  async onAuth(cb) { const s = await client(); s.auth.onAuthStateChange((ev, session) => cb(ev, userOf(session && session.user))); },
  async loadAll() {
    const s = await client();
    const out = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await s.from('clients').select('id,data').range(from, from + 999);
      if (error) throw error;
      data.forEach(r => out.push(Object.assign({}, r.data, { id: r.id })));
      if (data.length < 1000) break;
    }
    const st = await s.from('settings').select('data').eq('id', 1).maybeSingle();
    if (st.error) throw st.error;
    return { clients: out, settings: st.data ? st.data.data : null };
  },
  async saveClient(c) { const s = await client(); const { error } = await s.from('clients').upsert({ id: c.id, data: c }); if (error) throw error; },
  async deleteClient(id) { const s = await client(); const { error } = await s.from('clients').delete().eq('id', id); if (error) throw error; },
  async saveSettings(st) { const s = await client(); const { error } = await s.from('settings').upsert({ id: 1, data: st }); if (error) throw error; },
  async subscribe(onClient, onSettings) {
    const s = await client();
    s.channel('ofi-cambios')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'clients' }, p => {
        if (p.eventType === 'DELETE') onClient('delete', p.old.id);
        else onClient('upsert', Object.assign({}, p.new.data, { id: p.new.id }));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'settings' }, p => { if (p.new && p.new.data) onSettings(p.new.data); })
      .subscribe();
  }
};

const impl = MODE === 'cloud' ? cloud : local;

/* ---------- Cola de cambios sin conexión ---------- */
// Si un guardado falla (sin internet), se guarda aquí y se reintenta al volver la conexión.
const pending = () => lsGet(PENDING_KEY, []);
function queue(op) { const q = pending().filter(x => !(x.id === op.id && x.kind === op.kind)); q.push(op); lsSet(PENDING_KEY, q); }
export const pendingCount = () => pending().length;
export async function flush() {
  const q = pending(); if (!q.length) return 0;
  const rest = [];
  for (const op of q) {
    try {
      if (op.kind === 'save') await impl.saveClient(op.data);
      else if (op.kind === 'del') await impl.deleteClient(op.id);
      else if (op.kind === 'settings') await impl.saveSettings(op.data);
    } catch (_) { rest.push(op); }
  }
  lsSet(PENDING_KEY, rest);
  return q.length - rest.length;
}

async function guarded(op, fn) {
  try {
    await fn();
    const q = pending(); if (q.some(x => x.id === op.id)) lsSet(PENDING_KEY, q.filter(x => x.id !== op.id));
    return true;
  }
  catch (e) { console.error(e); queue(op); return false; }
}

export const api = {
  getUser: () => impl.getUser(),
  signIn: (e, p) => impl.signIn(e, p),
  signOut: () => impl.signOut(),
  resetPassword: e => impl.resetPassword(e),
  updatePassword: p => impl.updatePassword(p),
  updateName: n => impl.updateName(n),
  onAuth: cb => impl.onAuth(cb),
  loadAll: () => impl.loadAll(),
  subscribe: (a, b) => impl.subscribe(a, b),
  saveClient: c => { const data = JSON.parse(JSON.stringify(c)); return guarded({ kind: 'save', id: c.id, data }, () => impl.saveClient(data)); },
  deleteClient: id => guarded({ kind: 'del', id }, () => impl.deleteClient(id)),
  saveSettings: s => guarded({ kind: 'settings', id: 1, data: s }, () => impl.saveSettings(s))
};
