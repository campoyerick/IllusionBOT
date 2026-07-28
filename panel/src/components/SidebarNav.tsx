"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/dashboard/config", label: "Config" },
  { href: "/dashboard/tops", label: "Tops / Call" },
  { href: "/dashboard/tickets", label: "Tickets" },
  { href: "/dashboard/moderacao", label: "Moderação" },
  { href: "/dashboard/registro", label: "Registro" },
  { href: "/dashboard/instagram", label: "Instagram" },
  { href: "/dashboard/tellonym", label: "Tellonym" },
  { href: "/dashboard/convites", label: "Convites" },
  { href: "/dashboard/logs", label: "Logs" },
];

export function SidebarNav() {
  const pathname = usePathname();
  return (
    <nav style={{ display: "flex", flexDirection: "column", gap: 4, flex: 1 }}>
      {NAV.map((item) => {
        const active =
          item.href === "/dashboard"
            ? pathname === "/dashboard"
            : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            style={{
              padding: "0.55rem 0.75rem",
              borderRadius: 10,
              background: active ? "rgba(43,127,255,0.18)" : "transparent",
              color: active ? "#fff" : "rgba(232,238,252,0.78)",
              border: active ? "1px solid rgba(43,127,255,0.35)" : "1px solid transparent",
              fontSize: "0.92rem",
            }}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
