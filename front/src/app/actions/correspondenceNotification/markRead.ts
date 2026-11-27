"use server";

import { runLesanAction } from "@/lib/lesan-action";
import type { ReqType } from "@/types/declarations/selectInp";

type SetInput = Omit<ReqType["main"]["correspondenceNotification"]["markRead"]["set"], "activeRoleId"> & {
  activeRoleId?: string;
};

export const markRead = async (
  data: SetInput,
  getSelection: Record<string, unknown> = {
  _id: 1,
  channel: 1,
  status: 1,
  title: 1,
  body: 1,
  payload: 1,
  readAt: 1,
  sentAt: 1,
  createdAt: 1,
  correspondence: { _id: 1, number: 1, subject: 1 },
  routing: { _id: 1 },
},
) => runLesanAction("correspondenceNotification", "markRead", data, getSelection, 'خطا در دریافت اعلان\u200cها');
