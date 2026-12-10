# Secret injection

The proxy can add a credential to a VM's requests, so the VM never holds it. The VM can still use the credential through the proxy for anything the allow rules permit; injection keeps the value from being read, copied or leaked from inside the VM.

A secret belongs to one host. It is injected only into requests for that host, and only through an allow rule that names it. The client's own `Authorization` header is removed and the secret's is set. Values are never returned by the API.

```bash
dicer proxy secret create NAME --host HOST [--type TYPE] (--value V | --value-file F) [--force]
dicer proxy secret list [--json]
dicer proxy secret delete NAME
```

* `--value-file` is read once, with trailing whitespace removed. `--value` puts the value in shell history.
* `--force` replaces an existing secret. Rules refer to secrets by name and keep working.

## Types

| Type | Value | Injected as |
|---|---|---|
| `bearer` (default) | the token | `Authorization: Bearer VALUE` |
| `basic` | `user:pass` | `Authorization: Basic base64(user:pass)` |
| `oauth-claude` | Claude Code `~/.claude/.credentials.json` | `Authorization: Bearer ACCESS` |
| `oauth-codex` | Codex `~/.codex/auth.json` | `Authorization: Bearer ACCESS`, `chatgpt-account-id` |
| `oauth-github-copilot` | opencode `~/.local/share/opencode/auth.json` | `Authorization: token GHO` |
| `oauth-xai` | JSON from `dicer proxy oauth xai` | `Authorization: Bearer ACCESS` |
| `oauth-client-creds` | token endpoint, client id and secret | `Authorization: Bearer ACCESS` |
| `github-app-user` | JSON from `dicer proxy oauth github-app-user` | `Authorization: Bearer ACCESS` |
| `github-app` | app id and private key (YAML or JSON) | `Authorization: Basic base64(x-access-token:TOKEN)` |

## Bearer token

An OpenAI-compatible endpoint at `https://llm.example.com` that takes the token `sk-123`:

```bash
PROXY_TOKEN=$(dicer proxy client create sbox-1)

printf 'sk-123' > ./llm.token
dicer proxy secret create llm-1 \
  --host llm.example.com \
  --value-file ./llm.token
rm ./llm.token

dicer proxy allow sbox-1 --host llm.example.com --secret llm-1
```

The VM sends no token; the proxy adds it:

```bash
dicer vm exec sbox-1 \
  --env HTTPS_PROXY="https://proxy:$PROXY_TOKEN@192.168.222.1:3129" \
  -- curl -sS https://llm.example.com/v1/models
```

Revoke the client's access without deleting the secret:

```bash
dicer proxy revoke sbox-1 --host llm.example.com
```

## Basic auth

For upstreams that take `Authorization: Basic`, such as a private registry:

```bash
dicer proxy secret create registry \
  --host registry.example.com \
  --type basic \
  --value-file ./registry.creds
```

The file holds `user:pass`.

## Adopted credentials

The types other than `bearer` and `basic` are adopted. The credential is obtained on the host, by the tool's own login or by `dicer proxy oauth`, handed to the proxy and kept there from then on. The VM never sees it. For these types the proxy:

* refreshes the access token in the background five minutes before it expires, and on demand when a request finds it due
* writes rotated material (a new refresh token, access token and expiry) back to its sealed state, so a restart continues where it left off. `dicer proxy secret list --json` shows `adopted_at` and `refreshed_at`.
* logs each refresh, for example `secret claude: refreshed oauth-claude token, valid until 2026-12-10T18:00:00Z`
* answers a request whose token cannot be refreshed with `502 credential unavailable (secret NAME)`, sends nothing upstream, and retries in the background with backoff. A token that is due but not yet expired is still used while the refresh fails.

Logs carry HTTP statuses and OAuth `error` fields only, never tokens or client secrets.

Every adopted type accepts fields that override its endpoints, so a credential can be pointed at another server: `token_endpoint` and `client_id` where the type refreshes through OAuth, and `api_endpoint` for `github-app`. The client details of Claude Code, Codex and the Grok CLI come from public sources and may change upstream; the overrides are the way around that.

After logging in again on the host, adopt the new file with `secret create --force`.

The [agent launchers](/docs/getting-started/agent-sandbox) create these secrets for you.

### oauth-claude

For Claude Code logged in with a Claude subscription:

```bash
dicer proxy secret create claude-1 \
  --host api.anthropic.com \
  --type oauth-claude \
  --value-file ~/.claude/.credentials.json
```

The value is Claude Code's `.credentials.json`, or a JSON object with `accessToken` and `refreshToken` at the top level. `refreshToken` is required.

Requests get `Authorization: Bearer ACCESS`. A client `x-api-key` header is removed, and `oauth-2025-04-20` is added to `anthropic-beta`, because the Messages API accepts OAuth tokens only with that flag. The VM can run Claude Code with a placeholder API key.

The token is refreshed at `https://platform.claude.com/v1/oauth/token`.

Once the proxy refreshes an adopted login, the refresh token in the host's file is no longer valid, and Claude Code on the host has to log in again. The same applies to the other types adopted from a tool's own login.

### oauth-codex

For Codex logged in with ChatGPT (`codex login`):

```bash
dicer proxy secret create codex-1 \
  --host chatgpt.com \
  --type oauth-codex \
  --value-file ~/.codex/auth.json
```

The value is Codex's `auth.json`, or the same fields at the top level. `refresh_token` is required; `account_id` may be left out when the id token carries it.

Requests get `Authorization: Bearer ACCESS` and `chatgpt-account-id: ACCOUNT`. The token is refreshed at `https://auth.openai.com/oauth/token`.

### oauth-github-copilot

For GitHub Copilot through opencode:

```bash
dicer proxy secret create copilot-1 \
  --host api.githubcopilot.com \
  --type oauth-github-copilot \
  --value-file ~/.local/share/opencode/auth.json
```

The value is opencode's `auth.json` (its `github-copilot` entry) or `refresh`, `access` or `access_token` at the top level.

* A `gho_*` token, which current opencode stores, is sent as `Authorization: token GHO`. There is nothing to refresh.
* A legacy `ghu_*` token is exchanged at `https://api.github.com/copilot_internal/v2/token` for a short-lived Copilot session token, sent as `Authorization: Bearer SESSION`, and exchanged again before it expires.

### oauth-xai

For xAI (Grok):

```bash
dicer proxy oauth xai > ./xai-oauth.json
dicer proxy secret create xai-1 \
  --host api.x.ai \
  --type oauth-xai \
  --value-file ./xai-oauth.json
rm ./xai-oauth.json
```

`dicer proxy oauth xai` runs the authorization code flow with PKCE. It listens on `127.0.0.1:56121` (`--port`) for the redirect, prints the URL to open on stderr, and prints JSON to adopt on stdout:

```json
{
  "type": "oauth-xai",
  "access_token": "...",
  "refresh_token": "...",
  "id_token": "...",
  "token_type": "Bearer",
  "token_endpoint": "https://auth.x.ai/oauth2/token",
  "client_id": "b1a00492-073a-47ea-816f-4c329264a828",
  "obtained_at": "2026-12-10T12:34:56Z",
  "expires_at": "2026-12-10T18:34:56Z"
}
```

If the browser runs on another machine and cannot reach the callback, paste the code, or the whole URL it was redirected to, on stdin. `--client-id`, `--issuer` and `--scope` change the defaults. The command does not need the daemon.

Any JSON object with `access_token` and `refresh_token` is accepted.

### oauth-client-creds

For services that issue tokens with the OAuth client credentials grant:

```json
{
  "token_endpoint": "https://auth.example.com/oauth/token",
  "client_id": "my-client",
  "client_secret": "...",
  "scope": "read write"
}
```

`scope` (a string or a list) and `audience` are optional. The proxy gets a token when the secret is created, keeps it in memory only, and gets a new one before it expires. It authenticates with HTTP Basic first and, if the endpoint answers `400` or `401`, with the credentials in the form body.

### github-app-user

A GitHub App user access token, for API calls made as the user:

```bash
dicer proxy oauth github-app-user --client-id Iv1.xxxxx > ./gh-user.json
dicer proxy secret create gh-user \
  --host api.github.com \
  --type github-app-user \
  --value-file ./gh-user.json
```

`dicer proxy oauth github-app-user` runs GitHub's device flow, which must be enabled in the app's settings. It prints the verification URL and code on stderr, waits for approval and prints:

```json
{
  "type": "github-app-user",
  "client_id": "Iv1.xxxxx",
  "access_token": "ghu_...",
  "refresh_token": "ghr_...",
  "token_type": "bearer",
  "token_endpoint": "https://github.com/login/oauth/access_token",
  "expires_at": "2026-12-10T20:34:56Z",
  "refresh_token_expires_at": "2027-06-10T12:34:56Z",
  "obtained_at": "2026-12-10T12:34:56Z"
}
```

`--github-url https://github.example.com` targets GitHub Enterprise Server, and `--scope` passes a scope. With `refresh_token`, `client_id` and `expires_at` the token is refreshed; otherwise it is used until it expires.

### github-app

Lets a VM clone and push over HTTPS with a GitHub App's installation tokens, without holding a token or the app's private key:

```yaml
# gh-app.yaml
app_id: 12345
private_key_file: /etc/dicer/github-app.pem
# or the PEM inline:
# private_key: |
#   -----BEGIN RSA PRIVATE KEY-----
#   ...
api_endpoint: https://api.github.com
# installation_id: 678
```

```bash
dicer proxy secret create reviewfn \
  --host github.com \
  --type github-app \
  --value-file ./gh-app.yaml
dicer proxy allow ci-1 --host github.com --secret reviewfn
```

With `private_key_file` only the path is stored, and the key is read each time a token is minted, so it can be replaced on disk. A relative path is relative to the directory of the value file. With `private_key` the PEM is stored in the sealed state. For GitHub Enterprise Server set `api_endpoint` to the API root, for example `https://github.example.com/api/v3`.

For each request the proxy takes the owner and repository from the path (`/OWNER/REPO.git/...` or `/repos/OWNER/REPO/...`), looks up the app's installation for it, mints an installation token and sends `Authorization: Basic base64(x-access-token:TOKEN)`, which git accepts. Installations and tokens are cached until five minutes before the tokens expire. With `installation_id` the lookup is skipped, which also allows paths that name no repository. A repository the app is not installed on gets `502`.
