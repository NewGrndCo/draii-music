import React from 'react';
import { useArtistProfile } from '@/hooks/useArtistProfile';
import FooterPolicyDialog from './FooterPolicyDialog';

const Footer: React.FC = () => {
  const currentYear = new Date().getFullYear();
  const { profile } = useArtistProfile();
  const text = profile?.footer_text?.trim() || 'New Ground Music';

  return (
    <footer className="relative z-10 w-full px-4 pb-3 pt-6 text-center">
      <p className="text-xs tracking-wide text-white/65">{text} <span>© {currentYear}</span></p>
      <nav aria-label="Site policies" className="flex flex-wrap items-center justify-center gap-x-1">
        <FooterPolicyDialog kind="privacy" />
        <span aria-hidden="true" className="text-xs text-white/35">·</span>
        <FooterPolicyDialog kind="terms" />
      </nav>
    </footer>
  );
};

export default Footer;
