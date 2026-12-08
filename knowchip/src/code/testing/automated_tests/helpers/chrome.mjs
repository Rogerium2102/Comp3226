// Minimal, deliberately explicit fake of the extension APIs. No browser/profile access.
export function event() {
  const listeners = new Set();
  return {
    listeners,
    addListener(fn) {
      listeners.add(fn);
    },
    removeListener(fn) {
      listeners.delete(fn);
    },
    hasListener(fn) {
      return listeners.has(fn);
    },
    async emit(...args) {
      return Promise.all([...listeners].map((fn) => fn(...args)));
    },
  };
}
export const cookie = (overrides = {}) => ({
  name: "fixture",
  value: "dummy-value-123",
  domain: "publisher.test",
  path: "/",
  secure: true,
  httpOnly: true,
  hostOnly: true,
  session: false,
  sameSite: "lax",
  expirationDate: Date.now() / 1000 + 86400,
  storeId: "0",
  ...overrides,
});
export function makeChrome() {
  const changes = event();
  const calls = {
    getAll: [],
    remove: [],
    set: [],
    scripts: [],
    messages: [],
    privacy: [],
    alarms: [],
  };
  const state = {
    cookies: [],
    tab: { id: 7, url: "https://publisher.test/" },
    scriptResults: [{ result: true }],
    messageResponse: { success: true },
    privacyValue: true,
    control: "controllable_by_this_extension",
    alarm: null,
    failGet: false,
    failRemove: false,
    failSet: false,
    failStorage: false,
    failMessage: false,
  };
  function storage(area) {
    const data = {};
    return {
      data,
      async get(keys) {
        if (state.failStorage) throw Error("storage denied");
        if (keys == null) return structuredClone(data);
        const result =
          typeof keys === "object" && !Array.isArray(keys) ? { ...keys } : {};
        for (const k of typeof keys === "string"
          ? [keys]
          : Array.isArray(keys)
            ? keys
            : Object.keys(keys)) {
          if (Object.hasOwn(data, k)) result[k] = structuredClone(data[k]);
        }
        return result;
      },
      async set(values) {
        if (state.failStorage) throw Error("storage denied");
        const delta = {};
        for (const [k, v] of Object.entries(values)) {
          delta[k] = {
            oldValue: structuredClone(data[k]),
            newValue: structuredClone(v),
          };
          data[k] = structuredClone(v);
        }
        await changes.emit(delta, area);
      },
      async remove(keys) {
        const delta = {};
        for (const k of Array.isArray(keys) ? keys : [keys]) {
          delta[k] = { oldValue: data[k] };
          delete data[k];
        }
        await changes.emit(delta, area);
      },
    };
  }
  const api = {
    cookies: {
      onChanged: event(),
      async getAll(q) {
        calls.getAll.push(q);
        if (state.failGet) throw Error("get denied");
        return structuredClone(state.cookies);
      },
      async remove(q) {
        calls.remove.push(structuredClone(q));
        if (state.failRemove) throw Error("remove denied");
        const u = new URL(q.url);
        const i = state.cookies.findIndex(
          (c) =>
            c.name === q.name &&
            c.domain.replace(/^\./, "") === u.hostname &&
            c.path === u.pathname &&
            (!q.storeId || q.storeId === c.storeId) &&
            JSON.stringify(q.partitionKey) === JSON.stringify(c.partitionKey),
        );
        if (i < 0) return null;
        state.cookies.splice(i, 1);
        return { name: q.name, url: q.url, storeId: q.storeId };
      },
      async set(q) {
        calls.set.push(structuredClone(q));
        if (state.failSet) throw Error("set denied");
        const u = new URL(q.url);
        const c = cookie({
          ...q,
          domain: q.domain ?? u.hostname,
          path: q.path ?? "/",
          hostOnly: !q.domain,
          session: !q.expirationDate,
        });
        delete c.url;
        const i = state.cookies.findIndex(
          (x) =>
            x.name === c.name &&
            x.domain === c.domain &&
            x.path === c.path &&
            x.storeId === c.storeId &&
            JSON.stringify(x.partitionKey) === JSON.stringify(c.partitionKey),
        );
        if (i >= 0) state.cookies[i] = c;
        else state.cookies.push(c);
        return structuredClone(c);
      },
    },
    storage: {
      local: storage("local"),
      session: storage("session"),
      onChanged: changes,
    },
    tabs: {
      onUpdated: event(),
      onRemoved: event(),
      async query() {
        return state.tabs ?? (state.tab ? [state.tab] : []);
      },
      async sendMessage(id, payload) {
        calls.messages.push({ id, payload });
        if (state.failMessage) throw Error("no receiver");
        return state.messageResponse;
      },
    },
    scripting: {
      async executeScript(q) {
        calls.scripts.push(q);
        if (state.scriptError) throw Error("injection denied");
        return state.scriptResults;
      },
    },
    runtime: {
      onInstalled: event(),
      onMessage: event(),
      async sendMessage(m) {
        calls.messages.push(m);
        return state.messageResponse;
      },
    },
    webRequest: {
      onBeforeRequest: event(),
      onBeforeRedirect: event(),
      onBeforeSendHeaders: event(),
    },
    privacy: {
      websites: {
        thirdPartyCookiesAllowed: {
          async get() {
            return { value: state.privacyValue, levelOfControl: state.control };
          },
          async set(q) {
            calls.privacy.push(q);
            state.privacyValue = q.value;
          },
        },
      },
    },
    alarms: {
      onAlarm: event(),
      async get() {
        return state.alarm;
      },
      create(name, options) {
        calls.alarms.push({ name, options });
      },
    },
  };
  return { api, state, calls };
}
export function installChrome() {
  const mock = makeChrome();
  globalThis.chrome = mock.api;
  return mock;
}
export const source = (path) =>
  new URL("../../../" + path, import.meta.url).href;
export function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    get length() {
      return data.size;
    },
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (k) => data.get(String(k)) ?? null,
    setItem: (k, v) => data.set(String(k), String(v)),
    removeItem: (k) => data.delete(String(k)),
    clear: () => data.clear(),
  };
}
export function windowEvents() {
  globalThis.window = new EventTarget();
  return window;
}
