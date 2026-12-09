# SCTN 2.O backend

This branch contains the tested local demo. See the [matching frontend branch](https://github.com/Nafis3000XD/sctn-frontend/tree/sctn-2.0-vm-demo-2026-12-08).

Copy .env.example to .env, run npm ci, run npx prisma migrate deploy, then npm run dev. See [ASSISTANT.md](ASSISTANT.md) to configure Groq for the SCTN Assistant.

Run npm test for this component. Use Node.js 22 or later.

## Deploy both components on a VM

Clone the two matching branches into sibling directories named backend and frontend. Copy backend/deploy/compose.yaml and backend/deploy/.env.vm.example into their parent directory. Run the commands in [the VM guide](deploy/DEPLOY_VM.md) from that parent directory.

The hosted stack uses a separate SQLite database. Register citizen accounts on the deployed site and [create or recover an administrator](deploy/DEPLOY_VM.md#create-the-first-administrator) from the VM.
