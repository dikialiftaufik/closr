# CLAUDE.md

Baca dan patuhi seluruh aturan di `AGENTS.md` pada setiap sesi.

Ringkasan wajib di awal sesi:
1. Baca `docs/PRD.md` dan hanya dokumen yang relevan dengan milestone berjalan (`docs/ARCHITECTURE.md`, `docs/AI_PIPELINE.md`, `docs/AUDIT_RULES.md`, `docs/DESIGN.md`, `docs/TESTING.md`) agar hemat token.
2. Gunakan maksimal 1–2 *skills* paling relevan dari daftar *skills* yang terpasang sebelum merancang, mengimplementasikan, menguji, atau meninjau kode.
3. Jika pengguna memerintahkan `"kerjakan M1"` sampai `"kerjakan M6"`, baca `.agents/skills/execute-milestone/SKILL.md` dan jalankan secara otomatis (termasuk delegasi subagent hemat token tanpa Carbon) hingga `pnpm check` lolos 100% dan siap direview.
