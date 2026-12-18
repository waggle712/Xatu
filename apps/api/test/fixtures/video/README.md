# Reel video fixtures

Small clips for the reel video checks (`src/modules/media/video-processor.spec.ts` and
`test/media.e2e-spec.ts`). Made once with ffmpeg 9.0.2 (libx264, aac) on the dev Mac and committed;
each is well under 200 KB. To remake them, run from this folder in bash:

```bash
V="-c:v libx264 -pix_fmt yuv420p -crf 40 -g 300"
SRC="color=c=0x336699:s=64x114:r=10"
# 3 s and 95 s: video only (too short / too long for a reel).
ffmpeg -y -f lavfi -i "$SRC" -t 3 $V -movflags +faststart clip-3s.mp4
ffmpeg -y -f lavfi -i "$SRC" -t 95 $V -movflags +faststart clip-95s.mp4
# 30 s with a silent AAC track mapped FIRST, so the video track is not trak #1.
ffmpeg -y -f lavfi -i "$SRC" -f lavfi -i "anullsrc=r=8000:cl=mono" -t 30 -map 1:a -map 0:v \
  $V -c:a aac -b:a 8k -movflags +faststart clip-30s.mp4
# 10 s HEVC (hvc1): a video, but not H.264.
ffmpeg -y -f lavfi -i "$SRC" -t 10 -c:v libx265 -pix_fmt yuv420p -crf 40 -tag:v hvc1 \
  -movflags +faststart clip-10s-hevc.mp4
# 30 s fragmented MP4 (empty moov with mvex, then moof/mdat fragments): refused.
ffmpeg -y -f lavfi -i "$SRC" -t 30 $V -movflags frag_keyframe+empty_moov clip-30s-fragmented.mp4
# Audio only (.m4a): no video track.
ffmpeg -y -f lavfi -i "sine=frequency=440:duration=10" -c:a aac -b:a 16k audio-only.m4a
# A JPEG with an .mp4 name.
ffmpeg -y -f lavfi -i "color=c=0xc98a96:s=64x114" -frames:v 1 jpeg-renamed.jpg
mv jpeg-renamed.jpg jpeg-renamed.mp4
# 30 s QuickTime-style file (brand "qt  ") with a GPS location in moov/udta/©xyz and a
# track title in trak/udta/name.
ffmpeg -y -f lavfi -i "$SRC" -t 30 $V -metadata location="+10.7905+078.7047/" \
  -metadata:s:v title=camera -movflags +faststart -f mov clip-30s-location.mp4
```
