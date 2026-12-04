'use client';

import useRemainingSeconds from '@/hooks/useRemainingSeconds';
import styles from './Greeting.module.css';

/** On the day itself, a festive greeting appears under the countdown. */
export default function Greeting({ target }) {
  const remaining = useRemainingSeconds(target);
  if (remaining !== 0) return null;

  return <p className={styles.greeting}>Зул сарын баярын мэнд хүргэе!</p>;
}
