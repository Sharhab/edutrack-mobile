# Mobile CBT score adjustment

In the school administrator's submitted-attempt review screen, the score can be
overridden only after the answers have been reviewed. The administrator must
provide a reason; the app displays the recorded adjustment history.

The action calls
`PATCH /cbt/exams/:examId/attempts/:attemptId/score`, introduced in backend
PR #12. The server validates school ownership, submitted-attempt status and
score bounds, and blocks changes while the student's linked result is published
or locked.

After an adjustment, the updated attempt score is used by the existing CBT
result-sync operation. The administrator must synchronize the CBT result again
where appropriate. The mobile screen does not alter student answers or
question-level marking.
