import { createClient } from '@supabase/supabase-js';

// Clean and sanitize the Supabase URL to handle common copy-paste errors (trailing slashes, /rest/v1, /auth/v1, etc.)
const getSanitizedUrl = (url: string): string => {
  if (!url) return '';
  let cleaned = url.trim();
  // Remove any trailing slashes first
  cleaned = cleaned.replace(/\/+$/, '');

  // Remove suffixes like /rest/v1, /auth/v1, etc.
  const suffixes = ['/rest/v1', '/auth/v1', '/storage/v1', '/rest', '/auth'];
  for (const suffix of suffixes) {
    if (cleaned.toLowerCase().endsWith(suffix)) {
      cleaned = cleaned.slice(0, -suffix.length);
      cleaned = cleaned.replace(/\/+$/, '');
    }
  }
  return cleaned;
};

const getInitialCredentials = () => {
  if (typeof window === 'undefined') {
    return { url: null, key: null };
  }

  let url = localStorage.getItem('custom_supabase_url');
  let key = localStorage.getItem('custom_supabase_anon_key');

  // Self-heal: If the local storage matches an old or inactive demo URL, clear it so it points to the new active one
  const oldDemoUrls = [
    'https://uxyhipfvupyrtuntavnw.supabase.co',
    'uxyhipfvupyrtuntavnw'
  ];
  if (url && oldDemoUrls.some(old => url?.includes(old))) {
    console.log("Migrating stale local storage URL of previous database to new active demo instance...");
    localStorage.removeItem('custom_supabase_url');
    localStorage.removeItem('custom_supabase_anon_key');
    url = null;
    key = null;
  }

  return { url, key };
};

const credentials = getInitialCredentials();
const localUrl = credentials.url;
const localKey = credentials.key;

export const DEFAULT_DEMO_URL = 'https://gekihwvsdgafcqtyulos.supabase.co';
export const DEFAULT_DEMO_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imdla2lod3ZzZGdhZmNxdHl1bG9zIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODExNjYwMzksImV4cCI6MjA5Njc0MjAzOX0.4V32sevoCDBf5_20Ue80MfUDnGZDah5S8UmBgK2zc_0';

const rawUrl = localUrl || import.meta.env.VITE_SUPABASE_URL || 'https://gekihwvsdgafcqtyulos.supabase.co';
const supabaseUrl = getSanitizedUrl(rawUrl);
const supabaseAnonKey = localKey || import.meta.env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imdla2lod3ZzZGdhZmNxdHl1bG9zIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODExNjYwMzksImV4cCI6MjA5Njc0MjAzOX0.4V32sevoCDBf5_20Ue80MfUDnGZDah5S8UmBgK2zc_0';

// Export config status for App.tsx
export const isSupabaseConfigured = !!(supabaseUrl && supabaseUrl !== 'https://placeholder.supabase.co' && supabaseAnonKey);

class MockQueryBuilder {
  tableName: string;
  venueId: string;
  localKey: string;
  dataList: any[];
  currentFilters: { col: string; val: any }[] = [];
  lastOperation: 'select' | 'insert' | 'update' | 'delete' | 'upsert' | null = null;
  payload: any = null;

  constructor(tableName: string) {
    this.tableName = tableName;
    this.venueId = localStorage.getItem('local_sandbox_venue_id') || 'local-sandbox-admin-id';

    let keyMapping = tableName;
    if (tableName === 'membership_plan_definitions') keyMapping = 'plans';
    if (tableName === 'pos_sales') keyMapping = 'sales';
    if (tableName === 'attendance_records') keyMapping = 'attendance';

    this.localKey = `venueiq_offline_${keyMapping}_${this.venueId}`;
    if (tableName === 'expenses') {
      this.localKey = `venueiq_expenses_${this.venueId}`;
    }

    const cached = localStorage.getItem(this.localKey);
    this.dataList = cached ? JSON.parse(cached) : [];
  }

  save() {
    localStorage.setItem(this.localKey, JSON.stringify(this.dataList));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('venueiq_offline_mutation'));
    }
  }

  select(..._args: any[]) {
    this.lastOperation = 'select';
    return this;
  }

  order(..._args: any[]) {
    return this;
  }

  limit(..._args: any[]) {
    return this;
  }

  insert(payload: any) {
    this.lastOperation = 'insert';
    this.payload = payload;
    return this;
  }

  update(payload: any) {
    this.lastOperation = 'update';
    this.payload = payload;
    return this;
  }

  delete() {
    this.lastOperation = 'delete';
    return this;
  }

  upsert(payload: any) {
    this.lastOperation = 'upsert';
    this.payload = payload;
    return this;
  }

  eq(col: string, val: any) {
    this.currentFilters.push({ col, val });
    return this;
  }

  ilike(_col: string, _val: any) {
    return this;
  }

  in(_col: string, _vals: any[]) {
    return this;
  }

  single() {
    return this.then((res: any) => {
      return { data: res.data ? (Array.isArray(res.data) ? res.data[0] : res.data) : null, error: null };
    });
  }

  async then(onfulfilled?: (value: any) => any, onrejected?: (reason: any) => any) {
    try {
      let resultData: any = null;

      if (this.lastOperation === 'select') {
        resultData = [...this.dataList];
      } else if (this.lastOperation === 'insert') {
        const items = Array.isArray(this.payload) ? this.payload : [this.payload];
        const loadedItems = items.map((item: any) => {
          const newItem = {
            id: item.id || `off-${this.tableName.slice(0, 3)}-${Math.random().toString(36).substr(2, 9)}`,
            created_at: item.created_at || new Date().toISOString(),
            ...item
          };
          this.dataList.push(newItem);
          return newItem;
        });
        this.save();
        resultData = Array.isArray(this.payload) ? loadedItems : loadedItems[0];
      } else if (this.lastOperation === 'update') {
        this.dataList = this.dataList.map((item: any) => {
          const matches = this.currentFilters.every(f => {
            return String(item[f.col]) === String(f.val);
          });
          if (matches) {
            return { ...item, ...this.payload };
          }
          return item;
        });
        this.save();
        resultData = this.payload;
      } else if (this.lastOperation === 'delete') {
        this.dataList = this.dataList.filter((item: any) => {
          const matches = this.currentFilters.every(f => {
            return String(item[f.col]) === String(f.val);
          });
          return !matches;
        });
        this.save();
        resultData = [];
      } else if (this.lastOperation === 'upsert') {
        const items = Array.isArray(this.payload) ? this.payload : [this.payload];
        items.forEach((item: any) => {
          const index = this.dataList.findIndex(existing => existing.id === item.id);
          if (index !== -1) {
            this.dataList[index] = { ...this.dataList[index], ...item };
          } else {
            this.dataList.push({
              id: item.id || `off-${this.tableName.slice(0, 3)}-${Math.random().toString(36).substr(2, 9)}`,
              created_at: new Date().toISOString(),
              ...item
            });
          }
        });
        this.save();
        resultData = this.payload;
      }

      const res = { data: resultData, error: null };
      return onfulfilled ? onfulfilled(res) : res;
    } catch (e: any) {
      if (onrejected) return onrejected(e);
      throw e;
    }
  }
}

// Throw a more descriptive error or return a proxy that errors on access
export const supabase = (function() {
  if (typeof window !== 'undefined' && localStorage.getItem('use_local_sandbox') === 'true') {
    return new Proxy({} as any, {
      get(_, prop) {
        if (prop === 'from') {
          return (tableName: string) => new MockQueryBuilder(tableName);
        }
        if (prop === 'rpc') {
          return () => Promise.resolve({ data: 'local-sandbox-admin-id', error: null });
        }
        if (prop === 'auth') {
          return {
            getSession: () => Promise.resolve({ data: { session: null }, error: null }),
            onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
            signOut: () => {
              localStorage.removeItem('use_local_sandbox');
              window.location.reload();
              return Promise.resolve({ error: null });
            }
          };
        }
        return () => Promise.resolve({ data: null, error: null });
      }
    });
  }

  if (!isSupabaseConfigured) {
    console.warn('Supabase credentials missing. Please set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in settings.');
    // Return a proxy that will throw when any property is accessed
    return new Proxy({} as any, {
      get(_, prop) {
        throw new Error(
            `Supabase client accessed but VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY is missing. ` +
            `Please provide these in the application settings (gear icon -> Secrets).`
        );
      }
    });
  }
  return createClient(supabaseUrl, supabaseAnonKey);
})();
