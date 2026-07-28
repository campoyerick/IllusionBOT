import NextAuth from "next-auth";
import Discord from "next-auth/providers/discord";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "./prisma";

const GUILD_ID = process.env.DISCORD_GUILD_ID || "";
const MOD_ROLE = process.env.STAFF_MOD_ROLE_ID || "";
const ADMIN_ROLE = process.env.STAFF_ADMIN_ROLE_ID || "";

export type PanelRole = "admin" | "mod" | "denied";

async function resolveStaffRole(accessToken: string | undefined): Promise<PanelRole> {
  if (!GUILD_ID || !accessToken) return "denied";
  try {
    const res = await fetch(
      `https://discord.com/api/v10/users/@me/guilds/${GUILD_ID}/member`,
      { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store" },
    );
    if (!res.ok) return "denied";
    const member = (await res.json()) as { roles?: string[] };
    const roles = new Set(member.roles || []);
    if (ADMIN_ROLE && roles.has(ADMIN_ROLE)) return "admin";
    if (MOD_ROLE && roles.has(MOD_ROLE)) return "mod";
    return "denied";
  } catch {
    return "denied";
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  providers: [
    Discord({
      clientId: process.env.DISCORD_CLIENT_ID!,
      clientSecret: process.env.DISCORD_CLIENT_SECRET!,
      authorization: {
        params: { scope: "identify email guilds guilds.members.read" },
      },
    }),
  ],
  session: { strategy: "jwt" },
  callbacks: {
    async signIn({ account, user }) {
      if (account?.provider !== "discord") return false;
      const role = await resolveStaffRole(account.access_token);
      if (role === "denied") return "/login?error=AccessDenied";
      if (user.id) {
        await prisma.user.update({
          where: { id: user.id },
          data: { role, discordId: account.providerAccountId },
        }).catch(async () => {
          // user pode ainda não existir no adapter neste ponto
        });
      }
      (account as any)._panelRole = role;
      return true;
    },
    async jwt({ token, account, user, profile }) {
      if (account) {
        const role =
          (account as any)._panelRole ||
          (await resolveStaffRole(account.access_token));
        token.role = role;
        token.discordId = account.providerAccountId;
        if (user?.id) {
          await prisma.user
            .update({
              where: { id: user.id },
              data: { role: String(role), discordId: account.providerAccountId },
            })
            .catch(() => {});
        }
      }
      if (profile && "id" in profile) {
        token.discordId = String((profile as { id: string }).id);
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as any).id = token.sub;
        (session.user as any).role = token.role || "mod";
        (session.user as any).discordId = token.discordId || null;
      }
      return session;
    },
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
  trustHost: true,
});

export async function requireSession() {
  const session = await auth();
  if (!session?.user) return null;
  return session as typeof session & {
    user: {
      id: string;
      role: PanelRole;
      discordId?: string | null;
      name?: string | null;
      image?: string | null;
      email?: string | null;
    };
  };
}

export function isAdmin(session: { user?: { role?: string } } | null) {
  return session?.user?.role === "admin";
}
