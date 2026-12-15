export const adFormats = {
  audio: 'Audio', audio_image: 'Audio + image', image: 'Image only', video: 'Video',
} as const;
export type AdFormat = keyof typeof adFormats;

export type SponsorAd = {
  id: string;
  format: AdFormat;
  sponsor: string;
  title: string;
  duration: number;
  media: string | null;
  image: string | null;
  clickUrl: string | null;
};
export type AdSettings = { enabled: boolean; track_interval: number; session_cap: number; cooldown_seconds: number };
export type AdCampaign = {
  id: string;
  sponsor: string;
  title: string;
  format: AdFormat;
  enabled: boolean;
  starts_at: string;
  ends_at: string | null;
  duration: number;
  media_path: string | null;
  image_path: string | null;
  click_url: string | null;
  priority: number;
  session_cap: number;
};
export type AdReportRow = Pick<AdCampaign, 'sponsor' | 'title' | 'format'> & {
  campaign_id: string;
  offers: number; starts: number; qualified: number; completions: number;
  q25: number; q50: number; q75: number; clicks: number; sessions: number;
  errors: number; dismissed: number; seconds: number;
  visible_impressions: number; audible_impressions: number;
};
