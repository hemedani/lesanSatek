import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  addTemplate,
  type CorrespondenceActor,
  type CorrespondenceUser,
} from "../../correspondence/service.ts";

export const addFn: ActFn = async (body) => {
  const { set, get } = body.details;
  const { activeRole, user } = await getAuth();
  const { activeRoleId: _activeRoleId, ...input } = set as Record<
    string,
    unknown
  >;

  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await addTemplate(
    actor,
    { ...input, get } as Parameters<typeof addTemplate>[1],
  );
};
