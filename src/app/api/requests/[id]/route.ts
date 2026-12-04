import { NextRequest, NextResponse } from "next/server";
import { requireModuleAccess } from "@/lib/auth";
import { getDb, runInTransaction, logAudit, toPlainRow } from "@/lib/db";
import { sanitizeText } from "@/lib/crypto";
import { emitRealtimeEvent } from "@/lib/realtime";
import { LOGISTICS_TYPES } from "@/lib/requests";
import {
  RequestRow,
  getRequestById,
  isRequesterSide,
  canViewRequest,
  hasOrgDeclined,
  getVisibleMessages,
  addMessage,
  notifyOrgUsers,
  notifyRequesterSide,
  orgsInThread,
  activeRecyclingOrgCount,
  declinedOrgCount,
} from "@/lib/request-service";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  const auth = await requireModuleAccess("requests");
  if (auth.error) return auth.error;
  const { user } = auth;
  const { id } = await ctx.params;
  const db = getDb();

  const row = getRequestById(db, Number(id));
  // 404 (not 403) so request ids cannot be probed across accounts
  if (!row || !canViewRequest(db, user, row)) return fail("Request not found.", 404);

  const category = toPlainRow<{ name: string }>(
    row.plastic_category_code
      ? db.prepare("SELECT name FROM plastic_categories WHERE code = ?").get(row.plastic_category_code)
      : null
  );

  return NextResponse.json({
    request: { ...row, category_name: category?.name ?? null },
    messages: getVisibleMessages(db, user, row.id),
    permissions: permissionsFor(db, user, row),
  });
}

function permissionsFor(db: ReturnType<typeof getDb>, user: Parameters<typeof isRequesterSide>[0], r: RequestRow) {
  const isRecycler = user.role_code === "RECYCLING_COMPANY" && !!user.organization_id;
  const mine = isRecycler && r.responding_org_id === user.organization_id;
  const alreadyDeclined = isRecycler && hasOrgDeclined(db, r.id, user.organization_id);
  const open = r.status === "PENDING";
  return {
    canAccept: isRecycler && open && !alreadyDeclined,
    canDecline: isRecycler && open && !alreadyDeclined,
    canComplete: mine && r.status === "ACCEPTED",
    canCancel: (isRequesterSide(user, r) || user.role_code === "SUPER_ADMIN") && (open || r.status === "ACCEPTED"),
    canReply:
      (r.status === "PENDING" || r.status === "ACCEPTED") &&
      (isRequesterSide(user, r) ||
        user.role_code === "SUPER_ADMIN" ||
        (isRecycler && !alreadyDeclined && (open || mine))),
  };
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const auth = await requireModuleAccess("requests");
  if (auth.error) return auth.error;
  const { user } = auth;
  const { id } = await ctx.params;

  try {
    const body = await req.json();
    const action = sanitizeText(body.action, 20);
    const message = sanitizeText(body.message, 1000);
    const scheduledDate = sanitizeText(body.scheduledDate, 10) || null;

    const db = getDb();
    const existing = getRequestById(db, Number(id));
    if (!existing || !canViewRequest(db, user, existing)) return fail("Request not found.", 404);
    const ref = existing.request_ref;
    let eventMessage = `Request ${ref} updated`;

    const result = runInTransaction((tx) => {
      // Re-read inside the write lock so two companies cannot both accept
      const r = getRequestById(tx, existing.id)!;
      const p = permissionsFor(tx, user, r);

      switch (action) {
        case "accept": {
          if (user.role_code !== "RECYCLING_COMPANY" || !user.organization_id) {
            return { error: "Only recycling companies can accept requests.", status: 403 };
          }
          if (!p.canAccept) {
            return {
              error:
                r.status === "PENDING"
                  ? "You have already declined this request."
                  : `This request is no longer open (${r.status.toLowerCase()}).`,
              status: 409,
            };
          }
          if (LOGISTICS_TYPES.includes(r.request_type as never)) {
            if (!scheduledDate || !/^\d{4}-\d{2}-\d{2}$/.test(scheduledDate)) {
              return { error: "Please confirm the date you can pick up or receive the load.", status: 400 };
            }
            const todayEAT = new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);
            if (scheduledDate < todayEAT) return { error: "Scheduled date cannot be in the past.", status: 400 };
          }
          const org = toPlainRow<{ name: string }>(
            tx.prepare("SELECT name FROM organizations WHERE id = ?").get(user.organization_id)
          );
          const reply = message || "Request accepted.";
          // Compare-and-set: only one recycler can win the request
          const upd = tx
            .prepare(
              `UPDATE service_requests
                  SET status = 'ACCEPTED', responded_by_user_id = ?, responded_by_name = ?,
                      responding_org_id = ?, responding_org_name = ?, response_message = ?,
                      scheduled_date = ?, responded_at = strftime('%Y-%m-%dT%H:%M:%SZ','now'), updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')
                WHERE id = ? AND status = 'PENDING'`
            )
            .run(user.id, user.full_name, user.organization_id, org?.name ?? "Recycling company", reply, scheduledDate, r.id);
          if (Number(upd.changes) !== 1) return { error: "Another recycling company accepted this request first.", status: 409 };

          addMessage(tx, { requestId: r.id, user, message: reply, kind: "ACCEPTED" });
          notifyRequesterSide(tx, r, {
            title: "Your request was accepted",
            message: `${org?.name ?? "A recycling company"} accepted "${r.title}"${scheduledDate ? ` for ${scheduledDate}` : ""}. Reply: ${reply}`,
            severity: "SUCCESS",
          });
          // Other recyclers who had questions in the thread learn it is gone
          for (const orgId of orgsInThread(tx, r.id)) {
            if (orgId !== user.organization_id) {
              notifyOrgUsers(tx, orgId, {
                title: "Request taken by another company",
                message: `"${r.title}" (${ref}) has been accepted by another recycling company.`,
                ref,
              });
            }
          }
          eventMessage = `Request ${ref} accepted`;
          break;
        }

        case "decline": {
          if (user.role_code !== "RECYCLING_COMPANY" || !user.organization_id) {
            return { error: "Only recycling companies can decline requests.", status: 403 };
          }
          if (!p.canDecline) return { error: "This request can no longer be declined by you.", status: 409 };
          if (!message) return { error: "Please give a short reason so the requester knows why.", status: 400 };

          const org = toPlainRow<{ name: string }>(
            tx.prepare("SELECT name FROM organizations WHERE id = ?").get(user.organization_id)
          );
          addMessage(tx, { requestId: r.id, user, message, kind: "DECLINED" });

          // A decline only closes the request once every active recycling company has declined it
          const allDeclined = declinedOrgCount(tx, r.id) >= activeRecyclingOrgCount(tx);
          if (allDeclined) {
            tx.prepare(
              `UPDATE service_requests
                  SET status = 'DECLINED', responded_by_user_id = ?, responded_by_name = ?,
                      responding_org_id = ?, responding_org_name = ?, response_message = ?,
                      responded_at = strftime('%Y-%m-%dT%H:%M:%SZ','now'), updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')
                WHERE id = ? AND status = 'PENDING'`
            ).run(user.id, user.full_name, user.organization_id, org?.name ?? null, message, r.id);
          }
          notifyRequesterSide(tx, r, {
            title: allDeclined ? "Your request was declined" : "A recycling company declined your request",
            message: allDeclined
              ? `${org?.name ?? "A recycling company"} declined "${r.title}": ${message}`
              : `${org?.name ?? "A recycling company"} declined "${r.title}": ${message}. It is still open to other recycling companies.`,
            severity: allDeclined ? "ALERT" : "WARNING",
          });
          eventMessage = `Request ${ref} declined`;
          break;
        }

        case "reply": {
          if (!message) return { error: "Write a message first.", status: 400 };
          if (!p.canReply) return { error: "This conversation is closed.", status: 409 };
          addMessage(tx, { requestId: r.id, user, message, kind: "REPLY" });

          if (isRequesterSide(user, r)) {
            // Requester → the accepting company, or every company already talking to them
            const orgs = r.responding_org_id ? [r.responding_org_id] : orgsInThread(tx, r.id);
            for (const orgId of orgs) {
              notifyOrgUsers(tx, orgId, {
                title: "New reply on a request",
                message: `${user.full_name} replied on "${r.title}": ${message.slice(0, 140)}`,
                severity: "INFO",
                ref,
              });
            }
          } else {
            notifyRequesterSide(
              tx,
              r,
              {
                title: "New reply on your request",
                message: `${user.full_name} replied on "${r.title}": ${message.slice(0, 140)}`,
                severity: "INFO",
              },
              user.id
            );
          }
          eventMessage = `New reply on request ${ref}`;
          break;
        }

        case "cancel": {
          if (!p.canCancel) return { error: "This request can no longer be cancelled.", status: 409 };
          tx.prepare(
            "UPDATE service_requests SET status = 'CANCELLED', updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?"
          ).run(r.id);
          addMessage(tx, { requestId: r.id, user, message: message || "Request cancelled by requester.", kind: "CANCELLED" });
          const orgs = r.responding_org_id ? [r.responding_org_id] : orgsInThread(tx, r.id);
          for (const orgId of orgs) {
            notifyOrgUsers(tx, orgId, {
              title: "Request cancelled",
              message: `"${r.title}" (${ref}) was cancelled by the requester.`,
              severity: "WARNING",
              ref,
            });
          }
          eventMessage = `Request ${ref} cancelled`;
          break;
        }

        case "complete": {
          if (!p.canComplete) return { error: "Only the accepting company can mark an accepted request complete.", status: 409 };
          tx.prepare(
            `UPDATE service_requests
                SET status = 'COMPLETED', completed_at = strftime('%Y-%m-%dT%H:%M:%SZ','now'), updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')
              WHERE id = ?`
          ).run(r.id);
          addMessage(tx, { requestId: r.id, user, message: message || "Marked as completed.", kind: "COMPLETED" });
          notifyRequesterSide(tx, r, {
            title: "Request completed",
            message: `"${r.title}" has been marked complete by ${r.responding_org_name ?? "the recycling company"}.`,
            severity: "SUCCESS",
          });
          eventMessage = `Request ${ref} completed`;
          break;
        }

        default:
          return { error: "Unknown action.", status: 400 };
      }

      logAudit(tx, {
        userId: user.id,
        userEmail: user.email,
        userRole: user.role_code,
        action: `REQUEST_${action.toUpperCase()}`,
        entityType: "service_requests",
        entityId: ref,
        details: message ? message.slice(0, 200) : null,
      });
      return { ok: true as const };
    });

    if ("error" in result) return fail(result.error as string, result.status as number);

    emitRealtimeEvent({ type: "REQUEST_UPDATED", message: eventMessage, payload: { ref } });

    const fresh = getRequestById(db, existing.id)!;
    return NextResponse.json({
      request: fresh,
      messages: getVisibleMessages(db, user, fresh.id),
      permissions: permissionsFor(db, user, fresh),
    });
  } catch (err) {
    console.error("Request PATCH error:", err);
    return fail("Failed to update request.", 500);
  }
}
