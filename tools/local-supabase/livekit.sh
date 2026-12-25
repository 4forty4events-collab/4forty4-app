#!/usr/bin/env bash
# The real LiveKit server (the software LiveKit Cloud runs), on this machine only.
export MSYS_NO_PATHCONV=1
docker rm -f purday-local-livekit >/dev/null 2>&1
docker run -d --name purday-local-livekit -p 127.0.0.1:7880:7880 -p 127.0.0.1:7881:7881 -p 127.0.0.1:7882:7882/udp \
  -e LIVEKIT_CONFIG='{port: 7880, rtc: {tcp_port: 7881, udp_port: 7882, node_ip: 127.0.0.1, use_external_ip: false}, keys: {devkey: local-secret-at-least-32-characters-long}, room: {auto_create: false, empty_timeout: 30, departure_timeout: 10}}' \
  livekit/livekit-server:latest >/dev/null
for _ in $(seq 20); do curl -fs http://127.0.0.1:7880 >/dev/null && { echo "livekit up"; exit 0; }; sleep 0.5; done
docker logs --tail 20 purday-local-livekit; exit 1
