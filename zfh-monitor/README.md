# ZFH Mining read-only monitor

This is a separate Cloudflare Worker project for the ZFH Mining monitoring service. It does not modify the member website, Firebase Authentication, Firestore data, security rules, or existing activation workers.

## Identity and access

- Worker: `zfh-monitor`
- Federated binding: `GCP_READONLY`
- Google Cloud service account: `zfh-monitor-readonly@zeefrosh.iam.gserviceaccount.com`
- Workload Identity Provider: `projects/105306614594/locations/global/workloadIdentityPools/workers/providers/cloudflare`
- Expected Google Cloud role: `ZFH Monitoring Firestore Reader`

The Worker uses Cloudflare's federated credential binding. No service-account JSON key is stored in this repository.

## Routes

- `GET /health`: returns a basic Worker health response.
- `POST /internal/firebase-check`: requires an HTTP Bearer token, performs a minimal Firestore list-collection-IDs permission check, and discards the Firestore response body. It never returns member records or collection names.

## Safety

- `workers_dev` is set to `false`; keep the public workers.dev hostname disabled.
- The Firebase diagnostic endpoint fails closed if its secret is missing and returns no Firestore response body.
- Keep the admin token private. Never commit it, place it in source code, or send it in chat.
- The diagnostic route must never return Firestore response bodies, member identifiers, balances, emails, or other personal data.
- No scheduled trigger, Telegram alert, or email alert is configured in this starter.
- Deploy only after reviewing the branch and confirming the Google Workload Identity Provider and service-account grant.

## Deploy

From this directory, use Wrangler with the included configuration:

```sh
npx wrangler deploy --config wrangler.jsonc
```

The deployed Worker must be tested before enabling any monitoring schedule or notifications.

## GitHub Actions deployment

The repository includes a manual workflow at `.github/workflows/deploy-zfh-monitor.yml`.

Before using it, add these repository settings:

- **Actions secret** `CLOUDFLARE_API_TOKEN`: the Cloudflare API token restricted to the `zfh-monitor` Worker. Never commit or paste the token into a source file.
- **Actions secret** `MONITOR_ADMIN_TOKEN`: a private random value of at least 32 characters. The workflow installs it as a Cloudflare Worker secret after deployment. Do not reuse your Cloudflare API token as this value.
- **Actions variable** `CLOUDFLARE_ACCOUNT_ID`: the Cloudflare account ID for this project.

Then open **GitHub → Actions → Deploy ZFH read-only monitor → Run workflow**, select branch `zfh-monitor-wif-setup`, and tick the confirmation checkbox. The workflow does not run on pushes and will skip unless that checkbox is selected.

The workflow deploys only the Worker named `zfh-monitor` from this directory. The Wrangler configuration explicitly keeps `workers_dev: false`; it does not enable a public workers.dev hostname. Do not use a broad account-wide API token.
