# Project architecture
- Store picture bytes in private Cloud storage under the authenticated user's ID; keep only paths and names in browser-saved chronicles to avoid browser quota exhaustion and public access.
- Render uploaded pictures as private visual attachments without changing the Chronicler's text-only AI contract; this keeps existing narration behavior unchanged.
- Use browser speech synthesis with recognized English female voices and explicit unavailable states; never silently substitute a male voice.
- Keep upload and speech controls in dedicated shared components so setup and chat use the same behavior.