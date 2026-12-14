const FEMALE_VOICE = /female|samantha|karen|victoria|zira|susan|hazel|moira|tessa|fiona|ava|allison|joanna|salli|serena|google uk english female|microsoft (aria|jenny|sonia|libby|emma)/i;

export function selectFemaleVoice<T extends { name: string; lang: string }>(voices: T[]): T | undefined {
  return voices.find((voice) => voice.lang.startsWith("en") && FEMALE_VOICE.test(voice.name));
}

export function spokenText(markdown: string): string {
  return markdown.replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`#]/g, "").replace(/^\s*[->]+\s*/gm, "").trim();
}