import { cookies } from "next/headers"

import { AuthGuard } from "@/components/auth/auth-guard"
import { AccessDenied } from "@/components/auth/access-denied"
import { PanelShell } from "@/components/layout/panel-shell"
import { ACTIVE_ROLE_COOKIE } from "@/lib/session-cookies"
import { getSessionRoles } from "@/lib/token-roles"

/**
 * Roles allowed into the system-administration panel — kept in sync with
 * `requiredRole` for the `admin` panel in `lib/roles.ts`.
 *
 * The check runs on the server, before `children` render: the client-side
 * `AuthGuard` only redirects after hydration, which is too late to keep
 * `/admin/users` from streaming the whole user directory into the HTML.
 *
 * The roles come from the httpOnly session token, not from `satek_roleName`.
 * That cookie is deliberately client-readable (the UI switches the active role
 * without a round-trip) and therefore client-writable: keying the gate off it
 * would let a store head rename themselves into the administration panel.
 */
const ADMIN_ROLES = ["Manager", "Admin", "OrgHead"]

/** Where a role that may not use `/admin` belongs instead. */
const HOME_BY_ROLE: Record<string, string> = {
  StoreHead: "/storehead",
  UnitHead: "/unit-head",
  Employee: "/requests",
  Ordinary: "/ordinary",
}

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const roles = await getSessionRoles()
  const activeRoleId = (await cookies()).get(ACTIVE_ROLE_COOKIE)?.value ?? ""

  const allowed = roles.some((role) => ADMIN_ROLES.includes(role.name ?? ""))
  const denied = roles.length > 0 && !allowed

  // The role to send a denied visitor back to: the one they had selected, else
  // the first non-admin role on the account.
  const homeRole =
    roles.find((role) => role.roleId === activeRoleId)?.name ??
    roles.find((role) => !ADMIN_ROLES.includes(role.name ?? ""))?.name ??
    ""

  return (
    <AuthGuard>
      {denied ? (
        <main className="flex min-h-screen items-center justify-center px-6">
          <AccessDenied
            message="پنل مدیریت فقط برای مدیر سامانه و رئیس سازمان در دسترس است."
            backHref={HOME_BY_ROLE[homeRole] ?? "/"}
            backLabel="بازگشت به پنل خودم"
          />
        </main>
      ) : (
        <PanelShell panel="admin">{children}</PanelShell>
      )}
    </AuthGuard>
  )
}
