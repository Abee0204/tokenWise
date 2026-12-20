# Public report social previews

The report page emits Open Graph and Twitter/X card metadata for valid stored snapshots. The image is rendered at `/reports/[id]/preview` as a 1200 × 630 PNG using the historical snapshot. It never recalculates prices or includes workload names or contact details.

## Configuration

Set `TOKENWISE_PUBLIC_URL` to the trusted application origin, such as the actual HTTPS origin of your deployment. Use an origin only, without a path, credentials, query or fragment. For local development, `http://localhost:3000` is accepted. Without a valid origin, the page omits absolute image URLs and uses a standard summary card. Request Host headers are never used to construct these URLs.

Keep Supabase credentials server-side. Reports and their images are unlisted, but anyone with the UUID link can view them. No authentication is required. Search indexing is discouraged through page metadata.

## Rendering and caching

The renderer uses bundled Instrument Serif and IBM Plex Mono fonts. Their licenses are in `src/assets/og-fonts/`. No external font service is contacted at runtime. Successful PNGs may be cached for one hour by browsers and one day by shared caches. A removed report may therefore remain visible until cached copies expire. Missing reports and transient failures are returned with no-store.

## Local verification

Run `node scripts/render-og-example.mjs` to regenerate the synthetic example in `docs/og-preview-example.png`. Run `node scripts/verify-og-preview.mjs` to exercise the image route and rendered metadata in an isolated local fixture. Neither command contacts Supabase, Gemini or Resend. Social platform preview behavior has not been verified externally.
