import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let claims: object | null = { sub: 'someone' };
vi.mock('@/lib/supabase-server', () => ({
  sessionClient: async () => ({ auth: { getClaims: async () => ({ data: claims && { claims }, error: null }) } }),
}));

const { GET } = await import('@/app/map-search/route');
const { searchTheMap } = await import('@/lib/map-search-client');

const oodi = {
  type: 'Feature',
  properties: { gid: 'oodi', layer: 'venue', name: 'Oodi', street: 'Töölönlahdenkatu', housenumber: '4', postalcode: '00100', localadmin: 'Helsinki' },
  geometry: { type: 'Point', coordinates: [24.938, 60.1739] },
};
const service = vi.fn(async (_url: URL, _init?: RequestInit) => Response.json({ features: [oodi] }));
const ask = (question: string) => GET(new Request(`http://localhost/map-search?${question}`));

beforeEach(() => {
  claims = { sub: 'someone' };
  service.mockClear();
  vi.stubGlobal('fetch', service);
  vi.stubEnv('DIGITRANSIT_API_KEY', 'a-key');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('the map search route', () => {
  it('answers someone signed in, by name, by address and by point', async () => {
    expect((await (await ask('q=Oodi')).json()).answer[0].name).toBe('Oodi');
    expect((await (await ask('lat=60.1739&lon=24.938')).json()).answer).toBe('Töölönlahdenkatu 4, 00100 Helsinki');
    expect((await (await ask(`address=${encodeURIComponent('Töölönlahdenkatu 4')}`)).json()).answer).toEqual({ latitude: 60.1739, longitude: 24.938 });
  });

  it('does not spend the key on someone who is not signed in', async () => {
    claims = null;

    expect((await ask('q=Oodi')).status).toBe(401);
    expect(service).not.toHaveBeenCalled();
  });

  it('refuses a request that asks nothing it can answer', async () => {
    for (const question of ['', 'lat=60', 'lat=here&lon=there', 'lat=600&lon=24', `q=${'a'.repeat(201)}`]) {
      expect((await ask(question)).status).toBe(400);
    }
    expect(service).not.toHaveBeenCalled();
  });

  it('fails when the service refuses or the key is missing, and the browser hears of it', async () => {
    service.mockResolvedValueOnce(new Response('no', { status: 403 }));
    expect((await ask('q=Oodi')).status).toBe(502);

    vi.stubEnv('DIGITRANSIT_API_KEY', '');
    const answer = await ask('q=Oodi');
    expect(answer.status).toBe(502);

    vi.stubGlobal('fetch', async () => answer);
    await expect(searchTheMap('Oodi')).rejects.toThrow();
  });
});
