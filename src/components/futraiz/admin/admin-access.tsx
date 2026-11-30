import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { localClient } from "@/lib/futraiz/local-client";

type LoginLog = {
  id: string;
  username: string;
  logged_at: string;
  ok: boolean;
  ip: string | null;
};

function asLog(value: unknown): LoginLog | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (typeof row["id"] !== "string" || typeof row["username"] !== "string" || typeof row["logged_at"] !== "string" || typeof row["ok"] !== "boolean") return null;
  const ip = row["ip"];
  return { id: row["id"], username: row["username"], logged_at: row["logged_at"], ok: row["ok"], ip: typeof ip === "string" ? ip : null };
}

export function AdminAccess() {
  const logs = useQuery({
    queryKey: ["login-logs"],
    queryFn: async () => {
      const { data, error } = await localClient.from("login_logs").select().order("logged_at", { ascending: false });
      if (error) throw error;
      return (Array.isArray(data) ? data : []).flatMap((row) => {
        const log = asLog(row);
        return log ? [log] : [];
      });
    },
  });

  if (logs.isLoading) return <p className="text-sm text-muted-foreground">Carregando acessos…</p>;
  if (logs.isError) return <p className="text-sm text-destructive">Não foi possível carregar os acessos.</p>;
  if (!logs.data || logs.data.length === 0) return <p className="text-sm text-muted-foreground">Ninguém entrou ainda.</p>;

  return (
    <section className="space-y-2">
      <h2 className="font-display text-2xl text-gold">Acessos</h2>
      <ul className="max-h-[32rem] space-y-2 overflow-y-auto">
        {logs.data.map((log) => (
          <li key={log.id} className="panel-crest rounded-xl px-3 py-2">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-heading text-base">{log.username || "—"}</span>
              <span className={log.ok ? "font-heading text-xs text-gold" : "font-heading text-xs text-destructive"}>{log.ok ? "Entrou" : "Não entrou"}</span>
            </div>
            <p className="text-sm text-muted-foreground">{format(new Date(log.logged_at), "dd/MM/yyyy 'às' HH:mm:ss")}</p>
            {log.ip && <p className="text-xs text-muted-foreground">{log.ip}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
