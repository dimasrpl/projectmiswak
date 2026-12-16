# Security Specification — Miswak Smart Commerce

## 1. Data Invariants
1. **Master Gate & Default Deny**: Semua path yang tidak didefinisikan secara eksplisit ditolak (`allow read, write: if false`).
2. **Isolasi PII Pesanan**: Koleksi `/orders/{orderId}` memuat nama dan kota pelanggan sehingga **publik tidak pernah boleh melakukan `get` atau `list`** pada `/orders`. Hanya admin terverifikasi (`email_verified == true` dan email admin) yang berhak membaca, mengubah status, atau menghapus pesanan.
3. **Validasi Pembuatan Pesanan Publik**: Publik hanya boleh membuat dokumen baru di `/orders/{orderId}` jika:
   - `status == 'Menunggu'`
   - `stockDeducted == false`
   - `isDemo == false`
   - `totalPrice == unitPrice * quantity`
   - `quantity` antara `1` dan `200`
   - `createdAt == request.time && updatedAt == request.time`
   - Jika dokumen produk sudah ada di `/products/{productId}`, `unitPrice` harus sama persis dengan harga produk di server (`get(...).data.price`) agar harga tidak dapat dimanipulasi dari klien.
4. **Integritas Stok**: Publik dilarang mengubah `/products/{productId}`, `/stockLogs/{logId}`, maupun `/storeSettings/{settingId}`. Stok per warna dikontrol hanya melalui transaksi admin.
5. **Anti-Email Spoofing**: `isAdmin()` wajib memeriksa `request.auth.token.email_verified == true` sebelum memeriksa kecocokan email admin (`dimasfajarnaufal@gmail.com`) atau dokumen `/admins/$(request.auth.uid)`.

## 2. "Dirty Dozen" Adversarial Payloads (Harus Menghasilkan `PERMISSION_DENIED`)
1. **Unauthenticated Order List**: `list('/orders')` tanpa login -> `PERMISSION_DENIED`.
2. **Unauthenticated Order Get**: `get('/orders/order-1')` tanpa login -> `PERMISSION_DENIED`.
3. **Non-Admin Authenticated Order Read**: `list('/orders')` dengan akun Google biasa (`user@gmail.com`) -> `PERMISSION_DENIED`.
4. **Email Spoofing (Unverified Admin Email)**: `list('/orders')` dengan `email == 'dimasfajarnaufal@gmail.com'` tetapi `email_verified == false` -> `PERMISSION_DENIED`.
5. **Public Order Status Shortcutting**: `create('/orders/o1')` oleh publik dengan `status: 'Dikonfirmasi'` -> `PERMISSION_DENIED`.
6. **Public Order Price Tampering**: `create('/orders/o2')` oleh publik dengan `unitPrice: 1` atau `totalPrice: 0` saat produk berharga `38000` -> `PERMISSION_DENIED`.
7. **Public Order Shadow Field Injection**: `create('/orders/o3')` oleh publik dengan field tambahan `isAdminOverride: true` -> `PERMISSION_DENIED`.
8. **Public Order Stock Flag Forgery**: `create('/orders/o4')` oleh publik dengan `stockDeducted: true` atau `isDemo: true` -> `PERMISSION_DENIED`.
9. **Public Product Mutation**: `update('/products/miswak-regular')` oleh publik untuk menurunkan `price` atau mengubah `stockByColor` -> `PERMISSION_DENIED`.
10. **Public StockLog Forgery**: `create('/stockLogs/log1')` oleh publik -> `PERMISSION_DENIED`.
11. **ID Poisoning**: `create('/orders/' + 'A'.repeat(200))` -> `PERMISSION_DENIED` karena melanggar `isValidId()`.
12. **Timestamp Forgery**: `create('/orders/o5')` oleh publik dengan `createdAt` waktu lampau (bukan `request.time`) -> `PERMISSION_DENIED`.
