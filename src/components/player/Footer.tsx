import React from 'react';
import { useArtistProfile } from '@/hooks/useArtistProfile';

const Footer: React.FC = () => {
  const currentYear = new Date().getFullYear();
  const { profile } = useArtistProfile();
  const text = profile?.footer_text?.trim() || 'New Ground Music';

  return (
    <footer className="relative z-10 w-full px-4 pb-3 pt-6 text-center">
      <p className="text-xs tracking-wide text-white/65">{text} <span>© {currentYear}</span></p>
    </footer>
  );
};

export default Footer;
