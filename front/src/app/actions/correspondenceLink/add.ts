"use server";

import { runLesanAction } from "@/lib/lesan-action";
import type { ReqType } from "@/types/declarations/selectInp";

type SetInput = Omit<ReqType["main"]["correspondenceLink"]["add"]["set"], "activeRoleId"> & {
  activeRoleId?: string;
};

export const add = async (
  data: SetInput,
  getSelection: Record<string, unknown> = {
  _id: 1,
  entityType: 1,
  entityId: 1,
  relation: 1,
  autoCreated: 1,
  note: 1,
  snapshot: 1,
  createdAt: 1,
},
) => runLesanAction("correspondenceLink", "add", data, getSelection, 'خطا در انجام عملیات پیوند مکاتبه');
