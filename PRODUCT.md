# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Independent rap, drill and urban artists who need a record to sound finished. Two kinds of client:

- **Local studio artists** who book time to record in person, then have the same engineer mix and master.
- **Remote artists** who send stems and get back a mix and master, without ever being in the room.

The site has to work for a French-speaking audience and an English-speaking one (it ships an EN/FR switch). Most visitors arrive on a phone, often from a link shared on WhatsApp or Instagram. Their job: hear whether this engineer can make *their* song sound right, then start a conversation.

## Product Purpose

The site belongs to Ocompos (byocompos), a recording, mixing and mastering engineer. It exists to turn a curious artist into a WhatsApp conversation about a session. Success is a booking message that arrives with the project type, artist name and a preferred date.

## Positioning

**Proven credits.** Ocompos has already worked on released records by artists in the scene: Carty, Slime Sandro, Lil Kee, GGORDO, Tetsuya, YBS2SLLIMEYY, NHT, Dinho, KBL. The proof is the sound itself. Real tracks can be played in place, and real before/after clips show what the mix and master changed. A competing engineer can't truthfully claim these credits or play these comparisons.

## Operating Context

- Booking happens on WhatsApp, through a pre-filled message (project type, artist name, preferred date). The message's language follows the site language. There is no form, account or checkout.
- Each quote is given privately, in the conversation.
- The three-step process as stated on the site: send your project (track, reference song, deadline), then record in the studio or send stems for mix and master, then receive final files ready for Spotify, Apple Music and YouTube.
- Visitors listen on phone speakers and earbuds. Audio previews are 30-second clips.

## Capabilities and Constraints

- **Stack:** a single static page (`index.html`, `style.css`, `script.js`, `i18n.js`), hosted on GitHub Pages at `rossviecode.github.io/portfolio-site`. No framework, no build step, and (since 2026-11-19) no GSAP or Lenis: scrolling is native and motion is CSS. The separate videos / cover-art page was removed on 2026-11-19; the full catalogue lives on the YouTube channel instead.
- **Private listening room (since 2026-12-07):** `listen.html?p=<slug>` lets artists hear unreleased projects behind a password, save tracks and comment. `admin.html` ("Studio") is the owner's page for projects, uploads and Insights (plays per track and per listener, visits, saves, downloads, comments, live activity). The backend is Supabase (database, private storage, a `room` Edge Function), and Telegram pings the owner on every visit, play, save, download and comment. Setup and limits are in `supabase/README.md`. Both pages are unlisted (`noindex`) and not linked from the landing page. Listeners identify themselves by typing a name, which can't be verified.
- **Bilingual:** all copy is in English and French through `i18n.js` (`data-i18n` keys). New copy needs both languages.
- **Services:** recording, mixing and mastering, and nothing else. Sound design is **not** offered (removed from the site 2026-11-17).
- **No public prices.** Prices never appear on the site, and quotes are given only on WhatsApp.
- **Open, unconfirmed:**
  - The Spotify, Apple Music, Instagram, SoundCloud, X and TikTok links are placeholders, and the `contact@byocompos.com` email is unverified. Never invent real URLs. Leave them hidden until the user supplies them.
- **Confirmed links:** YouTube channel `https://youtube.com/@byocompos` (holds the playlist of Ocompos's work); Snapchat `alaindongjr`; WhatsApp booking `+250 791 207 108`.

## Brand Commitments

- Name: **Ocompos**, signed "by Ocompos" / BYOCOMPOS. Logo files: `resource/logo-ocompos.png` / `.webp`; portrait/avatar: `resource/logo.jpeg`; favicon: `favicon.svg`; share image: `resource/og-image.png`.
- The hero is the logo alone (since 2026-12-09): the tagline "Turning emotion into sound" and the "Recording • Mix • Mastering" line were removed at the owner's request; a visually hidden h1 names the services for search and screen readers. First visit of a session opens with a short storm intro (smoke, a lightning strike lighting the chrome logo, then the logo glides into the hero), done in intro.js + style.css; it is skipped with reduced motion, deep links, or any tap/scroll.
- Voice: first person, direct, short sentences, with no studio jargon aimed at the artist ("make your record sound like the version you hear in your head").
- French addresses the artist as **tu**, never vous, matching the WhatsApp booking message ("Salut Ocompos…").
- Look: a dark, starry night ground. Don't use the release covers as hero or background decoration; they appear only where a specific track is shown.

## Evidence on Hand

- Playable previews in `resource/audio/`: Carty "Bamboula", Slime Sandro, Lil Kee & GGORDO "Attentat", Carty "Bastos", Tetsuya "Ndolo", YBS2SLLIMEYY "Range Rover".
- Before/after pair: Carty "Bastos", raw against final, as 30-second clips.
- Cover art in `resource/covers/` for the playlist tracks, and the YouTube channel's playlist.
- Collaborator names listed above.
- **Absent:** testimonials, client quotes, stream counts, awards, pricing and gear lists. Don't invent any of them.

## Product Principles

1. **Let the ears decide.** Every claim should sit one tap from audio that backs it up. Listening comes before reading.
2. **One path to booking.** Every route ends at the same pre-filled WhatsApp message, and nothing else competes with it.
3. **Credits are the proof, so keep them true.** Show only real artists and real releases.
4. **Phone first, in two languages.** The site has to work on a phone, on a mobile connection, in French and in English.
5. **The work is the hero.** The interface frames the music and never competes with it.

## Accessibility & Inclusion

Audio controls must work by keyboard and touch, with accessible names. Honor reduced-motion preferences for the site's heavy animation (3D hero, scroll reveals, carousels). Keep both languages at parity, including ARIA labels.
