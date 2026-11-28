/** The port every email provider implements. */
export interface EmailMessage {
  from: string;
  to: string[];
  replyTo?: string;
  subject: string;
  html: string;
}

export type EmailDelivery =
  | { status: "sent"; messageId?: string }
  /** This installation sends no email. */
  | { status: "skipped" }
  /** `fatal`: no retry can help (bad credentials, refused recipient). */
  | { status: "failed"; error: string; fatal: boolean };
