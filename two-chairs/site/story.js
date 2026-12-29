// The campaign text: four seasons, 24 games. `elder` / `younger` is the line read when that heir won the last game.
export const SEASONS = [
 {
  "name": "Two Small Chairs",
  "intro": "The king is failing and wants you both at court. You start competing for his approval, the way you always have.",
  "games": [
   {
    "n": 1,
    "duke": "elysium_the_allsmith",
    "rule": "guilds",
    "name": "Open Guilds",
    "text": "The first citizen you each recruit costs 1 less gold, to a minimum of 1.",
    "how": [
     "It works once each, on the first citizen you recruit from the table.",
     "The Peasant and Knight you start with don’t count."
    ],
    "scene": "The king asks you both to sit with him at court today. Two small chairs stand beside the throne, the same ones you used as children. Your knees don’t fit. Elisium the Allsmith kneels and asks which of you to speak to. You both answer.",
    "elder": null,
    "younger": null,
    "tested": true,
    "double": false
   },
   {
    "n": 2,
    "duke": "daniela_the_huntress",
    "rule": "wanted",
    "name": "Wanted",
    "text": "Find the two regions whose top monsters cost the most. Put 2 victory points on each of those monsters. Whoever slays one collects its points.",
    "how": [
     "Count strength and magic together. If there’s a tie, the last game’s loser chooses.",
     "The points don’t move to the next monster in the stack.",
     "Take them as victory point tokens."
    ],
    "scene": "Something has been taking sheep from the north farms. Daniela the Huntress lays a claw as long as a bread knife on the king’s table. He looks at the claw, then at the two of you, and asks who’s going.",
    "elder": "The younger is already pulling on boots.",
    "younger": "The elder has already saddled a horse.",
    "tested": false,
    "double": false
   },
   {
    "n": 3,
    "duke": "waybright_the_wise",
    "rule": "builders",
    "name": "Royal Builders",
    "text": "Domains cost 1 less gold for whoever has built fewer. If you’re tied, you both pay less.",
    "how": [
     "Compare how many domains you’ve each built at the moment you build.",
     "You still have to spend at least 1 gold."
    ],
    "scene": "The east tower has leaned since before you were born. You once bet a month of desserts on which way it would fall. Waybright the Wise says it can be saved, if someone will pay for it.",
    "elder": "The elder offers to pay. The younger asks where that money was last week.",
    "younger": "The younger offers to pay. The elder points out that it’s the same tower the younger once tried to climb.",
    "tested": true,
    "double": false
   },
   {
    "n": 4,
    "duke": "karsten_the_wolf",
    "rule": "pack",
    "name": "The Pack",
    "text": "Your second copy of a citizen doesn’t cost the usual extra gold. Later copies do.",
    "how": [
     "Your third copy and later cost the usual extra gold."
    ],
    "scene": "Karsten the Wolf brings forty soldiers who eat like eighty. They follow whoever feeds them first in the morning. By the third day, you’re both getting up before dawn.",
    "elder": "The younger has bribed the baker.",
    "younger": "The elder has bribed the baker.",
    "tested": true,
    "double": false
   },
   {
    "n": 5,
    "duke": "aguilar_the_gilded_knight",
    "rule": "road",
    "name": "Gilded Road",
    "text": "At the start of each round, put 1 gold on every domain stack, up to 3. Whoever builds from a stack takes its gold.",
    "how": [
     "Pay for the domain first, then take the gold."
    ],
    "scene": "The king can’t manage the stairs anymore. Aguilar the Gilded Knight carries him down to see the new road. He cries a little and blames the dust, then gives each of you a coin from the first toll.",
    "elder": "The younger spends it. The elder never does.",
    "younger": "The elder spends it. The younger never does.",
    "tested": false,
    "double": false
   },
   {
    "n": 6,
    "duke": "drakkenstrike",
    "rule": "dead",
    "name": "The King Is Dead",
    "text": "The game ends at three exhausted stacks instead of four.",
    "how": [
     "Any kind of stack counts: citizens, domains, or monsters.",
     "Finish the round once it happens, as usual."
    ],
    "scene": "Maren, the steward who raised you, wakes you both before the bells. You sit on the stairs outside his room, as you did when you were small and in trouble. By noon, Drakkenstrike’s riders are at the gate, asking who gives the orders now.",
    "elder": "Everyone looks at the elder. The elder looks at the younger.",
    "younger": "Everyone looks at the younger. The younger looks at the elder.",
    "tested": true,
    "double": true
   }
  ]
 },
 {
  "name": "The Will",
  "intro": "Your father didn’t name an heir. Six of the strongest dukes arrive, and each of them will back only one of you.",
  "games": [
   {
    "n": 7,
    "duke": "shem_the_north_sea_guardian",
    "rule": "tithe",
    "name": "Harbor Tithe",
    "text": "When doubles are rolled, the player who didn’t roll gains 1 resource of their choice.",
    "how": [
     "It happens once per roll, before you harvest."
    ],
    "scene": "Maren reads the will in the great hall. It lists horses, debts, and a recipe for plum cake. About the throne it says only: to whichever of my children Valeria will follow. Shem the North Sea Guardian has sailed nine days to hear that.",
    "elder": "“Well,” says the younger, “that’s no help.”",
    "younger": "“Well,” says the elder, “that’s no help.”",
    "tested": true,
    "double": false
   },
   {
    "n": 8,
    "duke": "mulholland_the_brave",
    "rule": "muster",
    "name": "Muster",
    "text": "Before the first turn, you each recruit one citizen with a printed cost of 2 or less for free. Whoever goes second picks first.",
    "how": [
     "This doesn’t use an action.",
     "If you both want the same citizen, you can each take one from the stack."
    ],
    "scene": "Mulholland the Brave offers an army to whoever can fill the yard with volunteers by sundown. You both start shouting from opposite windows.",
    "elder": "The crowd drifts toward the elder’s window, until the younger starts throwing down bread.",
    "younger": "The crowd drifts toward the younger’s window, until the elder starts throwing down bread.",
    "tested": true,
    "double": false
   },
   {
    "n": 9,
    "duke": "jeskala_the_joyous_knight",
    "rule": "tournament",
    "name": "The Tournament",
    "text": "The first to slay three monsters gains 3 victory points.",
    "how": [
     "Only one of you can earn it. Take the points as victory point tokens."
    ],
    "scene": "You used to joust in this field on broom handles. Now there are flags, and people have come to see which of you is better. Jes’kala the Joyous Knight hands you each a real lance and winks.",
    "elder": "The younger asks to go first this time.",
    "younger": "The elder checks both saddles, then checks the younger’s again.",
    "tested": true,
    "double": false
   },
   {
    "n": 10,
    "duke": "pascal_the_gray_hunter",
    "rule": "hunt",
    "name": "The Long Hunt",
    "text": "If both your actions in a turn slay monsters, the second costs 2 less strength, to a minimum of 1.",
    "how": [
     "Both monsters have to be slain in the same turn."
    ],
    "scene": "You spend three nights in the forest with Pas’cal the Gray Hunter, who says eleven words in total. By the fire, you end up telling the story of the wooden crown your father carved, and how you snapped it in half fighting over it.",
    "elder": "The elder still has one half. The younger didn’t know.",
    "younger": "The younger still has one half. The elder didn’t know.",
    "tested": false,
    "double": false
   },
   {
    "n": 11,
    "duke": "hrothgar_the_conqueror",
    "rule": "conquest",
    "name": "Conquest",
    "text": "When you slay the last monster in a region, mark that region one extra time.",
    "how": [
     "I’ll ask who slew the last monster in each region when you score."
    ],
    "scene": "Hrothgar the Conqueror spreads a map on the table and sticks a knife through the middle. Half each, and no more arguing. For a moment, neither of you says no.",
    "elder": "Then the elder pulls out the knife.",
    "younger": "Then the younger pulls out the knife.",
    "tested": false,
    "double": false
   },
   {
    "n": 12,
    "duke": "mico_the_monster_slayer",
    "rule": "kingslayers",
    "name": "Kingslayers",
    "text": "The last monster in each region is worth 2 extra points.",
    "how": [
     "Take the 2 points as victory point tokens when you slay it."
    ],
    "scene": "Mico the Monster Slayer has killed the beast that lamed your father, and brings its head as a gift. Making room for it on the wall, Maren moves the will, and you both see it. The last page has been cut out.",
    "elder": "“You’ve been winning,” says the younger. “Did you know?”",
    "younger": "“You’ve been winning,” says the elder. “Did you know?”",
    "tested": true,
    "double": true
   }
  ]
 },
 {
  "name": "The Chalk Line",
  "intro": "A page of the will is missing, and you each suspect the other. You split the castle down the middle.",
  "games": [
   {
    "n": 13,
    "duke": "waryn_lord_of_rogues",
    "rule": "smugglers",
    "name": "Smugglers",
    "text": "Once on your turn, swap 2 of one resource for 1 of another.",
    "how": [
     "It doesn’t use an action. You have to swap on your own turn."
    ],
    "scene": "Someone draws a chalk line down the middle of the great hall. The kitchen is on one side, and the firewood is on the other. Waryn, Lord of Rogues, opens a small shop exactly on the line.",
    "elder": "The younger is Waryn’s best customer.",
    "younger": "The elder is Waryn’s best customer.",
    "tested": false,
    "double": false
   },
   {
    "n": 14,
    "duke": "elsyn_saint_of_shadows",
    "rule": "faces",
    "name": "Two Faces",
    "text": "Keep passing the dukes until you each have two. Discard one when the first stack is exhausted.",
    "how": [
     "Hold both dukes in secret. Put the one you discard back in the deck, face down.",
     "Only the duke you keep scores."
    ],
    "scene": "El’syn, Saint of Shadows, tells the elder that the younger took the missing page. El’syn also tells the younger that the elder did. It takes you four days of silence to compare notes.",
    "elder": "The younger laughs first.",
    "younger": "The elder laughs first.",
    "tested": false,
    "double": false,
    "late": "In season 4, you each start with two dukes from your court instead."
   },
   {
    "n": 15,
    "duke": "sir_gustavo_the_wrathborn",
    "rule": "chest",
    "name": "War Chest",
    "text": "When you slay a monster, gold can pay for up to 2 of its strength.",
    "how": [
     "You still have to spend at least 1 strength. Magic works as usual."
    ],
    "scene": "Sir Gustavo the Wrathborn wants to know who’s paying the army. You each thought it was the other. By evening, there are two hundred angry soldiers in the courtyard and two piles of coins on the table.",
    "elder": "The elder’s pile is bigger. The younger’s is everything they had.",
    "younger": "The younger’s pile is bigger. The elder’s is everything they had.",
    "tested": false,
    "double": false
   },
   {
    "n": 16,
    "duke": "sir_roberts_of_stoneblood",
    "rule": "spoils",
    "name": "Shared Spoils",
    "text": "Once per game, right after your rival slays a monster, pay 2 magic to gain the same resources they did.",
    "how": [
     "You each get this once. You gain the resources, not the monster or its points."
    ],
    "scene": "It’s the king’s birthday. Nobody mentions it until Sir Roberts of Stoneblood raises a cup to him at dinner. The cook has made plum cake from the recipe in the will, and it’s terrible.",
    "elder": "The elder eats two pieces anyway.",
    "younger": "The younger eats two pieces anyway.",
    "tested": false,
    "double": false
   },
   {
    "n": 17,
    "duke": "simon_the_unclean",
    "rule": "plague",
    "name": "The Plague",
    "text": "When the two dice total 7, anyone holding 10 or more resources returns 3.",
    "how": [
     "Check before anyone harvests. Count gold, strength, and magic together. You choose which to return."
    ],
    "scene": "Half the castle is sick, and Simon the Unclean is the only one who’ll carry water. By morning, the chalk line has been scuffed away by people running back and forth.",
    "elder": "The younger has a fever. The elder sits up all night and tells no one.",
    "younger": "The elder has a fever. The younger sits up all night and tells no one.",
    "tested": true,
    "double": false
   },
   {
    "n": 18,
    "duke": "node_master_of_swords",
    "rule": "duel",
    "name": "The Duel",
    "text": "Before the game, each of you secretly writes down citizens, monsters, or domains. If you finish with more of it than your rival, gain 3 points.",
    "how": [
     "Citizens don’t include your starting two. If you’re tied for something, nobody earns points for it.",
     "You can both earn points if you wrote different things. Take them as victory point tokens before you score."
    ],
    "scene": "Node, Master of Swords, finds you both in the yard with practice swords. You aren’t practicing. Maren steps between you, holding a folded page. “I cut it out,” Maren says. “Be angry at me instead.”",
    "elder": "The elder lowers the sword first.",
    "younger": "The younger lowers the sword first.",
    "tested": false,
    "double": true
   }
  ]
 },
 {
  "name": "One Throne",
  "intro": "You finally know what the page says. From here, you play only the dukes who chose you.",
  "games": [
   {
    "n": 19,
    "duke": "high_priestess_marianna",
    "rule": "mercy",
    "name": "Mercy",
    "text": "If you harvest nothing, take 2 resources instead of 1.",
    "how": [
     "This replaces the usual 1 resource."
    ],
    "scene": "Your names are both on the page. He’d written one, crossed it out, and written the other, again and again to the bottom. Below that: I could not choose. Forgive me for leaving it to you. High Priestess Marianna asks if you can.",
    "elder": "“Ask me after,” says the younger.",
    "younger": "“Ask me after,” says the elder.",
    "tested": true,
    "double": false
   },
   {
    "n": 20,
    "duke": "lekzandr_the_protector",
    "rule": "wall",
    "name": "Shield Wall",
    "text": "The last monster in each region can’t be slain until any stack on the table is exhausted.",
    "how": [
     "Any kind of stack counts. The monsters above the last one can be slain as usual."
    ],
    "scene": "Lekzand’r the Protector won’t let either heir outside the walls until this is settled. So you both climb out the window you’ve used since you were nine.",
    "elder": "The younger remembers which stone is loose. The elder finds out.",
    "younger": "The elder remembers which stone is loose. The younger finds out.",
    "tested": true,
    "double": false
   },
   {
    "n": 21,
    "duke": "isabella_the_righteous",
    "rule": "open",
    "name": "Open Court",
    "text": "Both dukes are played face up.",
    "how": [
     "Lay both dukes on the table before the first turn."
    ],
    "scene": "Isabella the Righteous opens the doors and lets anyone ask you anything. A small boy wants to know which of you is nicer. Every duke in the room leans in to hear.",
    "elder": "The elder points at the younger.",
    "younger": "The younger points at the elder.",
    "tested": false,
    "double": false
   },
   {
    "n": 22,
    "duke": "gurika_the_guardian",
    "rule": "stand",
    "name": "Last Stand",
    "text": "When the game would end, you each take one extra action.",
    "how": [
     "Finish the round first, then each take one more action, in turn order."
    ],
    "scene": "Every monster left in Valeria is coming down the river road, and Gurika the Guardian needs one commander. You’ve argued about this for months. You settle it in about a minute.",
    "elder": "The elder takes the wall. The younger takes the gate.",
    "younger": "The younger takes the wall. The elder takes the gate.",
    "tested": true,
    "double": false
   },
   {
    "n": 23,
    "duke": "reese_the_firebrand",
    "rule": "scorched",
    "name": "Scorched Earth",
    "text": "At the end of each round, remove the top card of the tallest citizen stack.",
    "how": [
     "If two stacks tie for tallest, whoever went first chooses.",
     "This can exhaust a stack."
    ],
    "scene": "The fields burned, but the city didn’t. Reese the Firebrand, who lit them, apologizes to no one. You climb the leaning tower together and look out at what one of you will rule tomorrow.",
    "elder": "“Still hasn’t fallen,” says the elder.",
    "younger": "“Still hasn’t fallen,” says the younger.",
    "tested": true,
    "double": false
   },
   {
    "n": 24,
    "duke": "cornelius_the_dreamer",
    "rule": "coronation",
    "name": "Coronation",
    "text": "Before the game, you each strike down one law or bring back an old one. The loser of game 23 goes first. The three-law limit still applies.",
    "how": [
     "Whoever lost the last game goes first."
    ],
    "scene": "There’s one throne, and beside it two small chairs that Maren won’t let anyone move. Someone has left half a wooden crown on each. Cornelius the Dreamer has already dreamed how this ends, and won’t say.",
    "elder": "The elder straightens the younger’s collar.",
    "younger": "The younger straightens the elder’s collar.",
    "tested": false,
    "double": false
   }
  ]
 }
];

/** Arrives once, after game 12. The engine works out which heir is `mine`; the other is `theirs`. */
export const CONSPIRATOR = {
  duke: 'tsoukalos_the_conspirator',
  pays: '1 point for each gold, 2 for each domain, and 1 for every 2 magic and strength combined',
  scene: (mine, theirs) => [
    `Long after the castle goes quiet, someone knocks at ${mine}’s door. Tsoukalos the Conspirator has ridden all night to say that ${theirs} is going to win. “Unless you have a friend,” Tsoukalos adds, and sits down without being asked.`,
    `The offer is simple: help, once, whenever ${mine} wants it. Neither of them mentions the second horse, already saddled, or the light still burning in ${theirs}’s window.`,
  ],
};

// What each duke scores. Resources with the same number are added together, then divided by it.
export const DUKES = {
 "tsoukalos_the_conspirator": {
  "name": "Tsoukalos the Conspirator",
  "scores": {
   "gold": 1,
   "magic": 2,
   "fight": 2,
   "vp": 1,
   "monsterPoints": 1,
   "domainCount": 2,
   "domainPoints": 1
  }
 },
 "aguilar_the_gilded_knight": {
  "name": "Aguilar the Gilded Knight",
  "scores": {
   "gold": 4,
   "magic": 4,
   "fight": 4,
   "vp": 1,
   "monstersCount": 1,
   "monsterPoints": 1,
   "domainCount": 2,
   "domainPoints": 1
  }
 },
 "cornelius_the_dreamer": {
  "name": "Cornelius the Dreamer",
  "scores": {
   "gold": 3,
   "magic": 3,
   "fight": 3,
   "vp": 1,
   "monsterPoints": 1,
   "domainCount": 3,
   "domainPoints": 1
  }
 },
 "daniela_the_huntress": {
  "name": "Daniela the Huntress",
  "scores": {
   "gold": 3,
   "magic": 3,
   "fight": 3,
   "vp": 1,
   "key": 2,
   "monsterPoints": 1,
   "beastCount": 2,
   "domainPoints": 1
  }
 },
 "drakkenstrike": {
  "name": "Drakkenstrike",
  "scores": {
   "gold": 4,
   "magic": 4,
   "fight": 4,
   "vp": 1,
   "helmet": 1,
   "monsterPoints": 1,
   "domainCount": 2,
   "domainPoints": 1
  }
 },
 "elsyn_saint_of_shadows": {
  "name": "El’syn, Saint of Shadows",
  "scores": {
   "gold": 4,
   "magic": 4,
   "fight": 4,
   "vp": 1,
   "key": 2,
   "holy": 2,
   "monsterPoints": 1,
   "domainPoints": 1
  }
 },
 "elysium_the_allsmith": {
  "name": "Elisium the Allsmith",
  "scores": {
   "gold": 4,
   "magic": 4,
   "fight": 4,
   "vp": 1,
   "hammer": 1,
   "helmet": 1,
   "key": 1,
   "holy": 1,
   "monsterPoints": 1,
   "domainPoints": 1
  }
 },
 "gurika_the_guardian": {
  "name": "Gurika the Guardian",
  "scores": {
   "gold": 3,
   "magic": 3,
   "fight": 3,
   "vp": 1,
   "holy": 1,
   "monstersCount": 1,
   "monsterPoints": 1,
   "domainPoints": 1
  }
 },
 "high_priestess_marianna": {
  "name": "High Priestess Marianna",
  "scores": {
   "gold": 3,
   "magic": 3,
   "fight": 3,
   "vp": 1,
   "holy": 2,
   "monsterPoints": 1,
   "minionCount": 1,
   "domainPoints": 1
  }
 },
 "hrothgar_the_conqueror": {
  "name": "Hrothgar the Conqueror",
  "scores": {
   "gold": 4,
   "magic": 4,
   "fight": 4,
   "vp": 1,
   "monstersCount": 2,
   "monsterPoints": 1,
   "lieutenantCount": 1,
   "domainPoints": 1
  }
 },
 "isabella_the_righteous": {
  "name": "Isabella the Righteous",
  "scores": {
   "gold": 3,
   "magic": 3,
   "fight": 3,
   "vp": 1,
   "helmet": 1,
   "holy": 2,
   "monsterPoints": 1,
   "domainPoints": 1
  }
 },
 "jeskala_the_joyous_knight": {
  "name": "Jes’kala the Joyous Knight",
  "scores": {
   "gold": 4,
   "magic": 4,
   "fight": 4,
   "vp": 1,
   "monstersCount": 2,
   "monsterPoints": 1,
   "domainCount": 1,
   "domainPoints": 1
  }
 },
 "karsten_the_wolf": {
  "name": "Karsten the Wolf",
  "scores": {
   "gold": 4,
   "magic": 4,
   "fight": 4,
   "vp": 1,
   "hammer": 1,
   "citizenCount": 1,
   "monsterPoints": 1,
   "domainPoints": 1
  }
 },
 "lekzandr_the_protector": {
  "name": "Lekzand’r the Protector",
  "scores": {
   "gold": 3,
   "magic": 3,
   "fight": 3,
   "vp": 1,
   "hammer": 1,
   "holy": 2,
   "monsterPoints": 1,
   "domainPoints": 1
  }
 },
 "mico_the_monster_slayer": {
  "name": "Mico the Monster Slayer",
  "scores": {
   "gold": 2,
   "magic": 2,
   "fight": 2,
   "vp": 1,
   "monstersCount": 1,
   "monsterPoints": 1,
   "bossCount": 5,
   "domainPoints": 1
  }
 },
 "mulholland_the_brave": {
  "name": "Mulholland the Brave",
  "scores": {
   "gold": 4,
   "magic": 4,
   "fight": 4,
   "vp": 1,
   "citizenCount": 2,
   "monsterPoints": 1,
   "domainPoints": 1
  }
 },
 "node_master_of_swords": {
  "name": "Node, Master of Swords",
  "scores": {
   "gold": 3,
   "magic": 3,
   "fight": 3,
   "vp": 1,
   "helmet": 1,
   "key": 2,
   "monsterPoints": 1,
   "domainPoints": 1
  }
 },
 "pascal_the_gray_hunter": {
  "name": "Pas’cal the Gray Hunter",
  "scores": {
   "gold": 5,
   "magic": 5,
   "fight": 5,
   "vp": 1,
   "helmet": 1,
   "monstersCount": 2,
   "monsterPoints": 1,
   "domainPoints": 1
  }
 },
 "reese_the_firebrand": {
  "name": "Reese the Firebrand",
  "scores": {
   "gold": 4,
   "magic": 4,
   "fight": 4,
   "vp": 1,
   "citizenCount": 1,
   "monstersCount": 1,
   "monsterPoints": 1,
   "domainCount": 1,
   "domainPoints": 1
  }
 },
 "shem_the_north_sea_guardian": {
  "name": "Shem the North Sea Guardian",
  "scores": {
   "gold": 5,
   "magic": 5,
   "fight": 5,
   "vp": 1,
   "hammer": 1,
   "monstersCount": 2,
   "monsterPoints": 1,
   "domainPoints": 1
  }
 },
 "sir_roberts_of_stoneblood": {
  "name": "Sir Roberts of Stoneblood",
  "scores": {
   "gold": 3,
   "magic": 3,
   "fight": 3,
   "vp": 1,
   "key": 1,
   "monstersCount": 1,
   "monsterPoints": 1,
   "domainPoints": 1
  }
 },
 "simon_the_unclean": {
  "name": "Simon the Unclean",
  "scores": {
   "gold": 2,
   "magic": 2,
   "fight": 2,
   "vp": 1,
   "hammer": 1,
   "helmet": 1,
   "monsterPoints": 1,
   "domainPoints": 1
  }
 },
 "sir_gustavo_the_wrathborn": {
  "name": "Sir Gustavo the Wrathborn",
  "scores": {
   "gold": 5,
   "magic": 5,
   "fight": 5,
   "vp": 1,
   "helmet": 2,
   "monsterPoints": 1,
   "domainCount": 1,
   "domainPoints": 1
  }
 },
 "waryn_lord_of_rogues": {
  "name": "Waryn, Lord of Rogues",
  "scores": {
   "gold": 3,
   "magic": 3,
   "fight": 3,
   "vp": 1,
   "hammer": 1,
   "key": 2,
   "monsterPoints": 1,
   "domainPoints": 1
  }
 },
 "waybright_the_wise": {
  "name": "Waybright the Wise",
  "scores": {
   "gold": 4,
   "magic": 4,
   "fight": 4,
   "vp": 1,
   "hammer": 1,
   "monsterPoints": 1,
   "domainCount": 2,
   "domainPoints": 1
  }
 }
};
