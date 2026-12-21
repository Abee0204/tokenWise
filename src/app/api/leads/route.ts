import { createLeadHandler } from "@/lib/tokenwise/leads/handler";

export const runtime = "nodejs";
// Sequential database and provider timeouts can total 48 seconds.
export const maxDuration = 60;
export const POST = createLeadHandler();
