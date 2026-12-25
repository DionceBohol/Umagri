# Umagri Supabase setup

## Community feed upgrade

Existing installations should run [community.sql](./community.sql) once in the Supabase SQL Editor before deploying the new UI. Fresh installations should run setup.sql first and then community.sql. The migration leaves existing posts private. A farmer can share an older report from My timeline. New reports default to Community in the app, and the database defaults to private for older clients. Only authenticated accounts can read community posts and comment. Making a report private hides its comments, which return if re-shared. Previously signed media links may remain valid for an hour.

Run [report-categories.sql](./report-categories.sql) after community.sql and post-owner.sql. New and edited reports require a category and region. The migration retains legacy place and crop values. Recognized crops and livestock get a category, and authors can classify remaining posts when editing. Reports without a category remain visible under All categories. Missing regions stay under Region unspecified.

Find similar cases expands English and Bisaya terms using src/search.ts. Title matches rank first, followed by legacy crop names, details, region and author. Category and region filters apply before pagination. Guests search sample cases only.

Run [likes.sql](./likes.sql) once after community.sql to add the shared post reactions and counters.

Run [post-owner.sql](./post-owner.sql) once after community.sql for author-only edits and deletions. Deleting a report cascades to comments and likes. The app removes its attachment after the report is deleted.

## Initial setup

For the Gemini chat assistant, follow [Activate Uma](./UMA.md) after the main database setup.

1. In the Supabase dashboard open SQL Editor, create a new query, paste all of setup.sql and run it. This script assumes a new project with no conflicting policies. It creates farm_profiles, farm_reports and the private farmsense-reports bucket. It also creates a profile for each existing Auth user. Do not grant general access to storage.objects.
2. In Authentication → URL Configuration, use your app's actual origin for Site URL. For local Vite development this is usually http://localhost:5173. Add these redirect URLs for confirmation and password reset.

   - http://localhost:5173/index.html
   - http://localhost:5173/login.html?reset=1

   For a different host or port, add both URLs for that origin too. Use the site's HTTPS origin in production. On a phone, localhost refers to the phone itself. Open confirmation links on a device that can reach the configured site.
3. The local .env.local file uses VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY. On a new machine copy .env.example to .env.local and fill in both values. Never put secret or service role keys in browser code. Restart Vite after changing the file.
4. Run `npm run dev`. With Confirm email disabled, signup immediately opens a session without verifying ownership of the email. Signup returns to the homepage. Open the greeting in the header to access My timeline or Log out.

For an existing Umagri database created before separate names were introduced, run profile-names.sql in SQL Editor. Older profiles keep their full names. Separate fields remain empty when the original signup did not supply them.

## Email codes for password recovery

Use Supabase Auth's recovery code. Umagri never generates a code or stores one between pages.

1. Configure a verified sender in Supabase Authentication → Emails → SMTP Settings. Test delivery before enabling codes. Custom SMTP affects all authentication emails.
2. In the Reset password template, set the subject to `Your Umagri password reset code` and replace the body with the following HTML. Keep the token placeholder exactly as shown.

   ```html
   <h2>Reset your Umagri password</h2>
   <p>Enter this one-time code on the Umagri verification page.</p>
   <p style="font-size:28px;letter-spacing:4px;color:#25563d"><strong>{{ .Token }}</strong></p>
   <p>Never share this code. If you didn't request a password reset, ignore this email.</p>
   ```

3. Set `VITE_RECOVERY_OTP=true` in `.env.local` and restart Vite. Set the same build variable for deployment and rebuild. Use HTTPS for real accounts. Never place SMTP credentials in the frontend.
4. With a test account, request a code, verify that the email contains digits, then enter them on the verification page. Check that the new password works after signing out.

Leave the switch off while the provider sends reset links. The verification page accepts the unopened link in this mode.

## Welcome email delivery

The in-app welcome message works independently. For a separate link-free email, verify your sending domain in Resend. In Supabase Edge Function Secrets, set RESEND_API_KEY to a sending-only key and WELCOME_FROM to a verified sender such as Umagri <hello@your-domain.example>. Keep these secrets out of Vite and source control.

Deploy the included function from the project directory using an authenticated Supabase CLI:

```sh
npx supabase functions deploy welcome-email --project-ref rwppckvmbcsjjnstxnxf --no-verify-jwt
```

The function validates the session with Supabase Auth itself. It accepts only recently created accounts and sends only to the address returned by Auth. Resend deduplicates repeated requests for the same user. Enable delivery with VITE_WELCOME_EMAIL=true in .env.local and restart Vite. Rebuild for deployment. Register with an inbox you control and check the Resend delivery log. Email failures do not block access. Password recovery still requires a working redirect URL.

Supabase Auth manages email addresses and password hashes. The profile stores a display name. Reports support one optional JPEG, PNG, WebP, MP4, MOV or WebM up to 25 MiB per report, subject to project limits. Media links expire after one hour. Reopen Timeline to renew them. Playback depends on the browser and codec. Sample cases remain separate from farmer posts. Previous browser demo records are not imported.

Run `npm run build` to type-check and build. Run `npm test` with Node 24 and Edge installed to test local SQL policies and mocked browser flows. These tests do not contact the live project.

### Farmer-Verified Solutions
Run solutions.sql in the Supabase SQL Editor after report-categories.sql, comment-management.sql, comment-replies.sql and notifications.sql. Helpful votes and decisions belong to the original comment text and reset if edited. Trending Farm Issues uses public reports and sends no alerts.

### Farmer follow-ups
Run outcomes.sql after solutions.sql. The latest owner update belongs to the accepted comment. Reopening the report, switching answers or editing the accepted answer clears the update. Follow-up text and photos are for signed-in readers of shared reports.

### Farmer reputation
Apply reputation.sql after settings.sql and solutions.sql. Shared reports expose only the display name, optional farming details and community totals. Reputation excludes self-votes, self-accepted answers and private reports.

### Languages, translation and moderation
The interface language is stored on the device. Apply moderation.sql in the Supabase SQL Editor after community.sql. In Authentication → Users, find the trusted reviewer's UUID. Run the commented INSERT at the top of moderation.sql separately with that UUID, then reopen Settings → Admin review. To revoke access delete that user's row from farm_reviewers. Review decisions record status only. Flags include a snapshot of the flagged text and are retained for review even when the content is removed. Review retention and access before launch.

Deploy the updated uma Edge Function to your linked Supabase project with `supabase functions deploy uma`. It uses the existing Gemini secret and daily Uma quota. Only signed-in requests for shared posts are translated. No post text is overwritten. Test the two roles and the three languages before publishing.
