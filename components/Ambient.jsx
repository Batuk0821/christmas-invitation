import ArtPicture from '@/components/ArtPicture';
import styles from './Ambient.module.css';

/** Blurred backdrop around the invitation. Used on the page and behind the view through the door. */
export default function Ambient() {
  return (
    <div className={styles.ambient} aria-hidden="true">
      <ArtPicture className={styles.art} />
    </div>
  );
}
