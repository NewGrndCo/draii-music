import { test } from 'node:test';
import assert from 'node:assert/strict';
import edgeGeo from '../netlify/edge-functions/listener-geo.ts';
import { playbackStatus, playbackProgress, playbackTime, PRESENCE_INTERVAL_MS } from '../src/lib/livePlayback.ts';
import { normalizeListenerGeo } from '../src/lib/listenerGeo.ts';
import { DASHBOARD_QR_URL, DASHBOARD_QR_SOURCE, isDashboardQr, captureDashboardQrSource, readDashboardQrSource, claimDashboardQrVisit } from '../src/lib/dashboardQr.ts';

test('Netlify edge returns only approximate location, with no IP or postal code and no caching', async () => {
  const response = await edgeGeo(new Request('https://draiirynell.com/api/listener-geo'), {
    geo: { city: 'Brooklyn', country: { code: 'US', name: 'United States' }, subdivision: { name: 'New York' }, latitude: 40.6782, longitude: -73.9442, postalCode: '11201' }, ip: '192.0.2.1'
  });
  assert.deepEqual(await response.json(), { city: 'Brooklyn', country: 'United States', region: 'New York', latitude: 40.7, longitude: -73.9 });
  assert.match(response.headers.get('Cache-Control'), /no-store/);
  assert.deepEqual(await (await edgeGeo(new Request('https://draiirynell.com/api/listener-geo'), { geo: {} })).json(), {});
  assert.equal(normalizeListenerGeo({ latitude: 999, longitude: 'bad' }).latitude, undefined);
});

test('states distinguish ready, buffering, actual playback, pause and error', () => {
  const initial = { isPlaying: false, isReady: true, hasStartedPlayback: false, playbackError: false };
  assert.equal(playbackStatus(initial), 'ready');
  assert.equal(playbackStatus({ ...initial, isPlaying: true }), 'buffering');
  assert.equal(playbackStatus({ ...initial, isPlaying: true, hasStartedPlayback: true }), 'playing');
  assert.equal(playbackStatus({ ...initial, hasStartedPlayback: true }), 'paused');
  assert.equal(playbackStatus({ ...initial, playbackError: true }), 'error');
  assert.equal(PRESENCE_INTERVAL_MS, 5000);
});

test('position is bounded to duration and invalid samples remain unknown', () => {
  assert.deepEqual(playbackProgress(84, 210), { elapsed: 84, total: 210, percent: 40 });
  assert.equal(playbackProgress(300, 210).percent, 100);
  assert.equal(playbackProgress(undefined, 210).elapsed, undefined);
  assert.equal(playbackProgress(NaN, 0).percent, 0);
  assert.equal(playbackTime(84), '1:24');
  assert.equal(playbackTime(undefined), '—');
});

test('QR opens the exact production homepage and records a dedicated source once per session', () => {
  const url = new URL(DASHBOARD_QR_URL);
  assert.equal(url.origin, 'https://draiirynell.com');
  assert.equal(url.pathname, '/');
  assert.equal(isDashboardQr(url.search), true);
  assert.equal(isDashboardQr('?utm_source=other'), false);
  assert.equal(captureDashboardQrSource(url.search), DASHBOARD_QR_SOURCE);
  assert.equal(readDashboardQrSource(), DASHBOARD_QR_SOURCE);
  assert.ok(claimDashboardQrVisit());
  assert.equal(claimDashboardQrVisit(), undefined);
});
