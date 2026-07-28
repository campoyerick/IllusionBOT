import { Button } from "@heroui/react";
import { signIn } from "@/lib/auth";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const denied = params.error === "AccessDenied" || params.error === "Configuration";

  return (
    <main
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        padding: "2rem",
      }}
    >
      <div className="panel-card" style={{ width: "100%", maxWidth: 420, textAlign: "center" }}>
        <div style={{ color: "var(--illusion-accent)", letterSpacing: "0.14em", fontSize: "0.75rem" }}>
          ILLUSION COMMUNITY
        </div>
        <h1 style={{ margin: "0.5rem 0 0.35rem", fontSize: "1.8rem" }}>Painel Staff</h1>
        <p className="panel-muted">
          Entre com Discord. Apenas cargos de moderação/admin do servidor têm acesso.
        </p>
        {denied ? (
          <p style={{ color: "var(--illusion-danger)", marginTop: "1rem" }}>
            Acesso negado. Você precisa do cargo de staff no servidor.
          </p>
        ) : null}
        <form
          action={async () => {
            "use server";
            await signIn("discord", { redirectTo: "/dashboard" });
          }}
          style={{ marginTop: "1.5rem" }}
        >
          <Button type="submit" variant="primary" fullWidth>
            Entrar com Discord
          </Button>
        </form>
      </div>
    </main>
  );
}
