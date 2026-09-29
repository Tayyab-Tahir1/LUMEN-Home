# Running Lumen Home

This guide is for running Lumen Home on a laptop and opening it on the laptop, a phone and a second screen. No
terminal experience is needed. For development commands, see [Development](../README.md#development) in the README.

- [1. Start it](#1-start-it)
- [2. What the terminal shows](#2-what-the-terminal-shows)
- [3. Open the screens](#3-open-the-screens)
- [4. Try this from the console](#4-try-this-from-the-console)
- [5. Stop and reset](#5-stop-and-reset)
- [6. Troubleshooting](#6-troubleshooting)

## 1. Start it

| | macOS | Windows |
|---|---|---|
| Start | Double-click **`Start Lumen.command`** | Double-click **`Start Lumen.bat`** |
| First time only | macOS blocks a new script on a plain double-click. Right-click the file → **Open**, then **Open** in the dialog. Later runs are a normal double-click. | Windows Defender Firewall asks whether Node.js may use the network. Tick **Private networks** and click **Allow**, so phones on your Wi-Fi can connect. |

A terminal window opens and works through these steps:

1. **Node.js.** If this computer has no Node.js 22.12 or newer, the launcher downloads a private copy into
   `.runtime/`, checks its SHA-256 checksum and uses it. Nothing is installed system-wide.
2. `Lumen Home: installing components. The first run takes a few minutes…` (first run only).
3. `Lumen Home: preparing the app…` (builds the app; skipped when nothing changed).
4. `Paste an OpenAI key to enable Ask Lumen (optional, press Enter to skip):` (asked once). Press Enter to skip.
   Ask Lumen then answers offline.
5. The server starts, prints its addresses (next section), and the dashboard opens in your browser.
   The last line is `Lumen Home is ready: http://localhost:8080/`.

The first run needs an internet connection. After that Lumen runs offline.

## 2. What the terminal shows

<img src="assets/screens/run-terminal.png" alt="The terminal after Start Lumen, with numbered notes on each part" width="100%">

1. **Ask Lumen status.** `disabled — no key` means offline answers; with a key it reads `enabled (.env.local)`.
2. **The Lumen mark.** The server is up.
3. **Addresses, one block per network** (Wi-Fi, cable, hotspot): Dashboard `/`, Phone `/m`, Console `/console`
   and the Connect screen `/connect`. The address on this screen belongs to the capture machine; yours will be your
   laptop's address on your network, such as `192.168.1.23`.
4. **Share this address.** Type it into a phone's browser if you would rather not scan.
5. **Phone QR code.** Opens the phone app at `/m`.
6. **Console QR code.** Opens the operator console on a second device.
7. **On this computer.** The local address, and the reminder that Ctrl+C stops Lumen.

## 3. Open the screens

| Screen | Where | How |
|---|---|---|
| **Dashboard** | the laptop | Opens by itself. Otherwise go to `http://localhost:8080/`. |
| **Phone app** | a phone on the **same Wi-Fi or hotspot** | Scan the phone QR code with the camera, or type the *Share this address* line followed by `/m`. In the browser menu, **Add to Home Screen** installs it as an app. |
| **Console** | a second window, tablet or phone | Scan the console QR code, or open `http://localhost:8080/console`. |
| **Connect screen** | a projector or TV | `http://localhost:8080/connect` shows one large QR code for phones in the room. |

Every screen shows the same house. A change made on one reaches the others within a quarter of a second.

<table>
<tr>
<td width="62%"><img src="assets/screens/desktop-home-day-1440x900.png" alt="The dashboard"></td>
<td width="19%"><img src="assets/screens/mobile-home-day.png" alt="The phone app"></td>
<td width="19%"><img src="assets/screens/connect-1280x720.png" alt="The connect screen"></td>
</tr>
<tr>
<td align="center"><sub>Dashboard</sub></td>
<td align="center"><sub>Phone</sub></td>
<td align="center"><sub>Connect screen</sub></td>
</tr>
</table>

## 4. Try this from the console

Open `/console` next to the dashboard and a phone. The panel names below match the console. Each step opens a
notice at the top left of the dashboard's house, which folds into a small pill after six seconds.

### A grid outage at midday

1. **Scenario:** Tallinn, Average, Clear.
2. **Clock:** Jump to **12**.
3. **Grid:** pick **now**, then **4 h**.
4. Watch the dashboard. The sky stays the midday sky; the house shows the red **Island mode** pill, the
   **Grid down** badge, a dashed service wire and the **On backup** tag. Solar keeps charging the battery.
5. Open **Backup** in the dashboard's left rail: the three autonomy numbers (as it is, with smart shedding, with
   the car) and the shedding levels.
6. **Grid:** **Restore grid**. The notice reads *Grid restored*.

<img src="assets/screens/desktop-island-day-1440x900.png" alt="Island mode at midday" width="100%">

### Rain → snow → a storm warning with Storm Guard

1. **Scenario:** Weather **Rain**. The sky greys, rain falls and solar drops.
2. **Scenario:** Day type **Peak winter**, then Weather **Snow on panels**. Tallinn goes below zero; snow settles
   on the roof, the ledges and the garden, and solar reads *Snow on the panels*.
3. **Grid → Storm warning:** ETA **1 h**, then outage **4 h**, and **Send storm warning**. The notice switches to
   *Storm Guard is filling the battery and the car*. Storm Guard is on by default (Backup page).
4. **Clock:** **300×** to let the hour pass. Within a few seconds the battery reaches 100 % and the notice reads
   *Storm Guard: battery and car are ready* (the car is filled too when it is plugged in). The grid drops when the
   storm arrives and the house islands on what Storm Guard stored.
5. **Grid:** **Restore grid**, **Clock:** **1×**, and **Scenario:** Weather **Auto**.

<table>
<tr>
<td width="50%"><img src="assets/screens/desktop-rain-1440x900.png" alt="Rain"></td>
<td width="50%"><img src="assets/screens/desktop-snow-1440x900.png" alt="Snow on a peak-winter day"></td>
</tr>
</table>

### The *Tallinn winter blackout* story

1. **Story mode:** **Tallinn winter blackout**.
2. Watch the captions on the dashboard. Over about two minutes the story sets Tallinn, peak winter and snow, runs
   the clock at 300×, jumps to 15:00, sends a storm warning, drops the grid, brings the car home as a backup
   battery (V2H), and restores the grid.
3. **Story mode:** **Stop** ends it early.

## 5. Stop and reset

- **Stop:** press **Ctrl+C** in the terminal, or close the terminal window. Open dashboards show *Reconnecting*
  and pick up again when Lumen starts.
- **Reset the scenario:** **Reset** in the console, then **Yes, reset**. The current city and day type start
  over.
- **Start clean:** stop Lumen and start it again. The simulation lives in memory, so every start is fresh.
- **Remove the OpenAI key:** delete the `.env.local` file in the Lumen folder.

## 6. Troubleshooting

<details>
<summary><b>The port is busy</b></summary>

- If port 8080 is taken, Lumen tries 8081, 8082 and so on (up to 8090) and prints the port it got. Use the
  addresses in the terminal, not a bookmark.
- `Lumen Home is already running: http://localhost:…` means an earlier Lumen window is still open. Use that one,
  or close it and start again.
- To pick a fixed port, add a line such as `PORT=8090` to `.env.local` in the Lumen folder and start again.

</details>

<details>
<summary><b>The phone can't reach the laptop</b></summary>

- The phone and the laptop must be on the **same network**. Guest Wi-Fi and many office networks keep devices
  apart; the laptop's or the phone's **hotspot** always works. After you switch networks, restart Lumen so it
  prints the new address.
- Use the address from the terminal block for the network the phone is on (Wi-Fi, not a VPN or virtual adapter).
- **Windows:** if you dismissed the firewall prompt, open *Windows Security → Firewall & network protection →
  Allow an app through firewall* and tick **Private** for Node.js. Make sure the Wi-Fi is set to a *Private*
  network.
- **macOS:** if the firewall asks whether `node` may accept incoming connections, click **Allow**.
- Type the address with `http://`, not `https://`.

</details>

<details>
<summary><b>There is no OpenAI key</b></summary>

- That's fine. The terminal shows `Ask Lumen: disabled — no key`, and Ask Lumen answers offline from the live
  house: battery runtime, the plan, the bill and outages. Suggested actions still wait for your confirmation.
- To add a key later, open `.env.local` in the Lumen folder, set `OPENAI_API_KEY=…`, and start Lumen again.
- If the key is wrong or the network is down, Ask Lumen falls back to offline answers for that question.

</details>
