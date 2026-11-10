import { getSetup } from "./get/mod.ts";
import { getsSetup } from "./gets/mod.ts";
import { countSetup } from "./count/mod.ts";
import { markReadSetup } from "./markRead/mod.ts";
import { markAllReadSetup } from "./markAllRead/mod.ts";
import { dispatchSetup } from "./dispatch/mod.ts";

export const correspondenceNotificationSetup = () => {
  getSetup();
  getsSetup();
  countSetup();
  markReadSetup();
  markAllReadSetup();
  dispatchSetup();
};
