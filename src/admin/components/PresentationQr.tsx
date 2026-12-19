import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, Download, Maximize, QrCode } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogTrigger } from '@/components/ui/dialog';
import { copyToClipboard } from '@/utils/shareUtils';
import { SITE_URL } from '@/lib/siteUrl';
import { DASHBOARD_QR_CODE, DASHBOARD_QR_NAME, DASHBOARD_QR_URL } from '@/lib/dashboardQr';
import { createCampaign, listCampaigns } from '../lib/campaignsApi';

let setup: Promise<boolean> | undefined;
function ensureDashboardCampaign() {
  if (!setup) {
    setup = (async () => {
      const find = async () => (await listCampaigns()).find(c => c.code === DASHBOARD_QR_CODE);
      const existing = await find();
      if (existing) return existing.status === 'active';
      try {
        const result = await createCampaign({
          code: DASHBOARD_QR_CODE, name: DASHBOARD_QR_NAME, status: 'active', type: 'event_booth',
          destination_kind: 'external', destination_url: DASHBOARD_QR_URL,
          notes: 'Dedicated dashboard presentation QR. One recorded visit per browser tab session; QR-attributed plays appear in Analytics.',
        });
        return result.status === 'active';
      } catch (error) {
        // A concurrent dashboard tab may have created the same reserved code.
        if ((await find())?.status === 'active') return true;
        throw error;
      }
    })().finally(() => { setup = undefined; });
  }
  return setup;
}

export default function PresentationQr({ demo = false, attributedPlays }: { demo?: boolean; attributedPlays?: number }) {
  const [png, setPng] = useState('');
  const [qrError, setQrError] = useState(false);
  const [tracking, setTracking] = useState<'checking' | 'active' | 'unavailable' | 'preview'>('checking');

  useEffect(() => {
    let mounted = true;
    QRCode.toDataURL(DASHBOARD_QR_URL, { width: 1024, margin: 4, errorCorrectionLevel: 'M' })
      .then(result => { if (mounted) setPng(result); })
      .catch(() => { if (mounted) setQrError(true); });
    return () => { mounted = false; };
  }, []);
  useEffect(() => {
    if (demo || window.location.origin !== SITE_URL) { setTracking('preview'); return; }
    let mounted = true;
    ensureDashboardCampaign()
      .then(active => { if (mounted) setTracking(active ? 'active' : 'unavailable'); })
      .catch(() => { if (mounted) setTracking('unavailable'); });
    return () => { mounted = false; };
  }, [demo]);

  const copy = () => {
    void copyToClipboard(DASHBOARD_QR_URL).then(() => toast.success('Website link copied')).catch(() => toast.error('Unable to copy link'));
  };

  return <section className="admin-glass rounded-2xl p-4 md:p-5">
    <div className="flex flex-col sm:flex-row gap-5 sm:items-center">
      <div className="flex items-center gap-4 flex-1 min-w-0">
        {png ? <img src={png} alt="Scan to visit draiirynell.com" className="w-28 sm:w-36 aspect-square shrink-0 rounded-xl bg-white" />
          : <div className="w-28 sm:w-36 aspect-square rounded-xl bg-white/5 grid place-items-center"><QrCode className="h-10 w-10 text-white/40" /></div>}
        <div className="min-w-0 space-y-1">
          <h3 className="font-display text-lg font-semibold">Website QR</h3>
          <a href={DASHBOARD_QR_URL} target="_blank" rel="noreferrer" className="text-sm text-purple-200 hover:underline break-all">draiirynell.com</a>
          <p className="text-xs text-white/55">Scan to open the public music player.</p>
          {qrError && <p role="alert" className="text-xs text-rose-300">QR unavailable. Copy the link instead.</p>}
          {!demo && <p className="text-xs text-white/55">{tracking === 'active' ? 'Visits tracked in Campaigns · Dashboard QR' : tracking === 'unavailable' ? 'Visit tracking unavailable; tagged plays still recorded.' : tracking === 'preview' ? 'Tracking setup occurs on the live owner dashboard.' : 'Preparing visit tracking…'}</p>}
          {attributedPlays !== undefined && <p className="text-xs text-purple-200 tabular-nums">{attributedPlays.toLocaleString()} QR-attributed plays in loaded listen events</p>}
        </div>
      </div>
      <div className="flex flex-wrap sm:flex-col gap-2">
        <Dialog>
          <DialogTrigger asChild>
            <button type="button" disabled={!png} className="admin-gradient-bg rounded-xl text-white px-4 py-2.5 flex gap-2 items-center justify-center text-sm font-medium disabled:opacity-40"><Maximize size={16} /> Present QR</button>
          </DialogTrigger>
          <DialogContent className="!w-screen !max-w-none !h-[100dvh] !max-h-none !rounded-none !border-0 !bg-[#0e0b16] !p-6 !flex flex-col items-center justify-center gap-4 text-center">
            <DialogTitle className="text-2xl sm:text-4xl font-display">Scan to listen</DialogTitle>
            <DialogDescription className="text-white/70 text-base">draiirynell.com</DialogDescription>
            {png && <img src={png} alt="Scan to open Draii Rynell's music website" className="w-[min(80vw,60dvh)] max-w-full aspect-square rounded-xl bg-white" />}
            <button type="button" onClick={copy} className="rounded-lg border border-white/15 px-4 py-2 text-sm flex items-center gap-2"><Copy size={16} /> Copy public link</button>
          </DialogContent>
        </Dialog>
        <div className="flex gap-2">
          <button type="button" onClick={copy} className="flex-1 rounded-lg border border-white/15 px-3 py-2 text-xs flex items-center justify-center gap-1.5"><Copy size={14} /> Copy</button>
          {png && <a href={png} download="artist-node-website-qr.png" className="flex-1 rounded-lg border border-white/15 px-3 py-2 text-xs flex items-center justify-center gap-1.5"><Download size={14} /> PNG</a>}
        </div>
      </div>
    </div>
  </section>;
}
