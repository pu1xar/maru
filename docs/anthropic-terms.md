# Authentication and Anthropic's terms

This page is the full version of the summary in the README. Read it before you use maru with a Claude subscription, and before you turn on the usage switches.

maru does not handle Claude logins. Each user signs in to the unmodified Claude Code CLI with their own account, and maru drives that CLI through the Claude Agent SDK.

```sh
claude auth login            # a Claude subscription
claude auth login --console  # an Anthropic Console account (API billing)
```

## What the terms say

Anthropic's [legal and compliance page](https://code.claude.com/docs/en/legal-and-compliance) says, under "Acceptable use":

> Advertised usage limits for Pro, Max, and Ultra plans assume ordinary, individual usage of Claude Code and the Agent SDK.

and, under "Authentication and credential use":

> Developers building products or services that interact with Claude's capabilities, including those using the Agent SDK, should use API key authentication through Claude Console or a supported cloud provider. Anthropic does not permit third-party developers to offer Claude.ai login into their own applications, or to route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users. Moreover, developers may not collect, store, or intermediate Claude.ai credentials or session tokens

and, in the same text, that this does

> Nor does it prevent an end user from signing in to the unmodified Claude Code binary with their own Claude subscription

## How maru reads this

- maru is a program built on the Agent SDK, so the first sentence (API key authentication for developers) applies to maru's author and to anyone who redistributes maru as a product or service
- maru is meant for the case of the last quote: you, an end user, sign in to the unmodified Claude Code binary with your own Claude subscription, on your own machine, and maru drives that binary
  - maru does not offer Claude.ai login, does not receive or store your login, and does not route anyone else's requests through your plan
  - The use is meant to be ordinary and individual: one person, one Mac, sessions that person starts
- This is an interpretation, and the wording leaves room for another one: a tool that wraps the Agent SDK around a subscription login can be read as "building a product that interacts with Claude's capabilities", and Anthropic can change the text or enforce it without notice. Using a subscription with maru, and what follows for your account, is your decision and your responsibility
- When you are not sure, use API billing (`claude auth login --console`, or a supported cloud provider through the CLI's own settings) instead of a subscription, or ask Anthropic ([contact sales](https://www.anthropic.com/contact-sales))
- Do not use maru to host sessions for other people. It is a single-user tool and it has no user accounts

## API billing and the usage switches

- API billing: the CLI's Console login (`claude auth login --console`) stores its credentials in the account's config directory. maru starts the CLI with a fixed, minimal environment (`HOME`, `USER`, `PATH`, `LANG`, `SHELL`, `CLAUDE_CONFIG_DIR` and a few more), so an `ANTHROPIC_API_KEY` set in the server's environment does not reach the CLI
- `claudeUsage` reads the OAuth token that Claude Code stored (login Keychain on macOS, or `.credentials.json` in the config directory) and sends it to `https://api.anthropic.com/api/oauth/usage` to read the 5-hour and 7-day usage windows
  - The request carries `User-Agent: claude-code/<version>`, with the version of your installed CLI, so it looks like the requests Claude Code makes itself (`apps/server/src/usage/claude.ts`)
  - The endpoint is not a documented API, and the token belongs to Claude Code. The switch is off by default. Turning it on is your decision and your responsibility
- Codex: sessions run through the Codex CLI's own app-server and its own sign-in, which maru does not read
  - `codexUsage` is the exception. It first asks the Codex app-server (`account/rateLimits/read`), which needs no token from maru. When no app-server answers for that home, it reads the login token in `<CODEX_HOME>/auth.json` and calls OpenAI's private endpoint `https://chatgpt.com/backend-api/wham/usage` with the Codex CLI's `User-Agent`, and after that the last rate-limit snapshot in a session rollout. The endpoint is not a documented API, and this page does not review OpenAI's terms for it. The switch is off by default. Turning it on is your decision and your responsibility
