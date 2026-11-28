/**
 * Plain-HTML transactional email bodies sent from Convex actions.
 *
 * Kept free of React so the action runs in the default Convex runtime with no
 * extra bundle.
 */

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface StaffInvitationEmailInput {
  invitedByName: string;
  restaurantName: string;
  role: string;
  invitationUrl: string;
  expiresInDays: number;
}

export function staffInvitationSubject(restaurantName: string): string {
  return `You've been invited to join ${restaurantName} on Tasteo`;
}

export function staffInvitationHtml(input: StaffInvitationEmailInput): string {
  const invitedBy = escapeHtml(input.invitedByName);
  const restaurant = escapeHtml(input.restaurantName);
  const role = escapeHtml(input.role);
  const url = escapeHtml(input.invitationUrl);
  const days = Math.max(1, Math.round(input.expiresInDays));
  return `<!doctype html>
<html>
  <body style="margin:0;background:#f6f7f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1f2937;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f7f9;padding:32px 16px;">
      <tr><td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;">
          <tr><td style="background:#111827;padding:24px 32px;">
            <div style="color:#ffffff;font-size:22px;font-weight:700;letter-spacing:0.3px;">Tasteo</div>
          </td></tr>
          <tr><td style="padding:32px;">
            <h1 style="margin:0 0 16px;font-size:20px;line-height:28px;">You're invited to ${restaurant}</h1>
            <p style="margin:0 0 12px;font-size:15px;line-height:24px;">${invitedBy} has invited you to join <strong>${restaurant}</strong> on Tasteo as <strong>${role}</strong>.</p>
            <p style="margin:0 0 24px;font-size:15px;line-height:24px;">Accept the invitation to get access to the restaurant's tools.</p>
            <table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:8px;background:#111827;">
              <a href="${url}" style="display:inline-block;padding:12px 22px;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;">Accept invitation</a>
            </td></tr></table>
            <p style="margin:24px 0 0;font-size:13px;line-height:20px;color:#6b7280;">This link expires in ${days} day${days === 1 ? "" : "s"}. If the button does not work, copy this address into your browser:<br><a href="${url}" style="color:#374151;word-break:break-all;">${url}</a></p>
            <p style="margin:16px 0 0;font-size:13px;line-height:20px;color:#6b7280;">If you were not expecting this invitation you can ignore this email.</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
}

/** Heading, paragraphs and an optional button. Every value is escaped. */
export function platformEmailHtml(input: {
  heading: string;
  paragraphs: string[];
  action?: { label: string; url: string };
}): string {
  const paragraphs = input.paragraphs
    .filter((text) => text.trim())
    .map(
      (text) =>
        `<p style="margin:0 0 12px;font-size:15px;line-height:24px;white-space:pre-line;">${escapeHtml(text)}</p>`
    )
    .join("");
  const action = input.action
    ? `<p style="margin:24px 0 0;"><a href="${escapeHtml(input.action.url)}" style="display:inline-block;padding:12px 22px;border-radius:8px;background:#111827;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;">${escapeHtml(input.action.label)}</a></p>`
    : "";
  return `<!doctype html>
<html>
  <body style="margin:0;background:#f6f7f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1f2937;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f7f9;padding:32px 16px;">
      <tr><td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;">
          <tr><td style="background:#111827;padding:24px 32px;color:#ffffff;font-size:22px;font-weight:700;">Tasteo</td></tr>
          <tr><td style="padding:32px;">
            <h1 style="margin:0 0 16px;font-size:20px;line-height:28px;">${escapeHtml(input.heading)}</h1>
            ${paragraphs}${action}
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
}
