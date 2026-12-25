# Closr: mulai dari sini

**Closr membantu usaha tur dan vila mencatat nota dan mencegah uang kas bocor.** Staf memfoto nota lalu mengirimnya lewat WhatsApp. AI membacanya, sistem menandai yang mencurigakan, dan manusia yang memutuskan.

## Contoh

1. Budi, *tour leader*, memfoto nota makan Rp185.000 dan menulis `BALI-012` (kode trip).
2. AI membaca nama toko, tanggal, dan jumlahnya.
3. Tidak ada yang janggal, jadi nota diberi tanda **Hijau** dan langsung masuk rekap.
4. Jika harga di nota jauh lebih mahal dari biasanya, nota diberi tanda **Merah** dan ditahan sampai bagian keuangan memeriksanya.

## Arti warna

| Tanda | Artinya | Yang terjadi |
|---|---|---|
| Hijau | Tidak ada yang janggal | Masuk rekap otomatis. Ini **bukan** izin membayar |
| Kuning | Ada yang perlu dicek | Staf ditanya, atau bagian keuangan memeriksa |
| Merah | Risikonya tinggi | Ditahan sampai manusia memutuskan |

## Baca file yang mana?

| File | Menjawab pertanyaan | Cocok untuk |
|---|---|---|
| `docs/PRD.md` | Apa yang dibuat, untuk siapa? | Semua anggota tim |
| `docs/AUDIT_RULES.md` | Kapan sebuah nota dianggap mencurigakan? | Semua anggota tim |
| `docs/DESIGN.md` | Seperti apa tampilan dan balasan chatnya? | Desain |
| `docs/TESTING.md` | Bagaimana membuktikan hasilnya benar? | Penguji |
| `docs/ARCHITECTURE.md` | Bagaimana sistemnya disusun? | Pembuat aplikasi |
| `docs/AI_PIPELINE.md` | Bagaimana foto berubah menjadi data? | Pembuat aplikasi |
| `docs/DECISIONS.md` | Keputusan teknis apa yang diambil selama pengerjaan? | Pembuat aplikasi |
| `AGENTS.md` | Aturan apa yang harus dipatuhi AI pembuat kode? | AI *coding* |
| `CLAUDE.md` | Penunjuk agar Claude Code membaca `AGENTS.md` | AI *coding* |
| `.env.example` | Kunci dan pengaturan apa yang perlu diisi? | Pembuat aplikasi |
| `.gitignore` | File apa yang tidak boleh ikut terunggah? | Pembuat aplikasi |

## Arti kode

| Kode | Artinya | Ada di |
|---|---|---|
| P0 | **Wajib.** Tanpa ini demo tidak jalan | `docs/PRD.md` |
| P1 | **Tambahan.** Dikerjakan setelah semua P0 selesai | `docs/PRD.md` |
| F1, F2, … | Nomor fitur | `docs/PRD.md` |
| M1, M2, … | Milestone, yaitu tahapan pengerjaan | `AGENTS.md` |
| D, M-01, B, Q | Aturan nota **D**obel, **M**arkup, **B**udget (anggaran), dan **Q**uality (kualitas nota) | `docs/AUDIT_RULES.md` |
| T-01, T-02, … | Nomor skenario uji | `docs/TESTING.md` |

`M1` (tanpa tanda hubung) adalah tahapan pengerjaan. `M-01` (dengan tanda hubung) adalah aturan *markup*.

## Istilah umum

| Istilah | Artinya |
|---|---|
| AI *agent* | AI yang menjalankan serangkaian tugas, bukan hanya menjawab pertanyaan |
| MVP | Versi pertama yang paling sederhana tetapi sudah bisa dipakai |
| *Dashboard* | Halaman web untuk memantau dan memutuskan |
| *Human-in-the-loop* | Keputusan penting tetap di tangan manusia |
| *Markup* | Harga di nota dinaikkan dari harga wajar |
| *Over-budget* | Belanja melebihi anggaran |
| Jejak audit | Catatan siapa mengubah apa, kapan, dan mengapa |
| Rekonsiliasi | Mencocokkan catatan nota dengan mutasi rekening bank |
| Data sintetis | Data karangan untuk uji coba, bukan data orang sungguhan |
