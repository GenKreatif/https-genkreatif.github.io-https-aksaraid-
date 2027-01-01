import type { FaqItem, LegalDocs, PortfolioItem, Product, StoreSettings } from '../types';

export const DEFAULT_SETTINGS: StoreSettings = {
  storeName: 'AKSARA.ID',
  whatsappNumber: '6285172003221',
  greetingText: 'Halo AKSARA.ID, saya ingin memesan layanan berikut:',
  operatingHours: 'Senin – Minggu · 08.00 – 22.00 WIB',
  locationNote: 'Layanan Online Seluruh Indonesia',
  heroHeadline: 'Pesan layanan penulisan & desain kreatif langsung via WhatsApp',
  heroSubheadline:
    'Pilih paket layanan atau produk digital dari katalog di bawah. Rincian pesanan dan estimasi harga otomatis tersusun rapi menjadi pesan WhatsApp siap kirim.',
  email: 'agusstnrider@gmail.com',
  address: 'Indonesia (Layanan Jarak Jauh & Konsultasi Online)',
  instagram: 'https://instagram.com/aksara.id',
  tiktok: 'https://tiktok.com/@aksara.id',
  requireReviewApproval: false,
};

export const DEFAULT_CATEGORIES: string[] = [
  'Akademik',
  'Kreatif & Desain',
  'Bisnis & Karir',
  'Template Digital',
  'Business',
  'Tugas Sekolag',
  'Tugas Sekolah',
];

export const CATEGORIES: string[] = ['Semua', ...DEFAULT_CATEGORIES];

export const DEFAULT_PORTFOLIO: PortfolioItem[] = [
  {
    id: 'porto-skripsi-layout',
    title: 'Penataan & Editing Naskah Tugas Akhir (142 Halaman)',
    category: 'Akademik',
    summary:
      'Penyuntingan EYD V, penyusunan daftar isi dan daftar tabel otomatis, serta penyelarasan sitasi APA edisi ke-7 sesuai pedoman kampus.',
    resultNote: 'Selesai dalam 2 hari · Siap cetak tanpa revisi format',
    artwork: 'editing',
  },
  {
    id: 'porto-deck-seminar',
    title: 'Presentasi Sidang Hasil & Visualisasi Data (16 Slide)',
    category: 'Kreatif & Desain',
    summary:
      'Perancangan ulang materi presentasi berbasis teks padat menjadi alur visual yang tenang dengan bagan perbandingan dan ringkasan poin kunci.',
    resultNote: 'File PowerPoint editable + PDF cadangan',
    artwork: 'slides',
  },
  {
    id: 'porto-company-profile',
    title: 'Proposal Kerjasama & Profil Usaha UMKM (14 Halaman)',
    category: 'Bisnis & Karir',
    summary:
      'Penyusunan narasi penawaran bisnis, struktur layanan, dan tata letak PDF ringan agar siap dikirimkan ke calon mitra via WhatsApp maupun email.',
    resultNote: 'Format A4 cetak & PDF digital siap edar',
    artwork: 'proposal',
  },
];

export const DEFAULT_FAQS: FaqItem[] = [
  {
    id: 'faq-1',
    question: 'Bagaimana cara memesan layanan atau produk di AKSARA.ID?',
    answer:
      'Pilih paket dari katalog, klik "Pesan WA" untuk pesanan instan atau masukkan beberapa item ke Keranjang. Lengkapi nama serta catatan singkat, lalu kirim pesan otomatis langsung ke WhatsApp resmi kami.',
  },
  {
    id: 'faq-2',
    question: 'Bagaimana cara melacak status pesanan saya?',
    answer:
      'Setelah mengirim pesanan dari Keranjang, Anda akan menerima kode pesanan berformat AKS-XXXXXX-XXXX. Buka menu "Lacak Pesanan" di bar navigasi atas lalu masukkan kode tersebut untuk melihat status terkini.',
  },
  {
    id: 'faq-3',
    question: 'Apakah tersedia revisi jika hasil belum sesuai arahan?',
    answer:
      'Ya. Setiap layanan mencantumkan kuota revisi gratis sesuai rincian paket. Ajukan catatan revisi langsung di percakapan WhatsApp yang sama dalam batas waktu yang disepakati.',
  },
  {
    id: 'faq-4',
    question: 'Apakah file dan dokumen pribadi saya aman?',
    answer:
      'Seluruh dokumen naskah, data riset, maupun materi usaha yang dikirimkan bersifat rahasia dan tidak dibagikan atau dipublikasikan tanpa izin tertulis dari pemilik berkas.',
  },
  {
    id: 'faq-5',
    question: 'Metode pembayaran apa saja yang diterima?',
    answer:
      'Pembayaran dapat dilakukan melalui Transfer Bank, QRIS, maupun E-Wallet setelah rincian biaya dan jadwal pengerjaan disepakati bersama admin melalui WhatsApp.',
  },
];

export const DEFAULT_LEGAL: LegalDocs = {
  terms:
    'Dengan melakukan pemesanan melalui AKSARA.ID, pelanggan dianggap menyetujui rincian ruang lingkup pekerjaan, estimasi waktu, serta biaya yang dikonfirmasi melalui WhatsApp resmi.\n\nPengerjaan dimulai setelah rincian tugas/pesanan disepakati dan konfirmasi pembayaran diterima. Pelanggan bertanggung jawab memberikan materi referensi dan instruksi yang jelas agar hasil sesuai target.\n\nLayanan kami berfokus pada penyuntingan, tata letak, desain visual, copywriting, dan penyediaan template digital yang etis serta legal.',
  privacy:
    'AKSARA.ID hanya mengumpulkan data yang diperlukan untuk memproses pesanan, yaitu nama pemesan, nomor WhatsApp (jika diisi), catatan pesanan, serta ulasan/gambar yang secara sukarela dikirimkan pada halaman katalog.\n\nData kontak pelanggan disimpan secara terbatas pada server untuk keperluan pemrosesan pesanan dan tidak pernah dijual atau diserahkan kepada pihak ketiga. Pelanggan berhak meminta penghapusan riwayat pesanannya kapan saja melalui WhatsApp resmi kami.',
  refund:
    'Setiap paket menyertakan kuota revisi gratis sesuai deskripsi layanan untuk memastikan hasil akhir rapi dan sesuai kesepakatan awal.\n\nPembatalan sebelum proses pengerjaan dimulai berhak atas pengembalian dana penuh sesuai kesepakatan administrasi. Untuk pesanan yang sudah dikerjakan atau produk digital (template unduhan instan), pengembalian dana tidak berlaku apabila file sudah dikirimkan, kecuali terjadi ketidaksesuaian fatal dari pihak kami.',
};

export const INITIAL_PRODUCTS: Product[] = [
  {
    id: 'prod-myazxkjc-e6m9',
    name: 'RPP dan Modul Ajar',
    category: 'Akademik',
    price: 35000,
    unit: 'paket',
    turnaround: '1–2 hari',
    revisions: 'Gratis 1x revisi',
    shortDescription:
      'Pembuatan RPP & MODUL AJAR untuk memudahkan guru dalam mengerjakan tugas sekolah',
    fullDescription: '',
    deliverables: [],
    artwork: 'editing',
    imageUrl: '/assets/catalog/prod-myazxkjc-e6m9.jpg',
    highlight: 'Akademik',
    inStock: true,
    orderCount: 0,
    reviews: [],
  },
  {
    id: 'prod-myazs0zx-ydo4',
    name: 'Pembuatan Website',
    category: 'Business',
    price: 200000,
    unit: 'paket',
    turnaround: '5-8 hari',
    revisions: '-',
    shortDescription:
      'Pembuatan website profesional untuk penjualan untuk bisnis dll.',
    fullDescription: '',
    deliverables: [
      'Keunggulan Jasa Pembuatan Website AKSARA.ID',
      'Layanan pembuatan website AKSARA.ID hadir untuk membantu Anda membangun identitas digital yang profesional, modern, dan mudah diakses. Berikut keunggulan layanan kami:',
      'Desain Modern dan Profesional – Tampilan website dirancang menarik, elegan, dan sesuai dengan identitas bisnis atau lembaga Anda.',
      'Responsif di Semua Perangkat – Website dapat diakses dengan nyaman melalui smartphone, tablet, laptop, maupun komputer.',
      'Loading Cepat – Dioptimalkan agar halaman website dapat dimuat dengan lebih efisien.',
      'Fitur Sesuai Kebutuhan – Dapat dilengkapi halaman profil, layanan, galeri, artikel, kontak, dan fitur lainnya.',
      'Mudah Dikelola – Struktur website dirancang agar konten lebih mudah diperbarui sesuai kebutuhan.',
      'Identitas Digital Profesional – Membantu meningkatkan kredibilitas bisnis, sekolah, madrasah, organisasi, maupun personal branding.',
    ],
    artwork: 'proposal',
    imageUrl: '/assets/catalog/prod-myazs0zx-ydo4.jpg',
    highlight: 'Business',
    inStock: true,
    orderCount: 0,
    reviews: [],
  },
  {
    id: 'editing-proofreading',
    name: 'Tugas Makalah',
    category: 'Akademik',
    price: 2200,
    unit: 'Per halaman',
    turnaround: '3-4 hari',
    revisions: '-',
    shortDescription:
      'Butuh makalah yang rapi dan sistematis? AKSARA.ID siap membantu penyusunan makalah lengkap dengan kata pengantar, daftar isi, pembahasan, footnote, dan daftar pustaka. Pelayanan ramah, harga terjangkau, dan revisi sesuai ketentuan.\nAKSARA.ID – Kreativitas dalam Karya, Kualitas dalam Setiap Kata.',
    fullDescription:
      'Layanan penyuntingan menyeluruh untuk tugas makalah. Kami membantu memperbaiki diksi agar lebih ilmiah dan formal, mengoreksi kesalahan pengetikan serta tanda baca sesuai EYD V, dan merapikan susunan paragraf agar lebih sistematis, mudah dipahami, serta layak dikumpulkan kepada dosen.',
    deliverables: [
      'File Microsoft Word dengan catatan perubahan (Track Changes)',
      'Versi bersih siap cetak dan diajukan',
      'Pengecekan konsistensi ejaan, singkatan, dan istilah asing',
      'Ringkasan catatan perbaikan utama',
    ],
    artwork: 'editing',
    imageUrl: '/assets/catalog/editing-proofreading.jpg',
    highlight: 'Paling Diminati',
    inStock: true,
    orderCount: 0,
    reviews: [],
  },
  {
    id: 'proposal-company-profile',
    name: 'PPT Biasa',
    category: 'Tugas Sekolag',
    price: 15000,
    unit: 'dokumen',
    turnaround: '3–5 hari',
    revisions: '-',
    shortDescription:
      'Layanan pembuatan dan penyuntingan PPT untuk kebutuhan presentasi perkuliahan. Kami membantu menyusun materi agar lebih ringkas, jelas, sistematis, serta memperhatikan tata letak, pemilihan warna, jenis huruf, dan kesesuaian desain agar presentasi lebih menarik, rapi, dan mudah dipahami.\nAKSARA.ID – Kreativitas dalam Karya, Kualitas dalam Setiap Kata.',
    fullDescription: '',
    deliverables: [],
    artwork: 'layout',
    imageUrl: '/assets/catalog/proposal-company-profile.jpg',
    highlight: 'Terlaris',
    inStock: true,
    orderCount: 0,
    reviews: [],
  },
  {
    id: 'paket-template-digital',
    name: 'PPT Premium',
    category: 'Tugas Sekolah',
    price: 100000,
    unit: 'Dokumen',
    turnaround: 'Kirim instan',
    revisions: '-',
    shortDescription: 'PPT Premium menampilkan PPT vidio yang profesional',
    fullDescription:
      'Produk digital praktis untuk Anda yang ingin mengerjakan sendiri namun tetap memiliki hasil berstandar tinggi. Setelah konfirmasi pembayaran via WhatsApp, tautan unduhan dikirimkan langsung tanpa menunggu antrean.',
    deliverables: [
      'Materi Terstruktur – Isi disusun secara sistematis, ringkas, dan mudah dipahami.',
      'Visualisasi Materi – Menggunakan ilustrasi, ikon, grafik, tabel, dan gambar pendukung yang relevan.',
      'Tipografi Profesional – Pemilihan jenis dan ukuran huruf disesuaikan agar nyaman dibaca.',
      'Tampilan Interaktif – Menggabungkan berbagai elemen visual agar audiens lebih tertarik memperhatikan presentasi.',
      'Dapat Disesuaikan – Desain dan isi dapat menyesuaikan tema serta kebutuhan presentasi.',
      'Revisi Fleksibel – Memberikan kesempatan perbaikan agar hasil akhir sesuai kebutuhan.',
      'AKSARA.ID — Bukan Sekadar Slide, tetapi Pengalaman Presentasi yang Lebih Berkesan.',
    ],
    artwork: 'layout',
    imageUrl: '/assets/catalog/paket-template-digital.jpg',
    highlight: 'Kirim Instan',
    inStock: true,
    orderCount: 0,
    reviews: [],
  },
];
