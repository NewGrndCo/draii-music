import { FileText, ShieldCheck, X } from 'lucide-react';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

const EFFECTIVE_DATE = "December 19, 2026";
const CONTACT_EMAIL = "newgrndco@gmail.com";

const policies = {
  privacy: {
    title: 'Privacy Policy',
    description: 'What we collect when you use DraiiRynell.com, why we use it, and what you can do.',
    sections: [
      ['Who this covers', 'This notice applies to DraiiRynell.com, the official Draii Rynell music site, operated by New Ground Enterprise. It does not cover other websites.'],
      ['Listening and site activity', 'We record when a track starts, the track played, your device type, and the referring website when available. Netlify uses your network address to estimate your city, region, country, and approximate coordinates. Short-lived, randomly identified connected listener sessions include your current track, playback state and position, device type, and approximate city and region. We use this information to understand our audience and improve the site. The location estimate is not GPS data. We may also count clicks on merchandise links.'],
      ['Mailing list', 'If you sign up, we collect your email address and any phone number or ZIP code you choose to provide. A signup can also include your IP address, browser information, and approximate location. We use signup information to manage the list and send artist, release, and event updates.'],
      ['Sponsors and campaign links', 'When sponsor ads run, we count activity such as ad starts, playback time, completions, and sponsor link clicks. Ad measurement uses a randomly assigned browser-session ID, not your mailing-list details. Separately, visits through tracked campaign links can record the link used, referral, IP address, browser details, session identifier, and approximate location. We use campaign activity to measure promotion performance. Sponsor reporting can include campaign-level totals.'],
      ['Browser storage and external services', 'Your browser can store the last track offered on the homepage, songs you liked, whether you saw the signup prompt, and temporary data for the catalog and campaign or ad sessions. Clearing site data may reset these features. Netlify hosts the site and estimates listener location, Supabase supports its database and media services, and ipapi.co may estimate location for other features such as campaign links. If you open a payment, shop, ticket, sponsor, or streaming link, that destination handles your activity under its own policy. The support button opens a separate checkout; card details are entered there, not on the player.'],
      ['Your choices and requests', 'Use the unsubscribe link in an email when available, or contact us to stop updates. You can also request access to, correction of, or deletion of information you provided. We may need to verify that the information is yours, and applicable legal requirements can limit what we can delete. The site does not change its behavior in response to the browser’s Do Not Track setting.'],
      ['Children and changes', 'The site is for a general audience and is not directed to children under 13. Please contact us if you believe a child under 13 submitted personal information. We will post updates to this notice here and indicate the date when it changes.'],
    ],
  },
  terms: {
    title: 'Terms of Service',
    description: 'The rules for listening, sharing, and using DraiiRynell.com.',
    sections: [
      ['Listening and sharing', 'DraiiRynell.com is the official Draii Rynell music site, operated by New Ground Enterprise. You may stream the music for personal, noncommercial listening and share the site’s official track or project links.'],
      ['Music and artwork rights', 'Music, recordings, artwork, video, and branding belong to their respective rights holders. Streaming does not give you permission to copy or reupload files, sample or remix a track, use it in a video, or commercially distribute it. Get permission from the appropriate rights holders unless the use is already allowed by law.'],
      ['Fair use of the site', 'Do not interfere with playback or site operations, bypass access restrictions, or use bots or other methods to inflate plays, likes, or ad activity. Do not impersonate the artist, the site, or another person.'],
      ['Advertisements and outside links', 'The player may include clearly labeled paid sponsorships. Advertiser, streaming, merchandise, and ticket links may take you to services we do not operate. Those services set their own prices, terms, and policies. A placement does not guarantee any product, offer, or result.'],
      ['Supporting the artist', 'Payments through Support the artist are voluntary. Review the amount and applicable checkout terms before confirming. If there is an incorrect or duplicate charge, contact us with the receipt reference, but do not send card details.'],
      ['Availability and questions', 'Tracks, features, and events may change or become unavailable. For a question about these terms, a rights concern, or a support payment, contact us below. These terms do not take away rights or remedies you have under applicable law.'],
    ],
  },
} as const;

export default function FooterPolicyDialog({ kind }: { kind: keyof typeof policies }) {
  const { title, description, sections } = policies[kind];
  const Icon = kind === 'privacy' ? ShieldCheck : FileText;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className="min-h-11 rounded-md px-2 text-xs text-white/80 underline decoration-white/30 underline-offset-4 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-300">
          {title}
        </button>
      </DialogTrigger>
      <DialogContent showClose={false} className="flex max-h-[min(85dvh,42rem)] w-[calc(100%-2rem)] max-w-lg flex-col gap-0 overflow-hidden rounded-2xl border border-violet-300/20 bg-[#11101d] !p-0 text-left shadow-2xl">
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/10 px-5 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <DialogTitle className="flex items-center gap-2 text-lg font-semibold leading-snug">
              <Icon size={18} aria-hidden="true" className="shrink-0 text-violet-300" />
              {title}
            </DialogTitle>
            <DialogDescription className="mt-1 text-xs leading-relaxed text-white/70">{description}</DialogDescription>
          </div>
          <DialogClose asChild>
            <button type="button" aria-label="Close" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-white/85 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-300">
              <X size={18} aria-hidden="true" />
            </button>
          </DialogClose>
        </div>
        <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6" role="region" aria-label={`${title} text`} tabIndex={0}>
          <p className="text-xs font-medium uppercase tracking-wide text-violet-200">Effective {EFFECTIVE_DATE}</p>
          {sections.map(([heading, body]) => (
            <section key={heading}>
              <h3 className="mb-1 text-sm font-semibold text-white">{heading}</h3>
              <p className="text-sm leading-relaxed text-white/75">{body}</p>
            </section>
          ))}
          <p className="text-sm leading-relaxed text-white/75">
            Contact: <a className="rounded-sm text-violet-200 underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-300" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
