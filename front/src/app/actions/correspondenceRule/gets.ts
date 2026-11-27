"use server";

import { runLesanAction } from "@/lib/lesan-action";
import type { ReqType } from "@/types/declarations/selectInp";

type SetInput = Omit<ReqType["main"]["correspondenceRule"]["gets"]["set"], "activeRoleId"> & {
  activeRoleId?: string;
};

export const gets = async (
  data: SetInput,
  getSelection: Record<string, unknown> = {
  _id: 1,
  name: 1,
  description: 1,
  isActive: 1,
  priority: 1,
  trigger: 1,
  conditions: 1,
  actions: 1,
  stopOnMatch: 1,
  createdAt: 1,
  category: { _id: 1, name: 1 },
},
) => runLesanAction("correspondenceRule", "gets", data, getSelection, 'خطا در انجام عملیات قاعده خودکارسازی');
