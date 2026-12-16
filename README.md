# Oak & Stone Dashboard

## Install for testing (Windows x64)

**[Download the test installer (ZIP)](https://github.com/nate489/Project-oak-and-stone/archive/refs/heads/ready-to-install.zip)**

1. Right-click the ZIP and choose **Extract All**.
2. In the extracted folder, double-click **START HERE - Install Dashboard.bat**.
3. Type **2** for the demo (made-up jobs, no company files), then pick the person.
4. The dashboard opens. After that, use the **Oak & Stone Dashboard** icon on the desktop.

The first setup needs internet: it downloads the official Node.js 24.24.0 and checks it before
installing. Nothing else (Node.js, Obsidian, OneDrive, Claude) needs installing for the demo.
Connect the company vault later under **Settings > Connections**. Saving stays off.

Release candidate **1.0.0-rc.7**, for testing only. Updates are handed over in person (no automatic
updates). If Windows or antivirus blocks a step, do not turn protection off; note the exact message.

The clean offline package (Node.js included, no download) is built by the
[validation and packaging run](https://github.com/nate489/Project-oak-and-stone/actions/workflows/ready-to-install.yml)
after tests pass on Windows, macOS and Linux. Use that package, not this source ZIP, for the customer.

Developers: [source and tests](app), [install guide](app/docs/INSTALL.md),
[release checklist](app/docs/RELEASE.md), [history](archive). Keep credentials and customer files out of GitHub.
