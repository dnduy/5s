"use server";
import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/errors";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { markAlertRead, markAllAlertsRead, setEmailEnabled } from "@/server/services/alerts";
import { runAction } from "./_run";

export async function markAlertReadAction(alertId: string): Promise<ActionResult<null>> {
  const actor = await requireActor();
  const r = await runAction(async () => {
    await db.transaction((tx) => markAlertRead(tx, actor, alertId));
    return null;
  });
  if (r.ok) revalidatePath("/", "layout");
  return r;
}

export async function markAllAlertsReadAction(): Promise<ActionResult<null>> {
  const actor = await requireActor();
  const r = await runAction(async () => {
    await db.transaction((tx) => markAllAlertsRead(tx, actor));
    return null;
  });
  if (r.ok) revalidatePath("/", "layout");
  return r;
}

export async function setEmailEnabledAction(enabled: boolean): Promise<ActionResult<null>> {
  const actor = await requireActor();
  const r = await runAction(async () => {
    await db.transaction((tx) => setEmailEnabled(tx, actor, enabled));
    return null;
  });
  if (r.ok) {
    revalidatePath("/alerts");
    revalidatePath("/account");
  }
  return r;
}
