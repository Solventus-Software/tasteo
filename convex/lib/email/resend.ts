import type { EmailDelivery, EmailMessage } from "./types";

export async function sendWithResend(message: EmailMessage): Promise<EmailDelivery> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { status: "failed", error: "RESEND_API_KEY is not set on the Convex deployment", fatal: true };
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: message.from,
      to: message.to,
      reply_to: message.replyTo,
      subject: message.subject,
      html: message.html,
    }),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    return {
      status: "failed",
      error: `Resend responded ${response.status}: ${text.slice(0, 300)}`,
      // 4xx other than rate limiting will not improve on retry.
      fatal: response.status >= 400 && response.status < 500 && response.status !== 429,
    };
  }
  const body = (await response.json().catch(() => ({}))) as { id?: string };
  return { status: "sent", messageId: body.id };
}
