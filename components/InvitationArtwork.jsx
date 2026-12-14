import { Fragment } from 'react';
import ArtPicture from '@/components/ArtPicture';
import Countdown from '@/components/Countdown';
import Fireworks from '@/components/Fireworks';
import Greeting from '@/components/Greeting';
import Twinkles from '@/components/Twinkles';
import { EVENT_TIMESTAMP } from '@/lib/countdown';
import { ART_ALT, INVITATION_MESSAGE, INVITATION_VENUE, LOCATION_LABEL } from '@/lib/invitationArt';
import styles from './InvitationArtwork.module.css';

/**
 * The invitation picture: artwork, twinkling lights and live countdown. Fills
 * its parent, which should carry the `frame` class from
 * InvitationArtwork.module.css. The decorative copy (seen through the door) is
 * hidden from assistive technology.
 */
export default function InvitationArtwork({ decorative = false }) {
  const Title = decorative ? 'p' : 'h1';

  return (
    <>
      {/* Normal priority: the door photograph is seen first and loads ahead of it. */}
      <ArtPicture className={styles.art} alt={decorative ? '' : ART_ALT} />
      <Twinkles />
      {/* Not in the view through the door: that copy is painted once into a texture. */}
      {!decorative && <Fireworks target={EVENT_TIMESTAMP} />}
      <div className={styles.content} data-fireworks-horizon>
        <div className={styles.panel}>
          <span className={styles.snowCap} aria-hidden="true" />
          <span className={styles.crest} aria-hidden="true" />
          <p className={styles.location}>
            <span className={styles.locationLabel}>{LOCATION_LABEL}</span>{' '}
            <span className={styles.venue}>{INVITATION_VENUE}</span>
          </p>
          <Title className={styles.title} id={decorative ? undefined : 'invitation-title'}>
            {INVITATION_MESSAGE.split(' ').map((word, index) => (
              <Fragment key={`${word}-${index}`}>
                {index > 0 && ' '}
                <span className={styles.word} style={{ '--word-index': index }}>{word}</span>
              </Fragment>
            ))}
          </Title>
        </div>
        <Countdown target={EVENT_TIMESTAMP} decorative={decorative} />
        <Greeting target={EVENT_TIMESTAMP} />
      </div>
    </>
  );
}
