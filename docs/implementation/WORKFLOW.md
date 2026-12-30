# Skills, agents, and model selection

Use one implementation agent by default. Bring in a specialist when a task has a separate file boundary, or ask for a focused review when a mistake would be expensive to fix. Choose model tiers from the models available in the workspace. These assignments refer to coding agents. The app's English speech model is selected in the phone spike.

| Work                                                  | Agent role               | Suggested coding model tier                                                                                          |
| ----------------------------------------------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Step 1 and Karaoke timing in step 4                   | Browser audio specialist | Strong reasoning for mobile behavior, recognizer integration, and timing                                             |
| Shared interfaces and PostgreSQL changes in 2A and 5A | Backend engineer         | Standard for API and migration work. Use strong reasoning for worker claims, retries, and publication transactions   |
| Offline storage in 2B                                 | PWA engineer             | Standard for the download UI. Use strong reasoning for recovery after interrupted downloads and missing local assets |
| Shadow and Repeat and upload screens in 3 and 5B      | Vue engineer             | Standard for state, components, and integration. Use a fast model for narrowly scoped components with settled props  |
| Step 6                                                | QA and release engineer  | Fast for running established checks and collecting results. Use standard for deployment and cross-service failures   |

## Skills to use or add

| Skill                                                   | When to use it                                                                                                                                                                            |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `paseo-handoff` (available)                             | Transfer a ready step to another agent with its spec, owned files, contract, and acceptance checks                                                                                        |
| `paseo-advisor` (available)                             | Get one focused second opinion on a phone audio, service worker, or database decision                                                                                                     |
| `paseo-committee` (available)                           | Reserve two-agent analysis for persistent blockers with competing explanations                                                                                                            |
| Repository verification (candidate for `skill-creator`) | Add when the same Nx, pytest, Playwright, and phone verification procedure is repeatedly handed off. Keep command definitions in the conventions document and link to them from the skill |

## Keep the workload small

1. Give each agent a step, owned paths, the relevant part of the contract, and acceptance checks. Link to the plan and conventions.
2. Agree on shared fields and endpoints with one owner before parallel work. Use separate worktrees for concurrent edits and integrate through the published contract.
3. Run targeted checks during the step. Run the full release checks at integration.
4. Ask for changed paths, checks run, and unresolved issues in the handoff. Escalate model tier for a specific failing check or unresolved design decision.
