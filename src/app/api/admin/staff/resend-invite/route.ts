import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import { buildStaffInviteEmail, sendTransactionalEmail } from "@/lib/mailer";
import { matchesCafe, requireStaffMember, writeAuditLog } from "@/lib/staff-auth";
import type { CafeConfig, StaffInvite, StaffUser } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      target_type: "invite" | "staff";
      target_id: string;
    };

    if (!body.target_id || !body.target_type) {
      return NextResponse.json(
        { error: "target_type and target_id are required" },
        { status: 400 }
      );
    }

    const { caller, db } = await withVerifiedAuth(request);
    const owner = await requireStaffMember(db, caller, ["owner"]);

    let recipientEmail = "";
    let recipientName = "";
    let recipientRole: StaffUser["role"] = "waiter";
    let mode: "google_invite" | "email_password" = "google_invite";

    if (body.target_type === "invite") {
      const invite = await db.getDoc<StaffInvite>("staff_invites", body.target_id);
      if (!invite) {
        return NextResponse.json({ error: "Invite not found" }, { status: 404 });
      }
      if (!matchesCafe(invite, owner.cafe_id)) {
        return NextResponse.json({ error: "Forbidden for this cafe" }, { status: 403 });
      }
      recipientEmail = invite.email;
      recipientName = invite.name;
      recipientRole = invite.role;
      mode = "google_invite";
    } else {
      const member = await db.getDoc<StaffUser>("staff_users", body.target_id);
      if (!member) {
        return NextResponse.json({ error: "Staff member not found" }, { status: 404 });
      }
      if (!matchesCafe(member, owner.cafe_id)) {
        return NextResponse.json({ error: "Forbidden for this cafe" }, { status: 403 });
      }
      recipientEmail = member.email;
      recipientName = member.name;
      recipientRole = member.role;
      mode = "email_password";
    }

    const cafe = await db.getDoc<CafeConfig>("cafes", owner.cafe_id);
    const originHeader = request.headers.get("origin");
    const appBaseUrl =
      originHeader ||
      process.env.NEXT_PUBLIC_APP_URL ||
      "http://localhost:3000";

    const mailPayload = buildStaffInviteEmail({
      cafeName: cafe?.name || "Smart Cafe",
      cafeLogoUrl: cafe?.logo_url,
      cafeLocation: cafe?.location,
      cafeContactEmail: cafe?.contact_email || owner.email,
      staffName: recipientName,
      staffEmail: recipientEmail,
      role: recipientRole,
      mode,
      appBaseUrl,
      invitedByName: owner.name,
    });

    const sendResult = await sendTransactionalEmail({
      to: mailPayload.to,
      subject: mailPayload.subject,
      html: mailPayload.html,
      text: mailPayload.textBody,
      fromName: cafe?.name || "Smart Cafe",
      replyTo: cafe?.contact_email || owner.email || undefined,
    });

    await writeAuditLog(db, owner, "staff_invite_email", "staff_invites", body.target_id, {
      to: recipientEmail,
      sent: sendResult.sent,
      provider: sendResult.provider,
    });

    return NextResponse.json({
      ok: true,
      emailSent: sendResult.sent,
      emailProvider: sendResult.provider,
      emailError: sendResult.error,
      inviteMail: {
        to: mailPayload.to,
        subject: mailPayload.subject,
        textBody: mailPayload.textBody,
        loginUrl: mailPayload.loginUrl,
      },
    });
  } catch (err) {
    return apiError(err);
  }
}
