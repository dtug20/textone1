# Thử IndexTTS2 tiếng Việt với vector cảm xúc trên máy local

Ngày thử: 01/12/2026. Nhánh: `feat/web-prosody-emphasis`. Đây là phép thử kỹ thuật trên **hai câu và một WAV giọng mẫu công khai**, chưa phải kết luận về độ tự nhiên, độ giống giọng hoặc khả năng nhấn đúng cụm.

## Thiết lập

- Model: [dinhthuan/index-tts-2-vietnamese](https://huggingface.co/dinhthuan/index-tts-2-vietnamese), revision `4bbf2dea317dc2b6f1abfb526da373efc980745b`. Mã IndexTTS2 upstream: [index-tts/index-tts](https://github.com/index-tts/index-tts), commit `d9e41aac89fd00b3d71497fddb287b7f24613712`.
- GPU: RTX 3050 6 GiB; RAM vật lý 16 GiB. Dùng FP16 cho phần được upstream hỗ trợ, tắt QwenEmotion vì phép thử nhập vector cảm xúc trực tiếp. Chuyển bộ mã hóa giọng mẫu Wav2Vec2-BERT sang CPU sau khi nạp; giữ embedding giọng mẫu cho các câu tiếp theo. Bản chạy nguyên gốc chiếm hết VRAM ngay sau khi nạp nên đã dừng trước khi tạo WAV.
- Giọng mẫu: `tmp/viterbox-local/wavs/00c3bca9-4885-4b2e-8139-10e09df6143c.wav`, dài 9,65 giây, cùng tệp công khai từng dùng cho phép thử Viterbox. Không dùng giọng của người dùng.
- Hai câu gốc: “Hôm nay chúng ta sẽ bắt đầu một hành trình rất thú vị.” và “Bạn vừa đưa ra một ý tưởng rất hay.” Mỗi câu có bản bình thường và bản vector `[0.65, 0, 0, 0, 0, 0, 0, 0]` (happy). Cùng seed 42 trong mỗi cặp; giới hạn 400 mel token để tránh sinh kéo dài bất thường.
- Mã chạy: [`scripts/prosody_indextts_probe.py`](../../scripts/prosody_indextts_probe.py). Manifest model, WAV và số liệu chi tiết nằm trong `tmp/prosody-indextts-probe/`; trang nghe A/B tại `http://127.0.0.1:18806/#indextts` khi server local đang bật.

## Kết quả

| Câu | Bản | Thời lượng | Thời gian tạo sau khi nạp | Cụm cuối do Whisper ước lượng | F0 trung vị cụm cuối do YIN ước lượng |
|---|---|---:|---:|---:|---:|
| “... rất thú vị” | Bình thường | 3,77 s | 17,70 s, gồm xử lý giọng mẫu lần đầu | 1,04 s | 260,7 Hz |
| “... rất thú vị” | Happy 0,65 | 4,13 s | 9,21 s | 1,12 s | 271,9 Hz |
| “... rất hay” | Bình thường | 3,75 s | 8,82 s | 0,98 s | 281,7 Hz |
| “... rất hay” | Happy 0,65 | 3,51 s | 8,16 s | 0,92 s | 279,6 Hz |

Whisper-small chép đúng toàn bộ từ trong bốn WAV, theo bản chép tự động. Con số này không thay thế kiểm tra nghe thủ công. Thời gian nạp model khoảng 20 giây. PyTorch báo đỉnh bộ nhớ GPU được cấp phát là 5.183 MiB; lúc chạy toàn hệ thống GPU dùng xấp xỉ 5,8 GiB, RAM trống hạ đến khoảng 0,4–0,7 GiB. Máy này chạy được phép thử từng lượt nhưng còn quá sát giới hạn tài nguyên để coi là cấu hình host ổn định.

Trước khi cố định seed và giới hạn token, một lượt thử câu thứ hai sinh đến giới hạn mặc định 1.500 mel token; lượt đó đã dừng, không đưa vào bảng. Bốn bản trong bảng dùng seed và giới hạn như nhau. Cần thử thêm nhiều seed và câu để đánh giá độ ổn định.

## Diễn giải và việc tiếp theo

Vector cảm xúc tạo thay đổi đo được ở **cả câu**, nhưng thay đổi tại cụm cuối không cùng chiều ở hai câu. Từ phép thử này chưa thể kết luận IndexTTS2 làm nổi bật một từ/cụm được chọn. Giao diện web chưa được nối với model này.

Người nghe cần so sánh mù từng cặp về: cảm xúc có nghe rõ không; cụm “rất thú vị”/“rất hay” có thật sự nổi bật đúng chỗ không; giọng có giống WAV mẫu và câu có tự nhiên không; có từ nào bị đọc sai không. Nếu bản toàn câu đạt, bước kế tiếp là thử tạo đoạn có cảm xúc riêng và ghép ở ranh giới cụm, đối chiếu với bản nguyên câu để xem chỗ ghép có gượng hoặc đổi giọng không. Chỉ làm nút cảm xúc theo cụm trên web sau khi đường này vượt kiểm tra nghe.

## Thử tiếp ngày 02/12/2026 sau nhận xét của người nghe

Người dùng nghe bốn WAV đầu và nhận xét bản “vui” 0,65 khác bản thường không nhiều. Vì vậy phép thử tiếp dùng **cùng seed 42, cùng giọng mẫu và cùng câu thứ nhất** để tách hai câu hỏi: mức cảm xúc mạnh có tác động rõ hơn không; sinh riêng cụm có đặt tác động đúng chỗ không. Mã thử dùng `infer-followup` và `analyze`; WAV và số đo nằm trong `tmp/prosody-indextts-followup/`, trang nghe tại `http://127.0.0.1:18806/#indextts-followup`.

| Bản | Thời lượng | Whisper chép lời | F0 trung vị cụm cuối ước lượng |
|---|---:|---|---:|
| Nguyên câu bình thường | 3,77 s | Đúng câu | 260,7 Hz |
| Nguyên câu, happy 1,0 | 4,33 s | Đúng câu | 278,6 Hz |
| Nguyên câu, surprised 1,0 | 3,47 s | Đúng câu | 263,4 Hz |
| Ghép hai đoạn đều bình thường | 5,59 s | Đúng câu khi nghe cả bản ghép | 262,5 Hz, mốc từ thiếu ổn định ở chỗ ghép |
| Ghép đoạn trước bình thường và “rất thú vị” surprised 1,0 | 6,15 s | Đúng câu khi nghe cả bản ghép | 272,4 Hz, mốc từ thiếu ổn định ở chỗ ghép |

Riêng cụm “rất thú vị” dài 1,89 s ở bản bình thường và 2,45 s ở bản surprised. Whisper chép sai cụm khi nghe tệp bình thường **riêng lẻ** nhưng chép đúng khi nghe tệp surprised hoặc cả câu ghép; đây là tín hiệu cần nghe thủ công, không đủ để kết luận model phát âm sai. Việc ghép thêm 50 ms im lặng và làm mờ 12 ms ở mép hai đoạn vẫn làm bản ghép dài hơn câu nguyên 1,82–2,37 s. Nguy cơ mất nhịp và đổi ngữ điệu ở chỗ ghép phải được người nghe kiểm tra.

Một lượt nạp bị Windows Application Control chặn DLL của `kaldifst`; chạy lại nạp được và báo cáo phép thử ghi `normalizer: upstream-wetext`. Script có đường chuẩn hóa văn bản đơn giản cho **các câu sạch trong phép thử** nếu chính sách chặn tái diễn; lần chạy tạo bảng trên không dùng đường đó. Không thay thế hoặc vô hiệu chính sách bảo vệ của máy.

**Kết luận hiện tại:** tăng vector cảm xúc toàn câu có tác động tới thời lượng/cao độ nhưng chưa cho nhấn có chọn lọc. Tách cụm đặt cảm xúc đúng vùng hơn về mặt xử lý nhưng tạo nhịp dài hơn nhiều và có tín hiệu rủi ro về phát âm. Cần nhận xét nghe trước khi quyết định tiếp tục hướng ghép hoặc đổi model; chưa tích hợp bản thử này vào web.

## Phản hồi nghe và kiểm tra thêm ngày 02/12/2026

Người dùng nghe trang so sánh và nhận xét giọng **giống mẫu, rõ chữ hơn**, đồng thời chọn **bản tạo nguyên câu** khi được hỏi bản nào ổn hơn bản tách cụm. Đây là nhận xét của một người nghe trên các WAV thử, không phải điểm đo độ giống giọng hay kết quả đánh giá mù. Vì vậy hướng thử tiếp là giữ nguyên câu và áp dụng cảm xúc cho cả câu. Chưa có bằng chứng để trình bày nút cảm xúc trên một cụm như đã hoạt động tốt.

Để kiểm tra nhận xét trên giọng khác, lệnh `infer-validation` dùng WAV mẫu công khai thứ hai `tmp/viterbox-local/wavs/69ffe205-c99f-4487-b0ac-6a589a548815.wav` (3,64 giây), cùng seed 42. Hai câu có bản thường và bản `happy` 1,0 toàn câu. Câu đầu có cụm “rất thú vị” ở giữa câu, nhưng model vẫn nhận cảm xúc trên cả câu. WAV và báo cáo ở `tmp/prosody-indextts-validation/`; trang nghe riêng tại `http://127.0.0.1:18806/prosody-indextts-validation/`.

| Câu | Bản thường | Happy 1,0 | Chép lời tự động |
|---|---:|---:|---|
| “Cuốn sách này kể về một hành trình rất thú vị của hai người bạn.” | 3,91 s | 4,64 s | Whisper nghe “Cuốn” thành “Quấn” ở bản thường; bản happy nhận đúng từ này. “Hai” được viết thành số “2” ở cả hai bản. |
| “Bạn vừa đưa ra một ý tưởng rất hay.” | 4,11 s | 4,14 s | Whisper ghi đúng các từ chính ở cả hai bản. |

Whisper bị lỗi khi tính mốc từng từ cho cả bốn clip này, nên script chỉ giữ bản chép lời; không có số đo cao độ đáng tin cho riêng cụm giữa câu. Sau khi nghe cặp mới, người dùng nhận xét **bản vui toàn câu nghe vui hơn và truyền cảm hơn**. Đây là bằng chứng nghe ban đầu cho điều khiển cảm xúc toàn câu trên giọng mẫu thứ hai; chưa có đánh giá mù hoặc nhiều người nghe. Người dùng chưa kết luận riêng về từ “Cuốn” ở bản thường. Máy local vẫn chỉ đủ tài nguyên để chạy thử từng lượt; thử nghiệm này chưa chứng minh có thể host dịch vụ ổn định hoặc điều khiển cảm xúc riêng từng từ.
