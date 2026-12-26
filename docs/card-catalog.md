# Card catalog: sources, rules and gaps

The data is in `supabase/functions/_shared/tableau/catalog.ts`. Researched 2026-12-26.

## What is in it

| Kind | In the catalog | Verified | Name only |
| --- | --- | --- | --- |
| Citizens | 41 | 41 | Peasant, Knight |
| Monsters, with the 12 Monster Event names | 112 | 27 | Nosferatu, Vampire King |
| Domains | 80 | 11 | none |
| Total | 233 | 79 | 4 |

Sets covered: base game, Flames & Frost, Shadowvale, Crimson Seas, and the King's Guard, Undead Samurai, Gnolls, Kaharian, Fire Temple and promo cards. Not covered: Darksworn, and any set not named here.

`verified: true` means that two separate projects, or a project and the official rulebook, show the same values. The other 154 entries come from one project. Its card image and its hand-typed table agree, but both could share a fault, such as a printing that differs from yours.

## Sources

All card values were read from the card images by eye, then compared by script with the typed table.

1. **lukesau/vckonline**, commit `181e04e`: card images in [`images/`](https://github.com/lukesau/vckonline/tree/181e04efc90c9e022ce1b32d82f5889e682bfae8/images), typed table in [`sql/seed/`](https://github.com/lukesau/vckonline/tree/181e04efc90c9e022ce1b32d82f5889e682bfae8/sql/seed). Covers every entry. The code is AGPL-3.0; only card facts were taken, no code or images.
2. **Asmor/valeria-card-kingdoms**, commit `8113db7`: different image files, in [`images/`](https://github.com/Asmor/valeria-card-kingdoms/tree/8113db7057eb3bb9401f923e55d58c91b784dfde/images). Covers all citizens and the weakest monster of 24 areas.
3. **Official Daily Magic Games rulebooks**, as PDF copies in the first project: [second edition](https://github.com/lukesau/vckonline/blob/181e04efc90c9e022ce1b32d82f5889e682bfae8/static/rulebooks/Base%20Set%20Second%20Edition.pdf) (2E), [first edition](https://github.com/lukesau/vckonline/blob/181e04efc90c9e022ce1b32d82f5889e682bfae8/static/rulebooks/Base%20Set.pdf) (1E), [Crimson Seas](https://github.com/lukesau/vckonline/blob/181e04efc90c9e022ce1b32d82f5889e682bfae8/static/rulebooks/Crimson%20Seas.pdf), [Shadowvale](https://github.com/lukesau/vckonline/blob/181e04efc90c9e022ce1b32d82f5889e682bfae8/static/rulebooks/Shadowvale.pdf), [Flames & Frost](https://github.com/lukesau/vckonline/blob/181e04efc90c9e022ce1b32d82f5889e682bfae8/static/rulebooks/Flames%20and%20Frost.pdf). They picture 11 domains and some monsters and citizens.

Not reachable from here: boardgamegeek.com, dailymagicgames.com, rulespal.com, ultraboardgames.com.

## Rule answers

**1. Final scoring.** 2E p. 5: "When the game is over, your score is the sum of the: Total Victory Points on all of your slain Monsters. Total Victory Points on all of your built Domains. Total Victory Points on your player board. Total Victory Points scored from your Duke." Crimson Seas p. 6 adds "Total Victory Points from Goods" and "Total Victory Points from rescued Nobles".

**2. Gold, strength and magic are added together before dividing.** 2E p. 11: "The Duke is not scoring for individual Resources. Simply add up all remaining Resources and divide that total by the number listed on your card." The app is right. (vckonline divides each one separately; do not copy that.) The rulebook does not mention rounding; the app rounds down.

**3. Starting Peasant and Knight.** They carry no symbol. 2E p. 11: "Your Starter Peasant and Starter Knight do not have Role icons so they do not count toward fulfilling a Domain card's Role Requirements." They very likely do not count as citizens either, but no sentence says so for dukes. The evidence: 2E p. 7 shows Starter and Citizen as different card types with different icons, dukes print the Citizen icon, and where starters do count the rules name them ("any Citizen or Starter cards with the same name", 2E p. 9). Herald, Coxswain and Margrave are starters too.

**4. Flipped cards count.** Flames & Frost p. 2: "At the end of the game, flip the Citizen face-up and score it as usual." Shadowvale p. 4 (Laborium): "The card is flipped back over during scoring and still counts for any Duke Victory Points." Slain Monster Event cards also count, 2E p. 12 and Crimson Seas p. 11: "Monster Event cards are counted as if they were standard Monster cards."

**5. Domain symbols count for dukes.** 2E p. 11: "If your Duke scores on Citizen Role icons, be sure to include the Citizen Role icons found on both your Citizens and your Domains." Nobles (Crimson Seas p. 8) have a symbol that "functions in the same way as the Citizen Role icon on a Citizen card".

**6. Tie-break.** 2E p. 5: "the tied player who has the fewest cards in their tableau wins the game. If still a tie, the tied players share the victory." 1E p. 8 has the first sentence only.

**7. No monster has two types.** 2E p. 9: "Each Monster has a Monster Type icon below the Area icon." Every monster image shows exactly one. The types are Boss, Minion, Beast and Titan; Shadowvale p. 3 and Crimson Seas p. 5 add Warden.

## Traps for the photo reader

- **`lieutenant` means Titan, not Warden.** Hrothgar the Conqueror prints the Titan icon, and the app's lieutenant icon is a version of it. A Warden is a hooded skull. No duke scores Wardens as a type. The Warden cards have `monsterType: 'warden'` in the catalog and still count as monsters.
- **Peasant and Knight cannot be looked up by name.** Read their symbols from the photo:

  | Version | Peasant | Knight |
  | --- | --- | --- |
  | Starter | none | none |
  | Base game, Crimson Seas | Worker | Soldier |
  | Flames & Frost table (Asmor file `alt`) | Worker + Shadow | Soldier + Holy |
  | Shadowvale | Worker + Holy | Soldier + Shadow |

- **Monster points are in the shield at the right of the name.** Points in the reward line at the bottom were already taken as tokens during the game.
- Printed names can differ from other lists: "Flame Tongue Fountain" (vckonline types "Mountain"), "Pharaoh", and "Exorcist", which one image spells "Excorcist".

## What is missing

- **Nosferatu and Vampire King (Shadowvale, Crypt):** the image shows 4 and 6 points, the typed table says 5 and 7. Left out of the catalog.
- **154 entries with one project as the source:** 85 monsters and 69 domains, marked `CARD_ONLY` in the catalog.
- **App fields:** there is nowhere to enter Goods, Nobles or Tomes from Crimson Seas.

## What to photograph to finish it

Lay the cards flat in rows, about 12 per photo, with the name, the right-hand shield and the icons at the top right all readable. One copy of each card is enough.

1. Nosferatu and Vampire King.
2. For each monster area, every card except the weakest one: the middle cards, the Warden and the Boss.
3. All domains.
4. The Monster Event cards.
5. Every version of Peasant and Knight you own, with the starters.
6. Any Darksworn cards.

For a match, set `verified: true` and add "box photo" to the source. If a card differs, the box wins; note the edition here.
