import { sharedTarget } from '../utils/shareUtils';
import React, { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from './ui/dialog';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Mail } from 'lucide-react';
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
      <DialogContent showClose={!required || success} className="bg-black/80 backdrop-blur-xl border border-white/10 text-white">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <Mail size={18} className="text-pink-400" />
            Stay in the loop
          </DialogTitle>
          <DialogDescription className="text-white/60 text-sm">
            Drop your info to get updates on new music, releases, and exclusive drops.
          </DialogDescription>
        </DialogHeader>

        {success ? (
          <div className="py-8 text-center text-white/90 text-base">
            You're on the list 🎵
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="ml-email" className="text-sm text-white/80">Email</Label>
              <Input
                id="ml-email"
                type="email"
                placeholder="your@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="bg-white/5 border-white/15 text-white placeholder:text-white/40"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ml-phone" className="text-sm text-white/80">
                Phone <span className="text-white/40">(optional)</span>
              </Label>
              <Input
                id="ml-phone"
                type="tel"
                placeholder="Phone number (optional)"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="bg-white/5 border-white/15 text-white placeholder:text-white/40"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ml-zip" className="text-sm text-white/80">
                Zip code <span className="text-white/40">(optional)</span>
              </Label>
              <Input
                id="ml-zip"
                type="text"
                inputMode="text"
                placeholder="Zip / postal code"
                value={zip}
                onChange={(e) => setZip(e.target.value)}
                className="bg-white/5 border-white/15 text-white placeholder:text-white/40"
              />
            </div>

            <DialogFooter className="flex-col gap-2 sm:flex-col">
              <Button
                type="submit"
                disabled={submitting}
                className="w-full bg-gradient-to-r from-pink-500 to-purple-500 hover:from-pink-600 hover:to-purple-600 text-white"
              >
                {submitting ? 'Joining…' : 'Join the list'}
              </Button>
              {!required && (
                <button
                  type="button"
                  onClick={dismiss}
                  className="text-xs text-white/50 hover:text-white/80 transition-colors"
                >
                  Maybe later
                </button>
              )}
              {required && (
                <p className="text-xs text-white/50 text-center">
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
