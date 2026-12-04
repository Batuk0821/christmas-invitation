import { LAYOUTS } from '@/lib/invitationArt';
import styles from './Twinkles.module.css';

/** Deterministic 0..1 value per index, so server output is stable. */
const hash = (n) => {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * Soft glows that twinkle on the fairy lights painted in the artwork, one set
 * per orientation (CSS shows the set for the artwork on screen). Purely
 * decorative; hidden when the visitor prefers reduced motion.
 */
export default function Twinkles() {
  return Object.entries(LAYOUTS).map(([name, { width, height, lights }]) => (
    <div key={name} className={styles.twinkles} data-orientation={name} aria-hidden="true">
      {lights.map(([x, y], i) => (
        <span
          key={`${x}-${y}`}
          className={styles.light}
          data-sparkle={i % 5 === 0 ? '' : undefined}
          style={{
            left: `${((x / width) * 100).toFixed(3)}%`,
            top: `${((y / height) * 100).toFixed(3)}%`,
            '--size': `${((52 / width) * 100).toFixed(3)}cqw`,
            '--duration': `${(2.4 + hash(i) * 3.2).toFixed(2)}s`,
            '--delay': `${(-hash(i + 99) * 6).toFixed(2)}s`,
          }}
        />
      ))}
    </div>
  ));
}
