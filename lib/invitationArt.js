/** Screens at least this wide relative to their height use the landscape art. Keep in sync with the CSS. */
export const LANDSCAPE_MEDIA = '(min-aspect-ratio: 11/10)';

export const LOCATION_LABEL = 'Байршил:';
export const INVITATION_VENUE = 'Зүрх Уул Амийн Булаг Чуулганд';
export const INVITATION_LOCATION = `${LOCATION_LABEL} ${INVITATION_VENUE}`;
export const INVITATION_MESSAGE = 'Их Эзэн Есүс Христийн мэндэлсний баярын цэнгүүнд хүрэлцэн ирэхийг урьж байна.';
export const ART_ALT = 'Цастай уулсын дунд гэрэлтэх гацуур, модон байшин';

/** Light positions are measured in each image's native WebP coordinates. */
export const LAYOUTS = {
  portrait: {
    src: '/images/invitation-art-portrait-hd.webp',
    width: 1882,
    height: 3344,
    lights: [
      [174, 2698], [358, 2968], [172, 2436], [146, 2288], [1852, 2260], [1510, 2518],
      [472, 36], [1820, 2772], [28, 2332], [1438, 2594], [1768, 2624], [64, 2652],
      [456, 2614], [334, 106], [48, 2460], [352, 2594], [1428, 2460], [1602, 2546],
      [98, 2198], [318, 2748], [1736, 2314], [1840, 434],
    ],
  },
  landscape: {
    src: '/images/invitation-art-landscape-hd.webp',
    width: 3344,
    height: 1882,
    lights: [
      [314, 1238], [512, 148], [632, 1186], [428, 1262], [714, 88], [92, 72],
      [514, 1390], [258, 670], [334, 722], [624, 1002], [3062, 816], [30, 370],
      [3208, 730], [308, 838], [574, 1114], [240, 928], [466, 920], [490, 32],
      [118, 700], [2978, 1096], [3252, 404], [3130, 606],
    ],
  },
};
