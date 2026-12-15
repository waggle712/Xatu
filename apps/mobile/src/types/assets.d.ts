/** Metro resolves bundled sound files to an asset id (used by expo-audio). */
declare module '*.wav' {
  const asset: number;
  export default asset;
}
