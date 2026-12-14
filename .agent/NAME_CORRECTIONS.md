# Name spelling corrections

Citizens can choose **Request a name correction** from their profile or Change Requests. They can also type **আমার নামে বানান ভুল আছে** in the Support Box. The intention match runs locally in the browser and sends no message text to the correction API or an AI service. The workflow uses the existing active citizen account and its linked profile. This source export has no separate KYC service, external identity provider, or source-system write integration. The existing correction flow does not require evidence for name spelling.

## Local run

Use Node.js 24 and a local PostgreSQL database. In the backend, install dependencies, configure the database and portal origin, apply migrations, and start the API. Configure a local JWT secret using the existing environment setup. For a standard Vite development run, use the following commands in PowerShell.

    npm ci
    $env:DATABASE_URL = '<local PostgreSQL connection string>'
    $env:SCTN_WEBAUTHN_ORIGIN = 'http://localhost:5173'
    npm run build
    npm run db:deploy
    npm run dev

In the frontend, run the following commands.

    npm ci
    npm run dev

Use the same exact portal origin for WebAuthn enrollment and authentication. Production requires the exact HTTPS portal origin in SCTN_WEBAUTHN_ORIGIN. An optional SCTN_DEV_API_ORIGIN environment variable configures the Vite development proxy if the API is running on a custom port. Use the established trusted-proxy settings in production.

Existing citizens need to sign in again once after upgrading to create a correction session. Passkeys can be enrolled under **Support Box → Name correction → Set up a passkey** after confirming the current password. A passkey may use a device PIN or the authenticator's built-in biometric verification. The portal receives a signed WebAuthn response and collects no biometric samples. A credential created after the attempt starts is ineligible for that attempt. The implementation uses SimpleWebAuthn for enrollment and authentication. [Server verification documentation](https://simplewebauthn.dev/docs/packages/server)

## Reviewer operations

Give an active Admin explicit access to each citizen they are assigned to review. Run the command from the backend with an operator database connection. Use the same command with **unassign** when removing an assignment. Assign a replacement before removing the last reviewer for an open request.

    npm run correction:operator -- assign reviewer@example.test citizen@example.test

A valid request enters the assigned reviewer's **Change Requests** queue. Submission pauses and directs the citizen to Support if no active reviewer is assigned. High-risk cases appear first. A flagged attempt without a submission appears separately. The reviewer can approve, reject, or request more information, and must give a reason. The citizen can provide the requested information in the portal. Request history records the action, actor, reason, and timestamp.

An approval leaves the citizen profile untouched. The portal shows **Approved — awaiting source update**. A future authorized source integration must confirm application before setting the separate application timestamp. The name-correction API has no application endpoint.

An authorized operator can record an actual account recovery with **npm run correction:operator -- record-recovery citizen@example.test**. This records the recovery time and revokes correction sessions and device history. An external recovery provider, if added, must supply an authenticated recovery signal through the backend.

## Risk policy

| Default | Setting | Rule |
| --- | --- | --- |
| 15 minutes | SCTN_CORRECTION_FRESH_MIN | Authentication becomes stale at the cutoff. |
| 30 minutes | SCTN_CORRECTION_FAILURE_WINDOW_MIN | Count password failures at the login endpoint for that citizen within the window. |
| 3 failures | SCTN_CORRECTION_FAILURE_THRESHOLD | At or above this count on an unfamiliar device, require High verification. |
| 1,440 minutes | SCTN_CORRECTION_RECOVERY_WINDOW_MIN | A recorded recovery in this window requires High verification. |
| 129,600 minutes | SCTN_CORRECTION_DEVICE_WINDOW_MIN | Device history expires after 90 days without a successful sign-in. |
| 30 minutes | SCTN_CORRECTION_ATTEMPT_MIN | Maximum lifespan of a correction attempt. |
| 10 minutes | SCTN_CORRECTION_PERMISSION_MIN | Maximum freshness for password verification and maximum submission permission lifetime, bounded by the attempt expiry. |
| 3 minutes | SCTN_CORRECTION_CHALLENGE_MIN | Maximum lifespan of a WebAuthn challenge. |

The server applies High rules first, then checks for an unfamiliar device, unavailable device history, or stale authentication. A recognized device needs a prior successful correction password check or passkey operation and a matching server-issued cookie at sign-in and during the correction. Repeated successful logins alone do not establish trust. Network changes add a reason code without raising the tier. The server stores only a keyed digest of the observed network. The review queue includes reason codes and verification timestamps without raw network information, device identifiers, or credentials.

## Synthetic demo

Use a separate local development or test database, and set a synthetic demo password. These commands only seed local data when the demo flag and development or test mode are both set.

    $env:NODE_ENV = 'development'
    $env:SCTN_CORRECTION_DEMO = '1'
    $env:SCTN_CORRECTION_DEMO_PASSWORD = '<at least 12 characters>'
    npm run correction:operator -- demo

- Sign in as **correction-medium@example.test** in a new browser profile. Start a correction and confirm the password to open the form.
- Sign in as **correction-low@example.test** in a new browser profile. Confirm the password on its first correction, then sign out and sign in on the same browser. The next attempt opens the form immediately.
- Sign in as **correction-high@example.test** and enroll a real passkey before starting a flagged attempt. Run **npm run correction:operator -- demo-high** in the backend and sign in again. The recorded recovery is simulated. The password and passkey checks are real. A Chromium virtual authenticator with user verification is sufficient for the demo.
- Run **npm run correction:operator -- demo-assisted** and sign in as **correction-assisted@example.test** to see the assisted path. Its recorded recovery is simulated and it has no eligible passkey. The Support Box opens a draft to request help.
- Sign in as **correction-reviewer@example.test** to review the synthetic citizens. **correction-unassigned@example.test** has Admin access with no correction assignments.

## Verification commands

Point SCTN_CORRECTION_TEST_DATABASE_URL at a migrated local PostgreSQL schema whose name ends in _test. The optional database suite creates uniquely named synthetic accounts. Use a disposable schema.

    npm test
    npm run build
    node .agent/generate-endpoints.cjs --check

Run **npm test**, **npm run lint**, and **npm run build** in the frontend. The local browser checks also exercise WebAuthn through a Chromium virtual authenticator, the Bangla Support Box path, and the scoped review UI.

