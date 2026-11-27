import type { SearchSelectOption } from "@/components/form/form-search-select";
import { gets as getUnits } from "@/app/actions/unit/gets";
import { gets as getOrganizations } from "@/app/actions/organization/gets";
import { getUsers } from "@/app/actions/user/getUsers";
import { gets as getCategories } from "@/app/actions/correspondenceCategory/gets";
import { gets as getTags } from "@/app/actions/tag/gets";

export async function fetchUnitOptions(search?: string, limit = 20): Promise<SearchSelectOption[]> {
  const result = await getUnits({ page: 1, limit, search }, { _id: 1, name: 1, type: 1 });
  if (!result.success || !Array.isArray(result.body)) return [];
  return (result.body as { _id?: string; name?: string; type?: string }[]).map((unit) => ({
    _id: unit._id || "",
    name: unit.name || "واحد بدون نام",
    sublabel: unit.type,
  }));
}

export async function fetchOrganizationOptions(
  search?: string,
  limit = 20,
): Promise<SearchSelectOption[]> {
  const result = await getOrganizations({ page: 1, limit, search }, { _id: 1, name: 1 });
  if (!result.success || !Array.isArray(result.body)) return [];
  return (result.body as { _id?: string; name?: string }[]).map((organization) => ({
    _id: organization._id || "",
    name: organization.name || "سازمان بدون نام",
  }));
}

export async function fetchCorrespondenceCategoryOptions(
  organizationId: string,
  search?: string,
  limit = 100,
): Promise<SearchSelectOption[]> {
  const result = await getCategories(
    { organizationId, isActive: true, page: 1, limit, search },
    { _id: 1, name: 1, parentCategory: { _id: 1, name: 1 } },
  );
  if (!result.success || !Array.isArray(result.body)) return [];
  return (result.body as { _id?: string; name?: string; parentCategory?: { name?: string } }[]).map(
    (category) => ({
      _id: category._id || "",
      name: category.name || "دسته بدون نام",
      sublabel: category.parentCategory?.name,
    }),
  );
}

export async function fetchTagOptions(search?: string, limit = 50): Promise<SearchSelectOption[]> {
  const result = await getTags({ page: 1, limit, search }, { _id: 1, name: 1, description: 1 });
  if (!result.success || !Array.isArray(result.body)) return [];
  return (result.body as { _id?: string; name?: string; description?: string }[]).map((tag) => ({
    _id: tag._id || "",
    name: tag.name || "برچسب",
    sublabel: tag.description,
  }));
}

export async function fetchUserOptions(search?: string, limit = 20): Promise<SearchSelectOption[]> {
  const result = await getUsers(
    { page: 1, limit, search },
    { _id: 1, first_name: 1, last_name: 1, position: 1 },
  );
  if (!result.success || !Array.isArray(result.body)) return [];
  return (
    result.body as { _id?: string; first_name?: string; last_name?: string; position?: string }[]
  ).map((user) => ({
    _id: user._id || "",
    name: [user.first_name, user.last_name].filter(Boolean).join(" ") || "کاربر",
    sublabel: user.position,
  }));
}
