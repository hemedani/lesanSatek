"use server";

import { runLesanAction } from "@/lib/lesan-action";
import type { ReqType } from "@/types/declarations/selectInp";

type SetInput = Omit<ReqType["main"]["correspondenceRouting"]["complete"]["set"], "activeRoleId"> & {
  activeRoleId?: string;
};

export const complete = async (
  data: SetInput,
  getSelection: Record<string, unknown> = {
  _id: 1,
  action: 1,
  status: 1,
  sequence: 1,
  instruction: 1,
  dueDate: 1,
  isUrgent: 1,
  isBlocking: 1,
  readAt: 1,
  decidedAt: 1,
  completedAt: 1,
  comment: 1,
  createdAt: 1,
  correspondence: { _id: 1, number: 1, subject: 1, status: 1, direction: 1 },
  fromUnit: { _id: 1, name: 1 },
  fromUser: { _id: 1, first_name: 1, last_name: 1 },
  toUnit: { _id: 1, name: 1 },
  toUser: { _id: 1, first_name: 1, last_name: 1 },
},
) => runLesanAction("correspondenceRouting", "complete", data, getSelection, 'خطا در انجام عملیات ارجاع');
