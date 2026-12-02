<!-- Title in English, Conventional Commits: type(scope): imperative description -->

## Summary
<!-- What changes and why, in 2-4 lines. -->

## Type of change
- [ ] feat (new capability)
- [ ] fix (bug fix)
- [ ] docs
- [ ] test
- [ ] refactor / chore / ci

## Motivation and related requirements
- Requirement / ticket (write "none" if there is no ticket; do not invent one):

## UI changes
<!-- Screenshots or a short recording for any visible change (fictitious data only). Desktop and mobile when relevant. -->
- [ ] No visible change
- [ ] Reuses existing components, tokens and layouts (no new visual system)

## API contract impact
- [ ] No contract change
- [ ] Matches `api/openapi.yaml` of EDUTRAK_BACKEND at version/commit:
- [ ] `src/app/shared/models` and `docs/API_CONTRACT_MATRIX.md` updated
- [ ] Needs a backend change first (link the backend PR):

## Security and privacy
- [ ] No tokens, passwords, codes or personal data in storage, URLs, logs, fixtures or screenshots
- [ ] Guards only improve UX; authorization stays in the backend
- [ ] Error messages stay generic where the backend is deliberately generic (no account enumeration)

## Accessibility and responsive
- [ ] Keyboard navigation and focus order checked
- [ ] Labels, error messages and `aria-*` checked; axe has no serious/critical findings in the touched screens
- [ ] Checked at mobile (≈390 px) and desktop widths

## Tests
**Run** (commands and results):
- [ ] `npx ng test --watch=false`
- [ ] `npm run build` (production, no mocks)
- [ ] `npm run audit:imports`
- [ ] Real E2E (`node scripts/e2e-real/<scenario>.mjs`) when auth, sessions or API flows changed

**Not run, and why:**

## Compatibility, risks and rollback
- Risks:
- Rollback (revert the merge; note any backend dependency):

## Review checklist
- [ ] The PR is focused and the title follows Conventional Commits
- [ ] CI is green on the final commit
- [ ] At least one approval from a team member other than the author
- [ ] All review conversations are resolved
- [ ] README / CHANGELOG / docs updated when behaviour changed
- [ ] Merge with **Squash and merge**
