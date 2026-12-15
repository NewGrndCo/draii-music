import { sharedTarget } from '../utils/shareUtils';
import React, { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from './ui/dialog';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { ArrowRight, Check, Mail } from 'lucide-react';
import { z } from 'zod';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { useArtistProfile } from '@/hooks/useArtistProfile';
import { hasJoinedMailingList, hasSeenMailingPrompt, rememberMailingPrompt } from '@/lib/mailingPrompt';

const schema = z.object({
  email: z.string().trim().email({ message: 'Please enter a valid email' }).max(255),
  phone: z
    .string()
    .trim()
    .max(32, { message: 'Phone number is too long' })
    .optional()
    .or(z.literal('')),
  zip: z
    .string()
    .trim()
    .max(16, { message: 'Zip code is too long' })
    .optional()
    .or(z.literal('')),
});

const MailingListModal: React.FC = () => {
  const { profile } = useArtistProfile();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [zip, setZip] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);

  const modalEnabled = profile?.mailing_modal_enabled ?? true;
  const required = profile?.mailing_required ?? false;
  const hasSeen = required ? hasJoinedMailingList() : hasSeenMailingPrompt();
  const isSharedLink = !!sharedTarget(location.pathname, location.search);

  useEffect(() => {
    if (!profile) return;
    if (required && !hasSeen) {
      setOpen(true);
      return;
    }
    if (modalEnabled && !hasSeen && !isSharedLink) {
      setOpen(true);
    }
  }, [profile, required, modalEnabled, hasSeen, isSharedLink]);

  // Keep the required gate in one place so the audio player can reject new play requests.
  useEffect(() => {
    const blocked = required && !hasSeen && !success;
    document.body.dataset.audioSignupBlocked = String(blocked);
    document.dispatchEvent(new CustomEvent('audio-signup-gate-change', { detail: { blocked } }));
    if (blocked) {
      document.querySelectorAll('audio').forEach((audio) => audio.pause());
    }
    return () => { delete document.body.dataset.audioSignupBlocked; };
  }, [required, hasSeen, success, isSharedLink]);

  useEffect(() => {
    if (!success) return;
    const timer = setTimeout(() => setOpen(false), 1600);
    return () => clearTimeout(timer);
  }, [success]);

  const dismiss = () => {
    if (required && !success) return; // cannot dismiss when required
    rememberMailingPrompt();
    setOpen(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = schema.safeParse({ email, phone, zip });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? 'Invalid input');
      return;
    }

    setSubmitting(true);
    try {
      const { data, error } = await supabase.functions.invoke<{ error?: string }>('mailing-signup', {
        body: {
          email: parsed.data.email,
          phone: parsed.data.phone || null,
          zip_code: parsed.data.zip || null,
        },
      });
      if (data?.error || error) throw new Error('Signup failed');
      rememberMailingPrompt(true);
      setSuccess(true);
    } catch {
      toast.error('Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) dismiss();
      }}
    >
      <DialogContent showClose={!required || success} className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[25rem] gap-5 rounded-[1.65rem] border-indigo-200/15 bg-[#101122]/95 bg-[radial-gradient(ellipse_at_top_left,_#272348_0%,_transparent_60%)] p-5 text-white shadow-2xl shadow-black/60 sm:p-7 [&>button:last-child]:flex [&>button:last-child]:size-10 [&>button:last-child]:items-center [&>button:last-child]:justify-center [&>button:last-child]:rounded-full [&>button:last-child]:border [&>button:last-child]:border-white/10 [&>button:last-child]:bg-white/5">
        <DialogHeader className="space-y-2 text-left">
          <div aria-hidden="true" className="flex size-11 items-center justify-center rounded-2xl border border-indigo-200/20 bg-indigo-300/10 text-indigo-100">
            <Mail size={20} />
          </div>
          <p className="pt-1 text-xs font-medium text-indigo-200">Draii Rynell</p>
          <DialogTitle className="text-2xl">Stay in the loop</DialogTitle>
          <DialogDescription className="max-w-[30ch] text-sm leading-relaxed text-slate-300">
            Get updates on new music, releases, and exclusive drops.
          </DialogDescription>
        </DialogHeader>

        {success ? (
          <div role="status" className="flex items-center gap-3 rounded-2xl border border-emerald-200/20 bg-emerald-300/10 p-4 text-sm text-emerald-100">
            <Check size={19} aria-hidden="true" /> You're on the list.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="ml-email" className="text-sm text-white/80">Email</Label>
              <Input
                id="ml-email"
                type="email"
                autoComplete="email"
                placeholder="your@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="h-11 rounded-xl border-white/15 bg-black/20 text-base text-white placeholder:text-slate-400 focus-visible:ring-indigo-300"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ml-phone" className="text-sm text-white/80">
                Phone <span className="text-slate-400">(optional)</span>
              </Label>
              <Input
                id="ml-phone"
                type="tel"
                autoComplete="tel"
                placeholder="Phone number (optional)"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="h-11 rounded-xl border-white/15 bg-black/20 text-base text-white placeholder:text-slate-400 focus-visible:ring-indigo-300"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ml-zip" className="text-sm text-white/80">
                Zip code <span className="text-slate-400">(optional)</span>
              </Label>
              <Input
                id="ml-zip"
                type="text"
                inputMode="text"
                autoComplete="postal-code"
                placeholder="Zip / postal code"
                value={zip}
                onChange={(e) => setZip(e.target.value)}
                className="h-11 rounded-xl border-white/15 bg-black/20 text-base text-white placeholder:text-slate-400 focus-visible:ring-indigo-300"
              />
            </div>

            <DialogFooter className="flex-col gap-2 pt-1 sm:flex-col sm:space-x-0">
              <Button
                type="submit"
                disabled={submitting}
                className="h-11 w-full rounded-xl bg-indigo-600 font-semibold text-white hover:bg-indigo-500 focus-visible:ring-indigo-200"
              >
                {submitting ? 'Joining…' : 'Join the list'}
                {!submitting && <ArrowRight size={16} className="ml-2" aria-hidden="true" />}
              </Button>
              {!required && (
                <button
                  type="button"
                  onClick={dismiss}
                  className="min-h-11 rounded-lg text-sm text-slate-300 transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-300"
                >
                  Maybe later
                </button>
              )}
              {required && (
                <p className="text-center text-xs text-slate-300">
                  Join the list to start listening.
                </p>
              )}
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default MailingListModal;
