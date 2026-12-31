# 서울대 한국어+ Student's Book 1A — Interactive Naver Dictionary Reader

Trang web đọc sách giáo trình **서울대 한국어 플러스 Student's Book 1A (SNU Korean Plus 1A)** tích hợp **Từ điển Naver (Hàn – Việt, Hàn – Hàn, Hàn – Anh)** trực tiếp khi nhấn vào chữ tiếng Hàn trên trang PDF.

## Tính năng nổi bật

- **Nhấn chữ tiếng Hàn trên PDF → Tra Từ điển Naver tức thì**: Toàn bộ 263 trang sách scan đã được trích xuất sẵn tọa độ OCR tiếng Hàn (`ocr-data.js`), cho phép nhấn trực tiếp vào từng từ tiếng Hàn mà không cần chờ quét lại.
- **Tự động gợi ý tách gốc từ & trợ từ / đuôi câu**: Khi nhấn vào cụm như `학생이에요`, `한국어를`, `추워요`, `공부해요`, thanh gợi ý tự động đề xuất từ gốc (`학생`, `한국어`, `춥다`, `공부하다`) để tra nhanh chỉ với 1 cú nhấp.
- **Nhúng trực tiếp Từ điển Naver**: Chuyển đổi mượt giữa **Hàn – Việt**, **Hàn – Hàn**, **Hàn – Anh**, và **Ví dụ câu**, kèm phát âm tiếng Hàn (`ko-KR`), lịch sử từ vừa tra và nút mở sang tab mới.
- **Quét vùng chọn (Live OCR)**: Khoanh vùng bất kỳ trên trang sách (hoặc mở thêm các cuốn PDF tiếng Hàn khác như 1B, 2A, 2B…) để nhận diện chữ Hàn trực tiếp trên trình duyệt bằng Tesseract.js hoặc Google Gemini Vision.
- **Bút Highlight & Ghi chú văn bản trực tiếp lên PDF**:
  - Tô màu dạ quang (kéo dòng ngay ngắn hoặc vẽ tự do với 5 màu sắc nét, giữ nguyên độ đen rõ của chữ Hàn bên dưới).
  - Nhập văn bản ghi chú (tiếng Việt + tiếng Hàn) tại bất kỳ vị trí nào, kéo thả di chuyển, tùy chỉnh **cỡ chữ** (`8px – 64px`), màu mực và kiểu nền (giấy nhớ vàng, nền trắng, trong suốt), tự động lưu trên trình duyệt.
- **Tải PDF có ghi chú & In ôn bài**: Xuất file `.pdf` hoàn chỉnh (chỉ các trang đã học/ghi chú, khoảng trang bài học tùy chọn hoặc trọn bộ 263 trang) và in trực tiếp khổ A4 sắc nét để ôn tập.
- **Mục lục bài học chuẩn**: Nhảy nhanh tới phần Bảng chữ cái Hangul, Bài 1–8 và Phụ lục.
