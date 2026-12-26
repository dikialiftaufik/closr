# AGENTS.md

## Penjelasan sederhana

File ini adalah "tata tertib" untuk AI yang menulis kode, supaya setiap sesi mengikuti aturan yang sama. Manusia cukup melihat bagian **Milestone** untuk memantau kemajuan.

| Istilah | Artinya |
|---|---|
| AI *coding agent* | AI yang menulis dan menjalankan kode |
| Milestone (M1–M6) | Tahapan pengerjaan |
| F1–F15 | Nomor fitur, lihat `docs/PRD.md` |
| Kriteria terima | Bukti bahwa sebuah tahap selesai |
| *Dependency*, *library* | Kode buatan orang lain yang dipakai aplikasi |
| Migrasi | File yang mencatat perubahan struktur database |
| Lint, *typecheck*, *build* | Pemeriksaan otomatis terhadap kode |

> Bagian ini membantu pembaca memahami. Aturan resmi yang diikuti AI ada di bagian-bagian di bawah.

Aturan tetap untuk AI *coding agent* di proyek ini. Berlaku di setiap sesi.

## Konteks Proyek

Closr: foto nota dari WhatsApp → ekstraksi AI → aturan audit → keputusan manusia → laporan. Penggunanya *tour operator* dan pengelola vila. Masalah yang diselesaikan hanya **nota dan kebocoran kas**.

Baca sesuai pekerjaan:

| File | Baca saat |
|---|---|
| `docs/PRD.md` | Setiap awal sesi |
| `README.md` | Butuh arti istilah atau kode |
| `docs/ARCHITECTURE.md` | Menyentuh struktur, database, integrasi, atau keamanan |
| `docs/AI_PIPELINE.md` | Menyentuh *prompt*, ekstraksi, validasi, atau *template* laporan |
| `docs/AUDIT_RULES.md` | Menyentuh bendera, anggaran, atau persetujuan |
| `docs/DESIGN.md` | Menyentuh balasan WhatsApp atau UI |
| `docs/TESTING.md` | Menulis tes atau menyatakan pekerjaan selesai |

Bagian berjudul "Penjelasan sederhana" hanya untuk pembaca manusia. Jika berbeda dengan tabel aturan, ikuti tabel aturan.

Jika dua file bertentangan, berhenti dan tanyakan. Catat keputusan baru di `docs/DECISIONS.md`.

## Cara Kerja

1. Kerjakan satu milestone dalam satu waktu (daftar di bawah).
2. **Gunakan *skills* yang terpasang:** proyek ini dibangun penuh menggunakan AI. Sebelum merancang, menulis kode, menguji, atau meninjau setiap tahap, periksa daftar *skills* yang tersedia (dari total 553 *skills* yang terpasang) dan baca `SKILL.md` yang relevan agar kualitas arsitektur, keamanan, UI/UX, serta pengujian mengikuti praktik terbaik.
3. Tulis tes untuk aturan audit dan perpindahan status sebelum implementasinya.
4. **Tunda tes selama iterasi fitur/perbaikan:** jangan menjalankan `pnpm check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, atau `pnpm build` di tengah-tengah perbaikan atau penambahan fitur. Jalankan `pnpm check` **satu kali per milestone (atau per rangkaian perubahan)** tepat sebelum `commit` dan `push`.
5. Cek dokumentasi resmi terbaru sebelum memakai API pihak ketiga.

### Panduan Pemakaian *Skills*
- Pilih maksimal **1–2 *skill* paling relevan** per tahap (jangan memuat banyak `SKILL.md` sekaligus agar hemat token):
  - **Perencanaan & ruang lingkup:** `lean-build`, `refactor-plan`, `investigate-first`
  - **Implementasi & *refactor*:** `surgical-patch`, `safe-refactor`, `tiny-stepping`
  - **UI/UX & *frontend*:** `ui-visual-composition`, `accessibility-inclusive-design`, `ux-usability-foundations`, `forms-inputs-checkout`, `web-design-guidelines`
  - **Pengujian & verifikasi:** `verify-and-stop`, `webapp-testing`, `bug-reproduction-brief`, `bug-receipt`
  - **Tinjauan kode & dokumentasi:** `code-review`, `security-review`, `documentation-writer`
- Aturan di `AGENTS.md` dan dokumen proyek tetap menjadi sumber kebenaran utama jika berbeda dengan panduan umum *skill*.

### Strategi Model, *Effort*, & Delegasi Otomatis (Antigravity)
- **Model yang digunakan:** hanya **Neon**, **Helium**, dan **Hydrogen** (**dilarang memakai Carbon**).
- **Pilihan sesi utama pengguna:** buka sesi baru (atau `/compact`) tiap ganti milestone. Rekomendasi model sesi utama: **Neon (`Medium` / `High`)** untuk M1 & M3; **Helium (`Medium`)** untuk M2, M4, M5, M6.
- **Perubahan otomatis per subtugas:** karena agen utama tidak bisa mengubah pemilih model UI secara langsung di tengah sesi, agen utama **wajib mendelegasikan subtugas yang sesuai lewat `invoke_subagent`** dengan parameter `Model` berikut agar kualitas tetap tinggi dan token hemat:

| Jenis Tugas | Model & *Effort* Sesi | Delegasi `invoke_subagent` (`Model`) |
|---|---|---|
| Perencanaan, skema DB, RLS, domain audit D/M/B/Q, *security review* | **Neon (`High`)** | `pro` (jika sesi utama bukan Neon) |
| Desain UI/UX awal, halaman `/review`, *prompt* & `pnpm eval` | **Neon (`Medium`)** | `pro` atau `inherit` |
| Implementasi fitur rutin, integrasi API/CSV/Excel, tes Vitest | **Helium (`Medium`)** | `flash` atau `inherit` |
| Halaman CRUD/form standar, *debug* ringan | **Helium (`Low`–`Medium`)** | `flash` |
| Scaffolding, *boilerplate*, data sintetis/*fixtures*, *seed*, *lint*/rapikan | **Hydrogen (`Low`)** | `flash_lite` |

### Protokol Eksekusi Otomatis (`kerjakan M1`–`M6`)
Saat pengguna hanya memberi perintah singkat seperti **"kerjakan M1"** (atau M2–M6), agen wajib membaca `.agents/skills/execute-milestone/SKILL.md` dan menjalankan seluruh siklus milestone secara mandiri: baca dokumen relevan → muat 1–2 *skill* → rancang & delegasikan subtugas sesuai tabel model → tulis tes & implementasi (tunda eksekusi lint/test/build selama iterasi) → lakukan *self-review* terhadap **Larangan** & **Kriteria terima** → jalankan `pnpm check` **satu kali di akhir milestone** tepat sebelum `commit` & `push` → sajikan ringkasan siap tinjau untuk pengguna. Berhenti dan tanyakan **hanya** jika ada pertentangan antar-dokumen atau butuh kredensial/persetujuan eksternal.

## Milestone (3 hari)

| # | Hari | Isi | Kriteria terima |
|---|---|---|---|
| M1 | 1 | Proyek, skema, RLS, *login*, data contoh | Pengguna perusahaan A tidak bisa membaca data perusahaan B |
| M2 | 1 | *Webhook* WhatsApp, media, ekstraksi (F1–F3) | Foto dari ponsel muncul sebagai item. Kirim ulang tidak menggandakan |
| M3 | 2 | Audit, tinjauan, jejak audit, anggaran (F4–F7) | Skenario audit di `docs/TESTING.md` lolos |
| M4 | 3 | *Invoice*, rekonsiliasi, daftar periksa (F8, F9, F12) | CSV contoh menghasilkan saran pasangan |
| M5 | 3 | Laporan dan *template* (F10, F11) | *Template* contoh terisi benar |
| M6 | Jika sempat | F13–F15, data demo | Alur utama bisa didemokan tanpa mengubah database manual |

Jika WhatsApp belum tersambung pada tengah hari pertama, pakai adaptor Telegram.

## Perintah

Proyek belum ada. M1 wajib menyediakan *script* berikut di `package.json`.

```bash
pnpm install                 # pasang dependency
cp .env.example .env.local   # isi nilai rahasia di .env.local
pnpm supabase link           # hubungkan ke proyek Supabase
pnpm supabase db push        # terapkan migrasi
pnpm seed                    # data sintetis untuk demo
pnpm dev                     # jalankan lokal
pnpm test                    # unit dan integration test (Vitest)
pnpm eval                    # uji akurasi ekstraksi (memakai kuota Gemini)
pnpm check                   # lint + typecheck + test + build
```

## Konvensi Kode

### Struktur folder
```
src/
  app/              # halaman, route handler, server actions
  components/       # UI
  domain/           # logika murni: audit, status, rekonsiliasi, laporan
  ai/               # prompt, skema, pemanggilan Gemini
  channels/         # whatsapp, telegram (satu antarmuka)
  db/               # akses Supabase
  lib/              # utilitas
supabase/migrations/
templates/builtin/
tests/              # unit, integration, fixtures (sintetis)
```

`domain/` tidak mengimpor Next.js, Supabase, atau SDK AI.

### Penamaan
- File `kebab-case`, komponen `PascalCase`, fungsi dan variabel `camelCase`.
- Tabel dan kolom `snake_case`, bahasa Inggris.
- Teks UI dan balasan WhatsApp dalam Bahasa Indonesia, sesuai `docs/DESIGN.md`.

### Library
TypeScript `strict`, Next.js App Router, Tailwind CSS, shadcn/ui, Zod, `@supabase/supabase-js`, `@google/genai`, `sharp`, ExcelJS, Papa Parse, Vitest. Tambahkan library lain hanya jika perlu, dan catat alasannya di `docs/DECISIONS.md`.

### Aturan kode
- Uang disimpan sebagai bilangan bulat rupiah.
- Waktu disimpan UTC, ditampilkan `Asia/Jakarta`.
- Semua masukan dari luar (*webhook*, hasil AI, CSV, *template*) divalidasi dengan Zod.
- Status item hanya berubah lewat `transition()`.
- Skema database hanya berubah lewat file migrasi.

## Larangan

| Dilarang | Lakukan ini |
|---|---|
| Menghapus atau mengubah `audit_logs` | Tambahkan baris koreksi |
| Menghapus item atau nota | Beri status `rejected` |
| Menulis API key atau token di kode, tes, atau *log* | Baca dari *environment variable* |
| Memberi awalan `NEXT_PUBLIC_` pada rahasia | Pakai hanya di server |
| Membiarkan LLM menentukan bendera atau keputusan | Pakai aturan di `docs/AUDIT_RULES.md` |
| Membuat aturan atau ambang audit sendiri | Usulkan ke pengguna, lalu perbarui `docs/AUDIT_RULES.md` |
| Memakai nota, nomor, atau mutasi asli | Pakai data sintetis |
| Membuat fitur di `Non-Goals` | Tolak dan rujuk `docs/PRD.md` |
| Memakai *library* WhatsApp tidak resmi | Pakai WhatsApp Cloud API |
| Mengubah *tech stack* | Ajukan alasan dan tunggu persetujuan |
| Mematikan RLS atau tes agar lolos | Perbaiki penyebabnya |

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
