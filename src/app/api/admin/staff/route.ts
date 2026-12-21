import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import { hashStaffPin } from "@/lib/pin";
import { buildStaffInviteEmail, sendTransactionalEmail } from "@/lib/mailer";
import { findPlatformPlan, getPlatformBillingConfig } from "@/lib/platform-billing";
import { matchesCafe, requireStaffMember, writeAuditLog } from "@/lib/staff-auth";
import type { CafeConfig, StaffInvite, StaffRole, StaffUser } from "@/lib/types";

export async function GET(request: Request) {
  try {
    const { caller, db } = await withVerifiedAuth(request);
    const owner = await requireStaffMember(db, caller, ["owner"]);
    const [staff, invites] = await Promise.all([
      db.queryEqual<StaffUser>("staff_users", "cafe_id", owner.cafe_id, 300),
      db.queryEqual<StaffInvite>("staff_invites", "cafe_id", owner.cafe_id, 300),
    ]);

    const sanitized = staff.map((s) => ({
      id: s.id,
      uid: s.uid,
      cafe_id: s.cafe_id || owner.cafe_id,
      name: s.name,
      email: s.email,
      role: s.role,
      is_active: s.is_active,
      created_at: s.created_at,
    }));

    const sanitizedInvites = invites.map((inv) => ({
      id: inv.id,
      email: inv.email,
      name: inv.name,
      role: inv.role,
      created_at: inv.created_at,
    }));

    return NextResponse.json({ staff: sanitized, invites: sanitizedInvites });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      uid?: string;
      name: string;
      email: string;
      role: StaffRole;
      pin: string;
      invite_only?: boolean;
      temp_password?: string;
    };

    if (!body.name || !body.email || !body.pin) {
      return NextResponse.json(
        { error: "name, email, role, and 4-digit pin are required" },
        { status: 400 }
      );
    }
    if (!/^\d{4,6}$/.test(body.pin)) {
      return NextResponse.json(
        { error: "PIN must be 4 to 6 digits" },
        { status: 400 }
      );
    }

    const { caller, db } = await withVerifiedAuth(request);
    const owner = await requireStaffMember(db, caller, ["owner"]);

    const [currentCafeStaff, cafe, billingConfig] = await Promise.all([
      db.queryEqual<StaffUser>("staff_users", "cafe_id", owner.cafe_id, 300),
      db.getDoc<CafeConfig>("cafes", owner.cafe_id),
      getPlatformBillingConfig(db),
    ]);
    if (cafe?.subscription_plan) {
      const plan = findPlatformPlan(billingConfig, cafe.subscription_plan);
      if (plan && currentCafeStaff.length >= plan.max_staff) {
        return NextResponse.json(
          {
            error: `Your ${plan.name} supports up to ${plan.max_staff} staff accounts. Upgrade to add more.`,
          },
          { status: 403 }
        );
      }
    }

    const role: StaffRole = ["owner", "waiter", "kitchen"].includes(body.role)
      ? body.role
      : "waiter";
    const emailLower = body.email.trim().toLowerCase();
    if (!/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(emailLower)) {
      return NextResponse.json(
        { error: "Please enter a valid email address" },
        { status: 400 }
      );
    }
    const pinHash = await hashStaffPin(body.pin);
    const nowIso = new Date().toISOString();
    const originHeader = request.headers.get("origin");
    const appBaseUrl =
      originHeader || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

    if (body.invite_only || !body.uid) {
      const inviteDoc: StaffInvite = {
        id: emailLower,
        cafe_id: owner.cafe_id,
        email: emailLower,
        name: body.name.trim(),
        role,
        pin_hash: pinHash,
        invited_by: owner.name,
        created_at: nowIso,
      };
      await db.setDoc("staff_invites", emailLower, { ...inviteDoc });
      await writeAuditLog(db, owner, "staff_invite_create", "staff_invites", emailLower, {
        name: inviteDoc.name,
        role: inviteDoc.role,
      });

      const mailPayload = buildStaffInviteEmail({
        cafeName: cafe?.name || "Smart Cafe",
        cafeLogoUrl: cafe?.logo_url,
        cafeLocation: cafe?.location,
        cafeContactEmail: cafe?.contact_email || owner.email,
        staffName: inviteDoc.name,
        staffEmail: inviteDoc.email,
        role: inviteDoc.role,
        mode: "google_invite",
        appBaseUrl,
        invitedByName: owner.name,
        pin: body.pin,
      });

      const sendResult = await sendTransactionalEmail({
        to: mailPayload.to,
        subject: mailPayload.subject,
        html: mailPayload.html,
        text: mailPayload.textBody,
        fromName: cafe?.name || "Smart Cafe",
        replyTo: cafe?.contact_email || owner.email || undefined,
      });

      return NextResponse.json(
        {
          invite: {
            id: inviteDoc.id,
            email: inviteDoc.email,
            name: inviteDoc.name,
            role: inviteDoc.role,
            created_at: inviteDoc.created_at,
          },
          emailSent: sendResult.sent,
          emailProvider: sendResult.provider,
          emailError: sendResult.error,
          inviteMail: {
            to: mailPayload.to,
            subject: mailPayload.subject,
            textBody: mailPayload.textBody,
            loginUrl: mailPayload.loginUrl,
          },
        },
        { status: 201 }
      );
    }

    const staffDoc: StaffUser = {
      id: body.uid,
      uid: body.uid,
      cafe_id: owner.cafe_id,
      name: body.name.trim(),
      email: emailLower,
      role,
      pin_hash: pinHash,
      is_active: true,
      created_at: nowIso,
    };

    await db.setDoc("staff_users", body.uid, { ...staffDoc });
    await writeAuditLog(db, owner, "staff_create", "staff_users", body.uid, {
      name: staffDoc.name,
      role: staffDoc.role,
    });

    const mailPayload = buildStaffInviteEmail({
      cafeName: cafe?.name || "Smart Cafe",
      cafeLogoUrl: cafe?.logo_url,
      cafeLocation: cafe?.location,
      cafeContactEmail: cafe?.contact_email || owner.email,
      staffName: staffDoc.name,
      staffEmail: staffDoc.email,
      role: staffDoc.role,
      mode: "email_password",
      appBaseUrl,
      invitedByName: owner.name,
      pin: body.pin,
      tempPassword: body.temp_password,
    });

    const sendResult = await sendTransactionalEmail({
      to: mailPayload.to,
      subject: mailPayload.subject,
      html: mailPayload.html,
      text: mailPayload.textBody,
      fromName: cafe?.name || "Smart Cafe",
      replyTo: cafe?.contact_email || owner.email || undefined,
    });

    return NextResponse.json(
      {
        staff: {
          id: staffDoc.id,
          uid: staffDoc.uid,
          name: staffDoc.name,
          email: staffDoc.email,
          role: staffDoc.role,
          is_active: staffDoc.is_active,
          created_at: staffDoc.created_at,
        },
        emailSent: sendResult.sent,
        emailProvider: sendResult.provider,
        emailError: sendResult.error,
        inviteMail: {
          to: mailPayload.to,
          subject: mailPayload.subject,
          textBody: mailPayload.textBody,
          loginUrl: mailPayload.loginUrl,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return apiError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as {
      id: string;
      name?: string;
      role?: StaffRole;
      is_active?: boolean;
      new_pin?: string;
    };
    if (!body.id) {
      return NextResponse.json({ error: "Staff id is required" }, { status: 400 });
    }

    const { caller, db } = await withVerifiedAuth(request);
    const owner = await requireStaffMember(db, caller, ["owner"]);

    const existing = await db.getDoc<StaffUser>("staff_users", body.id);
    if (!existing) {
      return NextResponse.json({ error: "Staff member not found" }, { status: 404 });
    }
    if (!matchesCafe(existing, owner.cafe_id)) {
      return NextResponse.json({ error: "Forbidden for this cafe" }, { status: 403 });
    }

    const updates: Record<string, unknown> = {};
    if (body.name) updates.name = body.name.trim();
    if (body.role && ["owner", "waiter", "kitchen"].includes(body.role)) {
      updates.role = body.role;
    }
    if (typeof body.is_active === "boolean") {
      updates.is_active = body.is_active;
    }
    if (body.new_pin && /^\d{4,6}$/.test(body.new_pin)) {
      updates.pin_hash = await hashStaffPin(body.new_pin);
    }

    await db.updateFields("staff_users", body.id, updates);
    await writeAuditLog(db, owner, "staff_update", "staff_users", body.id, {
      role: updates.role ?? existing.role,
      is_active: updates.is_active ?? existing.is_active,
      pin_changed: Boolean(updates.pin_hash),
    });

    return NextResponse.json({
      staff: {
        id: existing.id,
        uid: existing.uid,
        name: (updates.name as string) || existing.name,
        email: existing.email,
        role: (updates.role as StaffRole) || existing.role,
        is_active:
          typeof updates.is_active === "boolean"
            ? updates.is_active
            : existing.is_active,
        created_at: existing.created_at,
      },
    });
  } catch (err) {
    return apiError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const inviteId = searchParams.get("inviteId")?.trim().toLowerCase();
    if (!inviteId) {
      return NextResponse.json({ error: "inviteId required" }, { status: 400 });
    }

    const { caller, db } = await withVerifiedAuth(request);
    const owner = await requireStaffMember(db, caller, ["owner"]);

    const invite = await db.getDoc<StaffInvite>("staff_invites", inviteId);
    if (invite && !matchesCafe(invite, owner.cafe_id)) {
      return NextResponse.json({ error: "Forbidden for this cafe" }, { status: 403 });
    }

    await db.deleteDoc("staff_invites", inviteId);
    await writeAuditLog(db, owner, "staff_invite_revoke", "staff_invites", inviteId, {});

    return NextResponse.json({ ok: true, inviteId });
  } catch (err) {
    return apiError(err);
  }
}
