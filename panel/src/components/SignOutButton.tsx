import { signOut } from "@/lib/auth";
import { Button } from "@heroui/react";

export function SignOutButton() {
  return (
    <form
      action={async () => {
        "use server";
        await signOut({ redirectTo: "/login" });
      }}
      style={{ marginTop: 10 }}
    >
      <Button type="submit" variant="secondary" size="sm" fullWidth>
        Sair
      </Button>
    </form>
  );
}
