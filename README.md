<div align="center">

<a href="https://akashmuni.com/tools/search-console-mcp"><img src="assets/cover.jpg" alt="Losing clicks? Ask your AI why. A bucket leaking from three holes labelled ranking, demand and click rate." width="820"></a>

# Search Console Insights MCP

**Ask Claude, Cursor or any MCP client why your Google traffic changed, and see the numbers behind the answer.**

[![npm version](https://img.shields.io/npm/v/search-console-insights-mcp?color=1a3cdb)](https://www.npmjs.com/package/search-console-insights-mcp)
[![Tests](https://github.com/akashmuni/search-console-insights-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/akashmuni/search-console-insights-mcp/actions/workflows/ci.yml)
[![MIT licence](https://img.shields.io/badge/licence-MIT-1a3cdb)](LICENSE)
[![Search Console Insights MCP on Glama](https://glama.ai/mcp/servers/akashmuni/search-console-insights-mcp/badges/score.svg)](https://glama.ai/mcp/servers/akashmuni/search-console-insights-mcp)

[Set up](#set-up) · [What to ask](#what-to-ask) · [Limits](#limits) · [Privacy](#privacy) · [Website](https://akashmuni.com/tools/search-console-mcp)

</div>

## What you get

- **A likely cause, not just a drop.** For each falling page it says whether ranking, demand or click-through moved.
- **Proof with every suggestion.** Each proposed fix shows the Search Console rows it came from. When the data is too thin, it says so.
- **No way to break anything.** It only asks Google for read access, so it cannot change your site or your property.

![Example answer explaining why a page lost clicks, with two proposed fixes. The numbers are made up.](assets/example.png)

## How it works

![Your AI assistant and this server run on your computer. The server reads Google Search Console with read-only access.](assets/how-it-works.png)

The server does the calculations itself, so your assistant gets a worked-out answer instead of thousands of raw rows.

## What to ask

| Ask your assistant | Tool it uses |
|---|---|
| "Which of my pages lost clicks this month, and why?" | `find_falling_pages` |
| "Are any of my pages competing for the same search?" | `find_competing_pages` |
| "Which searches am I close to ranking well for?" | `find_near_misses` |
| "What should I change on this page?" | `propose_fixes` |
| "What changed since the last period?" | `compare_periods` |
| "How often do I appear in AI Overviews and AI Mode?" | `ai_search_performance` |
| "Show clicks by country and device." | `query_performance` |
| "Is this URL indexed?" | `inspect_url` |
| "Are my sitemaps healthy?" | `list_sitemaps` |
| "Which properties can you see?" | `list_sites` |

## Set up

You need [Node.js](https://nodejs.org/) 20 or newer and a Google account that can see your Search Console property. Google's part is the slowest, and you only do it once.

### 1. Get a sign-in file from Google

1. In [Google Cloud](https://console.cloud.google.com/), create a project and enable the **Google Search Console API**.
2. Under **Google Auth Platform**, set up the consent screen. If you leave the app in **Testing**, add yourself as a test user; Google then ends each sign-in after seven days.
3. Under **Clients**, create a client with type **Desktop app** and download its JSON file. Keep it private.

### 2. Sign in

```bash
npx -y search-console-insights-mcp login /path/to/oauth-client.json
```

### 3. Connect your assistant

**Claude Code**

```bash
claude mcp add search-console -- npx -y search-console-insights-mcp
```

**Claude Desktop, Cursor and other clients:** add this to the MCP settings file.

```json
{
  "mcpServers": {
    "search-console": {
      "command": "npx",
      "args": ["-y", "search-console-insights-mcp"]
    }
  }
}
```

Restart the client, then ask: "Which of my pages lost clicks this month, and why?"

<details>
<summary><strong>Use a service account instead</strong></summary>

<br>

Add its email to the property as a **Restricted** user, then set `GOOGLE_APPLICATION_CREDENTIALS` to the full path of its JSON key in your MCP client's `env`. This takes priority over a saved sign-in.

If Search Console says "Failed to add user: email not found", you have hit a problem [reported by many people](https://discuss.google.dev/t/problem-with-new-service-accounts/362176) with newly created service accounts. Use the sign-in above.

</details>

<details>
<summary><strong>Remove access</strong></summary>

<br>

Delete `~/.config/search-console-insights-mcp/credentials.json`, then remove the app from your [Google account](https://myaccount.google.com/connections).

</details>

## Limits

- Periods end three days ago, because Google's newest days are incomplete.
- Google hides rare queries, so query rows add up to less than the site totals.
- Causes are inferred from which numbers moved. Seasonal demand can look like a fall.
- Two pages sharing a query is only a problem when they serve the same need.
- AI data starts on 18 May 2026. Google does not share queries or positions for it.
- It reads up to 50,000 rows per request and says so when there is more.

## Privacy

The server runs on your computer and talks only to Google. It has no telemetry and stores nothing except your sign-in, in a file only you can read. What it returns goes to the AI assistant you connect it to, so that assistant's privacy terms apply.

## Development

```bash
npm install
npm test
npm run build
node --env-file=.env dist/index.js
```

Found a bug or a wrong answer? [Open an issue](https://github.com/akashmuni/search-console-insights-mcp/issues).

---

Built by [Akash Muni](https://akashmuni.com). MIT licence.
