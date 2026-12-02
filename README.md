# SolveDesk

A single-page workbench of six small tools for working through everyday problems — built with plain HTML, CSS and vanilla JavaScript, no frameworks and no backend. Everything runs and saves locally in the browser (`localStorage`), so it works the same way live on GitHub Pages as it does offline.

**Live demo:** _add your GitHub Pages link here after deploying_

## Tools

| Tool | Solves |
|---|---|
| **Decision Matrix** | Choosing between options by scoring them against weighted criteria |
| **Priority Grid** | Sorting a messy task list using the urgent/important (Eisenhower) method |
| **Root-Cause Diagnosis** | Digging past a symptom to its real cause with the 5 Whys technique |
| **Goal Breaker** | Turning a vague goal into a SMART goal with trackable, dated steps |
| **Money Solver** | Splitting a bill with tip, or checking whether a month's budget adds up |
| **Focus Timer** | A Pomodoro-style work/break timer with a cycle counter |

All saved results land in the **Journal** at the bottom of the page, which can be exported to a JSON file and re-imported later — handy for moving your data between browsers or keeping a backup.

## Running it locally

No build step and no dependencies. Clone the repo and open `index.html` in a browser, or serve the folder with any static server:

```bash
git clone https://github.com/atharva838/solvedesk.git
cd solvedesk
python3 -m http.server 8000
# then open http://localhost:8000
```

## Deploying on GitHub Pages

1. Push this folder to a repository.
2. In the repo's **Settings → Pages**, set the source to the `main` branch, root folder.
3. GitHub will publish it at `https://<username>.github.io/<repo-name>/`.

No environment variables, API keys, or server setup required — it's three static files (`index.html`, `style.css`, `script.js`).

## Tech notes

- Vanilla JS only, organized as small self-contained modules (one per tool) inside an IIFE — no global leakage.
- State for every tool persists to `localStorage`; nothing is sent anywhere.
- The focus timer's completion sound is generated with the Web Audio API, so there's no audio file to go missing on deploy.
- Responsive down to small phones: the side tool rail collapses into a bottom bar below 760px.
- Keyboard-accessible throughout — the Priority Grid, for example, works by tap/click-to-select rather than relying on drag-and-drop, so it behaves the same on touch, mouse, and keyboard.

## Credits

Project structure and frontend habits shaped by working through Sheryians Coding School's Front-End Domination projects.
