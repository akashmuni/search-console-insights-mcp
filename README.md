# Search Console Insights MCP

Ask Claude, Cursor or any MCP client what is going wrong in Google Search Console, and get an answer with the rows behind it.

Most Search Console servers pass raw rows to the model and leave the maths to it. This one does the analysis in tested code, then hands over the result.

**Read-only.** It asks Google for the `webmasters.readonly` scope only, so it cannot change your property. Fixes are returned as proposals for you to approve.

## Tools

| Tool | Answers |
|---|---|
| `find_falling_pages` | Which pages lost clicks, and was it ranking, demand or click-through? |
| `find_competing_pages` | Which queries are split between several of my own pages? |
| `find_near_misses` | Which queries sit just off the top and are worth improving? |
| `propose_fixes` | What should I change on this page, and why? |
| `compare_periods` | What changed since the previous period? |
| `query_performance` | Clicks, impressions, CTR and position by any dimension |
| `inspect_url`, `list_sitemaps`, `list_sites` | Index status, sitemaps and properties |

## Set up

Needs Node.js 20 or newer.

1. In [Google Cloud](https://console.cloud.google.com/), create a project and enable the **Google Search Console API**.
2. Create a **service account** and download its JSON key. Keep the file private.
3. In Search Console, open **Settings, Users and permissions** and add the service account's email as a **Restricted** user.
4. Add the server to your MCP client:

```json
{
  "mcpServers": {
    "search-console": {
      "command": "npx",
      "args": ["-y", "search-console-insights-mcp"],
      "env": { "GOOGLE_APPLICATION_CREDENTIALS": "/full/path/to/key.json" }
    }
  }
}
```

Then ask: "Which of my pages lost clicks this month, and why?"

## Limits

- Periods end three days ago, because Google's newest days are incomplete.
- Google hides rare queries, so query rows add up to less than the site totals.
- Causes are inferred from which numbers moved. Seasonal demand can look like a fall.
- Two pages sharing a query is only a problem when they serve the same need.
- Reads up to 50,000 rows per request and says so when there is more.

## Development

```bash
npm install
npm test
npm run build
node --env-file=.env dist/index.js
```

Built by [Akash Muni](https://akashmuni.com). MIT licence.
