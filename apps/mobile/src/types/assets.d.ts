/** Metro resolves bundled files to an asset id (used by expo-image, expo-audio and Image). */
declare module '*.wav' {
  const asset: number;
  export default asset;
}
declare module '*.jpg' {
  const asset: number;
  export default asset;
}
declare module '*.png' {
  const asset: number;
  export default asset;
}
declare module '*.webp' {
  const asset: number;
  export default asset;
}
