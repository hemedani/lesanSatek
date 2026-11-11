import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  type CorrespondenceActor,
  type CorrespondenceUser,
  type ReplyCorrespondenceInput,
  replyToCorrespondence,
} from "../service.ts";

export const replyFn: ActFn = async (body) => {
  const { set, get } = body.details;
  const { activeRole, user } = await getAuth();
  const {
    activeRoleId: _activeRoleId,
    _id,
    subject,
    content,
    attachmentIds,
  } = set as Record<string, unknown>;

  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await replyToCorrespondence(actor, {
    _id: String(_id),
    subject: subject as string | undefined,
    content: content as string | undefined,
    attachmentIds: Array.isArray(attachmentIds)
      ? attachmentIds.map((id) => String(id))
      : undefined,
    get,
  } as ReplyCorrespondenceInput);
};
