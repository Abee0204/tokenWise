import "server-only";

// One request only. A timeout may occur after Brevo has accepted the message.
export async function sendWithBrevo(config: { key: string; from: string; senderName?: string }, email: {
  to: string; subject: string; html: string; text: string;
}) {
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    redirect: "error",
    headers: { "api-key": config.key, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { email: config.from, name: config.senderName },
      to: [{ email: email.to }],
      subject: email.subject, htmlContent: email.html, textContent: email.text,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return { data: null, error: { statusCode: response.status } };
  const body: unknown = await response.json();
  const id = typeof body === "object" && body !== null && "messageId" in body ? body.messageId : null;
  return { data: typeof id === "string" ? { id } : null, error: null };
}
