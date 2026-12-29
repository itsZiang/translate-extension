# AI Human Translator

Firefox/Chrome extension dịch text trên trang web thông qua một custom OpenAI-compatible API endpoint.

## Tính năng

- Double-click một từ: dịch ngay.
- Double-click rồi kéo để mở rộng vùng chọn: dịch vùng text mới.
- Bôi đen text thông thường: chỉ dịch khi nhấn **Shift**.
- Bật/tắt riêng hai cách dịch trên trong **Extension Settings**.
- **Trình xem PDF tích hợp (PDF.js)**: mở PDF web hoặc PDF local trong chính extension để double-click, bôi đen + **Shift** và popup dịch hoạt động y hệt trang HTML.
- **3 chế độ dịch linh hoạt theo thể loại** (tiểu thuyết, truyện ngắn, blog, bình luận, paper học thuật):
  - **Song ngữ (`bilingual` — mặc định)**: dịch tiếng Việt tự nhiên kèm ghi chú Anh–Anh kiểu Oxford Learner's + sắc thái tiếng Việt.
  - **Anh–Anh (`en-en`)**: giải nghĩa thuần tiếng Anh dễ hiểu.
  - **Anh–Việt (`classic`)**: dịch & ghi chú tiếng Việt gọn.
- **Từ điển Anh–Anh miễn phí** (`api.dictionaryapi.dev`): tự động hiện phiên âm IPA, nút nghe phát âm, link mở nhanh **Oxford Learner's Dictionary**, và định nghĩa Anh–Anh khi chọn từ đơn.
- **Chat học sâu đa lượt ngay trong popup (Shadow DOM)**:
  - Tự động bắt ngữ cảnh câu/đoạn xung quanh vùng chọn (`<surrounding_context>`).
  - Click trực tiếp vào từng từ trong văn bản gốc hoặc dùng các **Quick chips** để hỏi sâu nghĩa, collocation, cấu trúc câu.
  - Tự ghim (auto-pin) khi bắt đầu chat, hỗ trợ **Dock cạnh phải** (kéo chỉnh độ rộng), **SSE streaming**, và nút chuyển nhanh model chat **Sâu (`3.8-flash`) ↔ Nhanh (`3.5-flash-lite`)**.
- Cấu hình API endpoint, model dịch, model chat, API key, chế độ dịch và ngôn ngữ đích.

## Dịch file PDF (Chrome & Firefox)

Do cả Chrome và Firefox chặn content script chạy trên trình xem PDF mặc định, extension tích hợp sẵn **PDF.js viewer** (`pdf-viewer.html`) để render lớp văn bản HTML thật.

- **PDF trên web (`http://`, `https://`, `arxiv.org/pdf/...`)**: mặc định tự động mở trong AI Translator PDF Viewer (có thể tắt ở popup hoặc **Settings → Auto-open web PDFs**). Khi cần xem lại bằng trình duyệt gốc, bấm nút **Default Viewer** trên thanh công cụ.
- **Chuột phải**: có thêm menu *Open in AI Translator PDF Viewer* (trên trang PDF) và *Open PDF link in AI Translator Viewer* (trên link `.pdf`).
- **File PDF trên máy (local)**:
  - Mở biểu tượng extension → **Open PDF Viewer (local file / URL)**, sau đó chọn file hoặc **kéo-thả** file `.pdf` vào cửa sổ viewer (hoạt động trên cả Chrome và Firefox).
  - Riêng **Chrome**: nếu muốn tự động mở trực tiếp các tab `file:///...pdf`, vào `chrome://extensions` → **Details** của extension → bật **Allow access to file URLs**.
  - Riêng **Firefox**: trình duyệt chặn extension đọc trực tiếp URL `file://`, nên hãy mở PDF local qua nút chọn file hoặc kéo-thả vào viewer.

## Cấu hình API

Mở **Extension Settings** và nhập:

- **API endpoint**
- **Model**
- **API key**
- **Translate into**: ví dụ `Vietnamese`, `English` hoặc `Japanese`.

Extension gửi request theo định dạng OpenAI-compatible:

```json
{
  "model": "gemini/gemini-3.5-flash-lite",
  "messages": [{"role": "user", "content": "..."}],
  "max_tokens": 512,
  "stream": false
}
```

Không ghi API key trực tiếp vào source code hoặc README. Key được lưu trong browser sync storage và gửi dưới dạng Bearer token.

## Cài tạm trên Firefox

### Lỗi đã gặp

Nếu Firefox báo:

```text
background.service_worker is currently disabled. Add background.scripts.
```

nguyên nhân là manifest đang khai báo background bằng `service_worker`, nhưng Firefox trong môi trường này chưa hỗ trợ cách khai báo đó khi cài temporary add-on.

### Cách sửa

Trong `manifest.json`, đổi:

```json
"background": {
  "service_worker": "background.js"
}
```

thành:

```json
"background": {
  "scripts": ["background.js"]
}
```

Repository này đã được đổi sẵn sang `background.scripts` để tương thích Firefox.

### Các bước cài đặt

1. Mở Firefox.
2. Nhập `about:debugging#/runtime/this-firefox` vào thanh địa chỉ.
3. Chọn **This Firefox** nếu chưa được chọn.
4. Nếu extension cũ đang được load, bấm **Remove**.
5. Bấm **Load Temporary Add-on…**.
6. Chọn file `manifest.json` trong thư mục dự án.
7. Mở **Extension Settings** và nhập endpoint, model, API key, ngôn ngữ.
8. Mở một trang web bất kỳ để thử double-click hoặc bôi đen text rồi nhấn **Shift**.

Temporary add-on sẽ bị gỡ sau khi Firefox khởi động lại. Khi đó, mở lại `about:debugging` và load lại `manifest.json`.

Sau khi sửa code, quay lại `about:debugging` và bấm **Reload** trên extension.

Firefox không cho content script chạy trên một số trang nội bộ như `about:*`, trang Add-ons của Firefox và một số trang hệ thống. Hãy thử trên website thông thường nếu extension không phản hồi.

## Cài trên Chrome/Edge/Brave

Manifest hiện tại ưu tiên Firefox và dùng `background.scripts`. Chrome Manifest V3 thường yêu cầu `background.service_worker`, nên có thể cần một manifest riêng cho Chromium trước khi cài.

Nếu dùng bản manifest tương thích Chromium:

1. Mở `chrome://extensions` hoặc trang extensions tương ứng.
2. Bật **Developer mode**.
3. Chọn **Load unpacked**.
4. Chọn thư mục dự án.
5. Mở **Extension Settings** để cấu hình API.

