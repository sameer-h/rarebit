<p align="center">
  <a href="https://rarebit.zebooce.workers.dev"><img src=".github/media/banner.gif" width="800" alt="A white rabbit sits on a telegraph pole at sunset while lanterns spelling RAREBIT drift overhead"></a>
</p>

# Rarebit

A daily trivia game about computing. Any right answer scores, and the fewer people would think of it, the more it's worth.

**[Play today's questions](https://rarebit.zebooce.workers.dev)** in your browser. There's no account and nothing to install.

<p align="center">
  <img src=".github/media/clip.gif" width="800" alt="Two questions being played. Google, for a search engine, scores 1 of 8 bits and the night stays dark. SysRq, for a keyboard key, scores all 8, and the colours come back as the rabbit hops along the poles.">
</p>

Google is a search engine, and it's what everybody says, so it gets one bit. SysRq has been on keyboards since the IBM PC/AT and hardly anyone would name it. That one gets all eight.

There are two rounds a day with six questions each, and everyone gets the same ones. Standard is for anybody who has used a computer. Hard asks for things like POSIX signals and machines built before 1960. Every round starts in two colours, and you earn the others back by scoring.

<p align="center">
  <img src=".github/media/hard.png" width="396" alt="The hard round on a phone: the Phillips Machine, a computer built before 1960 that modelled an economy with flowing water, scores 3 of 8 bits">
  <img src=".github/media/summary.png" width="396" alt="The end of a round on a phone: 25 out of 48, 24-bit colour, and the first two questions with the answers given and rarer ones that would have counted">
</p>

## Scoring

Every accepted answer is worth at least one bit. It gets another for being rarer than what half of players would say, another for beating half of the rest, and so on up to seven. Each question also hides one to three Easter eggs worth eight. The most a round can score is 48.

Nothing you type leaves your browser, so rarity has to be estimated. It comes from how often a subject's Wikipedia article is read, how many languages have an article on it, how often its tag is used on Stack Overflow, and a language model's guess at what people would say.

## Answers

All 84 questions in this repo have been played. They accept 6,346 answers in total, each with a line about it. A second check against the linked page has covered 5,550 of those lines, including every answer people are likely to give. Questions that are still to come stay out of here so they don't get spoiled.

`A*`, `a star` and `A-star` count as the same answer. If you make a typo and there's time left, the game asks before it corrects you, because a lot of real names are one letter apart. Say Chrome when it asked for a search engine, and it tells you what a browser is instead.

## Running it

You need Node 26.

```sh
npm ci
npm run dev
```

`sh scripts/check` runs what CI runs: lint, types, tests, a build, and a smoke test of the built site.

## Where things are

There's no server behind it. Each day is a small file, and your browser checks the answers and keeps your streak.

| Folder | What's in it |
|---|---|
| `src/core` | The rules: the clock, scoring, streaks and the answer matcher. It uses no browser APIs, so Node can test all of it. |
| `src/scene` | The rabbit and the landscape, drawn in WebGL2 from a 256-colour palette. The game takes colours away by changing the palette. A slower renderer in plain TypeScript draws the same frames, and `/world.html?check=1` compares the two pixel by pixel. |
| `src/audio` | The music, written as notes and played with Web Audio, so there are no sound files. The notes you hear when you score are picked to fit the chord playing at that moment. |
| `src/ui` | The screens, in React. |
| `themes/rarebit` | The palette, the sprites, the landscape, the tune and the wording of the screens. |
| `content` | Questions, answers and sources, in JSON. |
| `tools` | Scripts that check the content, estimate rarity, pack the daily files and compile the art. |

## Credits

Made by Sameer Hussain.

The typeface is [Departure Mono](https://departuremono.com) by Helena Zhang, under the SIL Open Font License. Facts and reading figures come from Wikipedia and Wikidata, some answers from their makers' own pages and from published standards, tag counts from Stack Overflow, and the esoteric languages from the Esolang wiki.

Rarebit is independent. It isn't affiliated with Krillion or with any other trivia game.
