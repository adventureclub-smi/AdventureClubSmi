// Server-side rules for the Equipment (club gear) system: who can do what,
// how much of each item is free right now, and the emails that go out.

import type { EquipmentCheckout } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { isCoreTeamRole } from "@/lib/core-team-roles";
import {
  FACULTY_HEAD_ROLE,
  EQUIPMENT_APPROVER_ROLES,
  EQUIPMENT_INVENTORY_ROLES,
  formatEquipmentDate,
} from "@/lib/equipment-shared";
import { emailButton, emailShell, escapeHtml, getSiteUrl, sendEmail } from "@/lib/email";

type Viewer = { role: string; clubRole: string };

export type EquipmentPermissions = {
  canView: boolean;
  canRequest: boolean;
  canApprove: boolean;
  canManageInventory: boolean;
  isFacultyHead: boolean;
};

export function equipmentPermissions(user: Viewer | null): EquipmentPermissions {
  if (!user) {
    return {
      canView: false,
      canRequest: false,
      canApprove: false,
      canManageInventory: false,
      isFacultyHead: false,
    };
  }

  const isFacultyHead = user.clubRole === FACULTY_HEAD_ROLE;
  const isTeam = user.role === "admin" || isCoreTeamRole(user.clubRole);
  const canApprove = EQUIPMENT_APPROVER_ROLES.has(user.clubRole);

  return {
    canView: isTeam || isFacultyHead,
    canRequest: isTeam || isFacultyHead,
    canApprove,
    canManageInventory: canApprove || EQUIPMENT_INVENTORY_ROLES.has(user.clubRole),
    isFacultyHead,
  };
}

// Quantity of each item currently out of the store (approved, not yet
// returned) and quantity asked for in requests still waiting for approval.
export async function equipmentUsage() {
  const active = await prisma.equipmentCheckout.findMany({
    where: { status: { in: ["APPROVED", "PENDING"] } },
    select: { status: true, items: true },
  });

  const out = new Map<string, number>();
  const pending = new Map<string, number>();

  for (const checkout of active) {
    const target = checkout.status === "APPROVED" ? out : pending;
    for (const item of checkout.items) {
      target.set(item.equipmentId, (target.get(item.equipmentId) || 0) + item.quantity);
    }
  }

  return { out, pending };
}

// ---------- emails ----------

// Local testing runs against the live database and real inboxes — setting
// EQUIPMENT_EMAILS_OFF=1 for a dev run keeps test requests from emailing
// the faculty head or the club heads.
function emailsOff() {
  return process.env.EQUIPMENT_EMAILS_OFF === "1";
}

async function emailsOfRoles(roles: string[]) {
  const users = await prisma.user.findMany({
    where: { clubRole: { in: roles } },
    select: { email: true },
  });
  return users.map((u) => u.email).filter(Boolean);
}

function itemsTable(checkout: EquipmentCheckout) {
  const rows = checkout.items
    .map(
      (item) =>
        `<tr><td style="padding:6px 10px;border-bottom:1px solid #eee;">${escapeHtml(item.name)}</td><td style="padding:6px 10px;border-bottom:1px solid #eee;text-align:right;">${item.quantity}</td></tr>`
    )
    .join("");

  return `<table style="border-collapse:collapse;width:100%;margin:12px 0;font-size:14px;">
    <tr><th style="text-align:left;padding:6px 10px;border-bottom:2px solid #ccc;">Item</th><th style="text-align:right;padding:6px 10px;border-bottom:2px solid #ccc;">Qty</th></tr>
    ${rows}
  </table>`;
}

function detailsBlock(checkout: EquipmentCheckout) {
  const phone = checkout.takenByPhone ? ` (${escapeHtml(checkout.takenByPhone)})` : "";
  return `
    <p style="margin:4px 0;"><strong>For:</strong> ${escapeHtml(checkout.purpose)}</p>
    <p style="margin:4px 0;"><strong>Taken by:</strong> ${escapeHtml(checkout.takenByName)}${phone}</p>
    <p style="margin:4px 0;"><strong>Taking out:</strong> ${formatEquipmentDate(checkout.takeOutDate)}</p>
    <p style="margin:4px 0;"><strong>Will be returned by:</strong> ${formatEquipmentDate(checkout.returnDate)}</p>
    ${checkout.notes ? `<p style="margin:4px 0;"><strong>Notes:</strong> ${escapeHtml(checkout.notes)}</p>` : ""}
    ${itemsTable(checkout)}
  `;
}

async function sendAll(to: string[], subject: string, html: string) {
  if (emailsOff()) return;
  const unique = [...new Set(to)];
  await Promise.allSettled(unique.map((email) => sendEmail({ to: email, subject, html })));
}

export async function notifyEquipmentRequested(checkout: EquipmentCheckout) {
  const heads = await emailsOfRoles(["President", "Logistics Head"]);
  await sendAll(
    heads,
    `Equipment request needs approval: ${checkout.purpose}`,
    emailShell(`
      <h2>New equipment request</h2>
      <p>${escapeHtml(checkout.requestedByName)} wants to take equipment out of the store. It needs your approval.</p>
      ${detailsBlock(checkout)}
      ${emailButton(`${getSiteUrl()}/dashboard/equipment`, "Review request")}
    `)
  );
}

export async function notifyEquipmentApproved(checkout: EquipmentCheckout) {
  const faculty = await emailsOfRoles([FACULTY_HEAD_ROLE]);
  await sendAll(
    faculty,
    `Club equipment going out: ${checkout.purpose} (back by ${formatEquipmentDate(checkout.returnDate)})`,
    emailShell(`
      <h2>Club equipment is being taken out</h2>
      <p>The following equipment has been approved to leave the college store${checkout.decidedByName ? ` (approved by ${escapeHtml(checkout.decidedByName)})` : ""}.</p>
      ${detailsBlock(checkout)}
      ${emailButton(`${getSiteUrl()}/dashboard/equipment`, "Track equipment")}
    `)
  );

  const requester = await prisma.user.findUnique({
    where: { id: checkout.requestedById },
    select: { email: true },
  });
  if (requester?.email) {
    await sendAll(
      [requester.email],
      `Approved: your equipment request for ${checkout.purpose}`,
      emailShell(`
        <h2>Your equipment request is approved</h2>
        <p>You can collect it from the store. Please return everything by <strong>${formatEquipmentDate(checkout.returnDate)}</strong>.</p>
        ${detailsBlock(checkout)}
      `)
    );
  }
}

export async function notifyEquipmentRejected(checkout: EquipmentCheckout) {
  const requester = await prisma.user.findUnique({
    where: { id: checkout.requestedById },
    select: { email: true },
  });
  if (!requester?.email) return;

  await sendAll(
    [requester.email],
    `Not approved: your equipment request for ${checkout.purpose}`,
    emailShell(`
      <h2>Your equipment request was not approved</h2>
      ${checkout.rejectReason ? `<p><strong>Reason:</strong> ${escapeHtml(checkout.rejectReason)}</p>` : ""}
      ${detailsBlock(checkout)}
    `)
  );
}

export async function notifyEquipmentReturned(checkout: EquipmentCheckout) {
  const faculty = await emailsOfRoles([FACULTY_HEAD_ROLE]);
  await sendAll(
    faculty,
    `Club equipment returned: ${checkout.purpose}`,
    emailShell(`
      <h2>Equipment is back in the store</h2>
      <p>Everything below was marked as returned${checkout.returnedMarkedByName ? ` by ${escapeHtml(checkout.returnedMarkedByName)}` : ""} on ${formatEquipmentDate(checkout.returnedAt || new Date())}.</p>
      ${checkout.returnNote ? `<p><strong>Return note:</strong> ${escapeHtml(checkout.returnNote)}</p>` : ""}
      ${detailsBlock(checkout)}
    `)
  );
}
