"use server";

import { runLesanAction } from "@/lib/lesan-action";
import type { ReqType } from "@/types/declarations/selectInp";

type SetInput = Omit<ReqType["main"]["correspondenceCategory"]["update"]["set"], "activeRoleId"> & {
  activeRoleId?: string;
};

export const update = async (
  data: SetInput,
  getSelection: Record<string, unknown> = {
  _id: 1,
  name: 1,
  enName: 1,
  description: 1,
  keywords: 1,
  defaultPriority: 1,
  defaultConfidentiality: 1,
  isActive: 1,
  createdAt: 1,
  parentCategory: { _id: 1, name: 1 },
  defaultAssigneeUnit: { _id: 1, name: 1 },
},
) => runLesanAction("correspondenceCategory", "update", data, getSelection, 'خطا در انجام عملیات دسته\u200cبندی مکاتبه');
