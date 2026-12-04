import { LANDSCAPE_MEDIA, LAYOUTS } from '@/lib/invitationArt';

/**
 * The invitation artwork, art-directed: the browser downloads only the
 * composition that matches the screen (landscape or portrait).
 */
export default function ArtPicture({ className, alt = '', priority = false }) {
  const { landscape, portrait } = LAYOUTS;
  return (
    <picture>
      <source
        media={LANDSCAPE_MEDIA}
        srcSet={landscape.src}
        width={landscape.width}
        height={landscape.height}
      />
      <img
        className={className}
        src={portrait.src}
        width={portrait.width}
        height={portrait.height}
        alt={alt}
        decoding="async"
        fetchPriority={priority ? 'high' : undefined}
      />
    </picture>
  );
}
