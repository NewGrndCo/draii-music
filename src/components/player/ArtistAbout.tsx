import React from 'react';
import { useArtistProfile } from '@/hooks/useArtistProfile';

const ArtistAbout: React.FC = () => {
  const { profile, loading } = useArtistProfile();
  const bio = profile?.detailed_bio?.trim();
  const img = profile?.artist_image_url;
  if (loading) return <div aria-hidden className="mt-4 rounded-xl bg-white/[0.02] border border-white/5 h-[180px]" style={{ contain: 'layout paint' }} />;
  if (!bio && !img) return null;

  return (
    <section className="mt-4 rounded-xl bg-white/[0.03] border border-white/10 p-4 backdrop-blur-sm">
      <h3 className="text-white/90 text-sm font-semibold mb-3 tracking-wide">About the Artist</h3>
      <div className="flex flex-col sm:flex-row items-start gap-4">
        {img && (
          <img
            src={img}
            alt="Draii Rynell"
            loading="lazy"
            decoding="async"
            className="block w-auto h-auto max-w-full max-h-[26rem] sm:max-w-[45%] object-contain rounded-lg border border-white/10 shrink-0"
          />
        )}
        {bio && (
          <p className="text-xs sm:text-sm text-white/70 leading-relaxed whitespace-pre-line flex-1 min-w-0 break-words">
            {bio}
          </p>
        )}
      </div>
    </section>
  );
};

export default React.memo(ArtistAbout);
