import type { CampaignForm } from "./new-campaign";
import type { Campaign } from "./types";

/** What kind of game this is, for the AI that fills in the form. */
export const GAME =
  "a text-based, scene-by-scene quest game about talking your way up from nothing, usually set in the present day";

/** Words of this app on the page for a new campaign. */
export const WORDS = {
  heading: "Begin a Quest",
  intro: "One scene at a time. Talk your way up from nothing.",
  one: "quest",
  many: "chronicles",
  idea: "a disgraced surgeon working nights in a Naples pharmacy",
  title: "The Brooklyn Run",
  persona: "A broke 22-year-old who just stepped off the bus with one bag…",
  era: "Present day, early morning",
  setting: "Brooklyn, New York",
  money: "$43",
  belongings: "A rucksack\nA phone with a cracked screen: 60% battery",
  debts: "Cousin Dario: $900",
  due: "Friday night",
};

/** What a backup file does not hold. */
export const LOAD_NOTE = "Your pictures are in your private storage. Sign in to see them.";

export const DEFAULT_TONE = "Gritty, modern, dialogue-heavy.";

/** The request that opens the story. Without a chosen scene, or without a persona, someone asks who the player is. */
export const begin = (setup: Campaign["setup"]) =>
  `Open the first scene. Put me somewhere concrete with someone to talk to${setup.scene && setup.persona ? "." : ", and end by asking me who I am."}`;

export type ReadyMade = Pick<CampaignForm, "title" | "persona" | "era" | "setting" | "tone">;

export const READY_MADE: ReadyMade[] = [
  {
    title: "Broke in Brooklyn",
    persona: "A young immigrant who just landed in New York with a rucksack, no money and no contacts.",
    era: "Present day, early morning",
    setting: "Brooklyn, New York — bodegas, gig work, landlords and hustlers.",
    tone: "Gritty, modern, dialogue-heavy.",
  },
  {
    title: "The Back Room",
    persona: "A small-time fixer trying to go legitimate while old debts keep calling.",
    era: "Present day, late evening",
    setting: "A rain-slick city of card games, favours and dangerous friends.",
    tone: "Noir, tense, conversational.",
  },
  {
    title: "First Day, Big Firm",
    persona: "A hungry junior analyst on their first day at a ruthless investment firm.",
    era: "Present day, 7:42 AM",
    setting: "Glass towers, trading floors, ambitious colleagues who smile too much.",
    tone: "Sharp, fast, corporate.",
  },
  {
    title: "Last Orders",
    persona: "The niece of a pub owner who just died, handed the keys, the regulars and a drawer full of unpaid bills.",
    era: "Present day, a wet Tuesday in November",
    setting: "A failing pub in Liverpool — a brewery that wants it back and a developer who wants it gone.",
    tone: "Warm, funny, stubborn.",
  },
  {
    title: "The Night Clerk",
    persona: "A former detective who now works the night desk of a hotel and notices more than is healthy.",
    era: "Present day, 2:10 AM",
    setting: "A grand, half-empty hotel in Trieste — guests with cash, guests with two passports.",
    tone: "Quiet, uneasy, observant.",
  },
  {
    title: "Harbour Rats",
    persona: "A deckhand fired this morning, owed three weeks' wages, who saw what was really in the hold.",
    era: "Present day, dusk",
    setting: "The docks of Antwerp — customs men, crane drivers, and people who pay for silence.",
    tone: "Tense, blunt, salty.",
  },
  {
    title: "Opening Night",
    persona: "A line cook who talked a stranger into backing a restaurant, with nine days until it opens.",
    era: "Present day, late spring",
    setting: "A narrow street in Lyon — suppliers, critics, inspectors and a rival across the road.",
    tone: "Hot, fast, hungry.",
  },
  {
    title: "The Mayor's Driver",
    persona: "The new driver of a small-town mayor, invisible to everyone who talks in the back seat.",
    era: "Present day, election year",
    setting: "A sunburnt town in Andalusia — building permits, cousins, and a reservoir running dry.",
    tone: "Dry, political, slow-burning.",
  },
  {
    title: "Second Name",
    persona: "Someone starting over under a new name, with one suitcase and a story that must hold.",
    era: "Present day, a Sunday evening",
    setting: "A ferry town in the north of Scotland where everybody asks where you are from.",
    tone: "Intimate, wary, human.",
  },
];

interface Place {
  setting: string;
  tone: string;
  people: string[];
}

const PLACES: Place[] = [
  { setting: "Naples, Italy — scooters, family businesses and doors that open for a name.", tone: "Loud, warm, dangerous.", people: ["a tailor's apprentice with expensive taste", "a football agent with a single client", "a nurse who knows everyone's ailments"] },
  { setting: "Berlin, Germany — clubs, start-ups and buildings with three owners.", tone: "Dry, nocturnal, fast.", people: ["a sound technician who hears too much", "a failed founder sleeping in the office", "a locksmith who asks no questions"] },
  { setting: "Lagos, Nigeria — traffic, generators and deals made on the move.", tone: "Quick, funny, ruthless.", people: ["a phone trader with a stall and a plan", "a wedding photographer with powerful clients", "a law student paying their own way"] },
  { setting: "Brussels, Belgium — lobbyists, cafés and corridors that lead to money.", tone: "Polite, sly, talkative.", people: ["an interpreter between two sides that both lie", "a waiter in the café where it is all decided", "an intern given far too much access"] },
  { setting: "Las Vegas, USA — back entrances, comped rooms and the day shift.", tone: "Bright, brittle, tense.", people: ["a card dealer counting on one last month", "a chapel musician with a gambling brother", "a hotel plumber who found a bag"] },
  { setting: "Marseille, France — the old port, the tower blocks and the sea between.", tone: "Salty, blunt, sunlit.", people: ["a boat mechanic with an unpaid boat", "a social worker nobody lies to for long", "a boxer who will not throw a fight"] },
  { setting: "Tokyo, Japan — six-seat bars, night trains and strict manners.", tone: "Restrained, neon, exact.", people: ["a translator hired for one odd dinner", "a pawnshop clerk with a perfect memory", "a taxi driver on permanent nights"] },
  { setting: "A mining town in northern Sweden — snow, shift work and one hotel.", tone: "Cold, close, slow-burning.", people: ["a union rep nobody expected to win", "a geologist who found the wrong thing", "a baker who hears it all by six"] },
];

const TROUBLES = [
  "who promised someone something they cannot deliver",
  "who was just mistaken for somebody important",
  "whose oldest friend is back in town and asking for a favour",
  "who has eleven days to find a serious amount of money",
  "who picked up a phone that was not theirs, and it is ringing",
  "who inherited a business nobody told them about",
  "who has just been offered a job that pays too well",
];

const TIMES = ["Present day, before dawn", "Present day, noon, a heatwave", "Present day, late evening, rain", "Present day, the week before Christmas", "The summer of 1999", "The autumn of 1986"];

const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];
const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

/** A random start from the lists above. No AI is asked. */
export function roll(): ReadyMade {
  const place = pick(PLACES);
  return { title: "", persona: capital(`${pick(place.people)}, ${pick(TROUBLES)}.`), era: pick(TIMES), setting: place.setting, tone: place.tone };
}

/** Whether stories here usually play today. Decides how a town looks when no year is known yet. */
export const PRESENT_DAY = true;
