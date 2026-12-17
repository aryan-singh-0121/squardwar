# Squad War Project Rules

1. **Git Push & Deploy Gate:** Only run `git push` or web deployment (`scripts/deploy-live.sh` / `vercel --prod`) when the user explicitly requests a push or deploy.
2. **No Duplicate Logic or Repeated Work:** Reuse shared helpers (`src/features/admin/marker-store.ts`, `src/lib/utilities/cn.ts`, etc.) and never repeat finished steps.
3. **Prune Useless Code Immediately:** Keep zero unused files, exports, circular imports, or unused packages (`npm run audit:code`).
4. **Save Tokens:** Use targeted line-range reads and concise edits.
