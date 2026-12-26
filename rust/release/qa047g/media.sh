set -eu
cd media
ffmpeg -nostdin -v error -y -f lavfi -i testsrc2=s=640x360:r=25:d=4 -f lavfi -i sine=f=500:d=4 -f lavfi -i sine=f=800:d=4 -map 0:v -map 1:a -map 2:a -metadata:s:a:0 language=eng -metadata:s:a:1 language=fra -c:v libx264 -threads 2 -preset ultrafast -g 25 -bf 0 -c:a aac -ar 48000 -ac 2 test.mp4
ffmpeg -v error -y -i test.mp4 -map 0 -c copy -f dash -seg_duration 1 -adaptation_sets 'id=0,streams=v id=1,streams=1 id=2,streams=2' test.mpd
ffmpeg -v error -y -i test.mp4 -map 0:v -map 0:a:0 -c copy -hls_time 1 -hls_playlist_type vod test.m3u8
printf 'WEBVTT\n\n00:00:00.100 --> 00:00:03.900\nTONFELD 047G\n' >test.vtt
