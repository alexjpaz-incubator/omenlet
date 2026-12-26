# Omenlet

Your egg log: how each one turned out, how you felt, and what the Egg Oracle says about your day.

## What's in it

- **Log an egg**: a live camera with a target. Tap to shoot; what the target frames is kept. The photo is saved at once and read afterwards, so you can rate your mood and energy meanwhile. Without a live camera, the phone's own camera app opens. An egg can also be logged without a photo.
- **The verdict**: the app names the kind of egg (scrambled, sunny side up, fried and flipped, omelet, poached, soft-boiled, hard-boiled, baked, something else), says how it turned out (perfect, good, okay, messy, disaster) and why, and gives one thing to try next time. It is a guess from one photo, and **Edit** corrects it.
- **Mood and energy**: 1 to 5 each, one tap. Tap the chosen number again to clear it.
- **The Egg Oracle**: reads the day ahead in today's egg. The egg decides the outlook (a perfect or good egg is a good day, an okay one a mixed day, a messy one or a disaster a day to take care), and mood and energy shape the advice. Asking again gives a new wording, never a different outlook. Correcting the egg takes the reading away, so it can be asked again. It is for fun and says so.
- **Your eggs**: the newest first, with today's reading on top.
- **Installable PWA**: eggs you opened before stay readable offline. Changes need a connection.

## Reading photos and telling fortunes

`src/vision.js` uses `gemma-4-26b-a4b-it` on Workers AI, so there is no key to set. It has one place to swap the model. All apps in the account share the daily free allowance. If the model is down or over it, the photo is still saved, with a button to read it later.

`src/oracle.js` asks the same model to word the reading. When the model is down or answers nonsense, the Oracle reads from its own book in that file, which has a line for every kind of egg and outlook.

The model can be wrong about the kind of egg and about how well it was cooked. Its answers are limited to known values in `cleanReading`.

## Stack

Cloudflare Workers, D1 (`omenlet`), R2 (`omenlet-photos`) and Workers AI. The front end is plain HTML, CSS and JS in `public/`, no build step. The PNG icons are drawn from `public/icons/icon.svg`.

## Run and deploy

`npm install`, `npm run dev` (http://localhost:8787), `npm test`. Local dev has no Workers AI; tests use a stand-in (`test/worker.js`).

A merge to `main` deploys it (`.github/workflows/app.yml`). Cloudflare Access is the only sign-in: without it anyone with the address could read and change everything.
