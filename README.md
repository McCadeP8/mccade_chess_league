# ♞ McCade's Chess League

**10,000 players. One board. Local club to World Champion.**

A single-player chess career game that runs in your browser. Start as an unknown at a local club, earn your rating against a living league of 10,000 players, make your title norms, and qualify for the World Championship the way real players do.

> **Road to GM:** Local → NM → IM → GM → Candidates → World Champion

**Play it:** https://mccadep8.github.io/mccade_chess_league/. Every push to `main` publishes a new version.

## Status

Playable from the first club night to the World Championship. ✅ in the code. The [build plan](#build-plan) records how each part works and why.

| Feature | Status |
| --- | --- |
| 10,000 players with ratings, titles and styles | ✅ |
| Opening book from real tournament games | ✅ |
| Stockfish-based bots that play to their rating | ✅ |
| Single games with clocks and blitz, rapid and classical ratings | ✅ |
| Simulated results and Swiss pairings | ✅ |
| Move list, signals and opening bag | ✅ |
| Game review | ✅ |
| Playable tournaments | ✅ |
| Career mode, skills and training | ✅ |
| Titles and norms | ✅ |
| Majors and the World Championship cycle | ✅ |
| Olympiad, retirement and new generations | ✅ |
| Opening book browser | ✅ |
| Profile with statistics, records and badges | ✅ |
| Phone and tablet layout | ✅ |
| A coach and a guide in career mode | ✅ |

## Getting started

You need [Node.js](https://nodejs.org).

```sh
npm install
npm run dev
```

Then open http://localhost:5180.

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the game |
| `npm test` | Run the tests |
| `npm run typecheck` | Check types |
| `npm run build` | Build for release |
| `npm run bot-match -- 1600 1200` | Play bots of two ratings against each other to check their strength |
| `npm run insight-match -- 1800 99 2800 100` | Play a simulated 1800 with every skill at 99 against 2800s for 100 seconds, to check what thinking is worth |
| `npm run career-sim -- 4 10` | Play 4 careers of 10 years from each starting strength, to check the pace of the climb |
| `npm run league-sim` | Run the league for years without you, to check ratings, ages and champions |

## The players

The league has 10,000 fictional players from 26 countries, rated 800 to 2800. They come from a fixed seed, so everyone keeps the same name, title and style. The top of the list mirrors the real chess world: the same number of players above each mark from 2300 up, and as many active grandmasters and international masters as FIDE lists. Below that, the league is a cross-section.

| Classical rating | Players |
| --- | --- |
| 2700+ | 31 |
| 2600–2699 | 117 |
| 2500–2599 | 439 |
| 2400–2499 | 1,118 |
| 2300–2399 | 2,425 |
| 2000–2299 | 2,000 |
| 1600–1999 | 1,500 |
| 1200–1599 | 1,500 |
| 800–1199 | 870 |

There are 1,325 GMs and 2,460 IMs. Titles are for life, so some GMs are rated below 2500, as in real life.

Each player has separate blitz, rapid and classical ratings, their own taste in openings, a thinking speed, and one of six styles: Attacker, Tactician, Positional, Solid, Grinder or Trickster.

### Skills and overall

Every player's page will show an **overall (OVR)** and eight skills, each from 1 to 99. Each skill changes how that player plays:

| Skill | Effect in a game |
| --- | --- |
| Openings | How many moves of theory they know |
| Calculation | How far ahead they see |
| Tactics | How rarely they overlook a move |
| Positional | How accurately they judge a position |
| Endgame | Accuracy once few pieces remain |
| Time management | How well they use the clock and handle time trouble |
| Composure | Play under pressure, in must-win games and after a loss |
| Stamina | Play late in long games and long events |

**Rating comes first.** OVR is a direct conversion of classical rating, from 40 at 800 to 99 at 2800. Skills are spread around it, so two 2500s can have very different strengths while remaining equally strong overall. Your own skills work differently: you [build them](#building-your-skills), and your OVR is their average. After any change to skills, `bot-match` should confirm that bots still score what their ratings predict.

## The engine

[Stockfish](https://stockfishchess.org) runs in the background, in its own browser worker, so the board stays smooth and nothing is sent to a server.

Bots do not just play Stockfish's best move. Stockfish evaluates the candidates, then the bot chooses like a person of its rating: it sees only so far ahead, misjudges some positions, misses some moves and leans toward its style. An 800 hangs pieces; a 2800 rarely slips.

**Only your own games use the engine.** A 206-player World Cup has far too many games to play out, so games between other players are simulated from their ratings:

1. Work out White's expected score from the Elo difference, with White worth 30 points.
2. Find the draw chance: higher for strong, evenly matched players, lower in faster games.
3. Split what is left into wins and losses.

The numbers are fitted to about 149,000 real rated games. This keeps results true to the ratings while allowing upsets.

## The opening book

The book is built from about 150,000 real tournament games from Lichess broadcasts, counted by position and by the level of the player. It recognizes transpositions, and Stockfish carries the main lines on to move 20. Each bot has its own taste in openings, knows as much theory as its rating suggests, and strong opponents prepare for openings where you have struggled.

The book browser, on the main menu, lets you step through lines, see who plays them, check your own results, and build your repertoire.

## Thinking brings knowledge

You do not need to be a World Champion to become one here. You choose every move, and the longer you think, the more your character sees. There is nothing to buy and no hint button. Time passes, and the position slowly opens up.

### The move list

A scrollable panel on the right shows every legal move in chess notation. As you think, moves get crossed out:

1. **Almost at once:** obvious blunders are crossed out and locked, so you cannot hang your queen by accident.
2. **After a few minutes:** bad moves go, one at a time.
3. **After a long think:** reasonable but second-rate moves go, and a short list of good ones is left.
4. **Only with a maxed-out skill:** the list comes down to the single best move.

**What matters is how bad a move looks, not only how bad it is.** Two moves can lose a rook, and one is plain to see while the other looks like a great idea until move 6. The first is gone in seconds. The second stays on your list for a long time, and if it is beyond your skill it never gets crossed out at all. A short list can still hold a trap.

Apart from locked blunders, you can still play a crossed-out move.

**Good moves turn green.** The best two or three moves slowly turn green, as if you had looked down those lines and liked what you saw. Only good moves do, so if there is just one, only one turns green. A safe, simple move turns green soon. A sharp line takes much longer: one that looks bad at first, gives up material, or leaves you a single way through. Some are too deep for you and never turn green until your skills improve. A green move can still be crossed out later, once you find something better.

### Signals

Some things jump out while you think:

| Signal | What you see |
| --- | --- |
| **Only move** | The panel and clock throb: just one move holds the position. It does not say which |
| **Mate on the board** | A pop-up: "Mate in 4". A red one warns when it is against you |
| **Tactic** | The piece that starts it glows |
| **Danger** | One of your pieces pulses because it is about to be lost |
| **Plan** | A small card with the idea behind the pawn structure, after a long think |

**Signals are always true, and silence is not a promise.** If nothing has appeared, there may be nothing there, or you may not have seen it yet.

### The clock buttons

Below the move list are four buttons that move your clock forward: **+30 seconds, +2 minutes, +5 minutes and +15 minutes**. They skip the waiting, not the thinking: whatever you would have seen in that time appears. Thinking in real time works exactly the same way.

**You can waste time.** A jump always runs in full. If the tactic lit up after 40 seconds and you jumped 15 minutes, the other 14 are gone.

In faster games the buttons are smaller and everything appears sooner to match, so blitz still feels like blitz.

### Your opening bag

Openings are things you collect and keep:

- **Every book move you play goes in your bag, for good.** The next time you reach the position, arrows show all of them right away, whatever your rating.
- **There is always one book move more.** An orange arrow means "this is a new book move", one you have never played: another choice in positions you know, and the next step where your line ends. Play it and it is yours. Beyond that you are on your own, so your book grows a move at a time.
- **Study carries lines further.** Each career game and study day adds a few moves past the ones you played, more with a higher Openings skill, up to your rating's depth: about 5 moves at 800, 8 at 1600, 11 at 2000 and all 20 at 2500.
- **You never make the same opening mistake twice.** Play a wrong move and the correct one is saved to your bag. Its arrow is waiting the next time you reach that position, whatever your rating.

The main move has a bold arrow and sidelines have thinner ones. When the arrows stop, you are on your own.

## Building your skills

Your eight skills decide how fast knowledge appears and how far it goes:

| Skill | What it does at the board |
| --- | --- |
| Openings | New openings fill in faster |
| Calculation | Deeper mistakes get crossed out, and longer mates are found |
| Tactics | Tactic and danger signals appear sooner |
| Positional | Second-rate quiet moves go sooner, and plans appear |
| Endgame | Replaces the others when few pieces remain, if it is higher |
| Time management | You keep seeing clearly in time trouble |
| Composure | The only-move signal appears sooner |
| Stamina | You stay sharp late in long events |

**Thinking pays twice.** It helps in this game, and it builds your character for the next one. Everything you see teaches you a little, and you learn the most by finding it first: play the winning tactic before the piece glows and you earn much more.

**Training on your own missed positions is the main way to improve.** Mistakes from your games become puzzles between events. Miss knight forks and you will train knight forks, raising your Tactics.

Other ways to improve:

| Way | Raises |
| --- | --- |
| Finding moves before they are shown | The skill involved |
| Thinking deeply during games | Calculation, Positional |
| Studying opening lines | Openings, and the lines in your bag |
| Reviewing a game with your opponent | Positional, Calculation |
| Guess the move in famous games | Positional, Calculation |
| Playing out endgames against the engine | Endgame |
| Hiring a coach with prize money | Faster gains in a skill you choose |
| Playing games to the end, best without a blunder, and must-win games | Composure |
| Playing games to the end without time trouble | Time management |
| Clock drills: your missed positions, 20 seconds each | Time management, Composure |
| Finishing events, and exercise | Stamina |

Days between events are limited, so you choose between training, studying, scouting your next opponent and resting.

Your profile shows two numbers: your **career rating**, and your **solo strength**, estimated from moves you played before anything useful had appeared. The goal is to watch both climb.

**Balance goal:** with maxed-out skills and good use of the clock, a player who is about **1800 on Chess.com** should play at world champion level: at least an even match for a 2800. That is roughly 1600 on this league's FIDE-style scale. Weaker players can still go far, but winning the title should take real improvement at the board. The timings are tuned until that is true.

## Tournaments

### Major events

| Event | Players | Format | Tie for first |
| --- | --- | --- | --- |
| **Tata Steel Masters** | 14 | Single round robin, 13 rounds | 3+2 blitz playoff, then sudden death |
| **Tata Steel Challengers** | 14 | Single round robin, 13 rounds | Direct encounter, Sonneborn-Berger, most games with Black, lots |
| **Norway Chess** | 6 | Blitz section, then classical double round robin, 10 rounds | 3+2 blitz playoff |
| **Grand Swiss** | 116 | Swiss, 11 rounds | Average opponent rating (lowest cut), Buchholz (lowest cut), direct encounter, lots |
| **World Cup** | 206 | Knockout, 8 rounds | Rapid, then blitz, then armageddon in each match |
| **Candidates** | 8 | Double round robin, 14 rounds | Rapid playoff, then blitz |
| **World Championship** | 2 | 14-game match, first to 7½ | Rapid, then blitz, then sudden death |
| **World Rapid Championship** | 230 | Swiss, 13 rounds | 3+2 blitz playoff, then armageddon |
| **World Blitz Championship** | 230 | Swiss, 19 rounds, then a top-4 knockout | Tiebreaks decide the top 4; armageddon settles a tied match |
| **Speed Chess Championship** | 16 | Knockout of timed matches | Four 1+1 games, then armageddon |

**Tata Steel.** Win the Challengers and you are invited to next year's Masters.

**Norway Chess.** The blitz section comes first, and its standings decide who chooses their starting number for the classical event. (The real event has used this format, but the 2026 regulations have no blitz section.) Every drawn classical game goes straight to armageddon, where Black wins if the game is drawn:

| Result | Points |
| --- | --- |
| Classical win | 3 |
| Classical draw, armageddon win | 1½ |
| Classical draw, armageddon loss | 1 |
| Classical loss | 0 |

**World Cup.** The top 50 seeds skip round one. The other 156 play down to 78, leaving 128 for a clean bracket. Each match is two classical games, then pairs of games at 15+10, 10+10, 5+3 and 3+2, then armageddon. The losing semifinalists play for third.

**Candidates.** Two tied players play two 15+10 games; three to six play a 15+10 round robin, and seven or eight play one at 10+5. Anyone still tied plays 3+2 blitz the same way, then sudden-death 3+2 games and armageddon. The winner challenges the champion.

**World Championship.** If it is 7–7: four games at 15+10, two at 10+5, two at 3+2, then single 3+2 games until someone wins. Draw offers are not allowed before Black's 40th move.

**World Rapid and Blitz.** Both are held in the last week of December, one after the other. Anyone rated 2550 or higher in any of the three ratings can enter, along with national champions and a few wild cards. In the blitz, the top four after 19 rounds play semifinals and a final, each over four 3+2 games. Win classical, rapid and blitz to hold the **triple crown**.

**Speed Chess Championship.** Chess.com's event works like no other. Each match is a race against a match clock, with three segments of back-to-back games:

| Segment | Round of 16 and quarterfinals | Semifinals, third place and final |
| --- | --- | --- |
| 5+1 games | 75 minutes | 90 minutes |
| 3+1 games | 50 minutes | 60 minutes |
| 1+1 games | 25 minutes | 30 minutes |

You play as many games as fit, alternating colors, and every win is worth one point. A game that has started when the segment ends still counts. If you are behind, you need to play fast; if you are ahead, you can use up the clock. A tied match goes to four 1+1 games, then armageddon.

### Time controls

Events use their real time controls:

| Event | Time control |
| --- | --- |
| World Championship, Candidates, Tata Steel | 120 minutes for 40 moves, then 30 minutes, with 30 seconds a move **only from move 41** |
| Norway Chess | 120 minutes for the game, with 10 seconds a move only from move 41 |
| Grand Swiss | 100 minutes for 40 moves, 50 minutes for the next 20, then 15 minutes, with 30 seconds a move from move 1 |
| World Cup, national championship, national and international opens | 90 minutes for 40 moves, then 30 minutes, with 30 seconds a move from move 1 |
| State championship, norm invitationals | 90 minutes, with 30 seconds a move |
| Local open | 60 minutes, with 30 seconds a move |
| World Rapid | 15+10 |
| World Blitz, Norway Chess blitz | 3+2 |
| Club night | 15+10 |

The opens and national championship follow recent US events. The state, local, invitational and club settings are choices for this game.

**No bonus before move 40 changes everything.** In the biggest events, a 25-minute think is gone for good. Think too long too early and you will be playing moves 30 to 40 with seconds left and nothing coming back, just like the real players. Reach move 40 and 30 minutes arrive.

**Armageddon with bidding.** In the World Cup, Candidates, and World Rapid and Blitz, White gets 4 minutes and both sides get 2 seconds a move. Each player secretly bids how little time they would accept to play Black, up to 4 minutes. The lower bid gets Black, and a draw wins for Black. Speed Chess works the same way with 5 minutes and no bonus time. Norway Chess does not bid: White has 10 minutes and Black 7.

**The Olympiad** comes every second year. The best players from each country form a team of four, plus a reserve, for 11 rounds. See [Step 9](#step-9-the-olympiad-and-your-legacy).

### Events on the way up

| Event | Format | Typical field | Norms |
| --- | --- | --- | --- |
| Club night | 4-round Swiss, rapid | 800–1600 | No |
| Local open | 5-round Swiss, 3 sections | 1000–2000 | No |
| State championship | 7-round Swiss, 2 sections | 1200–2300 | No |
| National open | 9-round Swiss, 4 sections | 1400–2600 | Top section |
| International open | 9-round Swiss | 2000–2700 | Yes |
| Norm invitational | 10-player round robin, 9 rounds | 2200–2600 | Yes |
| National championship | 12-player round robin, 11 rounds | Best in your country | Yes |

**Sections** give you something to win at every level, as in real opens. Each has its own standings and prizes:

| Event | Sections |
| --- | --- |
| Local open | Open, Under 1800, Under 1400 |
| State championship | Championship, Under 1600 |
| National open | Open, Under 2200, Under 2000, Under 1800 |

You can play in the section for your rating or move up one. Moving up means tougher games and more rating to gain, but less chance of a prize.

One tournament system should run them all. An event is a **format** (Swiss, round robin, knockout or match), a **field**, a **time control**, a **scoring rule** and an ordered list of **tiebreaks**. The majors are then settings, not separate code.

## Titles and norms

| Title | Rating needed | Norms |
| --- | --- | --- |
| **National Master (NM)** | 2200 | None |
| **International Master (IM)** | 2400 | IM norms covering at least 27 games |
| **Grandmaster (GM)** | 2500 | GM norms covering at least 27 games |

NM is a national title, so this uses the US Chess mark of 2200. Titles use your classical rating, you only need to reach the mark once, and titles are for life.

### What makes a norm

A norm is one outstanding tournament. The game will follow the [FIDE title regulations](https://handbook.fide.com/chapter/B012024) (2024 edition):

| Requirement | IM norm | GM norm |
| --- | --- | --- |
| Performance rating | 2450 | 2600 |
| Average opponent rating | 2230 | 2380 |
| Lowest-rated opponent counts as at least | 2050 | 2200 |
| Titled opponents | ⅓, at least 3, are IMs or GMs | ⅓, at least 3, are GMs |

Both also require:

- At least 9 classical games, and a score of at least 35%.
- At least half of your opponents hold a title of FM or higher.
- Opponents from at least two countries besides yours, with no more than ⅗ from your own and no more than ⅔ from any one country. National championships and some large international Swisses are exempt.
- At least one norm from a qualifying event, such as a large Swiss (40+ players averaging 2000+), a national championship final or a World Championship qualifier.

For double round robins, half of your opponents need the IM or GM title instead of a third. Three 9-game norms are the usual route to 27 games.

For a 9-round event, that means:

| Score | Average opponents for an IM norm | Average opponents for a GM norm |
| --- | --- | --- |
| 7 / 9 | 2230 | 2380 |
| 6½ / 9 | 2284 | 2434 |
| 6 / 9 | 2325 | 2475 |
| 5½ / 9 | 2370 | 2520 |

During an event, a **norm tracker** will show what you need: *"GM norm: 1½ from your last 2 games."*

## Career mode

**True strength, always.** Every opponent plays at their listed rating. There are no difficulty settings or handicaps. You close the gap with your skills and your clock.

**You play every game.** Your own games are never simulated or skipped.

**Your skills can be upgraded** as your career goes on, mainly by training on positions you missed. See [Building your skills](#building-your-skills).

**You grow older.** Careers start at 16 unless you choose another age from 12 to 40. Age never weakens your moves, but from 40 you recover energy more slowly. You choose when to retire.

**Your coach looks in between games.** At most one short message for each game you finish, and never over a board or a review. First come the lessons, once each: how the circle of playing and training works, puzzles, energy, rating, the three skills puzzles do not reach, money, solo strength, and titles. After that it speaks up when there is a reason, such as low energy, time trouble, wasted thinking, blunders, many puzzles due or a run of losses, and then not about the same thing for eight games. You can turn it off in the message or in the guide. The **Guide** page explains everything with your own numbers: what each skill gives you now and a few levels up, what grows it, and what energy, money and solo strength mean. Home and training suggest what to do with today. The rules are in `src/career/coaching.ts`, worked out from the same numbers the game uses.

**You will not be alone.** A rival your own age joins your club on day one and climbs alongside you.

### Placement games

A new career starts with five placement games at 15+10, with no help from the move list, signals or arrows, to find your real level:

1. The first opponent is rated about 1200.
2. Win and the next one is stronger; lose and the next one is weaker. The steps shrink each game: 400, 200, 100, then 50 points.
3. Your results against those five opponents set your starting rating, from 800 to 2200, and your first solo strength.

Your skills start low whatever your rating, and mistakes from these games become your first training puzzles. Placement cannot award a title, so even a 2200 start has to earn NM in a tournament.

### The climb

| Stage | Rating guide | Goal |
| --- | --- | --- |
| 1. Local | Under 1600 | Win a club night, then a section prize at the local open |
| 2. State | 1600–2000 | Contend for the state championship |
| 3. National | 2000–2200 | Become a **National Master** |
| 4. International | 2200–2400 | Make your norms and become an **IM** |
| 5. Road to GM | 2400–2500 | Make your norms and become a **GM** |
| 6. Elite | 2500–2700 | Reach Tata Steel, the Grand Swiss and the World Cup |
| 7. Contender | 2700+ | Play Norway Chess, Speed Chess and the Candidates |
| 8. The match | – | Beat the champion over 14 games |
| 9. Legacy | – | Defend your title, win the triple crown and chase the records |

Stages are a guide, not a lock. You enter open events by rating and elite events by invitation or qualification, so a lower-rated player who catches fire can still qualify.

### The World Championship cycle

Each cycle takes two years. Tata Steel, Norway Chess, World Rapid and Blitz and the Speed Chess Championship are held every year. Speed Chess starts in mid-December and finishes live in February.

| | Jan | Feb | Mar–Apr | May–Jun | Sep | Nov–Dec | Late Dec |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Year 1** | Tata Steel | Speed Chess finals | – | Norway Chess | Grand Swiss | World Cup | World Rapid and Blitz |
| **Year 2** | Tata Steel | Speed Chess finals | **Candidates** | Norway Chess | Olympiad | **World Championship** | World Rapid and Blitz |

Eight players reach the Candidates, following the 2026 cycle:

| Route | Places |
| --- | --- |
| World Cup | Top 3 |
| Grand Swiss | Top 2 |
| Circuit (best results across the season) | 2: one from each of the previous two seasons |
| Rating | 1: highest average rating |

If someone qualifies twice, or the champion takes a place, it goes to the next eligible player. In a new career, the top-rated player starts as champion.

### A living league

- Other players' ratings rise and fall, and they earn titles and qualify alongside you.
- Ratings use K-factors like FIDE's, with a faster climb for your character.
- Young players improve, veterans fade and retire, and newcomers replace them, keeping the league at 10,000.
- You will build rivalries, head-to-head records and a trophy case.
- When you retire, you can start again in the same world, with your old character still playing in it.

## Answered questions

- **Who explains the structure?** Stockfish gives scores, not reasons, so the plans for common pawn structures are written by hand in `src/career/plans.ts`. No strong player has checked them yet.
- **Which famous games?** Guess-the-move training uses elite games from Lichess broadcasts, which may be shared under CC BY-SA 4.0. `src/cli/buildFamous.ts` builds the set.

## On a phone

The game fits phones and tablets, upright or on their side. On a small screen the board, both clocks, the move list and the moves played share one screen with nothing to scroll, and everything else is in a sheet behind ☰. A dragged piece is lifted above your finger, and the square under it is outlined. In longer games a move in the list takes two taps, so a slip does not cost you the game. The screen stays awake during a game, and if you leave the browser on a phone the clocks wait for you. Career pages get a bar along the bottom. In your phone's browser, "Add to Home Screen" gives it an icon and the full screen.

The layout is chosen in `src/ui/phone.tsx` and styled in `src/ui/phone.css`.

## Quick game reviews

Every quick game gets the same review as a career game: a grade for every move, accuracy, key moments and your clock. It opens from the result, or from the list of games in My Profile. The clock times and finished reviews of the latest 12 games are kept; an older one is worked out again when you open it. Reviews have their own copy of Stockfish, so a rematch never waits for one.

## Fast games with insight

In blitz and fast rapid the list of moves is there at once and keeps its order, moves that lose at least three pawns are crossed out early, and what was found while you waited is revealed smoothly instead of all at once. With the move list on, a bot takes at least 0.45 seconds over a move until its clock is under 20 seconds.

## Profile and statistics

My Profile on the main menu covers quick games and each career. The same numbers are under Stats inside a career.

- **Results**: score, form, streaks, records, and results by colour, speed, strength, length, opening, title, style and country.
- **Quality**: accuracy, blunders, the best-move rate, each part of the game, comebacks and games that slipped away. These come from the look back after a game, which every finished game gets. Accuracy is the plain average of Lichess's published per-move formula, so it is not the same number Lichess shows.
- **Moves and clock**: where your moves land, which pieces work and give mate, castling, long thinks and time trouble.
- **Career**: events, prize money, each season, training and skill points.
- **Badges**: 25 of them, counted from every game.

A short summary is kept with every game, also after its full review is dropped. The clock, your rating at the time and move quality are counted from when this was added; results, openings and moves go back to your first game. Quick games are kept up to the latest 2,000.

## Build plan

This is the working spec for whoever builds the next part. The sections above say what the game should be; this one says how to build it. Numbers marked *tune* are starting points to adjust after playing.

### Ground rules

- Build one step at a time, in order. Each ends with something playable.
- Rules go in plain TypeScript with no UI, next to their tests. Screens only draw them.
- Reuse what exists: `Session` plays a game, `simulateGame` decides games between other players, `pairRound` pairs a Swiss, `bookMoves` reads the opening book.
- Use the seeded random generator for anything in a career, so a bug can be replayed.
- Bots must play exactly as they do now. Check with `npm run bot-match` after touching `src/bots`.
- Older saves must keep loading. New saved fields are optional or come with a version upgrade.
- A step is done when its checks pass, `npm test` and `npm run typecheck` pass, and it has been played in the browser.

### Step 1: Thinking prototype

**Goal:** find out whether spending time and watching the position open up is fun, before building on it.

Add the move list, signals, clock buttons and a first opening bag to the existing game screen, behind an "Insight" switch on the setup screen. These games are casual for now. The player picks a test skill, 20, 60 or 99, used for all skills.

**Thinking time** is the clock time spent on the current move, whether it passed in real time or by button. Everything below depends only on that number, the position, the skill and a seed, so leaving and coming back shows the same things. Save the thinking time with the game.

**Scaling:** timings are written for a 110-minute budget and multiplied by `budget / 110`.

```text
budget = minutes given for your first 40 moves + 40 × increment / 60

90+30 = 110     World Championship = 120     15+10 = 22     3+2 = 4.3
```

**Analysing the position:** search all legal moves to about depth 12, then the best six to about depth 16. Do this ahead of time: once the bot has chosen its move, use its pretend thinking time to analyse the position you are about to get. For each move, record its *loss* (centipawns worse than the best move), its score at every depth, and the reply that punishes it.

**Telling obvious blunders from tempting ones.** Stockfish's final score cannot do this: both kinds just say "loses a rook". Use how the move looks instead (all numbers *tune*):

*Obvious* moves are found without the engine's score. The move loses at least 150 centipawns, and either:

- it puts a piece where simple captures win at least 2 points of material, counting every exchange on that square and anything the move itself captured, or
- it allows mate in one.

The move itself must cause the loss. If your knight was already attacked, moves that ignore it are not obvious blunders. Locking them would give away the threat in the first 3 seconds.

*Every other bad move* (loses at least 150) gets a **trick score**, which says how hard it is to see through:

```text
trick = the shallowest depth from which the move keeps showing at least half its loss
        + 2 if the punishing reply is quiet (no capture or check)
        + 2 if the move looks attractive (it captures something or gives check)
```

A tempting blunder looks fine in a shallow search and collapses in a deeper one, so it scores high.

**When a move is crossed out:**

| Move | Base time |
| --- | --- |
| Obvious blunder | 3 seconds, and locked |
| Loses 150 or more | `1.3 ^ (trick − 2)` minutes: 1 at trick 2, 3 at 6, 8 at 10, 23 at 14 |
| Loses 75–149 | 7 minutes |
| Loses 30–74 | 14 minutes |
| Loses under 30 | 22 minutes |

```text
time  = base × pace(skill) × random 0.75 to 1.25
pace  = 1.2 at skill 0, 1 at 20, 0.45 at 60, 0.2 at 75, 0.11 at 85, 0.09 at 99, straight lines between
reach = 4 + 14 × skill / 99
```

- A bad move with a trick score above your reach is never crossed out. It stays among your good-looking moves as a trap.
- The list never gets shorter than `1 + (99 − skill) / 20` moves, rounded up. That leaves 5 at skill 20, 3 at 60 and 1 at 99. Traps can be among them, except at 99, where the last move is always the best one.
- Never cross out the best move. Moves equal to the best also stay until the final cut.
- **Good sacrifices need cover.** If the best move looks like an obvious blunder, being the only one left standing would give it away. Hold back the crossing out of similar-looking blunders until the tactic signal is due.
- The 3 seconds for obvious blunders is real and does not scale. Locked moves cannot be played or premoved, but never lock every move.
- **Turning green:** the best three moves at most, none more than 60 centipawns behind the best. `time = 8 minutes × 1.28 ^ sharpness × pace × random 0.75 to 1.25`, with the colour starting to show at 35% of that. Sharpness adds up:
  - up to 4 for how deep a search must go before the move looks good and stays good
  - 3 if it looks like it hangs something
  - 3 if only one move holds at your next turn, and 2 more at the turn after. A forced move or a plain recapture does not count.
- Calm moves use the higher of Calculation and Positional. From sharpness 3 up it is Calculation, and a line deeper than your reach never turns green.
- **Combinations are quicker.** Once the tactic or mate signal is showing, the best move is fully green at 1.3 times the signal's time, however sharp the line is. When you play it, the next move of the combination is green within a second at any skill: you worked it out before you started.
- Moves played after a green tint has appeared do not count towards solo strength.
- Crossed-out moves fade and sink to the bottom. The rest stay in alphabetical order, so the order gives nothing away.

**Checking it against real people:** take positions from the real games used for the opening book and see which blunders players actually made. Players rated 1400 to 1800 should almost never play a move marked obvious, and most of the blunders they do play should have a high trick score. If not, adjust the rules. If they still fall short, consider [Maia](https://maiachess.com), a chess model trained to predict human moves at each rating.

**When a signal appears:**

| Signal | Condition | Base time |
| --- | --- | --- |
| Danger | The opponent threatens to win at least 2 points of material | 1 minute |
| Mate | A forced mate within the skill's reach, for either side | 1 minute |
| Only move | The best move is at least 150 centipawns better than the next, and is not just a recapture | 2 minutes |
| Tactic | The best line wins at least 2 points of material once captures finish, and is not just a recapture | 4 minutes |

Use the same skill and random factors, and multiply by 0.6 if the signal shows at depth 4 or less, or 1.5 at depth 14 or more. Anything deeper than your reach does not appear at all. Check every signal against the deeper search first. Plan cards come in Step 5.

**Clock buttons:** +30 seconds, +2, +5 and +15 minutes at a 110-minute budget, scaled and rounded to friendly numbers (15+10 gives about +5 seconds, +25 seconds, +1 and +3 minutes). Play the jump as a quick animation of a second or two, with moves being crossed out in order. A jump never stops early, even when a signal appears. The summary after the game shows how long you kept thinking after the last useful thing appeared. Disable a button if it would leave under 10 seconds, and all of them until each side has moved once.

**Opening bag, first version:**

- When you play a book move, save that position and move. Next time, show it as an arrow at once.
- Show every move in the bag, and one book move that is not in it (`arrowsAt`). `theory(rating)` and `familiar(rating)`, in `repertoire.ts`, only limit what is added without being played.
- A wrong move is one that is not in the book and loses at least 50 centipawns, in the first 20 moves. Save the book's most played move at your level that is also sound, or the engine's best move if the book has none.
- Another good book move is not a mistake. Add it to the bag as a second choice.
- If a wrong move has just been saved, say so after the game, not during it.

**Where it goes:**

- `src/insight/insight.ts` and tests: turns an analysis, skill, seed and thinking time into crossed-out moves and signals. No UI and no engine calls.
- `src/insight/bag.ts` and tests: the opening bag.
- `src/ui/ThinkPanel.tsx`: the move list, signals and clock buttons.
- `Session`: a method to move the player's clock forward, only on their turn. Subtracting from `atTurnStart` should be enough, since `clock()`, `play()` and `stop()` all use it. It also needs to report thinking time and refuse locked moves.
- `Engine.analyse`: also keep each whole line, not just its first move.
- `Board`: arrows, a glow and a pulse for pieces. Respect the system setting for reduced motion.
- `store.ts`: the switch, thinking time and the bag, all optional fields.

**Watch for:** the bot and the analysis share one engine, so neither may delay the other for long. Ignore results that arrive after the position changed. If the analysis is late, show nothing rather than guess.

**Done when** tests show the best move is never crossed out, more time never brings back a move, obvious blunders are locked, a hanging queen goes at once while a well-known trap (such as taking the queen in Légal's Mate) outlasts it, ignoring an existing threat is not marked obvious, a sound sacrifice does not stand out early, a jump uses its full time, the same position and time always give the same result, a known mate, tactic and only move each raise their signal, a quiet position raises none, and an opening mistake shows the right arrow the next time.

**Measuring strength:** `npm run insight-match` plays a simulated player against rated bots. It chooses moves like a bot of a given strength, but only from the moves still on its list, follows its arrows, reacts to signals, and thinks longer in difficult positions. Use the World Championship time control (bots can treat it as 120 minutes with no increment until Step 3) and enough games to be within about 5%.

| Simulated player | Skills | Plays like | Games |
| --- | --- | --- | --- |
| 1600 (about 1800 on Chess.com) | 60 | about 1870 | 17 |
| | 75 | about 2360 | 9 |
| | 85 | about 2580 | 12 |
| | 92 | about 2710 | 12 |
| | 99 | about 2850: 57% against 2800s, target 50–60% | 34 |
| 1200 | 99 | about 2800 | 12 |

The 99 row is good to about 40 points, the others to about 100. If 1600 scores too much, make the green moves slower first, then the crossing out. A real person uses the clock and the colours differently, so treat this as an estimate and check it against real play.

### Step 2: A small career

**Goal:** the whole loop in miniature, before building anything big. Placement, a club night, training, a local open, more training. If this is not fun, fix it here.

**Build only what the loop needs:**

- Placement games and a starting rating, as described in Step 4.
- One career save with autosave after every move. Use the storage planned in Step 4 from the start, so it can grow.
- Two events: club night and the local open with its sections. Swiss only, using `swiss.ts`, with the simple time controls that exist now.
- A home screen with three choices: play the next event, train, or review a game.
- One kind of training: puzzles from your own games.
- The skill points and puzzle rules from Step 5, replacing the test skill. Coaches, money, energy and the calendar come later.

**Game review** is where you learn the most, so it gets a proper screen, opened after every career game:

| Part | What it shows |
| --- | --- |
| Beside the board | An evaluation bar, a graph of the whole game, what was played against the best move, and a grade for every move of both sides |
| Overview | Accuracy and the number of moves of each grade, for both players |
| Key moments | The moves worth going back to, each once, with everything there is to say about it and the better move to find for yourself |
| Your clock | Time spent on each move, marking where thinking paid off and where it was wasted |
| Takeaways | Openings and corrections added to your bag, and puzzles saved |

**Grades** (`src/insight/grade.ts`) go by how much of your expected result, 0 to 100, a move gives away: excellent under 2, good under 5, inaccuracy under 10, mistake under 20, then blunder. Brilliant is the best move when it gives up material; great is the only good move; a miss hands back what the other side had just given you. The scan behind them (`scan.ts`) takes about 130 ms a position and runs behind everything else the engine is asked.

**Key moments** (`src/career/moments.ts`) are of five kinds:

| Kind | Meaning |
| --- | --- |
| Turning point | One of the moves, three at most, that cost you the most |
| Fell for a trap | Your move looked good at first glance, and loses to a reply that is hard to see |
| Missed signal | There was a tactic, a mate, a threat or an only move, and playing something else cost you |
| Good find | You played the right move before any signal pointed to it |
| Trap avoided | A tempting move that loses was still on your list, and you left it alone |

You can step through the game with everything visible that was hidden during play, and try other moves against the engine. Reasons come only from the engine's line, as in Step 1. Run the analysis in the background and show parts as they are ready.

**Your first rival** also arrives here: a player from your country, within 50 points and two years of age, who joins your club on day one. They enter many of the same events. Each month their rating moves about a third of the way toward yours, plus some luck, up to 2750. They always play at their listed rating, so the games are real.

**Bots offer draws.** Today only you can. In career games, a bot may offer when at least 30 moves have been played, its last six evaluations were all within 25 centipawns of level, and it would accept a draw itself (`acceptsDraw`). It offers at most once every ten moves, less often against lower-rated players, and never when it needs a win. You can accept, or decline by moving. This must not change which moves bots play.

**Done when** you can go from placement through a club night, a training session and a local open without leaving the career, reviews appear within 30 seconds of a game ending, and closing the browser at any point loses at most one move. Then stop and play it: this step decides whether the timings and skill points need changing.

### Step 3: Tournaments

**Goal:** enter any event from the menu and play it from first round to trophy.

**An event is settings, not code** (`src/tournament/`):

| Field | Meaning |
| --- | --- |
| Format | Swiss, round robin, double round robin, knockout, match or timed match |
| Rounds | Swiss only; the others follow from the field |
| Sections | Separate standings and prizes by rating, for opens |
| Field | How many players, and how they are chosen |
| Time control | See below |
| Scoring | 1–½–0, or Norway Chess 3–1½–1–0 |
| Tiebreaks | An ordered list |
| Playoff | None, or a ladder of faster games |
| Titles | Whether norms are possible |

**Other boards can be watched** during your game (`src/tournament/watch.ts`). Their results are decided when the round is paired, so the moves are made to lead there: real openings, then sensible moves while the losing side drifts. They move on as your game does, have an engine of their own, and never show a result early.

**Every round works the same way:** make the pairings, simulate the other games, show them finishing while you play yours, record the results, update the standings. Your game always goes through `Session`. Save after every move and every round.

**Formats:**

- *Swiss:* already running from Step 2 on `swiss.ts`, which avoids rematches and balances colors. Move those two events onto the shared settings, and make tiebreaks one of them; the Grand Swiss uses average opponent rating first.
- *Round robin:* standard Berger tables. A double round robin repeats them with colors reversed.
- *Knockout:* for 206 players, seeds 1–50 get a bye and 51 plays 206, 52 plays 205, down to 128 against 129. The winner takes the better seed's place, then 1 plays 128, 2 plays 127 and so on.
- *Match:* the first player past half the points wins. Both the World Championship and each knockout pairing use it.

**Tiebreaks to write:** direct encounter, Sonneborn-Berger, Buchholz, Buchholz cut 1, average opponent rating cut 1, number of wins, most games with Black, and drawing lots.

**Time controls** need to grow beyond minutes and increment. Store a list of periods, each with a number of moves, the minutes added when it starts, and the increment while it lasts:

```text
World Championship   40 moves: 120 min, +0     then rest of game: +30 min, +30 s
Norway Chess         40 moves: 120 min, +0     then rest of game: +0 min, +10 s
Grand Swiss          40 moves: 100 min, +30 s  then 20 moves: +50 min, +30 s  then rest: +15 min, +30 s
World Cup            40 moves: 90 min, +30 s   then rest of game: +30 min, +30 s
15+10                rest of game: 15 min, +10 s
```

- Each side counts its own moves. A period's minutes are added as soon as the move that completes the previous one is played.
- Armageddon adds an optional starting time for each side.
- `Session` adds the time, shows moves left to the next period beside the clock, and saves which period each side is in.
- Bots must plan for move 40: spread their time over the moves left in the period and never run out before it ends. For today's simple time controls, they must behave exactly as they do now.
- An event can also set the first move at which draws may be offered: 40 for the World Championship, 30 for Norway Chess.

**Playoffs:** a list of stages, such as two games at 15+10, then two at 3+2, then armageddon. If you are in one, you play it. Playoff games count for rapid or blitz ratings, not classical.

**Armageddon bidding:** you type your bid, the opponent's bid is random between 60% and 85% of White's time (*tune*), and both are revealed together. Equal bids draw lots for color, except in Speed Chess, where both bid again.

**Timed matches (Speed Chess):**

- The match clock counts down by the time used on both chess clocks, not by real time. Bots often move faster on screen than on their clock, so real time would give you extra games.
- A new game starts if any time is left in the segment. Once started, it is played to the end and counts.
- Colors alternate through the whole match, and the higher seed starts with White.
- Clock buttons use up the match clock as well as yours.
- You cannot abandon the match, but you can resign single games. Leaving the app pauses everything.
- When simulating a match, play about one 5+1 game per 8 minutes, one 3+1 per 5½ and one 1+1 per 2¾ (*tune*).
- Games are online and do not change your official ratings. Opponents play at their blitz rating.

**Screens:** event list, event page (standings, pairings, and a crosstable or bracket), round intro with your opponent's profile, and a final page with prizes and rating change.

**Done when** time is added correctly at moves 40 and 60, 200 bot games at the World Championship time control finish without a bot losing on time before move 40, the simulator can finish every event in this README 1,000 times without an error, no Swiss has a rematch, a 14-player round robin has 13 rounds with everyone meeting once, 206 players leave one winner after 8 rounds, tiebreaks match hand-worked examples, and one small event of each format has been played in the browser, including leaving and coming back mid-round.

### Step 4: Career core

**Goal:** grow the small career into full seasons, with a calendar, money, energy and every event below the majors.

**Starting:** choose a name, country and age, then play the five placement games. Your rating is the one that best explains the results, adding one pretend draw against the average opponent so five wins or five losses still give a sensible number. Limit it to 800–2200. The champion is the top-rated player.

**The save** holds the date, the seed, your profile, skills, money, energy, every player's changes from the starting pool, events entered, results and training puzzles. Never change the output of `createPool`. Use IndexedDB with a version number, three career slots, and export and import as a file. The existing single-game mode stays, with its own ratings.

**The calendar** runs in weeks, starting in January 2027. Each week you enter an event or have it free. Dates for the majors follow the [cycle](#the-world-championship-cycle).

| Event | Weeks it takes | Training days left |
| --- | --- | --- |
| None | – | 6 |
| Club night | 1 | 5 |
| Local open, state championship | 1 | 4 |
| 9- to 11-round events, Norway Chess, Olympiad | 2 | 2 |
| Tata Steel, Candidates, World Championship | 3 | 3 |
| World Rapid and Blitz | 1 | 0 |
| Speed Chess match | Fits in a free week | One day less |
| World Cup | 4, fewer if you are knocked out | 4 |

In long events the training days are rest days between rounds. You can use them to scout, rest or train.

**Money and entry** (*tune*). You start with $500, and club nights are free so you can never get stuck.

| Event | Who can enter | Entry | First prize |
| --- | --- | --- | --- |
| Club night | Anyone | Free | $50 |
| Local open | Anyone | $40 | $400, or $200 in a lower section |
| State championship | Players from your country | $60 | $1,000, or $300 in the lower section |
| National open | Anyone; Open section 2000+ | $120 | $4,000, or $1,500 in a lower section |
| International open | 2000+ | $250 | $10,000 |
| IM norm invitational | 2200+ | $400 | $1,500 |
| GM norm invitational | 2350+ | $500 | $2,500 |
| National championship | By qualification | Free | $15,000 |

Small countries may not have enough players for a national field. Fill the remaining places with the closest-rated players from anywhere.

**Energy** runs from 0 to 100. A classical game costs 6, a rapid one 4 and a blitz one 1.5, reduced by Stamina. A training day costs 3, exercise 5, and scouting nothing. A rest day restores 20, or 14 from age 40, and every new week 12, or 8. That comes to about one rest day a week for someone who plays and trains all the time. Below 10 you are too tired to train. Low energy never touches your moves; knowledge just appears more slowly, in a straight line up to 50% at zero. (*tune*)

**Career ratings:** career games always include the move list, signals and arrows, and they count. K is 40 until you reach 2400, then 20 for good. This climbs faster than FIDE's rules, which drop to 20 after 30 games for adults and to 10 at 2400. Other players use FIDE's. An event uses the ratings from its start and applies the changes at the end.

**Career length** (*tune*): about 35 classical games a season, and 4 to 6 seasons to the title match. The calendar suggests around five classical events a year and leaves room for training; you can enter more. As a check, scoring 72% against equal opponents gains about 9 points a game at K = 40, so 1200 to 2400 takes about 136 games. At K = 20, 2400 to 2700 takes about 68 more. That is just under six seasons from 1200, and fewer from a higher start.

**Do not tune these numbers yet.** They depend on how much strength the move list adds, which is not known until Step 1 has been measured.

**Game length:** real time controls are the default. When starting a career you can choose Quick instead, which cuts every classical period and increment, and every Speed Chess segment, to a quarter. Rapid and blitz games stay as they are, and the timings scale to match.

**Screens:** career home (date, next event, rating, goals), calendar, world rankings and your profile.

**Done when** a season can be played from placement to December, closing the browser at any point loses at most one move, and an exported career imports identically.

### Step 5: Skills and training

**Goal:** complete the loop started in Step 2, with every training activity, coaches and plan cards.

**Skill points:** every skill starts at 20 and tops out at 99. Going from level `n` to the next costs `5 + n² / 150` points, so the first levels come quickly: 8 points at level 20, 69 at level 98. (*tune*)

| Earned by | Points |
| --- | --- |
| Solving a puzzle from your own games | 3 in the skill it tests |
| Playing the right move before its signal appears | 5 in that signal's skill |
| Seeing a signal appear | 1 in that signal's skill |
| A long think: over 5% of your budget on one move | 1 each in Calculation and Positional |
| A full game (20 of your own moves) without time trouble | 5 Time management, 3 in rapid, 2 in blitz |
| A full game | 2 Composure, 1 in blitz |
| A full game without a blunder of 250 centipawns | 3 more Composure, 2 in rapid, 1 in blitz |
| Winning or holding a must-win or must-draw game | 10 Composure |
| Finishing an event | 1 Stamina a round from 3 rounds, 15 from 9 |

Points from signals and long thinks are limited to 30 a game, so stalling is never worth it.

**A training day** is one of these:

| Activity | What you do | Result |
| --- | --- | --- |
| Your missed positions | 10 puzzles | Up to 30 points across the skills they test |
| Clock drill | Up to 10 missed positions, 20 seconds each. It does not change when they return as puzzles | 15 split between Time management and Composure |
| Opening study | Learn 4 more half-moves of a line, then recall them | 10 Openings, and the line goes in your bag |
| Endgame practice | Play one out against the engine | 15 Endgame |
| Famous game | Guess a master's moves | 15 split between Positional and Calculation |
| Review with opponent | After an event only | 15 split between Positional and Calculation |
| Exercise | – | 15 Stamina |
| Scout | See your next opponent's likely openings | Mark lines to prepare |
| Rest | – | 20 energy |

A coach costs $200 a day and doubles one activity's points.

**Making puzzles:** after each game, analyse your moves. Any move at least 150 centipawns worse than the best one becomes a puzzle, and so does any tactic you missed after its piece glowed. Label it Endgame if six or fewer pieces remain besides kings and pawns, Tactics if the best line wins material or mates, Calculation if only one move works, and Positional otherwise. A solved puzzle returns after 3 days, then 10, then 30.

**Replace the test skill** with the real ones, using the Step 1 formulas:

| What appears | Skill used |
| --- | --- |
| Crossing out moves that lose 150 or more, mate signals | Calculation |
| Crossing out moves that lose less than 150, plan cards | Positional |
| Tactic and danger signals | Tactics |
| Only-move signal | Composure |
| Everything, in an endgame | Endgame, if it is higher |

- The shortest list uses the higher of Calculation and Positional, so the single best move needs one of them at 99.
- *Openings:* a new opening enters your bag with its first few moves, and each game or study day adds more, up to your rating's limit. A higher skill adds more each time: `2 + 6 × skill / 99` half-moves.
- *Time management:* with under 10% of your starting time left, everything appears at half speed. This shrinks to nothing at 99.
- *Stamina* shrinks the energy cost of each round, by half at 99.

**Plan cards** are written by hand. Start with the ten most common pawn structures, each with a plan for both sides. They appear after about 10 minutes of thinking, scaled like everything else. If the structure is not covered, show nothing.

**Solo strength:** estimated from your average centipawn loss on moves played outside the opening bag and before any signal or helpful cross-out appeared. Obvious blunders being locked makes it slightly generous, so calibrate it by measuring bots of known ratings with the same blunders locked.

**Balance tools:** rerun `npm run insight-match` from Step 1 with the real skills. `npm run career-sim` plays whole careers with a simulated player. Targets: skills at 20 add 100 to 300 points of strength, maxed-out skills meet the Step 1 targets, and a dedicated player needs 4 to 6 seasons to reach the title match. If skills at 20 add too much, make fewer blunders count as obvious.

**Done when** both tools hit their targets and a missed tactic from a real game comes back as a puzzle that raises Tactics.

### Step 6: Titles and norms

**Goal:** NM, IM and GM earned by the [real rules](#what-makes-a-norm).

- Write the norm check as one function: event, your games and your country in; a pass or the list of failed requirements out.
- The rating table for the performance calculation is in [FIDE's regulations](https://handbook.fide.com/chapter/B012024), section 1.4.9. Copy the whole table into the code rather than using a formula.
- Handle the details: unrated games do not count, one low-rated opponent is raised to the floor, a bye is not a game, and events over 13 rounds count as 13 games. The World Cup needs only 8 games, which count as 9.
- NM is awarded the moment your classical rating reaches 2200. IM and GM are awarded once both the norms and the rating are done, in either order.
- Norm invitationals must make a norm possible. The IM version needs at least 3 IMs or GMs and an opponent average of 2230 or more; the GM version needs at least 3 GMs and 2380 or more. Both need half the opponents titled (FM or higher), and at least three countries.
- The norm tracker works out the points you still need by trying each possible finish.
- Earning a title gets a proper ceremony and a new badge by your name.

**Done when** tests cover every requirement passing and failing on its own, plus the four scores in the 9-round table above.

### Step 7: The majors and the World Championship

**Goal:** the full road to the crown. Fields are chosen in this order, skipping anyone already in, and invitations can be declined.

| Event | Field |
| --- | --- |
| Tata Steel Masters (14) | Last year's Challengers winner, the World Champion, then the top 20 at random until full |
| Tata Steel Challengers (14) | Winners of international opens in the past year (up to 4), then players rated 2550–2680 |
| Norway Chess (6) | The World Champion, this year's Tata Steel Masters winner, then by rating |
| Grand Swiss (116) | Top 100 by rating, then up to 10 winners of international opens and national championships, then random players rated 2500+ |
| World Cup (206) | National champions, the top 100 by rating, then by rating until full |
| Candidates (8) | See [the cycle](#the-world-championship-cycle) |
| World Championship (2) | The champion and the Candidates winner |
| World Rapid, World Blitz (230 each) | You, if eligible; last year's medalists; national champions; then random players with any rating of 2550+, favoring higher ratings; up to 40 wild cards if places remain |
| Speed Chess (16) | Last year's finalists, the top players by blitz rating up to 8 in total, then 8 from an online qualifier |

The World Champion does not play in the World Cup or Grand Swiss. If you become champion, you defend the title in the next cycle.

**National championship:** a 12-player round robin every August, for last year's champion, the state champion, and the country's top-rated players. It is norm-eligible and exempt from the foreign opponent rule.

**The online qualifier** is an 11-round 3+1 Swiss in early December, open to anyone with a title. The top eight reach the Speed Chess Championship, so a strong blitz player can get in at any classical rating.

**Rapid and blitz champions** are crowned separately from the classical champion, and hold their titles until the next December. Seed and pair these events by rapid or blitz rating.

**The Circuit:** each event with an average of 2500 or more among its top 8 players gives points. Take that average, subtract 2500, halve it, and multiply by your place: 100% for first, 80%, 65%, 50%, 40%, then 25% down to eighth. Your best five events in a calendar year count. In a new career's first cycle there is only one season, so its top two qualify. (*tune*)

**The rating place** goes to the best average rating over the six monthly lists from August to January, for players with at least 40 classical games in the past year. Other players are assumed to be active enough.

**Events you are not in** are simulated in full, so there is always a real winner to read about.

**Done when** 100 simulated two-year cycles each produce eight different Candidates and one champion, and every way of qualifying has been seen to work for the player.

### Step 8: The living league

- Give each player an age from 10 to 75. Strength rises to about 28, holds until 38, then slowly falls.
- Once a month, move each player's rating a little toward what their age suggests, plus a small random change. Events change ratings through their real results.
- Each December, some players over 60 retire and the same number of teenagers join, always leaving 10,000.
- Players earn titles too. Use the rating and a simple chance per month near the mark rather than tracking everyone's norms.
- Keep head-to-head records. After four games against the same player, call them a rival if the score is close. This adds to the rival you met in Step 2.
- Add news: upsets, new GMs, tournament winners and your own milestones.

**Done when** ten simulated years keep between 20 and 45 players above 2700, keep the number of GMs within 15% of the start, and take under a second per simulated month.

### Step 9: The Olympiad and your legacy

**The Olympiad** is held in September of every second year, the year the Grand Swiss is not.

- One team per country, with four boards and one reserve, chosen by rating. All 26 countries take part.
- An 11-round Swiss between teams. A match is four games at once. More than 2 points wins it, for 2 match points; a 2–2 tie gives 1 each.
- You play your own board while your teammates' games are simulated beside you. Near the end of a match, the captain tells you whether the team needs a win or a draw.
- It uses the World Cup time control, can give norms, and awards medals for teams and for the best performance on each board.
- Players from small countries reach the team much earlier, which gives them a different career.

**Life at the top.** As champion, you defend your title every cycle. Track the records worth chasing: longest reign, most defenses, youngest champion, triple crowns, and the highest rating ever reached in real life, Magnus Carlsen's 2882.

**Retirement.** You can retire after any season. You get a career summary with your best games, titles, rivals and records, and a place in the Hall of Fame.

**A new generation.** Start a new career in the same world. Your old character stays in the league as a bot, playing at their final rating and in their own style, and grows older like everyone else.

**Done when** 100 simulated Olympiads finish with correct team standings, a career can be retired and followed by a new one in the same world, and your old character can turn up as an opponent.

## Built with

TypeScript, React, Vite, [chess.js](https://github.com/jhlywa/chess.js) for the rules, and Stockfish 19 (the lite, single-threaded build).

| Folder | Contents |
| --- | --- |
| `src/players` | The 10,000 players |
| `src/chess` | Opening book and seeded randomness |
| `src/bots` | Stockfish connection, opening choices and human-like play |
| `src/insight` | What thinking shows you: the move list, signals, the opening bag and the look back after a game |
| `src/tournament` | Tournament formats, pairings, tiebreaks and simulated games |
| `src/career` | The career, calendar, skills, training, titles, the living league and records |
| `src/game` | Games, Elo, time controls, simulated results and Swiss pairings |
| `src/ui` | The app. The statistics screens are in `src/ui/stats`, their counting in `src/career/stats.ts` |
| `src/cli` | Strength tests, simulations, and building the opening book and famous games |
| `public/engine` | Stockfish and its license |
| `public/book.json` | The opening book |
| `public/famous.json` | The famous games |

## Credits

Stockfish is free software under the [GPL v3](public/engine/STOCKFISH-LICENSE.txt). Sharing the game with Stockfish included means following that license.

The opening book and the famous games are built from [Lichess](https://lichess.org) [broadcast games](https://database.lichess.org/), shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Opening names come from [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings).

This is a fan project with fictional players. It is not affiliated with or endorsed by FIDE, US Chess, Chess.com, Tata Steel Chess or Norway Chess.
