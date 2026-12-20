import { canonicalAppOrigin } from "../tokenwise/reports/metadata";

type Environment = Record<string, string | undefined>;

// Browser writes must originate at the configured application origin. Never
// derive the production allowlist from Host or forwarded headers.
export function allowsSameOriginPost(request: Request, env: Environment = process.env) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return false;
  const origin = request.headers.get("origin");
  if (!origin) return true; // Non-browser clients remain subject to rate limits.
  try {
    const expected = env.NODE_ENV === "production"
      ? canonicalAppOrigin(env.TOKENWISE_PUBLIC_URL)
      : new URL(request.url).origin;
    const parsed = new URL(origin);
    return !!expected && origin === parsed.origin && origin === expected;
  } catch { return false; }
}
