# TexTone — Chrome Extension

TexTone đọc phụ đề có timestamp ngay trong tab YouTube, ghép câu hoàn chỉnh, dịch và phát thuyết minh Anh–Việt đồng bộ theo đồng hồ video (có hỗ trợ clone giọng người đang nói). Với video không có phụ đề phù hợp hoặc các trang web khác, tiện ích tự chuyển sang chế độ thu âm tab.

## Cài đặt và sử dụng (Bản Public)

1. Mở [https://textone.id.vn/realtime](https://textone.id.vn/realtime), đăng nhập và chọn tổ chức.
2. Chọn chế độ, ngôn ngữ nguồn/đích và giọng đọc rồi bấm **Tạo mã phiên**.
3. Cài tiện ích **TexTone** từ Chrome Web Store (hoặc tải bản giải nén tại `chrome://extensions` → bật **Developer mode** → **Load unpacked** → chọn thư mục `extension/`).
4. Mở video YouTube (hoặc trang web có âm thanh), bấm biểu tượng **TexTone** trên thanh công cụ Chrome. Mã phiên tạo trên `textone.id.vn/realtime` sẽ được tự động đồng bộ vào popup.
5. Chọn âm lượng gốc, bật/tắt **Clone giọng người nói** nếu cần, rồi bấm **Bắt đầu thuyết minh**.
6. Bấm **Dừng** khi kết thúc hoặc **Tải văn bản** để xuất transcript.

## Đóng gói phát hành Chrome Web Store

Chạy lệnh kiểm tra và tạo gói `.zip` sạch sẵn sàng tải lên [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole):

```bash
npm run extension:pack
```

Lệnh này kiểm tra `manifest.json` (icon đầy đủ 16/32/48/128, không chứa quyền `localhost` hoặc IP mạng nội bộ, mọi tệp khai báo đều tồn tại) và xuất gói nén tại `dist/textone-extension-v<version>.zip`.

## Quyền truy cập

| Quyền | Mục đích |
| --- | --- |
| `activeTab` | Thao tác trên tab video người dùng đang mở khi bấm Bắt đầu |
| `scripting` | Đọc phụ đề YouTube và đồng bộ pause/tua với trình phát gốc |
| `tabCapture` | Fallback thu âm tab khi không có phụ đề hoặc xem video trên trang khác |
| `offscreen` | Duy trì kết nối WebSocket và phát giọng thuyết minh khi đóng popup |
| `storage` | Lưu mã phiên ngắn hạn và tối đa 200 đoạn transcript gần nhất |
| `https://textone.id.vn/*` | Tạo/xác thực phiên làm việc và tự động đồng bộ mã phiên từ `/realtime` |
| `https://dtug20--textone-pipeline-serve.modal.run/*` | Kết nối WSS tới máy chủ dịch và tạo giọng công khai |

Không lưu khóa API mô hình trong tiện ích. Mã phiên có thời hạn 15 phút (tối đa 300 đoạn xử lý) và tự thay thế khi tạo phiên mới.
