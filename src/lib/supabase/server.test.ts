import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ createClient: vi.fn(() => ({ mock: true })) }));
vi.mock("server-only", () => ({}));
vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.createClient }));

import { createServerSupabaseClient, readSupabaseConfig } from "./server";

beforeEach(() => { mocks.createClient.mockClear(); });

describe("server Supabase configuration", () => {
  it("does not initialize without both a URL and a key", () => {
    expect(createServerSupabaseClient({})).toBeNull();
    expect(createServerSupabaseClient({ SUPABASE_URL: "https://example.supabase.co" })).toBeNull();
    expect(mocks.createClient).not.toHaveBeenCalled();
  });
  it("prefers the secret key and disables browser session behavior", () => {
    const client = createServerSupabaseClient({
      SUPABASE_URL: " https://example.supabase.co/ ",
      SUPABASE_SECRET_KEY: " test-secret ", SUPABASE_SERVICE_ROLE_KEY: "legacy",
    });
    expect(client).toEqual({ mock: true });
    expect(mocks.createClient).toHaveBeenCalledExactlyOnceWith("https://example.supabase.co", "test-secret", {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  });
  it("supports a legacy service role key and local Supabase", () => {
    expect(readSupabaseConfig({ SUPABASE_URL: "http://127.0.0.1:54321", SUPABASE_SERVICE_ROLE_KEY: "legacy" }))
      .toEqual({ url: "http://127.0.0.1:54321", key: "legacy" });
  });
  it("rejects insecure or malformed URLs without initializing", () => {
    for (const url of ["invalid", "http://example.com", "https://user:pass@example.com", "https://example.com/path", "https://example.com/?key=x"]) {
      expect(createServerSupabaseClient({ SUPABASE_URL: url, SUPABASE_SECRET_KEY: "test" })).toBeNull();
    }
    expect(mocks.createClient).not.toHaveBeenCalled();
  });
  it("rejects publishable keys for the admin client", () => {
    expect(createServerSupabaseClient({ SUPABASE_URL: "https://example.supabase.co", SUPABASE_SECRET_KEY: "sb_publishable_test" })).toBeNull();
    expect(mocks.createClient).not.toHaveBeenCalled();
  });
});
