# Mobile AI lesson notes

The teacher lesson-note workflow uses the existing `/lesson-notes` API:

- `POST /lesson-notes/generate` requests an AI-generated draft using the
  teacher's selected class, assigned subject, academic session, term and topic.
- The teacher can review and edit the generated objectives, materials,
  introduction, lesson stages, evaluation, conclusion and assignment.
- `POST /lesson-notes` saves the reviewed note.
- `GET /lesson-notes` lists the authenticated teacher's saved notes.
- `GET /lesson-notes/:id` opens a saved note in read-only mode.

The backend validates the teacher's class/subject assignment and school academic
context. Saved-note editing is intentionally not exposed because the current
API has no update endpoint. AI generation requires the backend AI provider to
be configured.
