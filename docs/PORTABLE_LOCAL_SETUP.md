# Run Muvlk from one folder

Use the complete source folder containing `package.json`, `src`, `services`,
`packages`, `public` and `scripts`. Node.js 22 or 24 LTS must be installed.

```sh
npm run dev
```

No machine-specific drive path is required. The launcher installs missing
dependencies using the three package lockfiles, creates fresh local settings,
and starts the website, signaling and WhatsApp panel. Installation needs internet
on the first run; dependencies are retained for subsequent runs. On PowerShell
installations that block the npm script shim, use `npm.cmd run dev`.

The terminal prints the actual local URLs. The usual ports are 3000 for the
website, 8080 for signaling and 3001 for the bot. If a port is occupied, a nearby
free port is chosen and the website/worker URLs are updated for that run.
Nothing stops or replaces another project's process.

Use the local WhatsApp panel to enter your number and payment settings and scan
the QR. Its generated password file location is printed, never its contents.
The local panel is separate from the hosted `/owner/whatsapp` controller, which
requires its configured shared database and worker. Real WhatsApp connectivity
and QR scanning cannot be supplied inside a source ZIP. TURN, production hosting
and real payment instructions also require the recipient's own configuration.

`npm run dev -- --check` starts all three services, checks the website, account
API and two service health endpoints, then stops them. It does not pair an account.
Local settings, encrypted account data and bot auth are kept under `.local/`,
which is excluded from Git and exports. Existing `.local` settings are preserved
on subsequent starts; older `data/` and service settings are not imported
automatically. Explicit path overrides remain supported. Ctrl+C stops normal runs.

## What to share

Run `npm run export:source` in the Git checkout after committing the intended
source changes. Share its `exports/Muvlk-source-<commit>.zip` file, not this entire
working directory. Extracting it creates one folder named `Muvlk`.
The export contains the current Git-tracked source, including each service's
lockfile, examples, SQL, SDK, tests and documentation. It excludes runtime
credentials, existing accounts, databases, `.git`, dependencies, build caches,
private backups and audit artifacts. No existing deployment is copied or activated.

Keep the original workspace's `.git`, `backups`, `data`, private settings and
the protected sibling credential packages. They are recovery material and local
state, not disposable source duplicates. Historical implementations are archived
under `backups/project-consolidation`; do not overlay them onto the current source.
