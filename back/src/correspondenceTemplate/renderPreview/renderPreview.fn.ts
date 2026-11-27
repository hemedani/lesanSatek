import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  type CorrespondenceActor,
  type CorrespondenceUser,
  renderTemplatePreview,
} from "../../correspondence/service.ts";

/**
 * The validator accepts `values` loosely (see `renderPreview.val.ts`), so the
 * payload is normalised here: only own, string-valued keys survive.
 */
const toStringMap = (value: unknown): Record<string, string> | undefined => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }

  const result: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (entry === null || entry === undefined) continue;
    result[key] = String(entry);
  }

  return result;
};

export const renderPreviewFn: ActFn = async (body) => {
  const { set } = body.details;
  const { activeRole, user } = await getAuth();
  const { activeRoleId: _activeRoleId, _id, values } = set as Record<
    string,
    unknown
  >;

  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await renderTemplatePreview(actor, {
    _id: String(_id),
    values: toStringMap(values),
  });
};
