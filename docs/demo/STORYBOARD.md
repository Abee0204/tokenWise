# TokenWise demo storyboard

| Time | Screen | Point |
| --- | --- | --- |
| 0:00–0:15 | Production landing page | Product, navigation and calculator entry |
| 0:15–0:45 | Production calculator | Two synthetic profiles and usage fields |
| 0:45–1:16 | Describe with AI | Example description and review workflow explanation |
| 1:16–2:02 | Calculator results | Financial overview, comparison, breakdown, recommendations and separate commitment scenario |
| 2:02–2:34 | Optional request and sharing panel, existing public report and preview | Consent, privacy and immutable report |
| 2:34–3:10 | Local engineering notes | Architecture, catalog and verification scope |
| 3:10–3:18 | Production landing page | Closing shot |

## Recording notes

The recording uses Chrome DevTools Protocol to capture the live site at 1280 × 650, composited with a caption strip into a 1280 × 720 H.264 MP4 using Chrome’s native MediaRecorder. The closing shot reuses the opening landing-page footage. Engineering notes are local explanatory screens derived from repository files. The calculator uses synthetic inputs and its actual browser-side engine. The existing public report is independent of the newly calculated example.

The finished silent video measures 197.8 seconds and 3,989,490 bytes. Timings in the storyboard and narration are approximate.

The recording blocks non-read requests from the application browser. It does not submit a new AI extraction, lead, email or publication. No verified recording of the editable AI review was available, so that step is explained while the real input interface is visible. The previous successful extraction is documented in TESTS.md. No provider response is simulated.

The local test run passed 137 tests. The latest public GitHub Actions lookup returned 404, so the current remote CI status could not be verified. Previously recorded mobile Lighthouse scores in TESTS.md are historical measurements.

## Preflight

The recording reflects the earlier 17-model catalog. The December 21 coverage correction increased it to 18 by adding Kimi K3.1 Pro and reclassifying DeepSeek V4 Pro as flagship. DeepSeek still lacks a third verified distinct model. The video remains unchanged.

Chrome supported native MP4 recording. Playwright, FFmpeg and ffprobe were not available in the local environment. Chrome was used to decode the finished video and inspect sampled frames.

## Re-recording

From the repository root, with Node.js 24 and Chrome installed, run:

~~~powershell
node docs/demo/record-demo.mjs
~~~

Set CHROME_PATH to the Chrome executable if it is installed elsewhere. The script uses an isolated temporary Chrome profile and writes docs/demo/tokenwise-demo.mp4. It requires public network access and approximately three minutes of uninterrupted execution. Review the output before sharing. The video is not staged automatically.
