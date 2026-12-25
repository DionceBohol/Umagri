# Activate Uma for Umagri

Uma uses the Gemini API. A consumer Gemini app login does not supply an API key. The code works with the existing Supabase project and signup system.

1. Open [SQL Editor](https://supabase.com/dashboard/project/rwppckvmbcsjjnstxnxf/sql/new). Paste the entire contents of [uma.sql](./uma.sql) and run it. This adds private saved chats and one usage counter per account. It does not change profiles or reports.
   Run [uma-cases.sql](./uma-cases.sql) after outcomes.sql and report-categories.sql to enable resolved-case search.
2. Create a key in [Google AI Studio](https://aistudio.google.com/apikey) for the Gemini Developer API. For free-tier testing use a project without paid billing and check the available quota. Keep the key private.
3. In [Supabase Edge Function Secrets](https://supabase.com/dashboard/project/rwppckvmbcsjjnstxnxf/functions/secrets), add GEMINI_API_KEY with that value. Never put the key in a VITE_ variable, this repository or chat.
4. Open [Edge Functions](https://supabase.com/dashboard/project/rwppckvmbcsjjnstxnxf/functions). Create a function via the editor named **uma** and replace index.ts with [this entire file](./functions/uma/index.ts). Add [concepts.ts](./functions/uma/concepts.ts) as a second file next to index.ts. Deploy. Turn off legacy JWT verification for this function only. The function validates each signed-in user through Supabase Auth before making any Gemini request. Alternatively, deploy from the Umagri directory using the Supabase CLI.

```powershell
npx supabase login
npx supabase functions deploy uma --project-ref rwppckvmbcsjjnstxnxf --no-verify-jwt
```

5. Run `npm run dev`, sign in and open **Ask Uma**. Send a non-sensitive farming question. Close and reopen to confirm the transcript is gone. Repeat and choose **Save chat**, close, then reopen it through **Saved chats**. Use **Delete** to remove a saved chat.

## Privacy and limits

Umagri holds the active conversation in the current tab. Closing Uma or leaving the page clears unsaved messages, including new messages added after the last manual save. A save explicitly writes the current snapshot. Saving again updates that same chat. Signed-in users can only access their own chats. Deleting an account cascades to saved chats and the usage counter.

Each send passes the newest question and up to five previous exchanges to Gemini, including when continuing a saved chat. Uma searches shared reports with an accepted answer and a farmer follow-up marked Fully resolved. It uses the feed’s English, Filipino and Cebuano synonyms to rank up to three cases by matching concepts, title matches and follow-up date. Gemini receives titles, regions, problem excerpts, accepted answers and follow-up notes. These free-text fields may contain personal details. Profile fields and photos are excluded. The client links numbered citations to the original reports. Saved chats retain the cited titles and links even if the reports later become private. Cases are farmer-reported and the database has no professional verification field. Translation requests skip case search. Closing the chat does not control Google's separate processing or retention. Google may use free-tier content to improve products. Avoid confidential information. Review [Google's terms](https://ai.google.dev/gemini-api/terms) before public deployment.

The default limit is 20 requests per user per database day, 1,500 characters per question and 30 exchanges per conversation. Requests reaching Gemini count even if the provider returns an error. Provider quotas are separate and shared across the project. Set provider limits and abuse protections before public release, especially when signup has no email verification.
