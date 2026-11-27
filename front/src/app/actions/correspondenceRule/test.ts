"use server";

import { runLesanAction } from "@/lib/lesan-action";
import type { ReqType } from "@/types/declarations/selectInp";

type SetInput = Omit<ReqType["main"]["correspondenceRule"]["test"]["set"], "activeRoleId"> & {
  activeRoleId?: string;
};

export const test = async (
  data: SetInput,
  getSelection: Record<string, unknown> = { matched: 1, ruleId: 1 },
) => runLesanAction("correspondenceRule", "test", data, getSelection, 'خطا در انجام عملیات قاعده خودکارسازی');
