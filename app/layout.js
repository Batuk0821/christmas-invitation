import { countdownFont, editorialFont, interfaceFont } from './fonts';
import { INVITATION_LOCATION, INVITATION_MESSAGE } from '@/lib/invitationArt';
import './globals.css';

const TITLE = 'Merry Christmas Баярын урилга';
const DESCRIPTION = `${INVITATION_LOCATION}. ${INVITATION_MESSAGE}`;

export const metadata = {
  // Absolute base for the share-preview image. Set SITE_URL in production
  // (e.g. https://urilga.example.mn); on Vercel the deployment URL is used automatically.
  metadataBase: process.env.SITE_URL ? new URL(process.env.SITE_URL) : undefined,
  title: TITLE,
  description: DESCRIPTION,
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    type: 'website',
    locale: 'mn_MN',
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
  },
};

export const viewport = {
  // The door entrance's colour; components/DoorEntrance.jsx switches it to the invitation's navy on entry.
  themeColor: '#101414',
  colorScheme: 'dark',
  viewportFit: 'cover',
};

export default function RootLayout({ children }) {
  return (
    <html
      lang="mn"
      className={`${editorialFont.variable} ${interfaceFont.variable} ${countdownFont.variable}`}
      // The door shows first; components/DoorEntrance.jsx switches this to 'invitation' on entry.
      data-view="door"
    >
      <body>{children}</body>
    </html>
  );
}
