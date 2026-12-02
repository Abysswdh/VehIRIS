# Menjalankan model AI VehIRIS

Vercel tetap menjalankan web Next.js. Service Python ini menjalankan file
`vehiris_yolo11s_seg.pt` dan mengirim temuan ke web. Tidak perlu training
ulang atau mengunggah dataset.

## 1. Coba di laptop

Dari root repo, buat file `.env.ai.local` sebagai berikut:

```dotenv
SUPABASE_URL=https://your-project-ref.supabase.co
AI_SERVICE_TOKEN=isi-dengan-token-acak-yang-panjang
MODEL_PATH=/models/vehiris_yolo11s_seg.pt
```

`SUPABASE_URL` harus sama dengan `NEXT_PUBLIC_SUPABASE_URL` milik web.
Service mengambil foto dari URL sementara milik project tersebut dan
tidak perlu Supabase service-role key. Buat token dengan
`python -c "import secrets; print(secrets.token_urlsafe(32))"`.

Untuk Docker, buat folder `models` di root repo dan letakkan checkpoint
`vehiris_yolo11s_seg.pt` di dalamnya. Dari PowerShell:

```powershell
docker build -t vehiris-ai ./ai-service
docker run --rm --env-file .env.ai.local -p 127.0.0.1:8000:8000 -v "${PWD}/models:/models:ro" vehiris-ai
```

Buka `http://127.0.0.1:8000/health` untuk mengecek status. Di `.env.local`
web, isi `AI_SERVICE_URL=http://127.0.0.1:8000` dan `AI_SERVICE_TOKEN`
dengan token yang sama. Jalankan `npm run dev` dari root repo, login,
lalu coba satu foto JPEG atau PNG. Model mengeluarkan saran untuk
diperiksa petugas; hasil kosong tidak berarti kendaraan pasti bersih.

Alternatif tanpa Docker: siapkan virtualenv Python 3.12, instal PyTorch
dan torchvision CPU, kemudian `pip install -r ai-service/requirements.txt`.
Setel tiga variabel di atas di terminal (ubah `MODEL_PATH` menjadi path
file lokal yang sebenarnya), lalu jalankan:

```sh
python -m uvicorn main:app --app-dir ai-service --host 127.0.0.1 --port 8000
```

## 2. Sambungkan ke Vercel Preview

1. Jalankan container pada host yang bisa menjalankan Docker dan menyediakan
   URL HTTPS. Simpan file model pada disk/volume privat host, lalu mount
   ke `/models` seperti contoh lokal. Set tiga variabel service dan pakai
   endpoint `/health` sebagai pemeriksaan kesiapan.
2. Di proyek Vercel → **Settings → Environment Variables**, isi
   `AI_SERVICE_URL` dengan alamat HTTPS service **tanpa** suffix `/analyze`.
   Tambahkan `AI_SERVICE_TOKEN` yang sama. Pilih **Preview**, khusus branch
   PR. Jangan tambahkan awalan `NEXT_PUBLIC_` pada kedua variabel itu.
3. Kalau Preview belum punya Supabase, isi juga `NEXT_PUBLIC_SUPABASE_URL`
   dan `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Gunakan project Supabase tes
   jika ingin data inspeksi preview terpisah dari produksi.
4. Redeploy preview agar memakai variabel baru. Login dan unggah satu foto
   yang diketahui memiliki kerusakan. Periksa halaman hasil: oranye
   menandai goresan, hijau menandai penyok. Cocokkan dengan temuan yang
   tersimpan di tabel `damage_findings`. Coba juga foto tanpa target.
   Jika API gagal selesai, web tetap menyimpan inspeksi dan menampilkan
   pesan bahwa analisis gagal.

Service ini membatasi satu analisis aktif, hingga 8 foto dan maksimal
30 temuan per foto. Inference memakai ukuran input 800 dan menyaring
confidence di atas 0,25. Mask dipadatkan jadi beberapa poligon untuk overlay,
jadi bentuknya bisa sedikit berbeda dari mask piksel di Colab.
