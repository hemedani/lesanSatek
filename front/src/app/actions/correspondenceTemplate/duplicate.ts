"use server";

import { runLesanAction } from "@/lib/lesan-action";
import type { ReqType } from "@/types/declarations/selectInp";

type SetInput = Omit<ReqType["main"]["correspondenceTemplate"]["duplicate"]["set"], "activeRoleId"> & {
  activeRoleId?: string;
};

export const duplicate = async (
  data: SetInput,
  getSelection: Record<string, unknown> = {
  _id: 1,
  name: 1,
  enName: 1,
  description: 1,
  subjectTemplate: 1,
  bodyTemplate: 1,
  direction: 1,
  type: 1,
  defaultPriority: 1,
  defaultConfidentiality: 1,
  variables: 1,
  isActive: 1,
  version: 1,
  createdAt: 1,
  category: { _id: 1, name: 1 },
},
) => runLesanAction("correspondenceTemplate", "duplicate", data, getSelection, 'خطا در انجام عملیات قالب مکاتبه');
