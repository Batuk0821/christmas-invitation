import Ambient from '@/components/Ambient';
import BackgroundMusic from '@/components/BackgroundMusic';
import DoorEntrance from '@/components/DoorEntrance';
import InvitationArtwork from '@/components/InvitationArtwork';
import frameStyles from '@/components/InvitationArtwork.module.css';
import Snowfall from '@/components/Snowfall';
import { EVENT_TIMESTAMP, getCountdownPrepaintScript } from '@/lib/countdown';
import styles from './page.module.css';

export default function Home() {
  return (
    <>
      {/* The door comes first; through it, the same invitation the page shows. */}
      <DoorEntrance field={<Ambient />} portal={<InvitationArtwork decorative />}>
        <main className={styles.page} data-entrance-stage tabIndex={-1}>
          <Ambient />

          <article
            className={`${frameStyles.frame} ${styles.card}`}
            data-entrance-target
            aria-labelledby="invitation-title"
          >
            <InvitationArtwork />
          </article>

          <Snowfall />
        </main>
      </DoorEntrance>

      {/* "Silent Night", with its pause button bottom left over the door and the invitation. */}
      <BackgroundMusic />

      {/* Writes the live digits (both countdowns) before first paint; see lib/countdown.js. */}
      <script dangerouslySetInnerHTML={{ __html: getCountdownPrepaintScript(EVENT_TIMESTAMP) }} />
    </>
  );
}
