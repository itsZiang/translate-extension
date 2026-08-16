# AI Human Translator

Firefox/Chrome extension dịch text trên trang web thông qua một custom OpenAI-compatible API endpoint.

## Tính năng

- Double-click một từ: dịch ngay.
- Double-click rồi kéo để mở rộng vùng chọn: dịch vùng text mới.
- Bôi đen text thông thường: chỉ dịch khi nhấn **Shift**.
- Bật/tắt riêng hai cách dịch trên trong **Extension Settings**.
- Cấu hình API endpoint, model, API key và ngôn ngữ đích.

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

