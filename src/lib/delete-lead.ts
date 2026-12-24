import "server-only";
import { and, eq, inArray, notInArray, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { productLabel } from "./constants";
import { metaLeadIdOf } from "./meta-crm";
import type { Tx } from "./policies";
import { deleteFile } from "./storage";

// Permanent deletion of leads (test entries, spam, KVKK deletion requests).
// - Customers and people with policies are never deleted here; only a single request of theirs can be.
// - The raw form copies in the inbox go too. For Meta leads only the lead id is kept there, so "Meta'dan çek"
//   does not bring the deleted lead back.

const { contacts, requests, activities, reminders, documents, policies, inbox, metaEvents } = schema;

export type DeleteLeadResult = { ok: true; person: boolean; contactId: string } | { ok: false; error: string };

type Req = typeof requests.$inferSelect;

/** Removes the raw form copies of these requests and stops their unsent Meta events. */
async function forgetSources(tx: Tx, reqs: Req[]) {
  if (!reqs.length) return;
  const ids = reqs.map((r) => r.id);
  const leadIds = [...new Set(reqs.flatMap((r) => [...r.metaLeadIds, metaLeadIdOf(r.externalId)]).filter((x): x is string => !!x))];
  await tx
    .update(metaEvents)
    .set({ status: "expired" })
    .where(and(inArray(metaEvents.requestId, ids), inArray(metaEvents.status, ["pending", "failed"])));
  await tx
    .delete(inbox)
    .where(
      or(
        inArray(inbox.requestId, ids),
        leadIds.length ? and(eq(inbox.channel, "meta"), inArray(sql`${inbox.payload}->>'leadgen_id'`, leadIds)) : undefined,
      ),
    );
  if (leadIds.length) {
    await tx.insert(inbox).values(leadIds.map((id) => ({ channel: "meta", status: "processed", payload: { leadgen_id: id, deleted: true } })));
  }
}

/** Deletes the person with everything under them. Returns the storage keys of their files. */
async function removePerson(tx: Tx, contactId: string) {
  await forgetSources(tx, await tx.select().from(requests).where(eq(requests.contactId, contactId)));
  const files = await tx.select({ key: documents.storageKey }).from(documents).where(eq(documents.contactId, contactId));
  await tx.delete(contacts).where(eq(contacts.id, contactId)); // requests, notes, alarms, documents cascade
  return files.map((f) => f.key);
}

async function hasPolicy(tx: Tx, contactId: string) {
  const [p] = await tx.select({ id: policies.id }).from(policies).where(eq(policies.contactId, contactId)).limit(1);
  return !!p;
}

/** Files go after the commit; one that cannot be removed must not bring the lead back. */
async function removeFiles(keys: string[]) {
  for (const r of await Promise.allSettled(keys.map(deleteFile))) if (r.status === "rejected") console.error("Lead file not deleted", r.reason);
}

/**
 * Deletes one request (a card of the Lead Merkezi). When it is the only thing known about a lead
 * (no other request, no policy, not a customer) the person is deleted with it.
 */
export async function deleteRequest(requestId: string, userId: string): Promise<DeleteLeadResult> {
  const db = await getDb();
  const [found] = await db.select({ contactId: requests.contactId }).from(requests).where(eq(requests.id, requestId));
  if (!found) return { ok: false, error: "Bu lead zaten silinmiş." };
  const contactId = found.contactId;
  const out = await db.transaction(async (tx) => {
    // Locked, so a form arriving at the same moment waits instead of being deleted with the person.
    const [c] = await tx.select().from(contacts).where(eq(contacts.id, contactId)).for("update");
    const [r] = await tx.select().from(requests).where(eq(requests.id, requestId));
    if (!c || !r) return null;
    const [other] = await tx
      .select({ id: requests.id })
      .from(requests)
      .where(and(eq(requests.contactId, contactId), sql`${requests.id} <> ${requestId}`))
      .limit(1);
    if (!other && c.lifecycle === "lead" && !(await hasPolicy(tx, contactId))) return { person: true, files: await removePerson(tx, contactId) };

    await forgetSources(tx, [r]);
    await tx.delete(reminders).where(eq(reminders.requestId, requestId));
    // Notes and calls are about the person and stay; the form answers and stage moves go with the request.
    await tx.delete(activities).where(and(eq(activities.requestId, requestId), notInArray(activities.type, ["note", "call", "whatsapp"])));
    await tx.delete(requests).where(eq(requests.id, requestId));
    await tx.insert(activities).values({ contactId, userId, type: "system", body: `Talep silindi: ${productLabel(r.product)}` });
    return { person: false, files: [] };
  });
  if (!out) return { ok: false, error: "Bu lead zaten silinmiş." };
  await removeFiles(out.files);
  return { ok: true, person: out.person, contactId };
}

/** Deletes a lead's whole profile. Refused for customers and for anyone with a policy on record. */
export async function deletePerson(contactId: string): Promise<DeleteLeadResult> {
  const db = await getDb();
  const out = await db.transaction(async (tx) => {
    const [c] = await tx.select().from(contacts).where(eq(contacts.id, contactId)).for("update");
    if (!c) return { error: "Bu lead zaten silinmiş." };
    if (c.lifecycle !== "lead") return { error: "Müşteriler silinemez." };
    if (await hasPolicy(tx, contactId)) return { error: "Bu kişinin kayıtlı poliçesi var. Önce poliçelerini silin." };
    return { files: await removePerson(tx, contactId) };
  });
  if ("error" in out) return { ok: false, error: out.error! };
  await removeFiles(out.files!);
  return { ok: true, person: true, contactId };
}
