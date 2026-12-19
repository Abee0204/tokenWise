export function reportRequestFeedback(status: unknown) {
  switch (status) {
    case "accepted": return "Your request was saved and the report email was accepted for sending.";
    case "failed": return "Your contact was saved, but the report email could not be sent.";
    case "uncertain": return "Your contact was saved. We could not confirm whether the email was accepted.";
    default: return "Your contact was saved. Email delivery is currently unavailable.";
  }
}
