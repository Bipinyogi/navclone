/**
 * Invite email delivery — abstracted so we do not hardcode Neon's shared SMTP.
 * Neon Auth handles OTP/verification emails; this is only for Admin invite links.
 *
 * Production: set RESEND_API_KEY (+ EMAIL_FROM). Until then, callers get inviteUrl
 * to copy and we log it (dev-safe).
 */
export async function sendInviteEmail(input: {
  to: string;
  name: string;
  inviteUrl: string;
}): Promise<{ delivered: boolean; provider: "resend" | "none" }> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;

  if (apiKey && from) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: input.to,
        subject: "Same Day Courier — set up your account",
        text: `Hi ${input.name},\n\nAn admin invited you to Same Day Courier Ops.\nSet your password here (link expires):\n${input.inviteUrl}\n\nYou will verify your email with a one-time code after signup.\n`,
      }),
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Resend failed: ${res.status} ${body}`);
    }
    return { delivered: true, provider: "resend" };
  }

  console.info(
    `[invite] RESEND_API_KEY not set — invite for ${input.to}: ${input.inviteUrl}`,
  );
  return { delivered: false, provider: "none" };
}
