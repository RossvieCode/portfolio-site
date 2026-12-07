# Listening room: setup

The private listening room lets you share unreleased projects with a link and a 4-digit code. Listeners open the link, type their name and the 4-digit code, then play, save and comment on the tracks. You see who listened to what in **Studio** (`admin.html`), and Telegram pings your phone each time someone opens a project, plays a track, saves, downloads or comments.

| Page | Who | URL |
|---|---|---|
| Listening room | artists you send the link to | `…/portfolio-site/listen.html?p=<link-name>` |
| Studio | only you | `…/portfolio-site/admin.html` |

The pages are static and stay on GitHub Pages. Access codes, audio, plays and comments live in **Supabase**. The audio sits in a private bucket, so nobody can download it without the code.

You do the steps below once, in order. They take about 20 minutes.

---

## 1. Create the Supabase project

1. Sign up at <https://supabase.com> (free plan).
2. Click **New project**. Pick a name such as `ocompos-room`, set a strong database password and save it in your password manager, and choose the region closest to your listeners (e.g. *West EU*).
3. Once it's ready, open **Project Settings → API** and copy:
   - **Project URL** (`https://xxxx.supabase.co`)
   - the **anon public** key (or the **publishable** key, `sb_publishable_…`)
4. Paste both into [`../supabase-config.js`](../supabase-config.js):

   ```js
   window.OCOMPOS_SUPABASE = {
     url: 'https://xxxx.supabase.co',
     anonKey: 'eyJ…'   // or 'sb_publishable_…'
   };
   ```

   These two values are public by design. **Never** put the `service_role` / secret key in the site.

## 2. Create the database

**Option A: dashboard (no install).** Open **SQL Editor → New query**, paste the whole of [`migrations/20261207000000_listening_room.sql`](migrations/20261207000000_listening_room.sql), and click **Run**.

**Option B: CLI.**

```sh
npm i -g supabase          # or: scoop install supabase
supabase login
supabase link --project-ref xxxx   # xxxx = the id in your project URL
supabase db push
```

## 3. Make yourself the owner

1. **Authentication → Sign In / Providers**: keep **Email** on, and turn **Allow new users to sign up** **off**.
2. **Authentication → Users → Add user → Create new user**: enter your email and a strong password, and tick *Auto confirm*.
3. In the **SQL Editor**, run (with your email):

   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'you@example.com';
   ```

## 4. Telegram notifications

1. Install Telegram and open a chat with **@BotFather**.
2. Send `/newbot`, pick a name (e.g. *Ocompos Room*) and a username ending in `bot`. BotFather replies with a **token** like `123456:ABC-…`.
3. Open a chat with your new bot and send it any message (e.g. `hi`).
4. In a browser, open `https://api.telegram.org/bot<TOKEN>/getUpdates` and find `"chat":{"id": 123456789`. That number is your **chat id**.

## 5. Deploy the `room` function

With the CLI linked (step 2, option B):

```sh
supabase secrets set TELEGRAM_BOT_TOKEN=123456:ABC-… TELEGRAM_CHAT_ID=123456789 \
  ADMIN_URL=https://rossviecode.github.io/portfolio-site/admin.html
supabase functions deploy room --no-verify-jwt
```

`--no-verify-jwt` is required: listeners have no Supabase login, and the function checks the code and session itself.

Without the CLI: go to **Edge Functions → Deploy a new function → Via editor**, name it `room`, and paste [`functions/room/index.ts`](functions/room/index.ts) with the contents of [`functions/_shared/telegram.ts`](functions/_shared/telegram.ts) inlined in place of its `import`. Turn **Verify JWT** off. Then add the three secrets under **Edge Functions → Secrets**.

Optional: set `ALLOWED_ORIGIN=https://rossviecode.github.io` as a secret so that only your site can call the function.

## 6. First project

1. Open `admin.html` and log in.
2. Click **New project** and fill in the title, artist and link name (for example `with-carty`). A random 4-digit code is filled in for you.
3. Upload the tracks. 256 to 320 kbps MP3 is best, because it loads fast on mobile. You can reorder and rename them, and add a cover.
4. Click **Copy invite** (or **WhatsApp**). The invite holds the link and the code, ready to paste.
5. Click **Preview** to check the room. While you're logged into Studio in the same browser, your own plays aren't counted.

---

## How things are counted

- **Visit**: the listener enters the code, or comes back after 30 minutes or more.
- **Play**: counted once the listener has really heard 30 seconds of a track, or half of it if the track is under a minute. Skipping around doesn't count. Two plays of the same track within 60 seconds count as one.
- **Telegram "listened to" pings**: at most one per listener per track every 10 minutes, so a song on repeat doesn't spam you.
- **Saves**: the ♡ on a track. Insights shows the current total.
- **Downloads**: only when **Allow downloads** is on for that project. Each download link lasts 5 minutes.
- **Names**: listeners type their own name once per device, so someone can type a fake one. If you need certainty, give each person their own project link.

## Free-plan limits worth knowing

- 1 GB of file storage, roughly 30 to 40 full projects at 320 kbps.
- The free plan also caps monthly bandwidth at a few GB. Check the current figure under **Usage**. A full play of a 4-minute 320 kbps track uses about 10 MB, so 1 GB covers roughly 100 full plays. Supabase emails you as you approach the limit.
- Free projects **pause after 7 days with no activity**. Opening Studio or any listen link wakes them up, but the first load can take a few seconds.

## Security notes

- The code lives in a table the browser can't read; only your Studio login can see it. Ten wrong codes from one connection within 15 minutes lock that connection out, and 30 wrong codes on one project within an hour lock the project for up to an hour and ping you on Telegram. That limit is what makes 4 digits safe enough.
- Audio links are signed and expire after 6 hours. A copied link stops working on its own.
- Closing a project (untick **Open**) locks everyone out immediately, including people who are already inside. Changing the code only stops new people; listeners already inside stay in until you close the project.
- Anyone who has heard a track can still record it from their speakers. No website can prevent that.
