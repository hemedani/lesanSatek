import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  type CorrespondenceActor,
  type CorrespondenceLinkFilter,
  type CorrespondenceUser,
  countCorrespondenceLinks,
} from "../../correspondence/service.ts";

export const countFn: ActFn = async (body) => {
  const { set } = body.details;
  const { activeRole, user } = await getAuth();
  const { activeRoleId: _activeRoleId, ...filter } = set as Record<
    string,
    unknown
  >;

  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return {
    qty: await countCorrespondenceLinks(
      actor,
      filter as CorrespondenceLinkFilter,
    ),
  };
};
