# Focus

A study planner and focus timer for exam season.

**[Open the app](https://codemastervy.github.io/focus/)**. It's the full app, not a demo: nothing to sign up for, and everything you enter is saved in your browser on your device.

<p>
  <img src="docs/screenshots/laptop.png" alt="focus on a laptop" width="49%">
  <img src="docs/screenshots/laptop-2.png" alt="Another focus screen on a laptop" width="49%">
</p>
<p align="center"><img src="docs/screenshots/phone.png" alt="focus on a phone" width="280"></p>

- **Exams and topics:** add each exam with its topics and how you feel about each (shaky, getting there, solid). Paste topics comma-separated to add many at once.
- **A plan that adapts:** Focus spreads your study sessions over the days before each exam. Nearer exams and shakier topics get more time, each day mixes subjects, topics rotate so nothing is skipped, and each exam morning starts with a light review. Set sessions per day and days off; change a topic's confidence and the plan changes with it.
- **Today:** countdowns to each exam, today's sessions to tick off, how ready you are for each, and one tap to start a timer for a session. Finishing it ticks it off and asks how the topic feels now. Study done away from the timer can be added too.
- **Focus timer:** focus and break lengths of your choosing, a longer break every fourth session, a progress ring, pause/resume, a chime and notification when a phase ends, and the time left in the tab title. Survives closing the tab; a stopped session still logs the minutes done.
- **Stats:** minutes per day for the last two weeks, study streak, and time per subject and topic, including the ones you haven't started.
- **Calendar:** export exams (with time, room and alerts) and the daily plan as an .ics file.
- Works on phones and laptops, light and dark mode, and without a connection. Everything is stored in your browser; back up and restore as a file.

## Sync across devices (optional, not switched on)

A Cloudflare Worker with passkey sign-in and a D1 database is ready in `worker/`, and the app side is in `src/cloud/`. It stays off until you deploy the Worker and set one repo variable. See [docs/CLOUD.md](docs/CLOUD.md).

## Run it

```sh
npm install
npm run dev      # http://localhost:5173
npm test
npm run build    # static files in dist/
```
