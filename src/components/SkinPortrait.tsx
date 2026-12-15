import { User } from 'lucide-react';
import type { SkinOutfitItem } from '../data/catalog';
import { useSkinThumbnails } from '../game/skinThumbnailRenderer';

interface SkinPortraitProps {
  skin: SkinOutfitItem;
  className?: string;
  iconClassName?: string;
}

export function SkinPortrait({
  skin,
  className = 'h-full w-full object-cover object-top',
  iconClassName = 'h-8 w-8 text-zinc-500',
}: SkinPortraitProps) {
  const thumbnails = useSkinThumbnails();
  const src = thumbnails[skin.id] || skin.image;

  if (!src) {
    return (
      <div
        className="flex h-full w-full items-center justify-center bg-[#16181d]"
        aria-label={skin.name}
      >
        <User className={iconClassName} aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={skin.name}
      className={className}
    />
  );
}
