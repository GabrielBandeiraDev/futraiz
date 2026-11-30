const TOKEN_KEY = "futraiz.local.token";

type LocalError = { message: string };
type LocalUser = { id: string; email: string };
type Change = { table: string; event: "INSERT" | "UPDATE" | "DELETE"; row: Record<string, unknown> };

type LocalResponse = {
  data?: unknown;
  error?: LocalError | null;
  user?: LocalUser | null;
  token?: string;
  revision?: number;
  changes?: Change[];
};

type QueryResult = { data: unknown; error: Error | null };

type Filter = { column: string; value: unknown };

function apiUrl(): string {
  const configured = import.meta.env["VITE_API_URL"];
  if (typeof configured === "string" && configured.trim().length > 0) {
    return `${configured.trim().replace(/\/$/, "")}/api/local`;
  }
  return "/api/local";
}

async function call(body: Record<string, unknown>): Promise<LocalResponse> {
  if (typeof window === "undefined") {
    return { data: null, error: { message: "SQLite local só responde no navegador" } };
  }
  const token = window.localStorage.getItem(TOKEN_KEY);
  const headers = new Headers({ "content-type": "application/json" });
  if (token) headers.set("authorization", `Bearer ${token}`);
  const endpoint = apiUrl();
  const res = await fetch(endpoint, {
    method: "POST",
    headers,
    credentials: endpoint.startsWith("/") ? "same-origin" : "omit",
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as LocalResponse;
  return json;
}

function asError(error: LocalError | null | undefined): Error | null {
  return error ? new Error(error.message) : null;
}

const listeners = new Set<(event: string) => void>();

function emit(event: string) {
  for (const listener of listeners) listener(event);
}

class LocalQuery implements PromiseLike<QueryResult> {
  private filters: Filter[] = [];
  private orderBy: { column: string; ascending: boolean } | null = null;
  private singleMode: "single" | "maybe" | null = null;
  private returning = false;

  constructor(
    private table: string,
    private action: "select" | "insert" | "update" | "delete" | "upsert",
    private payload: unknown = null,
    private onConflict: string | null = null,
  ) {}

  select() {
    this.returning = true;
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.push({ column, value });
    return this;
  }

  order(column: string, opts?: { ascending?: boolean }) {
    this.orderBy = { column, ascending: opts?.ascending !== false };
    return this;
  }

  maybeSingle() {
    this.singleMode = "maybe";
    return this.execute();
  }

  single() {
    this.singleMode = "single";
    return this.execute();
  }

  then<TResult1 = QueryResult, TResult2 = never>(
    onfulfilled?: ((value: QueryResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }

  private execute(): Promise<QueryResult> {
    return call({
      op: "query",
      table: this.table,
      action: this.action,
      filters: this.filters,
      order: this.orderBy,
      payload: this.payload,
      single: this.singleMode,
      returning: this.returning,
      onConflict: this.onConflict,
    }).then((res) => ({ data: res.data ?? null, error: asError(res.error) }));
  }
}

type LiveHandler = (payload: { eventType: string; new: Record<string, unknown> }) => void;

type LiveChannel = {
  stopped: boolean;
  on: (event: string, filter: { table?: string }, cb: LiveHandler) => LiveChannel;
  subscribe: () => LiveChannel;
};

const timers = new WeakMap<LiveChannel, ReturnType<typeof setInterval>>();

export const localClient = {
  auth: {
    async getUser() {
      const token = typeof window === "undefined" ? null : window.localStorage.getItem(TOKEN_KEY);
      if (!token) return { data: { user: null }, error: null };
      const res = await call({ op: "me" });
      if (res.error || !res.user) {
        window.localStorage.removeItem(TOKEN_KEY);
        return { data: { user: null }, error: asError(res.error) };
      }
      return { data: { user: res.user }, error: null };
    },
    async signInWithPassword({ email, password }: { email: string; password: string }) {
      const res = await call({ op: "login", username: email.trim(), password });
      if (res.error || !res.user || !res.token) {
        return { data: { user: null, session: null }, error: new Error(res.error?.message ?? "Invalid login credentials") };
      }
      window.localStorage.setItem(TOKEN_KEY, res.token);
      emit("SIGNED_IN");
      return { data: { user: res.user, session: { access_token: res.token } }, error: null };
    },
    async signOut() {
      await call({ op: "logout" });
      window.localStorage.removeItem(TOKEN_KEY);
      emit("SIGNED_OUT");
      return { error: null };
    },
    onAuthStateChange(cb: (event: string) => void) {
      listeners.add(cb);
      return {
        data: {
          subscription: {
            unsubscribe() {
              listeners.delete(cb);
            },
          },
        },
      };
    },
  },
  from(table: string) {
    return {
      select: () => new LocalQuery(table, "select"),
      insert: (payload: unknown) => new LocalQuery(table, "insert", payload),
      update: (payload: unknown) => new LocalQuery(table, "update", payload),
      delete: () => new LocalQuery(table, "delete"),
      upsert: (payload: unknown, opts?: { onConflict?: string }) => new LocalQuery(table, "upsert", payload, opts?.onConflict ?? null),
    };
  },
  rpc(fn: string, args: Record<string, unknown>) {
    return call({ op: "rpc", fn, args }).then((res) => ({ data: res.data ?? null, error: asError(res.error) }));
  },
  channel() {
    const handlers: { table?: string; cb: LiveHandler }[] = [];
    const ch: LiveChannel = {
      stopped: false,
      on(_event, filter, cb) {
        if (filter.table) handlers.push({ table: filter.table, cb });
        else handlers.push({ cb });
        return ch;
      },
      subscribe() {
        void (async () => {
          const first = await call({ op: "poll", since: -1 });
          if (ch.stopped) return;
          let since = first.revision ?? 0;
          const timer = setInterval(() => {
            void (async () => {
              const next = await call({ op: "poll", since });
              if (ch.stopped) return;
              since = next.revision ?? since;
              for (const change of next.changes ?? []) {
                for (const handler of handlers) {
                  if (handler.table && handler.table !== change.table) continue;
                  handler.cb({ eventType: change.event, new: change.row });
                }
              }
            })();
          }, 2000);
          timers.set(ch, timer);
        })();
        return ch;
      },
    };
    return ch;
  },
  removeChannel(channel: LiveChannel) {
    channel.stopped = true;
    const timer = timers.get(channel);
    if (timer) clearInterval(timer);
    timers.delete(channel);
  },
};
