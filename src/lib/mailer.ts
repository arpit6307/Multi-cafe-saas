import https from "node:https";
import type { StaffRole } from "./types";

export interface EmailSendResult {
  sent: boolean;
  provider: "resend" | "none";
  error?: string;
}

export interface StaffInviteEmailPayload {
  to: string;
  subject: string;
  html: string;
  textBody: string;
  loginUrl: string;
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function postJsonIPv4(params: {
  hostname: string;
  path: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}): Promise<{ status: number; body: string }> {
  const payload = Buffer.from(JSON.stringify(params.body), "utf8");
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: params.hostname,
        port: 443,
        path: params.path,
        method: "POST",
        family: 4,
        timeout: 12000,
        headers: {
          ...params.headers,
          "Content-Type": "application/json",
          "Content-Length": payload.length,
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () =>
          resolve({
            status: res.statusCode ?? 500,
            body: Buffer.concat(chunks).toString("utf8"),
          })
        );
      }
    );
    req.on("timeout", () => req.destroy(new Error("Email API request timed out")));
    req.on("error", (err) => reject(err));
    req.write(payload);
    req.end();
  });
}

export async function sendTransactionalEmail(params: {
  to: string;
  subject: string;
  html: string;
  text?: string;
  fromName?: string;
  replyTo?: string;
}): Promise<EmailSendResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey || !params.to) {
    return {
      sent: false,
      provider: "none",
      error: "RESEND_API_KEY is not configured in environment variables",
    };
  }

  const brand = (params.fromName || "Smart Cafe").replace(/[<>]/g, "").trim();
  const from = process.env.RESEND_FROM_EMAIL?.trim() || `${brand} <onboarding@resend.dev>`;

  try {
    const res = await postJsonIPv4({
      hostname: "api.resend.com",
      path: "/emails",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: {
        from,
        to: [params.to],
        subject: params.subject,
        html: params.html,
        ...(params.text ? { text: params.text } : {}),
        ...(params.replyTo ? { reply_to: params.replyTo } : {}),
      },
    });

    if (res.status >= 200 && res.status < 300) {
      return { sent: true, provider: "resend" };
    }

    let detail = `Resend error (${res.status})`;
    try {
      const parsed = JSON.parse(res.body) as { message?: string };
      if (parsed.message) detail = parsed.message;
    } catch {
      // ignore parse failure
    }
    return { sent: false, provider: "resend", error: detail };
  } catch (err) {
    return {
      sent: false,
      provider: "resend",
      error: err instanceof Error ? err.message : "Email dispatch failed",
    };
  }
}

export function resolveRoleDestination(role: StaffRole): {
  title: string;
  path: string;
} {
  if (role === "kitchen") return { title: "Kitchen Display (KDS)", path: "/kitchen" };
  if (role === "owner") return { title: "Owner Admin Dashboard", path: "/owner" };
  return { title: "Waiter & Floor Counter", path: "/staff" };
}

export function buildStaffInviteEmail(params: {
  cafeName: string;
  cafeLogoUrl?: string;
  cafeLocation?: string;
  cafeContactEmail?: string;
  staffName: string;
  staffEmail: string;
  role: StaffRole;
  mode: "google_invite" | "email_password";
  appBaseUrl: string;
  invitedByName: string;
  pin?: string;
  tempPassword?: string;
}): StaffInviteEmailPayload {
  const { title: roleTitle, path: nextPath } = resolveRoleDestination(params.role);
  const cleanBase = params.appBaseUrl.replace(/\/$/, "");
  const loginUrl = `${cleanBase}/login?next=${encodeURIComponent(nextPath)}`;

  const subject = `Invitation: Join ${params.cafeName} as ${roleTitle}`;
  const isGoogle = params.mode === "google_invite";
  const hasLogo = Boolean(
    params.cafeLogoUrl &&
      params.cafeLogoUrl !== "/icon.svg" &&
      /^https?:\/\//i.test(params.cafeLogoUrl)
  );

  const authInstructionText = isGoogle
    ? `1. Open the portal link below:\n   ${loginUrl}\n2. Click "Continue with Google" using this exact email: ${params.staffEmail}\n3. Your ${roleTitle} access will activate automatically on first login.`
    : `1. Open the portal link below:\n   ${loginUrl}\n2. Sign in using Email + Password:\n   Email: ${params.staffEmail}${
        params.tempPassword ? `\n   Password: ${params.tempPassword}` : ""
      }`;

  const pinLineText = params.pin ? `\nStaff Confirmation PIN: ${params.pin}` : "";
  const footerInfoText = [
    params.cafeName,
    params.cafeLocation ? `Location: ${params.cafeLocation}` : "",
    params.cafeContactEmail ? `Support: ${params.cafeContactEmail}` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const textBody = `Hi ${params.staffName},

${params.invitedByName} has invited you to join ${params.cafeName} as a team member.

Role Assigned: ${roleTitle}
Authorized Email: ${params.staffEmail}${pinLineText}

How to Sign In:
${authInstructionText}

Keep your confirmation PIN confidential — you will use it when confirming UPI/cash payments or managing floor actions.

Welcome to the team!
${footerInfoText}`;

  const html = `<div style="margin:0;padding:24px 12px;background:#14100D;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#FAF5EC;">
  <div style="max-width:540px;margin:0 auto;background:#1E1712;border:1px solid rgba(201,163,122,0.22);border-radius:20px;overflow:hidden;">
    <div style="padding:24px 28px;border-bottom:1px solid rgba(201,163,122,0.16);background:#241B15;">
      <table role="presentation" style="border-collapse:collapse;width:100%;">
        <tr>
          <td style="vertical-align:middle;">
            ${
              hasLogo
                ? `<img src="${escapeHtml(params.cafeLogoUrl!)}" alt="${escapeHtml(
                    params.cafeName
                  )}" width="44" height="44" style="border-radius:12px;object-fit:cover;display:inline-block;vertical-align:middle;margin-right:12px;border:1px solid rgba(201,163,122,0.3);" />`
                : ""
            }
            <span style="font-size:18px;font-weight:700;color:#FFFFFF;vertical-align:middle;">${escapeHtml(
              params.cafeName
            )}</span>
          </td>
          <td style="text-align:right;vertical-align:middle;">
            <span style="display:inline-block;padding:5px 12px;border-radius:999px;background:rgba(242,107,44,0.18);color:#F26B2C;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;">${escapeHtml(
              roleTitle
            )}</span>
          </td>
        </tr>
      </table>
    </div>
    <div style="padding:28px;">
      <h1 style="margin:0 0 12px;font-size:21px;font-weight:700;color:#FFFFFF;">Welcome to the team, ${escapeHtml(
        params.staffName
      )}!</h1>
      <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#EADFCB;">
        <strong>${escapeHtml(params.invitedByName)}</strong> has authorized your account at <strong>${escapeHtml(
          params.cafeName
        )}</strong>. You now have live access to the <strong>${escapeHtml(roleTitle)}</strong>.
      </p>
      <div style="background:#14100D;border:1px solid rgba(201,163,122,0.2);border-radius:14px;padding:16px 18px;margin-bottom:20px;font-size:13px;line-height:1.65;">
        <div style="color:#C9A37A;">Authorized Email: <strong style="color:#FFFFFF;">${escapeHtml(
          params.staffEmail
        )}</strong></div>
        <div style="color:#C9A37A;">Sign-In Method: <strong style="color:#FFFFFF;">${
          isGoogle ? "Continue with Google" : "Email + Password"
        }</strong></div>
        ${
          params.tempPassword
            ? `<div style="color:#C9A37A;">Temporary Password: <strong style="color:#FFFFFF;font-family:monospace;">${escapeHtml(
                params.tempPassword
              )}</strong></div>`
            : ""
        }
        ${
          params.pin
            ? `<div style="color:#C9A37A;">Confirmation PIN: <strong style="color:#F26B2C;font-family:monospace;">${escapeHtml(
                params.pin
              )}</strong></div>`
            : ""
        }
      </div>
      <div style="text-align:center;margin:24px 0;">
        <a href="${escapeHtml(
          loginUrl
        )}" style="display:inline-block;padding:13px 28px;border-radius:999px;background:#F26B2C;color:#FFFFFF;font-size:14px;font-weight:700;text-decoration:none;">Open ${escapeHtml(
          params.cafeName
        )} Portal &rarr;</a>
      </div>
      <p style="margin:0;font-size:12px;line-height:1.5;color:#C9A37A;">
        ${
          isGoogle
            ? `Click the button above and select <strong>Continue with Google</strong> using <strong>${escapeHtml(
                params.staffEmail
              )}</strong>.`
            : `Click the button above and sign in with your email and password.`
        } If the button does not open, copy this URL:<br/>
        <span style="color:#EADFCB;word-break:break-all;">${escapeHtml(loginUrl)}</span>
      </p>
    </div>
    <div style="padding:16px 28px;background:#14100D;border-top:1px solid rgba(201,163,122,0.14);font-size:11px;color:#C9A37A;">
      ${escapeHtml(footerInfoText)}
    </div>
  </div>
</div>`;

  return {
    to: params.staffEmail,
    subject,
    html,
    textBody,
    loginUrl,
  };
}
