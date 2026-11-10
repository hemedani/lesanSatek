import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  type CorrespondenceActor,
  type CorrespondenceUser,
  getCorrespondenceInbox,
} from "../service.ts";

export const getInboxFn: ActFn = async (body) => {
  const { set } = body.details;
  const { activeRoleId: _activeRoleId, ...filter } = set as Record<
    string,
    unknown
  >;
  const { activeRole, user } = await getAuth();
  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await getCorrespondenceInbox(
    actor,
    filter as Parameters<typeof getCorrespondenceInbox>[1],
  );
};
