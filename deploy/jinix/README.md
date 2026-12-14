# Jinix release

This backend was built with the separate SCTN frontend repository. Use the same Jinix release branch in both repositories. Checkout the repositories into sibling backend and frontend directories under the release root. Copy the three files in this directory to a deploy directory at that common root before using build.sh.

The app uses PostgreSQL and Node.js 24. The systemd override and Nginx snippet record the live Jinix configuration. The existing app environment is loaded from /etc/sctn/runtime.env. Configure GROQ_API_KEY in a separate root-only /etc/sctn/groq.env EnvironmentFile for the SCTN service. Keep database credentials, signing keys, and API keys on the host.

This branch synchronizes the deployed source and assets. Existing database records, uploads, and runtime secrets are outside this snapshot.
