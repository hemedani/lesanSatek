import { cookies } from "next/headers"

import { TOKEN_COOKIE } from "@/lib/session-cookies"

/**
 * Reads the roles out of the session token instead of the `satek_roleName`
 * cookie.
 *
 * The role-name cookie is deliberately client-readable (the UI switches the
 * active role without a round-trip), which also makes it client-*writable*: a
 * store head could set it to `Admin` and get `app/admin/layout.tsx` to stream
 * the administration shell. The token is `httpOnly` and signed, and the backend
 * verifies it on every data call, so it is the only trustworthy source for a
 * server-side routing decision.
 *
 * The signature is not re-verified here: a forged payload cannot fetch any data
 * (the backend rejects the token), so the worst case is rendering a shell whose
 * server actions all come back denied.
 */

export interface SessionRole {
  roleId?: string
  name?: string
}

interface TokenPayload {
  roles?: SessionRole[]
  exp?: number
}

function decodePayload(token: string): TokenPayload | null {
  const segment = token.split(".")[1]
  if (!segment) return null

  try {
    const normalised = segment.replace(/-/g, "+").replace(/_/g, "/")
    const padded = normalised.padEnd(
      normalised.length + ((4 - (normalised.length % 4)) % 4),
      "=",
    )
    const json = Buffer.from(padded, "base64").toString("utf8")

    return JSON.parse(json) as TokenPayload
  } catch {
    return null
  }
}

/** Roles carried by the session token, or `[]` when signed out or expired. */
export async function getSessionRoles(): Promise<SessionRole[]> {
  const token = (await cookies()).get(TOKEN_COOKIE)?.value
  if (!token) return []

  const payload = decodePayload(token)
  if (!payload) return []

  if (typeof payload.exp === "number" && payload.exp * 1000 <= Date.now()) {
    return []
  }

  return (payload.roles ?? []).filter((role) => Boolean(role?.name))
}

/** Role names carried by the session token. */
export async function getSessionRoleNames(): Promise<string[]> {
  return (await getSessionRoles())
    .map((role) => role.name)
    .filter((name): name is string => Boolean(name))
}
