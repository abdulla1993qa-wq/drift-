# Drift: random video chat

## Run locally
    npm install
    npm start
Open http://localhost:3000 in two browser windows (camera works on localhost).

## Deploy
- Host on Render, Railway, Fly.io or a VPS. You need HTTPS for camera access (these hosts give it free).
- For users behind strict networks add a TURN server and set env vars:
  TURN_URL=turn:your.turn.host:3478  TURN_USER=...  TURN_PASS=...
  (Metered, Twilio or self-hosted coturn)

## Before going public (required)
1. Nudity detection on video frames (e.g. Hive, Sightengine, AWS Rekognition).
2. Real age verification and a Terms of Service + Privacy Policy.
3. Review reports.log daily and ban repeat offenders.
4. Replace IP bans with account bans once you add login.

## Add earning later
Subscriptions (Stripe), rewarded ads, coins and gifts: see the prototype for the screens.
