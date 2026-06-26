// Invitation email via SMTP (nodemailer). Used for invitations ONLY.
import nodemailer from "nodemailer";
import { env } from "../env.ts";

let transporter: nodemailer.Transporter | null = null;

function getTransporter(): nodemailer.Transporter {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
    });
  }
  return transporter;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function sendInviteEmail(opts: {
  to: string;
  inviterName: string;
  workspaceName: string;
  acceptUrl: string;
}): Promise<void> {
  const { to, inviterName, workspaceName, acceptUrl } = opts;
  const safeWorkspace = escapeHtml(workspaceName);
  const safeInviter = escapeHtml(inviterName);

  const html = `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background:#f7f6f3;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f6f3;padding:40px 0;">
    <tr><td align="center">
      <table role="presentation" width="480" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;box-shadow:0 1px 4px rgba(15,15,15,0.06);overflow:hidden;">
        <tr><td style="padding:40px 40px 8px 40px;">
          <div style="font-size:28px;">📄</div>
          <h1 style="margin:16px 0 4px 0;font-size:22px;color:#37352f;font-weight:600;">You've been invited</h1>
          <p style="margin:0;color:#787774;font-size:15px;line-height:1.5;">
            <strong style="color:#37352f;">${safeInviter}</strong> invited you to collaborate in
            <strong style="color:#37352f;">${safeWorkspace}</strong>.
          </p>
        </td></tr>
        <tr><td style="padding:28px 40px 40px 40px;">
          <a href="${acceptUrl}" style="display:inline-block;background:#2383e2;color:#ffffff;text-decoration:none;font-size:15px;font-weight:500;padding:12px 22px;border-radius:8px;">
            Accept invitation
          </a>
          <p style="margin:22px 0 0 0;color:#9b9a97;font-size:13px;line-height:1.5;">
            Or paste this link into your browser:<br/>
            <span style="color:#2383e2;word-break:break-all;">${acceptUrl}</span>
          </p>
        </td></tr>
      </table>
      <p style="color:#b3b2af;font-size:12px;margin-top:20px;">This invitation link is single-use and expires in 7 days.</p>
    </td></tr>
  </table>
</body>
</html>`;

  await getTransporter().sendMail({
    from: env.EMAIL_FROM,
    to,
    subject: `${inviterName} invited you to ${workspaceName}`,
    html,
    text: `${inviterName} invited you to collaborate in ${workspaceName}. Accept your invitation: ${acceptUrl}`,
  });
}
