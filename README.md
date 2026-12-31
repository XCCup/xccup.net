# XCCup-2.0

Collab Board:
https://miro.com/app/board/o9J_lJQbxqI=/

## Live tracking

Tracking is off by default. In the server environment, set `LIVE_TRACKING_ENABLED=true`
and supply `FLARM_API_KEY` for `https://flarm.xccup.net/flarm`. Restart the server
after changing settings. Keep the key out of source control and the client.

The server polls once a minute from 08:00 through 21:59 in the configured
timezone (Europe/Berlin by default). Signed-in users see the live map at
`/live`. Only active accounts with a unique, six-digit hexadecimal device ID
are included. A successful response with no matching pilots clears the map.
After a feed failure the previous snapshot expires within ten minutes.
Positions older than thirty minutes are excluded.

XCCup requests `sampleSeconds=10&includeDistances=false` from the OGN API.
This keeps the first fix in each ten-second interval plus the latest position.
If the API has not been upgraded and returns full tracks, XCCup still samples
them locally. A successful XC estimate is reused while the sampled timestamps
and coordinates match. Missing estimates are retried on the next refresh.

Set `LIVE_SCORING_ENABLED=false` for positions only. By default XCCup estimates
XC distance locally with one Node worker at a time. Each job has a three-second
limit and the refresh has a thirty-second scoring budget. Scores are optional.
The feed's path length is not an XC score. Uploaded IGC results use the regular
competition scoring process.

On upgrade, the new server no longer calls the old `igc-xc-score` service.
Once the new server is verified, retire that container individually. Other
services, including the proxy, share the production Compose project.
