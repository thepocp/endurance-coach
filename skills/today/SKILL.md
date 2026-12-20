---
name: today
description: Daily check before training. Adjusts today's session to readiness. Use when the athlete asks what to do today.
---

# Today

1. Call `summary` and `forecast`. Find today's session in `planned` and in
   `plan/<week>.json`.
2. Read `rpe` and `feel` of the last sessions in `recent`: the athlete rates
   them on the watch after each workout. A poor feel, or a high RPE on an easy
   session, is already a flag in `readiness`. Ask only about what these leave
   out and the athlete has not said: sleep, soreness, illness, pain, stress.
3. Decide:
   - `green` and feeling fine: do the session as planned.
   - `yellow`, or green with a complaint: keep the duration, drop the intensity
     to easy, or shorten.
   - `red`, illness or pain: rest or 20 to 40 minutes very easy. Never an
     intensity session.
   - `unknown`: say the overnight data is missing and ask to sync the watch.
     Without it, decide on the athlete's own report and stay conservative.
4. If the session changes, save the changed week with `save_plan`, then
   `push_preview` and `push_apply`. Do not move a missed hard session next to
   another hard day.
5. Tell the athlete what to do today in two or three lines, with targets, and
   why.
6. Append one line to `journal/<week>.md`.
