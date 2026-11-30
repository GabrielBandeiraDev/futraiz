import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Eye, EyeOff } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Crest, Wordmark } from "@/components/futraiz/brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { db as supabase, isLocalDb } from "@/lib/futraiz/db";
import { TEST_ADMIN_PASSWORD, TEST_ADMIN_USERNAME } from "@/lib/futraiz/test-login";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Entrar no painel do admin — FUTRAIZ" },
      { name: "description", content: "Acesso do administrador do racha FUTRAIZ." },
      { property: "og:title", content: "Painel do admin — FUTRAIZ" },
      { property: "og:description", content: "Acesso do administrador do racha FUTRAIZ." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [linkSent, setLinkSent] = useState(false);

  useEffect(() => {
    let active = true;
    const check = async () => {
      const { data } = await supabase.auth.getUser();
      if (active && data.user) await navigate({ to: "/admin", replace: true });
    };
    void check();
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN") void check();
    });
    return () => { active = false; data.subscription.unsubscribe(); };
  }, [navigate]);

  async function sendLink() {
    if (!email.trim()) { toast.error("Informe seu e-mail"); return; }
    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: `${window.location.origin}/auth` },
      });
      if (error) throw error;
      setLinkSent(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível enviar o link");
    } finally { setBusy(false); }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (isLocalDb || mode === "in") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        await navigate({ to: "/admin", replace: true });
      } else {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        if (data.session) await navigate({ to: "/admin", replace: true });
        else setSent(true);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro ao entrar";
      toast.error(msg.includes("Invalid login") ? "Usuário ou senha errados" : msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-8 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(2rem,env(safe-area-inset-top))]">
      <div className="panel-crest w-full max-w-sm rounded-2xl p-5 sm:p-6">
        <Link to="/" className="mb-5 flex flex-col items-center gap-2">
          <Crest className="h-24 w-24 sm:h-28 sm:w-28" />
          <Wordmark className="text-3xl" />
          <span className="font-heading text-xs text-gold">Painel do admin</span>
        </Link>
        {sent || linkSent ? (
          <p className="rounded-lg bg-muted p-4 text-center text-sm">
            {linkSent ? <>Mandamos um link de acesso pro <b>{email}</b>. Abra o e-mail e toque no link para entrar.</> : <>Mandamos um link de confirmação pro <b>{email}</b>. Abre o e-mail, confirma e depois entra aqui.</>}
          </p>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            {isLocalDb && (
              <div className="rounded-xl bg-muted p-3 text-center text-sm">
                <p className="text-muted-foreground">Acesso de teste no celular</p>
                <p className="mt-1 font-heading text-base text-gold">{TEST_ADMIN_USERNAME}</p>
                <p className="font-heading text-base tracking-wide">{TEST_ADMIN_PASSWORD}</p>
                <Button
                  type="button"
                  variant="outline"
                  className="mt-3 h-11 w-full"
                  onClick={() => {
                    setEmail(TEST_ADMIN_USERNAME);
                    setPassword(TEST_ADMIN_PASSWORD);
                  }}
                >
                  Preencher login
                </Button>
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="email">{isLocalDb ? "Usuário" : "E-mail"}</Label>
              <Input
                id="email"
                type={isLocalDb ? "text" : "email"}
                required
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoComplete={isLocalDb ? "username" : "email"}
                enterKeyHint="next"
                className="h-12 text-base"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Senha</Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={6}
                  autoComplete={mode === "in" || isLocalDb ? "current-password" : "new-password"}
                  enterKeyHint="go"
                  className="h-12 pr-14 text-base"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <Button
                  type="button"
                  variant="ghost"
                  className="absolute right-1 top-1 h-10 px-3"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Esconder senha" : "Mostrar senha"}
                >
                  {showPassword ? <EyeOff /> : <Eye />}
                </Button>
              </div>
            </div>
            <Button type="submit" variant="gold" className="h-12 w-full text-base" disabled={busy}>
              {isLocalDb || mode === "in" ? "Entrar" : "Criar conta"}
            </Button>
            {!isLocalDb && (
              <>
                <Button type="button" variant="outline" className="h-12 w-full" disabled={busy} onClick={sendLink}>
                  Entrar por link no e-mail
                </Button>
                <p className="text-center text-xs text-muted-foreground">
                  {mode === "in" ? (
                    <>
                      Primeira vez?{" "}
                      <Button variant="link" type="button" className="h-auto p-0 text-xs text-gold underline" onClick={() => setMode("up")}>
                        Criar conta de admin
                      </Button>
                    </>
                  ) : (
                    <>
                      A primeira conta criada vira o admin.{" "}
                      <Button variant="link" type="button" className="h-auto p-0 text-xs text-gold underline" onClick={() => setMode("in")}>
                        Já tenho conta
                      </Button>
                    </>
                  )}
                </p>
              </>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
