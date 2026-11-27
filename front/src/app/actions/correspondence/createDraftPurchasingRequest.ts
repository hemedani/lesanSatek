"use server";

import { runLesanAction } from "@/lib/lesan-action";
import type { ReqType } from "@/types/declarations/selectInp";

type SetInput = Omit<ReqType["main"]["correspondence"]["createDraftPurchasingRequest"]["set"], "activeRoleId"> & {
  activeRoleId?: string;
};

export const createDraftPurchasingRequest = async (
  data: SetInput,
  getSelection: Record<string, unknown> = {
  _id: 1,
  number: 1,
  referenceNumber: 1,
  subject: 1,
  summary: 1,
  direction: 1,
  type: 1,
  status: 1,
  priority: 1,
  confidentiality: 1,
  dueDate: 1,
  registeredAt: 1,
  sentAt: 1,
  receivedAt: 1,
  createdAt: 1,
  sender: 1,
  senderUnit: { _id: 1, name: 1 },
  ownerUnit: { _id: 1, name: 1 },
  assignedTo: { _id: 1, first_name: 1, last_name: 1 },
  readByUsers: { _id: 1 },
},
) => runLesanAction("correspondence", "createDraftPurchasingRequest", data, getSelection, 'خطا در انجام عملیات مکاتبه');
