import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  type CorrespondenceActor,
  type CorrespondenceUser,
  renderTemplatePreview,
} from "../../correspondence/service.ts";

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
    values: values as Record<string, string> | undefined,
  });
};
