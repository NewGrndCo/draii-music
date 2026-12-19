import { SITE_URL } from './siteUrl.ts';

export const DASHBOARD_QR_SOURCE = 'dashboard_qr';
export const DASHBOARD_QR_CODE = 'ARTISTNODEQR';
export const DASHBOARD_QR_NAME = 'Artist Node — Dashboard QR';
export const DASHBOARD_QR_URL = `${SITE_URL}/?utm_source=${DASHBOARD_QR_SOURCE}`;
const SOURCE_KEY = 'artistnode-traffic-source';
const VISIT_KEY = 'artistnode-dashboard-qr-visit';
let attribution: string | undefined;
let recorded = false;

export function isDashboardQr(search: string) {
  return new URLSearchParams(search).get('utm_source') === DASHBOARD_QR_SOURCE;
}

export function captureDashboardQrSource(search: string) {
  if (isDashboardQr(search)) {
    attribution = DASHBOARD_QR_SOURCE;
    try { sessionStorage.setItem(SOURCE_KEY, attribution); } catch { /* optional storage */ }
  }
  return readDashboardQrSource();
}

export function readDashboardQrSource() {
  if (attribution) return attribution;
  try { return sessionStorage.getItem(SOURCE_KEY) === DASHBOARD_QR_SOURCE ? DASHBOARD_QR_SOURCE : undefined; }
  catch { return undefined; }
}

// The campaign identifies this dedicated QR separately from other promo links.
export function claimDashboardQrVisit(): string | undefined {
  if (recorded) return undefined;
  try { if (sessionStorage.getItem(VISIT_KEY)) return undefined; } catch { /* optional */ }
  recorded = true;
  const id = typeof crypto?.randomUUID === 'function' ? crypto.randomUUID() : undefined;
  if (!id) return undefined;
  try { sessionStorage.setItem(VISIT_KEY, id); } catch { /* optional storage */ }
  return id;
}
