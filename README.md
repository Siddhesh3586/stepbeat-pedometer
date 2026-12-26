# StepBeat — Motion Pedometer & Cadence Coach

**Live:** https://siddhesh3586.github.io/stepbeat-pedometer/

Kadam ginno, beat pakdo. StepBeat turns your phone's motion sensor into a
pedometer — no app install, no account, nothing uploaded.

## Features
- **Real step detection** from `devicemotion`: acceleration magnitude peak
  over a tunable threshold + 280 ms refractory window, with a live signal
  graph showing every step peak against the threshold line.
- **Simulation mode** (90 / 115 / 160 steps/min) that feeds a synthetic
  walking signal through the same detector — full experience on desktop.
- Daily goal ring, distance from height-based stride, calorie estimate,
  live cadence, active time, milestone messages.
- **500-step splits** with split time + cadence, stamped as you go.
- **Cadence metronome** (60–200 bpm, WebAudio) to train your walking rhythm.
- 7-day history chart + goal streak in localStorage, copyable summary.
- Sensitivity slider, pause/resume, tap-to-count fallback, two-tap reset.

## Tech
Vanilla HTML/CSS/JS, GSAP + ScrollTrigger enhancement layer (no-op on
reduced motion / CDN failure), Canvas signal graph. Mobile-first.

Project #73 in Siddhesh Mahadik's 100 live projects journey.
Portfolio: https://siddhesh3586.github.io/
