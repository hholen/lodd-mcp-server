/**
 * Build the shareable tracking URL for a trackable link.
 *
 * The `ld` param must go in the query string, before any `#fragment`.
 * Appending to the raw string puts it inside the fragment, which browsers
 * never send and the tracker (which reads location.search) never sees.
 */
export function buildTrackingUrl(destinationUrl: string, code: string): string {
  const url = new URL(destinationUrl);
  url.searchParams.set("ld", code);
  return url.toString();
}
