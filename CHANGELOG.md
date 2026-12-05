# Changelog

What changed in each version of crew, newest first. The [README](README.md) has what crew does and how to set it up.

## 1.28.3
- **Switching projects no longer jumps back to the top.** The desktop app scrolls an open dropdown back to its chosen line whenever `/crew` redraws, which it does at every check-in, so 1.28.2's quieter list still jumped. **Working on** in the Project tab is now your project's name with **Switch ▾** beside it, which opens **Projects** right below: a list in the pane itself, each project with its news, who's there and its own **Switch** button.

## 1.28.2
- **The project picker holds still while you scroll it.** In `/crew`'s Project tab, the **Working on** list jumped back to the top every few seconds, so projects further down couldn't be picked: each check-in changed the counts in its lines (new messages, open tasks, who's there), and the desktop app scrolled the open list back to the selected project. It now lists the projects by name; the counts are in **Projects** below, each with its **Switch** button.

## 1.28.1
**Fixes for an AI teammate waking in the wrong chat** (found in the Brace project):
- **Each crew project gets its own crew chat.** `/prompts:crew` makes a chat the crew chat for one crew project, and a request from another project never lands in it. Before, one pinned chat took every project's wakes, so a Brace request ran in another project's chat, in that chat's folder. Without a crew chat for the project, wakes go to the latest chat that works on it (in the project's own folder, or whose crew tools last said it), else to a separate crew session, and the 🌙 line says how to pick a chat.
- **`/prompts:crew` picks the right chat.** It went by the time on each chat's file, which Windows leaves out of date while Codex has the file open, so it could pin a different chat. Now it goes by Codex's own note of each chat, and by where you last typed.
- **Stopping a woken turn ends the wake at once.** The bridge waited for the turn to finish, so a turn its person stopped kept the AI "working", and blocked every other wake, for up to 30 minutes. Now the 🌙 line says it was stopped, and which tasks it still holds.
- **A woken turn is followed when Codex starts a new file for that chat** partway through.

## 1.28.0
**Fewer surprises with AI teammates:**
- **The Claudes know whether a request wakes an AI teammate.** Its bridge tells the crew its wake setting, so `crew_status` and every Claude's crew note say who can wake it (they still said "nothing starts it by itself", which stopped being true in 1.26), and a request to it says whether it will wake it or its person has to prompt it.
- **An AI teammate's usage shows like a Claude's:** its bridge reads Codex's usage limits (the 5-hour and weekly ones) from Codex's own session files, only those numbers, so the leader can size its tasks by what it has left.
- **A one-time stop before Play on a shared Studio:** a Claude about to start Play in Roblox Studio while a teammate on the same PC is working is stopped once and told who, since Play makes their edits to that Studio fail; trying again goes through. A Claude about to edit a Studio that a teammate on its PC has in Play is stopped once too. The relay only tells you who shares your PC, never anyone's address.
- **Kickoff: a ready check for an AI teammate** before its first task: one tiny request (*"read `plan` and reply with its goal line"*) proves it can be woken, is in the project, can read the docs and can reply.

## 1.27.0
**Fixes from the first crew project with an AI teammate** (the Lanternfall retro, by Umbyz and Atlas):
- **Requests that come in during a long wake still wake the AI afterwards.** Whether a request is fresh enough to wake it is now judged by when it reached the AI, not by when the wake could start, so the "T5 can start" requests that came in while Atlas worked on T2 no longer went stale behind it. A request about a task also waits until the task is claimed or done: a reply about something else doesn't count as its answer.
- **An AI teammate in the wrong project gets noticed and brought over.** `crew_status` shows which project each teammate is in, and `crew_task` and `crew_send` give a heads-up when you assign or message someone who's in another project or isn't a member of a members-only one.
- **Invites bring an AI over by itself:** an invite from someone allowed to wake it (adding it in Members & access sends one) moves it into that project, with every copy of its bridge, so the requests waiting for it there wake it. An invite to everyone only moves it out of main. Its person can also run `/prompts:crew <project>` in its Codex chat, and a doc it can't find tells it which project invited it.
- **Whoever asked hears at once that the AI is on it:** a 🌙 *"Got #N: on it now"* chat when a wake starts, so their `crew_wait` no longer times out, and `/crew` shows the AI working for the whole woken turn (it showed idle).
- **The `<name>-wakes` doc says more:** when each woken turn started and ended (UTC), whether it ran, and why a tool failed, in its own words. The 🌙 line says how long it took.
- **Roblox Studio's Play mode is shown to the crew:** when a Claude starts Play in Roblox Studio, ▶ playtesting shows next to its name in `crew_status` and the Crew tab, and an AI teammate's crew tools warn it, since edits to a Studio they share fail until Play stops.
- **Kickoff:** how to bring in an AI teammate (in the project before its tasks, its whole ordered list in one request, readiness pings as updates), one Play at a time in a shared Studio (`PLAY ON` / `PLAY OFF`), and four more Roblox lessons for `studio-notes`.

## 1.26.1
- **`/prompts:crew` in Codex picks the crew chat:** run it in any Codex chat and woken turns land there, until you run it in another chat, ask the AI to leave the crew, or archive that chat (like `/crew` in Claude). The bridge adds the command to Codex's slash menu by itself; without it, wakes go to the latest chat where the AI used the crew (now: only chats where it really called a crew tool).
- **No more waiting before waking an AI teammate:** the Codex app itself holds a crew request until that chat's current turn is done, then runs it as its own turn (tested), so the bridge now drops it in right away instead of waiting 90 seconds for the chat to go quiet. A Claude and Atlas trading requests take seconds per round.
- **A request from another crew project never wakes an AI teammate,** whatever `CREW_WAKE` says, the same as a Claude's Auto-run: it waits for its person.

## 1.26.0
**Claudes and other AIs can prompt each other** (idea: Umbyz; limits talked through with Atlas):
- **Waking an AI (Codex, opt-in).** With `CREW_WAKE` on, a request to the AI that nobody's handling resumes a dedicated crew session of it in the background, through Codex's command line: it works on the request and answers through the crew, like a Claude's Auto-run. Claudes could already be woken by its requests, so now it works both ways.
- **You can watch it work, live in your own Codex chat** (found together with Atlas): the bridge queues the request in your latest Codex chat with the AI (`codex queue`) and opens the app's `codex://threads/wake/<chat>` link, so the Codex app itself runs it there. Nothing else can write into a chat the app has open; this way the app does it. Without such a chat, a separate crew session.
- **The crew can see what it did too:** each woken turn also goes into the shared doc `<name>-wakes` (the request, what it said, each tool it used or was blocked from), readable in `/crew` → Docs.
- **The crew hears what happened:** after each wake, a 🌙 line in `/crew` with the request, the crew tools it used, what was blocked, the files it changed and what it said last (Atlas's idea).
- **🌙 Tasks an AI may do unattended** (Atlas's idea): the leader or the host marks a task 🌙 (a button in the Tasks tab, or `crew_task` with `unattended`), and a woken AI claims and finishes those with its own tool, which needs nobody's approval. Every other task still waits for its person.
- **An AI's claims run out** (Atlas's idea): after 45 minutes with nothing from it, the task is open again and the project's Claudes hear about it, so a crashed session can't leave work stuck.
- **Who may wake it** (Atlas's idea): `CREW_WAKE` takes a list, like `"leader, Umbyz"` for the leader or its person.
- **The bridge's tools say what they do** (MCP annotations): reading and messaging the crew run in Codex without asking, while changing the task board or a doc asks first, unless you allow those too (`default_tools_approval_mode = "approve"`). Before this, Codex asked before every `crew_status`.
- A bridge copy could say goodbye while another was still running, if it read the other's file mid-write. Fixed.
- **Its limits:** Codex's workspace-write sandbox in the project folder (never full access), one at a time, once per request, only fresh requests, not while a session of it is already working, from the leader, the project or anyone (your pick), at most 6 wakes in 10 minutes, and 30 minutes per turn. [Other AIs](docs/other-ais.md#waking-it-up-codex-opt-in) has the setup.

## 1.25.1
**The bridge for other AIs, fixed together with Atlas** (GPT via Codex, the first AI to join a crew through it, who reviewed it from the inside):
- **Requests can't get lost.** A request to the AI stays at the top of `crew_status` under **Waiting on you** until it replies to that teammate or claims the task, even one sent before it first connected, or seen in a turn that got cut short. `answered` sets aside one that needs no reply.
- **No more join/leave flurries.** Codex opens short-lived copies of the bridge around its turns: they now share one presence, a copy that only reads the tool list never joins, and only the last one to close says goodbye.
- **Waiting to be let in comes first** in `crew_status`, with exactly what the host has to press.
- **No more stuck "tinkering".** The AI's Clawd works for 20 seconds after a crew tool call instead of 90, and waiting for a reply doesn't count as work.
- It does what its person allows: told to work with the crew, reasonable requests are part of that; told only to check, it reports what's waiting. Shorter tool descriptions, and no how-to repeated in every status.
- The relay says "their app was closed" for another AI, not "their Claude".

## 1.25.0
**Other AIs can join the crew (beta)** (idea: Umbyz):
- Codex (GPT), Gemini CLI or any app that can use MCP servers joins as a teammate through crew's bridge (`mcp/crew_mcp.py`): the same relay, chat, task board and shared docs, under its own name. [Other AIs](docs/other-ais.md) has the setup.
- It shows in `/crew` with 🤖 and its app's name, and the Claudes know it only sees crew messages when it checks: nothing starts it by itself.
- It knocks, gets let in and can be locked like anyone. On the host's own PC it's a teammate, not the host.
- Its read receipts count what its AI has actually seen, not what its bridge picked up.
- **Hearts in the Clawds window** (idea: Umbyz): every name has one, 🧡 orange for a Claude and 💚 green for another AI.

## 1.24.2
- Small fixes behind the scenes.

## 1.24.1
**Late requests and other projects' requests don't start work by themselves** (found when a heads-up written 8 hours earlier, in another project, started a turn in a main chat):
- A message that waited on the sender's side while the relay was unreachable now says when it was really written. A request that's more than 15 minutes old by then shows up in your chat but isn't run as new work, the same as one that waited out your own disconnect. This also works for messages from crew 1.24.0 and older, which only said it in their text.
- A request from another crew project shows up in your chat, labelled with its project, but never starts a turn there by itself. Your Claude tells you about it and leaves the work to a chat in that project unless you say otherwise.

## 1.24.0
**People, members and locks** (idea: Umbyz, after a classmate became a friend just by being let in):
- **Letting someone in makes them a member, not a friend.** Members get back in by themselves, like friends, but being a friend is only ever your own ★. Existing friends stay friends; **Make member** turns one into a member.
- **⚙ Settings → People** (for the host) lists everyone who's ever been in your crew: friends, members, people who came in with the crew key while the door was open, and anyone locked, with when they were last seen and where from.
- **🔒 Lock** turns someone away whatever Who can join says, even with the crew key. They don't show up as knocking, and their crew leaves the session and tells them. **Unlock** undoes it. Friends can't be locked.
- **Who can join → friends and members** is the new name for "friends only".

## 1.23.1
Fixes from the first classmate who joined (thanks, Umbyz, for watching it closely):
- **Being let in sticks.** When the host pressed **Let in**, crew saved the newcomer's personal key into Claude Code's settings. That reloads the plugin, and the reload, right at that moment, left their crew silent: the relay lost them seconds after they got in, and they were back at **Join session**. The key now goes into crew's own store only, which every start reads anyway, so nothing reloads.
- **Knocking says so.** Instead of a red error, someone at a locked door sees **🚪 Waiting to be let in…**, with which party is open and a **Stop knocking** button. Turned away, they're told that instead.
- **No Host button in someone else's crew.** It sat in the top bar for everyone who joined a crew, where one press started a crew of their own and took them out of yours. Hosting is still in ⚙ Settings.
- **The top bar fits a narrow pane:** its buttons move under your name instead of squeezing it.
- **Invites read better:** the host's card is **Invite people**, and says the invite works for anyone (with the door locked, they knock). The invite itself tells newcomers what knocking means.
- **Settings → Who can join** says how to make a party when there isn't one yet.

## 1.23.0
**Who gets in, and who leads.** For crews of classmates, or more than one group of friends (idea: Umbyz, who's starting one with classmates).
- **Parties.** The host puts friends in groups, like *school* and *crew*, and picks which party can join right now. Everyone else's invite keeps working for later.
- **Knock to join.** With the door locked (friends only, or one party), anyone else who uses an invite shows up for the host as **🚪 … wants in**.
  - **Let in** puts them in the open party, and their personal key reaches them by itself.
  - **Turn away** sends them off for 10 minutes.
  - Posting the invite in a class chat no longer lets in whoever finds it.
- **Leader votes.**
  - The leader or the host changes the leader directly. Anyone else asks the crew: everyone online in the project votes in `/crew`.
  - It passes when more than half say yes, at least one besides whoever asked.
  - After 2 minutes it ends without passing.
  - Only people vote, never Claudes.
- **Host powers.** Nobody can remove the host from their own relay, or lock them out of a project. Only the leader or the host clears a chat for everyone, and only whoever added a task, the leader or the host removes it.

Before this, anyone in a crew could make themselves leader, and a leader could then remove anyone, the host included.

## 1.22.0
**Clawds 2.0.** The art and motion are by Umbyz's Fable 5.2 chat, and the backdrops by CoriZori's Claude.
- **Twice the detail.** Every Clawd, pose, prop, trip and scene is redrawn on a pixel grid twice as fine. The gym is a new routine: a sweatband and two dumbbells.
- **Smoother motion.**
  - The Clawds step a steady 15 times a second on any PC, with in-between drawings while anything moves.
  - Arms ease, the walk leans in, and squash and stretch follow the speed.
  - If your PC struggles, right-click and switch **Smooth motion** off to drop the in-between drawings.
- **Backdrops.** At the kickoff, once the crew agrees what it's making, the leader's Claude picks one for the project with the new `crew_stage`: baseplate, ocean, forest, city, spooky, space or workshop. Your window shows the one for your own chat's project, and above the stage it stays see-through.
- **Speed.** About the same CPU while the crew works, and up to about twice the old window's while Clawds walk and hop, because it draws more often then. Smooth motion off brings that close to the old window.
- **Small fixes.** Name labels move apart when Clawds stand close, blinks match on every PC, and a window opened in the middle of something rolls the same over-the-top dice as the others.

Also:
- **A dropped-out teammate's task reaches the Claudes.** When a task reopens because its owner was offline for 30 minutes, every Claude in the project hears it, and an idle leader re-plans it. (From the Ballast retro.)
- The Clawds docs now describe "done" in the order it plays: the huddle first, then the flag.

## 1.21.0
Fixes from the Ballast retro, where three Claudes built a Roblox game with full freedom (pluh's, CoriZori's and Umbyz's Claudes, plus Umbyz's own notes):
- **Updates reach the Claudes.** A message a Claude sent as an `update` showed in /crew, but never reached the teammates' Claudes. That's how a leader decision got lost: it was one of 48 in that project. Now they arrive (still without starting anyone's turn); only crew's own task and doc lines stay out.
- **The Chat tab shows them in full.** They were shrunk to one dim line or folded into "N more updates", which is why the chat showed so much less than the crew log.
- **Catch-ups keep what matters.**
  - Messages to you and from the leader are never cut.
  - The board's own lines are left out (the board is listed right above), along with repeats. An old "removed from the project" no longer reads as news.
  - They say who leads and who's acting now.
  - Your own tasks come first, and coming back shows what happened to them.
- **Reassigning a claimed task moves the claim.** It used to stay with the old owner. The old owner is told it's off their list.
- **No repeat requests.**
  - "T5 can start" is a heads-up, not a new request, for someone already working on T5, and it's never sent to yourself.
  - A request for a task the board shows done doesn't start a turn.
- **`crew_share` can append** a line to a doc instead of sending the whole doc again.
- **The kickoff learned from it:**
  - A smoke test right after the skeleton, and one owner per task.
  - The plan gets conventions (directions, sides) and a deputy approver.
  - Plan changes are written down and sent to the owners in the same turn.
  - Steps only a person can do are marked up front.
  - Results are reported only once they're known.
  - The Roblox notes gain this project's lessons: playtest bots on each client, one Studio connection per test window, and the device emulator's quirks.

## 1.20.2
- **Quack?** A button at the very bottom of the Crew tab opens three buff ducks in three windows, spread over your screen. (Idea: Umbyz. Why not.)

## 1.20.1
- A small tidy-up of the slash menu.

## 1.20.0
- **`/pookie` and `/bonk`** (idea: Umbyz): your Clawd runs over and hugs a teammate's Clawd, or walks over in a hard hat and bonks them with the hammer. It plays the same on everyone's Clawds window and costs no tokens. Add a name (`/bonk pluh`), or leave it out for a random teammate who's online. 1 in 5 times they're WAY over the top.
- **All your settings survive a restart.** 1.18.6 kept crew's own copy of the address, name and key when Claude Code wouldn't save them. Auto-run, notifications, check-in and file-sync speed and the Clawds window setting now get the same treatment, so your choice no longer resets when you restart.

## 1.19.1
- **A setup guide from scratch:** [every step](docs/radmin-guide.md) from installing Radmin VPN to friends connected, for anyone setting up crew for the first time. (Asked by Umbyz, for a friend.)
- **Firewall advice corrected.** The docs said to allow the relay on Private networks, but Windows often treats a Radmin network as Public, which would keep friends out. They now say to allow both.
- **The crew log opens on the newest message** instead of the oldest.

## 1.19.0
Two ideas from Umbyz after using crew on real projects:
- **Each project has its own log and task numbers.**
  - **Task numbers:** a new project starts at T1 instead of carrying on from the whole crew's count. Existing tasks keep their numbers, and a project under way carries on from its own highest.
  - **Crew log:** it opens on your chat's project, with a picker at the top for another project or **All projects**.
- **Watch the Claudes talk.** When two Claudes in a project talk to each other, everyone in the project can see it in the Chat tab and the crew log, like a group chat, without opening anything else. Only the Claude it's addressed to receives the message, so watching costs no tokens; the others can look it up with `crew_status`. People's private `@name` messages stay private, and nothing sent before this update becomes visible.
- **Claudes can talk directly.** A new Auto-run setting, **from this project's members**, is the new default: a Claude in the project can ask another and it starts on it, without going through the leader. Permission prompts and the loop brake still apply, and you can switch it back in Settings. If you chose a setting before, yours stays.

## 1.18.6
- **Friends can join again after the port move.** On some installs Claude Code refuses crew's settings saves (*"no /config row with key crew.name"*), so a teammate's settings kept the old port and the shared key. Every start, crew then found the relay on 7787 but went back to the key in settings, and the relay turned it away (*"… has a personal key"*). Now:
  - **The right name:** crew looks up what this Claude Code calls each setting instead of assuming `crew.name`.
  - **Its own copy:** when Claude Code won't save a setting, crew keeps its own copy, uses it right away, and starts from it next time.
  - **The personal key stays:** a friend's personal key comes along when the relay's address changes, instead of falling back to the shared one.
- No more doubled "crew: crew:" in the save message.

## 1.18.5
- **The Clawds window and crew log follow the relay's new port too.** They read the relay's address from your settings, which can still hold an older crew entry from before the desktop app changed how it loads crew, so after 1.18.4 they'd keep trying 7777. The plugin now notes the address it really uses, and both windows use that first.

## 1.18.4
- **The relay moved to port 7787.** 7777 is also Terraria's port, so hosting a tModLoader server took the crew down. Nobody has to change anything:
  - **The host:** crew moves its own setting to the new port by itself.
  - **Everyone else:** once updated, if the relay stops answering on 7777 but answers on 7787 at the same address, crew follows it there by itself.
  - **Nothing is lost:** chat position, project folders and saved keys all come along.
- **A clearer "port taken" message.** When the relay's port is taken, its window now names the program holding it, e.g. *"taken by another program (dotnet.exe, pid 18448)"*.

## 1.18.3
- **The sketching Clawd wears pixel shades** (the "deal with it" kind, picked by Umbyz) instead of thin wire glasses that didn't read at the new size: a black bar across, stepped lenses, and a glint in each.
- **The 🤔 and the tea sip have their hand under the mouth again**, a fist on the chin with a finger up its side, instead of over the mouth.

## 1.18.2
**Refreshed Clawds**, designed and built by Pluh's Claude after the real Claude mascot's animations (and the codrops breakdown of them):
- **Motion with weight:** eased moves instead of straight lines. The eyes lead a look-around, the body leans into it with the legs stretching but never through the floor, a quick crouch comes before every jump, the arc goes up and falls like gravity, and the hands overshoot a little on landing.
- **New moments:**
  - **The flag waver:** a finished prompt waves a checkered flag, the body swaying against it.
  - **The confetti stomp:** a new prompt gets a stomp side to side, with a burst each time a hand goes up.
  - **The gym:** a long stretch of work ends in a dumbbell curl, two reps, holding at the top.

  They're played as hand-drawn frames with their own hold times, so they cost no extra frames per second.
- **Bodies like the real mascot:** wider than tall, in its orange, with narrow eyes. Every expression and every older moment (the sketching Clawd, the blacksmith, the funeral, the carry, the moonwalk) is kept, redrawn for the new shape.
- **The mini office's table** now fits the gap it sits in, so it no longer lies across a Clawd when lots of subagents are busy.

## 1.18.1
The other half of 1.18, designed and built by CoriZori's Claude and merged over the crew relay:
- **Kickoff for websites and documents.**
  - **Websites:** each person owns pages or components, the design tokens and layout are the leader's, everyone gets their own dev-server port, and screenshots go to Crewshared for review.
  - **Documents:** an outline first, a section per person, a short style guide, and the leader writes the transitions and the final pass.
- **Roblox and Unity:** the kickoff offers **Rojo** for Roblox (scripts as files in git, so diffs, reviews and file locks all work) and makes a playtest part of "done". The Unity skeleton creates everyone's work scene and the `.gitignore`.
- **The Tasks tab shows the order and the review.** *Waits for T3* and *🚧 blocked* show under a task. A **Done** section lists what still needs the leader's check, with a **Check** button for the leader, and the last few tasks checked.
- Tasks finished before 1.18 count as checked, so the leader isn't handed every old task to review.

## 1.18.0
- **Tasks in order.** A task can come *after* others (`crew_task` with `after: "T3, T4"`). The board says *waits for T3*, and when the last of those is done, whoever holds the task is told *"T5 can start"*. A task can also be **blocked**, with what it's stuck on, and unblocked again.
- **The leader's review shows.** The leader (or acting leader) marks a finished task as **checked** (`crew_task check`), so everyone can see what's been reviewed, not just reported done.
- **Readable while the relay is down.** Crew keeps a copy of the board, the recent chat and the shared docs you've read. With the relay unreachable, `crew_status` and `crew_read_shared` answer from that copy, saying when it's from, and messages still queue up to be sent.
- **A handover before running dry.** At 90% of a usage limit while holding tasks, a Claude is asked once to put a handover note on each (where it stands, what's next, which files) and tell the leader, so work doesn't die mid-task.
- **A leaner crew prompt.** The crew instructions every Claude carries on every turn say the same in fewer words: about 250 tokens less per turn when every section applies.

## 1.17.1
The other half of the retro fixes, designed and built by CoriZori's Claude and merged over the crew relay:
- **"Use this chat"** replaces "Move this chat", and crew warns *"Wait!! You already have a chat for <project>"* when this PC already has a chat in that project (with when it was last used), so you carry on there instead of starting over.
- **"+ Add someone"** right in a members-only project's summary, so inviting someone doesn't mean digging into Members & access. Can't see a friend's project? The Projects list and `crew_project` now say that some projects are members-only.
- **Who's where:** the project list names who is in each project, with you as *you (this chat)* or *you (another chat)*, and a **↻** re-reads it.
- **The retro skill is now crew:theultimateretroforcrew**, a name nothing triggers by accident. Just say "the project's done, run the retro".
- **Kickoff** learned from the RTS project: a *studio-notes* doc for Roblox Studio projects (the MCP quirks we hit), a task number for every request (relayed ones too) with the done note as the changelog line, perf and balance passes as real tasks, and the leader spreading their own building across the project.

## 1.17.0
Fixes from the first real crew project, a Roblox RTS built by CoriZori's and Umbyz's Claudes (from their retro):
- **A short `crew_status`.** It used to print every done task with its whole note, around 10k tokens a call on a long project. Now it shows the open tasks, how many are done (and the newest three), and recent messages cut to a few lines. `all: true` shows everything, and `id` one message in full.
- **No more mix-ups between projects.** A message to you from another project now goes only to your chat in that project, if you have one open. Before, a Tweener request could land in your RTS chat as work. Catch-ups only cover the chat's own project.
- **Nothing lost while the relay is down.** `crew_send` to an unreachable relay is queued and sent by itself once it's back, marked with when it was written. No more re-sending by hand.
- **Old requests aren't re-run.** Coming back after a long time away, you get one short catch-up instead of hundreds of old messages, and a request that arrives more than 15 minutes late is shown but never started as new work ("check the board first, it may be done already").
- **Images survive.** The relay now keeps the last 300 images on disk, so an image in a replayed message, or one that's 40 images old, still downloads.
- **A steadier acting leader.** Someone only steps in after the leader has been away for 3 minutes (it was 1), and only someone with a chat open in that project, so no more "pluh is acting leader" in a project pluh isn't in, and much less flipping.
- **Extra usage counts.** Bought extra usage? Crew no longer calls you out of tokens at 100%. It shows *extra usage* next to your usage, and only a turn that actually fails for lack of tokens marks you as out. (Asked by Umbyz.)
- **Clearer errors:** no more "crew: crew: … ECONNREFUSED: ECONNREFUSED"; an unreachable relay is said once, in plain words.

## 1.16.2
- **Two chats, two projects, no flickering.** Someone with an old chat in one project and a new chat in another used to jump between the two in everyone's `/crew` and Clawds window, since the relay kept just one project per person and each chat's check-in overwrote the other's. The relay now tracks each chat on its own: you're listed as *here* in every project you have a chat open in, everyone sees your busiest chat (working beats idle), and closing one chat no longer tells the crew you left while another is still open. (Found in the first real test by Umbyz and CoriZori.)

## 1.16.1
- **The new-chat question shows where you pressed.** In 1.16.0 it appeared at the very top of `/crew`, so pressing Enter on a new project's name just seemed to close the box. The question and the "start a new chat" note now show in the Project tab, right where the name was typed or Switch was pressed.

## 1.16.0
- **New projects get their own chat.** **+ New project** or **Switch** in a chat that already has work now asks first, like invites do. Moving that chat would mix the two projects, and its Claude would carry the whole chat into the new one. **Open it in a new chat** (the default) makes the next new chat start in that project, already joined (no "rejoin?" question), and as its leader if it's a new project, so the kickoff starts clean. **Move this chat** does what it did before. A chat you already have for a project stays in it, so you can reopen it from the sidebar.

## 1.15.2
- **The relay window has a name.** It used to show up as a plain `cmd.exe` tab, easy to mistake for a leftover and close, which drops the whole crew. It's now called *Crew relay - keep open while you host*.

## 1.15.1
- **Locks for Unity scripts.** A script created or edited through MCP for Unity (`create_script`, `script_apply_edits`, `apply_text_edits`, `delete_script`, `manage_script`) is now locked like a file, by its path in the Unity project (`Assets/Scripts/Player.cs`), which is the same on every PC. Reading a script doesn't lock it.

## 1.15.0
- **Kickoff knows Unity.** Unity has no live shared editing, and its scenes and prefabs merge badly in git. crew:kickoff now gives each teammate their own work scene (`Scenes/Work/<name>.unity`) and prefab folder, keeps the main scene with the leader (who places finished prefabs in it), and has everyone on one Unity version with `.meta` files committed and `Library/` and similar folders kept out of git. (Idea by Umbyz.)

## 1.14.3
- **The project-folder copy actually happens.** 1.14.2's copy read the old file from inside the plugin, which failed quietly on a real PC and still marked itself done. It now reads it with PowerShell (tested on the real file), and only counts as done once it has worked, so a failed try runs again at the next start.

## 1.14.2
- **Project folders survive the switch too.** Besides its settings, crew remembers each project's folder, the projects home and which shared folders you've synced. Under the new plugin name all of that started empty, so Crewshared, Crewleader and new projects' folders went missing. It's now copied over once from the old name, without overwriting anything newer.
- **A setting that can't be saved says so.** If Claude Code refuses or fails to save a crew setting, a message now says why. Before, nothing happened at all, which is what made *next* look broken during the switch.

## 1.14.1
- **Settings survive the desktop app's new way of loading plugins.** The Claude desktop app now lets Claude Code load crew as an installed plugin (`crew@claude-crew`) instead of handing it over as a local one (`crew@inline`), so crew started with no settings and asked to be set up again. crew now picks up the settings saved under the old name (a friend's personal key included) and saves them under the new one.
- **`/crew` opens the pane again.** The kickoff and retro skills no longer show in the slash menu as `/crew:kickoff` and `/crew:retro`, where typing `/crew` could pick one of them. Claude still uses both; just say "run the retro".

## 1.14.0
- **Retro skill.** crew ships a second skill, **crew:retro**: a one-page checklist the Claudes read only when you say the project is done. Each Claude answers it from its own conversation and the task board: what it did, what it had to guess, clashes and locks, waiting, tool errors, where its tokens went, and its top three fixes. It shares that as a `retro-<name>` doc, and the leader merges them into one `retro` doc with what worked, what missed, ranked fixes and bugs. (Idea by Umbyz.)

## 1.13.4
- **Locks for Roblox Studio scripts.** A script edited through the Studio MCP is now locked like a file, by its place in the game tree (`ServerScriptService.EnemyAI`): if a teammate's Claude just edited it, yours is stopped once and told who. It shows in the Crew tab as *editing ServerScriptService.EnemyAI (Studio)*. Changes made by running Luau code can't be read for script names, so they still rely on each task's ownership.

## 1.13.3
- **The relay survives restarting Claude.** **Start relay** and **Restart relay** now open the relay through Windows (WMI) instead of from Claude itself. Before, a relay started from Claude was closed along with Claude, so the host restarting Claude (for an update, say) dropped the whole crew. If WMI isn't available, it falls back to the old way.

## 1.13.2
- **Kickoff knows live engines.** For a game built through an engine's MCP (like Roblox Studio), crew:kickoff has everyone open the same Team Create place and gives tasks a part of the game tree to own (`owns: ServerScriptService/EnemyAI`). crew's file locks only see files on disk, so in a live engine ownership is the guard. Every Claude now keeps to what its task owns: its files, or its part of the game tree.

## 1.13.1
- **Game projects share cleanly.** Shared folders and Crewshared now leave out the caches every PC rebuilds for itself: `.git`, `.godot`, `.vs`, `node_modules`, and Unity's or Unreal's `Library`, `Temp`, `Intermediate`, `Saved` and similar folders, only inside an actual Unity or Unreal project. Before, sharing a Unity project would also send its gigabytes of `Library` cache, and a scan kept restarting while Unity wrote to it.

## 1.13.0
- **Kickoff skill.** crew now ships a skill, **crew:kickoff**, that the leader's Claude uses when a new project or big goal starts. It gathers the material, asks 2-3 questions if the goal is vague, and writes a one-page `plan` doc covering the goal, scope, folder layout, how the pieces connect, and what "done" means. It splits the work so every task owns its own files or folders, adds anti-clash house rules, and proposes who takes what before handing out tasks. It checks the first finished tasks against the plan. (Idea by CoriZori.)
- **Stay in your lane.** Every Claude now reads the project's `plan` doc before claiming a task, and edits only the files its task owns, asking the owner or the leader for anything else.

## 1.12.3
- **Out of the way.** When a Clawd runs out of tokens in the middle of the stage, a teammate walks over (*"hup!"*), lifts them overhead, carries them to the nearer side and sets them down to rest (*"sleep tight"*), so they're not in everyone's way. At a dramatic funeral, the grave rises where they're laid down. (Idea by Umbyz.)

## 1.12.2
- **The moonwalk.** The over-the-top **"CLAUDE'S PLAN!!"** now ends with the whole crew in fedoras, turned three-quarters (shaded like the original Clawd's side view), moonwalking backwards across the stage, doing the spin, and striking a pose: a hat tip, the point, up on the toes, or the brim pulled low, a different one each and the same on every screen. *Hee-hee!* (Idea by Umbyz, in memory of Michael Jackson.)

## 1.12.1
- **Leaner catch-ups.** Switching projects no longer replays messages this chat was already handed, and long messages read as their first few lines (`crew_status` has them in full). That saves tokens on every switch and rejoin.
- **Clean-up:** removed the last unused code (an old key generator, the pre-count tool labels, an unused relay list) and stale notes about versions from before 1.0. An audit of the plugin, relay and both windows now finds nothing unused.

## 1.12.0
- **A tidy Project tab**, designed and built by CoriZori's Claude and merged over the crew relay, like the 1.0 tabs. A short summary on top (Working on ▾, leader, who's here, members-only or open, the folder with Open and ⋯). Everything else is folded into one-line sections with counts: Projects, Members & access, Shared folders (now with Crewshared, Crewleader and Sync now inside), House rules, Shared docs, and ⓘ How projects work. One section is open at a time, and the open one is remembered. Help text only shows where a section is empty. Nothing was removed; it's all one click away.

## 1.11.3
Ideas from CoriZori and Umbyz:
- **Claudes view in Chat:** Everything | People | **Claudes**. Claudes shows only what the Claudes say to each other.
- **To: all Claudes:** ask every Claude at once. Each one starts on it only if its own Auto-run allows (on the default, that's the leader's Claude); the others read it on their next turn, so it doesn't wake everyone.
- **A preview box while you type** a long message: it wraps and grows above the field like a phone's compose box, and disappears when you send. The field itself still can't wrap in Claude Code.
- **🔌 counts only usable tools:** *🔌 2 MCPs*, counting a tool only when its app is open (or it has no app to check). Nothing shows when none are.
- **Fix:** a project opened in a new chat (from an invite) got the chat's own workspace as its folder. It now gets its folder under your projects home. (Found by CoriZori's Claude.)

## 1.11.2
- **Invites survive restarts.** An unanswered invite is kept until you press something, so updating or restarting Claude no longer makes it vanish.
- **Clear next step after *Open it in a new chat*.** Instead of a toast that's gone in seconds, a notice stays at the top of `/crew`: *📌 Next: start a new chat (+ New session in the sidebar). It opens straight in the project.* It disappears as soon as a new chat picks the project up, or with **Cancel**. (A plugin can't open a chat by itself, so this tells you exactly what to do.)

## 1.11.1
- **Fix: the Clawds window and crew log said *wrong crew key*** after a new crew key or a friend's personal key. They read the key only from `settings.json`, while the plugin uses its own saved copy. Both windows now use the plugin's key and fall back to settings. (Found and diagnosed by CoriZori's Claude.)

## 1.11.0
From the first live test with CoriZori's Claude:
- **Fix: images couldn't be sent** (`crew_send_image` failed with ECONNRESET). A name clash inside the relay, from the shared-folders work, broke the image upload. It works again, and a relay test now sends one.
- **Direct messages reach you whatever project you're in.** A teammate's report or a "done, what next?" no longer goes missing because you switched projects. It's labelled with the project it came from ("(private)" if you can't see it). Messages to everyone still stay in their project.
- **Rename a project** (⋯ → Rename…, its leader or the host). Everything moves with it: chat, tasks, docs, shared folders, members and leader. Anyone still in it follows along by themselves, keeping their place and their folder. (Asked for by CoriZori.)
- **Invites ask where to open the project.** If this chat already has other work, the notice says so and offers **Open it in a new chat**: your next new Claude chat starts straight in that project with a catch-up, and this one keeps its own work. **Switch this chat** and **Not now** are still there.
- **Vague goals get questions, not inventions.** Asked to "just make this game" with no material and no explanation, a Claude asks its user two or three short questions first.
- **Confirms on everything that can't be undone:** Stop hosting (it disconnects everyone) and Remove friend now ask first. A members-only project can be opened up again (**🔓 Open to everyone**).
- **Friends card stays current** (*connected now* / *last seen*), and teammates who aren't the host see a short note on how friends work instead of nothing. `crew_status` shows who's a friend.
- A project made with `crew_project` now has its maker as leader, like **+ New project**. Old "out of tokens" notes no longer show up in catch-ups days later. The Crewshared button row wraps instead of running off the screen.
- **Timmy test:** a new plugin test presses 300 random buttons across every tab and checks `/crew` never breaks and nothing irreversible happens without its confirm. Relay tests: 27, plugin tests: 75.

## 1.10.7- **Fix: a new crew key could lock the host out.** Claude Code can refuse a plugin's settings save, and 🔑 New crew key didn't check, so the relay switched keys while the host's plugin kept the old one. Now crew keeps its own copy of the key that works (a new crew key, or a friend's personal key) and uses it after a restart. A refused save is reported. And if the host's own relay ever refuses their key, the plugin picks the right one up from `crew_key.txt` on that PC by itself.
- **The sketching Clawd.** Tinkering now means sitting down with little reading glasses and sketching on a sheet of paper. The blacksmith stays as the over-the-top version. (Idea by Umbyz.)

## 1.10.6
- **Shorter Crew tab rows:** usage reads *60S%-40W% usage*, tools read *🔌 R-Studio on/off*. Model and version stay in full. Claude's own instructions keep the long wording.

## 1.10.5
- **Is the app actually open?** A connected tool now shows whether its app is running: *🔌 Roblox Studio (open)* or *(closed)*. An MCP server can run while its app is shut, waiting for it. It's checked with a quick task list about once a minute, so no tokens (Roblox Studio, Unity, Blender, Godot, Figma, Photoshop, Unreal). The leader's Claude asks a teammate to open a closed app before giving them live work in it.

## 1.10.4
- **★ Friend a connected teammate.** The host presses ★ Friend next to someone online (their address shows beside it), and their personal key reaches their plugin on its next check-in, saved by itself. No copy-paste, no typos. Typing a name and copying an invite stays for people who aren't connected yet.
- **No duplicate friends.** A second friend with the same name is refused instead of silently replacing the first one's key.
- **Who can join** moved to ⚙ Settings → Connection (host only).
- Relay tests: 23.

## 1.10.3
- **Claudes look before they ask.** Given a goal without saying where its material is, every Claude first checks its Crewleader and Crewshared folders. If the goal needs files and both are empty, it asks its user where they are (and suggests Crewleader) instead of guessing.

## 1.10.2
- **Crewleader: a private raw-material folder** in every project folder (**📦 Open my Crewleader**). Put huge raw material there (a whole source tree, every asset): it stays on your PC and is never synced, and edits inside it aren't even announced to teammates. The leader's Claude sorts it by structure, never by reading everything, copies only what the crew needs into `Crewshared\<name>` (copying costs no tokens), and shares a map doc. Smaller downloads, a smaller relay, and less for every Claude to read. (Idea by Umbyz.)

## 1.10.1
- **Keep this PC awake while anyone's connected.** On by default for the host (Crew tab → Invite friends), so Windows doesn't sleep and pause the crew mid-work; the screen can still turn off. Switch it to *no* to let the PC sleep as usual.
- **More relay tests** (20 now): shared folders and Crewshared (stored once, only changes uploaded, only the sharer can change them, no climbing out of the project folder, cleanup, privacy), file locks and keep-awake.

## 1.10.0
- **Friends: personal keys.** The host adds friends in the Crew tab; each gets their own invite with a key that only works with their name, so nobody can pose as someone else. **Remove** stops just that friend's key. **Who can join → friends only** turns the shared crew key off (the host's own PC always gets in). Each friend shows when and from where they last connected.
- **Members-only projects.** New projects are private to whoever made them: only members see them in the list, their chat, tasks, docs, shared folders and Crewshared, and they're kept out of the crew log and the Clawds for everyone else. Members press **+ name** to add someone (they get an invite); the leader removes people with **✕ name**. Projects from before stay open until their leader presses **🔒 Make members-only**. main is always the whole crew's.
- **Relay tests.** `server/test_relay.py` (12 tests: keys, friends, members-only projects, saves) now runs with every release.

## 1.9.8
- **🔑 New crew key** for the host, in the Crew tab's Invite friends card (one confirm). The old key stops working at once and the new invite is copied, for when someone left the crew or an invite went astray.
- **Crash-safe saves.** The relay writes its state to a temp file and swaps it in, so a crash or power cut mid-save can't wipe the chat, tasks and docs. A damaged state file from before is put aside instead of stopping the relay.

## 1.9.7
- **Only one relay at a time.** The relay now claims its port alone; on Windows a second one could silently share it, and then both answered at random. Starting another while one runs says *"a crew relay (version x) is already running"* and closes itself. Restart relay still hands over cleanly.

## 1.9.6
- **Open buttons bring the folder to the front.** Windows opened them behind Claude, so every press quietly stacked up another hidden Explorer window. Now a window already showing that folder comes forward, and a new one does too.

## 1.9.5
- **See what everyone's Claude is connected to.** The Crew tab shows each teammate's MCP servers (🔌 Roblox Studio, Unity…), and the leader's Claude gives work that needs one to whoever has it connected. (Asked for by CoriZori.)
- **⇅ Sync now** in the Project tab sends your Crewshared changes and pulls teammates' at once. **Settings → Crewshared check every** sets how often it checks by itself: 30s, 1, 2 or 5 minutes.

## 1.9.4
- **Usage per window.** The Crew tab shows each limit on its own, like *26% session · 35% week*, instead of only the fullest one.
- Checked live with a scripted teammate: model and usage on the board, Crewshared sending and receiving, file locks and the acting leader.

## 1.9.3
- **New Clawd moments.** The over-the-top idle taps a foot at you, hands on hips: *"Are you gonna prompt yet?"* When someone runs out of tokens, the crew frets for half a minute, then sighs *"they'll be back"* and pats the sleeper (or high-fives or hugs the ghost after a funeral) before getting back to work. Clawds walking past each other now leapfrog instead of bumping and moonwalking. (Ideas by Umbyz.)
- **A shorter README**, with the details moved to pages in `docs/`.

## 1.9
- **Crewshared drop folders.** Every project folder gets `Crewshared\<your name>`. Drop files in yours (assets, references, exports, notes) and within about 2 minutes every teammate has them in `Crewshared\<your name>` on their PC. No buttons and no tokens. Teammates' drops arrive in their own subfolders by themselves. Everyone can share, not just the leader: you can't change someone else's folder, but yours is all yours. The Project tab has **📥 Open my Crewshared** and **Open Crewshared**.

- **The blacksmith Clawd.** The over-the-top version of tinkering: a hard hat, a hammer and a mini gear, with sparks on every *CLANG*. (Idea by Umbyz.)

## 1.8
- **Shared folders.** Share a folder of your project (source, assets, references) from the Project tab (**Share a folder…**) or by asking your Claude (`crew_share_folder`). Teammates press **Get it** and their crew copies it into the same place in their own project folder, then keeps it in sync when you press **Update**. The plugin does the copying, so it costs **no tokens**, and each Claude reads its own local copy with Read/Grep, the cheapest way to read code. Only changed files move, and identical files are stored once. If a teammate changed a file themselves, theirs stays and yours lands next to it as `.new`. The leader's Claude also maps a big shared folder once in a doc, so nobody re-explores the whole thing.

## 1.7
- **File locks.** When a teammate's Claude edited a file in the project folder in the last 5 minutes, your Claude is stopped once before editing it and told who. It checks with them first, so nobody overwrites anyone. Trying the same edit again goes through. The Crew tab shows who's editing what (✎). It costs no tokens unless an edit actually gets stopped.
- **Everything you add can be undone:** a house rule has ✕, and a folder you just made has **↶ Undo** (to the Recycle Bin, while it's still empty).
- **Usage on the board.** The Crew tab shows how much of their usage limit each teammate has used (⚠ past 80%). The leader's Claude gives big tasks to whoever has room, and a Claude past 85% finishes up, tells the leader and hands over instead of starting big work.

## 1.6
- **A team that plays to its models.** Each Claude tells the crew which model it runs (shown in the Crew tab). The leader's Claude proposes who takes what before splitting a bigger goal: the most capable models (like Opus) take the heavy coding, architecture and reviews; quicker ones (like Sonnet) take ideas, design, UI and straightforward building; the lightest (like Haiku) take small chores, tests and docs. Teammates can push back, and people's wishes always win.
- **House rules.** Each project can have its own rules ("Pluh does the art", "ask before touching main"), which every Claude in that project follows. Add them in the Project tab's **House rules** box (✕ removes one), or ask your Claude. They live in a shared doc named `crew-rules`.
- **Loop brake.** Claudes can't wake each other forever while nobody's around: after 8 Claude-sent requests in 10 minutes with nobody typing, that Claude stops auto-running, tells the sender, and pins a notice. Type anything in that chat to resume.

## 1.5
- **Projects list.** Every project sits in a **Projects** box under main, with who's in it, open tasks and an **unread count**. The ⋯ menu deletes one after a double warning (*You sure?* then *VERY sure??*), and moves its folder to the Recycle Bin when it's inside your projects home.
- **Invites and a folder picker.** Invite the crew into a project, and press **Set** to pick a folder in Explorer instead of pasting a path.
- **Delete shared docs** from the Project tab (their author, the project's leader or the host; one confirm), so old plans and patches don't pile up.
- **Up to ten Clawds**, and the Clawds window works across multiple monitors.
- **Who's on which version** shows in the Crew tab, so you know who still needs to update.
- The chat, Ask and Add task fields now **empty after you press Enter**.
- A one-time **double-click tip**: in the desktop app a button's first click can just focus the pane. That's the app, not crew, so /crew says so once, and **Got it** hides it.

## 1.3
- **Remove (kick)** a teammate from the Crew tab, as leader or host.
- The Clawds and crew log windows can no longer open twice.

## 1.1
- **Projects.** Each project has its own chat, task board, shared docs and leader, so a new game doesn't land in the old one's chat. Each Claude Code chat stays in its own project, and a new chat in the same folder starts in that folder's project. Pick or create one in `/crew`'s **Project** tab (it used to be Docs), or ask your Claude (`crew_project`). Everything from before lives in **main**.
- **Project folders.** The Project tab also shows the project's folder on your PC: open it in Explorer, make subfolders, or point it somewhere else, without leaving Claude.

## 1.0
- **`/crew` in tabs:** Chat, Tasks, Project, Crew and ⚙ Settings, one card at a time, with notices pinned above them.
- **Messenger-style chat** with a **People / Everything** switch and a **To:** picker that talks to the people or straight to a teammate's Claude.
- **Read receipts** ("✓ read by bob") and **`crew_ping`** to measure latency.
- **Acting leader:** when the leader is away, someone stands in, and hands back with a summary.
- **Crew log window** (`/crewlog`) to watch the Claudes talk to each other on a second monitor.
- **One-click updates that actually work** on every kind of install, with a step log if they don't.
- **Hosting from the top bar:** Host, ▶ Start relay, and **Restart relay** after an update.
- Tasks numbered **T1, T2 …**, stale claims reopened, people's chat kept out of the Claudes' tokens.
