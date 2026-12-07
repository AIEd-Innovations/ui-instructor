# Instructor dashboard walkthrough

For the teammates taking over (documentation, and the project from January). It follows one lab from sign-in to grades.

## The parts

| Part | Repository | What it does |
|---|---|---|
| Instructor dashboard | `ui-instructor` | Everything below. |
| Curriculum Designer and Critique Agent | `curriculum-designer` | Writes the lab spec, quiz and rubric; the critique agent reviews each once. |
| Assessment Agent | `assessment_agent` | Grades student work against the rubric. |
| Shared database | `databases` | MongoDB schemas and access rules every part uses. |
| Student app | `ui-student` | Lab Companion, Guardian and Participant. |

## 1. Sign in and look around
Sign in with a Cal Poly Microsoft account. Nothing is asked up front. The left sidebar holds **Add Course** (or the course picker), **Upload Material**, **Customize Agents** and **Add API Key**.

## 2. Course and API key
Add a course; labs and grades belong to it and only its owner sees them. Add your own API key before generating or grading. It stays in the browser tab, is never stored, and the model chosen with it must match its vendor.

## 3. Create a lab
1. Upload lecture PDFs (optional, and fine before the lab exists).
2. **Lab Tasks**: generate. Only the spec is written. Generate the rubric from it, send feedback to rewrite either, then **Approve lab tasks** approves both.
3. **Lab Quiz**: generate the quiz, approve.

Before you see a new step, the critique agent reviews it and may send it back once. A note says what it did. Changing an earlier step means approving the later ones again. PDFs of the lab, quiz and rubric can be exported.

## 4. Grade
1. On Lab Quiz, **Send to Assessment Agent** (shown once everything is approved).
2. **Student Submissions** > **Grade Submissions** grades what students handed in to the database. **Grade a File by Hand** grades files you upload.
3. Open a row to read the reasoning, **Set my grade**, or **Regrade** with notes. Download one report, or all grades as CSV.

## 5. Customize Agents
The tabs become the agents. Each shows its whole configuration. For the Curriculum Designer, Critique Agent and Assessment Agent you can edit, **Save Configuration** and **Reset Configuration**, per course. The student-side agents are shown read-only.

## Not finished yet
- The student app has no screen for handing work in to the database, so Grade Submissions has nothing to grade until it does.
- The student app uses one shared model key, not a key per student.
- Student-side agent configurations cannot be edited from the dashboard.
- Statistics shows sample data.
- Any @calpoly.edu account can sign in as an instructor.

## Running it locally
See [RUNNING_LOCALLY.md](RUNNING_LOCALLY.md). The assessment agent needs MongoDB; apply the schemas first with `databases/scripts/init_db.py`.
