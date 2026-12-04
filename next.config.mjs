/** @type {import('next').NextConfig} */
const nextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Dev only: keep Next's badge off the music button (bottom left) and the door hint (bottom right).
  devIndicators: { position: 'top-right' },
};

export default nextConfig;
