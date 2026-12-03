# Thử điều khiển ngữ điệu trực tiếp trong model TTS

Ngày thử: 01/12/2026. Nhánh: `feat/web-prosody-emphasis`. Đây là phép thử cục bộ với **một câu và một tệp giọng mẫu công khai**; chưa phải đánh giá chất lượng với người nghe hoặc kết quả của web chính.

## Cách thử

- Câu gốc: “Hôm nay chúng ta sẽ bắt đầu một hành trình rất thú vị.”
- So sánh bản thường, dấu phẩy trước “rất thú vị”, dấu chấm than, tham số biểu cảm cả câu và thẻ cảm xúc trong văn bản. Viterbox chạy cùng seed 42 và cùng tệp tham chiếu. VieNeu chạy giọng mặc định và giọng clone từ cùng tệp tham chiếu; SDK hiện chưa cho phép ghim seed theo cách tương đương, nên các cặp VieNeu còn chịu biến thiên do lấy mẫu.
- WAV và `report.json` nằm dưới `tmp/prosody-model-probe/`, `tmp/prosody-vieneu-probe/`, `tmp/prosody-vieneu-clone-probe/`; không commit WAV. Trang nghe tại `http://127.0.0.1:18806/` khi máy cục bộ đang bật server.
- Kiểm tra lặp lại với câu thứ hai: “Bạn vừa đưa ra một ý tưởng rất hay.”; mỗi model/giọng sinh bản thường và bản có dấu phẩy. Kết quả nằm trong các thư mục `*-followup` tương ứng và cũng có trên trang nghe.
- Whisper-small chép lời và ước lượng mốc từ. YIN ước lượng cao độ trung vị trong vùng cụm. Các số này chỉ dùng để nhận biết thay đổi kỹ thuật; không thay cho đánh giá nghe, không là điểm cảm xúc hoặc độ giống giọng.
- VieNeu chạy trong `tmp/vieneu-venv` bằng ONNX CPU. Windows Application Control chặn một số DLL mới cài (`kaldi-native-fbank`, rồi `numpy.random`/`soxr` ở lượt chạy tiếp), nên phép thử dùng NumPy/soxr và đường xử lý fbank bằng torchaudio từ môi trường Viterbox đã chạy được trên máy này. Đây là cách vượt qua lỗi môi trường cho phép thử cục bộ, chưa phải cấu hình triển khai độc lập.

## Quan sát

| Model và giọng | Bản thường: toàn câu / cụm cuối | Dấu phẩy: toàn câu / cụm cuối | Kết quả thẻ cảm xúc |
|---|---:|---:|---|
| Viterbox, clone | 3,08 s / 0,98 s | 3,56 s / 1,40 s | `[vui vẻ]` bị đọc thành lời; Whisper ghi thêm “vui vẻ”. |
| VieNeu v3 Turbo, giọng có sẵn | 2,88 s / 1,10 s | 2,96 s / 1,16 s | `[vui vẻ]` bị đọc thành lời. `[cười]` tạo tiếng cười nhưng lời sau bị ASR nhận sai. |
| VieNeu v3 Turbo, clone | 4,00 s / 1,28 s | 4,40 s / 1,64 s | `[vui vẻ]` bị đọc thành lời. `[cười]` tạo âm thanh phụ nhưng lời sau bị ASR nhận sai. |

Viterbox bản dấu phẩy có F0 trung vị ước lượng ở cụm cuối 293 Hz so với 226 Hz bản thường; VieNeu giọng clone 277 Hz so với 269 Hz, còn VieNeu giọng có sẵn 125 Hz so với 132 Hz. Dấu phẩy **có thể** tác động đến nhịp và ngữ điệu nhưng không cho kết quả đồng nhất giữa các model/giọng. Viterbox `exaggeration=1,0` thay vì `0,5` tạo thay đổi toàn câu, không xác định được cảm xúc của riêng cụm.

Ở câu thứ hai, VieNeu giọng có sẵn cho thời lượng cụm “rất hay” 0,84 → 0,88 giây, giọng clone 0,90 → 0,90 giây; toàn câu thậm chí ngắn hơn ở bản có dấu phẩy. Viterbox bản thường bị Whisper ghi “trước hay”, trong khi bản có dấu phẩy được ghi “rất hay”; cần nghe thủ công để xác nhận lỗi phát âm. Kết quả này làm yếu giả thiết rằng chỉ thêm dấu phẩy sẽ điều khiển nhấn cụm một cách lặp lại được.

## Kết luận tạm thời

1. Không ánh xạ các nút Happy/Sad/... sang `[vui vẻ]` hoặc thẻ tùy ý trên Viterbox/VieNeu: cả hai có thể đọc thẻ như nội dung. Không dùng `[cười]` của VieNeu như cách nhấn một cụm vì một số từ sau bị sai trong mẫu này.
2. Dấu câu là tín hiệu ngữ điệu có chi phí thấp nhưng kết quả chưa ổn định sau hai câu thử. Người dùng nghe thấy cụm sau dấu phẩy được nhấn rõ hơn; vì vậy web có chế độ **thử nghiệm** cho tiếng Việt: chọn trọn cụm từ, thêm dấu phẩy vào prompt gửi Viterbox và tạo lại cả câu. Văn bản lưu trong lịch sử vẫn là bản gốc. Chế độ này chưa bảo đảm đúng ngữ điệu hoặc giữ nguyên sắc thái nghĩa ở mọi câu, cần đánh giá nghe trên nhiều câu và giọng trước khi coi là tính năng hoàn chỉnh.
3. Điểm ứng viên cho điều khiển cảm xúc thật là [IndexTTS2 Vietnamese](https://huggingface.co/dinhthuan/index-tts-2-vietnamese), công bố emotion mixing và clone. Repo chứa khoảng 3,87 GiB tệp (HF API ngày thử); chưa chạy local. [VoxCPM2](https://huggingface.co/openbmb/VoxCPM2) có hướng dẫn style cho clone và tiếng Việt, nhưng model card ghi khoảng 8 GiB VRAM, cao hơn GPU 6 GiB hiện có. [Chatterbox Turbo](https://huggingface.co/ResembleAI/chatterbox-turbo) có thẻ âm thanh nhưng chính model card chỉ ghi tiếng Anh. Các khả năng này là **tuyên bố từ model card**, chưa là kết quả kiểm thử của project.
4. Ở [router web hiện tại](../../src/trpc/routers/generations.ts), Viterbox chỉ nhận `exaggeration`, `cfg_weight` và `sentence_pause_ms` cho cả request; Chatterbox nhận text cùng tham số lấy mẫu. Dịch vụ prosody phía sau TTS hiện chỉ tăng âm lượng. Cần giữ chức năng đó với tên phản ánh đúng tác dụng; chưa được gọi là “cảm xúc theo cụm”.

## Việc cần làm tiếp

- Người dùng nghe mù các cặp audio, ghi nhận: cụm có được nhấn đúng không, giọng có tự nhiên và giống mẫu không, có từ sai không.
- Thử ít nhất vài câu ở hai giọng với dấu câu, tránh chốt từ một câu. Nếu nhịp và ngữ điệu chỉ biến đổi tùy hứng, chuyển sang thử model có emotion vector hoặc style instruction; kiểm tra tải model trên máy trước khi làm giao diện bôi đen/thẻ cảm xúc.
- Khi chọn được backend: lưu annotation theo vị trí ký tự trong văn bản gốc, biên dịch sang cú pháp riêng của backend trước khi sinh **cả câu**, giữ bản audio thường để A/B và lưu phiên bản model/cấu hình.
