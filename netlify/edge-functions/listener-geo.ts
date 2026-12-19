import type { Config, Context } from '@netlify/edge-functions';

// Only return coarse network-inferred information about this request.
// Never return an IP, postal code or device/GPS location.
export default async (_request: Request, { geo }: Context) => {
  const coarse = (n: number | undefined) =>
    typeof n === 'number' && Number.isFinite(n) ? Math.round(n * 10) / 10 : undefined;
  return Response.json({
    country: geo?.country?.name ?? geo?.country?.code,
    region: geo?.subdivision?.name ?? geo?.subdivision?.code,
    city: geo?.city,
    latitude: coarse(geo?.latitude),
    longitude: coarse(geo?.longitude),
  }, { headers: { 'Cache-Control': 'private, no-store', 'Netlify-CDN-Cache-Control': 'no-store' } });
};
export const config: Config = { path: '/api/listener-geo', method: 'GET', onError: 'bypass' };
