interface OrgRole {
  roleId?: string;
  scopeType?: string;
  scopeId?: string;
}

interface OrgUser {
  roles?: OrgRole[];
  units?: { _id: string; organization?: { _id?: string } }[];
  organizations?: { _id: string }[];
}

function roleOf(user: OrgUser | null | undefined, activeRoleId?: string): OrgRole | undefined {
  return user?.roles?.find((role) => role.roleId === activeRoleId);
}

export function resolveOrganizationId(
  user: OrgUser | null | undefined,
  activeRoleId?: string,
): string | undefined {
  const role = roleOf(user, activeRoleId);

  if (role?.scopeType === "organization" && role.scopeId) return role.scopeId;

  if (role?.scopeType === "unit" && role.scopeId) {
    const unit = user?.units?.find((item) => item._id === role.scopeId);
    if (unit?.organization?._id) return unit.organization._id;
  }

  if (user?.organizations?.length === 1) return user.organizations[0]._id;

  const unitOrganization = user?.units?.find((unit) => unit.organization?._id)?.organization?._id;
  return unitOrganization || user?.organizations?.[0]?._id;
}

export function resolveActiveUnitId(
  user: OrgUser | null | undefined,
  activeRoleId?: string,
): string | undefined {
  const role = roleOf(user, activeRoleId);
  if (role?.scopeType === "unit" && role.scopeId) return role.scopeId;
  return user?.units?.[0]?._id;
}
