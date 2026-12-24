import { addressAt, pointOfAddress, searchTheMap, type SearchOptions } from '@/lib/place-search';
import { sessionClient } from '@/lib/supabase-server';

/** Longer than any name or address; anything more is not a search. */
const MAX_TEXT_LENGTH = 200;
/** After this the field says the search is not answering, rather than searching on. */
const TIMEOUT_MS = 6000;

/**
 * The map search for the browser (map-search-client.ts), keeping the service's key on the
 * server (ADR-0014). One question per request: `q` (a name), `address`, or `lat` and `lon`.
 * Only for people signed in, as the Place forms are, so nobody else can use up the key.
 */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const question = questionFrom(params);
  if (!question) return refusal(400);

  try {
    const { data } = await (await sessionClient()).auth.getClaims();
    if (!data?.claims) return refusal(401);

    const key = process.env.DIGITRANSIT_API_KEY;
    if (!key) throw new Error('DIGITRANSIT_API_KEY must be set; see .env.example.');
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(TIMEOUT_MS)]);
    return Response.json({ answer: await question({ key, signal }) }, { headers: { 'cache-control': 'private, no-store' } });
  } catch (error) {
    // The person typed on, so the browser dropped this question: not a failure.
    if (!request.signal.aborted) console.error('The map search failed:', error);
    return refusal(502);
  }
}

function questionFrom(params: URLSearchParams): ((options: SearchOptions) => Promise<unknown>) | null {
  const query = params.get('q');
  const address = params.get('address');
  if ((query ?? address ?? '').length > MAX_TEXT_LENGTH) return null;
  if (query !== null) return (options) => searchTheMap(query, options);
  if (address !== null) return (options) => pointOfAddress(address, options);
  const latitude = Number(params.get('lat') || NaN);
  const longitude = Number(params.get('lon') || NaN);
  if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)) return null;
  return (options) => addressAt({ latitude, longitude }, options);
}

function refusal(status: number): Response {
  return Response.json({ error: 'The map search is not answering.' }, { status });
}
