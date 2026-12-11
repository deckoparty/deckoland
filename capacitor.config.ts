import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'party.decko.land',
  appName: '덱코랜드',
  webDir: 'dist-ios',
  ios: { backgroundColor: '#244844', contentInset: 'never' },
  server: { hostname: 'deckoland.localhost' },
};

export default config;
