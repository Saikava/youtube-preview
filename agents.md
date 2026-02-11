# Project Rules

## Test-Driven Development (TDD) - MANDATORY

All code changes in this project (features AND bug fixes) MUST follow TDD:

1. **Write tests first** - Before any implementation, write failing tests that describe the expected behavior
2. **Run tests to confirm failure** - Verify tests fail as expected
3. **Implement the fix/feature** - Write minimum code to make tests pass
4. **Run tests to confirm success** - All tests must pass
5. **Refactor if needed** - Clean up while keeping tests green

**No implementation code without a failing test first.**

## Shell Commands

This project runs on Windows with PowerShell. Use `;` to chain commands, NOT `&&`.

## Extension Loading Troubleshooting (Windows)

If Chrome shows `Cannot load extension with file or directory name nul`, a reserved-name file exists in repo root.

Use PowerShell from repository root:

```powershell
$repo = (Resolve-Path .).Path
$target = Join-Path $repo 'nul'
$extended = "\\?\" + $target
if (Test-Path -LiteralPath $extended) {
  Remove-Item -LiteralPath $extended -Force
}
```

Why:
- `nul` is a reserved Windows device name.
- `Remove-Item -LiteralPath .\nul` can fail even when the file exists.

## Testing Strategy - MANDATORY

Use two explicit test lanes:

1. `npm test` - functional behavior and regression suite (deterministic-first).
2. `npm run test:layout` - strict live YouTube layout contract checks.

### Deterministic-First Rule

- For feature/bug behavior tests, prefer deterministic local DOM fixtures over live YouTube pages.
- Do not hide layout instability with `test.skip`; if behavior should be stable, make the test deterministic.
- Keep real YouTube layout drift detection in `tests/layout-contract.spec.js`.

### Release/PR Gate

Before considering changes ready:

1. `npm test` must pass.
2. `npm run test:layout` must pass.

## Project Context (For Agents)

- `manifest.json`: MV3 extension config, permissions, side panel wiring, content script injection targets.
- `background.js`: enables side panel behavior (`openPanelOnActionClick`).
- `sidepanel.html` + `sidepanel.css` + `sidepanel.js`: UI/state layer for entering preview data and sending commands.
- `content.js` + `content.css`: page-side behavior for selection mode, extraction, injection, and revert logic.
- `tests/`: Playwright suite (UI, content-script behavior, E2E messaging, edge cases, regressions).

## Optional Authenticated Test State (For Agents)

Some tests can use authenticated YouTube state.

1. Generate local auth storage:
   - `node setup-auth.js`
2. This writes to:
   - `tests/auth.local.json`
3. Optional custom path:
   - set `PLAYWRIGHT_AUTH_FILE` before running tests

`tests/auth.local.json` is ignored by git and must never be committed.

## Testing Notes (For Agents)

- Test suite intentionally uses retries for unstable live-YouTube conditions.
- Homepage and subscription extraction behavior is validated with deterministic DOM fixtures.
- Use `npm run test:layout` for strict live YouTube DOM contract checks (no retries, no skips).
- Regression coverage includes:
  - sidepanel E2E path correctness
  - injection revert correctness for `srcset` and empty channel-name restoration
  - auth file hygiene checks
