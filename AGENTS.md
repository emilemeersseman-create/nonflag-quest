# Project architecture
- Store picture bytes in private Cloud storage under the authenticated user's ID; keep only paths and names in browser-saved chronicles to avoid browser quota exhaustion and public access.
- Uploaded pictures are private attachments that the Chronicler also sees: a small copy goes to the AI with the action, and the AI's written description is saved on the picture so later turns still know it.
- Use browser speech synthesis with recognized English female voices and explicit unavailable states; never silently substitute a male voice. Prefer Edge's online "(Natural)" voices, and never use a paid or token-based speech service.
- Route all speech through `src/lib/narrator.ts` so only one message is read at a time.
- Keep upload and speech controls in dedicated shared components so setup and chat use the same behavior.
- Suggested actions are written by the AI at the end of each reply and turned into buttons by `src/lib/suggestions.ts`; never spend a separate AI call on them, and never send one without the player pressing Act.
