"use server";

import { runLesanAction } from "@/lib/lesan-action";
import type { ReqType } from "@/types/declarations/selectInp";

type SetInput = Omit<ReqType["main"]["correspondenceNotification"]["markAllRead"]["set"], "activeRoleId"> & {
  activeRoleId?: string;
};

export const markAllRead = async (
  data: SetInput,
  getSelection: Record<string, unknown> = { updated: 1 },
) => runLesanAction("correspondenceNotification", "markAllRead", data, getSelection, 'خطا در دریافت اعلان\u200cها');
