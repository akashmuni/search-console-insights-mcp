# Search Console Insights MCP

<img src="assets/logo.png" alt="" width="96">

[![Search Console Insights MCP on Glama](https://glama.ai/mcp/servers/akashmuni/search-console-insights-mcp/badges/score.svg)](https://glama.ai/mcp/servers/akashmuni/search-console-insights-mcp)

Ask Claude, Cursor or any MCP client what is going wrong in Google Search Console, and get an answer with the rows behind it.

It is deliberately small: ten tools, tested calculations, and fix proposals that cite their evidence. When the data is too thin to support a fix, it says so instead of guessing.

**Read-only.** It asks Google for the `webmasters.readonly` scope only, so it cannot change your property. Fixes are returned as proposals for you to approve.

![Example answer explaining why a page lost clicks, with two proposed fixes. The numbers are made up.](assets/example.png)

## Tools

| Tool | Answers |
|---|---|
| `find_falling_pages` | Which pages lost clicks, and was it ranking, demand or click-through? |
| `find_competing_pages` | Which queries are split between several of my own pages? |
| `find_near_misses` | Which queries sit just off the top and are worth improving? |
| `propose_fixes` | What should I change on this page, and why? |
| `compare_periods` | What changed since the previous period? |
| `query_performance` | Clicks, impressions, CTR and position by any dimension |
| `ai_search_performance` | How often do I appear in AI Overviews and AI Mode? |
| `inspect_url`, `list_sitemaps`, `list_sites` | Index status, sitemaps and properties |

## Set up

Needs Node.js 20 or newer.

1. In [Google Cloud](https://console.cloud.google.com/), create a project and enable the **Google Search Console API**.
2. Under **Google Auth Platform**, set up the consent screen. If you leave the app in **Testing**, add yourself as a test user; Google then ends each sign-in after seven days.
3. Under **Clients**, create a client with type **Desktop app** and download its JSON file. Keep it private.
4. Sign in with the Google account that can see your property:

```bash
npx -y github:akashmuni/search-console-insights-mcp login /path/to/oauth-client.json
```

5. Add the server to your MCP client:

```json
{
  "mcpServers": {
    "search-console": {
      "command": "npx",
      "args": ["-y", "github:akashmuni/search-console-insights-mcp"]
    }
  }
}
```

The sign-in is saved in `~/.config/search-console-insights-mcp/credentials.json`, readable only by you. To remove access, delete that file and remove the app from your [Google account](https://myaccount.google.com/connections).

### Using a service account instead

Add its email to the property as a **Restricted** user, then set `GOOGLE_APPLICATION_CREDENTIALS` to the full path of its JSON key in your MCP client's `env`. This takes priority over a saved sign-in.

If Search Console says "Failed to add user: email not found", you have hit a problem [reported by many people](https://discuss.google.dev/t/problem-with-new-service-accounts/362176) with newly created service accounts. Use the sign-in above.

Then ask: "Which of my pages lost clicks this month, and why?"

## Limits

- Periods end three days ago, because Google's newest days are incomplete.
- Google hides rare queries, so query rows add up to less than the site totals.
- Causes are inferred from which numbers moved. Seasonal demand can look like a fall.
- Two pages sharing a query is only a problem when they serve the same need.
- AI data starts on 18 May 2026. Google does not share queries or positions for it.
- Reads up to 50,000 rows per request and says so when there is more.

## Privacy

The server runs on your computer and talks only to Google. It has no telemetry and stores nothing except your sign-in. What it returns goes to the AI assistant you connect it to, so that assistant's privacy terms apply.

## Development

```bash
npm install
npm test
npm run build
node --env-file=.env dist/index.js
```

Built by [Akash Muni](https://akashmuni.com). MIT licence.
