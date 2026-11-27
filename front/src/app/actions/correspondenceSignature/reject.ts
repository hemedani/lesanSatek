"use server";

import { runLesanAction } from "@/lib/lesan-action";
import type { ReqType } from "@/types/declarations/selectInp";

type SetInput = Omit<ReqType["main"]["correspondenceSignature"]["reject"]["set"], "activeRoleId"> & {
  activeRoleId?: string;
};

export const reject = async (
  data: SetInput,
  getSelection: Record<string, unknown> = {
  _id: 1,
  role: 1,
  status: 1,
  order: 1,
  comment: 1,
  signedAt: 1,
  createdAt: 1,
  correspondence: { _id: 1, number: 1, subject: 1, status: 1 },
  user: { _id: 1, first_name: 1, last_name: 1 },
  unit: { _id: 1, name: 1 },
},
) => runLesanAction("correspondenceSignature", "reject", data, getSelection, 'خطا در انجام عملیات امضا');
