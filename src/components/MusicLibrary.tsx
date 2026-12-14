import type { ComponentProps } from 'react';
import AppleStyleLibrary from './library/AppleStyleLibrary';
import LoadingState from './library/LoadingState';

type Props = ComponentProps<typeof AppleStyleLibrary> & { isLoading?: boolean };

export default function MusicLibrary({ isLoading, ...props }: Props) {
  if (!props.isVisible) return null;
  if (isLoading) {
    return <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0c0b10]"><LoadingState /></div>;
  }
  return <AppleStyleLibrary {...props} />;
}
