# Office demo: script

A self playing demo of Don't Be Michael for a fictional financial planning firm,
from first setup to three weeks in. It runs the app's real screens (setup, the
office floor, Needs you, Tasks, Pulse) on made up data, so nothing is installed,
signed in or sent. Built into one file, `docs/demo/office-demo.html`, by
`npm run demo` (tools/studio-lab/demo.tsx).

- **Length:** about 2 minutes (the end card shows at 1:48 and holds 7 seconds),
  then it starts again.
- **Screen:** laid out for 1440 x 900. `office-demo-fit.html`, built beside
  it, shows it scaled to fit any window (a slide, a laptop, a phone), centered,
  with the layout unchanged; that is the page for the web
  (dontbemichael.com/demo, as `index.html` next to `office-demo.html`) and for
  PowerPoint, where a web page goes on a slide through the Web Viewer add-in.
  The address options below pass through it.
- **Pausing to talk:** click anywhere or press Space to pause; do it again to
  go on. While paused a Paused badge shows bottom right, the office keeps its
  small animations, and the mouse wheel still scrolls (Pulse, for one). A click
  never reaches the app, so a stray one can't throw the demo off.
- **Stop after each scene:** press S, or open the demo with `?step`, and it
  holds at the end of every scene until you go on. Good for a live talk.
- **Controls:** moving the mouse shows Pause, Stop after each scene and Start
  over at the bottom right; they hide when the mouse rests, so a recording
  stays clean.
- **Keys:** Space pause and go on, S stop after each scene, R start over, C
  captions on and off.
- **URL options:** `?step` stops after each scene; `?once` plays once and stays
  on the end card; `?nocaptions` starts without captions; `#dark` plays in the
  dark theme.

## The firm

| | |
|---|---|
| Business | Juniper Financial Planners |
| Kind | Pro Services (the pack for CPA, realtor, insurance and planning offices) |
| Owner | Dana Whitfield |
| Where | 48 Laurel Street, Asheville, NC 28801, United States |
| Website | juniperplanners.com |
| Clients in the story | Margaret Chen (IRA beneficiary), the Hendersons (Q4 fee), the Parks and Lena Ortiz (review slot), Sam Reyes (referral) |

The team, from the Pro Services pack: Michael (Office Manager), Pam (Executive
Admin: inbox and calendar), Kelly (Customer Support), Dwight (new clients and
referrals), Oscar (Finance: fee invoices) and Ryan (Marketing: the note to past
clients), added by the owner on the Team step.

Mailboxes: hello@ (Pam), clients@ (Kelly), growth@ (Dwight), billing@ (Oscar).

## Scenes

Times are from the start, measured on a playthrough. Each scene has a caption,
placed where it covers nothing being clicked (beside the setup card, under the
office floor, under Tasks and Pulse); a pointer moves to what is clicked or
typed, so a viewer can follow without sound.

### 1. Your business (0:00 to 0:20)
**Caption:** Tell Michael about your business.
- Setup opens on step 1. The pointer types the business name, picks **Pro
  Services**, types the owner's name and website, then starts the street. The
  whole address fills in at once, as a browser's autofill does, and holds so
  it reads right away.
- **Next.** Step 2 (Details) shows for a beat: legal name already filled from
  step 1, time zone and currency from the computer. **Next.**

### 2. Your team (0:20 to 0:27)
**Caption:** Pick your team. Michael suggests one for a planning office.
- The Team step shows the Pro Services cast with Oscar, Pam, Kelly and Dwight
  already picked. The pointer adds **Ryan** (Marketing) for the note to past
  clients. **Next.**

### 3. Michael gets ready (0:27 to 0:33)
**Caption:** Michael runs the office on your own Claude account.
- A quick fade skips the Manager and Permissions steps (their defaults stand)
  and opens on Ready: Claude Code installed, the Claude account signed in.
  **Open the office.**

### 4. The office opens (0:33 to 0:43)
**Caption:** The office opens and sets itself up.
- The office floor, every light off. Michael clocks in, then each member's pod
  lights up. The top bar reads Opening; Needs you says answers open when
  everyone is in.
- The setup card checks off: Michael is in, Team is in (5 of 5), 3 schedules
  set (Pam's inbox to zero, Oscar's weekly money summary, Ryan's note to past
  clients), first tasks handed out to Pam and Dwight, then **All set**.

### 5. The team asks you (0:43 to 0:56)
**Caption:** The team asks you only what they can't decide.
- Questions land on Needs you one by one, each from Michael for a member:
  - **Kelly:** Margaret Chen asks how to change the beneficiary on her IRA. Send
    her the custodian's form with a short guide? (options: Send the form and
    guide, recommended; Book a call first)
  - **Oscar:** The Hendersons' Q4 advisory fee invoice is ready, $3,750. Send now,
    or after their review on the 18th?
  - **Pam:** The Parks and Lena Ortiz both asked for Thursday at 2 PM. Who gets it?
  - **Dwight:** Sam Reyes, a referral from the Parks, wants a retirement
    consult. Free 30 minute intro, or the $450 plan review?
- Meanwhile the floor keeps working: Pam sorting hello@, Dwight following up.

### 6. You answer once (0:56 to 1:05)
**Caption:** Answer once. Michael hands it to the right person.
- Kelly's question is open at the top. The pointer picks **Send the form and
  guide**, adds the note "Also offer her a 15 minute call to walk through it."
  and presses **Send option 1 and note to Kelly**.
- The answer flies to Michael as a paper plane; Michael points at Kelly's pod.

### 7. The work goes out (1:05 to 1:17)
**Caption:** Kelly writes to Margaret and sends it from clients@.
- Kelly's pod: reading clients@, finding the custodian's form, drafting, then
  the mail goes out of the clients@ mailbox. The card reaches Done. Oscar and
  Pam keep working in the background; Pam passes Oscar a note.

### 8. Tasks (1:17 to 1:28)
**Caption:** Every task on one board, with who has it.
- The Tasks tab: To do, Doing, Waiting, Blocked and Done. Kelly's Margaret Chen
  card sits in Done; the three open questions keep their cards Blocked. The
  pointer opens Oscar's Hendersons card, holds it a few seconds, then closes it.

### 9. Pulse (1:28 to 1:48)
**Caption:** Three weeks in: what got done, and what it cost.
- The Pulse tab for This month: emails handled, sent, tasks done and scheduled
  checks, each member's share, the plan's cost of the team's work, your time
  on Needs you and what the office kept safe. It scrolls down to the team at
  work (hours and cost per member) and holds there 12 seconds, the longest
  stop in the demo, with the caption gone so nothing covers the bars.

### 10. End card (1:48 to 1:55)
**Caption:** Don't Be Michael. An AI office for your small business.
- Back on the office floor, the team at work behind the card. Then it starts
  over (unless `?once`).

## What is real and what is made up

- **Real:** every screen is the app's own code: the setup wizard, the office
  floor and its animations, the setup card, Needs you with its answer box,
  Tasks, and Pulse, whose numbers come from the app's own Pulse arithmetic.
- **Made up:** the firm, its clients, the questions and the three weeks of work
  behind Pulse. The demo stands in for the app's background process, so
  answering a question sends nothing anywhere.
